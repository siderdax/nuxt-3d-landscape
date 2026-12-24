import * as THREE from 'three'
import { clockMaterial } from '../kit/clock'

// Materials of the rainy city: wet asphalt and paving that mirror the lights, brick, stucco and
// tile, windows with rooms behind them, neon, billboards, the moon lamp and the fountain.

export const RECIPES = ['wood', 'weave', 'clay', 'bark', 'soil']
export const CUSTOM = {
  asphalt: { size: 1024, seed: 103, relief: 0.016, glsl: `
    void surf(vec2 uv, out vec3 col, out float h, out float rough) {
      vec3 a = pv(uv, vec2(120.0), 1.0), b = pv(uv + 0.31, vec2(210.0), 1.0); float s = pf(uv, vec2(5.0)), g = pn(uv, vec2(420.0)), st = 1.0 - smoothstep(0.05, 0.36, a.z), st2 = 1.0 - smoothstep(0.05, 0.4, b.z);
      vec3 cr = pv(uv + (vec2(pf(uv, vec2(9.0)), pf(uv + 0.4, vec2(9.0))) - 0.5) * 0.08, vec2(4.0), 1.0); float crack = (1.0 - smoothstep(0.0, 0.006, cr.x)) * smoothstep(0.45, 0.6, pf(uv + 0.6, vec2(4.0)));
      h = st * (0.4 + a.y * 0.5) + st2 * 0.25 + s * 0.6 - crack * 0.8; col = vec3(0.062, 0.063, 0.068) * (0.7 + s * 0.5 + g * 0.2) + st * a.y * a.y * vec3(0.050, 0.048, 0.046); col *= 1.0 - crack * 0.6; rough = 0.74 - st * 0.12;
    }` },
  // cut stone slabs, broken joint
  slab: { size: 1024, seed: 107, relief: 0.012, glsl: `
    void surf(vec2 uv, out vec3 col, out float h, out float rough) {
      vec2 q = uv * vec2(3.0, 6.0); q.x += step(1.0, mod(q.y, 2.0)) * 0.5; vec2 id = vec2(mod(floor(q.x), 3.0), floor(q.y)), f = fract(q); vec2 d = min(f, 1.0 - f) / vec2(3.0, 6.0); float e = min(d.x, d.y), rnd = h1(id + SEED), j = smoothstep(0.0012, 0.0036, e), g = pf(uv, vec2(40.0)), fine = pn(uv, vec2(360.0)), sp = pn(uv, vec2(200.0));
      h = j * (0.7 + rnd * 0.12) + g * 0.12 + fine * 0.05; col = vec3(0.200, 0.198, 0.196) * (0.72 + rnd * 0.42) * (0.82 + g * 0.36) * (0.9 + 0.2 * sp); col *= mix(0.35, 1.0, j); rough = 0.52 + g * 0.2;
    }` },
  // small granite setts
  setts: { size: 1024, seed: 109, relief: 0.030, glsl: `
    void surf(vec2 uv, out vec3 col, out float h, out float rough) {
      vec2 w = (vec2(pf(uv, vec2(8.0)), pf(uv + 0.4, vec2(8.0))) - 0.5) * 0.012, q = (uv + w) * vec2(14.0, 20.0); q.x += step(1.0, mod(q.y, 2.0)) * 0.5; vec2 id = vec2(mod(floor(q.x), 14.0), mod(floor(q.y), 20.0)), f = fract(q) - 0.5; float rnd = h1(id + SEED), r = length(max(abs(f) - vec2(0.33, 0.30), 0.0)) / 0.17, dome = 1.0 - smoothstep(0.35, 1.05, r), g = pf(uv, vec2(60.0));
      h = dome * (0.75 + rnd * 0.22) - dot(f, f) * 0.3 + g * 0.1; col = mix(vec3(0.045, 0.043, 0.040), mix(vec3(0.15, 0.148, 0.15), vec3(0.23, 0.205, 0.18), rnd), dome) * (0.75 + g * 0.5); rough = 0.44 + (1.0 - dome) * 0.35 + g * 0.1;
    }` },
  // running bond, 8 bricks to the repeat; tinted by the vertex colour
  brick: { size: 1024, seed: 113, relief: 0.016, glsl: `
    void surf(vec2 uv, out vec3 col, out float h, out float rough) {
      vec2 w = (vec2(pf(uv, vec2(30.0)), pf(uv + 0.4, vec2(30.0))) - 0.5) * 0.004, q = (uv + w) * vec2(8.0, 24.0); q.x += step(1.0, mod(q.y, 2.0)) * 0.5; vec2 id = vec2(mod(floor(q.x), 8.0), floor(q.y)), f = fract(q); vec2 d = min(f, 1.0 - f) / vec2(8.0, 24.0); float e = min(d.x, d.y), rnd = h1(id + SEED), j = smoothstep(0.0020, 0.0046, e), g = pf(uv, vec2(36.0)), fine = pn(uv, vec2(300.0));
      h = j * (0.8 + rnd * 0.15) + g * 0.25 + fine * 0.06; vec3 b = mix(vec3(0.72, 0.70, 0.68), vec3(1.25, 1.16, 1.08), rnd); b = mix(b, vec3(0.42, 0.42, 0.46), step(0.90, rnd)); col = mix(vec3(0.62, 0.64, 0.68), b * (0.7 + g * 0.55), j); float soot = smoothstep(0.5, 0.8, pf(uv + 0.7, vec2(4.0, 3.0))); col *= 1.0 - soot * 0.25; rough = 0.80;
    }` },
  // stucco with fine cracks and rain marks
  stucco: { size: 1024, seed: 127, relief: 0.007, glsl: `
    void surf(vec2 uv, out vec3 col, out float h, out float rough) {
      float a = pf(uv, vec2(6.0)), g = pf(uv, vec2(70.0)), f = pn(uv, vec2(330.0)), run = pf(uv, vec2(46.0, 3.0)); vec3 c = pv(uv + (vec2(pf(uv, vec2(8.0)), pf(uv + 0.4, vec2(8.0))) - 0.5) * 0.12, vec2(3.0), 1.0); float crack = (1.0 - smoothstep(0.0, 0.0035, c.x)) * smoothstep(0.5, 0.62, pf(uv + 0.6, vec2(5.0)));
      h = a * 0.4 + g * 0.35 + f * 0.12 - crack * 0.5; col = vec3(0.92) * (0.80 + a * 0.24 + g * 0.12); col *= 1.0 - smoothstep(0.52, 0.78, run) * 0.26; col *= 1.0 - crack * 0.45; rough = 0.72 + g * 0.14;
    }` },
  // glazed wall tiles, 10 cm
  tile: { size: 512, seed: 131, relief: 0.006, glsl: `
    void surf(vec2 uv, out vec3 col, out float h, out float rough) {
      vec2 q = uv * 8.0, id = floor(q), f = fract(q), d = min(f, 1.0 - f) / 8.0; float e = min(d.x, d.y), rnd = h1(id + SEED), j = smoothstep(0.003, 0.007, e), g = pf(uv, vec2(12.0)); h = j + rnd * 0.05 + g * 0.05; col = mix(vec3(0.45), vec3(0.90 + rnd * 0.16), j); rough = mix(0.75, 0.13 + rnd * 0.05, j);
    }` }
}

const HAZE = [0.034, 0.021, 0.033], DENSITY = 0.0056
export const fog = () => new THREE.FogExp2(new THREE.Color(...HAZE), DENSITY)
const vec = (a) => `vec3(${a.map((n) => n.toFixed(5)).join(', ')})`
const LINE = 'float ln(float d, float w) { float f = fwidth(d) * 0.75 + 1e-5; return 1.0 - smoothstep(w - f, w + f, abs(d)); }\n'
export const HAZED = `vec3 hazed(vec3 c, float d) { float k = d * ${DENSITY}; return mix(${vec(HAZE)}, c, exp(-k * k)); }\n`
const VERT = 'varying vec2 vUv; varying vec3 vW, vT, vN; void main() { vUv = uv; vT = color.rgb; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }'
const FRAG = `varying vec2 vUv; varying vec3 vW, vT, vN; uniform float uTime; ${HAZED} float h11(float n) { return fract(sin(n * 127.1) * 43758.5453); } float h12(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }\n`

// asphalt and stone under a film of water: puddles lie flat, raindrops ring them
function soak(mat) {
  const inner = mat.onBeforeCompile
  mat.onBeforeCompile = (s) => {
    inner(s)
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
      { vec2 rp = vec2(0.0); float far_ = length(vViewPosition);
        if (gWet > 0.02 && far_ < 26.0) for (int k = 0; k < 2; k++) {
          vec2 p = vWp.xz * (k == 0 ? 2.3 : 3.7) + float(k) * 7.3, id = floor(p), f = fract(p) - 0.5; vec3 q = fract(vec3(id.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); float rnd = fract((q.x + q.y) * q.z), ph = uTime * 1.35 + rnd * 7.0, cyc = floor(ph), t = fract(ph);
          vec2 c = (fract(vec2(rnd * 91.7 + cyc * 0.37, rnd * 47.3 + cyc * 0.71)) - 0.5) * 0.5; float d = length(f - c), w = d - t * 0.46; rp += (f - c) / max(d, 1e-3) * sin(w * 62.0) * exp(-abs(w) * 26.0) * (1.0 - t) * smoothstep(0.5, 0.4, max(abs(f.x), abs(f.y))); }
        normal = normalize(mix(normal, nonPerturbedNormal, clamp(gWet * 1.05, 0.0, 1.0)) + (viewMatrix * vec4(rp.x, 0.0, rp.y, 0.0)).xyz * 0.16 * gWet * smoothstep(26.0, 9.0, far_)); }`)
  }
  return mat
}

export function cityMaterials({ S, light, noise, lit, surf, std }, { mirror, uTime, uClock, uSignal, signs, fountain, moon }) {
  const M = {}, U = (o = {}) => ({ uTime, ...o })
  const own = (name, body, { uniforms = {}, head = '', ...o } = {}) => (M[name] = new THREE.ShaderMaterial({ name, vertexColors: true, uniforms: U(uniforms), vertexShader: VERT, fragmentShader: FRAG + head + `void main() { ${body} }`, ...o }))
  // ---------- ground ----------
  const wet = (key, name, tile, map, { level = 0.5, dry = 1, bump = 1, stretch = 0.13, strength = 1.35, wx = '' } = {}) => (M[name] = soak(lit(surf(key, { lightMap: light[map], roughness: 1, normalScale: new THREE.Vector2(bump, bump) }), {
    name, tile, glossy: false, uniforms: { uTime }, mirror: map === '' && { ...mirror, y: 0, f0: 0.045, strength, bend: 0.045, blur: 7.5, stretch },
    head: LINE + 'uniform float uTime; float gWet = 0.0, gPaint = 0.0;\n',
    weather: `{ ${wx} float a = wn(vWp * 0.21) * 0.62 + wn(vWp * 0.9 + 3.0) * 0.28 + wn(vWp * 3.1) * 0.10; gWet = smoothstep(${(level + 0.05).toFixed(3)}, ${(level - 0.05).toFixed(3)}, a); diffuseColor.rgb *= mix(0.72, 0.42, gWet); }`,
    weatherRough: `roughnessFactor = mix(roughnessFactor * ${(0.62 * dry).toFixed(3)}, 0.035, gWet);`
  })))
  wet('asphalt', 'Road', 2.6, '', { level: 0.44, wx: /* glsl */ `
    vec2 p = vWp.xz; float wear = smoothstep(0.24, 0.60, wn(vWp * 1.7) * 0.6 + wn(vWp * 7.0) * 0.4), w = 0.0, y = 0.0;
    if (p.y > 26.5) { float s = step(34.2, p.y); y = (ln(p.x - 0.12, 0.05) + ln(p.x + 0.12, 0.05)) * s; w = (ln(abs(p.x) - 3.4, 0.05) * step(0.45, fract(p.y / 6.0)) + ln(abs(p.x) - 6.55, 0.05)) * s; w += step(30.4, p.y) * step(p.y, 33.2) * step(0.5, fract(p.x / 1.1)) * step(abs(p.x), 6.6) + step(33.9, p.y) * step(p.y, 34.3) * step(0.1, p.x) * step(p.x, 6.5); }
    else { float ax = abs(p.x), z = p.y - 22.5; y = (ln(abs(z) - 0.62, 0.05)) * step(11.6, ax); w = step(7.4, ax) * step(ax, 10.6) * step(0.5, fract(p.y / 1.1)) * step(abs(z), 3.9) + ln(abs(z) - 3.85, 0.05) * step(11.4, ax) + step(11.0, ax) * step(ax, 11.4) * step(0.6, abs(z)) * step(p.x * z, 0.0) * step(abs(z), 3.8); }
    gPaint = clamp(w + y, 0.0, 1.0) * wear; diffuseColor.rgb = mix(diffuseColor.rgb, y > w ? vec3(0.50, 0.33, 0.05) : vec3(0.52, 0.52, 0.50), gPaint * 0.9);` })
  wet('slab', 'Walk', 2.4, '', { level: 0.38, bump: 0.8, wx: /* glsl */ `vec2 p = vWp.xz; float k = p.y > 29.0 ? abs(p.x) - 7.0 : p.y < 20.0 ? 18.5 - p.y : p.y - 26.5; float kerb = step(0.0, k) * step(k, 0.16); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.29, 0.28), kerb); float tact = step(1.35, k) * step(k, 1.65); vec2 q = fract(p * 9.0) - 0.5; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.30, 0.07) * (0.75 + 0.5 * smoothstep(0.34, 0.26, length(q))), tact * 0.85);` })
  wet('slab', 'Plaza', 3.0, '', { level: 0.43, bump: 0.6, dry: 0.8, strength: 1.5, wx: /* glsl */ `
    vec2 p = vWp.xz - ${`vec2(${fountain[0].toFixed(1)}, ${fountain[2].toFixed(1)})`}; float r = length(p), turn = atan(p.x, -p.y), k = abs(fract(turn / 0.3926991 + 0.5) - 0.5) * 0.3926991 * r;
    float disc = step(r, 13.2), rings = ln(r - 6.4, 0.14) + ln(r - 9.7, 0.14) + ln(r - 13.0, 0.22), rays = step(k, (13.0 - r) * 0.115) * step(6.4, r) * disc; vec3 tone = mix(vec3(0.72, 0.74, 0.80), mix(vec3(0.50, 0.53, 0.62), vec3(1.55, 1.36, 1.10), rays), disc); diffuseColor.rgb = mix(diffuseColor.rgb * tone, vec3(0.42, 0.27, 0.10), clamp(rings, 0.0, 1.0) * 0.75);` })
  wet('setts', 'Setts', 2.2, '', { level: 0.40, bump: 1, stretch: 0.10, wx: 'float ch = smoothstep(0.34, 0.10, abs(vWp.z - 43.3)); diffuseColor.rgb *= 1.0 - ch * 0.35;' })
  M.Shop = lit(surf('tile', { lightMap: light[''], vertexColors: true, roughness: 1 }), { name: 'Shop', tile: 2.4, glossy: false, mirror: { ...mirror, y: 0, f0: 0.05, strength: 0.9, bend: 0.03, blur: 6 }, weather: '{ float wood = step(diffuseColor.b * 1.5, diffuseColor.r); vec3 b = diffuseColor.rgb; float g = wn(vec3(vWp.x * 1.2, 0.0, vWp.z * 16.0)), pl = floor(vWp.z * 7.0), jt = smoothstep(0.02, 0.05, min(fract(vWp.z * 7.0), 1.0 - fract(vWp.z * 7.0))) ; diffuseColor.rgb = mix(b, b * (0.7 + 0.5 * g) * (0.8 + 0.35 * fract(sin(pl * 91.7) * 437.5)) * jt, wood); }' })
  wet('tile', 'Platform', 2.4, 'u', { level: 0.2, wx: 'diffuseColor.rgb *= vec3(0.40, 0.44, 0.48); float e = 22.62 - vWp.x; vec2 q = fract(vWp.xz * 9.0) - 0.5; float tact = step(0.0, e) * step(e, 0.32); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.70, 0.48, 0.08) * (0.75 + 0.5 * smoothstep(0.34, 0.26, length(q))), tact);' })
  M.Terrace = lit(surf('wood', { lightMap: light.u, roughness: 0.75, color: 0x7a5236 }), { name: 'Terrace', tile: 1.1, glossy: true, weather: '{ float q = vWp.x * 6.5, j = min(fract(q), 1.0 - fract(q)); diffuseColor.rgb *= smoothstep(0.02, 0.06, j) * (0.72 + 0.5 * fract(sin(floor(q) * 91.7) * 437.5)); }', weatherRough: 'roughnessFactor *= 0.45 + 0.5 * wn(vWp * 0.8);' })
  wet('slab', 'Deck', 2.2, 'u', { level: 0.42, bump: 0.6, wx: 'diffuseColor.rgb *= vec3(0.95, 0.88, 0.78);' })
  // ---------- walls ----------
  const rain = 'float down = smoothstep(5.0, 0.0, vWp.y); diffuseColor.rgb *= 1.0 - down * 0.22 * wn(vWp * vec3(1.6, 0.5, 1.6));'
  M.Brick = lit(surf('brick', { vertexColors: true, roughness: 0.9 }), { name: 'Brick', vertexLit: true, tile: 1.9, weather: rain })
  M.Plaster = lit(surf('stucco', { vertexColors: true, roughness: 0.9 }), { name: 'Plaster', vertexLit: true, tile: 3.6, weather: rain })
  M.Concrete = lit(surf('stucco', { vertexColors: true, roughness: 0.85 }), { name: 'Concrete', vertexLit: true, tile: 2.6 })
  M.Stone = lit(surf('stucco', { vertexColors: true, roughness: 0.62, normalScale: new THREE.Vector2(0.7, 0.7) }), { name: 'Stone', vertexLit: true, tile: 2.2, glossy: true })
  M.StoneT = lit(surf('stucco', { vertexColors: true, roughness: 0.4 }), { name: 'StoneT', vertexLit: true, tile: 1.6, glossy: true })
  M.Tile = lit(surf('tile', { vertexColors: true, roughness: 1 }), { name: 'Tile', vertexLit: true, tile: 1.2, glossy: true })
  M.Hull = lit(std({ vertexColors: true, roughness: 0.42 }), { name: 'Hull', vertexLit: true, glossy: true })
  M.Tyre = lit(std({ vertexColors: true, roughness: 0.85 }), { name: 'Tyre', vertexLit: true })
  M.Soil = lit(surf('soil', { roughness: 1 }), { name: 'Soil', vertexLit: true, tile: 1.2 })
  M.Tarp = lit(surf('weave', { vertexColors: true, roughness: 0.7, side: THREE.DoubleSide }), { name: 'Tarp', vertexLit: true, tile: 0.6, finish: 'outgoingLight = max(outgoingLight * 1.15, vec3(0.0));' })
  // ---------- light ----------
  const glowing = (k) => Object.assign(new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(k, k, k), side: THREE.DoubleSide }), {
    onBeforeCompile(s) { s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb *= clamp(vColor.rgb, 0.0, 1.0);') } // thin tubes: no overshoot at their edges
  })
  Object.assign(M, { Glow: glowing(2.6), Neon: glowing(4.2), Tail: glowing(2.2) })
  own('Bulb', 'float on = smoothstep(0.55, 0.0, abs(fract(vT.r - uTime * 0.55) - 0.5)); gl_FragColor = vec4(hazed(vec3(1.0, 0.70, 0.34) * (0.7 + 3.4 * on), length(vW - cameraPosition)), 1.0);')
  own('Lantern', 'vec3 V = normalize(cameraPosition - vW); float f = clamp(dot(normalize(vN), V), 0.0, 1.0), rib = 0.82 + 0.18 * abs(sin(vUv.y * 60.0)); gl_FragColor = vec4(hazed(vT * (0.35 + 1.5 * f * f) * rib + vec3(1.0, 0.62, 0.25) * pow(f, 5.0) * 0.8, length(vW - cameraPosition)), 1.0);')
  own('Moon', /* glsl */ `vec3 N = normalize(vN), V = normalize(cameraPosition - vW), q = (vW - ${vec(moon)}) * 1.1; float f = clamp(dot(N, V), 0.0, 1.0); vec3 w = abs(N); float a = texture2D(tNoise, q.xy * 0.12 + 0.2).r * w.z + texture2D(tNoise, q.zy * 0.12 + 0.6).r * w.x + texture2D(tNoise, q.xz * 0.12).r * w.y, b = texture2D(tNoise, q.xy * 0.47).r * w.z + texture2D(tNoise, q.zy * 0.47 + 0.3).r * w.x + texture2D(tNoise, q.xz * 0.47).r * w.y; a /= w.x + w.y + w.z; b /= w.x + w.y + w.z;
    float sea = smoothstep(0.40, 0.60, a * 0.8 + b * 0.2); gl_FragColor = vec4(hazed(mix(vec3(1.0, 0.80, 0.54) * 1.05, vec3(1.0, 0.92, 0.76) * 2.1, sea) * (0.80 + 0.30 * b) * (0.45 + 0.62 * f), length(vW - cameraPosition)), 1.0);`, { uniforms: { tNoise: { value: noise } }, head: 'uniform sampler2D tNoise;\n' })
  own('Signal', /* glsl */ `float lens = vT.b > 0.5 ? 1.0 : smoothstep(0.52, 0.46, length(vUv - 0.5)); float s = vT.g > 0.5 ? uSignal.x : uSignal.y, on = 0.0; vec3 c = vec3(0.0);
    if (vT.b > 0.5) { bool red = vT.r > 0.5; on = red ? step(s, 0.5) : step(1.5, s); c = red ? vec3(1.0, 0.16, 0.08) : vec3(0.10, 1.0, 0.45); vec2 q = (vUv - vec2(0.5, 0.0)) * vec2(1.0, 1.0); float head_ = smoothstep(0.10, 0.08, length(q - vec2(0.0, 0.80))), body = step(abs(q.x), 0.09 + 0.05 * step(q.y, 0.35) * step(0.0, 0.35 - q.y)) * step(0.12, q.y) * step(q.y, 0.66); lens = max(head_, body); }
    else { c = vT.r < 0.25 ? vec3(1.0, 0.14, 0.06) : vT.r < 0.5 ? vec3(1.0, 0.62, 0.08) : vec3(0.12, 1.0, 0.50); on = vT.r < 0.25 ? step(s, 0.5) : vT.r < 0.5 ? step(0.5, s) * step(s, 1.5) : step(1.5, s); }
    gl_FragColor = vec4(hazed(c * lens * (0.05 + 3.4 * on) + 0.004, length(vW - cameraPosition)), 1.0);`, { uniforms: { uSignal }, head: 'uniform vec2 uSignal; // 0 red, 1 amber, 2 green for each street\n' })
  // ---------- windows: a room is ray traced behind every pane ----------
  own('Room', /* glsl */ `
    vec3 N = normalize(vN), T = normalize(cross(vec3(0.0, 1.0, 0.0), N)), V = normalize(vW - cameraPosition); vec2 sz = vT.gb * 8.0; float sd = vT.r * 917.0 + floor(vT.g * 91.0), dist = length(vW - cameraPosition), deep = 3.4;
    vec3 d = vec3(dot(V, T), V.y, max(dot(V, -N), 1e-3)), o = vec3(vUv * sz, 0.0); vec2 lo = vec2(-0.5, -min(0.5, sz.y * 0.2)), hi = sz + vec2(0.5, 0.35); vec3 tm = vec3(((d.x > 0.0 ? hi.x : lo.x) - o.x) / (abs(d.x) < 1e-4 ? 1e-4 : d.x), ((d.y > 0.0 ? hi.y : lo.y) - o.y) / (abs(d.y) < 1e-4 ? 1e-4 : d.y), deep / d.z); float t = min(tm.x, min(tm.y, tm.z)); vec3 p = o + d * t;
    float r1 = h11(sd), r2 = h11(sd + 3.1), r3 = h11(sd + 7.7), on = step(r1, 0.62); vec3 warm = mix(vec3(1.0, 0.62, 0.30), vec3(1.0, 0.82, 0.58), r2); warm = mix(warm, vec3(0.62, 0.84, 1.0), step(0.80, r2)); warm = mix(warm, vec3(1.0, 0.36, 0.62), step(0.94, r2)); vec3 paint = mix(vec3(0.62, 0.55, 0.46), vec3(0.40, 0.50, 0.52), r3);
    vec3 lampAt = vec3(sz.x * 0.5, sz.y - 0.12, deep * 0.5); float near = 1.0 / (0.55 + dot(p - lampAt, p - lampAt) * 0.42); vec3 c = paint;
    if (t == tm.z) { vec2 q = p.xy / sz; float shelf = step(0.55, r3) * step(q.x, 0.62) * step(0.10, q.x), row = fract(q.y * 5.0); vec3 books = vec3(h12(vec2(floor(q.x * sz.x * 13.0), floor(q.y * 5.0) + sd)), h12(vec2(floor(q.x * sz.x * 13.0) + 9.0, sd)), 0.35) * 0.55 + 0.08; c = mix(c, row < 0.12 ? vec3(0.20, 0.12, 0.07) : row < 0.12 + 0.7 * h12(vec2(floor(q.x * sz.x * 13.0) + 4.0, floor(q.y * 5.0))) + 0.1 ? books : vec3(0.08, 0.06, 0.05), shelf); vec2 f = abs(q - vec2(0.55, 0.62)) - vec2(0.16, 0.13); c = mix(c, max(f.x, f.y) > -0.015 ? vec3(0.10, 0.07, 0.05) : mix(vec3(0.7, 0.4, 0.3), vec3(0.2, 0.4, 0.5), q.y * 2.0 - 0.8), step(max(f.x, f.y), 0.0) * (1.0 - shelf)); }
    else if (t == tm.y) c = d.y > 0.0 ? vec3(0.75) : vec3(0.24, 0.16, 0.10);
    vec3 col = c * warm * near * 1.15 * on; col += warm * on * 2.2 * smoothstep(0.24, 0.17, length(cross(lampAt - o, d)) ) * step(0.35, r3);
    float tv = step(0.62, r1) * step(r1, 0.72); col += tv * c * vec3(0.18, 0.34, 0.62) * (0.35 + 0.35 * h11(floor(uTime * 5.0) + sd)) * near;
    float drape = 0.16 + 0.24 * h11(sd + 11.0), e = min(vUv.x, 1.0 - vUv.x), cur = step(e, drape) * step(0.30, h11(sd + 5.0)), fold = 0.65 + 0.35 * sin(vUv.x * sz.x * 34.0); vec3 cloth = mix(vec3(0.75, 0.66, 0.52), vec3(0.50, 0.22, 0.20), step(0.6, h11(sd + 13.0))); col = mix(col, cloth * fold * (warm * on * 0.30 + 0.008), cur);
    float blind = step(0.74, h11(sd + 17.0)) * step(h11(sd + 19.0), vUv.y + 0.15); col = mix(col, vec3(0.70, 0.64, 0.54) * warm * on * 0.34 * (0.6 + 0.4 * step(0.35, fract(vUv.y * sz.y * 15.0))), blind); col = min(col, vec3(2.4)) * 0.80;
    float nv = clamp(-dot(V, N), 0.0, 1.0), F = 0.03 + 0.97 * pow(1.0 - nv, 5.0); vec3 R = reflect(V, N); vec3 env = mix(vec3(0.055, 0.032, 0.052), vec3(0.012, 0.012, 0.028), smoothstep(-0.1, 0.6, R.y)) + vec3(0.10, 0.05, 0.05) * smoothstep(0.1, -0.3, R.y);
    gl_FragColor = vec4(hazed(col * (1.0 - F) + env * (F + 0.12), dist), 1.0);`)
  // ---------- towers beyond the streets ----------
  own('Far', /* glsl */ `
    vec3 N = normalize(vN); float dist = length(vW - cameraPosition), sd = vT.r * 971.0, kind = vT.b, up = step(0.5, N.y); vec3 c;
    bool deco = kind > 0.3 && kind < 0.8; vec2 cell = deco ? vec2(0.92, 3.3) : vec2(2.2 + 1.8 * h11(sd), 3.2 + 0.5 * h11(sd + 2.0)); vec2 q = vUv / cell, id = floor(q), f = fract(q), fw = fwidth(q) + 1e-4;
    float r = h12(id + sd), lit = step(r, deco ? 0.46 : 0.20 + 0.30 * h11(sd + 5.0)), floor_ = step(0.90, h12(vec2(id.y, sd + 3.0))); lit = max(lit, floor_ * step(0.2, r)); vec2 half_ = deco ? vec2(0.36, 0.33) : vec2(0.26 + 0.16 * h11(sd + 7.0), 0.24 + 0.12 * h11(sd + 8.0));
    vec2 w = smoothstep(half_ + fw, half_ - fw, abs(f - 0.5)); float win = w.x * w.y, blur_ = clamp(max(fw.x, fw.y) * 1.4, 0.0, 1.0); win = mix(win, half_.x * half_.y * 4.0, smoothstep(0.35, 1.0, blur_)); lit = mix(lit, 0.30, smoothstep(0.5, 1.2, blur_));
    float hue = h12(id + sd + 31.0); vec3 tone = mix(vec3(1.0, 0.60, 0.27), vec3(1.0, 0.80, 0.52), hue); tone = mix(tone, vec3(0.50, 0.78, 1.0), step(0.78, hue) * step(0.3, h11(sd + 9.0))); tone = mix(tone, vec3(1.0, 0.36, 0.66), step(0.965, hue)); if (h11(sd + 12.0) > 0.86) tone = mix(tone, vec3(0.42, 0.80, 1.0), 0.8);
    vec3 wall = mix(vec3(0.0075, 0.0085, 0.0140), vec3(0.0160, 0.0120, 0.0135), vT.g) * (0.8 + 0.4 * h12(vec2(id.y, sd))) + vec3(0.060, 0.026, 0.030) * exp(-vW.y / 17.0); wall += vec3(0.010, 0.008, 0.016) * smoothstep(0.2, 0.9, N.z);
    c = mix(wall, tone * (0.30 + 0.95 * r / 0.5) * lit * 0.85 + vec3(0.006, 0.007, 0.012), win); float edge = h11(sd + 21.0); if (edge > 0.80 && !deco) { float s = smoothstep(0.30 + fwidth(vUv.x), 0.30, abs(vUv.x - 0.5)); c += (edge > 0.9 ? vec3(0.20, 0.9, 1.0) : vec3(1.0, 0.25, 0.62)) * s * 1.2; }
    c = mix(c, vec3(0.010, 0.010, 0.016), up); gl_FragColor = vec4(hazed(c, dist), 1.0);`)
  // the city seen from above: blocks, lit streets, a crawl of head and tail lights
  own('FarGround', /* glsl */ `
    vec2 p = vW.xz; float dist = length(vW - cameraPosition); vec2 g = vec2(62.0, 58.0), o = p + vec2(4.0, 5.5), id = floor(o / g + 0.5), f = o - id * g; vec3 c = vec3(0.012, 0.011, 0.016);
    for (int k = 0; k < 2; k++) { float a = k == 0 ? f.x : f.y, b = k == 0 ? p.y : p.x, lane = k == 0 ? id.x : id.y + 40.0; float road = smoothstep(7.5, 6.5, abs(a)); if (road <= 0.0) continue; c = mix(c, vec3(0.040, 0.026, 0.024), road); float side = sign(a), l = floor(abs(a) / 3.2), u = (b * side + uTime * (7.0 + 2.0 * l)) / 13.0, cell = floor(u), r = h12(vec2(cell, lane + l * 7.0 + side)); vec2 q = vec2((fract(u) - 0.5) * 13.0, abs(a) - (l + 0.5) * 3.2); float w = fwidth(b) * 0.6 + 0.35, on = step(r, 0.42) * step(l, 1.5) * exp(-dot(q, q) / (w * w * 2.2)) * min(1.0, 0.5 / w); bool toward = (k == 0 ? (cameraPosition.z - p.y) : (cameraPosition.x - p.x)) * -side > 0.0; c += (toward ? vec3(1.0, 0.86, 0.62) : vec3(1.0, 0.10, 0.05)) * on * 2.4; float lamp = exp(-pow(abs(abs(a) - 7.0), 2.0) * 0.5) * exp(-pow((fract(b / 17.0) - 0.5) * 17.0, 2.0) * 0.06); c += vec3(0.30, 0.15, 0.06) * lamp * 0.8; }
    gl_FragColor = vec4(hazed(c, dist), 1.0);`)
  // ---------- painted lights ----------
  const map = (t) => ({ uniforms: { tMap: { value: t } }, head: 'uniform sampler2D tMap;\n' })
  // R: tubes and letters, G: their halo, B: a lit panel behind them
  const neonSign = /* glsl */ `vec4 m = texture2D(tMap, vUv); float id = floor(vUv.x * 8.0) + floor(vUv.y * 8.0) * 8.0, fl = 1.0; if (h11(id + 3.0) > 0.80) { float k = h11(floor(uTime * 11.0) + id); fl = step(0.92, h11(floor(uTime * 0.7) + id * 1.7)) > 0.5 ? 0.35 + 0.65 * step(0.4, k) : 1.0; }
    vec3 t = vT, panel = mix(t, vec3(dot(t, vec3(0.333))), 0.10) * (0.72 + 0.35 * (1.0 - abs(vUv.y * 2.0 - 1.0))), tube = mix(t * 2.4, vec3(2.4) * mix(t, vec3(1.0), 0.6), m.r); vec3 c = m.b > 0.5 ? mix(panel * 1.15, vec3(0.020, 0.014, 0.022), m.r) : vec3(0.006, 0.005, 0.010) + t * m.g * 0.85 + tube * m.r; gl_FragColor = vec4(hazed(c * fl, length(vW - cameraPosition)), 1.0);`
  own('SignH', neonSign, map(signs.SignH)); own('SignV', neonSign, map(signs.SignV))
  const picture = (k) => `gl_FragColor = vec4(hazed(texture2D(tMap, vUv).rgb * ${k}, length(vW - cameraPosition)), 1.0);`
  own('SignT', picture('vec3(2.2)'), map(signs.SignT)); own('Marquee', picture('vec3(1.7)'), map(signs.Marquee)); own('Poster', picture('vT * 0.85'), map(signs.Poster)); own('Menu', picture('vec3(0.5)'), map(signs.Menu)); own('Next', picture('vec3(1.7)'), map(signs.Next)); own('Lobby', picture('vec3(1.05)'), map(signs.Lobby)); own('Cabin', picture('vec3(1.15)'), { ...map(signs.Cabin), side: THREE.DoubleSide })
  // LED walls: four campaigns in turn, one lamp per cell when you stand close
  own('Ad', /* glsl */ `
    float n = uTime / 9.0 + vT.r * 4.0, k = floor(n), t = fract(n), asp = vT.g * 4.0 / 2.0; vec2 px = vec2(256.0, 128.0) * vec2(min(asp, 1.6), 1.0), u = (floor(vUv * px) + 0.5) / px, f = fract(vUv * px) - 0.5; float near = smoothstep(0.7, 0.25, max(fwidth(vUv.x) * px.x, fwidth(vUv.y) * px.y));
    vec2 cu = mix(vUv, u, near); float wipe = smoothstep(0.0, 0.07, t - cu.x * 0.10); vec2 q = cu; q.x = (q.x - 0.5) * min(asp, 1.35) + 0.5; q = (q - 0.5) * (1.04 - 0.05 * t) + 0.5; float a = mod(k, 4.0), b = mod(k + 3.0, 4.0); vec2 ca = vec2(mod(a, 2.0), 1.0 - floor(a / 2.0)), cb = vec2(mod(b, 2.0), 1.0 - floor(b / 2.0));
    vec3 A = texture2D(tMap, (ca + clamp(q, 0.004, 0.996)) * 0.5).rgb, B = texture2D(tMap, (cb + clamp(q, 0.004, 0.996)) * 0.5).rgb, c = mix(B, A, wipe); c += vec3(0.6, 0.8, 1.0) * smoothstep(0.12, 0.0, abs(t - cu.x * 0.10 - 0.035)) * step(t, 0.17) * 0.6; c *= mix(1.0, smoothstep(0.52, 0.22, length(f)) * 1.9, near); gl_FragColor = vec4(hazed(c * 0.92 * (0.96 + 0.04 * sin(vUv.y * 9.0 - uTime * 3.0)), length(vW - cameraPosition)), 1.0);`, map(signs.Ad))
  // arcade machines
  own('Screen', /* glsl */ `
    vec2 g = vec2(40.0, 36.0), q = floor(vUv * g), u = q / g; float s = vT.r * 97.0, k = floor(vT.r * 3.0), t = uTime; vec3 c = vec3(0.01, 0.01, 0.05);
    if (k < 1.0) { c += step(0.975, h12(q + floor(t * 6.0) * vec2(0.0, 1.0) + s)) * vec3(0.7, 0.8, 1.0); vec2 e = vec2(mod(q.x + floor(sin(t * 0.8 + s) * 5.0), 7.0), mod(q.y, 6.0)); if (q.y > 17.0 && q.y < 34.0 && e.x < 4.0 && e.y < 3.0 && (e.x + e.y > 0.5)) c = mix(vec3(1.0, 0.3, 0.6), vec3(0.3, 1.0, 0.7), step(26.0, q.y)); float x = floor(20.0 + sin(t * 1.3 + s) * 13.0); if (abs(q.x - x) < 2.5 && q.y < 4.0 && q.y > 1.0) c = vec3(0.4, 0.9, 1.0); if (abs(q.x - x) < 0.6 && abs(q.y - mod(t * 22.0, 34.0)) < 2.0) c = vec3(1.0, 1.0, 0.5); }
    else if (k < 2.0) { float h = 14.0; if (q.y > 15.0) c = mix(vec3(0.95, 0.35, 0.50), vec3(0.25, 0.10, 0.45), (q.y - 15.0) / 21.0); else { float z = 15.5 - q.y, x = (q.x - 20.0) / z + sin(t * 0.5 + s) * 0.8 / z * 3.0; c = mod(floor(12.0 / z * 3.0 + t * 5.0), 2.0) < 0.5 ? vec3(0.10, 0.10, 0.16) : vec3(0.15, 0.15, 0.22); if (abs(x) > 1.35) c = vec3(0.10, 0.45, 0.28); if (abs(x) < 0.07 && mod(floor(12.0 / z * 3.0 + t * 9.0), 2.0) < 0.5) c = vec3(1.0, 0.95, 0.5); } if (abs(q.x - 20.0 - floor(sin(t + s) * 4.0)) < 3.5 && q.y > 2.0 && q.y < 6.0) c = vec3(1.0, 0.25, 0.15); if (length(q - vec2(29.0, 27.0)) < 4.0) c = vec3(1.0, 0.85, 0.4); }
    else { float col = floor(q.x / 4.0), fall = floor(6.0 + 5.0 * h11(col + s)); float r = h12(vec2(col, floor(q.y / 4.0)) + s); if (q.y < fall * 2.6) c = (0.5 + 0.5 * cos(6.283 * (r + vec3(0.0, 0.33, 0.67)))) * (mod(q.x, 4.0) < 1.0 || mod(q.y, 4.0) < 1.0 ? 0.5 : 1.0); vec2 b = vec2(16.0 + 4.0 * floor(sin(floor(t * 0.7) * 2.1 + s) * 3.0), 34.0 - mod(floor(t * 7.0), 20.0)); if (abs(q.x - b.x) < 4.0 && abs(q.y - b.y) < 2.0) c = vec3(1.0, 0.8, 0.2); }
    gl_FragColor = vec4(hazed(c * (0.8 + 0.2 * sin(vUv.y * 300.0)) * 1.25, length(vW - cameraPosition)), 1.0);`)
  // fountain basins: lit turquoise water, rings from the falling jets, the lamp as a broken path
  own('Pool', /* glsl */ `
    vec2 p = vW.xz - ${`vec2(${fountain[0].toFixed(1)}, ${fountain[2].toFixed(1)})`}; float r = length(p), t = uTime; vec2 n = vec2(0.0); for (int i = 0; i < 8; i++) { float a = float(i) * 0.7853982; vec2 c = vec2(cos(a), sin(a)) * 3.1, d = p - c; float l = length(d); n += d / max(l, 0.05) * cos(l * 13.0 - t * 9.0) * exp(-l * 0.75) * 0.13; }
    n += (texture2D(tNoise, vW.xz * 0.21 + t * 0.021).rg - 0.5) * 0.35 + (texture2D(tNoise, vW.xz * 0.57 - t * 0.043).rg - 0.5) * 0.25; vec3 N = normalize(vec3(n.x, 1.0, n.y)), V = normalize(cameraPosition - vW), R = reflect(-V, N); float F = 0.02 + 0.66 * pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 5.0);
    float ca = texture2D(tNoise, vW.xz * 0.33 + n * 0.12 + t * 0.03).r * texture2D(tNoise, vW.xz * 0.29 - n * 0.1 - t * 0.026).r; vec3 body = mix(vec3(0.02, 0.22, 0.30), vec3(0.05, 0.62, 0.74), smoothstep(5.0, 1.0, r)) * (0.75 + 2.6 * smoothstep(0.14, 0.50, ca)); vec3 m = ${vec(moon)} - vW; float md = length(cross(m, R)) / 1.5, hit = smoothstep(1.35, 0.7, md) * step(0.0, dot(m, R));
    vec3 refl = mix(vec3(0.050, 0.030, 0.050), vec3(0.02, 0.02, 0.05), clamp(R.y, 0.0, 1.0)) + vec3(1.0, 0.86, 0.64) * 1.7 * hit; gl_FragColor = vec4(hazed(body * (1.0 - F) + refl * F + vec3(1.0, 0.86, 0.64) * hit * 0.10, length(vW - cameraPosition)), 1.0);`, { uniforms: { tNoise: { value: noise } }, head: 'uniform sampler2D tNoise;\n' })
  M.Glazing = new THREE.ShaderMaterial({
    name: 'Glazing', transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: U({ tNoise: { value: noise } }),
    vertexShader: 'varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    // drops and slow runs of rain catch the lights
    fragmentShader: `uniform sampler2D tNoise; uniform float uTime; varying vec3 vW; ${HAZED} float h12(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      void main() { vec3 N = normalize(cross(dFdx(vW), dFdy(vW)) + 1e-9), V = normalize(cameraPosition - vW); if (dot(N, V) < 0.0) N = -N; float nv = clamp(dot(N, V), 0.0, 1.0), f = 0.025 + 0.97 * pow(1.0 - nv, 5.0), dist = length(cameraPosition - vW), sm = texture2D(tNoise, vW.xz * 0.05 + vW.y * 0.03).r;
        vec2 u = vec2(abs(N.x) > abs(N.z) ? vW.z : vW.x, vW.y), q = u * vec2(26.0, 20.0), id = floor(q); float col = floor(u.x * 9.0), run = fract(u.y * 0.35 + uTime * (0.10 + 0.12 * h12(vec2(col, 3.0))) + h12(vec2(col, 9.0))), trail = smoothstep(0.10, 0.04, abs(fract(u.x * 9.0) - 0.5 + 0.12 * sin(u.y * 9.0 + col))) * smoothstep(0.35, 0.0, run) * step(0.72, h12(vec2(col, 5.0)));
        vec2 c = vec2(h12(id), h12(id + 9.0)) * 0.6 + 0.2; float d = length(fract(q) - c), rnd = h12(id + 4.0), drop = smoothstep(0.24 * rnd, 0.14 * rnd, d) * step(0.45, rnd); drop = max(drop, trail) * smoothstep(9.0, 2.5, dist) * step(abs(N.y), 0.6) * step(vW.y, 40.0);
        vec3 R = reflect(-V, N), env = mix(vec3(0.16, 0.085, 0.10), vec3(0.030, 0.026, 0.055), smoothstep(-0.2, 0.5, R.y)); gl_FragColor = vec4(env * f * (0.8 + 0.5 * sm) + vec3(0.042, 0.036, 0.042) * drop + vec3(0.0016, 0.0018, 0.0024), clamp(f * 0.7 + 0.012 + drop * 0.16, 0.0, 1.0)); }`,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor
  })
  M.Dial = clockMaterial(uClock)
  return M
}
