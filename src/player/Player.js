// 第三人称玩家：WASD 移动 + 鼠标 360° 环绕相机 + 弹簧臂避障 + 触屏摇杆
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { createBody } from '../characters/body.js';
import { lerpAngle } from '../characters/NPC.js';

export class Player {
  constructor(world, camera, dom) {
    const C = CONFIG.player;
    this.world = world;
    this.camera = camera;
    this.dom = dom;
    // 主角：炭灰细条纹西装 + 黑礼帽红帽带 + 络腮胡（写实资源缺失时自动回退程序化人物）
    this.h = createBody({
      sex: 'm', skin: 1, top: 0x1c1c22, bottom: 0x16161a, shoes: 0x0a0808, hat: 'fedora', hatColor: 0x0d0d0f, band: 0x8a0d12,
      hair: 'buzz', hairColor: 0x120a06, beard: true, beardColor: 0x1a120c, height: 1.02, build: 1.06,
      pinstripe: true, shirt: 0x0d0d0f, tie: 0x8a0d12, coat: 0x15110e,
    });
    this.root = this.h.root;
    world.scene.add(this.root);
    this.pos = new THREE.Vector3(C.spawn.x, 0, C.spawn.z);
    this.pos.y = world.groundAt(this.pos.x, this.pos.z);
    this.yaw = C.spawn.yaw;
    this.vel = new THREE.Vector3();
    this.speed = 0;
    // 相机
    this.camYaw = C.spawn.yaw;
    this.camPitch = -0.12;
    this.camDist = C.camera.distance;
    this.camDistTarget = C.camera.distance;
    this.shoulder = 1;
    this.camPos = new THREE.Vector3();
    this.camTarget = new THREE.Vector3();
    this.smoothY = this.pos.y;
    this.keys = new Set();
    this.enabled = false;
    this.ray = new THREE.Raycaster();
    this.touchMove = new THREE.Vector2();
    this.stepAcc = 0;
    this.onStep = null;
    this._bind();
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.yaw;
    this.computeCamera(1, true);
  }

  _bind() {
    const C = CONFIG.player.camera;
    addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT') return;
      this.keys.add(e.code);
      if (e.code === 'KeyC' && this.enabled) this.shoulder *= -1;
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());

    // 鼠标：优先指针锁定，失败则拖拽
    this.dragging = false;
    this.dom.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      this.dragging = true;
      if (document.pointerLockElement !== this.dom) {
        try { const p = this.dom.requestPointerLock?.(); p?.catch?.(() => {}); } catch (_) { /* sandbox 中可能被拒绝 */ }
      }
    });
    addEventListener('mouseup', () => { this.dragging = false; });
    addEventListener('mousemove', (e) => {
      if (!this.enabled) return;
      if (document.pointerLockElement === this.dom || this.dragging) {
        this.camYaw -= e.movementX * C.mouseSensitivity;
        this.camPitch -= e.movementY * C.mouseSensitivity;
        this.camPitch = THREE.MathUtils.clamp(this.camPitch, -1.1, 0.75);
      }
    });
    this.dom.addEventListener('wheel', (e) => {
      if (!this.enabled) return;
      this.camDistTarget = THREE.MathUtils.clamp(this.camDistTarget + Math.sign(e.deltaY) * 0.5, C.minDistance, C.maxDistance);
    }, { passive: true });

    // 触屏：左半屏摇杆，右半屏转视角
    const touches = new Map();
    this.dom.addEventListener('touchstart', (e) => {
      for (const t of e.changedTouches) touches.set(t.identifier, { x: t.clientX, y: t.clientY, sx: t.clientX, sy: t.clientY, left: t.clientX < innerWidth * 0.45 });
    }, { passive: true });
    this.dom.addEventListener('touchmove', (e) => {
      if (!this.enabled) return;
      for (const t of e.changedTouches) {
        const s = touches.get(t.identifier); if (!s) continue;
        if (s.left) {
          this.touchMove.set((t.clientX - s.sx) / 60, (t.clientY - s.sy) / 60).clampLength(0, 1.4);
        } else {
          this.camYaw -= (t.clientX - s.x) * 0.006;
          this.camPitch = THREE.MathUtils.clamp(this.camPitch - (t.clientY - s.y) * 0.004, -1.1, 0.75);
        }
        s.x = t.clientX; s.y = t.clientY;
      }
    }, { passive: true });
    const end = (e) => { for (const t of e.changedTouches) { const s = touches.get(t.identifier); if (s?.left) this.touchMove.set(0, 0); touches.delete(t.identifier); } };
    this.dom.addEventListener('touchend', end, { passive: true });
    this.dom.addEventListener('touchcancel', end, { passive: true });
  }

  update(dt) {
    const C = CONFIG.player;
    let ix = 0, iz = 0;
    if (this.enabled) {
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) iz += 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) iz -= 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) ix += 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) ix -= 1;
      ix -= this.touchMove.x; iz -= this.touchMove.y;
    }
    const mag = Math.min(1, Math.hypot(ix, iz));
    const run = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchMove.length() > 1.1;
    const target = mag > 0.05 ? (run ? C.runSpeed : C.walkSpeed) * mag : 0;
    this.speed = THREE.MathUtils.lerp(this.speed, target, 1 - Math.exp(-dt * 8));
    if (mag > 0.05) {
      // 相对相机朝向
      const fwd = new THREE.Vector3(Math.sin(this.camYaw), 0, Math.cos(this.camYaw));
      const right = new THREE.Vector3(Math.cos(this.camYaw), 0, -Math.sin(this.camYaw));
      const dir = fwd.multiplyScalar(iz).addScaledVector(right, ix).normalize();
      this.yaw = lerpAngle(this.yaw, Math.atan2(dir.x, dir.z), dt * C.turnSpeed);
      this.moveDir = dir;
    }
    if (this.speed > 0.01 && this.moveDir) {
      const nx = this.pos.x + this.moveDir.x * this.speed * dt;
      const nz = this.pos.z + this.moveDir.z * this.speed * dt;
      const g0 = this.world.groundAt(this.pos.x, this.pos.z);
      const g1 = this.world.groundAt(nx, nz);
      // 不能直接跳上 > 0.5m 的台阶（必须走楼梯）
      if (g1 - g0 < 0.5) { this.pos.x = nx; this.pos.z = nz; }
      this.world.resolve(this.pos, C.radius);
      this.stepAcc += this.speed * dt;
      if (this.stepAcc > (run ? 0.95 : 0.72)) { this.stepAcc = 0; this.onStep?.(run); }
    }
    const gy = this.world.groundAt(this.pos.x, this.pos.z);
    this.pos.y = THREE.MathUtils.lerp(this.pos.y, gy, 1 - Math.exp(-dt * 14));
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.yaw;
    this.h.setAnim(this.speed > 0.15 ? 'walk' : (this.idleAnim || 'idle'));
    this.h.update(dt, this.speed);
    this.computeCamera(dt);
  }

  // 计算第三人称相机位姿（含弹簧臂避障）
  computeCamera(dt, snap = false) {
    const C = CONFIG.player.camera;
    this.camDist = THREE.MathUtils.lerp(this.camDist, this.camDistTarget, 1 - Math.exp(-dt * 6));
    this.smoothY = snap ? this.pos.y : THREE.MathUtils.lerp(this.smoothY, this.pos.y, 1 - Math.exp(-dt * 6));
    const pivot = new THREE.Vector3(this.pos.x, this.smoothY + C.height, this.pos.z);
    const cp = Math.cos(this.camPitch), sp = Math.sin(this.camPitch);
    const back = new THREE.Vector3(-Math.sin(this.camYaw) * cp, -sp, -Math.cos(this.camYaw) * cp);
    const right = new THREE.Vector3(Math.cos(this.camYaw), 0, -Math.sin(this.camYaw));
    const sh = right.clone().multiplyScalar(-C.shoulder * this.shoulder * Math.min(1, this.camDist / 3));
    const origin = pivot.clone().add(sh);
    let dist = this.camDist;
    this.ray.set(origin, back);
    this.ray.far = dist + 0.3;
    const hit = this.ray.intersectObjects(this.world.camBlockers, false)[0];
    if (hit) dist = Math.max(0.4, hit.distance - 0.3);
    const desired = origin.clone().addScaledVector(back, dist);
    desired.y = Math.max(desired.y, this.world.groundAt(desired.x, desired.z) + 0.25);
    const look = origin.clone().addScaledVector(back, -6);
    if (snap) { this.camPos.copy(desired); this.camTarget.copy(look); }
    else {
      const k = 1 - Math.exp(-dt * C.stiffness * 2);
      this.camPos.lerp(desired, k);
      this.camTarget.lerp(look, 1 - Math.exp(-dt * C.stiffness * 3));
    }
    return { pos: this.camPos, target: this.camTarget };
  }

  applyCamera() {
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camTarget);
  }
}
