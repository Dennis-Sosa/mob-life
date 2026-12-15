// 黑曜皇庭 OBSIDIAN ROYALE —— 入口
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { createRenderer, addFloorReflection } from './core/renderer.js';
import { bakeStatic } from './core/bake.js';
import { World } from './world/World.js';
import { buildCasino } from './world/casino.js';
import { loadKit } from './characters/rpmKit.js';
import { setKit } from './characters/body.js';
import { AvatarLOD } from './characters/Avatar.js';
import { createStore } from './music/store.js';
import { Player } from './player/Player.js';
import { Tour } from './camera/Tour.js';
import { HUD } from './ui/HUD.js';
import { AudioEngine } from './audio/AudioEngine.js';
import { makeRain, makeSmoke, makeDust, makeMoneyRain } from './fx/particles.js';
import { updateShafts } from './fx/shafts.js';

// ----------------------------------------------------------- 画质偏好 -------
try {
  const h = location.hash.replace('#', '');
  const q = new URLSearchParams(location.search).get('q') || (h === 'low' || h === 'high' ? h : null) || localStorage.getItem('or-quality');
  if (q === 'low' || q === 'high') CONFIG.graphics.quality = q;
} catch (_) { /* 沙盒里 localStorage 可能不可用 */ }
if (CONFIG.graphics.quality === 'low') { CONFIG.graphics.pixelRatioMax = 1; }

const $ = (id) => document.getElementById(id);
const loadingBar = $('loadBar');
const setLoad = (p, msg) => { loadingBar.style.width = p + '%'; if (msg) $('loadMsg').textContent = msg; };

async function frame() { await new Promise(r => requestAnimationFrame(() => r())); }

async function boot() {
  setLoad(8, '点亮霓虹……');
  await frame();
  const { renderer, scene, camera, composer, bloom, grade } = createRenderer($('app'));
  const hud = new HUD();
  const audio = new AudioEngine();
  // 曲库：有 Node 后台走 API，否则存在浏览器本地
  audio.store = await createStore();
  console.info('[Obsidian Royale] 曲库模式：' + audio.store.mode);
  const world = new World(scene);

  // ----------------------------------------------------------- 游戏状态 ---
  const game = {
    cash: CONFIG.game.startingCash,
    flags: {},
    drunk: 0,
    sfx: (n) => audio.play(n),
    music: { boost: (v) => audio.ready && audio.music.boost(v) },
    toast: (t, k) => hud.toast(t, k),
    say: (who, text) => { hud.subtitle(text, who, 4.2); },
    spend(v) {
      if (this.cash < v) { hud.toast('钱不够了。去点钞房想想办法？', 'lose'); audio.play('lose'); return false; }
      this.cash -= v; hud.setCash(this.cash); audio.play('chips'); return true;
    },
    earn(v) { this.cash += v; hud.setCash(this.cash); },
    drink() { this.drunk = Math.min(1.2, this.drunk + 0.45); },
    moneyRain(at) {
      const p = at || player.pos;
      money.burst({ x: p.x, y: p.y, z: p.z, groundY: world.groundAt(p.x, p.z) });
      audio.play('money'); audio.play('jackpot');
      audio.music.boost?.(1);
      for (const n of world.npcs) {
        if (n.patrol || n.anim.startsWith('sit')) continue;
        if (n.pos.distanceTo(p) < 7) { n.h.setAnim('cheer'); setTimeout(() => n.h.setAnim(n.anim), 3500); }
      }
    },
  };
  hud.setCash(game.cash);

  // 写实人物（Ready Player Me + 动捕）。加载失败 / 被禁用（#mannequin）时回退程序化人物
  if (!location.hash.includes('mannequin')) {
    setLoad(14, '人物入场：读取写实模型与动作捕捉……');
    try {
      const kit = await loadKit((p) => setLoad(14 + p * 10));
      setKit(kit);
      console.info('[Obsidian Royale] 写实人物已加载，来源：' + kit.source);
    } catch (e) {
      console.warn('[Obsidian Royale] 写实人物加载失败，回退程序化人物：', e.message);
    }
  }

  setLoad(25, '布置赌桌……');
  await frame();
  buildCasino(world, game);

  setLoad(55, '请人物入场……');
  await frame();
  const player = new Player(world, camera, renderer.domElement);
  player.onStep = () => audio.play('step');

  // 粒子
  const rain = makeRain(scene);
  const dust = makeDust(scene);
  const smokeEmitters = [
    { x: 0, y: 1.6, z: -3, r: 1.6, h: 5.5 }, { x: -7.5, y: 1.5, z: 6.5, r: 1.3, h: 5 }, { x: 7.5, y: 1.5, z: 6.5, r: 1.3, h: 5 },
    { x: -7.5, y: 1.5, z: -11, r: 1.2, h: 5 }, { x: 7.5, y: 1.5, z: -11, r: 1.2, h: 5 }, { x: 20, y: 2.2, z: 3, r: 1.2, h: 3 },
    { x: -8.8, y: 2.6, z: -22.4, r: 1.2, h: 4 }, { x: 29, y: 1.4, z: -11, r: 1.2, h: 2 }, { x: 0, y: 2.6, z: -28, r: 0.8, h: 3 },
    { x: -18, y: 1.5, z: -13, r: 1.6, h: 5 },
  ];
  const smoke = makeSmoke(scene, smokeEmitters, 220);
  const money = makeMoneyRain(scene);

  setLoad(70, '合并静态几何……');
  await frame();
  const baked = bakeStatic(scene, new Set(world.camBlockers));
  console.info('[bake]', baked);

  setLoad(82, '打磨大理石……');
  await frame();
  // 大理石镜面反射
  const refl = addFloorReflection(scene, 48, 48, 0, -6);
  if (refl) scene.traverse((o) => { if (o.userData.noReflect) refl.userData.hide.push(o); });
  if (refl) refl.userData.people = [...world.npcs.map(n => [n.root, n.h.mesh]), [player.root, player.h.mesh]].filter(([, m]) => m);
  // 环境反射：从赌场中心拍一张全景作为金属/漆面的反射源
  const pmrem = new THREE.PMREMGenerator(renderer);
  if (refl) refl.visible = false;
  const envRT = pmrem.fromScene(scene, 0.035, 0.1, 80, { position: new THREE.Vector3(0, 3, -2), size: 256 });
  if (refl) refl.visible = true;
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.55;

  setLoad(100, '欢迎光临');
  await frame();

  const tour = new Tour(camera, hud);
  let mode = 'menu';
  let menuT = 0;

  // ----------------------------------------------------------- 菜单 -------
  const menu = $('menu');
  document.body.classList.add('ready');
  $('loading').classList.add('off');

  // ----------------------------------------------------------- 正在播放 ---
  const CUE_NAMES = { street: '雨夜街道', entrance: '进门 → 大厅', main: '主厅', roulette: '中央轮盘', slots: '头奖长廊', stage: '夜莺舞台', bar: '夜曲酒吧', lounge: '卡座区', counting: '点钞房', vip: 'VIP 贵宾层', office: '教父办公室' };
  audio.onNowPlaying = (t, kind) => {
    $('npTitle').textContent = `${t.title} — ${t.artist}`;
    const sub = [t.source, t.cue ? '场景：' + CUE_NAMES[t.cue] : ''].filter(Boolean).join(' · ');
    $('npSub').textContent = sub;
    if (kind === 'beat' || kind === 'error') { const b = document.createElement('b'); b.textContent = (sub ? ' · ' : '') + (kind === 'error' ? '音频加载失败，' : '') + '占位节拍（后台上传音频后替换）'; $('npSub').append(b); }
    $('np').classList.add('on');
    admin?.renderList();
  };
  $('npNext').addEventListener('click', () => { audio.init(); audio.music.next(); });

  // ----------------------------------------------------------- 曲库后台 ---
  let admin = null;
  async function openAdmin() {
    if (!admin) {
      const { AdminPanel } = await import('./music/AdminPanel.js');
      audio.init();
      await audio.musicReady;
      admin = new AdminPanel($('adminOverlay'), audio.store, { director: audio.music, onClose: () => { if (mode === 'free') player.enabled = true; } });
    }
    if (document.pointerLockElement) document.exitPointerLock();
    player.enabled = false;
    admin.open();
  }
  $('btnPlaylist').addEventListener('click', openAdmin);
  $('btnPlaylistMenu').addEventListener('click', openAdmin);

  function beginTour() {
    audio.init(); audio.resume();
    audio.musicReady?.then(() => audio.music.startTour(CONFIG.audio.tourCues));
    menu.classList.add('off');
    mode = 'tour';
    document.body.classList.add('touring');
    const pose = player.computeCamera(1, true);
    tour.start({ pos: pose.pos.clone(), target: pose.target.clone() }, () => enterFree());
  }
  function enterFree() {
    mode = 'free';
    document.body.classList.remove('touring');
    document.body.classList.add('free');
    player.enabled = true;
    player.computeCamera(1, true);
    hud.toast('点击画面锁定视角 · WASD 移动 · E 交互 · H 帮助');
    lastZone = null;
    audio.startMusic(zoneAt(player.pos));
  }
  $('btnTour').addEventListener('click', () => { audio.init(); audio.play('ui'); beginTour(); });
  $('btnFree').addEventListener('click', () => {
    audio.init(); audio.resume(); audio.play('ui');
    menu.classList.add('off'); enterFree();
  });
  $('btnSkip').addEventListener('click', () => tour.skip());
  $('btnQuality').textContent = '画质：' + (CONFIG.graphics.quality === 'high' ? '高' : '低');
  $('btnQuality').addEventListener('click', () => {
    const next = CONFIG.graphics.quality === 'high' ? 'low' : 'high';
    try { localStorage.setItem('or-quality', next); } catch (_) { /* ignore */ }
    location.hash = next;
    location.reload();
  });
  $('btnMusic').addEventListener('click', () => { audio.init(); const on = audio.toggleMusic(); $('btnMusic').classList.toggle('muted', !on); });
  $('btnHelp').addEventListener('click', () => $('help').classList.toggle('on'));
  $('help').addEventListener('click', () => $('help').classList.remove('on'));

  // ----------------------------------------------------------- 按键 -------
  addEventListener('keydown', (e) => {
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if (!$('adminOverlay').hidden) { if (e.code === 'Escape') admin?.close(); return; }
    audio.resume();
    if (e.code === 'KeyP') { openAdmin(); return; }
    if (e.code === 'KeyN' && audio.ready) { audio.music.next(); return; }
    if (mode === 'tour' && (e.code === 'Space' || e.code === 'Escape' || e.code === 'Enter')) { tour.skip(); return; }
    if (mode !== 'free') { if (mode === 'menu' && e.code === 'Enter') beginTour(); return; }
    if (e.code === 'KeyE') interact();
    if (e.code === 'KeyM') { if (game.spend(CONFIG.game.makeItRainCost)) { game.moneyRain(); hud.toast('撒钱！', 'win'); } }
    if (e.code === 'KeyB') { const on = audio.toggleMusic(); $('btnMusic').classList.toggle('muted', !on); }
    if (e.code === 'KeyH') $('help').classList.toggle('on');
    if (e.code === 'KeyT') {
      player.enabled = false; mode = 'tour'; document.body.classList.remove('free'); document.body.classList.add('touring');
      player.pos.set(CONFIG.player.spawn.x, 0, CONFIG.player.spawn.z); player.pos.y = world.groundAt(player.pos.x, player.pos.z);
      player.yaw = player.camYaw = CONFIG.player.spawn.yaw; player.camPitch = -0.12;
      const pose = player.computeCamera(1, true);
      audio.music?.startTour(CONFIG.audio.tourCues);
      tour.start({ pos: pose.pos.clone(), target: pose.target.clone() }, () => enterFree());
    }
  });
  renderer.domElement.addEventListener('click', () => audio.resume());
  $('touchE').addEventListener('touchstart', (e) => { e.preventDefault(); interact(); }, { passive: false });

  // ----------------------------------------------------------- 交互 -------
  let focus = null;
  function findFocus() {
    let best = null, bd = 1e9;
    for (const it of world.interactables) {
      const dx = it.pos.x - player.pos.x, dz = it.pos.z - player.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < it.radius && Math.abs(it.pos.y - player.pos.y) < 1.0 && d < bd) { bd = d; best = { type: 'it', it }; }
    }
    if (best) return best;
    for (const n of world.npcs) {
      if (!n.lines.length) continue;
      const d = Math.hypot(n.pos.x - player.pos.x, n.pos.z - player.pos.z);
      if (d < 1.9 && Math.abs(n.pos.y - player.pos.y) < 1.0 && d < bd) { bd = d; best = { type: 'npc', n }; }
    }
    return best;
  }
  function interact() {
    if (!focus) return;
    if (focus.type === 'it') focus.it.action();
    else {
      const n = focus.n;
      const line = n.nextLine();
      if (line) { hud.bubble(n, line, 4); audio.play('ui'); }
      n.speechCooldown = 6;
      // 站着的人说话时换成说话动作（动捕），4 秒后恢复
      if (!n.patrol && ['idle', 'guard', 'smoke'].includes(n.anim)) {
        n.h.setAnim('talk'); clearTimeout(n._talkT); n._talkT = setTimeout(() => n.h.setAnim(n.anim), 4000);
      }
    }
  }

  // ----------------------------------------------------------- 区域 -------
  const ZONES = {
    street: ['雨夜街道', 'VIA NERA · 凌晨 1:47'], main: ['主厅', 'THE GRAND FLOOR'], roulette: ['中央轮盘', 'LA ROUE NOIRE'],
    slots: ['头奖长廊', 'JACKPOT ALLEY'], stage: ['夜莺舞台', 'NIGHTINGALE STAGE'], bar: ['夜曲酒吧', 'BAR NOCTURNE'],
    lounge: ['卡座区', 'THE LOUNGE'], counting: ['点钞房', '员工止步 · STAFF ONLY'], vip: ['VIP 贵宾层', 'THE HIGH TABLE'], office: ['教父办公室', 'DON VARGA'],
  };
  function zoneAt(p) {
    if (p.z > 18.4) return 'street';
    if (p.x > 24.3) return 'counting';
    if (Math.abs(p.x) < 7 && p.z < -24.6 && p.y > 0.8) return 'office';
    if (p.z < -19 && Math.abs(p.x) < 14 && p.y > 0.8) return 'vip';
    if (p.x < -14.8 && p.z > -6.5 && p.z < 13.5) return 'slots';
    if (Math.hypot(p.x + 18.5, p.z + 13) < 4.2) return 'stage';
    if (p.x > 15.5 && p.z > -8 && p.z < 9) return 'bar';
    if (p.x > 13 && p.z > 10) return 'lounge';
    if (Math.hypot(p.x, p.z + 3) < 5.4) return 'roulette';
    return 'main';
  }
  let lastZone = null, zoneHold = 0;

  // ----------------------------------------------------------- 自适应画质 --
  let perfAcc = 0, perfN = 0, prScale = 1;
  const basePR = renderer.getPixelRatio();

  // ----------------------------------------------------------- 主循环 -----
  const timer = new THREE.Timer();
  let chatterCD = 3;
  const camPos = new THREE.Vector3();
  function loop(now) {
    requestAnimationFrame(loop);
    timer.update(now);
    const dt = Math.min(0.05, timer.getDelta());
    const t = timer.getElapsed();

    world.update(dt, t);
    AvatarLOD.frame++; AvatarLOD.cam.copy(camera.position);
    for (const n of world.npcs) n.update(dt, mode === 'free' ? player.pos : null);
    player.update(dt);

    if (mode === 'menu') {
      menuT += dt;
      const a = menuT * 0.035;
      camera.position.set(Math.sin(a) * 14, 6.5 + Math.sin(menuT * 0.2) * 0.8, 36 + Math.cos(a) * 4);
      camera.lookAt(0, 5.5, 18);
    } else if (mode === 'tour') {
      tour.update(dt);
      if (audio.ready) audio.music.tourTime(tour.t);
    } else {
      player.applyCamera();
      if (game.drunk > 0) camera.rotateZ(Math.sin(t * 0.8) * 0.05 * Math.min(1, game.drunk));
      focus = findFocus();
      hud.prompt(focus ? (focus.type === 'it' ? focus.it.label() : `[E] 与 ${focus.n.name} 交谈`) : null);
      // 区域标题
      const z = zoneAt(player.pos);
      if (audio.ready) audio.music.setZone(z);
      if (z !== lastZone) { zoneHold += dt; if (zoneHold > 0.35) { lastZone = z; zoneHold = 0; hud.zone(...ZONES[z]); } } else zoneHold = 0;
      // NPC 主动搭话
      chatterCD -= dt;
      if (chatterCD <= 0) {
        for (const n of world.npcs) {
          if (n.speechCooldown > 0 || !n.lines.length) continue;
          const d = n.pos.distanceTo(player.pos);
          if (d < 2.6 && Math.random() < 0.5) { hud.bubble(n, n.nextLine(), 3.5); n.speechCooldown = 12; chatterCD = 2.5; break; }
        }
        if (chatterCD <= 0) chatterCD = 0.7;
      }
      // 自适应分辨率
      perfAcc += dt; perfN++;
      if (perfN >= 120) {
        const avg = perfAcc / perfN; perfAcc = 0; perfN = 0;
        if (avg > 0.03 && prScale > 0.55) { prScale -= 0.15; renderer.setPixelRatio(basePR * prScale); composer.setPixelRatio?.(basePR * prScale); composer.setSize(innerWidth, innerHeight); }
      }
    }
    game.drunk = Math.max(0, game.drunk - dt * 0.03);
    grade.uniforms.uDrunk.value = Math.min(1, game.drunk);
    grade.uniforms.uTime.value = t;

    // 声音随位置变化
    camera.getWorldPosition(camPos);
    const inside = THREE.MathUtils.clamp((19.6 - camPos.z) / 2.5, 0, 1);
    const muffle = camPos.x > 24.4 ? 0.72 : (Math.abs(camPos.x) < 7 && camPos.z < -24.6 && camPos.y > 1.2 ? 0.4 : 0);
    audio.setLocation(inside, muffle);
    audio.update(dt);

    rain.update(t); dust.update(t); smoke.update(dt, t); money.update(dt, t); updateShafts(t);
    hud.update(dt, camera);
    composer.render(dt);
  }
  loop();

  // 调试入口（方便其他 agent / 控制台调参）
  window.OR = { CONFIG, scene, camera, renderer, world, player, tour, audio, game, bloom, grade, hud, beginTour, enterFree };
}

boot().catch((e) => {
  console.error(e);
  const m = document.getElementById('loadMsg');
  if (m) m.textContent = '启动失败：' + (e?.message || e) + '（需要支持 WebGL2 的浏览器）';
});
