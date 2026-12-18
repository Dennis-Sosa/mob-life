// 入局 · THE FAMILY —— 主流程
//   入口（写下你的姓）→ 准备（挑剧照排镜头 / 读景深 / 配乐 / 第一个镜头）→ 放映（一组镜头的短片，踩着小节切）→ 片尾
//   剧照来自后台的剧照库（admin.html → 剧照库），短片的镜头编排见 src/film/Film.js
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { createRenderer } from './core/renderer.js';
import { Cinematographer } from './camera/Cinematographer.js';
import { cleanDirection } from './direct/schema.js';
import { createStore } from './music/store.js';
import { MusicPlayer } from './music/Player.js';
import { Ambience } from './music/Ambience.js';
import { loadCatalog } from './music/catalog.js';
import { Film, familyTitle } from './film/Film.js';
import { ROLES, countRoles } from './film/schema.js';

const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const nextFrame = () => new Promise(r => requestAnimationFrame(() => r()));
const LS_NAME = 'itf-family-name';

// ------------------------------------------------------------ 状态 ----
const S = {
  store: null, health: null,
  stills: [], name: '',
  direction: null, seed: '',
  mode: 'create',           // create | working | view | end
  fade: 1,                  // 画面亮度目标（片尾淡出到 0）
  recordRun: false,         // 这一遍是"录成视频"
};

// ------------------------------------------------------------ 渲染 ----
const R = createRenderer($('app'));
const { renderer, scene, camera, composer, bokeh, grade } = R;
const cine = new Cinematographer(camera, renderer.domElement);
const film = new Film({
  renderer, scene, cine,
  store: null,
  onShot: (i, n) => { $('meta').textContent = `镜头 ${i + 1} / ${n}`; },
  onCaption: showCaption,
  onTitle: showTitle,
  onEnd: endFilm,
});

// ------------------------------------------------------------ 声音 ----
const A = { ctx: null, master: null, music: null, amb: null, player: null, ambience: null, muted: false, recDest: null };
function initAudio() {
  if (A.ctx) { A.ctx.resume?.(); A.player?.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  const c = A.ctx = new AC();
  A.master = c.createGain(); A.master.gain.value = CONFIG.audio.masterVolume;
  const comp = c.createDynamicsCompressor();
  comp.threshold.value = -10; comp.ratio.value = 3; comp.attack.value = 0.01; comp.release.value = 0.25;
  A.master.connect(comp); comp.connect(c.destination);
  A.out = comp;
  A.music = c.createGain(); A.music.gain.value = CONFIG.audio.musicVolume; A.music.connect(A.master);
  A.amb = c.createGain(); A.amb.gain.value = CONFIG.audio.ambienceVolume; A.amb.connect(A.master);
  A.player = new MusicPlayer(c, A.music, { store: S.store, proxyBase: S.health?.musicProxy ? 'api/music/' : null });
  A.player.onNowPlaying = showNowPlaying;
  A.playerReady = A.player.init().catch((e) => console.warn('[music] 初始化失败', e));
  A.ambience = new Ambience(c, A.amb);
}

// ------------------------------------------------------------ 启动 ----
async function boot() {
  try { S.store = await createStore({ live: false }); } catch (e) { console.warn(e); }   // 观看页不保持 SSE 长连接
  S.health = S.store?.health || null;
  film.store = S.store;
  loadCatalog().catch(() => {});
  await refreshStills();
}

// ------------------------------------------------------------ 入口页 --
const nameInput = $('name');
nameInput.value = (() => { try { return localStorage.getItem(LS_NAME) || ''; } catch (_) { return ''; } })();
function updateTail() {
  const v = nameInput.value.trim();
  $('nameTail').textContent = familyTitle(v).slice(v.length).trim();
}
nameInput.addEventListener('input', updateTail);
updateTail();

// 读剧照库，更新入口页上的状态（从后台标签页切回来时也刷新一次）
async function refreshStills() {
  if (!S.store) {
    $('stillsLine').textContent = '剧照库读取失败';
    return;
  }
  try { S.stills = (await S.store.loadStills()).items; }
  catch (e) { console.warn(e); S.stills = []; }
  const n = S.stills.length, c = countRoles(S.stills);
  const line = $('stillsLine'), warn = $('stillsWarn');
  line.textContent = '';
  if (!n) {
    line.append('剧照库还是空的。');
    const a = document.createElement('a'); a.href = './admin.html'; a.target = '_blank'; a.rel = 'noopener'; a.textContent = '去后台上传剧照 →';
    line.append(a);
  } else {
    line.textContent = `剧照库 ${n} 张 · ` + ROLES.map(([id, label]) => `${label} ${c[id] || 0}`).join(' · ');
  }
  const tips = [];
  if (!n) tips.push('建议至少 6 张：场景全景、手下群像、打手的脸部特写、桌上的物件。只用你有权使用的图片。');
  else if (n < 4) tips.push(`只有 ${n} 张剧照，镜头会重复使用同一张图。`);
  if (n && !c.face) tips.push('还没有标为「打手特写」的剧照，特写镜头会用别的图代替。');
  warn.hidden = !tips.length; warn.textContent = tips.join(' ');
  $('go').disabled = !n;
  // 缩略图 + 背景
  const box = $('stillsThumbs'); box.innerHTML = '';
  for (const t of S.stills.slice(0, 8)) {
    const url = await S.store.stillURL(t.src).catch(() => null);
    if (!url) continue;
    const img = document.createElement('img'); img.src = url; img.alt = t.title || ''; img.loading = 'lazy';
    box.appendChild(img);
  }
  const bgStill = S.stills.find(t => t.role === 'scene') || S.stills[0];
  const bg = $('createBg');
  const bgUrl = bgStill ? await S.store.stillURL(bgStill.src).catch(() => null) : null;
  bg.classList.toggle('photo', !!bgUrl);
  bg.style.backgroundImage = bgUrl ? `url(${bgUrl})` : '';
  S.bgUrl = bgUrl;
}
window.addEventListener('focus', () => { if (S.mode === 'create') refreshStills(); });

$('btnQuality').textContent = '画质：' + (CONFIG.graphics.quality === 'high' ? '高' : '低');
$('btnQuality').addEventListener('click', () => {
  const next = CONFIG.graphics.quality === 'high' ? 'low' : 'high';
  location.search = '?q=' + next;
});
$('form').addEventListener('submit', (e) => { e.preventDefault(); if (S.stills.length) begin(); });

// ------------------------------------------------------------ 准备 ----
function step(k, state, note = '') {
  const li = document.querySelector(`#steps li[data-k="${k}"]`);
  if (!li) return;
  li.classList.toggle('on', state === 'on'); li.classList.toggle('done', state === 'done');
  if (note != null) li.querySelector('em').textContent = note;
}
function progress(p) { $('workBar').style.width = Math.round(p * 100) + '%'; }

async function begin() {
  if (S.mode === 'working') return;
  initAudio();
  cine.enableGyro();
  S.mode = 'working';
  S.name = nameInput.value.trim();
  try { localStorage.setItem(LS_NAME, S.name); } catch (_) { /* 隐私模式 */ }
  S.seed = S.name + '|' + Math.random().toString(36).slice(2, 8);
  $('workBg').style.backgroundImage = S.bgUrl ? `url(${S.bgUrl})` : '';
  $('workTitle').textContent = familyTitle(S.name) + ' · 正在布置片场';
  document.querySelectorAll('#steps li').forEach(li => { li.className = ''; li.querySelector('em').textContent = ''; });
  progress(0.03);
  await fade(true, 350);
  $('create').hidden = true; $('work').hidden = false; $('view').hidden = true;
  await fade(false, 350);

  try {
    // 1) 镜头表
    step('stills', 'on');
    S.stills = (await S.store.loadStills()).items;          // 以后台最新的为准
    if (!S.stills.length) throw new Error('剧照库是空的');
    const d = cleanDirection({ ...CONFIG.film.direction, title: familyTitle(S.name), camera: 'push' });
    S.direction = d;
    step('stills', 'done', `${S.stills.length} 张剧照`);
    progress(0.1);

    // 2) 景深（后台算好的直接读；没有的现算）
    step('depth', 'on');
    const shots = await film.prepare(S.stills, {
      name: S.name, seed: S.seed, hasApi: !!S.health?.ok,
      onProgress: (p, note) => { step('depth', 'on', note); progress(0.1 + 0.6 * p); },
    });
    const pre = shots.filter(s => s.still.depth).length;
    step('depth', 'done', `${shots.length} 个镜头 · ${pre} 个预先算好`);
    progress(0.72);

    // 3) 配乐：等它真的响起来再开拍（最多等 waitMusic 秒），这样第一刀就能落在小节线上
    step('music', 'on');
    await A.playerReady;
    A.player?.playFor(d, { seed: S.seed });
    A.ambience?.set(d);
    const t0 = performance.now();
    while (A.player && !A.player.clock().playing && performance.now() - t0 < CONFIG.film.waitMusic * 1000) await sleep(150);
    step('music', 'done', A.player?.clock().playing ? (A.player.now?.title || '') : '稍后响起');
    progress(0.86);

    // 4) 第一个镜头
    step('build', 'on');
    await nextFrame();
    R.applyDirection(d);
    await film.start(d);
    renderer.compile(scene, camera);
    step('build', 'done');
    progress(1);
    await sleep(250);
    enterView();
  } catch (e) {
    console.error(e);
    toast('出错了：' + (e.message || e));
    leave();
  }
}

// ------------------------------------------------------------ 放映 ----
function enterView() {
  S.mode = 'view';
  S.fade = 1;
  grade.uniforms.uFade.value = 0;
  $('work').hidden = true; $('view').hidden = false; $('end').hidden = true;
  $('titleCard').classList.remove('on');
  document.body.classList.add('letterbox'); $('letterbox').classList.add('on');
  if (S.recordRun) startRecord({ auto: true });
  poke();
}

// 字幕：每个镜头开始后半秒出现，镜头结束前收起
let subTimer = 0;
function showCaption(text, shot) {
  const el = $('sub');
  el.classList.remove('on');
  clearTimeout(subTimer);
  if (!text || shot?.finale) return;
  subTimer = setTimeout(() => { el.textContent = text; el.classList.add('on'); }, 600);
}
function showTitle(title) {
  $('sub').classList.remove('on');
  $('tcTitle').textContent = title;
  $('tcCaption').textContent = '今夜之后，这座城只记得这个名字。';
  $('titleCard').classList.add('on');
}
async function endFilm() {
  S.fade = 0;                                      // 画面淡出
  await sleep(1800);
  if (S.mode !== 'view') return;
  $('titleCard').classList.remove('on');
  if (rec) stopRecord();
  S.recordRun = false;
  S.mode = 'end';
  $('endTitle').textContent = familyTitle(S.name);
  $('endNote').textContent = A.player?.now?.analysed === false ? '提示：这首配乐是外链播放的，录不进视频；换一首（⏭）或用后台曲库里的歌再录。' : '';
  $('end').hidden = false;
  document.body.classList.remove('idle');
}

async function again({ record = false } = {}) {
  if (S.mode === 'working') return;
  $('end').hidden = true;
  S.mode = 'working';
  S.seed = S.name + '|' + Math.random().toString(36).slice(2, 8);
  S.recordRun = record;
  await fade(true, 400);
  film.stop({ release: false });                  // 图和景深留在缓存里，重新排镜头很快
  try {
    await film.prepare(S.stills, { name: S.name, seed: S.seed, hasApi: !!S.health?.ok });
    if (A.player && !A.player.clock().playing) A.player.playFor(S.direction, { seed: S.seed });
    await film.start(S.direction);
    enterView();
  } catch (e) {
    console.error(e); toast('出错了：' + (e.message || e)); leave(); return;
  }
  await fade(false, 400);
}

$('again').onclick = () => again();
$('recAgain').onclick = () => again({ record: true });
$('leave').onclick = () => leave();
$('back').onclick = () => leave();
$('skip').onclick = () => film.skip();
$('letterbox').onclick = () => { document.body.classList.toggle('letterbox'); $('letterbox').classList.toggle('on'); };
$('npNext').onclick = () => A.player?.next();
$('npMute').onclick = () => {
  A.muted = !A.muted;
  if (A.ctx) A.master?.gain.setTargetAtTime(A.muted ? 0 : CONFIG.audio.masterVolume, A.ctx.currentTime, 0.15);
  A.player?.setEnabled(!A.muted);
  $('npMute').textContent = A.muted ? '🔇' : '🔊';
};
$('shot').onclick = screenshot;
$('rec').onclick = toggleRecord;

// incompetech 的曲目必须显示署名（UI 里别去掉）
function showNowPlaying(now) {
  if (!now) return;
  $('npTitle').textContent = now.title + (now.artist ? ' — ' + now.artist : '');
  const sub = $('npSub'); sub.textContent = '';
  if (now.kind === 'generative') sub.textContent = '实时生成的配乐';
  else if (now.link) { const a = document.createElement('a'); a.href = now.link; a.target = '_blank'; a.rel = 'noopener'; a.textContent = now.attribution || now.link; sub.appendChild(a); }
  else sub.textContent = now.attribution || (now.kind === 'library' ? '我的曲库' : '');
  document.body.classList.add('playing');
}

async function leave() {
  if (rec) stopRecord();
  S.recordRun = false;
  await fade(true, 450);
  A.player?.stop();
  A.ambience?.set(null);
  film.stop();
  clearTimeout(subTimer);
  $('sub').classList.remove('on'); $('titleCard').classList.remove('on');
  document.body.classList.remove('playing', 'letterbox', 'idle');
  $('view').hidden = true; $('work').hidden = true; $('end').hidden = true; $('create').hidden = false;
  S.mode = 'create';
  refreshStills();
  await fade(false, 450);
}

// 闲置隐藏 HUD（电影模式）
let idleTimer = 0;
function poke() { document.body.classList.remove('idle'); clearTimeout(idleTimer); idleTimer = setTimeout(() => { if (S.mode === 'view') document.body.classList.add('idle'); }, 2600); }
['pointermove', 'pointerdown', 'keydown', 'wheel'].forEach(t => window.addEventListener(t, poke, { passive: true }));

let depthView = false;
window.addEventListener('keydown', (e) => {
  if (S.mode !== 'view' && S.mode !== 'end') return;
  if (e.target.tagName === 'INPUT') return;
  const k = e.key.toLowerCase();
  if (k === 'escape') leave();
  else if (S.mode !== 'view') return;
  else if (k === 'arrowright') film.skip();
  else if (k === 'n') A.player?.next();
  else if (k === 'm') $('npMute').click();
  else if (k === 'd') depthView = !depthView;     // 调试：景深可视化
  else if (k === 'l') $('letterbox').click();
  else if (k === 's') screenshot();
  else if (k === 'r') toggleRecord();
  else if (k === 'h') document.body.classList.toggle('idle');
});

// ------------------------------------------------------------ 截图 / 录制 --
function fileBase() { return ('入局-' + familyTitle(S.name)).replace(/[\\/:*?"<>|\s]/g, ''); }
function screenshot() {
  renderer.domElement.toBlob((b) => {
    if (!b) return;
    const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = fileBase() + '.png'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast('已保存截图');
  }, 'image/png');
}
let rec = null;
function toggleRecord() { if (rec) stopRecord(); else startRecord(); }
// auto：整部短片从头录到尾（片尾自动停）；手动录制最长 recordMax 秒
function startRecord({ auto = false } = {}) {
  if (!window.MediaRecorder) return toast('这个浏览器不支持录制');
  const stream = renderer.domElement.captureStream(30);
  if (A.ctx) {
    A.recDest = A.recDest || A.ctx.createMediaStreamDestination();
    A.out.connect(A.recDest);
    for (const t of A.recDest.stream.getAudioTracks()) stream.addTrack(t);
  }
  const type = ['video/mp4;codecs=avc1', 'video/webm;codecs=vp9,opus', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t)) || '';
  const chunks = [];
  const mr = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 12e6 });
  mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  mr.onstop = () => {
    const blob = new Blob(chunks, { type: mr.mimeType });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = fileBase() + (mr.mimeType.includes('mp4') ? '.mp4' : '.webm'); a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    try { A.out.disconnect(A.recDest); } catch (_) { /* 已断开 */ }
  };
  mr.start(500);
  rec = { mr, t: setTimeout(stopRecord, CONFIG.film.recordMax * 1000) };
  $('rec').classList.add('rec');
  const ext = A.player?.now?.analysed === false ? '（外链音乐录不进视频）' : '';
  toast((auto ? '正在录制整部短片，片尾自动保存' : `开始录制，再按一次结束（最长 ${CONFIG.film.recordMax} 秒）`) + ext);
}
function stopRecord() {
  if (!rec) return;
  clearTimeout(rec.t); rec.mr.stop(); rec = null;
  $('rec').classList.remove('rec');
  toast('录制完成，正在保存');
}

// ------------------------------------------------------------ 杂项 ----
function toast(msg) {
  const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg;
  $('toasts').appendChild(t); setTimeout(() => t.remove(), 3600);
}
function fade(on, ms) { $('veil').classList.toggle('on', on); return sleep(ms); }

// ------------------------------------------------------------ 主循环 --
const clock = new THREE.Clock();
let fpsAcc = 0, fpsN = 0, pr = renderer.getPixelRatio();
function frame() {
  requestAnimationFrame(frame);
  const raw = clock.getDelta();
  const dt = Math.min(0.05, raw);
  A.player?.update(dt);                         // 不在放映也要跑：离开时的淡出靠它
  const world = film.world;
  if ((S.mode !== 'view' && S.mode !== 'end') || !world) return;
  const mc = A.player?.clock() || { bpm: 90, level: 0 };
  film.update(Math.min(1, raw), mc);            // 镜头计时用真实时间：掉帧时也要和配乐对得上
  const w = film.world;                         // 可能刚切了镜头
  if (!w) return;
  w.update(dt, { pixelRatio: renderer.getPixelRatio(), level: mc.level || 0, energy: S.direction.energy });
  const dv = w.materials[0].uniforms.uDepthView;
  if (dv) w.setDepthView(dv.value + ((depthView ? 1 : 0) - dv.value) * Math.min(1, dt * 5));
  cine.update(dt, mc);
  // 字幕在镜头结束前收起
  const sh = film.current;
  if (sh && !sh.finale && film.t > sh.dur - 0.7) $('sub').classList.remove('on');
  if (bokeh) bokeh.uniforms.focus.value = cine.focus;
  grade.uniforms.uTime.value += dt;
  const g = grade.uniforms.uFade;               // 淡入淡出按真实时间走（掉帧时也是 1.6 秒）
  g.value += Math.sign(S.fade - g.value) * Math.min(Math.abs(S.fade - g.value), Math.min(0.25, raw) / 1.6);
  if (S.mode === 'end' && g.value <= 0) return;  // 片尾黑场，不用再渲染
  composer.render(dt);
  // 自适应分辨率：持续掉帧就降像素比
  fpsAcc += dt; fpsN++;
  if (fpsN >= 90) {
    const avg = fpsAcc / fpsN; fpsAcc = 0; fpsN = 0;
    if (avg > 0.03 && pr > 0.75) { pr = Math.max(0.75, pr - 0.25); renderer.setPixelRatio(pr); R.resize(); }
  }
}
requestAnimationFrame(frame);

boot();

// 调试入口
window.IF = { CONFIG, THREE, renderer, scene, camera, cine, film, S, A, begin, refreshStills };
