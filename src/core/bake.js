// 静态合批：把不会动的网格按材质合并，大幅减少 draw call（几千 → 几百）
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function isDynamic(o) {
  for (let p = o; p; p = p.parent) {
    if (p.userData.dynamic || p.userData.humanoid) return true;
  }
  return false;
}

export function bakeStatic(scene, keep = new Set()) {
  scene.updateMatrixWorld(true);
  const buckets = new Map();
  const victims = [];
  scene.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.isReflector || keep.has(o)) return;
    const m = o.material;
    if (Array.isArray(m) || m.transparent || m.isShaderMaterial) return;
    if (isDynamic(o)) return;
    const g = o.geometry;
    if (!g.attributes.position || !g.attributes.normal || !g.attributes.uv) return;
    const key = m.uuid + '|' + o.castShadow + '|' + o.receiveShadow;
    if (!buckets.has(key)) buckets.set(key, { mat: m, cast: o.castShadow, recv: o.receiveShadow, geos: [] });
    let geo = g.index ? g.toNonIndexed() : g.clone();
    for (const name of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(name)) geo.deleteAttribute(name);
    geo.clearGroups();
    geo.applyMatrix4(o.matrixWorld);
    buckets.get(key).geos.push(geo);
    victims.push(o);
  });
  for (const o of victims) o.parent.remove(o);
  let made = 0;
  for (const b of buckets.values()) {
    const merged = mergeGeometries(b.geos, false);
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, b.mat);
    mesh.castShadow = b.cast; mesh.receiveShadow = b.recv;
    mesh.matrixAutoUpdate = false;
    scene.add(mesh);
    made++;
    for (const g of b.geos) g.dispose();
  }
  return { removed: victims.length, made };
}
