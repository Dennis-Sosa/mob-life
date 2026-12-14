// 共享材质库
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { woodTex, feltTex, damaskTex } from './textures.js';

const P = CONFIG.palette;

let M = null;
export function mats() {
  if (M) return M;
  M = {
    gold: new THREE.MeshStandardMaterial({ color: P.gold, metalness: 1, roughness: 0.28 }),
    goldBright: new THREE.MeshStandardMaterial({ color: P.goldBright, metalness: 1, roughness: 0.18, emissive: 0x3a2405, emissiveIntensity: 0.4 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xb8862f, metalness: 0.9, roughness: 0.4 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xdddddd, metalness: 1, roughness: 0.12 }),
    black: new THREE.MeshStandardMaterial({ color: 0x0a0a0c, metalness: 0.4, roughness: 0.35 }),
    lacquer: new THREE.MeshStandardMaterial({ color: 0x050506, metalness: 0.6, roughness: 0.15 }),
    obsidian: new THREE.MeshStandardMaterial({ color: 0x0d0c10, metalness: 0.2, roughness: 0.4 }),
    wood: new THREE.MeshStandardMaterial({ map: woodTex([1, 1]), roughness: 0.42, metalness: 0.05 }),
    woodDark: new THREE.MeshStandardMaterial({ map: woodTex([2, 1]), color: 0x8a6a5a, roughness: 0.38 }),
    felt: new THREE.MeshStandardMaterial({ map: feltTex(), roughness: 0.95 }),
    leatherRed: new THREE.MeshStandardMaterial({ color: 0x5a0a10, roughness: 0.5, metalness: 0.05 }),
    leatherBlack: new THREE.MeshStandardMaterial({ color: 0x111012, roughness: 0.45 }),
    velvet: new THREE.MeshStandardMaterial({ color: 0x4a0812, roughness: 0.9 }),
    wall: new THREE.MeshStandardMaterial({ map: damaskTex([6, 2]), roughness: 0.85 }),
    wallPlain: new THREE.MeshStandardMaterial({ color: 0x1a0d0c, roughness: 0.9 }),
    concrete: new THREE.MeshStandardMaterial({ color: 0x2a2724, roughness: 0.95 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x99aabb, metalness: 0, roughness: 0.05, transmission: 0, transparent: true, opacity: 0.18, depthWrite: false }),
    bottleGreen: new THREE.MeshStandardMaterial({ color: 0x1d4a22, roughness: 0.1, metalness: 0.2, emissive: 0x041206 }),
    bottleAmber: new THREE.MeshStandardMaterial({ color: 0x8a4a10, roughness: 0.1, metalness: 0.2, emissive: 0x1a0a02 }),
    bottleClear: new THREE.MeshStandardMaterial({ color: 0xbfc8d0, roughness: 0.05, metalness: 0.3, transparent: true, opacity: 0.55 }),
    crystal: new THREE.MeshStandardMaterial({ color: 0xfff1d6, emissive: 0xffc77a, emissiveIntensity: 2.2, metalness: 0.2, roughness: 0.05 }),
    bulb: new THREE.MeshBasicMaterial({ color: 0xfff0c8 }),
    redLamp: new THREE.MeshBasicMaterial({ color: 0xff2a3a }),
    cash: new THREE.MeshStandardMaterial({ color: 0x7fa36a, roughness: 0.8 }),
    cashBand: new THREE.MeshStandardMaterial({ color: 0xd8c48a, roughness: 0.6 }),
    paper: new THREE.MeshStandardMaterial({ color: 0xf1ead8, roughness: 0.9 }),
  };
  return M;
}

const _em = new Map();
// 自发光材质（默认按颜色+强度缓存共享；需要单独做动画时传 unique=true）
export function emissive(color, intensity = 2, unique = false) {
  const k = color + ':' + intensity;
  if (!unique && _em.has(k)) return _em.get(k);
  const m = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: color, emissiveIntensity: intensity, roughness: 0.5 });
  if (!unique) _em.set(k, m);
  return m;
}
