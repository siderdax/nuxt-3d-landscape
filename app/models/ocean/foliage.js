import * as THREE from 'three'
import { TAU, createCards, hsl } from '../kit/cards'

// Palm crowns, jungle undergrowth and beach grass. Positions come from the Blender build, which
// also modelled the trunks and used stand-ins of these plants to shade the ground.

const CELLS = {
  // one coconut frond, stem at the bottom: two cells tall
  frond: { at: [0, 0], span: [1, 4], paint: (p, w, h) => {
    const { g, r } = p, n = 46
    for (const back of [1, 0]) for (let i = 0; i < n; i++) {
      const t = i / n, y = h / 2 - 14 - t * (h - 70), len = (w * 0.47) * Math.sin(Math.PI * Math.min(1, 0.16 + t * 0.86)) ** 0.7 * (0.9 + r() * 0.16)
      for (const s of [-1, 1]) {
        const a = -Math.PI / 2 + s * (1.18 - t * 0.62 + (r() - 0.5) * 0.12), l = (back ? 13 : 20) + r() * 9 + t * 5, dry = r() < 0.05
        p.leaf(0, y, a, len, 7.4 - t * 2.4, dry ? 44 : 78 + r() * 18, dry ? 40 : 46, dry ? 38 : l, { vein: 0.12, veins: 0, fold: 0.3 })
      }
    }
    const gr = g.createLinearGradient(0, h / 2, 0, -h / 2); gr.addColorStop(0, hsl(48, 42, 38)); gr.addColorStop(1, hsl(74, 46, 34)); g.fillStyle = gr
    g.beginPath(); g.moveTo(-6, h / 2); g.lineTo(6, h / 2); g.lineTo(1, -h / 2 + 34); g.lineTo(-1, -h / 2 + 34); g.fill()
  } },
  banana: { at: [1, 0], span: [1, 2], paint: (p, w, h) => {
    const { g, r } = p, half = w * 0.36, edge = (t) => half * Math.sin(Math.PI * Math.min(1, 0.10 + t * 0.9)) ** 0.55
    g.fillStyle = hsl(72, 40, 34); g.fillRect(-4, h / 2 - 60, 8, 60)
    for (let i = 0; i < 120; i++) for (const s of [-1, 1]) { // split along the veins by the wind
      const t = i / 120, y = h / 2 - 46 - t * (h - 66), l = 21 + r() * 7 + Math.sin(i * 0.9) * 2.5; if (r() < 0.045) continue
      g.strokeStyle = hsl(84 + r() * 10, 48, l); g.lineWidth = 4.6; g.beginPath(); g.moveTo(0, y); g.quadraticCurveTo(s * edge(t) * 0.6, y - 9, s * edge(t) * (0.93 + r() * 0.07), y - 22); g.stroke()
    }
    g.strokeStyle = hsl(70, 44, 48); g.lineWidth = 6; g.beginPath(); g.moveTo(0, h / 2 - 50); g.lineTo(0, -h / 2 + 24); g.stroke()
  } },
  monstera: { at: [1, 2], paint: ({ g, r }) => {
    for (let k = 0; k < 5; k++) {
      const a = k * 1.35, d = k ? 52 : 6, R = 58 + r() * 10; g.save(); g.translate(Math.cos(a) * d, Math.sin(a) * d * 0.9); g.rotate(a + 1.57 + (r() - 0.5)); const l = 15 + k * 3.4
      const path = () => { g.beginPath(); for (let i = 0; i <= 120; i++) { const t = i / 120 * TAU, base = R * (0.72 + 0.28 * Math.cos(t * 0.5) ** 2) * (1 - 0.42 * Math.exp(-((t - Math.PI) ** 2) * 10)), cut = Math.sin(t * 6) > 0.72 && t > 0.7 && t < 5.6 ? 0.52 : 1; g.lineTo(Math.sin(t) * base * cut, -Math.cos(t) * base * cut) } g.closePath() }
      g.fillStyle = 'rgba(4,10,3,.4)'; g.save(); g.translate(3, 5); path(); g.fill(); g.restore()
      const gr = g.createRadialGradient(0, 0, 4, 0, 0, R); gr.addColorStop(0, hsl(104, 44, l * 1.35)); gr.addColorStop(1, hsl(112, 48, l)); g.fillStyle = gr; path(); g.fill()
      g.strokeStyle = hsl(92, 40, l * 2.1, 0.6); g.lineWidth = 2; g.beginPath(); g.moveTo(0, R * 0.5); g.lineTo(0, -R * 0.9); g.stroke(); g.lineWidth = 1.2
      for (let i = -3; i <= 3; i++) for (const s of [-1, 1]) { g.beginPath(); g.moveTo(0, -i * R * 0.2); g.lineTo(s * R * 0.62, -i * R * 0.2 - R * 0.2); g.stroke() }
      g.restore()
    }
  } },
  hibLeaf: { at: [1, 3], paint: (p, w) => { const { r } = p; for (let i = 0; i < 5; i++) p.stem(0, 110, (r() - 0.5) * 170, -30 - r() * 70, 3, hsl(34, 28, 24)); for (let i = 0; i < 42; i++) { const a = r() * TAU, d = Math.sqrt(r()) * w * 0.33; p.leaf(Math.cos(a) * d, Math.sin(a) * d, a + (r() - 0.5) * 1.4, 38 + r() * 14, 13 + r() * 4, 100 + r() * 16, 44, 13 + i / 42 * 17 + r() * 4, { fold: 0.2 }) } } },
  hibiscus: { at: [2, 0], paint: ({ g, r }) => { // painted pale, tinted per bush
    for (const [x, y, R] of [[-56, -42, 56], [52, 34, 60], [48, -70, 42], [-50, 66, 46]]) {
      const t0 = r() * TAU
      for (let j = 0; j < 5; j++) {
        g.save(); g.translate(x, y); g.rotate(t0 + j * TAU / 5); const gr = g.createLinearGradient(0, 0, R, 0); gr.addColorStop(0, hsl(340, 60, 34)); gr.addColorStop(0.3, hsl(0, 0, 78)); gr.addColorStop(1, hsl(0, 0, 98)); g.fillStyle = gr
        g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(R * 0.4, -R * 0.62, R * 1.02, -R * 0.56, R * 0.98, 0); g.bezierCurveTo(R * 1.02, R * 0.5, R * 0.4, R * 0.5, 0, 0); g.fill()
        g.strokeStyle = 'rgba(120,40,60,.22)'; g.lineWidth = 1; for (let k = -2; k <= 2; k++) { g.beginPath(); g.moveTo(4, 0); g.quadraticCurveTo(R * 0.5, k * 9, R * 0.92, k * 12); g.stroke() }
        g.restore()
      }
      g.strokeStyle = '#ffe07a'; g.lineWidth = 4; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(t0) * R * 0.5, y + Math.sin(t0) * R * 0.5); g.stroke(); g.fillStyle = '#ffcf4a'; for (let k = 0; k < 9; k++) { g.beginPath(); g.arc(x + Math.cos(t0) * R * (0.34 + k * 0.022) + (r() - 0.5) * 8, y + Math.sin(t0) * R * (0.34 + k * 0.022) + (r() - 0.5) * 8, 2.2, 0, TAU); g.fill() }
    }
  } },
  seagrape: { at: [2, 1], paint: (p, w) => { // round leathery leaves, red veins, no two facing the same way
    const { g, r } = p
    for (let i = 0; i < 5; i++) p.stem(0, 112, (r() - 0.5) * 190, -40 - r() * 60, 3, hsl(20, 30, 24))
    for (let i = 0; i < 40; i++) {
      const a = r() * TAU, d = Math.sqrt(r()) * w * 0.36, R = 17 + r() * 8, l = 11 + i / 40 * 15 + r() * 4, h = r() < 0.08 ? 24 : 88 + r() * 16, sq = 0.62 + r() * 0.36
      g.save(); g.translate(Math.cos(a) * d, Math.sin(a) * d); g.rotate(r() * TAU); g.scale(1, sq)
      g.fillStyle = 'rgba(3,8,2,.45)'; g.beginPath(); g.arc(2, 4, R, 0, TAU); g.fill()
      const gr = g.createLinearGradient(0, -R, 0, R); gr.addColorStop(0, hsl(h, 38, l * 1.12)); gr.addColorStop(0.49, hsl(h, 38, l)); gr.addColorStop(0.51, hsl(h, 38, l * 0.84)); gr.addColorStop(1, hsl(h, 40, l * 0.72)); g.fillStyle = gr
      g.beginPath(); g.moveTo(-R, 0); g.bezierCurveTo(-R * 1.05, -R * 1.2, R * 0.9, -R * 1.25, R, -2); g.bezierCurveTo(R * 0.9, R * 1.25, -R * 1.05, R * 1.2, -R, 0); g.fill()
      g.strokeStyle = hsl(14, 42, 38, 0.75); g.lineWidth = 1.5; g.beginPath(); g.moveTo(-R, 0); g.lineTo(R * 0.85, 0); g.stroke(); g.strokeStyle = hsl(h - 20, 34, l * 1.7, 0.45); g.lineWidth = 0.9
      for (let k = -2; k <= 2; k++) for (const q of [-1, 1]) { g.beginPath(); g.moveTo(k * R * 0.3, 0); g.lineTo(k * R * 0.3 + R * 0.26, q * R * 0.72); g.stroke() }
      g.restore()
    }
  } },
  fern: { at: [2, 2], paint: (p, w, h) => { const { r } = p; for (let k = 0; k < 9; k++) { const a = -Math.PI / 2 + (k - 4) * 0.27 + (r() - 0.5) * 0.1, L = h * (0.80 + r() * 0.12) * (1 - Math.abs(k - 4) * 0.05); for (let i = 2; i < 22; i++) { const t = i / 22, x = Math.cos(a) * L * t, y = h / 2 - 6 + Math.sin(a) * L * t + t * t * Math.abs(k - 4) * 9; for (const s of [-1, 1]) p.leaf(x, y, a + s * 1.15, 30 * Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.16)), 4.4, 92 + r() * 14, 46, 18 + k * 1.2 + r() * 8, { veins: 0, fold: 0.22 }) } } } },
  grass: { at: [2, 3], paint: (p, w, h) => { const { r } = p; for (let i = 0; i < 80; i++) { const x = (r() - 0.5) * w * 0.36, dry = r() < 0.35; p.leaf(x, h / 2 - 4, -Math.PI / 2 + x * 0.010 + (r() - 0.5) * 0.75, h * (0.45 + r() * 0.46), 3.4 + r() * 1.6, dry ? 48 : 76 + r() * 14, dry ? 38 : 34, dry ? 46 + r() * 16 : 26 + r() * 18, { veins: 0, vein: 0.1 }) } } },
  ginger: { at: [3, 0], span: [1, 2], paint: (p, w, h) => {
    const { g, r } = p
    p.stem(0, h / 2, 4, -h / 2 + 120, 7, hsl(88, 40, 26)); for (let i = 0; i < 11; i++) { const y = h / 2 - 40 - i * 32; for (const s of [-1, 1]) p.leaf(2, y, -Math.PI / 2 + s * (0.95 - i * 0.03 + (r() - 0.5) * 0.2), 104 + r() * 22, 17, 98 + r() * 12, 40, 11 + i * 0.7 + r() * 5, { fold: 0.3 }) }
    for (let i = 0; i < 44; i++) { const t = i / 44, y = -h / 2 + 138 - t * 104, q = Math.cos(i * 2.4), R = 1 - t * 0.55; p.leaf(4 + q * 7 * R, y, -Math.PI / 2 + q * 1.05, 25 * R + 5, 7 * R + 2, 350 + r() * 8, 66, 21 + (1 - Math.abs(q)) * 14 + r() * 6, { veins: 0, vein: 0.14, fold: 0.3 }) }
  } }
}

export function createFoliage({ anchors, sampleLight, uTime, lightScale, woodMaterial }) {
  const cards = createCards({ name: 'ocean', cells: CELLS, grid: 4, cell: 256, seed: 401, uTime, lightScale, segments: [2, 6], bend: 0.55, curl: 0, look: { round: 0.12, back: [1.15, 1.0, 0.45], through: 1.25 }, chunk: (p) => `${p.x < -10 ? 'w' : p.x < 9 ? 'm' : 'e'}${p.z < 3 ? 'n' : 's'}` })
  const { card, clump, r } = cards, V = (x, y, z) => new THREE.Vector3(x, y, z), up = V(0, 1, 0)
  // a blade growing from p along `out`, its face turned to the sky
  const blade = (p, out, size, kind, L, o) => { const d = out.clone().normalize(), side = V(0, 0, 0).crossVectors(d, up).normalize(); card(p, V(0, 0, 0).crossVectors(side, d), size, kind, L, { up: d, roll: 0, centre: false, ...o }) }
  const rosette = (p, n, e0, e1, size, kind, L, o = {}) => { for (let i = 0; i < n; i++) { const a = i * 2.4 + r(), e = e0 + (e1 - e0) * (i / n) + (r() - 0.5) * 0.14, q = 0.8 + r() * 0.35; blade(p.clone().add(V(Math.cos(a) * 0.05, 0, Math.sin(a) * 0.05)), V(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)), [size[0] * q, size[1] * q], kind, L.clone().multiplyScalar(0.8 + 0.3 * Math.sin(e)), { droop: 0.4, sway: 0.03, tip: 1, ...o }) } }

  for (const [kind, at, s] of anchors) {
    const p = V(...at), L = sampleLight(p.x, p.y + 0.5, p.z, 1.6)
    if (kind === 'palm') {
      const l = sampleLight(p.x, p.y - 0.3, p.z, 1.2)
      rosette(p.clone().add(V(0, 0.06, 0)), 27, 1.25, -0.62, [1.02 * s, 3.5 * s], 'frond', l, { droop: 0.62, sway: 0.055, vary: 0.3 })
      for (let i = 0; i < 4; i++) { const a = r() * TAU; blade(p.clone().add(V(0, -0.1, 0)), V(Math.cos(a) * 0.35, -1, Math.sin(a) * 0.35), [0.6, 2.2 * s], 'frond', l.clone().multiplyScalar(0.8), { tint: '#c79a5e', droop: 0.1, sway: 0.03 }) }
    } else if (kind === 'banana') rosette(p.clone().add(V(0, 0.35 * s, 0)), 9, 1.4, 0.45, [0.62 * s, 1.9 * s], 'banana', L, { droop: 0.5, sway: 0.05 })
    else if (kind === 'monstera') rosette(p, 11, 1.2, 0.25, [0.72 * s, 0.78 * s], 'monstera', L, { droop: 0.3, sway: 0.02 })
    else if (kind === 'fern') rosette(p, 8, 1.2, 0.35, [0.85 * s, 0.95 * s], 'fern', L, { droop: 0.55, sway: 0.025 })
    else if (kind === 'ginger') rosette(p, 6, 1.45, 1.0, [0.55 * s, 1.35 * s], 'ginger', L, { droop: 0.24, sway: 0.03, vary: 0.4 })
    else if (kind === 'grass') for (let i = 0; i < 4; i++) { const a = r() * TAU; card(V(p.x + (r() - 0.5) * 0.35, p.y - 0.03, p.z + (r() - 0.5) * 0.35), V(Math.cos(a), 0.25, Math.sin(a)), [0.6 * s, 0.85 * s], 'grass', L, { roll: 0, centre: false, sway: 0.05, droop: 0.12 }) }
    else if (kind === 'hibiscus' || kind === 'seagrape') {
      const c = p.clone().add(V(0, 0.48 * s, 0)), leaf = kind === 'hibiscus' ? 'hibLeaf' : 'seagrape'
      clump(c, 0.62 * s, 0.6 * s, 34, 0.52, leaf, L, { y0: -0.7 })
      if (kind === 'seagrape') { clump(c, 0.34 * s, 0.36 * s, 14, 0.6, leaf, L.clone().multiplyScalar(0.6), { y0: -0.9 }); clump(c, 0.6 * s, 0.56 * s, 16, 0.6, leaf, L, { y0: -0.2 }) }
      if (kind === 'hibiscus') { const tint = ['#e2203c', '#ff7a2f', '#ff9ec0', '#ffd24a'][Math.floor(r() * 4)]; for (let i = 0; i < 9; i++) { const d = cards.dirIn(-0.1, 0.95); card(c.clone().add(V(d.x * 0.68 * s, d.y * 0.62 * s, d.z * 0.68 * s)), d, 0.34, 'hibiscus', L, { tint, tip: 0.8 }) } }
    }
  }
  const group = cards.build(woodMaterial, { shadows: true })
  return { group, dispose: cards.dispose }
}
