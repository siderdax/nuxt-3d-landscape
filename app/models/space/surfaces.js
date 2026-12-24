import * as THREE from 'three'
import { clockMaterial } from '../kit/clock'

// Materials of the terminus: polished terrazzo with brass inlay, tread plates, parquet, garden
// stone, ceramic hull panels, glass, and the painted boards, posters and dials.

export const RECIPES = ['wood', 'weave', 'clay', 'bark', 'soil']
export const CUSTOM = {
  // polished stone chips in dark cement
  terrazzo: { size: 1024, seed: 91, relief: 0.004, glsl: `
    void surf(vec2 uv, out vec3 col, out float h, out float rough) {
      vec3 a = pv(uv, vec2(58.0), 1.0), b = pv(uv + 0.37, vec2(120.0), 1.0); float s = pf(uv, vec2(5.0)), g = pn(uv, vec2(300.0));
      float ca = smoothstep(0.06, 0.12, a.x) * step(0.42, a.y), cb = smoothstep(0.05, 0.12, b.x) * step(0.55, b.y);
      col = vec3(0.50 + g * 0.06); vec3 t = mix(vec3(0.80, 0.77, 0.72), vec3(0.30, 0.31, 0.34), step(0.72, fract(a.y * 17.0))); t = mix(t, vec3(0.62, 0.46, 0.34), step(0.88, fract(a.y * 29.0))); col = mix(col, vec3(0.70, 0.68, 0.64), cb * 0.6); col = mix(col, t, ca * 0.85);
      h = 0.5 + g * 0.1; float smear = smoothstep(0.45, 0.75, pf(uv + 0.2, vec2(9.0, 4.0))); rough = 0.17 + smear * 0.13 + s * 0.05;
    }` },
  // ceramic hull tiles: staggered plates, fasteners, a little grime at the seams
  panel: { size: 1024, seed: 97, relief: 0.010, glsl: `
    float plateEdge(vec2 q, vec2 n, out vec2 id, out vec2 f) { q *= n; id = vec2(mod(floor(q.x), n.x), floor(q.y)); f = fract(q); vec2 d = min(f, 1.0 - f) / n; return min(d.x, d.y); }
    void surf(vec2 uv, out vec3 col, out float h, out float rough) {
      vec2 id, f, id2, f2; float e = plateEdge(uv, vec2(2.0, 3.0), id, f); float rnd = fract(sin(dot(id, vec2(12.7, 78.2)) + 1.3) * 4375.5), sub = plateEdge(uv, rnd > 0.8 ? vec2(4.0, 3.0) : vec2(2.0, 9.0), id2, f2); float has = step(0.45, rnd);
      float seam = smoothstep(0.0030, 0.0055, e), seam2 = mix(1.0, smoothstep(0.0012, 0.0028, sub), has), g = pf(uv, vec2(60.0, 40.0)), st = pf(uv, vec2(50.0, 4.0));
      vec2 b = abs(f - 0.5) * vec2(0.5, 0.3333); vec2 c = vec2(0.25, 0.16667) - 0.020 - b; float bolt = 1.0 - smoothstep(0.0045, 0.0062, length(c));
      h = seam * 0.65 + seam2 * 0.12 + bolt * 0.18 * seam + g * 0.05; float grime = smoothstep(0.045, 0.0, e) * smoothstep(0.35, 0.7, st);
      col = vec3(0.86 + rnd * 0.14 + g * 0.05) * (0.62 + 0.38 * seam) * (0.88 + 0.12 * seam2) * (1.0 - grime * 0.22) * (1.0 - bolt * 0.30); rough = 0.40 + g * 0.12 + grime * 0.2;
    }` },
  // hangar floor: steel plates with raised treads, scuffed by landing gear
  tread: { size: 1024, seed: 101, relief: 0.012, glsl: `
    void surf(vec2 uv, out vec3 col, out float h, out float rough) {
      vec2 q = uv * 2.0, f = fract(q); vec2 e = min(f, 1.0 - f); float seam = smoothstep(0.004, 0.009, min(e.x, e.y));
      vec2 t = uv * 44.0; vec2 c = floor(t), k = fract(t) - 0.5; float s = mod(c.x + c.y, 2.0) < 0.5 ? 1.0 : -1.0; k = mat2(0.7071, 0.7071 * s, -0.7071 * s, 0.7071) * k; float bump = 1.0 - smoothstep(0.75, 1.0, length(k * vec2(2.3, 7.0)));
      float wear = pf(uv, vec2(7.0)), scr = smoothstep(0.66, 0.78, pf(uv + 0.3, vec2(40.0, 3.0))), g = pf(uv, vec2(90.0)); h = seam * 0.5 + bump * 0.30 * smoothstep(0.75, 0.45, wear) + g * 0.04;
      col = vec3(0.56 + wear * 0.20 + g * 0.08) * (0.4 + 0.6 * seam); col = mix(col, vec3(0.86), scr * 0.25 + bump * 0.10); col *= 1.0 - smoothstep(0.62, 0.8, pf(uv + 0.6, vec2(5.0))) * 0.35; rough = 0.36 + wear * 0.22 - scr * 0.08;
    }` },
  // herringbone parquet
  parquet: { size: 1024, seed: 103, relief: 0.006, glsl: `
    void surf(vec2 uv, out vec3 col, out float h, out float rough) {
      vec2 p = uv * 24.0; float best = 1.0; vec2 l = vec2(0.0); vec3 id = vec3(0.0);
      vec2 c = floor(p); float m = mod(c.x - c.y, 8.0); bool hz = m < 4.0; vec2 o = hz ? vec2(c.x - m, c.y) : vec2(c.x, c.y - (7.0 - m)); vec2 q = p - o; if (!hz) q = q.yx; id = vec3(mod(o, 24.0), hz ? 1.0 : 2.0);
      l = vec2(q.x / 4.0, q.y); float r = fract(sin(dot(id, vec3(12.9, 78.2, 37.7))) * 43758.5); vec2 e = min(vec2(l.x * 4.0, l.y), vec2(4.0 - l.x * 4.0, 1.0 - l.y)); float gap = smoothstep(0.02, 0.06, min(e.x, e.y));
      vec2 gr = (hz ? uv : uv.yx) * vec2(12.0, 150.0) + r * 37.0; float g = pf(gr / vec2(12.0, 150.0) , vec2(12.0, 150.0)), g2 = pf(gr / vec2(12.0, 150.0) + 0.3, vec2(5.0, 60.0)); h = gap * 0.6 + g * 0.12 + r * 0.05;
      col = mix(vec3(0.27, 0.145, 0.07), vec3(0.52, 0.31, 0.16), r * 0.6 + g2 * 0.45) * (0.80 + g * 0.35) * (0.35 + 0.65 * gap); rough = 0.30 + g * 0.18 + (1.0 - gap) * 0.4;
    }` },
  // flagstones with moss in the joints
  slab: { size: 1024, seed: 107, relief: 0.030, glsl: `
    void surf(vec2 uv, out vec3 col, out float h, out float rough) {
      vec2 w = vec2(pf(uv, vec2(6.0)), pf(uv + 0.41, vec2(6.0))) - 0.5; vec3 v = pv(uv + w * 0.03, vec2(5.0), 0.8); float joint = smoothstep(0.025, 0.075, v.x), g = pf(uv, vec2(40.0)), g2 = pf(uv + 0.5, vec2(110.0)), moss = pf(uv, vec2(24.0));
      h = joint * (0.7 + v.y * 0.12) + g * 0.10 + g2 * 0.05; vec3 st = mix(vec3(0.40, 0.375, 0.335), vec3(0.60, 0.56, 0.49), v.y); st = mix(st, vec3(0.47, 0.40, 0.33), step(0.7, fract(v.y * 7.0)) * 0.5); col = st * (0.75 + g * 0.35 + g2 * 0.1); col = mix(mix(vec3(0.10, 0.135, 0.045), vec3(0.20, 0.24, 0.08), moss), col, joint); rough = 0.72 + (1.0 - joint) * 0.2 - g * 0.1;
    }` }
}

const worldN = 'inverseTransformDirection(normalize(vNormal), viewMatrix)'
const LINE = 'float ln(float d, float w) { float f = fwidth(d) * 0.75 + 1e-5; return 1.0 - smoothstep(w - f, w + f, abs(d)); }\n'

export function stationMaterials({ S, light, lightScale, gain, noise, lit, surf, std }, { mirror, sun, uTime, uClock, signs }) {
  const M = {}, floorOf = (key, name, tile, o) => lit(surf(key, { lightMap: light[''], roughness: 1, normalScale: new THREE.Vector2(o.bump ?? 1, o.bump ?? 1) }), { name, tile, glossy: false, mirror: o.mirror && { ...mirror, y: 0, ...o.mirror }, weather: o.weather, weatherRough: o.rough || '', head: LINE + (o.head || ''), finish: `outgoingLight -= reflectedLight.directSpecular * ${(o.calm ?? 0.6).toFixed(2)};` })
  const vec = (v) => `vec3(${[v.x, v.y, v.z].map((n) => n.toFixed(5)).join(', ')})`

  // concourse: rings and a compass rose of pale stone, brass between the fields
  M.Deck = floorOf('terrazzo', 'Deck', 1.7, {
    bump: 0.6, mirror: { f0: 0.055, strength: 1.15, bend: 0.03, blur: 9 },
    head: 'float gBrass = 0.0, gPale = 0.0;\n',
    weather: /* glsl */ `{
      vec2 p = vWp.xz; float r = length(p), a = atan(p.x, -p.y), hall = step(r, 16.62); vec3 dark = vec3(0.036, 0.050, 0.085), mid = vec3(0.080, 0.098, 0.140), pale = vec3(0.74, 0.67, 0.56), chips = diffuseColor.rgb; float lum = dot(chips, vec3(0.333));
      float s16 = 0.392699, k = abs(fract(a / s16 + 0.5) - 0.5) * s16, s8 = abs(fract(a / 0.785398 + 0.5) - 0.5) * 0.785398, s4 = abs(fract(a / 1.570796 + 0.5) - 0.5) * 1.570796;
      float big = step(s4 * r, (11.9 - r) * 0.30) * step(6.0, r), sml = step(s8 * r, (10.4 - r) * 0.24) * step(6.0, r), half_ = step(0.0, sin(a * 4.0)); float f = max(big, sml);
      float ringA = step(5.35, r) * step(r, 6.0), ringB = step(12.35, r) * step(r, 13.0), chk = step(13.15, r) * step(r, 14.85) * step(0.5, fract(floor((r - 13.15) / 0.85) * 0.5 + floor(a / 0.0981748 + 64.0) * 0.5 + 0.25));
      gPale = hall * clamp(max(ringA, max(ringB, chk * 0.65)) + f * (0.55 + 0.45 * half_), 0.0, 1.0);
      gBrass = hall * clamp(ln(r - 5.35, 0.018) + ln(r - 6.0, 0.018) + ln(r - 12.35, 0.018) + ln(r - 13.0, 0.030) + ln(r - 14.9, 0.018) + ln((s4 * r - (11.9 - r) * 0.30) * 0.95, 0.012) * step(6.0, r) * step(r, 11.9) + ln((s8 * r - (10.4 - r) * 0.24) * 0.95, 0.010) * step(6.0, r) * step(r, 10.4) * (1.0 - big), 0.0, 1.0);
      float joint = hall * (ln(k * r, 0.004) * step(6.0, r) * step(r, 12.35) * (1.0 - f) + ln(fract(r / 1.27) * 1.27 - 0.6, 0.004) * step(6.0, r) * step(r, 12.35) * (1.0 - f));
      // corridors: long boards of pale and dark stone, brass borders
      if (hall < 0.5) { bool ew = abs(p.x) > 15.0; vec2 q = ew ? p : p.yx; float w = ew ? (p.x > 0.0 ? 4.25 : 2.35) : 3.0, z = abs(q.y); vec2 t = vec2(q.x / 1.6, q.y / 0.8); vec2 id = floor(t + vec2(step(1.0, mod(floor(t.y), 2.0)) * 0.5, 0.0)); gPale = step(z, w - 0.75) * (0.10 + 0.24 * fract(sin(dot(id, vec2(12.9, 78.2))) * 437.5)); gBrass = ln(z - (w - 0.75), 0.02) + ln(z - (w - 0.62), 0.008); joint = (ln((fract(t.x + step(1.0, mod(floor(t.y), 2.0)) * 0.5) - 0.0) * 1.6, 0.004) + ln(fract(t.y) * 0.8, 0.004)) * step(z, w - 0.75); }
      vec3 c = mix(mix(dark, mid, 0.25 + 0.3 * wn(vWp * 0.5)) * (0.45 + lum * 1.05), pale * (0.55 + lum * 0.60), gPale); c *= 1.0 - clamp(joint, 0.0, 1.0) * 0.55; diffuseColor.rgb = mix(c, vec3(0.62, 0.42, 0.17), gBrass); }`,
    rough: 'roughnessFactor = mix(roughnessFactor * (0.85 + 0.5 * wn(vWp * 0.9)), 0.22, gBrass);'
  })
  // hangar: painted landing circle, taxi line, hazard edge at the bay
  M.Plates = floorOf('tread', 'Plates', 2.4, {
    mirror: { f0: 0.05, strength: 0.9, bend: 0.05, blur: 8 }, head: 'float gPaint = 0.0;\n',
    weather: /* glsl */ `{ vec2 p = vWp.xz - vec2(0.6, 33.4); float r = length(p), a = atan(p.x, p.y), wear = smoothstep(0.30, 0.62, wn(vWp * 1.3) * 0.6 + wn(vWp * 6.0) * 0.4); vec3 c = diffuseColor.rgb * vec3(0.52, 0.55, 0.60);
      float white = ln(r - 7.6, 0.11) * step(0.12, abs(fract(a * 3.8197) - 0.5)) + ln(r - 7.05, 0.03) + ln(r - 2.2, 0.06) + ln(vWp.x, 0.05) * step(vWp.z, 25.6) * step(0.45, fract(vWp.z * 0.9)); float amber = step(42.6, vWp.z) * step(vWp.z, 43.6) + step(12.3, abs(vWp.x)) * step(abs(vWp.x), 12.46);
      float haz = step(0.5, fract((vWp.x + vWp.z) * 0.9)); vec3 paint_ = amber > 0.5 ? mix(vec3(0.62, 0.40, 0.05), vec3(0.035), haz * step(42.6, vWp.z)) : vec3(0.78, 0.77, 0.73); gPaint = clamp(white + amber, 0.0, 1.0) * wear; c = mix(c, paint_, gPaint * 0.92);
      float scorch = smoothstep(4.2, 0.4, length((p - vec2(-1.9, -2.6)) * vec2(1.0, 0.8))); c *= 1.0 - scorch * 0.45 * (0.6 + 0.6 * wn(vWp * 1.7)); diffuseColor.rgb = c; }`,
    rough: 'roughnessFactor = mix(roughnessFactor, 0.55, gPaint * 0.6);'
  })
  M.Parquet = floorOf('parquet', 'Parquet', 2.9, { bump: 0.7, weather: 'diffuseColor.rgb *= 0.95 + wn(vWp * 0.4) * 0.5;' })
  M.Path = floorOf('slab', 'Path', 3.1, { weather: `{ float d = length(vWp.xz - vec2(-29.6, 0.0)); diffuseColor.rgb *= 0.95 + wn(vWp * 0.8) * 0.3; float inlay = step(39.3, -vWp.x); vec3 wd = vec3(0.30, 0.17, 0.09) * (0.8 + 0.5 * wn(vec3(vWp.x * 0.6, 0.0, vWp.z * 14.0))) * (1.0 - ln(fract(vWp.z * 5.0) - 0.0, 0.03) * 0.6); diffuseColor.rgb = mix(diffuseColor.rgb, wd, inlay); }` })
  M.Soil = floorOf('soil', 'Soil', 2.2, { weather: `{ vec3 gN = ${worldN}; float m = smoothstep(0.42, 0.68, wn(vWp * 1.4) * 0.6 + wn(vWp * 5.0) * 0.4 + (gN.y - 0.9)); diffuseColor.rgb = mix(diffuseColor.rgb * 0.85, mix(vec3(0.050, 0.085, 0.020), vec3(0.17, 0.23, 0.055), wn(vWp * 9.0)), m * 0.9); float under = smoothstep(0.03, -0.02, vWp.y); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.15, 0.17, 0.13) * (0.6 + 0.8 * wn(vWp * 4.0)), under); diffuseColor.rgb *= exp(min(vWp.y, 0.0) * vec3(1.1, 0.5, 0.8)); }` })
  M.Hull = lit(surf('panel', { lightMap: light.w, roughness: 1, color: 0xcfcdc6 }), { name: 'Hull', tile: 3.6, glossy: true, weather: 'diffuseColor.rgb *= 0.90 + 0.16 * wn(vWp * 0.45); { float band = step(abs(vWp.y - 1.15), 0.16) * step(20.62, vWp.z); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.60, 0.17, 0.08) * (0.7 + diffuseColor.r * 0.4), band * 0.85); }' })
  M.Panel = lit(surf('panel', { vertexColors: true, roughness: 1 }), { name: 'Panel', vertexLit: true, tile: 3.2, glossy: true })
  M.Ship = lit(surf('panel', { vertexColors: true, roughness: 0.62, normalScale: new THREE.Vector2(0.6, 0.6) }), { name: 'Ship', vertexLit: true, tile: 4.4, glossy: true })
  M.Solar = lit(std({ vertexColors: true, roughness: 0.25, metalness: 0.1 }), { name: 'Solar', vertexLit: true, glossy: true, head: 'varying vec2 vSol;', weather: '' })
  { const inner = M.Solar.onBeforeCompile; M.Solar.onBeforeCompile = (s) => { inner(s); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vSol;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSol = uv;'); s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n{ vec2 q = abs(fract(vSol * 1.25) - 0.5), w = fwidth(vSol) * 1.25; float g = max(smoothstep(0.47 - w.x, 0.49, q.x), smoothstep(0.47 - w.y, 0.49, q.y)); diffuseColor.rgb = mix(diffuseColor.rgb * 1.3, vec3(0.45, 0.42, 0.36), clamp(g, 0.0, 1.0) * 0.7); }') } }
  M.Shade = new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(1.7, 1.25, 0.8), side: THREE.DoubleSide })
  const glowing = (r, g, b) => new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(r, g, b), side: THREE.DoubleSide })
  Object.assign(M, { Glow: glowing(2.6, 2.6, 2.6), Window: glowing(1.25, 1.05, 0.82), Porthole: glowing(1.15, 0.95, 0.72), Thrust: glowing(3.2, 3.6, 4.0) })

  // glass: barely there face-on, catching light and smears at a slant
  M.Glazing = new THREE.ShaderMaterial({
    name: 'Glazing', transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { tNoise: { value: noise } },
    vertexShader: 'varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `uniform sampler2D tNoise; varying vec3 vW; void main() { vec3 N = normalize(cross(dFdx(vW), dFdy(vW)) + 1e-9), V = normalize(cameraPosition - vW); if (dot(N, V) < 0.0) N = -N; float nv = clamp(dot(N, V), 0.0, 1.0), f = 0.02 + 0.98 * pow(1.0 - nv, 5.0), sm = texture2D(tNoise, vW.xz * 0.021 + vW.y * 0.013).r;
      vec3 R = reflect(-V, N); float sky = smoothstep(-0.4, 0.5, R.y), s = pow(max(dot(R, ${vec(sun)}), 0.0), 900.0); vec3 c = mix(vec3(0.42, 0.36, 0.30), vec3(0.16, 0.20, 0.27), sky) * f * (0.7 + 0.6 * sm) + vec3(1.0, 0.9, 0.75) * s * 5.0; gl_FragColor = vec4(c + vec3(0.0020, 0.0028, 0.0034) * sm, clamp(f * 0.75 + 0.015, 0.0, 1.0)); }`,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor
  })
  // little cascade over the stones of the pond
  M.Fall = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uTime, tNoise: { value: noise } }, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform sampler2D tNoise; uniform float uTime; varying vec2 vUv; void main() { float a = texture2D(tNoise, vec2(vUv.x * 0.22, vUv.y * 0.035 - uTime * 0.045)).r, b = texture2D(tNoise, vec2(vUv.x * 0.5 + 0.3, vUv.y * 0.06 - uTime * 0.075)).r, s = smoothstep(0.35, 0.75, a * 0.6 + b * 0.5), e = smoothstep(0.0, 0.15, vUv.x) * smoothstep(1.0, 0.85, vUv.x); gl_FragColor = vec4(mix(vec3(0.16, 0.22, 0.24), vec3(0.95, 0.98, 1.0), s) * 0.9, e * (0.30 + 0.65 * s)); }'
  })
  M.Dial = clockMaterial(uClock)
  for (const [k, t] of Object.entries(signs)) if (t.isTexture) M[k] = /^(Sign|Board|Menu)/.test(k) ? new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(1.5, 1.5, 1.5) }) : k === 'Seven' ? new THREE.MeshBasicMaterial({ map: t, transparent: true, color: new THREE.Color(0.30, 0.29, 0.27), polygonOffset: true, polygonOffsetFactor: -2 }) : new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(0.62, 0.58, 0.52) })
  return M
}

// ---------- painted things ----------
const SERIF = 'Georgia, "Times New Roman", serif', SANS = '"Helvetica Neue", Arial, sans-serif'
const canvas = (w, h, fn) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); fn(g, w, h); const t = new THREE.CanvasTexture(c); return Object.assign(t, { colorSpace: THREE.SRGBColorSpace, anisotropy: 8, userData: { g, w, h } }) }
const spaced = (g, s, x, y, k) => { const W = [...s].map((c) => g.measureText(c).width + k), T = W.reduce((a, b) => a + b, 0) - k; let u = x - T / 2; const al = g.textAlign; g.textAlign = 'left'; [...s].forEach((c, i) => { g.fillText(c, u, y); u += W[i] }); g.textAlign = al }
function way(text, sub, arrow) {
  return canvas(1024, 164, (g, w, h) => {
    g.fillStyle = '#10151f'; g.fillRect(0, 0, w, h); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ffe9c4'; g.font = `600 74px ${SERIF}`; spaced(g, text, w / 2 + 30, h * 0.42, 8); g.fillStyle = '#7fd8ee'; g.font = `400 28px ${SANS}`; spaced(g, sub, w / 2 + 30, h * 0.80, 6)
    g.strokeStyle = '#e8b45c'; g.lineWidth = 9; g.lineCap = g.lineJoin = 'round'; g.save(); g.translate(78, h / 2); g.rotate(arrow); g.beginPath(); g.moveTo(0, 36); g.lineTo(0, -34); g.moveTo(-26, -8); g.lineTo(0, -36); g.lineTo(26, -8); g.stroke(); g.restore()
  })
}
function poster(title, line, art) {
  return canvas(512, 768, (g, w, h) => {
    let s = 7; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647 }
    art(g, w, h, r); g.fillStyle = '#f1e3c4'; g.fillRect(0, h - 150, w, 150); g.fillStyle = '#23263a'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 50px ${SERIF}`; let k = 5; while (g.measureText(title).width + k * title.length > w - 60) g.font = `700 ${parseInt(g.font.split(' ')[1]) - 2}px ${SERIF}`; spaced(g, title, w / 2, h - 96, k); g.font = `italic 25px ${SERIF}`; g.fillStyle = '#a2492c'; g.fillText(line, w / 2, h - 42)
    g.strokeStyle = '#f1e3c4'; g.lineWidth = 18; g.strokeRect(9, 9, w - 18, h - 18); g.strokeStyle = '#b98a3e'; g.lineWidth = 3; g.strokeRect(24, 24, w - 48, h - 48)
  })
}
const stars = (g, w, h, r, n = 130) => { for (let i = 0; i < n; i++) { g.fillStyle = `rgba(255,240,214,${0.3 + r() * 0.7})`; g.beginPath(); g.arc(r() * w, r() * h, 0.6 + r() * 1.7, 0, 7); g.fill() } }
const sky = (g, w, h, ...c) => { const q = g.createLinearGradient(0, 0, 0, h); c.forEach((k, i) => q.addColorStop(i / (c.length - 1), k)); g.fillStyle = q; g.fillRect(0, 0, w, h) }
const rocket = (g, x, y, k, a) => { g.save(); g.translate(x, y); g.rotate(a); g.scale(k, k); const f = g.createLinearGradient(0, 30, 0, 230); f.addColorStop(0, 'rgba(255,226,160,.95)'); f.addColorStop(1, 'rgba(255,140,80,0)'); g.fillStyle = f; g.beginPath(); g.moveTo(-9, 34); g.lineTo(9, 34); g.lineTo(26, 230); g.lineTo(-26, 230); g.fill(); g.fillStyle = '#b8492c'; g.beginPath(); g.moveTo(-10, 6); g.lineTo(-30, 44); g.lineTo(30, 44); g.lineTo(10, 6); g.fill(); g.fillStyle = '#f3ead6'; g.beginPath(); g.moveTo(0, -58); g.quadraticCurveTo(19, -16, 11, 36); g.lineTo(-11, 36); g.quadraticCurveTo(-19, -16, 0, -58); g.fill(); g.fillStyle = '#24365a'; g.beginPath(); g.arc(0, -14, 6, 0, 7); g.fill(); g.restore() }

export function paintSigns() {
  const T = {
    SignN: way('OBSERVATORY', 'TELESCOPE  ·  READING ROOM', 0), SignS: way('HANGAR 7', 'DOCKING  ·  STAR SKIFFS', 0), SignW: way('GARDEN', 'KOI POND  ·  DEEP FIELD WINDOW', 0),
    MenuCafe: canvas(512, 356, (g, w, h) => { g.fillStyle = '#1c2a26'; g.fillRect(0, 0, w, h); g.fillStyle = '#f3e6c8'; g.textAlign = 'center'; g.font = `700 54px ${SERIF}`; g.fillText('Café Perihelion', w / 2, 74); g.font = `28px ${SERIF}`; g.textAlign = 'left'; [['Zero-G espresso', '4'], ['Comet milk', '5'], ['Saffron tea', '4'], ['Cherry cake', '6']].forEach(([a, b], i) => { g.fillText(a, 62, 142 + i * 50); g.textAlign = 'right'; g.fillText(b, w - 62, 142 + i * 50); g.textAlign = 'left'; g.fillStyle = 'rgba(243,230,200,.35)'; g.fillRect(62, 152 + i * 50, w - 124, 1.5); g.fillStyle = '#f3e6c8' }) }),
    Chart: canvas(1024, 576, (g, w, h) => { g.fillStyle = '#d9c9a2'; g.fillRect(0, 0, w, h); let s = 11; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647 }; g.strokeStyle = 'rgba(70,52,34,.55)'; g.lineWidth = 2; for (const x of [w * 0.28, w * 0.72]) { for (let i = 1; i < 6; i++) { g.beginPath(); g.arc(x, h / 2, i * 48, 0, 7); g.stroke() } for (let i = 0; i < 12; i++) { g.beginPath(); g.moveTo(x, h / 2); g.lineTo(x + Math.cos(i * 0.5236) * 240, h / 2 + Math.sin(i * 0.5236) * 240); g.stroke() } g.strokeStyle = 'rgba(150,52,30,.8)'; for (let c = 0; c < 7; c++) { let px = x + (r() - 0.5) * 380, py = h / 2 + (r() - 0.5) * 380; g.beginPath(); g.moveTo(px, py); for (let i = 0; i < 4; i++) { px += (r() - 0.5) * 110; py += (r() - 0.5) * 110; g.lineTo(px, py) } g.stroke() } g.strokeStyle = 'rgba(70,52,34,.55)'; g.fillStyle = '#2e2418'; for (let i = 0; i < 90; i++) { const a = r() * 7, q = Math.sqrt(r()) * 236; g.beginPath(); g.arc(x + Math.cos(a) * q, h / 2 + Math.sin(a) * q, 1 + r() * r() * 6, 0, 7); g.fill() } } }),
    Seven: canvas(512, 446, (g, w, h) => { g.clearRect(0, 0, w, h); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `900 430px ${SANS}`; g.fillText('07', w / 2, h / 2 + 22); g.globalCompositeOperation = 'destination-out'; let s = 5; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647 }; for (let i = 0; i < 260; i++) { g.globalAlpha = r() * 0.7; g.beginPath(); g.arc(r() * w, r() * h, r() * 5, 0, 7); g.fill() } }),
    PosterA: poster('AURELIA', 'Sail the great rings', (g, w, h, r) => { sky(g, w, h, '#141a3a', '#3d2a5c', '#a24b4a', '#f0a45a'); stars(g, w, h * 0.5, r); g.save(); g.translate(w * 0.60, h * 0.36); g.rotate(-0.42); const ring = (a, b) => { for (let i = 0; i < 16; i++) { g.strokeStyle = `rgba(250,220,170,${0.25 + (i * 7 % 5) * 0.14})`; g.lineWidth = 5; g.beginPath(); g.ellipse(0, 0, 176 + i * 8, 44 + i * 2, 0, a, b); g.stroke() } }; ring(Math.PI, Math.PI * 2); g.beginPath(); g.arc(0, 0, 132, 0, 7); g.save(); g.clip(); ['#f3d9a6', '#d98f52', '#f0c58a', '#b9583a', '#e8b06c', '#f6e2b8', '#c4704a', '#8e4a4a'].forEach((c, i) => { g.fillStyle = c; g.fillRect(-140, -140 + i * 36, 280, 37) }); g.fillStyle = 'rgba(20,14,50,.45)'; g.beginPath(); g.arc(-70, -26, 168, 0, 7); g.arc(20, -10, 150, 0, 7, true); g.fill(); g.restore(); ring(0, Math.PI); g.restore(); rocket(g, 130, 470, 1.15, 0.65) }),
    PosterB: poster('GLASS MOON', 'Skate where the sky begins', (g, w, h, r) => { sky(g, w, h, '#0c2038', '#1d5068', '#7fc0c4', '#e8f4ee'); stars(g, w, h * 0.4, r); g.fillStyle = '#f7f0da'; g.beginPath(); g.arc(w * 0.32, h * 0.24, 66, 0, 7); g.fill(); [['#5d99ab', 0.50, 60], ['#8cc3ca', 0.58, 74], ['#c5e4e2', 0.68, 50]].forEach(([c, y, a], k) => { g.fillStyle = c; g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += 32) g.lineTo(x, h * y - Math.abs(Math.sin(x * 0.021 + k * 2.1)) * a - r() * 26); g.lineTo(w, h); g.fill() }); rocket(g, w * 0.70, h * 0.34, 0.9, 0.28) }),
    PosterC: poster('THE JUMP GATE', 'Ten light years before breakfast', (g, w, h, r) => { sky(g, w, h, '#0a0f24', '#15254a', '#1f4d66'); stars(g, w, h, r, 220); for (let i = 9; i > 0; i--) { g.fillStyle = `hsl(${188 + i * 7}, ${60 + i * 3}%, ${86 - i * 7}%)`; g.beginPath(); g.arc(w / 2, h * 0.37, i * 17, 0, 7); g.fill() } g.strokeStyle = '#d9a24e'; g.lineWidth = 26; g.beginPath(); g.arc(w / 2, h * 0.37, 172, 0, 7); g.stroke(); g.strokeStyle = '#0a0f24'; g.lineWidth = 6; for (let i = 0; i < 24; i++) { const a = i * 0.2618; g.beginPath(); g.moveTo(w / 2 + Math.cos(a) * 158, h * 0.37 + Math.sin(a) * 158); g.lineTo(w / 2 + Math.cos(a) * 186, h * 0.37 + Math.sin(a) * 186); g.stroke() } rocket(g, w / 2, h * 0.52, 1.1, 0) }),
    PosterD: poster('HOME', 'The best view is behind you', (g, w, h, r) => { sky(g, w, h, '#060a1c', '#0d1c3e', '#1c3c66'); stars(g, w, h * 0.7, r, 190); const q = g.createRadialGradient(w * 0.5, h * 1.02, 250, w * 0.5, h * 1.02, 410); q.addColorStop(0, '#1b5f8c'); q.addColorStop(0.86, '#3f9fc0'); q.addColorStop(0.9, 'rgba(170,230,250,.8)'); q.addColorStop(1, 'rgba(120,200,255,0)'); g.fillStyle = q; g.fillRect(0, 0, w, h); g.fillStyle = '#5c8f4e'; for (const [x, y, a, b] of [[150, 600, 90, 34], [330, 560, 110, 30], [430, 640, 70, 40]]) { g.beginPath(); g.ellipse(x, y, a, b, 0.3, 0, 7); g.fill() } g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 8; for (let i = 0; i < 7; i++) { g.beginPath(); g.ellipse(60 + i * 66, 566 + (i * 37 % 60), 48, 7, -0.1, 0, Math.PI); g.stroke() } rocket(g, w * 0.36, h * 0.30, 0.95, 2.5) })
  }
  // departures: split-flap rows; the runtime turns them over
  T.Board = canvas(1024, 334, () => {})
  const all = Object.values(T)
  return Object.defineProperty(T, 'dispose', { enumerable: false, value: () => all.forEach((t) => t.dispose()) })
}
const FLIGHTS = [['AURELIA RINGS', 'A1'], ['GLASS MOON', 'A2'], ['HELIX PORT', 'B1'], ['TERRA NOVA', 'A3'], ['LOW SARGASSO', 'B2'], ['CINDER REACH', 'B4'], ['NEW KYOTO', 'A1'], ['ORPHEUS DEEP', 'B3'], ['PALE HARBOUR', 'A4'], ['HOME', 'A2']]
// writes the board for a moment in time; flip in 0..1 folds one row half way
export function paintBoard(tex, now, row = -1, flip = 0) {
  const { g, w, h } = tex.userData, base = Math.floor(now / 480000), two = (n) => String(n).padStart(2, '0'); g.fillStyle = '#0b0d12'; g.fillRect(0, 0, w, h); g.textBaseline = 'middle'
  g.font = `600 26px ${SANS}`; g.fillStyle = '#7fd8ee'; g.textAlign = 'left'; g.fillText('DEPARTURES', 26, 28); g.fillStyle = '#8f8a7c'; g.font = `500 20px ${SANS}`; g.fillText('GATE', 640, 28); g.fillText('REMARKS', 770, 28)
  for (let i = 0; i < 6; i++) {
    const k = base + i, d = new Date((k + 1) * 480000), [name, gate] = FLIGHTS[k % FLIGHTS.length], y = 54 + i * 46, left = (k + 1) * 480000 - now, note = left < 90000 ? 'DEPARTING' : left < 300000 ? 'BOARDING' : (k * 7) % 5 === 0 ? 'DELAYED' : 'ON TIME', s = i === row ? Math.abs(1 - 2 * flip) : 1
    const cells = (t, x, n, c) => { for (let j = 0; j < n; j++) { const X = x + j * 31; g.fillStyle = '#1b1e25'; g.fillRect(X, y, 28, 40); g.save(); g.translate(X + 14, y + 20); g.scale(1, Math.max(s, 0.04)); g.fillStyle = c; g.font = `700 30px ${SANS}`; g.textAlign = 'center'; if (t[j]) g.fillText(t[j], 0, 2); g.restore(); g.fillStyle = 'rgba(0,0,0,.65)'; g.fillRect(X, y + 19, 28, 2) } }
    cells(`${two(d.getHours())}:${two(d.getMinutes())}`, 26, 5, '#ffe2a8'); cells(name, 200, 13, '#f7ecd2'); cells(gate, 640, 2, '#ffe2a8'); cells(note, 716, 9, note === 'DELAYED' ? '#ff8f6a' : note === 'ON TIME' ? '#d8d2c2' : '#8ff0b4')
  }
  tex.needsUpdate = true
}
