// 空气里的粒子：浮尘光斑 / 雨 / 雪 / 萤火 / 花瓣 / 火星 / 星尘 / 气泡
// 每个粒子存的是"画面坐标 (u,v) + 深度 z"，运动在 (u,v) 空间里做（速度 ÷ z，近快远慢，符合透视），
// 再沿原始相机射线反投影到世界坐标。全景模式下改成 (经度, 高度, 半径)。
import * as THREE from 'three';

const TYPES = { dust: 0, rain: 1, snow: 2, fireflies: 3, petals: 4, embers: 5, stars: 6, bubbles: 7 };
const BASE = {   // 数量, 像素尺寸, 颜色
  dust: [1400, 2.2, [1.0, 0.92, 0.78]], rain: [5200, 9, [0.75, 0.85, 1.0]], snow: [2600, 3.4, [1, 1, 1]],
  fireflies: [260, 5, [1.0, 0.95, 0.45]], petals: [520, 7, [1.0, 0.72, 0.82]], embers: [700, 3, [1.0, 0.55, 0.18]],
  stars: [1800, 1.8, [0.85, 0.9, 1.0]], bubbles: [420, 6, [0.8, 0.95, 1.0]],
};

const vert = /* glsl */`
  attribute vec4 aSeed;          // u, v, 深度归一(0..1), 随机
  uniform float uTime, uType, uSize, uPixel, uTanX, uTanY, uNear, uFar, uPano, uSpeed;
  varying float vAlpha, vSeed, vRot;
  float h(float n) { return fract(sin(n) * 43758.5453); }
  void main() {
    float s = aSeed.w;
    float z = mix(uNear, uFar, aSeed.z * aSeed.z);
    float u = aSeed.x, v = aSeed.y;
    float t = uTime * uSpeed;
    float sp = 1.0 / (2.0 * uTanY * z);       // 1 米 → 画面 v 单位
    float a = 1.0;
    if (uType < 0.5) {                          // 浮尘：布朗漂移 + 闪烁
      u += sin(t * 0.13 + s * 40.0) * 0.6 * sp; v += cos(t * 0.11 + s * 30.0) * 0.4 * sp - t * 0.02 * sp;
      a = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(t * (0.6 + s) + s * 90.0), 3.0);
    } else if (uType < 1.5) {                   // 雨
      v += t * (7.5 + s * 3.0) * sp; u += t * 0.6 * sp;
      a = 0.32;
    } else if (uType < 2.5) {                   // 雪
      v += t * (0.55 + s * 0.4) * sp; u += sin(t * 0.7 + s * 20.0) * 0.35 * sp;
      a = 0.85;
    } else if (uType < 3.5) {                   // 萤火
      u += (sin(t * 0.3 + s * 17.0) + sin(t * 0.71 + s * 5.0) * 0.5) * 0.7 * sp;
      v += (cos(t * 0.27 + s * 11.0) + sin(t * 0.53 + s * 3.0) * 0.5) * 0.5 * sp;
      a = smoothstep(0.2, 1.0, 0.5 + 0.5 * sin(t * (1.2 + s) + s * 60.0));
    } else if (uType < 4.5) {                   // 花瓣
      v += t * (0.45 + s * 0.3) * sp; u += (sin(t * 0.5 + s * 9.0) * 0.6 + t * 0.25) * sp;
      a = 0.9;
    } else if (uType < 5.5) {                   // 火星：上升 + 闪烁
      v -= t * (0.9 + s * 0.8) * sp; u += sin(t * 1.3 + s * 13.0) * 0.25 * sp;
      a = 0.5 + 0.5 * sin(t * 9.0 + s * 70.0);
    } else if (uType < 6.5) {                   // 星尘：几乎不动，闪烁
      a = 0.3 + 0.7 * pow(0.5 + 0.5 * sin(t * (0.4 + s * 1.5) + s * 50.0), 2.0);
    } else {                                    // 气泡：上升摆动
      v -= t * (0.5 + s * 0.4) * sp; u += sin(t * 1.1 + s * 8.0) * 0.12 * sp;
      a = 0.7;
    }
    // 循环：(u,v) 在 [-0.35, 1.35] 里环绕
    u = mod(u + 0.35, 1.7) - 0.35; v = mod(v + 0.35, 1.7) - 0.35;
    vec3 p;
    if (uPano > 0.5) {
      float lon = (u - 0.5) * 6.2831853, y = (0.5 - v) * 2.0 * z * 0.6;
      p = vec3(sin(lon) * z, y, -cos(lon) * z);
    } else {
      p = vec3((2.0 * u - 1.0) * uTanX * z, (1.0 - 2.0 * v) * uTanY * z, -z);
    }
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    float d = max(0.2, -mv.z);
    gl_PointSize = clamp(uSize * uPixel * (2.5 + s * 1.5) / d, 0.0, 64.0 * uPixel);
    // 太近的粒子淡出（不要糊在镜头上），太远的变暗
    vAlpha = a * smoothstep(0.25, 1.2, d) * (1.0 - smoothstep(uFar * 0.85, uFar * 1.4, d));
    vSeed = s; vRot = t * (0.5 + s) + s * 6.28;
    gl_Position = projectionMatrix * mv;
  }
`;

const frag = /* glsl */`
  uniform float uType, uBright, uOpacity;
  uniform vec3 uColor, uColor2;
  varying float vAlpha, vSeed, vRot;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float a;
    vec3 col = mix(uColor, uColor2, vSeed);
    if (uType > 0.5 && uType < 1.5) {          // 雨：细长竖线
      a = (1.0 - smoothstep(0.02, 0.06, abs(c.x + c.y * 0.08))) * (1.0 - smoothstep(0.3, 0.5, abs(c.y)));
    } else if (uType > 3.5 && uType < 4.5) {   // 花瓣：旋转的椭圆
      float cs = cos(vRot), sn = sin(vRot);
      vec2 r = vec2(c.x * cs - c.y * sn, c.x * sn + c.y * cs) * vec2(1.0, 2.0);
      a = 1.0 - smoothstep(0.32, 0.42, length(r));
      col *= 0.8 + 0.4 * (0.5 - r.y);
    } else if (uType > 6.5) {                  // 气泡：圆环 + 高光
      float l = length(c);
      a = smoothstep(0.32, 0.4, l) * (1.0 - smoothstep(0.42, 0.5, l)) + (1.0 - smoothstep(0.0, 0.08, length(c - vec2(-0.14, -0.14)))) * 0.8;
    } else {                                    // 圆形软光点
      float l = length(c);
      a = pow(1.0 - smoothstep(0.0, 0.5, l), 1.6);
    }
    a *= vAlpha * uOpacity;
    if (a < 0.003) discard;
    gl_FragColor = vec4(col * uBright, a);
  }
`;

export class Atmosphere {
  // view: { tanX, tanY, near, far, pano }
  constructor(view) {
    this.view = view;
    this.group = new THREE.Group();
    this.group.userData.noReflect = true;
    this.points = null;
    this.type = 'none';
  }

  set(type, density = 0.5, palette = null) {
    if (this.points) { this.group.remove(this.points); this.points.geometry.dispose(); this.points.material.dispose(); this.points = null; }
    this.type = type; this._baseBright = undefined;
    if (!type || type === 'none' || !(type in TYPES)) return;
    const [count, size, color] = BASE[type];
    const n = Math.round(count * (0.35 + density * 1.1));
    const seeds = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      seeds[i * 4] = Math.random() * 1.7 - 0.35;
      seeds[i * 4 + 1] = Math.random() * 1.7 - 0.35;
      seeds[i * 4 + 2] = type === 'stars' ? 0.85 + Math.random() * 0.15 : Math.random();
      seeds[i * 4 + 3] = Math.random();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    const c1 = new THREE.Color().setRGB(...color);
    // 浮尘 / 萤火 / 花瓣 / 火星带一点画面主色
    const c2 = palette && ['dust', 'petals', 'fireflies', 'embers'].includes(type) ? c1.clone().lerp(palette, 0.35) : c1.clone();
    const v = this.view;
    const m = new THREE.ShaderMaterial({
      vertexShader: vert, fragmentShader: frag, transparent: true, depthWrite: false,
      blending: type === 'rain' || type === 'petals' || type === 'snow' || type === 'bubbles' ? THREE.NormalBlending : THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 }, uType: { value: TYPES[type] }, uSize: { value: size }, uPixel: { value: 1 },
        uTanX: { value: v.tanX }, uTanY: { value: v.tanY }, uNear: { value: v.near * 0.35 }, uFar: { value: v.far * (type === 'stars' ? 1.6 : 0.9) },
        uPano: { value: v.pano ? 1 : 0 }, uSpeed: { value: 1 },
        uColor: { value: c1 }, uColor2: { value: c2 },
        uBright: { value: ['fireflies', 'embers'].includes(type) ? 2.6 : type === 'dust' || type === 'stars' ? 1.6 : 1.0 },
        uOpacity: { value: 0 },
      },
    });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
    this.group.add(this.points);
  }

  update(dt, t, { pixelRatio = 1, level = 0, energy = 0.5 } = {}) {
    if (!this.points) return;
    const u = this.points.material.uniforms;
    u.uTime.value = t;
    u.uPixel.value = pixelRatio * (window.innerHeight / 900);
    u.uSpeed.value = 0.75 + energy * 0.5;
    u.uOpacity.value = Math.min(1, u.uOpacity.value + dt * 0.4);
    u.uBright.value += ((this._baseBright ??= u.uBright.value) * (1 + level * 0.6) - u.uBright.value) * Math.min(1, dt * 8);
  }

  dispose() { this.set('none'); }
}
