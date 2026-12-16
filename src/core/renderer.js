// 渲染器 + 后期：景深（焦点跟随主体）→ Bloom（高光辉光）→ 电影调色（冷暖 / 饱和 / 暗角 / 颗粒 / 色差 / 淡入淡出）
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { CONFIG } from '../config.js';

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null }, uTime: { value: 0 },
    uVignette: { value: 1 }, uGrain: { value: 0.04 }, uWarmth: { value: 0 }, uContrast: { value: 1.03 },
    uSaturation: { value: 1 }, uAberration: { value: 0.001 }, uFade: { value: 1 }, uLift: { value: 0 },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform float uTime, uVignette, uGrain, uWarmth, uContrast, uSaturation, uAberration, uFade, uLift;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec2 uv = vUv, dir = uv - 0.5;
      vec3 col;
      col.r = texture2D(tDiffuse, uv + dir * uAberration).r;
      col.g = texture2D(tDiffuse, uv).g;
      col.b = texture2D(tDiffuse, uv - dir * uAberration).b;
      float l = dot(col, vec3(0.299, 0.587, 0.114));
      // 冷暖：暗部和亮部分开偏色（青橙）
      vec3 warm = mix(vec3(1.0, 0.97, 0.94), vec3(1.07, 1.0, 0.86), smoothstep(0.1, 0.8, l));
      vec3 cool = mix(vec3(0.9, 0.98, 1.08), vec3(0.96, 1.0, 1.04), smoothstep(0.1, 0.8, l));
      col *= mix(vec3(1.0), uWarmth > 0.0 ? warm : cool, abs(uWarmth));
      col = mix(vec3(l), col, uSaturation);
      col = (col - 0.5) * uContrast + 0.5 + uLift;
      float v = smoothstep(0.95, 0.25, length(dir * vec2(1.2, 1.0)) * uVignette);
      col *= mix(0.35, 1.0, v);
      col += (hash(uv * vec2(1920.0, 1080.0) + fract(uTime * 17.0)) - 0.5) * uGrain;
      col *= uFade;
      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }`,
};

export function createRenderer(container) {
  const G = CONFIG.graphics;
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', stencil: false, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, G.pixelRatioMax));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // 照片本身已经是"成片"，不再做 ACES 色调映射（否则会偏灰偏暗）
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.setClearColor(0x000000, 1);
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(CONFIG.camera.fov, window.innerWidth / window.innerHeight, 0.05, 400);

  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: G.quality === 'high' ? 4 : 2 }));
  composer.addPass(new RenderPass(scene, camera));
  let bokeh = null;
  if (G.dof.enabled) {
    bokeh = new BokehPass(scene, camera, { focus: 5, aperture: 0.0012 * G.dof.aperture, maxblur: G.dof.maxBlur });
    composer.addPass(bokeh);
  }
  const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), G.bloom.strength, G.bloom.radius, G.bloom.threshold);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const grade = new ShaderPass(GradeShader);
  grade.uniforms.uVignette.value = G.grade.vignette; grade.uniforms.uGrain.value = G.grade.grain; grade.uniforms.uAberration.value = G.grade.aberration;
  composer.addPass(grade);

  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    camera.aspect = w / h; camera.updateProjectionMatrix();
    renderer.setSize(w, h); composer.setSize(w, h);
  }
  window.addEventListener('resize', resize);
  resize();

  // 按导演指令调整后期
  function applyDirection(d) {
    bloom.strength = G.bloom.strength * (0.35 + d.bloom * 1.3);
    bloom.threshold = G.bloom.threshold + (0.5 - d.bloom) * 0.12;
    const u = grade.uniforms;
    u.uWarmth.value = d.warmth * 0.35;
    u.uSaturation.value = d.saturation;
    u.uContrast.value = 1.02 + d.energy * 0.06;
    u.uGrain.value = G.grade.grain * (0.7 + (1 - d.valence) * 0.4);
    u.uVignette.value = G.grade.vignette * (0.9 + (1 - d.valence) * 0.15);
  }

  return { renderer, scene, camera, composer, bloom, bokeh, grade, applyDirection, resize };
}
