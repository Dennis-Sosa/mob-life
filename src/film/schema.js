// 剧照库数据结构 + 校验（后台页面、观看页、Node 服务端共用；不依赖 DOM）
// 短片由剧照库里的图拼成：每张图标一个用途（场景 / 群像 / 特写 / 物件），特写可以标出脸的位置，镜头会推近到那里。
//
// stills = { version, updatedAt, items: Still[] }
// Still  = { id, role, title, note, src, depth, depthMethod, focus, w, h }
//   role  : 用途，见 ROLES
//   title : 这个镜头的字幕（可空，空则用默认台词）
//   note  : 备注（出处等，只在后台显示）
//   src   : '/uploads/xxx.jpg' = 服务器 · 'idb:<key>' = 浏览器本地
//   depth : 预先算好的景深图（16 位，存在 PNG 的 R/G 两个通道里），同样是 '/uploads/…' 或 'idb:…'；空 = 播放时现算
//   depthMethod: 'model' | 'heuristic' | ''
//   focus : [x, y]（0..1，相对图片宽高）镜头推近的位置，比如一张脸；null = 自动
//   w, h  : 图片尺寸（像素）
import { isValidId, newId } from '../music/schema.js';

export const ROLES = [
  ['scene', '场景全景'],
  ['crew', '手下群像'],
  ['face', '打手特写'],
  ['prop', '老大视角'],
];
export const ROLE_IDS = ROLES.map(r => r[0]);
export const IMAGE_EXT = ['.jpg', '.jpeg', '.png', '.webp'];
export const MAX_IMAGE_MB = 12;
const LIMITS = { items: 120, title: 60, note: 200, src: 200 };

const str = (v, n) => (typeof v === 'string' ? v : v == null ? '' : String(v)).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
const num = (v, lo, hi, d) => { const x = Number(v); return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d; };

export function cleanStillSrc(src) {
  const s = str(src, LIMITS.src);
  if (/^\/?uploads\/[a-z0-9_.-]+$/i.test(s)) return s.startsWith('/') ? s : '/' + s;
  if (/^idb:[a-z0-9:_-]{1,64}$/i.test(s)) return s;
  return '';
}

export function cleanStill(t = {}) {
  const f = Array.isArray(t.focus) && t.focus.length === 2 ? t.focus.map(v => num(v, 0, 1, 0.5)) : null;
  return {
    id: isValidId(t.id) ? t.id : newId(),
    role: ROLE_IDS.includes(t.role) ? t.role : 'scene',
    title: str(t.title, LIMITS.title),
    note: str(t.note, LIMITS.note),
    src: cleanStillSrc(t.src),
    depth: cleanStillSrc(t.depth),
    depthMethod: ['model', 'heuristic'].includes(t.depthMethod) ? t.depthMethod : '',
    focus: f,
    w: Math.round(num(t.w, 0, 20000, 0)),
    h: Math.round(num(t.h, 0, 20000, 0)),
  };
}

// 去重 id、去掉没有图片的条目、裁剪数量
export function cleanStills(s = {}) {
  const seen = new Set();
  const items = [];
  for (const raw of Array.isArray(s.items) ? s.items.slice(0, LIMITS.items) : []) {
    const t = cleanStill(raw);
    if (!t.src) continue;
    if (seen.has(t.id)) t.id = newId();
    seen.add(t.id);
    items.push(t);
  }
  return {
    version: 1,
    updatedAt: typeof s.updatedAt === 'string' ? s.updatedAt.slice(0, 40) : new Date().toISOString(),
    items,
  };
}

export function countRoles(items = []) {
  const c = Object.fromEntries(ROLE_IDS.map(r => [r, 0]));
  for (const t of items) c[t.role] = (c[t.role] || 0) + 1;
  return c;
}
