import * as THREE from 'three'
import { terrainMaterial } from '../kit/terrain'

// Materials of the fjord: wind-packed and trodden snow, frost-split rock, glacier ice, the far
// peaks, lamplit windows, a glowing tent, dome glass and painted signs.

export const RECIPES = ['snow', 'ice', 'wood', 'bark', 'clay', 'weave']
export const CUSTOM = {
  // trodden trail: boot prints pressed into packed snow
  tracks: { size: 1024, seed: 97, relief: 0.05, glsl: `
    float sole(vec2 q) { float a = length(q * vec2(1.0, 0.62) - vec2(0.0, 0.030)) - 0.046, b = length(q * vec2(1.0, 0.8) + vec2(0.0, 0.068)) - 0.034; return min(a, b); }
    void surf(vec2 uv, out vec3 col, out float h, out float rough) {
      vec2 w = vec2(pf(uv, vec2(4.0)), pf(uv + 0.41, vec2(4.0))) - 0.5; float a = pf(uv + w * 0.12, vec2(6.0)), g = pn(uv, vec2(300.0)), lumps = pf(uv + w * 0.1, vec2(26.0)), dip = 0.0, rim = 0.0;
      for (int i = 0; i < 26; i++) {
        float f = float(i), side = mod(f, 2.0) * 2.0 - 1.0, back = step(0.5, h1(vec2(f, 4.0))) * 2.0 - 1.0; vec2 c = vec2(h1(vec2(f, 1.0)), h1(vec2(f, 2.0))), q = fract(uv - c + 0.5) - 0.5; float an = (h1(vec2(f, 3.0)) - 0.5) * 1.1 + (back < 0.0 ? 3.1416 : 0.0);
        q = mat2(cos(an), -sin(an), sin(an), cos(an)) * q; q.x += side * 0.012; float d = sole(q * 1.25), in_ = smoothstep(0.004, -0.008, d), tread = 0.5 + 0.5 * sin(q.y * 420.0 + abs(q.x) * 160.0);
        dip = max(dip, in_ * (0.75 + 0.25 * tread)); rim = max(rim, smoothstep(0.018, 0.002, abs(d - 0.008)) * (1.0 - in_));
      }
      h = a * 0.40 + lumps * 0.22 + g * 0.03 - dip * 0.42 + rim * 0.10; col = vec3(0.84, 0.88, 0.93) * (0.88 + a * 0.10 + g * 0.03 - dip * 0.10); rough = 0.80 - g * 0.10;
    }` },
  // frost-split gneiss: folded bands, flat breaks, lichen
  rock: { size: 1024, seed: 101, relief: 0.085, glsl: `
    void surf(vec2 uv, out vec3 col, out float h, out float rough) {
      vec2 w = vec2(pf(uv, vec2(3.0)), pf(uv + 0.41, vec2(3.0))) - 0.5; float a = pf(uv + w * 0.2, vec2(5.0)), g = pn(uv, vec2(260.0)), g2 = pf(uv, vec2(54.0)), y = uv.y * 9.0 + w.x * 5.0 + w.y * 3.0, band = 0.5 + 0.5 * sin(y * 6.2832), thin = 0.5 + 0.5 * sin(y * 25.13 + g2 * 3.0);
      vec3 c1 = pv(uv + w * 0.10, vec2(5.0, 8.0), 1.0); float split = 1.0 - smoothstep(0.0, 0.03, c1.x), step_ = c1.y;
      h = a * 0.35 + step_ * 0.38 + band * 0.08 + thin * 0.05 + g2 * 0.16 + g * 0.03 - split * 0.16;
      col = mix(vec3(0.135, 0.14, 0.155), vec3(0.34, 0.335, 0.33), band * 0.55 + thin * 0.25 + step_ * 0.2); col *= 0.78 + g * 0.26 + g2 * 0.26; col *= 1.0 - split * 0.5;
      float lich = smoothstep(0.60, 0.72, pf(uv + 0.6, vec2(9.0))) * smoothstep(0.35, 0.6, g2); col = mix(col, vec3(0.30, 0.31, 0.20), lich * 0.45); rough = 0.86 - thin * 0.08;
    }` }
}

const f3 = (a) => `vec3(${a.map((v) => v.toFixed(4)).join(', ')})`
// ice crystals: each centimetre holds a few facets that flash when they line up with the light
const SPARKLE = /* glsl */ `
float iceHash(vec3 p) { p = fract(p * vec3(0.1031, 0.11369, 0.13787)); p += dot(p, p.yzx + 19.19); return fract((p.x + p.y) * p.z); }
float sparkle(vec3 p, vec3 V, float dist, float cell) {
  float k = smoothstep(16.0, 3.0, dist); if (k <= 0.0) return 0.0;
  float lod = exp2(max(floor(log2(max(dist, 0.5) * 0.35)), 0.0)); vec3 q = floor(p * cell / lod), v = floor(V * 26.0);
  float a = iceHash(q + 3.0), b = iceHash(q + v * 7.0 + 11.0); return k * step(0.93, a) * smoothstep(0.90, 1.0, b);
}`
const glints = (cell) => `{ vec3 Vw = cameraPosition - vWp; float dl = length(Vw); outgoingLight += (vec3(0.05) + bakedLight * 2.4 + reflectedLight.directDiffuse * 1.6) * sparkle(vWp, Vw / dl, dl, ${cell.toFixed(1)}) * snowy; }`
const worldN = 'inverseTransformDirection(normalize(vNormal), viewMatrix)'

export function fjordMaterials({ S, light, lightScale, gain, noise, lit, surf, std }, { sky, moon, uTime, uTent, skyCube, signs }) {
  const M = {}
  M.Ground = terrainMaterial({
    name: 'arctic', lightMap: light[''], lightScale, gain, noise, glossy: 'w.w > 0.03', head: SPARKLE + 'float snowy = 1.0;', finish: glints(90),
    layers: [
      { surface: S.snow, tile: 3.4, strength: 0.85 },
      { surface: S.tracks, tile: 2.7, strength: 1.0, tint: [0.94, 0.96, 0.99] },
      { surface: S.rock, tile: 4.4, strength: 1.0, box: true },
      { surface: S.ice, tile: 5.2, strength: 0.6, tint: [0.72, 0.86, 0.92] }
    ],
    weather: /* glsl */ `
      float big = wn(vWp * 0.22), mid = wn(vWp * 0.9 + 4.0); terrCol *= 0.93 + big * 0.12; terrR *= 0.92 + mid * 0.16;
      // snow blown over the ice in long tongues, bare blue ice between
      float blown = smoothstep(0.42, 0.62, wn(vec3(vWp.x * 0.9 + vWp.z * 0.35, 2.0, vWp.z * 0.30)) * 0.7 + mid * 0.35); terrCol = mix(terrCol, vec3(0.80, 0.86, 0.92), blown * w.w * 0.85); terrR = mix(terrR, 0.8, blown * w.w); terrN *= 1.0 - blown * w.w * 0.5; terrR = mix(terrR, max(terrR, 0.46), w.w);
      float under = smoothstep(0.02, -0.5, vWp.y); terrCol = mix(terrCol, vec3(0.030, 0.085, 0.10), under);
      snowy = clamp(w.x + w.y * 0.7 + w.w * blown, 0.0, 1.0) * (1.0 - under);`
  })
  // boulders: snow settles on whatever faces the sky
  M.Rock = lit(surf('rock', { roughness: 1, normalScale: new THREE.Vector2(1.15, 1.15) }), {
    name: 'Rock', vertexLit: true, tile: 3.6, head: SPARKLE + 'float snowy = 0.0;', finish: glints(90),
    weather: `{ vec3 gN = ${worldN}; float n1 = wn(vWp * 2.4), n2 = wn(vWp * 9.0); snowy = smoothstep(0.55, 0.72, gN.y + (n1 - 0.5) * 0.45 + (n2 - 0.5) * 0.16); diffuseColor.rgb *= 0.75 + wn(vWp * 0.7) * 0.5; float rime = smoothstep(0.35, 0.0, vWp.y) * 0.5; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.42, 0.48), rime); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.84, 0.88, 0.94), snowy); }`,
    weatherRough: 'roughnessFactor = mix(roughnessFactor, 0.85, snowy);'
  })
  // glacier: compressed blue ice, dirt bands, a snow cap; the moon behind it shines through the crest
  M.Ice = lit(surf('ice', { roughness: 1, normalScale: new THREE.Vector2(0.75, 0.75) }), {
    name: 'Ice', vertexLit: true, tile: 5.5, glossy: true, head: SPARKLE + 'float snowy = 0.0; vec3 iceTint = vec3(1.0);',
    weather: /* glsl */ `{ vec3 gN = ${worldN}; float n1 = wn(vWp * 0.5), n2 = wn(vWp * 2.2), y = vWp.y + n1 * 1.6 + wn(vWp * 0.12) * 4.0, strata = 0.5 + 0.5 * sin(y * 2.3 + n2 * 1.3), veil = wn(vec3(vWp.x * 1.3, vWp.y * 0.16, vWp.z * 1.3));
      vec3 blue = mix(vec3(0.10, 0.36, 0.50), vec3(0.46, 0.72, 0.82), strata * 0.45 + veil * 0.55); iceTint = blue; diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.35 + blue * 0.75, 0.75);
      float dirt = smoothstep(0.93, 1.0, 0.5 + 0.5 * sin(y * 0.83 + 1.0)) * smoothstep(0.35, 0.7, n2); diffuseColor.rgb *= 1.0 - dirt * 0.42;
      snowy = smoothstep(0.52, 0.74, gN.y + (n1 - 0.5) * 0.35 + (n2 - 0.5) * 0.25); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.83, 0.88, 0.94), snowy); }`,
    weatherRough: 'roughnessFactor = mix(clamp(roughnessFactor, 0.12, 1.0), 0.85, snowy);',
    finish: /* glsl */ `{ vec3 Vw = normalize(cameraPosition - vWp), gN = ${worldN}; float thin = smoothstep(7.0, 19.0, vWp.y) + smoothstep(2.2, 0.2, vWp.y) * step(-34.0, vWp.z) * 0.6, toward = pow(clamp(dot(-Vw, ${f3(moon.dir)}), 0.0, 1.0), 3.0), wrap = clamp(0.35 - dot(gN, ${f3(moon.dir)}) * 0.65, 0.0, 1.0);
      outgoingLight += iceTint * iceTint * vec3(0.55, 0.85, 1.0) * (0.045 + 0.34 * toward) * thin * wrap * (1.0 - snowy); }
      ${glints(90)}`
  })
  // peaks: moonlit snow on the ledges, bare rock on the steeps, dissolving into the night air
  M.Peaks = lit(surf('snow', { roughness: 1, normalScale: new THREE.Vector2(1.4, 1.4) }), {
    name: 'Peaks', vertexLit: true, tile: 60, head: `uniform sampler2D tRock, tRockN; ${sky}`, uniforms: { tRock: { value: S.rock.map }, tRockN: { value: S.rock.normalMap } },
    weather: /* glsl */ `{ vec3 gN = ${worldN}; float n1 = wn(vWp * 0.055), n2 = wn(vWp * vec3(0.30, 0.12, 0.30)), n3 = wn(vWp * vec3(1.1, 0.5, 1.1)); vec2 ruv = vec2(vWp.x + vWp.z, vWp.y) / 34.0; vec3 rk = texture2D(tRock, ruv).rgb * 0.9;
      float rocky = smoothstep(0.80, 0.62, gN.y + (n1 - 0.5) * 0.34 + (n2 - 0.5) * 0.30 + (n3 - 0.5) * 0.16) * smoothstep(3.0, 14.0, vWp.y); diffuseColor.rgb = mix(vec3(0.80, 0.85, 0.92) * (0.88 + n2 * 0.18), rk * (0.6 + n3 * 0.7), rocky); }`,
    finish: '{ vec3 Vw = vWp - cameraPosition; float d = length(Vw); Vw /= d; float h = 1.0 - exp(-d * 0.00085); outgoingLight = mix(outgoingLight, skyAir(normalize(vec3(Vw.x, 0.02 + max(Vw.y, 0.0) * 0.5, Vw.z))) * 1.15, h); }'
  })
  const powder = (name, tile) => lit(surf('snow', { vertexColors: true, roughness: 1, normalScale: new THREE.Vector2(0.7, 0.7) }), { name, vertexLit: true, tile, head: SPARKLE + 'float snowy = 1.0;', finish: glints(90) })
  M.Snow = powder('Snow', 1.7)
  M.Floe = lit(surf('snow', { vertexColors: true, roughness: 1, normalScale: new THREE.Vector2(0.7, 0.7) }), {
    name: 'Floe', vertexLit: true, tile: 2.2, head: SPARKLE + 'float snowy = 1.0;', finish: glints(90),
    weather: `{ vec3 gN = ${worldN}; snowy = smoothstep(0.35, 0.65, gN.y + (wn(vWp * 3.0) - 0.5) * 0.3); diffuseColor.rgb = mix(vec3(0.22, 0.52, 0.62), diffuseColor.rgb, snowy); diffuseColor.rgb *= mix(vec3(1.0), vec3(0.16, 0.42, 0.48), smoothstep(0.04, -0.20, vWp.y)); }`
  })
  M.Icicle = lit(std({ color: 0xbfe2ee, vertexColors: true, roughness: 0.10, transparent: true, opacity: 0.72 }), { name: 'Icicle', vertexLit: true, glossy: true, finish: 'outgoingLight += vec3(0.05, 0.075, 0.09) * pow(1.0 - clamp(dot(normal, geometryViewDir), 0.0, 1.0), 2.0);' })
  M.Canvas = lit(surf('weave', { vertexColors: true, roughness: 1, side: THREE.DoubleSide }), { name: 'Canvas', vertexLit: true, tile: 0.34 })
  // the tent is a lantern: cloth lit from inside, brightest next to the lamp
  M.Tent = lit(surf('weave', { vertexColors: true, roughness: 1, side: THREE.DoubleSide }), { name: 'Tent', vertexLit: true, tile: 0.34, uniforms: { uTent, uTime }, head: 'uniform vec3 uTent; uniform float uTime;',
    weather: '{ vec2 m = vMapUv * 0.34; float seam = smoothstep(0.022, 0.012, abs(fract(m.x / 0.875) - 0.5) * 0.875), hem = smoothstep(0.10, 0.06, m.y), rib = smoothstep(0.05, 0.02, abs(m.y - 1.05)); diffuseColor.rgb *= (0.72 + 0.4 * wn(vWp * 2.6)) * (1.0 - 0.45 * max(seam, rib * 0.5)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.06, 0.07), hem * 0.8); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.72, 0.78, 0.84), smoothstep(0.55, 0.8, wn(vWp * vec3(3.0, 5.0, 3.0))) * smoothstep(1.2, 0.2, m.y) * 0.45); }',
    finish: 'float td = distance(vWp, uTent); outgoingLight = outgoingLight * 0.55 + diffuseColor.rgb * vec3(1.0, 0.46, 0.15) * 0.95 * exp(-td * 1.35) * (0.94 + 0.06 * sin(uTime * 7.0) * sin(uTime * 3.1));' })
  M.Glow = new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(1.5, 1.05, 0.66), side: THREE.DoubleSide })
  M.Beacon = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 0.08, 0.04) })
  M.Window = windowMaterial()
  M.Pane = paneMaterial(skyCube)
  for (const [k, map] of Object.entries(signs)) if (map.isTexture) M[k] = lit(std({ map, roughness: 0.8 }), { name: k, vertexLit: true })
  return M
}

// dome and windshield glass: only the reflection is drawn, with frost creeping up from the frames
function paneMaterial(skyCube) {
  return new THREE.ShaderMaterial({
    name: 'Pane', transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { tSky: { value: skyCube } },
    vertexShader: 'varying vec3 vW, vN; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: /* glsl */ `uniform samplerCube tSky; varying vec3 vW, vN;
      void main() { vec3 V = normalize(cameraPosition - vW), N = normalize(vN); if (dot(N, V) < 0.0) N = -N; float nv = clamp(dot(N, V), 0.0, 1.0), F = 0.05 + 0.95 * pow(1.0 - nv, 5.0); vec3 R = reflect(-V, N); R.y = abs(R.y);
        vec3 c = textureCube(tSky, R).rgb; float a = clamp(F * 1.1 + 0.035, 0.0, 1.0); gl_FragColor = vec4((c * F * 1.1 + vec3(0.10, 0.14, 0.17) * 0.035) / a, a); }`
  })
}

// lamplit rooms behind the panes: a painted interior that shifts with the viewer, curtains and frost in front
function windowMaterial() {
  const canvas = (w, h, fn, srgb = true) => { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); return Object.assign(t, { colorSpace: srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace, anisotropy: 4 }) }
  const room = canvas(1024, 512, (g, w, h) => {
    for (let i = 0; i < 9; i++) { const y = i * h / 9, l = g.createLinearGradient(0, y, 0, y + h / 9); l.addColorStop(0, '#5a3517'); l.addColorStop(0.45, '#a8672f'); l.addColorStop(1, '#3c210d'); g.fillStyle = l; g.fillRect(0, y, w, h / 9 + 1) }
    g.fillStyle = '#4b2a12'; g.fillRect(90, 210, 250, 12); g.fillRect(90, 300, 250, 12)
    const books = ['#7c2f28', '#2f5560', '#b98a3a', '#46603a', '#8a4a2a', '#ddd0b4', '#34435e']; for (const y of [210, 300]) for (let x = 98, i = 0; x < 320; i++) { const bw = 9 + (i * 37 % 11), bh = 46 + (i * 53 % 22); g.fillStyle = books[(i + (y > 250 ? 3 : 0)) % 7]; if (i % 6 !== 5) g.fillRect(x, y - bh, bw, bh); x += bw + 2 }
    g.fillStyle = '#e2c78e'; g.fillRect(430, 120, 170, 120); g.fillStyle = '#2c4c5e'; g.fillRect(440, 130, 150, 100); g.fillStyle = '#dfe9ee'; g.beginPath(); g.moveTo(440, 230); g.lineTo(490, 160); g.lineTo(520, 196); g.lineTo(550, 150); g.lineTo(590, 230); g.fill()
    g.fillStyle = '#26282b'; g.fillRect(720, 250, 130, 190); g.fillRect(770, 0, 30, 250); g.fillStyle = '#ff9a3c'; g.fillRect(742, 300, 86, 56); g.fillStyle = '#ffd98a'; g.fillRect(758, 316, 50, 34)
    g.fillStyle = '#6b3f1c'; g.fillRect(380, 372, 270, 16); g.fillRect(400, 388, 12, 124); g.fillRect(618, 388, 12, 124); g.fillStyle = '#c23b2e'; g.fillRect(470, 344, 26, 28); g.fillStyle = '#e8e0cd'; g.beginPath(); g.ellipse(560, 366, 34, 10, 0, 0, 7); g.fill()
    const lamp = g.createRadialGradient(515, 250, 10, 515, 250, 460); lamp.addColorStop(0, 'rgba(255,214,140,.75)'); lamp.addColorStop(0.35, 'rgba(255,170,80,.28)'); lamp.addColorStop(1, 'rgba(20,8,2,.55)'); g.fillStyle = lamp; g.fillRect(0, 0, w, h)
  })
  const front = canvas(256, 256, (g, w, h) => { // r = curtain, g = frost
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h)
    const frost = g.createRadialGradient(w / 2, h * 0.42, 60, w / 2, h * 0.42, 190); frost.addColorStop(0, 'rgba(0,0,0,0)'); frost.addColorStop(1, 'rgba(0,220,0,1)'); g.fillStyle = frost; g.fillRect(0, 0, w, h)
    g.globalCompositeOperation = 'lighter'; for (let i = 0; i < 420; i++) { const a = Math.random() * 7, d = 100 + Math.random() * 70, x = w / 2 + Math.cos(a) * d, y = h / 2 + Math.sin(a) * d; g.strokeStyle = `rgba(0,255,0,${0.05 + Math.random() * 0.2})`; g.beginPath(); g.moveTo(x, y); g.lineTo(x - Math.cos(a + (Math.random() - 0.5)) * 30, y - Math.sin(a + (Math.random() - 0.5)) * 30); g.stroke() }
    for (const s of [0, 1]) for (let i = 0; i < 46; i++) { g.fillStyle = `rgba(${120 + (i % 7) * 20},0,0,1)`; const x = s ? w - i : i; g.fillRect(x, 0, 1, h) }
  }, false)
  const m = new THREE.ShaderMaterial({
    name: 'Window', side: THREE.DoubleSide, uniforms: { tRoom: { value: room }, tFront: { value: front } },
    vertexShader: 'varying vec2 vUv; varying vec3 vW; void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: /* glsl */ `uniform sampler2D tRoom, tFront; varying vec2 vUv; varying vec3 vW;
      void main() {
        vec3 px = dFdx(vW), py = dFdy(vW); vec2 ux = dFdx(vUv), uy = dFdy(vUv); float det = ux.x * uy.y - ux.y * uy.x; det = abs(det) < 1e-12 ? 1e-12 : det;
        vec3 T = (px * uy.y - py * ux.y) / det, B = (py * ux.x - px * uy.x) / det, N = normalize(cross(T, B)), V = normalize(vW - cameraPosition); float into = max(abs(dot(V, N)), 0.12);
        vec3 P = V * (1.9 / into); vec2 off = vec2(dot(P, T) / max(dot(T, T), 1e-6), dot(P, B) / max(dot(B, B), 1e-6)), at = (vUv - 0.5 + off) * vec2(0.36, 0.62) + 0.5;
        vec2 e = smoothstep(vec2(-0.02), vec2(0.04), at) * smoothstep(vec2(1.02), vec2(0.96), at); vec3 c = mix(vec3(0.20, 0.085, 0.03) * (0.6 + 0.4 * step(0.5, fract(at.y * 9.0))), texture2D(tRoom, clamp(at, 0.01, 0.99)).rgb, e.x * e.y);
        vec2 f = texture2D(tFront, vUv).rg; c = mix(c, vec3(0.42, 0.10, 0.045) * (0.35 + f.r * 0.8), step(0.2, f.r)); c = mix(c, vec3(0.75, 0.52, 0.30), f.g * 0.42);
        gl_FragColor = vec4(c * vec3(1.25, 0.90, 0.60) * 0.52, 1.0);
      }`
  })
  const drop = m.dispose.bind(m)
  m.dispose = () => { room.dispose(); front.dispose(); drop() }
  return m
}

// ---------- painted signs ----------
export function paintSigns() {
  const make = (w, h, fn) => { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); return Object.assign(t, { colorSpace: THREE.SRGBColorSpace, anisotropy: 8 }) }
  const board = (g, w, h, l0) => { g.fillStyle = `hsl(27 26% ${l0}%)`; g.fillRect(0, 0, w, h); for (let k = 0; k < 90; k++) { g.fillStyle = `hsla(27 30% ${Math.random() < 0.5 ? 12 : 46}% / ${Math.random() * 0.22})`; g.fillRect(Math.random() * w, Math.random() * h, 60 + Math.random() * 300, 1 + Math.random() * 2) } }
  const rime = (g, w, h) => { for (let i = 0; i < 700; i++) { g.fillStyle = `rgba(226,238,246,${Math.random() * 0.4})`; const y = Math.random() ** 2 * h * 0.5; g.fillRect(Math.random() * w, y, 1 + Math.random() * 12, 1 + Math.random() * 3) } }
  const text = (g, s, x, y, font, fill) => { g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = 'rgba(10,8,6,.6)'; g.fillText(s, x + 3, y + 4); g.fillStyle = fill; g.fillText(s, x, y) }
  const SERIF = 'Georgia, "Times New Roman", serif'
  const arrow = (label, fill) => make(720, 128, (g, w, h) => { board(g, w, h, 30); g.fillStyle = fill; g.globalAlpha = 0.92; g.beginPath(); g.moveTo(8, 10); g.lineTo(w - 70, 10); g.lineTo(w - 8, h / 2); g.lineTo(w - 70, h - 10); g.lineTo(8, h - 10); g.fill(); g.globalAlpha = 1; text(g, label, w / 2 - 26, h / 2 + 2, `700 60px ${SERIF}`, '#f2f6f8'); rime(g, w, h) })
  return {
    SignA: arrow('Blue Glacier', '#25607e'), SignB: arrow('Aurora Camp', '#a8402c'), SignC: arrow('Seal Ice', '#2f6f6a'), SignD: arrow('North Cape 412 km', '#6d5a2e'),
    SignCamp: make(1280, 240, (g, w, h) => {
      board(g, w, h, 22); g.strokeStyle = '#d9e6ea'; g.lineWidth = 6; g.strokeRect(18, 18, w - 36, h - 36); text(g, 'AURORA  CAMP', w / 2, h * 0.43, `700 100px ${SERIF}`, '#eef6f4'); text(g, '69° 38′ N   ·   est. 1928', w / 2, h * 0.76, `italic 40px ${SERIF}`, '#8fe0b8')
      for (const x of [130, w - 130]) { g.strokeStyle = '#cfe6ee'; g.lineWidth = 6; for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3, c = Math.cos(a), s = Math.sin(a); g.beginPath(); g.moveTo(x, h / 2); g.lineTo(x + c * 54, h / 2 + s * 54); for (const q of [-0.6, 0.6]) { g.moveTo(x + c * 32, h / 2 + s * 32); g.lineTo(x + c * 32 + Math.cos(a + q) * 18, h / 2 + s * 32 + Math.sin(a + q) * 18) } g.stroke() } }
      rime(g, w, h)
    }),
    dispose() { for (const t of Object.values(this)) t.dispose?.() }
  }
}
