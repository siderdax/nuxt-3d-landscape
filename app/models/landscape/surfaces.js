import * as THREE from 'three'
import { terrainMaterial } from '../kit/terrain'

// Materials of the lake: meadow, forest floor, pebble shore, mossy boulders, birch bark, wooded
// hills under the last snow, falling water, painted signs.

export const RECIPES = ['wood', 'bark', 'weave', 'clay', 'soil', 'turf']
export const CUSTOM = {
  // lakeshore shingle: rounded flat stones of many colours in coarse sand
  gravel: { size: 1024, seed: 107, relief: 0.045, glsl: `
    void surf(vec2 uv, out vec3 col, out float h, out float rough) {
      float g = pn(uv, vec2(300.0)), a = pf(uv, vec2(6.0)); vec2 w = (vec2(pf(uv, vec2(9.0)), pf(uv + 0.41, vec2(9.0))) - 0.5) * 0.05;
      col = mix(vec3(0.24, 0.195, 0.14), vec3(0.38, 0.32, 0.24), a) * (0.8 + g * 0.35); h = a * 0.12 + g * 0.02; rough = 0.95;
      for (int i = 0; i < 3; i++) { float f = float(i), n = i == 0 ? 11.0 : (i == 1 ? 21.0 : 40.0); vec3 v = pv(uv + w + f * 0.31, vec2(n), 0.85); float s = smoothstep(0.02, 0.16, v.x) * step(0.30 + f * 0.10, v.y); if (s <= 0.0) continue;
        float t = h1(vec2(v.y * 91.0, f)); vec3 c = t < 0.4 ? vec3(0.33, 0.32, 0.31) : (t < 0.65 ? vec3(0.44, 0.40, 0.34) : (t < 0.85 ? vec3(0.25, 0.25, 0.27) : vec3(0.40, 0.27, 0.20)));
        float top = 0.30 + sqrt(max(v.x, 0.0)) * (0.55 - f * 0.12) + v.y * 0.1; if (top > h) { h = mix(h, top, s); col = mix(col, c * (0.75 + 0.3 * pf(uv + v.y, vec2(60.0)) + 0.2 * g), s); rough = mix(rough, 0.62, s); } }
    }` },
  // glacial granite: broad planes, speckle, a few joints
  rock: { size: 1024, seed: 109, relief: 0.07, glsl: `
    void surf(vec2 uv, out vec3 col, out float h, out float rough) {
      vec2 w = vec2(pf(uv, vec2(4.0)), pf(uv + 0.41, vec2(4.0))) - 0.5; float a = pf(uv + w * 0.15, vec2(5.0)), r = ridge(uv + w * 0.25, vec2(5.0, 8.0)), g = pn(uv, vec2(320.0)), g2 = pf(uv, vec2(56.0)), spk = step(0.80, pn(uv + 0.3, vec2(210.0)));
      float joint = 1.0 - smoothstep(0.0, 0.014, pv(uv + w * 0.35, vec2(3.0), 1.0).x);
      h = a * 0.5 + r * 0.30 + g2 * 0.16 + g * 0.03 - joint * 0.10; col = mix(vec3(0.22, 0.215, 0.205), vec3(0.45, 0.43, 0.395), a * 0.6 + r * 0.4) * (0.80 + g * 0.24 + g2 * 0.24); col = mix(col, vec3(0.13), spk * 0.35); col *= 1.0 - joint * 0.45; rough = 0.90;
    }` },
  // birch: white paper bark, dark lenticels across it, black scars
  birch: { size: 512, seed: 113, relief: 0.022, glsl: `
    void surf(vec2 uv, out vec3 col, out float h, out float rough) {
      vec2 w = vec2(pf(uv, vec2(3.0, 4.0)), pf(uv + 0.4, vec2(3.0, 4.0))) - 0.5; float a = pf(uv + w * 0.1, vec2(4.0, 7.0)), fine = pf(uv, vec2(10.0, 90.0)), len = 0.0, scar = 0.0;
      vec2 q = uv * vec2(5.0, 34.0), id = mod(floor(q), vec2(5.0, 34.0)), f = fract(q); float hh = h1(id + 5.0); if (hh > 0.52) { float half_ = 0.12 + 0.34 * h1(id + 11.0); len = smoothstep(half_, half_ * 0.7, abs(f.x - 0.5)) * smoothstep(0.20, 0.10, abs(f.y - 0.5)); }
      vec2 p = uv * vec2(2.0, 4.0), ip = mod(floor(p), vec2(2.0, 4.0)), fp = fract(p) - 0.5; if (h1(ip + 21.0) > 0.45) { fp += w * 0.4; scar = smoothstep(0.42, 0.20, abs(fp.x)) * smoothstep(0.16, 0.06, abs(fp.y + fp.x * fp.x * 0.9)); }
      col = mix(vec3(0.70, 0.66, 0.60), vec3(0.93, 0.90, 0.85), a) * (0.88 + fine * 0.18); col = mix(col, vec3(0.80, 0.62, 0.48), smoothstep(0.62, 0.8, pf(uv + 0.7, vec2(3.0, 5.0))) * 0.4);
      col = mix(col, vec3(0.10, 0.085, 0.075), max(len * 0.85, scar * 0.92)); h = 0.5 + fine * 0.2 - len * 0.3 + scar * 0.35 * a; rough = 0.72 + scar * 0.2;
    }` }
}

const worldN = 'inverseTransformDirection(normalize(vNormal), viewMatrix)'
const drown = (c) => `{ float uw = max(-vWp.y, 0.0); ${c} *= exp(-uw * vec3(0.75, 0.42, 0.62)) * mix(1.0, 0.62, smoothstep(0.0, 0.3, uw)); }`

export function lakeMaterials({ S, light, lightScale, gain, noise, lit, surf, std }, { sky, skyCube, uTime, signs }) {
  const M = {}
  M.Ground = terrainMaterial({
    name: 'landscape', lightMap: light[''], lightScale, gain, noise, glossy: 'terrR < 0.42',
    layers: [
      { surface: S.turf, tile: 2.3, strength: 0.9, tint: [1.02, 1.0, 0.72] },
      { surface: S.soil, tile: 2.5, strength: 1.0, tint: [1.10, 0.96, 0.80] },
      { surface: S.rock, tile: 3.6, strength: 1.0, box: true },
      { surface: S.gravel, tile: 1.7, strength: 1.0 }
    ],
    weather: /* glsl */ `
      float big = wn(vWp * 0.17), mid = wn(vWp * 0.7 + 4.0); terrCol *= 0.82 + big * 0.36; terrCol = mix(terrCol, terrCol * vec3(1.30, 1.06, 0.62), w.x * smoothstep(0.45, 0.8, mid) * 0.7);
      terrCol *= mix(vec3(1.0), vec3(0.58, 0.50, 0.36), smoothstep(0.08, 0.45, w.y) * smoothstep(0.98, 0.80, w.y)); // forest floor is darker than the trodden path
      // fallen leaves, thickest under the trees
      { vec2 q = vWp.xz * 7.0; vec2 id = floor(q), fq = fract(q) - 0.5; float a = wn(vec3(id.x * 0.73, 1.0, id.y * 0.61)), b = wn(vec3(id.y * 0.83, 7.0, id.x * 0.57)); fq += (vec2(a, b) - 0.5) * 0.5; float t = a * 19.0; fq = mat2(cos(t), -sin(t), sin(t), cos(t)) * fq; float leaf = smoothstep(0.035, 0.015, dot(fq * vec2(1.0, 1.9), fq * vec2(1.0, 1.9))) * step(0.66 - w.y * 0.28, b) * (1.0 - w.w) * step(0.25, vWp.y);
        vec3 lc = mix(vec3(0.42, 0.17, 0.035), vec3(0.50, 0.33, 0.06), fract(a * 7.0)); terrCol = mix(terrCol, lc, leaf * 0.85); terrN *= 1.0 - leaf * 0.6; }
      // the lake keeps the edge of the shingle dark and glossy
      float wet = smoothstep(0.17 + mid * 0.05, 0.05, vWp.y); terrCol *= mix(1.0, 0.45, wet); terrR = mix(terrR, 0.24, wet * step(0.0, vWp.y)); ${drown('terrCol')}`
  })
  // boulders: moss where rain lingers, orange lichen on the dry side, a tide line at the water
  M.Rock = lit(surf('rock', { roughness: 1, normalScale: new THREE.Vector2(1.1, 1.1) }), {
    name: 'Rock', vertexLit: true, tile: 2.8, glossy: 'roughnessFactor < 0.5',
    weather: `vec3 gN = ${worldN}; float n1 = wn(vWp * 2.1), n2 = wn(vWp * 7.5), wetR = smoothstep(0.24 + n1 * 0.12, 0.06, vWp.y), moss = smoothstep(0.50, 0.80, gN.y + (n1 - 0.5) * 0.75 + (n2 - 0.5) * 0.3) * smoothstep(0.15, 0.5, vWp.y);
      diffuseColor.rgb *= 0.72 + wn(vWp * 0.6) * 0.55; float lich = smoothstep(0.74, 0.82, wn(vWp * 3.3 + 9.0)) * step(0.4, n2); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.36, 0.14), lich * 0.6);
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.075, 0.105, 0.022), vec3(0.20, 0.24, 0.055), n2), moss * 0.92); diffuseColor.rgb *= mix(1.0, 0.45, wetR); ${drown('diffuseColor.rgb')}`,
    weatherRough: 'roughnessFactor = mix(mix(roughnessFactor, 1.0, moss), 0.24, wetR);'
  })
  // hills under a coat of forest, then scree, then the last snow; all of it sinks into golden haze
  M.Peaks = lit(surf('rock', { roughness: 1, normalScale: new THREE.Vector2(1.2, 1.2) }), {
    name: 'Peaks', vertexLit: true, tile: 46, head: sky,
    weather: /* glsl */ `{ vec3 gN = ${worldN}; float n1 = wn(vWp * 0.045), n2 = wn(vWp * vec3(0.16, 0.10, 0.16)), n3 = wn(vWp * vec3(0.55, 0.22, 0.55)), n4 = wn(vWp * vec3(1.3, 0.4, 1.3));
      vec3 rk = diffuseColor.rgb * vec3(1.05, 0.98, 0.95) * 0.9, wood_ = mix(vec3(0.030, 0.052, 0.020), vec3(0.105, 0.125, 0.035), n3 * 0.6 + n4 * 0.4); wood_ = mix(wood_, vec3(0.26, 0.135, 0.025), smoothstep(0.60, 0.82, n2) * smoothstep(0.35, 0.7, n4) * 0.7);
      vec3 field = vec3(0.17, 0.175, 0.055) * (0.8 + n2 * 0.4); float wooded = smoothstep(0.30, 0.52, n1 * 0.6 + n2 * 0.5 + (gN.y < 0.93 ? 0.15 : 0.0)); vec3 low = mix(field, wood_, max(wooded, smoothstep(24.0, 40.0, vWp.y)));
      float line = vWp.y + (n1 - 0.5) * 70.0 + (n2 - 0.5) * 26.0; vec3 c = mix(low, rk, smoothstep(92.0, 124.0, line)); float snow = smoothstep(150.0, 178.0, line + (n3 - 0.5) * 22.0) * smoothstep(0.46, 0.66, gN.y + (n3 - 0.5) * 0.25); c = mix(c, vec3(0.80, 0.82, 0.86), snow); diffuseColor.rgb = c; }`,
    finish: '{ vec3 Vw = vWp - cameraPosition; float d = length(Vw); Vw /= d; float low = exp(-max(vWp.y, 0.0) * 0.012), h = 1.0 - exp(-d * (0.00050 + 0.00085 * low)); vec3 air = skyAir(normalize(vec3(Vw.x, 0.03, Vw.z))); air = mix(air * vec3(0.46, 0.50, 0.68), air * 0.92, low * 0.8); outgoingLight = mix(outgoingLight, air, h); }'
  })
  M.Birch = lit(surf('birch', { roughness: 1 }), { name: 'Birch', vertexLit: true, tile: 0.8, weather: 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.12, 0.10, 0.08), smoothstep(0.62, 0.75, wn(vWp * vec3(6.0, 1.5, 6.0))) * 0.5);' })
  M.Weave = lit(surf('weave', { vertexColors: true, roughness: 1, side: THREE.DoubleSide }), { name: 'Weave', vertexLit: true, tile: 0.22 })
  // sun-bleached boards everywhere; shingles, hulls and furniture bring their own colour
  M.Flag = new THREE.MeshStandardMaterial({ map: flagTexture(), side: THREE.DoubleSide, roughness: 0.85 })
  M.Flag.onBeforeCompile = (s) => { s.uniforms.uTime = uTime; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <begin_vertex>', 'vec3 transformed = position; { float k = clamp(-position.z / 0.85, 0.0, 1.0); transformed.x += sin(uTime * 6.0 + position.z * 7.0 + position.y * 2.0) * 0.07 * k; transformed.y -= k * k * 0.10; }') }
  M.Fall = fallMaterial(uTime)
  M.Window = glassMaterial(skyCube, true)
  M.Pane = glassMaterial(skyCube, false)
  for (const [k, map] of Object.entries(signs)) if (map.isTexture) M[k] = lit(std({ map, roughness: 0.75 }), { name: k, vertexLit: true })
  return M
}

// a small cascade: torn strands sliding down, bright foam at the lip and at the foot
function fallMaterial(uTime) {
  return new THREE.ShaderMaterial({
    name: 'Fall', transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uTime },
    vertexShader: 'varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: /* glsl */ `varying vec3 vW; uniform float uTime;
      float h(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main() { float fallT = clamp((2.42 - vW.y) / 2.5, 0.0, 1.0), run = vW.y > 2.38 ? vW.z * 1.4 + uTime * 0.9 : pow(fallT, 0.6) * 5.0 - uTime * 2.3, x = vW.x;
        float a = n(vec2(x * 9.0 + n(vec2(x * 3.0, run)) * 1.2, run * 1.1)), b = n(vec2(x * 23.0, run * 2.3 + 7.0)), strands = smoothstep(0.30, 0.85, a * 0.65 + b * 0.45), foam = smoothstep(0.80, 1.0, fallT) + smoothstep(0.12, 0.0, fallT) * step(vW.y, 2.41) * 0.6;
        float edge = smoothstep(1.12, 0.75, abs(x - 26.75) + (a - 0.5) * 0.5); vec3 c = mix(vec3(0.16, 0.22, 0.20), vec3(1.05, 0.92, 0.80), strands * 0.8 + foam * 0.5);
        gl_FragColor = vec4(c, edge * clamp(0.30 + strands * 0.55 + foam * 0.5, 0.0, 0.95)); }`
  })
}

// window glass: sunset in the panes; lit windows also show the lamplight behind them
function glassMaterial(skyCube, lamp) {
  return new THREE.ShaderMaterial({
    name: lamp ? 'Window' : 'Pane', transparent: !lamp, depthWrite: lamp, side: THREE.DoubleSide, uniforms: { tSky: { value: skyCube } },
    vertexShader: 'varying vec3 vW, vN; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: /* glsl */ `uniform samplerCube tSky; varying vec3 vW, vN;
      void main() { vec3 V = normalize(cameraPosition - vW), N = normalize(vN); if (dot(N, V) < 0.0) N = -N; float nv = clamp(dot(N, V), 0.0, 1.0), F = 0.06 + 0.94 * pow(1.0 - nv, 5.0);
        N.xz += sin(vW.zy * 7.0) * 0.012; vec3 R = reflect(-V, normalize(N)); R.y = abs(R.y) + 0.02; vec3 c = textureCube(tSky, R).rgb;
        ${lamp ? 'vec3 room = mix(vec3(0.85, 0.36, 0.09), vec3(1.5, 0.86, 0.34), exp(-length(fract(vW.yz * 0.9) - 0.5) * 3.0)); gl_FragColor = vec4(room * (1.0 - F) + c * F, 1.0);' : 'float a = clamp(F * 1.1 + 0.05, 0.0, 1.0); gl_FragColor = vec4((c * F * 1.1 + vec3(0.12, 0.10, 0.08) * 0.05) / a, a);'} }`
  })
}

const canvas = (w, h, fn) => { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); return Object.assign(t, { colorSpace: THREE.SRGBColorSpace, anisotropy: 8 }) }
function flagTexture() {
  return canvas(384, 256, (g, w, h) => {
    g.fillStyle = '#1f4c5f'; g.fillRect(0, 0, w, h); g.fillStyle = '#efe6d0'; g.fillRect(0, h * 0.42, w, h * 0.16); g.fillRect(w * 0.30, 0, w * 0.11, h); g.fillStyle = '#b5402f'; g.fillRect(0, h * 0.46, w, h * 0.08); g.fillRect(w * 0.327, 0, w * 0.055, h)
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,255'},${Math.random() * 0.06})`; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 16, 1) }
  })
}

// ---------- painted signs ----------
export function paintSigns() {
  const board = (g, w, h, l0, hue = 27) => { g.fillStyle = `hsl(${hue} 30% ${l0}%)`; g.fillRect(0, 0, w, h); for (let k = 0; k < 90; k++) { g.fillStyle = `hsla(${hue} 34% ${Math.random() < 0.5 ? 12 : 50}% / ${Math.random() * 0.2})`; g.fillRect(Math.random() * w, Math.random() * h, 60 + Math.random() * 300, 1 + Math.random() * 2) } }
  const wear = (g, w, h, n, a) => { for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${Math.random() < 0.6 ? '58,38,24' : '255,246,226'},${Math.random() * a})`; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 26, 1 + Math.random() * 2) } }
  const text = (g, s, x, y, font, fill) => { g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = 'rgba(14,8,4,.5)'; g.fillText(s, x + 3, y + 4); g.fillStyle = fill; g.fillText(s, x, y) }
  const SERIF = 'Georgia, "Times New Roman", serif'
  const arrow = (label, fill) => canvas(720, 128, (g, w, h) => { board(g, w, h, 32); g.fillStyle = fill; g.globalAlpha = 0.92; g.beginPath(); g.moveTo(8, 10); g.lineTo(w - 70, 10); g.lineTo(w - 8, h / 2); g.lineTo(w - 70, h - 10); g.lineTo(8, h - 10); g.fill(); g.globalAlpha = 1; text(g, label, w / 2 - 26, h / 2 + 2, `700 60px ${SERIF}`, '#fbf3df'); wear(g, w, h, 380, 0.35) })
  return {
    SignA: arrow('Pier', '#8d3627'), SignB: arrow('Rose Pavilion', '#3f5f58'), SignC: arrow('Lookout Hill', '#7c5a24'), SignD: arrow('Boathouse', '#2f5a72'),
    SignBoat: canvas(1280, 242, (g, w, h) => {
      board(g, w, h, 24, 24); g.strokeStyle = '#efe0ba'; g.lineWidth = 6; g.strokeRect(18, 18, w - 36, h - 36)
      text(g, 'MAPLE LAKE BOATHOUSE', w / 2, h * 0.44, `700 84px ${SERIF}`, '#fbf0d2'); text(g, 'canoes  ·  rowing boats  ·  steam launch at the pier', w / 2, h * 0.76, `italic 38px ${SERIF}`, '#e8b878'); wear(g, w, h, 900, 0.35)
    }),
    SignLaunch: canvas(720, 100, (g, w, h) => { g.fillStyle = '#1f4c3f'; g.fillRect(0, 0, w, h); text(g, 'Golden Hour', w / 2, h / 2 + 2, `italic 700 72px ${SERIF}`, '#e8c26a') }),
    dispose() { for (const t of Object.values(this)) t.dispose?.() }
  }
}
