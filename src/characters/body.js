// 人物工厂：有写实资源就用 Avatar（Ready Player Me + 动捕），否则回退到程序化 Humanoid
import { Avatar } from './Avatar.js';
import { Humanoid } from './Humanoid.js';
import { toHumanoid } from './factions.js';

let KIT = null;
export function setKit(kit) { KIT = kit; }
export function getKit() { return KIT; }
export function createBody(look = {}) {
  return KIT ? new Avatar(KIT, look) : new Humanoid(toHumanoid(look));
}
