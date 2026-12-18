// 旧版（Mob Life 黑帮赌场）曲库 → 新版"我的曲库"的一次性导入。
// 旧歌单是按赌场房间（cue）绑定的，新版按情绪匹配：启动时把旧歌单里已经有音频（上传或外链）的歌搬过来，
// 并按每首歌的风格打好情绪标签（按重要性排序，可以在曲库后台改）。
// 只导入一次：导入后写一个标记文件；之后在后台删掉的歌不会再被加回来。
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, basename } from 'node:path';

// 旧版 30 首（public/playlist.json 在改版前的内容）→ 情绪标签。先按 id 找，找不到再按歌名找
const MOODS = [
  ['t01', 'In My Dark Fitted', ['dark', 'grooving', 'suspenseful']],
  ['t02', 'Red Right Hand', ['dark', 'mysterious', 'suspenseful', 'eerie']],
  ['t03', 'Many Men (Wish Death)', ['dark', 'somber', 'intense']],
  ['t04', 'Big Rich Town', ['grooving', 'dark', 'relaxed']],
  ['t05', "Gangsta's Paradise", ['somber', 'dark', 'epic', 'mysterious']],
  ['t06', 'Push It to the Limit', ['driving', 'uplifting', 'epic', 'action']],
  ['t07', 'Dior', ['aggressive', 'dark', 'grooving', 'driving']],
  ['t08', 'Welcome to the Party', ['aggressive', 'grooving', 'intense', 'dark']],
  ['t09', 'Invincible', ['aggressive', 'dark', 'intense', 'driving']],
  ['t10', 'Christopher Walking', ['dark', 'grooving', 'aggressive']],
  ['t11', 'GATTI', ['aggressive', 'intense', 'driving', 'dark']],
  ['t12', 'Crazy Story', ['dark', 'suspenseful', 'grooving', 'somber']],
  ['t13', 'Took Her to the O', ['dark', 'suspenseful', 'grooving']],
  ['t14', 'Armed & Dangerous', ['aggressive', 'intense', 'driving', 'dark']],
  ['t15', 'Why He Told', ['dark', 'suspenseful', 'somber']],
  ['t16', 'Love Sosa', ['aggressive', 'intense', 'driving', 'dark']],
  ['t17', "I Don't Like", ['aggressive', 'intense', 'dark']],
  ['t18', 'Faneto', ['aggressive', 'intense', 'action', 'dark']],
  ['t19', 'PTSD', ['somber', 'dark', 'grooving']],
  ['t20', "Should've Ducked", ['aggressive', 'dark', 'grooving']],
  ['t21', 'Back in Blood', ['aggressive', 'dark', 'intense', 'grooving']],
  ['t22', 'Knife Talk', ['dark', 'eerie', 'suspenseful', 'aggressive']],
  ['t23', 'Jimmy Cooks', ['aggressive', 'grooving', 'intense', 'driving']],
  ['t24', 'Mob Ties', ['dark', 'grooving', 'somber']],
  ['t25', 'Mask Off', ['mysterious', 'grooving', 'dark', 'mystical']],
  ['t26', 'March Madness', ['somber', 'dark', 'grooving']],
  ['t27', 'Tony Montana', ['dark', 'aggressive', 'intense']],
  ['t28', 'Get Ugly', ['aggressive', 'intense', 'driving']],
  ['t29', 'Pure Cocaine', ['dark', 'grooving', 'aggressive']],
  ['t30', 'Sum 2 Prove', ['uplifting', 'driving', 'grooving']],
];
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const BY_ID = new Map(MOODS.map(([id, title, m]) => [id, { title, m }]));
const BY_TITLE = new Map(MOODS.map(([, title, m]) => [norm(title), m]));

export function moodsFor(t) {
  const byId = BY_ID.get(t.id);
  if (byId && norm(byId.title) === norm(t.title)) return byId.m;
  return BY_TITLE.get(norm(t.title)) || ['dark', 'grooving'];   // 不认识的歌：按黑帮说唱的大方向
}

// 旧歌单里有音频的歌 → 新曲目（已经在曲库里的地址不重复加；hasFile 判断上传的文件还在不在）
export function casinoTracks(old, current, hasFile = () => true) {
  const have = new Set((current.tracks || []).map(t => t.src).filter(Boolean));
  return (Array.isArray(old.tracks) ? old.tracks : [])
    .filter(t => t && typeof t.src === 'string' && t.src && !have.has(t.src) && hasFile(t.src))
    .map(t => ({
      id: t.id, title: t.title, artist: t.artist, source: t.source, note: t.note,
      moods: moodsFor(t), bpm: 0, src: t.src, start: t.start, volume: t.volume,
    }));
}

// 启动时调用：writePlaylist 由 index.mjs 传入（串行写入 + 校验 /uploads 文件确实存在）
export async function importCasinoUploads(dataDir, writePlaylist) {
  const backup = join(dataDir, 'playlist.casino-backup.json');
  const mark = join(dataDir, 'casino-import.done');
  if (!existsSync(backup) || existsSync(mark)) return;
  try {
    const old = JSON.parse(await readFile(backup, 'utf8'));
    const hasFile = (src) => !src.startsWith('/uploads/') || existsSync(join(dataDir, 'uploads', basename(src)));
    let added = [];
    await writePlaylist((cur) => {
      added = casinoTracks(old, cur, hasFile);
      return { ...cur, tracks: [...cur.tracks, ...added] };
    });
    await writeFile(mark, `${new Date().toISOString()} 导入 ${added.length} 首\n`);
    console.log(`  ➜  旧版曲库里有音频的 ${added.length} 首已导入"我的曲库"${added.length ? '：' + added.map(t => t.title).join(' / ') : ''}`);
  } catch (e) {
    console.warn('  ➜  旧版曲库导入失败（下次启动会再试）：', e.message);
  }
}
