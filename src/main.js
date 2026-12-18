// 入画 · INTO THE FRAME —— 主流程
//   创作页（一句话 + 一张图）→ 处理（看图读句子 / 估计景深 / 搭场景 / 选配乐）→ 观看（电影运镜 + BGM）
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { createRenderer } from './core/renderer.js';
import { loadImage, imageStats, toJpegBase64, hashString, imageFingerprint, resized } from './vision/image.js';
import { estimateDepth } from './vision/depth.js';
import { World } from './scene/World.js';
import { Cinematographer } from './camera/Cinematographer.js';
import { localDirection, autoTitle } from './direct/analyze.js';
import { remoteDirection } from './direct/remote.js';
import { CAMERAS, PARTICLES, MOODS } from './direct/schema.js';
import { createStore } from './music/store.js';
import { MusicPlayer } from './music/Player.js';
import { Ambience } from './music/Ambience.js';
import { loadCatalog, shortlist } from './music/catalog.js';
import { DEMOS, demoCanvas } from './ui/demo.js';

const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const nextFrame = () => new Promise(r => requestAnimationFrame(() => r()));

// ------------------------------------------------------------ 状态 ----
const S = {
  image: null, imageURL: '', fileName: '', demo: -1,
  world: null, direction: null, seed: '',
  health: null, store: null,
  mode: 'create',
};

// ------------------------------------------------------------ 渲染 ----
const R = createRenderer($('app'));
const { renderer, scene, camera, composer, bokeh, grade } = R;
const cine = new Cinematographer(camera, renderer.domElement);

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

// ------------------------------------------------------------ 后台探测 --
async function boot() {
  try { S.store = await createStore({ live: false }); } catch (e) { console.warn(e); }   // 观看页不保持 SSE 长连接
  S.health = S.store?.health || null;
  if (!S.health) {
    try {
      const r = await fetch('api/health', { cache: 'no-store', signal: AbortSignal.timeout(1500) });
      if (r.ok && (r.headers.get('content-type') || '').includes('json')) S.health = await r.json();
    } catch (_) { /* 纯静态部署 */ }
  }
  if (S.health?.director) $('engineInfo').textContent = '深度模型在浏览器里运行 · 导演 AI 已就绪';
  loadCatalog().catch(() => {});
}

// ------------------------------------------------------------ 创作页 --
const EXAMPLES = ['雨夜的街头，一个人撑着伞慢慢走回家', '夏天的海边，风里有盐的味道', '千年古寺，钟声穿过晨雾', '赛博朋克的城市，霓虹在雨里流淌', '童年的旧照片，阳光很暖', '战场上最后的骑士，望着燃烧的天空'];
for (const t of EXAMPLES) {
  const b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.textContent = t;
  b.onclick = () => { $('idea').value = t; $('idea').focus(); };
  $('examples').appendChild(b);
}

async function setImage(src, name = '') {
  try {
    const img = await loadImage(src);
    S.image = img; S.fileName = name;
    const thumb = resized(img, 1200);
    const url = thumb.toDataURL('image/jpeg', 0.85);
    S.imageURL = url;
    $('preview').src = url;
    document.querySelector('.drop-empty').hidden = true;
    document.querySelector('.drop-preview').hidden = false;
    const ar = (img.naturalWidth || img.width) / (img.naturalHeight || img.height);
    const pano = ar >= CONFIG.scene.panoAspect[0] && ar <= CONFIG.scene.panoAspect[1];
    $('badge').hidden = !pano; $('badge').textContent = '360° 全景';
    $('go').disabled = false;
    const bg = $('createBg'); bg.classList.add('photo'); bg.style.backgroundImage = `url(${url})`;
  } catch (e) { toast(e.message || '图片读取失败'); }
}
function clearImage() {
  S.image = null; S.demo = -1;
  document.querySelector('.drop-empty').hidden = false;
  document.querySelector('.drop-preview').hidden = true;
  $('go').disabled = true; $('file').value = '';
  const bg = $('createBg'); bg.classList.remove('photo'); bg.style.backgroundImage = '';
}

$('file').addEventListener('change', (e) => { const f = e.target.files?.[0]; if (f) setImage(f, f.name); });
$('clearImg').addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); clearImage(); });
const drop = $('drop');
drop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('file').click(); } });
['dragenter', 'dragover'].forEach(t => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach(t => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop', (e) => { const f = [...(e.dataTransfer?.files || [])].find(f => f.type.startsWith('image/')); if (f) setImage(f, f.name); });
window.addEventListener('paste', (e) => {
  if (S.mode !== 'create') return;
  const f = [...(e.clipboardData?.files || [])].find(f => f.type.startsWith('image/'));
  if (f) { e.preventDefault(); setImage(f, 'paste'); }
});
$('demo').addEventListener('click', async () => {
  S.demo = (S.demo + 1) % DEMOS.length;
  await setImage(demoCanvas(S.demo), 'demo');
  S.demo = S.demo < 0 ? 0 : S.demo;
  $('idea').value = DEMOS[S.demo].idea;
});
$('btnQuality').textContent = '画质：' + (CONFIG.graphics.quality === 'high' ? '高' : '低');
$('btnQuality').addEventListener('click', () => {
  const next = CONFIG.graphics.quality === 'high' ? 'low' : 'high';
  location.search = '?q=' + next;
});
$('form').addEventListener('submit', (e) => { e.preventDefault(); if (S.image) generate(); });
$('idea').addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && S.image) generate(); });

// ------------------------------------------------------------ 处理 ----
function step(k, state, note = '') {
  const li = document.querySelector(`#steps li[data-k="${k}"]`);
  if (!li) return;
  li.classList.toggle('on', state === 'on'); li.classList.toggle('done', state === 'done');
  if (note != null) li.querySelector('em').textContent = note;
}
function progress(p) { $('workBar').style.width = Math.round(p * 100) + '%'; }

async function generate() {
  if (S.mode === 'working') return;
  initAudio();
  cine.enableGyro();
  S.mode = 'working';
  const text = $('idea').value.trim();
  $('workBg').style.backgroundImage = `url(${S.imageURL})`;
  document.querySelectorAll('#steps li').forEach(li => { li.className = ''; li.querySelector('em').textContent = ''; });
  progress(0.03);
  await fade(true, 350);
  $('create').hidden = true; $('work').hidden = false; $('view').hidden = true;
  await fade(false, 350);

  try {
    const img = S.image;
    const stats = imageStats(img);
    const ar = stats.aspect;
    const pano = ar >= CONFIG.scene.panoAspect[0] && ar <= CONFIG.scene.panoAspect[1];
    S.seed = hashString(text + '|' + imageFingerprint(img));
    // 1) 看图读句子（本地立即出结果；服务端 Claude 并行）
    step('read', 'on', '');
    const local = localDirection(text, stats);
    const catalog = await loadCatalog().catch(() => null);
    const remoteP = S.health?.director
      ? remoteDirection({ text, imageB64: toJpegBase64(img, 768), candidates: catalog ? shortlist(local, catalog, CONFIG.director.shortlist) : [], local })
      : Promise.resolve(null);
    progress(0.08);

    // 2) 景深
    step('depth', 'on', '');
    const depth = await estimateDepth(img, {
      hasApi: !!S.health?.ok, panorama: pano,
      onStatus: (s) => {
        if (s.stage === 'model') { step('depth', 'on', s.cached ? '读取缓存的模型' : `下载模型 · ${s.label} ${Math.round((s.progress || 0) * 100)}%`); progress(0.1 + 0.55 * (s.progress || 0)); }
        if (s.stage === 'compile') step('depth', 'on', '初始化模型');
        if (s.stage === 'infer') { step('depth', 'on', '推理中'); progress(0.7); }
      },
    });
    S.depth = depth;
    step('depth', 'done', depth.method === 'model' ? `${depth.backend} · ${(depth.ms / 1000).toFixed(1)}s` : '构图先验（模型不可用）');
    if (depth.method !== 'model') toast('深度模型没加载成功，先用构图推测的景深（效果会弱一些）');

    // 1 的结果
    step('read', 'on', S.health?.director ? '导演 AI 构思中' : '');
    const remote = await remoteP;
    const d = remote ? { ...local, ...remote, keywords: remote.keywords.length ? remote.keywords : local.keywords } : local;
    if (!d.title) d.title = autoTitle(text);
    S.direction = d;
    step('read', 'done', remote ? 'Claude 导演' : '本地分析');
    progress(0.78);

    // 3) 场景
    step('build', 'on', '');
    await nextFrame();
    disposeWorld();
    const world = new World({ renderer, image: img, depth, direction: d, stats, pano });
    S.world = world;
    scene.add(world.group);
    R.applyDirection(d);
    cine.setScene(world, d, S.seed);
    renderer.compile(scene, camera);
    step('build', 'done', pano ? '360° 全景' : `${(world.stats.tris / 1000).toFixed(0)}k 三角形`);
    progress(0.92);

    // 4) 配乐
    step('music', 'on', '');
    await A.playerReady;
    A.player?.playFor(d, { seed: S.seed });
    A.ambience?.set(d);
    step('music', 'done', '');
    progress(1);
    await sleep(250);
    enterView(text);
  } catch (e) {
    console.error(e);
    toast('出错了：' + (e.message || e));
    backToCreate();
  }
}

// ------------------------------------------------------------ 观看 ----
function enterView(text) {
  S.mode = 'view';
  const d = S.direction;
  grade.uniforms.uFade.value = 0;
  $('work').hidden = true; $('view').hidden = false;
  $('tcTitle').textContent = d.title;
  $('tcCaption').textContent = d.caption || '';
  $('tcIdea').textContent = text ? '「' + text + '」' : '';
  const tc = $('titleCard'); tc.classList.remove('on');
  setTimeout(() => tc.classList.add('on'), 1200);
  setTimeout(() => tc.classList.remove('on'), 9500);
  // 运镜按钮
  const cams = $('cams'); cams.innerHTML = '';
  for (const [id, label] of CAMERAS) {
    const b = document.createElement('button'); b.textContent = label; b.dataset.id = id;
    b.onclick = () => { cine.setStyle(id); markCam(id); setAuto(true); };
    cams.appendChild(b);
  }
  markCam(d.camera);
  const sel = $('particles'); sel.innerHTML = '';
  for (const [id, label] of PARTICLES) { const o = document.createElement('option'); o.value = id; o.textContent = '✦ ' + label; o.selected = id === d.particles; sel.appendChild(o); }
  const dp = S.depth;
  const moods = d.moods.map(m => MOODS.find(x => x[0] === m)?.[1]).filter(Boolean).join(' · ');
  $('meta').innerHTML = '';
  for (const line of [
    `情绪：${moods || '—'}`,
    `景深：${dp?.method === 'model' ? 'Depth Anything V2 · ' + dp.backend : '构图先验'}`,
    `导演：${d.source === 'claude' ? 'Claude' : '本地分析'}`,
  ]) { const div = document.createElement('div'); div.textContent = line; $('meta').appendChild(div); }
  $('hint').classList.remove('gone');
  setTimeout(() => $('hint').classList.add('gone'), 6000);
  setAuto(true);
  poke();
}

function markCam(id) { for (const b of $('cams').children) b.classList.toggle('on', b.dataset.id === id); }
cine.onShot = (s) => { if (S.mode === 'view' && s && !s.first) { /* 风格按钮表示"整体风格"，不跟随单个镜头 */ } };

function setAuto(on) { cine.setAuto(on); $('auto').classList.toggle('on', on); $('auto').textContent = on ? '▶' : '❚❚'; }
$('auto').onclick = () => setAuto(!cine.auto);
$('particles').onchange = (e) => S.world?.setParticles(e.target.value);
let depthView = false;
$('depthView').onclick = () => { depthView = !depthView; $('depthView').classList.toggle('on', depthView); };
$('letterbox').onclick = () => { document.body.classList.toggle('letterbox'); $('letterbox').classList.toggle('on'); };
$('npNext').onclick = () => A.player?.next();
$('npMute').onclick = () => {
  A.muted = !A.muted;
  A.master?.gain.setTargetAtTime(A.muted ? 0 : CONFIG.audio.masterVolume, A.ctx.currentTime, 0.15);
  A.player?.setEnabled(!A.muted);
  $('npMute').textContent = A.muted ? '🔇' : '🔊';
};
$('shot').onclick = screenshot;
$('rec').onclick = toggleRecord;
$('back').onclick = backToCreate;

function showNowPlaying(now) {
  if (!now) return;
  $('npTitle').textContent = now.title + (now.artist ? ' — ' + now.artist : '');
  const sub = $('npSub'); sub.textContent = '';
  if (now.kind === 'generative') sub.textContent = '实时生成的配乐 · 跟随画面情绪';
  else if (now.link) { const a = document.createElement('a'); a.href = now.link; a.target = '_blank'; a.rel = 'noopener'; a.textContent = now.attribution || now.link; sub.appendChild(a); }
  else sub.textContent = now.attribution || (now.kind === 'library' ? '我的曲库' : '');
  document.body.classList.add('playing');
}

async function backToCreate() {
  if (rec) stopRecord();
  await fade(true, 450);
  A.player?.stop();
  A.ambience?.set(null);
  disposeWorld();
  document.body.classList.remove('playing', 'letterbox', 'idle');
  $('letterbox').classList.remove('on');
  $('view').hidden = true; $('work').hidden = true; $('create').hidden = false;
  S.mode = 'create';
  await fade(false, 450);
}

function disposeWorld() {
  if (!S.world) return;
  scene.remove(S.world.group);
  S.world.dispose();
  S.world = null;
}

// 闲置隐藏 HUD（电影模式）
let idleTimer = 0;
function poke() { document.body.classList.remove('idle'); clearTimeout(idleTimer); idleTimer = setTimeout(() => { if (S.mode === 'view') document.body.classList.add('idle'); }, 3200); }
['pointermove', 'pointerdown', 'keydown', 'wheel'].forEach(t => window.addEventListener(t, poke, { passive: true }));

window.addEventListener('keydown', (e) => {
  if (S.mode !== 'view' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') return;
  const k = e.key.toLowerCase();
  if (k === ' ') { e.preventDefault(); setAuto(!cine.auto); }
  else if (k === 'n') A.player?.next();
  else if (k === 'm') $('npMute').click();
  else if (k === 'd') $('depthView').click();
  else if (k === 'l') $('letterbox').click();
  else if (k === 's') screenshot();
  else if (k === 'r') toggleRecord();
  else if (k === 'h') document.body.classList.toggle('idle');
  else if (k === 'escape') backToCreate();
  else if (/^[1-7]$/.test(k)) { const id = CAMERAS[Number(k) - 1][0]; cine.setStyle(id); markCam(id); setAuto(true); }
});

// ------------------------------------------------------------ 截图 / 录制 --
function fileBase() { return ('入画-' + (S.direction?.title || 'scene')).replace(/[\\/:*?"<>|]/g, ''); }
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
function startRecord() {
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
  rec = { mr, t: setTimeout(stopRecord, 60000) };
  $('rec').classList.add('rec');
  toast(A.player?.now?.analysed === false ? '开始录制（外链音乐无法录进视频，最长 60 秒）' : '开始录制（最长 60 秒，再按一次结束）');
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
  const dt = Math.min(0.05, clock.getDelta());
  A.player?.update(dt);                         // 不在观看页也要跑：回到创建页时的淡出靠它
  if (S.mode !== 'view' || !S.world) return;
  const mc = A.player?.clock() || { bpm: 90, level: 0 };
  S.world.update(dt, { pixelRatio: renderer.getPixelRatio(), level: mc.level || 0, energy: S.direction.energy });
  const dv = S.world.materials[0].uniforms.uDepthView;
  if (dv) S.world.setDepthView(dv.value + ((depthView ? 1 : 0) - dv.value) * Math.min(1, dt * 5));
  cine.update(dt, mc);
  if (bokeh) bokeh.uniforms.focus.value = cine.focus;
  grade.uniforms.uTime.value += dt;
  grade.uniforms.uFade.value = Math.min(1, grade.uniforms.uFade.value + dt / 1.6);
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
window.IF = { CONFIG, THREE, renderer, scene, camera, cine, S, A, generate, setImage };
