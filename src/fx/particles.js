// 粒子：雨、烟雾、浮尘、钞票雨
import * as THREE from 'three';
import { smokeTex, billTex } from '../world/textures.js';

// ------------------------------------------------------------------ 雨 -------
export function makeRain(scene, { count = 3200, box = [-32, 32, 18.6, 46], height = 22 } = {}) {
  const pos = new Float32Array(count * 2 * 3);
  const end = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const x = box[0] + Math.random() * (box[1] - box[0]);
    const z = box[2] + Math.random() * (box[3] - box[2]);
    const y = Math.random() * height;
    for (let k = 0; k < 2; k++) {
      pos.set([x, y, z], (i * 2 + k) * 3);
      end[i * 2 + k] = k;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uH: { value: height } },
    vertexShader: /* glsl */`
      attribute float aEnd;
      uniform float uTime; uniform float uH;
      varying float vA;
      void main() {
        vec3 p = position;
        float sp = 15.0 + fract(p.x * 13.17) * 6.0;
        p.y = mod(p.y - uTime * sp, uH);
        p.y += aEnd * 0.55;
        p.x += aEnd * 0.08;
        vA = aEnd;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */`
      varying float vA;
      void main() { gl_FragColor = vec4(0.62, 0.7, 0.85, 0.32 * (0.3 + vA)); }`,
    transparent: true, depthWrite: false,
  });
  const lines = new THREE.LineSegments(geo, mat);
  lines.frustumCulled = false;
  lines.userData.noReflect = true;
  scene.add(lines);
  return { update: (t) => { mat.uniforms.uTime.value = t; } };
}

// ------------------------------------------------------------------ 烟雾 -----
// emitters: [{x,y,z, r, h}]  —— 雪茄、赌桌上方的烟雾
export function makeSmoke(scene, emitters, count = 260) {
  const pos = new Float32Array(count * 3);
  const lifeA = new Float32Array(count);
  const seed = new Float32Array(count).map(() => Math.random());
  const em = new Uint16Array(count).map((_, i) => i % emitters.length);
  const speed = new Float32Array(count).map(() => 0.03 + Math.random() * 0.05);
  const life = new Float32Array(count).map(() => Math.random());
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aLife', new THREE.BufferAttribute(lifeA, 1));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uMap: { value: smokeTex() }, uScale: { value: window.innerHeight * 0.5 } },
    vertexShader: /* glsl */`
      attribute float aLife; attribute float aSeed;
      uniform float uScale;
      varying float vLife; varying float vRot;
      void main() {
        vLife = aLife;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = uScale * (1.6 + aLife * 4.0) / -mv.z;
        vRot = aSeed * 6.28 + aLife * 1.5;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D uMap;
      varying float vLife; varying float vRot;
      void main() {
        vec2 uv = gl_PointCoord - 0.5;
        float c = cos(vRot), s = sin(vRot);
        uv = mat2(c, -s, s, c) * uv + 0.5;
        float a = texture2D(uMap, uv).a * 0.14 * smoothstep(0.0, 0.25, vLife) * (1.0 - vLife);
        gl_FragColor = vec4(vec3(0.16, 0.13, 0.11), a);
      }`,
    transparent: true, depthWrite: false,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 6;
  pts.userData.noReflect = true;
  scene.add(pts);
  return {
    mat,
    update(dt, t) {
      for (let i = 0; i < count; i++) {
        life[i] += dt * speed[i];
        if (life[i] > 1) life[i] -= 1;
        const e = emitters[em[i]], l = life[i], s = seed[i] * 100;
        pos[i * 3] = e.x + Math.sin(s) * e.r * (0.2 + l) + Math.sin(t * 0.3 + s) * 0.3 * l;
        pos[i * 3 + 1] = e.y + l * e.h;
        pos[i * 3 + 2] = e.z + Math.cos(s * 1.3) * e.r * (0.2 + l) + Math.cos(t * 0.25 + s) * 0.3 * l;
        lifeA[i] = l;
      }
      geo.attributes.position.needsUpdate = true;
      geo.attributes.aLife.needsUpdate = true;
    },
  };
}

// ------------------------------------------------------------------ 浮尘 -----
export function makeDust(scene, { count = 900, box = [-23, 23, 0.3, 8.5, -29, 17] } = {}) {
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = box[0] + Math.random() * (box[1] - box[0]);
    pos[i * 3 + 1] = box[2] + Math.random() * (box[3] - box[2]);
    pos[i * 3 + 2] = box[4] + Math.random() * (box[5] - box[4]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uScale: { value: window.innerHeight * 0.5 } },
    vertexShader: /* glsl */`
      uniform float uTime; uniform float uScale;
      varying float vA;
      void main() {
        vec3 p = position;
        float s = fract(sin(dot(p.xz, vec2(12.9898, 78.233))) * 43758.5453);
        p.x += sin(uTime * 0.21 + s * 40.0) * 0.4;
        p.y += sin(uTime * 0.13 + s * 20.0) * 0.5;
        p.z += cos(uTime * 0.17 + s * 30.0) * 0.4;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = uScale * 0.018 / -mv.z * (0.6 + s);
        vA = 0.35 + 0.65 * (0.5 + 0.5 * sin(uTime * (0.5 + s) + s * 10.0));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      varying float vA;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.0, d) * vA * 0.7;
        gl_FragColor = vec4(vec3(1.0, 0.82, 0.5) * a, a);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.userData.noReflect = true;
  scene.add(pts);
  return { update: (t) => { mat.uniforms.uTime.value = t; } };
}

// ------------------------------------------------------------------ 钞票雨 ---
export function makeMoneyRain(scene, max = 360) {
  const geo = new THREE.PlaneGeometry(0.16, 0.07);
  const mat = new THREE.MeshStandardMaterial({ map: billTex(), side: THREE.DoubleSide, roughness: 0.7, emissive: 0x1a2a10, emissiveIntensity: 0.6 });
  const inst = new THREE.InstancedMesh(geo, mat, max);
  inst.count = 0; inst.frustumCulled = false;
  scene.add(inst);
  const bills = [];
  const o = new THREE.Object3D();
  return {
    burst(center, n = 220, radius = 3.2) {
      for (let i = 0; i < n; i++) {
        if (bills.length >= max) bills.shift();
        bills.push({
          p: new THREE.Vector3(center.x + (Math.random() - 0.5) * radius * 2, center.y + 3 + Math.random() * 4, center.z + (Math.random() - 0.5) * radius * 2),
          r: new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6),
          w: new THREE.Vector3((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6),
          vy: -0.6 - Math.random() * 0.6, ph: Math.random() * 6, life: 0, ground: center.groundY ?? 0,
        });
      }
    },
    update(dt, t) {
      let k = 0;
      for (let i = bills.length - 1; i >= 0; i--) {
        const b = bills[i];
        b.life += dt;
        if (b.p.y > b.ground + 0.01) {
          b.p.y += b.vy * dt;
          b.p.x += Math.sin(t * 2 + b.ph) * dt * 0.6;
          b.p.z += Math.cos(t * 1.7 + b.ph) * dt * 0.6;
          b.r.x += b.w.x * dt; b.r.y += b.w.y * dt; b.r.z += b.w.z * dt;
        } else { b.r.x = -Math.PI / 2; b.r.y = 0; }
        if (b.life > 22) { bills.splice(i, 1); continue; }
      }
      for (const b of bills) {
        o.position.copy(b.p); o.rotation.copy(b.r); o.updateMatrix();
        inst.setMatrixAt(k++, o.matrix);
      }
      inst.count = k;
      inst.instanceMatrix.needsUpdate = true;
    },
  };
}
