// 体积光束：烟雾缭绕赌场里那种从吊顶倾泻下来的光柱
import * as THREE from 'three';

const vert = /* glsl */`
  uniform float uH;
  varying float vT;
  varying vec3 vN;
  varying vec3 vView;
  varying vec3 vLocal;
  void main() {
    vT = clamp(-position.y / uH, 0.0, 1.0);
    vLocal = position;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vN = normalize(normalMatrix * normal);
    vView = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;
const frag = /* glsl */`
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uTime;
  varying float vT;
  varying vec3 vN;
  varying vec3 vView;
  varying vec3 vLocal;
  void main() {
    float edge = pow(abs(dot(normalize(vN), normalize(vView))), 2.2);
    float fall = (1.0 - vT * 0.75) * smoothstep(0.0, 0.06, vT);
    float dust = 0.75 + 0.25 * sin(vLocal.y * 3.1 + uTime * 0.6 + sin(vLocal.x * 5.0 + uTime * 0.3) * 2.0);
    float a = uOpacity * edge * fall * dust;
    gl_FragColor = vec4(uColor * a, a);
  }
`;

const shafts = [];
export function makeLightShaft(x, y, z, radius, height, color = 0xffd9a0, opacity = 0.1, apex = null) {
  let h = height;
  const top = apex ? apex.clone() : new THREE.Vector3(x, y, z);
  const base = apex ? new THREE.Vector3(x, y, z) : new THREE.Vector3(x, y - height, z);
  h = top.distanceTo(base);
  const geo = new THREE.CylinderGeometry(radius * 0.08, radius, h, 40, 8, true);
  geo.translate(0, -h / 2, 0);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uOpacity: { value: opacity }, uH: { value: h }, uTime: { value: 0 } },
    vertexShader: vert, fragmentShader: frag,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const m = new THREE.Mesh(geo, mat);
  m.position.copy(top);
  const dir = base.clone().sub(top).normalize();
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir);
  m.renderOrder = 5;
  m.userData.noReflect = true;
  shafts.push(mat);
  return m;
}

export function updateShafts(t) { for (const m of shafts) m.uniforms.uTime.value = t; }
