// NPC：人物 + 行为（静止动作 / 巡逻 / 跟随路径）+ 台词
import * as THREE from 'three';
import { Humanoid } from './Humanoid.js';

export class NPC {
  /**
   * @param world
   * @param cfg { name, look:{...Humanoid opts}, pos:[x,z], yaw, y, anim, patrol:[[x,z],...], speed, lines:[], talk:bool }
   */
  constructor(world, cfg) {
    this.world = world;
    this.cfg = cfg;
    this.name = cfg.name || '';
    this.h = new Humanoid(cfg.look || {});
    if (cfg.sitH) this.h.sitH = cfg.sitH;
    this.root = this.h.root;
    this.pos = new THREE.Vector3(cfg.pos[0], cfg.y ?? 0, cfg.pos[1]);
    this.yaw = cfg.yaw ?? 0;
    this.anim = cfg.anim || 'idle';
    this.h.setAnim(this.anim);
    this.lines = cfg.lines || [];
    this.lineIdx = Math.floor(Math.random() * Math.max(1, this.lines.length));
    this.patrol = cfg.patrol ? cfg.patrol.map(([x, z]) => new THREE.Vector3(x, 0, z)) : null;
    this.pi = 0; this.wait = Math.random() * 2;
    this.speed = cfg.speed ?? 1.3;
    this.curSpeed = 0;
    this.fixedY = cfg.y;
    this.lookAtPlayer = cfg.lookAtPlayer ?? false;
    this.baseYaw = this.yaw;
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.yaw;
    world.scene.add(this.root);
    world.npcs.push(this);
    this.speechCooldown = 0;
    this.headHeight = 1.95 * (cfg.look?.height ?? 1) + (cfg.y ?? 0);
  }

  nextLine() {
    if (!this.lines.length) return null;
    const l = this.lines[this.lineIdx % this.lines.length];
    this.lineIdx++;
    return l;
  }

  update(dt, playerPos) {
    if (this.patrol) {
      const target = this.patrol[this.pi];
      const d = new THREE.Vector3(target.x - this.pos.x, 0, target.z - this.pos.z);
      const dist = d.length();
      if (this.wait > 0) {
        this.wait -= dt;
        this.curSpeed = THREE.MathUtils.lerp(this.curSpeed, 0, dt * 6);
        this.h.setAnim(this.cfg.pauseAnim || 'idle');
      } else if (dist < 0.15) {
        this.pi = (this.pi + 1) % this.patrol.length;
        this.wait = this.cfg.pause ?? (1 + Math.random() * 3);
      } else {
        d.normalize();
        this.curSpeed = THREE.MathUtils.lerp(this.curSpeed, this.speed, dt * 3);
        this.pos.addScaledVector(d, this.curSpeed * dt);
        const targetYaw = Math.atan2(d.x, d.z);
        this.yaw = lerpAngle(this.yaw, targetYaw, dt * 6);
        this.h.setAnim('walk');
      }
      this.pos.y = this.fixedY ?? this.world.groundAt(this.pos.x, this.pos.z);
    } else if (this.lookAtPlayer && playerPos) {
      const dx = playerPos.x - this.pos.x, dz = playerPos.z - this.pos.z;
      const d2 = dx * dx + dz * dz;
      const ty = d2 < 16 ? Math.atan2(dx, dz) : this.baseYaw;
      this.yaw = lerpAngle(this.yaw, ty, dt * 2.5);
    }
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.yaw;
    this.h.update(dt, this.curSpeed);
    if (this.speechCooldown > 0) this.speechCooldown -= dt;
  }
}

export function lerpAngle(a, b, t) {
  let d = ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
  return a + d * Math.min(1, t);
}
