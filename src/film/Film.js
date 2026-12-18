// 教父短片：从剧照库挑 6 张图 + 1 个收尾镜头，连成 60–90 秒的一组镜头，用"你"的视角拍。
//   开场全景推进 → 横移扫过一排手下 → 两个打手的脸部特写（推近到后台标好的脸）→ 老大视角的物件 → 群像 → 拉开 + 片名卡
// 镜头在配乐的小节线上硬切。所有剧照（图片 + 预先算好的景深）在开演前就读进内存；
// 下一个镜头的 3D 场景在当前镜头快结束时（CONFIG.film.prebuild 秒前）先搭好、不显示，小节线一到直接换上，切点不被搭场景耽误。
//
// 用法：
//   const film = new Film({ renderer, scene, cine, store, onShot, onCaption, onTitle, onEnd });
//   await film.prepare(items, { name, seed, onProgress });   // 排镜头、读入所有剧照、把缺景深的先算好
//   await film.start(direction);                             // 第一个镜头
//   每帧 film.update(dt, player.clock())                     // 到点就切
//   film.skip() 跳到下一个镜头；film.stop({ release }) 停止
import { CONFIG } from '../config.js';
import { World } from '../scene/World.js';
import { loadImage, imageStats } from '../vision/image.js';
import { estimateDepth } from '../vision/depth.js';
import { decodeDepthPNG } from './depthCodec.js';

// 默认台词（第二人称："你"就是老大）。后台给剧照写了字幕时用后台的
const LINES = {
  scene: ['这座城今晚的灯，为你一个人亮着。', '所有的门，都会为你打开。', '整条街都知道，你回来了。'],
  crew: ['他们站成一排，等你开口。', '这些人，都是你的人。', '没有人敢先动。'],
  face: ['他跟了你十年，从来没问过为什么。', '他的眼神只认一个人——你。', '一句话，他就会替你去办。', '他记得你定下的每一条规矩。'],
  prop: ['规矩，由你来定。', '生意归生意，家族归家族。', '这张桌子，只有你能坐。'],
};
// 某种用途的剧照不够时，按这个顺序找别的补位
// 同一张剧照被重复使用时（剧照不够），换一种运镜
const ALT = { push: ['orbit', 'crane'], drift: ['orbit', 'push'], closeup: ['orbit', 'push'], crane: ['drift', 'push'] };
const FALLBACK = { scene: ['crew', 'prop', 'face'], crew: ['scene', 'face', 'prop'], face: ['crew', 'scene', 'prop'], prop: ['scene', 'crew', 'face'] };

function rng(seed) {
  let h = 2166136261;
  for (const ch of String(seed)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
}
const shuffle = (a, R) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

export function familyTitle(name) {
  const n = String(name || '').trim();
  if (!n) return '家族';
  return /^[\u3400-\u9fff]{1,2}$/.test(n) ? `${n}氏家族` : `${n} 家族`;
}

// 剧照 → 镜头表：[{ still, role, camera, bars, caption, finale }]
export function planShots(items, seed) {
  const F = CONFIG.film, R = rng(seed);
  const pools = {};
  for (const t of shuffle(items.slice(), R)) (pools[t.role] ||= []).push(t);
  const uses = new Map(items.map(t => [t.id, 0]));
  const lines = Object.fromEntries(Object.entries(LINES).map(([k, v]) => [k, shuffle(v.slice(), R)]));
  let last = null;
  const said = {};                                  // 每种用途已经用了几句默认台词
  const take = (role) => {
    for (const r of [role, ...FALLBACK[role]]) {
      const t = (pools[r] || []).find(x => uses.get(x.id) === 0);
      if (t) return t;
    }
    // 都用过了：挑用得最少、且不和上一个镜头重复的
    const all = items.slice().sort((a, b) => uses.get(a.id) - uses.get(b.id) || (a.role === role ? -1 : 0));
    return all.find(t => t !== last) || all[0];
  };
  const shot = (t, finale = false) => {
    uses.set(t.id, uses.get(t.id) + 1); last = t;
    const S = finale ? F.finale : F.shots[t.role];
    const pool = lines[t.role];
    const line = finale ? '' : t.title || pool[(said[t.role] = (said[t.role] || 0) + 1) % pool.length];
    const cams = finale ? [S.camera] : [S.camera, ...(ALT[S.camera] || [])];
    return { still: t, role: t.role, camera: cams[(uses.get(t.id) - 1) % cams.length], bars: S.bars, finale, caption: line || '' };
  };
  const out = F.plan.map(role => shot(take(role)));
  // 收尾：优先用群像，其次全景（尽量不和上一个镜头同一张）
  const end = [...(pools.crew || []), ...(pools.scene || []), ...items].find(t => t !== last) || items[0];
  out.push(shot(end, true));
  return out;
}

export class Film {
  constructor({ renderer, scene, cine, store, onShot = () => {}, onCaption = () => {}, onTitle = () => {}, onEnd = () => {} }) {
    Object.assign(this, { renderer, scene, cine, store, onShot, onCaption, onTitle, onEnd });
    this.shots = []; this.i = -1; this.world = null; this.assets = new Map(); this.running = false;
  }

  // 图片 + 景深（后台预先算好的 PNG；没有就现算）+ 画面统计
  async _load(shot, { hasApi = false, onStatus } = {}) {
    const t = shot.still;
    if (this.assets.has(t.id)) return this.assets.get(t.id);
    const p = (async () => {
      const url = await this.store.stillURL(t.src);
      if (!url) throw new Error('剧照文件找不到了');
      const image = await loadImage(url);
      let depth = null;
      const durl = t.depth ? await this.store.stillURL(t.depth) : null;
      if (durl) {
        try { depth = { ...(await decodeDepthPNG(durl)), method: t.depthMethod || 'model', backend: '预先计算' }; } catch (e) { console.warn('[film] 景深图读取失败，改为现算', e); }
      }
      if (!depth) depth = await estimateDepth(image, { hasApi, onStatus });
      return { image, depth, stats: imageStats(image) };
    })();
    this.assets.set(t.id, p);
    p.catch(() => this.assets.delete(t.id));
    return p;
  }

  // 排镜头 + 预加载：短片里用到的每张剧照都在这里读好（放映时再解码图片会和渲染抢主线程，切镜头会卡），
  // 缺景深的也在这里算好（推理会卡住画面）
  async prepare(items, { name = '', seed = '', hasApi = false, onProgress = () => {} } = {}) {
    if (!items.length) throw new Error('剧照库是空的');
    this.name = name;
    this.shots = planShots(items, seed + '|' + name);
    const need = [...new Set(this.shots.map(s => s.still))];
    for (const [k, still] of need.entries()) {
      onProgress(k / need.length, `读取剧照 ${k + 1}/${need.length}`);
      const shot = this.shots.find(s => s.still === still);
      await this._load(shot, { hasApi, onStatus: (st) => onProgress(k / need.length, st.stage === 'model' ? `下载深度模型 ${Math.round((st.progress || 0) * 100)}%` : `估计景深 ${k + 1}/${need.length}`) });
    }
    onProgress(1, '');
    return this.shots;
  }

  async start(direction) {
    this.dir = direction;
    this.running = true; this.ended = false;
    this.i = -1; this.cutASAP = false;
    this._drop();
    while (!this.pending && this.shots.length && this.running) await this._build(0);   // 读不出来的剧照会被拿掉，再试下一张
    if (!this.pending) throw new Error('剧照都读取失败了');
    this._swap();
  }

  // release：连同缓存的图片 / 景深一起释放（离开放映时）；重播时留着，不用重新读
  stop({ release = true } = {}) {
    this.running = false;
    this._dispose();
    this._drop();
    if (release) this.assets.clear();
  }

  get current() { return this.shots[this.i] || null; }

  // 跳到下一个镜头（收尾镜头上就直接结束）
  skip() {
    if (!this.running || !this.world) return;
    const shot = this.current;
    if (shot.finale) { this.t = Math.max(this.t, shot.dur); return; }
    this.cutASAP = true;
    this._build(this.i + 1);
  }

  _dispose() {
    if (!this.world) return;
    this.scene.remove(this.world.group);
    this.world.dispose();
    this.world = null;
  }

  // 扔掉搭好但还没用上的场景
  _drop() {
    if (this.pending) { this.pending.world.dispose(); this.pending = null; }
    this.building = null;
  }

  // 先把第 i 个镜头的 3D 场景搭好（不放进画面）。搭场景是同步的大计算，会卡一下，所以在镜头末尾提前做
  _build(i) {
    if (this.pending?.i === i) return Promise.resolve(this.pending);
    if (this.building?.i === i) return this.building.p;
    const shot = this.shots[i];
    if (!shot) return Promise.resolve(null);
    const job = { i };
    job.p = (async () => {
      const a = await this._load(shot);
      if (!this.running || this.building !== job) return null;
      const d = { ...this.dir, camera: shot.camera };
      const world = new World({ renderer: this.renderer, image: a.image, depth: a.depth, direction: d, stats: a.stats, pano: false });
      if (i > 0) world.reveal = 0.999;            // 只有开场是"照片长出景深"，之后都是直接切进 3D
      this.pending = { i, world, d };
      this.building = null;
      return this.pending;
    })().catch((e) => {
      // 这张剧照读不出来：从镜头表里拿掉，接着放下一个
      console.error('[film] 镜头搭建失败，跳过', e);
      if (this.building === job) this.building = null;
      this.shots.splice(i, 1);
      if (this.running && i === this.i + 1 && !this.shots[i]) this._finish();
      return null;
    });
    this.building = job;
    return job.p;
  }

  // 切：换上搭好的场景（很快，不卡）
  _swap() {
    const p = this.pending;
    if (!p || !this.running) return;
    this.pending = null; this.cutASAP = false;
    this._dispose();
    const shot = this.shots[p.i];
    this.world = p.world;
    this.scene.add(p.world.group);
    const f = shot.still.focus;
    const bar = 240 / (this._bpm || 90), F = CONFIG.film;
    shot.dur = Math.min(F.maxShot, Math.max(F.minShot, shot.bars * bar));
    this.cine.setScene(p.world, p.d, shot.still.id + p.i, {
      type: shot.camera, dur: shot.dur, hold: true,
      subject: f ? p.world.pointAt(f[0], f[1]) : null,
    });
    this.cine.setAuto(true);
    this.i = p.i; this.t = 0;
    if (shot.finale) this.titleShown = false;
    this.onShot(p.i, this.shots.length, shot);
    this.onCaption(shot.caption, shot);
  }

  _finish() {
    if (this.ended) return;
    this.ended = true;
    this.cine.setAuto(false);
    this.onEnd();
  }

  // clock：MusicPlayer.clock() → { bpm, bar, analysed, playing }
  update(dt, clock = {}) {
    if (!this.running) return;
    if (clock.bpm > 0) this._bpm = clock.bpm;
    const barNow = Math.floor(clock.bar || 0);
    const crossed = this._bar != null && barNow !== this._bar;
    this._bar = barNow;
    if (!this.world || this.ended) return;
    this.t += dt;
    const shot = this.current, F = CONFIG.film;
    if (this.cutASAP) { if (this.pending) this._swap(); else this._build(this.i + 1); return; }   // 等场景搭好就切
    if (shot.finale) {
      if (!this.titleShown && this.t >= shot.dur * F.titleAt) { this.titleShown = true; this.onTitle(familyTitle(this.name)); }
      if (this.t >= shot.dur) this._finish();
      return;
    }
    if (this.t >= shot.dur - F.prebuild) this._build(this.i + 1);
    if (this.t < shot.dur) return;
    // 到点了：配乐在响就等下一条小节线（最多再等一小节），否则直接切
    const beatSync = clock.analysed && clock.playing;
    const late = this.t >= shot.dur + 240 / (this._bpm || 90);
    if (beatSync && !crossed && !late) return;
    if (this.pending) this._swap(); else this.cutASAP = true;
  }
}
