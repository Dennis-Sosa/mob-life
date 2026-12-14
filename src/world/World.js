// World：场景容器 + 碰撞 / 地面高度 / 可交互物体 / 每帧更新 的注册中心
import * as THREE from 'three';

export class World {
  constructor(scene) {
    this.scene = scene;
    this.colliders = [];      // { type:'box', minX,maxX,minZ,maxZ } | { type:'circle', x,z,r }
    this.platforms = [];      // { minX,maxX,minZ,maxZ,h, ramp?:{axis:'z',from,to,h0,h1} }
    this.interactables = [];  // { pos:Vector3, radius, label, action(game) }
    this.updaters = [];       // fn(dt, t)
    this.camBlockers = [];    // 相机避障用的 mesh
    this.npcs = [];
    this.anchors = {};        // 命名位置（相机 / 剧情用）
  }

  add(obj, parent = this.scene) { parent.add(obj); return obj; }

  // y 为底面高度；返回 mesh
  box(w, h, d, mat, x, y, z, opt = {}) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y + h / 2, z);
    if (opt.ry) m.rotation.y = opt.ry;
    m.castShadow = !!opt.cast;
    m.receiveShadow = opt.receive !== false;
    (opt.parent || this.scene).add(m);
    if (opt.collide) this.addBox(x - w / 2, x + w / 2, z - d / 2, z + d / 2);
    if (opt.block) this.camBlockers.push(m);
    return m;
  }

  addBox(minX, maxX, minZ, maxZ) {
    this.colliders.push({ type: 'box', minX, maxX, minZ, maxZ });
  }
  addCircle(x, z, r) { this.colliders.push({ type: 'circle', x, z, r }); }

  addPlatform(p) { this.platforms.push(p); }

  groundAt(x, z) {
    let h = 0;
    for (const p of this.platforms) {
      if (x < p.minX || x > p.maxX || z < p.minZ || z > p.maxZ) continue;
      if (p.ramp) {
        const { axis, from, to, h0, h1 } = p.ramp;
        const v = axis === 'z' ? z : x;
        const k = THREE.MathUtils.clamp((v - from) / (to - from), 0, 1);
        h = Math.max(h, h0 + (h1 - h0) * k);
      } else if (p.circle) {
        const dx = x - p.circle.x, dz = z - p.circle.z;
        if (dx * dx + dz * dz < p.circle.r * p.circle.r) h = Math.max(h, p.h);
      } else h = Math.max(h, p.h);
    }
    return h;
  }

  // 圆形角色与所有碰撞体做推出
  resolve(pos, radius) {
    for (let iter = 0; iter < 2; iter++) {
      for (const c of this.colliders) {
        if (c.type === 'box') {
          const cx = THREE.MathUtils.clamp(pos.x, c.minX, c.maxX);
          const cz = THREE.MathUtils.clamp(pos.z, c.minZ, c.maxZ);
          let dx = pos.x - cx, dz = pos.z - cz;
          const d2 = dx * dx + dz * dz;
          if (d2 < radius * radius) {
            if (d2 > 1e-8) {
              const d = Math.sqrt(d2);
              pos.x = cx + (dx / d) * radius; pos.z = cz + (dz / d) * radius;
            } else {
              // 在盒子内部：沿最短轴推出
              const l = pos.x - c.minX, r = c.maxX - pos.x, b = pos.z - c.minZ, f = c.maxZ - pos.z;
              const m = Math.min(l, r, b, f);
              if (m === l) pos.x = c.minX - radius; else if (m === r) pos.x = c.maxX + radius;
              else if (m === b) pos.z = c.minZ - radius; else pos.z = c.maxZ + radius;
            }
          }
        } else {
          const dx = pos.x - c.x, dz = pos.z - c.z;
          const rr = c.r + radius;
          const d2 = dx * dx + dz * dz;
          if (d2 < rr * rr && d2 > 1e-8) {
            const d = Math.sqrt(d2);
            pos.x = c.x + (dx / d) * rr; pos.z = c.z + (dz / d) * rr;
          }
        }
      }
    }
  }

  onUpdate(fn) { this.updaters.push(fn); }
  addInteractable(it) { this.interactables.push(it); return it; }

  update(dt, t) { for (const fn of this.updaters) fn(dt, t); }
}
