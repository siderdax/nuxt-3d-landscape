import * as THREE from 'three'
import { terrainMaterial } from '../kit/terrain'

// Materials of the island: blended ground, tide-stained rock, corals, painted signs.

export const RECIPES = ['rock', 'sand', 'wood', 'fibre', 'weave', 'clay', 'soil', 'turf']
export const CUSTOM = {
  // coconut palm: smooth grey fibre with a ring where every old frond let go
  bark: { size: 512, seed: 83, relief: 0.035, glsl: `
    void surf(vec2 uv, out vec3 col, out float h, out float rough) {
      float w = pf(uv, vec2(5.0, 4.0)), fibre = pf(uv + vec2(w * 0.02, 0.0), vec2(70.0, 6.0)), y = uv.y * 7.0 + (w - 0.5) * 0.7, f = fract(y), id = floor(mod(y, 7.0));
      float scar = smoothstep(0.0, 0.05, f) * (1.0 - smoothstep(0.10, 0.26, f)), crack = smoothstep(0.62, 0.78, pf(uv, vec2(26.0, 3.0)));
      h = f * 0.35 + fibre * 0.35 - scar * 0.25 - crack * 0.25;
      col = mix(vec3(0.66, 0.59, 0.51), vec3(0.93, 0.87, 0.78), fibre) * (0.90 + 0.12 * h1(vec2(id, 3.0))); col *= 1.0 - scar * 0.30 - crack * 0.28; rough = 0.92;
    }` },
  // sea-worn granite: rounded lumps, speckle and pits, only a few hairline joints
  rock: { size: 1024, seed: 89, relief: 0.075, glsl: `
    void surf(vec2 uv, out vec3 col, out float h, out float rough) {
      vec2 w = vec2(pf(uv, vec2(4.0)), pf(uv + 0.41, vec2(4.0))) - 0.5; float a = pf(uv + w * 0.15, vec2(5.0)), r = ridge(uv + w * 0.25, vec2(6.0, 9.0)), g = pn(uv, vec2(300.0)), g2 = pf(uv, vec2(60.0));
      vec3 pit = pv(uv + w * 0.02, vec2(46.0), 1.0); float pits = (1.0 - smoothstep(0.10, 0.30, pit.z)) * step(0.62, pit.y) * smoothstep(0.45, 0.65, a);
      float joint = 1.0 - smoothstep(0.0, 0.012, pv(uv + w * 0.35, vec2(3.0), 1.0).x);
      h = a * 0.55 + r * 0.30 + g2 * 0.14 + g * 0.03 - pits * 0.10 - joint * 0.07;
      col = mix(vec3(0.27, 0.235, 0.20), vec3(0.50, 0.45, 0.385), a * 0.6 + r * 0.4); col *= 0.80 + g * 0.26 + g2 * 0.22; col = mix(col, vec3(0.42, 0.30, 0.20), smoothstep(0.55, 0.8, pf(uv + 0.7, vec2(7.0))) * 0.35);
      col *= 1.0 - pits * 0.45 - joint * 0.35; rough = 0.88 - a * 0.10;
    }` }
}

// Everything below the waterline: water swallows red first, and the waves focus the sun into moving
// lace. Needs vWp; expects an albedo in `target`.
export const waterHead = 'uniform sampler2D tWave; uniform float uTime;'
const caustic = /* glsl */ `
  float uw = max(-vWp.y, 0.0);
  float net = 0.0;
  if (uw > 0.02) {
    vec2 cp = vWp.xz * 0.34 + vWp.y * 0.12;
    net = min(texture2D(tWave, cp + uTime * vec2(0.013, 0.009)).z, texture2D(tWave, cp.yx * 1.13 - uTime * vec2(0.010, 0.014) + 0.37).z);
    net = net * net * 5.0 * smoothstep(0.02, 0.35, uw) * exp(-uw * 0.32);
  }`
const drown = (target) => `${target} *= exp(-uw * vec3(0.62, 0.13, 0.10)) * mix(vec3(1.0), vec3(0.78, 1.0, 1.0), smoothstep(0.0, 0.4, uw));`
const lace = 'outgoingLight += diffuseColor.rgb * net * vec3(1.5, 1.35, 1.0);'

export function islandMaterials({ S, light, lightScale, gain, noise, lit, surf, std }, { waves, uTime, signs }) {
  const uniforms = { tWave: { value: waves }, uTime }
  const tide = /* glsl */ `
    ${caustic}
    float wb = wn(vWp * 0.30) * 0.6 + wn(vWp * 1.1) * 0.4; diffuseColor.rgb *= 0.72 + wb * 0.70;
    float wetR = 1.0 - smoothstep(0.05, 0.55 + wb * 0.5, vWp.y), weed = smoothstep(0.35, 0.05, abs(vWp.y - 0.02 - wb * 0.25)) * smoothstep(0.35, 0.6, wn(vWp * 2.3));
    diffuseColor.rgb = mix(diffuseColor.rgb * mix(vec3(1.0), vec3(0.42, 0.42, 0.40), wetR), vec3(0.055, 0.075, 0.022), weed * 0.75);
    ${drown('diffuseColor.rgb')}`
  const rock = (name) => lit(surf('rock', { vertexColors: false, roughness: 1, normalScale: new THREE.Vector2(1.1, 1.1) }), { name, vertexLit: true, tile: name === 'Arch' ? 8 : 3.8, glossy: true, weather: tide, weatherRough: 'roughnessFactor = mix(roughnessFactor, 0.26, wetR);', uniforms, head: waterHead, finish: lace })
  const M = {
    Ground: terrainMaterial({
      name: 'ocean', lightMap: light[''], lightScale, gain, noise, uniforms, head: waterHead, finish: lace,
      layers: [
        { surface: S.sand, tile: 2.3, strength: 0.9, tint: [1.06, 0.98, 0.86] },
        { surface: S.soil, tile: 2.6, strength: 1.0, tint: [1.15, 1.0, 0.85] },
        { surface: S.turf, tile: 2.1, strength: 0.9, tint: [0.95, 1.0, 0.8] },
        { surface: S.rock, tile: 3.8, strength: 1.0, box: true }
      ],
      weather: /* glsl */ `
        ${caustic}
        float wb = wn(vWp * 0.35); terrCol *= 0.86 + wb * 0.26;
        // the last wave leaves a dark, shining edge; ripples ridge the sand below
        float swash = 1.0 - smoothstep(0.03, 0.20 + 0.10 * wb, vWp.y), dry = smoothstep(0.0, 0.03, vWp.y);
        terrCol *= mix(vec3(1.0), vec3(0.50, 0.46, 0.42), swash * (0.35 + 0.65 * dry)); terrR = mix(terrR, 0.16, swash * dry);
        terrN *= mix(1.0, 0.35, swash * dry);
        if (uw > 0.05) { float rp = sin((vWp.x * 0.5 + vWp.z) * 24.0 + wn(vWp * 1.4) * 9.0); terrN += vec3(0.3, 0.0, 0.7) * rp * 0.13 * w.x; terrCol *= 1.0 + rp * 0.05 * w.x; float weed = smoothstep(0.62, 0.78, wn(vWp * 0.45 + 3.0)) * smoothstep(0.5, 1.2, uw); terrCol = mix(terrCol, vec3(0.05, 0.085, 0.035), weed * 0.6 * w.x); }
        ${drown('terrCol')}`
    }),
    Rock: rock('Rock'),
    Arch: rock('Arch'),
    Coral: lit(surf('clay', { vertexColors: true, roughness: 0.8, normalScale: new THREE.Vector2(1.6, 1.6) }), { name: 'Coral', vertexLit: true, tile: 0.22, weather: `${caustic}\n${drown('diffuseColor.rgb')}`, uniforms, head: waterHead, finish: lace })
  }
  for (const [k, map] of Object.entries(signs)) if (map.isTexture) M[k] = lit(std({ map, roughness: 0.8 }), { name: k, vertexLit: true })
  return M
}

// ---------- hand-painted signs ----------
export function paintSigns() {
  const make = (w, h, fn) => { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); return Object.assign(t, { colorSpace: THREE.SRGBColorSpace, anisotropy: 8 }) }
  const boards = (g, w, h, n, hue) => {
    for (let i = 0; i < n; i++) {
      const y = i * h / n, l = 26 + Math.random() * 9
      g.fillStyle = `hsl(${hue} 32% ${l}%)`; g.fillRect(0, y, w, h / n)
      for (let k = 0; k < 46; k++) { g.fillStyle = `hsla(${hue} 35% ${Math.random() < 0.5 ? 14 : 48}% / ${Math.random() * 0.22})`; g.fillRect(Math.random() * w, y + Math.random() * h / n, 60 + Math.random() * 300, 1 + Math.random() * 2) }
      g.fillStyle = 'rgba(10,6,3,.7)'; g.fillRect(0, y, w, 3)
    }
  }
  const wear = (g, w, h, n, a) => { g.globalCompositeOperation = 'source-atop'; for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${Math.random() < 0.6 ? '58,38,24' : '255,246,226'},${Math.random() * a})`; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 30, 1 + Math.random() * 2) } g.globalCompositeOperation = 'source-over' }
  const text = (g, s, x, y, font, fill, shadow = 'rgba(20,8,2,.55)') => { g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = shadow; g.fillText(s, x + 4, y + 5); g.fillStyle = fill; g.fillText(s, x, y) }
  const SERIF = 'Georgia, "Times New Roman", serif', HAND = '"Segoe Print", "Comic Sans MS", cursive'
  const arrow = (label, fill) => make(640, 128, (g, w, h) => { boards(g, w, h, 1, 27); g.fillStyle = fill; g.globalAlpha = 0.9; g.beginPath(); g.moveTo(8, 10); g.lineTo(w - 74, 10); g.lineTo(w - 8, h / 2); g.lineTo(w - 74, h - 10); g.lineTo(8, h - 10); g.fill(); g.globalAlpha = 1; text(g, label, w / 2 - 28, h / 2 + 2, `700 62px ${HAND}`, '#fff6e2'); wear(g, w, h, 420, 0.4) })
  return {
    SignBar: make(1280, 288, (g, w, h) => {
      boards(g, w, h, 3, 24)
      const sun = g.createRadialGradient(w / 2, h * 1.02, 10, w / 2, h * 1.02, 250); sun.addColorStop(0, '#ffd772'); sun.addColorStop(0.6, '#f58b3c'); sun.addColorStop(1, 'rgba(214,72,48,0)')
      g.globalAlpha = 0.75; g.fillStyle = sun; g.fillRect(0, 0, w, h); g.globalAlpha = 1
      g.strokeStyle = '#f7e6c1'; g.lineWidth = 7; g.strokeRect(20, 20, w - 40, h - 40)
      text(g, 'The Drifting Coconut', w / 2, h * 0.43, `italic 700 104px ${SERIF}`, '#fff3d6'); text(g, 'BEACH BAR  ·  SUNSET TO SUNRISE', w / 2, h * 0.77, `600 38px ${SERIF}`, '#ffe0a0')
      wear(g, w, h, 1300, 0.4)
    }),
    SignMenu: make(512, 716, (g, w, h) => {
      g.fillStyle = '#1e2b2c'; g.fillRect(0, 0, w, h)
      for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(220,232,228,${Math.random() * 0.05})`; g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, 90, 24, Math.random() * 3, 0, 7); g.fill() }
      text(g, 'Today', w / 2, 74, `700 66px ${HAND}`, '#ffd98a', 'transparent')
      ;[['Coconut water', '4'], ['Mango lassi', '5'], ['Lime soda', '3'], ['Iced hibiscus', '4'], ['Grilled fish', '12'], ['Banana bread', '5'], ['Sunset view', 'free']].forEach(([a, b], i) => { const y = 170 + i * 74; g.font = `36px ${HAND}`; g.fillStyle = i === 6 ? '#ffb27a' : '#ece7d8'; g.textAlign = 'left'; g.fillText(a, 44, y); g.textAlign = 'right'; g.fillText(b, w - 44, y) })
      wear(g, w, h, 400, 0.08)
    }),
    SignPier: make(640, 350, (g, w, h) => { boards(g, w, h, 3, 30); text(g, 'Coral Pier', w / 2, h * 0.36, `700 84px ${SERIF}`, '#fff3d6'); text(g, 'mind the turtles', w / 2, h * 0.68, `italic 48px ${SERIF}`, '#bfe6e0'); wear(g, w, h, 800, 0.4) }),
    SignArrow0: arrow('Pier', '#1f7f86'), SignArrow1: arrow('Lighthouse', '#b9402b'), SignArrow2: arrow('Beach bar', '#c98a22'), SignArrow3: arrow('Tide pools', '#2d5f94'),
    dispose() { for (const t of Object.values(this)) t.dispose?.() }
  }
}
