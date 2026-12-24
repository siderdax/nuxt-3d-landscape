import * as THREE from 'three'
import { TAU, createCards, hsl } from '../kit/cards'
import { cellsOf, flower, spray } from '../kit/plants'

// Cherry and ginkgo trees, planter shrubs, balcony pots, the florist's buckets and hanging
// baskets, and bamboo on the roof terrace.

const ginkgo = (p, w) => spray(p, w, { n: 62, twigs: 8, spread: 0.41, bark: [34, 18, 22] }, (x, y, a, t) => {
  const { g, r } = p, R = 17 + r() * 8, l = 27 + t * 17 + r() * 7
  g.save(); g.translate(x, y); g.rotate(a)
  g.strokeStyle = hsl(52, 50, l * 0.8); g.lineWidth = 1.6; g.beginPath(); g.moveTo(-R * 0.7, 0); g.lineTo(0, 0); g.stroke()
  const q = g.createRadialGradient(0, 0, 2, 0, 0, R); q.addColorStop(0, hsl(56, 66, l * 0.70)); q.addColorStop(1, hsl(45, 86, l)); g.fillStyle = q
  g.beginPath(); g.moveTo(0, 0); g.lineTo(R * 0.5, -R * 0.86); g.quadraticCurveTo(R * 1.02, -R * 0.6, R * 0.98, -R * 0.08); g.lineTo(R * 0.78, 0); g.lineTo(R * 0.98, R * 0.08); g.quadraticCurveTo(R * 1.02, R * 0.6, R * 0.5, R * 0.86); g.closePath(); g.fill()
  g.strokeStyle = hsl(50, 60, l * 0.7, 0.5); g.lineWidth = 0.8; for (let k = -3; k <= 3; k++) { g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(k * 0.27) * R * 0.9, Math.sin(k * 0.27) * R * 0.9); g.stroke() }
  g.restore()
})
const shrub = (p, w) => spray(p, w, { n: 84, twigs: 6, spread: 0.40, bark: [40, 20, 18] }, (x, y, a, t) => p.leaf(x, y, a, 24 + p.r() * 10, 9, 104 + p.r() * 30, 34, 12 + t * 16 + p.r() * 6, { fold: 0.22, vein: 0.14 }))
const bunch = (p, w, h) => {
  const { r } = p
  for (let i = 0; i < 20; i++) { const x = (r() - 0.5) * w * 0.62; p.stem(x * 0.25, h / 2, x, -h * (0.02 + r() * 0.3), 2.4, hsl(104, 34, 26), 10); if (r() < 0.7) p.leaf(x * 0.7, h * 0.1, -Math.PI / 2 + x * 0.02 + (r() - 0.5), 44, 11, 108, 38, 22 + r() * 10, { fold: 0.2 }) }
  for (let i = 0; i < 26; i++) { const x = (r() - 0.5) * w * 0.68, y = -h * (0.06 + r() * 0.34); flower(p, x, y, 17 + r() * 8, 5 + Math.floor(r() * 3), [0, 0, 78 + r() * 16], '#e8b83a', { squash: 0.6 + r() * 0.4 }) }
}
const bamboo = (p, w, h) => { const { r } = p; for (let i = 0; i < 5; i++) { const x = (r() - 0.5) * w * 0.5; p.stem(x, h / 2, x + (r() - 0.5) * 30, -h / 2 + 12, 3.6, hsl(82, 34, 34), 4); for (let k = 0; k < 24; k++) { const y = h * 0.36 - k * h * 0.034, s = r() < 0.5 ? -1 : 1; p.leaf(x, y, -Math.PI / 2 + s * (0.9 + r() * 0.7), 40 + r() * 26, 5.4, 88 + r() * 14, 42, 20 + r() * 14, { veins: 0, vein: 0.1 }) } } }
const BUNCH = ['#ff5a7a', '#ffd34a', '#ffffff', '#ff9ad0', '#b08cff', '#ff8a4a']

export function createFoliage({ anchors, sampleLight, uTime, lightScale, woodMaterial }) {
  const cards = createCards({
    name: 'city', cells: cellsOf(['blossom', 'blossom2', 'ivy', 'hydrangea', 'fern'], { ginkgo, shrub, bunch, bamboo }), grid: 4, cell: 256, seed: 401, uTime, lightScale, segments: [2, 2], bend: 0.3, curl: 0.05,
    chunk: (p) => `${p.z < 16 ? 'a' : p.z < 58 ? 'b' : 'c'}${p.x < -11 ? 'w' : p.x < 11 ? 'm' : 'e'}`,
    look: { fast: true, round: 0.35, sky: [0.1, 0.55, 0.3], back: [1.0, 0.8, 0.7], through: 0.8, sheen: [0.30, 0.26, 0.28], alphaTest: 0.40 }
  })
  const { card, clump, r } = cards, V = (x, y, z) => new THREE.Vector3(x, y, z)
  const tuft = (p, n, size, kind, L, o = {}) => { const a0 = r() * TAU; for (let i = 0; i < n; i++) { const a = a0 + i / n * Math.PI; card(V(p.x, p.y - 0.03, p.z), V(Math.cos(a), 0.2, Math.sin(a)), [size[0] * (0.9 + r() * 0.2), size[1] * (0.86 + r() * 0.26)], kind, L, { roll: 0, centre: false, sway: 0.010, droop: 0.08, ...o }) } }
  // lamps stand below the crowns: light is read under and above each bough
  const lamplit = (p, k) => { const a = sampleLight(p.x, p.y - 0.9, p.z, 1.7).multiplyScalar(k), b = sampleLight(p.x, p.y + 1.3, p.z, 1.9).multiplyScalar(k); return (y) => a.clone().lerp(b, Math.min(1, Math.max(0, (y - p.y + 0.9) / 2.2))) }
  for (const [kind, at, s, turn] of anchors) {
    const p = V(...at)
    if (kind === 'cherry') clump(p, s * 0.92, s * 0.62, 11, s * 1.02, turn % 2 < 1 ? 'blossom' : 'blossom2', lamplit(p, 1.0), { sway: 0.012, y0: -0.6, inner: 0.5 })
    else if (kind === 'ginkgo') clump(p, s * 0.95, s * 0.72, 11, s * 1.02, 'ginkgo', lamplit(p, 0.9), { sway: 0.012, y0: -0.6, inner: 0.5 })
    else if (kind === 'shrub') { const L = sampleLight(p.x, p.y + 0.3, p.z, 1.2); clump(V(p.x, p.y + s * 0.34, p.z), s * 0.46, s * 0.40, 9, s * 0.62, 'shrub', L, { sway: 0.006, y0: -0.5, inner: 0.5 }) }
    else if (kind === 'bunch') tuft(p, 3, [s * 0.95, s * 1.15], 'bunch', sampleLight(p.x, p.y + 0.3, p.z, 1.2), { tint: BUNCH[Math.floor(turn * 7.3) % 6], vary: 0.1, sway: 0.003 })
    else if (kind === 'pot') tuft(p, 2, [s * 1.1, s], turn < 3 ? 'hydrangea' : 'shrub', sampleLight(p.x, p.y + 0.3, p.z, 1.4), { vary: 0.2 })
    else if (kind === 'hang') { const L = sampleLight(p.x, p.y - 0.2, p.z, 1.4); clump(p, s * 0.42, s * 0.26, 7, s * 0.6, 'ivy', L, { sway: 0.004, y0: -0.6 }); clump(V(p.x, p.y - s * 0.4, p.z), s * 0.30, s * 0.3, 5, s * 0.5, 'ivy', L, { sway: 0.006, y0: -0.9 }) }
    else if (kind === 'bamboo') tuft(p, 5, [s * 1.0, s * 2.5], 'bamboo', sampleLight(p.x, p.y + 1, p.z, 2.2), { sway: 0.03, droop: 0.16 })
  }
  const group = cards.build(woodMaterial, { shadows: false })
  return { group, thin: group.thin, dispose: cards.dispose }
}
