// 照片网格 / 环境穹顶用到的着色器
export const NOISE = /* glsl */`
  float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash12(i), hash12(i + vec2(1, 0)), u.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), u.x), u.y);
  }
  float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
`;

// 照片层：边缘溶解 + 外延区用模糊镜像补色 + 高光"伪 HDR"（给 Bloom）+ 空气透视
// uReveal：0 = 所有点压在同一深度（看起来就是那张平面照片），1 = 完整的 3D。开场时从 0 长到 1
export const photoVertex = /* glsl */`
  uniform float uReveal, uFlatZ, uTime, uBreath, uPano;
  varying vec2 vUv;
  varying float vDist;
  void main() {
    vUv = uv;
    float z = uPano > 0.5 ? length(position) : max(0.001, -position.z);
    vec3 p = mix(position * (uFlatZ / z), position, uReveal);
    // 极轻微的"呼吸"：远景随时间缓慢起伏，让静态照片有生命感
    p += normalize(position) * sin(uTime * 0.35 + position.x * 0.25 + position.y * 0.2) * uBreath * z * 0.004;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vDist = -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;

export const photoFragment = /* glsl */`
  uniform sampler2D uMap, uBlur;
  uniform vec2 uMargin;
  uniform float uAspect, uTime, uDissolve, uHighlight, uOpacity, uFogDensity, uFogAmount, uDim, uSat, uFeather, uDepthView, uNear, uFar;
  uniform vec3 uFogColor;
  varying vec2 vUv;
  varying float vDist;
  ${NOISE}
  vec2 mirror(vec2 uv) { return 1.0 - abs(mod(uv, 2.0) - 1.0); }
  void main() {
    vec2 uv = vUv;
    vec2 outside = max(vec2(0.0), max(-uv, uv - 1.0)) / uMargin;   // 0 = 照片内，1 = 外延边界
    float o = length(outside);
    vec3 sharp = texture2D(uMap, clamp(uv, 0.0005, 0.9995)).rgb;
    vec3 soft = texture2D(uBlur, mirror(uv)).rgb;
    vec3 col = mix(sharp, soft, smoothstep(0.0, 0.45, o));
    // 溶解：分形噪声扰动的软边，缓慢流动
    float n = fbm(vec2(uv.x * uAspect, uv.y) * 5.0 + vec2(uTime * 0.03, -uTime * 0.02));
    float a = 1.0 - smoothstep(0.05, 1.0, o + (n - 0.5) * uDissolve);
    // 照片四边内侧也轻轻羽化一点
    vec2 inner = min(uv, 1.0 - uv) / (uMargin * 0.6);
    a *= mix(1.0, mix(0.55, 1.0, smoothstep(0.0, 1.0, min(inner.x, inner.y) + 0.6 + (n - 0.5) * 0.5)), uFeather);
    if (a < 0.004) discard;
    float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
    col = mix(vec3(l), col, uSat);
    col *= 1.0 + uHighlight * smoothstep(0.62, 1.0, l);
    float f = 1.0 - exp(-vDist * uFogDensity);
    col = mix(col, uFogColor, f * uFogAmount);
    if (uDepthView > 0.0) {
      float dn = clamp((vDist - uNear * 0.6) / (uFar - uNear * 0.6), 0.0, 1.0);
      vec3 ramp = mix(vec3(1.0, 0.85, 0.45), mix(vec3(0.85, 0.25, 0.45), vec3(0.08, 0.1, 0.35), smoothstep(0.3, 1.0, dn)), smoothstep(0.0, 0.35, dn));
      col = mix(col, ramp * 0.9, uDepthView);
    }
    gl_FragColor = vec4(col * uDim, a * uOpacity);
  }
`;

// 环境穹顶：把照片的模糊版投到前方，往外渐变到调色板，叠一层缓慢流动的星云噪声
export const domeVertex = /* glsl */`
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
export const domeFragment = /* glsl */`
  uniform sampler2D uBlur;
  uniform vec3 uTop, uMid, uBottom, uAccent;
  uniform float uTanX, uTanY, uTime, uGlow, uPano;
  varying vec3 vDir;
  ${NOISE}
  vec2 mirror(vec2 uv) { return 1.0 - abs(mod(uv, 2.0) - 1.0); }
  void main() {
    vec3 d = normalize(vDir);
    float up = d.y;
    vec3 grad = up > 0.0 ? mix(uMid, uTop, smoothstep(0.0, 0.7, up)) : mix(uMid, uBottom, smoothstep(0.0, 0.6, -up));
    vec3 col = grad;
    if (uPano < 0.5) {
      // 投到原相机的画面平面上
      float fz = max(0.05, -d.z);
      vec2 uv = vec2(0.5 + d.x / fz / (2.0 * uTanX), 0.5 + d.y / fz / (2.0 * uTanY));
      vec3 img = texture2D(uBlur, mirror(uv)).rgb;
      float k = smoothstep(-0.1, 0.8, -d.z) * (1.0 - smoothstep(0.6, 2.2, length(uv - 0.5)));
      col = mix(grad, img * 0.85, k * 0.85);
    } else {
      float lon = atan(d.x, -d.z) / 6.2831853 + 0.5, lat = asin(clamp(d.y, -1.0, 1.0)) / 3.14159265 + 0.5;
      col = mix(grad, texture2D(uBlur, vec2(lon, lat)).rgb, 0.9);
    }
    float neb = fbm(vec2(atan(d.x, -d.z) * 2.0, d.y * 3.0) + uTime * 0.01);
    col += uAccent * pow(neb, 3.0) * uGlow;
    gl_FragColor = vec4(col, 1.0);
  }
`;
