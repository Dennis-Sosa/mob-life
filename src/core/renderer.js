// 渲染器 + 后期：Bloom（霓虹/水晶灯辉光）+ 电影调色（暗角 / 颗粒 / 色差 / 暖金色调）
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { CONFIG } from '../config.js';

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uVignette: { value: 1 },
    uGrain: { value: 0.05 },
    uWarmth: { value: 0.08 },
    uContrast: { value: 1.05 },
    uSaturation: { value: 1.0 },
    uAberration: { value: 0.0015 },
    uDrunk: { value: 0 },
    uFade: { value: 0 },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform float uTime, uVignette, uGrain, uWarmth, uContrast, uSaturation, uAberration, uDrunk, uFade;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec2 uv = vUv;
      // 醉意：画面轻微波动
      uv += uDrunk * 0.006 * vec2(sin(uv.y * 9.0 + uTime * 1.3), cos(uv.x * 7.0 + uTime * 1.1));
      vec2 dir = uv - 0.5;
      float ab = uAberration * (1.0 + uDrunk * 6.0);
      vec3 col;
      col.r = texture2D(tDiffuse, uv + dir * ab).r;
      col.g = texture2D(tDiffuse, uv).g;
      col.b = texture2D(tDiffuse, uv - dir * ab).b;
      if (uDrunk > 0.01) {
        vec3 ghost = texture2D(tDiffuse, uv + vec2(sin(uTime * 0.7), cos(uTime * 0.6)) * 0.012 * uDrunk).rgb;
        col = mix(col, ghost, 0.35 * uDrunk);
      }
      // 暖金调色：暗部偏红褐，亮部偏金
      float l = dot(col, vec3(0.299, 0.587, 0.114));
      vec3 shadowTint = vec3(1.08, 0.94, 0.9);
      vec3 highTint = vec3(1.08, 1.0, 0.82);
      col *= mix(vec3(1.0), mix(shadowTint, highTint, smoothstep(0.1, 0.7, l)), uWarmth * 6.0);
      col = mix(vec3(l), col, uSaturation);
      col = (col - 0.5) * uContrast + 0.5;
      // 暗角
      float v = smoothstep(0.95, 0.25, length(dir * vec2(1.25, 1.0)) * uVignette);
      col *= mix(0.25, 1.0, v);
      // 胶片颗粒
      float g = hash(uv * vec2(1920.0, 1080.0) + fract(uTime * 17.0)) - 0.5;
      col += g * uGrain;
      col *= 1.0 - uFade;
      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }`,
};

// 自定义镜面：带轻微模糊和菲涅尔衰减，叠加在大理石上
const FloorReflectShader = {
  name: 'FloorReflect',
  uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, opacity: { value: 0.25 } },
  vertexShader: /* glsl */`
    uniform mat4 textureMatrix;
    varying vec4 vUv;
    varying vec3 vWorld;
    #include <common>
    #include <logdepthbuf_pars_vertex>
    void main() {
      vUv = textureMatrix * vec4(position, 1.0);
      vec4 w = modelMatrix * vec4(position, 1.0);
      vWorld = w.xyz;
      gl_Position = projectionMatrix * viewMatrix * w;
      #include <logdepthbuf_vertex>
    }`,
  fragmentShader: /* glsl */`
    uniform vec3 color;
    uniform sampler2D tDiffuse;
    uniform float opacity;
    varying vec4 vUv;
    varying vec3 vWorld;
    #include <logdepthbuf_pars_fragment>
    void main() {
      #include <logdepthbuf_fragment>
      vec2 uv = vUv.xy / vUv.w;
      float o = 0.003;
      vec3 c = texture2D(tDiffuse, uv).rgb * 0.36
        + texture2D(tDiffuse, uv + vec2(o, 0.0)).rgb * 0.16
        + texture2D(tDiffuse, uv - vec2(o, 0.0)).rgb * 0.16
        + texture2D(tDiffuse, uv + vec2(0.0, o * 1.6)).rgb * 0.16
        + texture2D(tDiffuse, uv - vec2(0.0, o * 1.6)).rgb * 0.16;
      vec3 v = normalize(cameraPosition - vWorld);
      float fres = 0.3 + 0.7 * pow(1.0 - abs(v.y), 2.5);
      gl_FragColor = vec4(c * color * opacity * fres, 1.0);
    }`,
};

export function createRenderer(container) {
  const G = CONFIG.graphics;
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', stencil: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, G.pixelRatioMax));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = G.toneMappingExposure;
  renderer.shadowMap.enabled = G.quality === 'high';
  renderer.shadowMap.type = THREE.PCFShadowMap;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x050304);
  scene.fog = new THREE.FogExp2(G.fog.color, G.fog.density);

  const camera = new THREE.PerspectiveCamera(G.fov, window.innerWidth / window.innerHeight, 0.05, 160);

  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), G.bloom.strength, G.bloom.radius, G.bloom.threshold);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const grade = new ShaderPass(GradeShader);
  const gu = grade.uniforms;
  gu.uVignette.value = G.grade.vignette; gu.uGrain.value = G.grade.grain; gu.uWarmth.value = G.grade.warmth;
  gu.uContrast.value = G.grade.contrast; gu.uSaturation.value = G.grade.saturation; gu.uAberration.value = G.grade.aberration;
  composer.addPass(grade);

  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    camera.aspect = w / h; camera.updateProjectionMatrix();
    renderer.setSize(w, h); composer.setSize(w, h);
  }
  window.addEventListener('resize', resize);
  resize();

  return { renderer, scene, camera, composer, bloom, grade };
}

export function addFloorReflection(scene, w, d, x, z) {
  const G = CONFIG.graphics;
  if (G.quality !== 'high' || G.floorReflection <= 0) return null;
  const pr = Math.min(window.devicePixelRatio, G.pixelRatioMax);
  const refl = new Reflector(new THREE.PlaneGeometry(w, d), {
    textureWidth: Math.floor(window.innerWidth * pr * 0.5),
    textureHeight: Math.floor(window.innerHeight * pr * 0.5),
    color: 0xffffff, shader: FloorReflectShader, multisample: 0, clipBias: 0.003,
  });
  refl.material.uniforms.opacity.value = G.floorReflection;
  refl.material.transparent = true;
  refl.material.blending = THREE.AdditiveBlending;
  refl.material.depthWrite = false;
  refl.rotation.x = -Math.PI / 2;
  refl.position.set(x, 0.004, z);
  refl.renderOrder = 1;
  // 光束 / 粒子 / 雨不进入镜面（省性能，也避免重影）
  refl.userData.hide = [];
  const orig = refl.onBeforeRender;
  refl.onBeforeRender = function (renderer, sc, cam, ...rest) {
    const hide = refl.userData.hide;
    for (const o of hide) o.visible = false;
    // 远处人物不进镜面（每个写实人物 ~1.5 万三角形，镜面再画一遍很贵）
    const far = [];
    for (const [root, mesh] of refl.userData.people || []) {
      if (mesh.visible && root.position.distanceToSquared(cam.position) > 196) { mesh.visible = false; far.push(mesh); }
    }
    orig.call(this, renderer, sc, cam, ...rest);
    for (const o of hide) o.visible = true;
    for (const m of far) m.visible = true;
  };
  scene.add(refl);
  return refl;
}
