// 帮派 / 人群造型（全部为虚构组织）。每个 look() 返回一个“通用造型”对象：
//   写实人物（Avatar）直接使用；资源加载失败时自动转换给程序化人物（Humanoid）。
// 字段：sex, skin(0-4), top, bottom, shoes, hat('fedora'|'flatcap'|'beanie'|'cowboy'|null), hatColor, band,
//       hair('buzz'|'bald'|'none'), hairColor, beard, shades, chain('gold'|'silver'), cigar, mask('ski'|'bandana'),
//       maskColor, hood, height, build, tray, material{roughness}
let seed = 20240917;
export function rand() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
const pick = (a) => a[Math.floor(rand() * a.length)];
const chance = (p) => rand() < p;
const range = (a, b) => a + rand() * (b - a);

export const FACTIONS = {
  varga: {
    name: '瓦尔加家族', en: 'Varga Family', color: '#c9a24a',
    desc: '赌场的主人。意大利老派黑手党：深色细条纹西装、软呢礼帽、雪茄。',
    look: (o = {}) => ({
      sex: 'm', skin: pick([0, 1, 1, 2]), top: pick([0x15151a, 0x1d1d24, 0x24201c, 0x101012]), bottom: null,
      hat: chance(0.65) ? 'fedora' : null, hatColor: pick([0x111114, 0x1c1a18, 0x2e2a26]), band: pick([0x5a0a10, 0x0a0a0a, 0x3a2a1a]),
      hair: pick(['buzz', 'buzz', 'bald']), hairColor: pick([0x1a120c, 0x2a2420, 0x6a6a6a]), beard: chance(0.45), cigar: chance(0.35),
      shades: chance(0.2), height: range(0.97, 1.05), build: range(1.0, 1.12), ...o,
    }),
  },
  southside: {
    name: '南区黑钻帮', en: 'Southside Black Diamonds', color: '#e03a3a',
    desc: '芝加哥南区来的年轻人：帽衫、毛线帽、滑雪头套、金链子，说话带 drill 的狠劲。',
    look: (o = {}) => ({
      sex: 'm', skin: pick([2, 3, 3, 4, 4]), top: pick([0x111111, 0x2a2a2e, 0x5a0a0e, 0x1b2433, 0x3a3f46]), bottom: pick([0x1d2433, 0x111111, 0x2a2a2e]),
      shoes: pick([0xe8e8e8, 0x111111, 0xb01818]), hood: chance(0.6), hat: chance(0.55) ? 'beanie' : null, hatColor: pick([0x0c0c0c, 0x8a0d12, 0x2a2a2a]),
      mask: chance(0.3) ? 'ski' : null, maskColor: 0x0b0b0c, hair: 'buzz', hairColor: 0x0c0a08, chain: 'gold', shades: chance(0.25),
      height: range(0.97, 1.06), build: range(0.96, 1.1), material: { roughness: 0.85 }, ...o,
    }),
  },
  cartel: {
    name: '太阳卡特尔', en: 'Cartel del Sol', color: '#e8c070',
    desc: '从南边过来洗钱的人：米白色西装、宽檐帽、金链、墨镜，出手最阔。',
    look: (o = {}) => ({
      sex: 'm', skin: pick([1, 2, 2, 3]), top: pick([0xe8dcc0, 0xd8c8a8, 0xf0ead8, 0x3a2a1a]), bottom: pick([0xe8dcc0, 0xc8b898, 0x2a2018]),
      shoes: pick([0x3a2210, 0x1a1008]), hat: chance(0.7) ? 'cowboy' : null, hatColor: pick([0xe0d0b0, 0x2a2018, 0xc8b090]),
      beard: chance(0.7), hairColor: 0x120c08, hair: 'buzz', chain: 'gold', shades: chance(0.6), cigar: chance(0.3),
      height: range(0.96, 1.04), build: range(1.0, 1.15), ...o,
    }),
  },
  bratva: {
    name: '北极熊兄弟会', en: 'Polar Bear Brotherhood', color: '#8fb3d9',
    desc: '东欧来的“兄弟会”：黑皮夹克、报童帽或光头、银链，表情比西伯利亚还冷。',
    look: (o = {}) => ({
      sex: 'm', skin: 0, top: pick([0x0e0e10, 0x1a1614, 0x2a1e16]), bottom: pick([0x14161a, 0x22242a]), shoes: 0x0a0a0a,
      hat: chance(0.45) ? 'flatcap' : null, hatColor: pick([0x1a1a1a, 0x2a2622]), hair: pick(['buzz', 'bald', 'bald']), hairColor: pick([0x8a7050, 0x3a2a1a]),
      beard: chance(0.5), beardColor: pick([0x6a5038, 0x3a2a1a]), chain: chance(0.5) ? 'silver' : null, shades: chance(0.3),
      height: range(1.02, 1.09), build: range(1.1, 1.25), material: { roughness: 0.42 }, ...o,
    }),
  },
  yakuza: {
    name: '夜樱会', en: 'Yozakura-kai', color: '#ff7aa8',
    desc: '东京来的客人：黑白西装、墨镜、寸头，在 VIP 德州桌上一言不发。',
    look: (o = {}) => ({
      sex: 'm', skin: pick([0, 1]), top: pick([0xf0f0f0, 0x0c0c0e, 0x0c0c0e]), bottom: null, shoes: 0x0a0a0a,
      hair: 'buzz', hairColor: 0x0a0a0a, shades: chance(0.8), height: range(0.95, 1.02), build: range(0.98, 1.08), ...o,
    }),
  },
  soot: {
    name: '煤烟巷剃刀帮', en: 'Soot Row Razors', color: '#b0a090',
    desc: '工业城来的老派街头帮：报童帽、粗呢马甲、大衣，帽檐里藏着刀片。',
    look: (o = {}) => ({
      sex: 'm', skin: pick([0, 0, 1]), top: pick([0x3a342c, 0x4a4038, 0x2a2622, 0x38322a]), bottom: pick([0x2a2622, 0x3a342c]), shoes: 0x0e0a08,
      hat: 'flatcap', hatColor: pick([0x2a2622, 0x3a342c, 0x1e1c1a]), hair: 'buzz', hairColor: pick([0x2a1a10, 0x5a3a1a]),
      beard: chance(0.2), cigar: chance(0.3), height: range(0.97, 1.03), build: range(0.98, 1.08), material: { roughness: 0.9 }, ...o,
    }),
  },
  // 非帮派人群
  highroller: {
    name: '豪客', en: 'High Roller', color: '#d8d0c0',
    look: (o = {}) => ({
      sex: 'm', skin: pick([0, 1, 1, 2, 3]), top: pick([0x15151a, 0x2a2a30, 0x3a2a1a, 0x1a2230, 0x2e1a1e]), bottom: null,
      hat: chance(0.3) ? 'fedora' : null, hatColor: pick([0x111114, 0x3a3a3a, 0x5a4a3a]), hair: pick(['buzz', 'buzz', 'bald']), hairColor: pick([0x1a120c, 0x5a3a1a, 0x8a8a8a]),
      beard: chance(0.3), cigar: chance(0.3), shades: chance(0.1), height: range(0.95, 1.04), build: range(0.95, 1.15), ...o,
    }),
  },
  lady: {
    name: '名媛', en: 'Socialite', color: '#ff2a6d',
    look: (o = {}) => {
      const d = pick([0x8a0d12, 0x0a0a0a, 0xd4a64a, 0x1a1a3a, 0x3a0a3a, 0x0e2a22]);
      return { sex: 'f', skin: pick([0, 1, 1, 2, 3]), top: d, bottom: d, shoes: pick([0x0a0a0a, 0x8a0d12, 0xd4a64a]), hairColor: pick([0x120c08, 0x3a2010, 0xb08850, 0x6a1a0a]), height: range(0.97, 1.02), ...o };
    },
  },
  staff: {
    name: '赌场员工', en: 'Staff', color: '#d4a64a',
    look: (o = {}) => ({ sex: 'm', skin: pick([0, 1, 2, 3]), top: 0x0c0c0e, bottom: 0x0c0c0e, hair: 'buzz', hairColor: 0x1a120c, height: range(0.97, 1.02), ...o }),
  },
};

// ---- 资源加载失败时：把通用造型翻译给程序化人物
const HUMANOID_SKIN = [0xf0c9a5, 0xe0b08a, 0xc68e64, 0x8d5a3b, 0x5e3a24];
export function toHumanoid(L = {}) {
  const skin = HUMANOID_SKIN[L.skin ?? 1];
  const defined = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null));
  if (L.sex === 'f') return defined({ dress: L.top ?? 0x0a0a0a, hairStyle: 'long', hair: L.hairColor ?? 0x1a120c, skin, tray: L.tray, height: L.height ?? 1 });
  return defined({
    suit: L.top ?? 0x15151a, pants: L.bottom ?? undefined, skin,
    hat: L.hat ? (L.hatColor ?? 0x111111) : false, hatBand: L.band, glasses: !!(L.shades || L.mask), cigar: L.cigar,
    mustache: L.beard, hairStyle: L.hair === 'bald' ? 'bald' : undefined, hair: L.hairColor, build: L.build ?? 1, height: L.height ?? 1,
    tray: L.tray, gun: L.gun, pinstripe: L.pinstripe, tie: L.tie, shirt: L.shirt, coat: L.coat,
  });
}
