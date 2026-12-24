import * as THREE from 'three'
import { TAU, createCards } from '../kit/cards'
import { cellsOf } from '../kit/plants'

// The greenhouse: a cherry tree in blossom, beds of ferns, monstera, hydrangea, orchids and
// lavender, ivy on the ribs, lily pads on the koi pond, and fig trees in the concourse planters.

const CELLS = cellsOf(['blossom', 'blossom2', 'ficus', 'ivy', 'fern', 'monstera', 'hydrangea', 'orchid', 'grass', 'lavender', 'palm', 'lily', 'lotus'])
const HYDRANGEA = ['#8fa8ff', '#b99cff', '#ff9fd0', '#e8ecff'], ORCHID = ['#ffffff', '#ffb6e2', '#ffe39a', '#d9a6ff']

export function createFoliage({ anchors, sampleLight, uTime, lightScale, woodMaterial }) {
  const cards = createCards({
    name: 'space', cells: CELLS, grid: 4, cell: 256, seed: 811, uTime, lightScale, segments: [2, 3], bend: 0.34, curl: 0.06,
    chunk: (p) => (p.x > -18 ? (p.z < 0 ? 'hallN' : 'hallS') : `${p.x < -29.6 ? 'w' : 'e'}${p.z < 0 ? 'n' : 's'}`),
    look: { fast: true, round: 0.34, sky: [0.2, 0.85, 0.25], back: [1.15, 1.0, 0.55], through: 1.1, sheen: [0.24, 0.24, 0.26], alphaTest: 0.40 }
  })
  const { card, clump, r } = cards, V = (x, y, z) => new THREE.Vector3(x, y, z), up = V(0, 1, 0), side = V(0, 0, 0), face = V(0, 0, 0)
  const blade = (p, d, size, kind, L, o) => { side.crossVectors(d, up).normalize(); face.crossVectors(side, d); card(p, face, size, kind, L, { up: d, roll: 0, centre: false, ...o }) }
  const tuft = (p, n, size, kind, L, o = {}) => { const a0 = r() * TAU; for (let i = 0; i < n; i++) { const a = a0 + i / n * Math.PI + (r() - 0.5) * 0.4; card(V(p.x + (r() - 0.5) * size[0] * 0.3, p.y - 0.03, p.z + (r() - 0.5) * size[0] * 0.3), V(Math.cos(a), 0.25, Math.sin(a)), [size[0] * (0.88 + r() * 0.24), size[1] * (0.84 + r() * 0.3)], kind, L, { roll: 0, centre: false, sway: 0.014, droop: 0.12, ...o }) } }
  // fronds rising from one point and arching over
  const crown = (p, n, w, h, kind, L, { lean = [0.6, 1.25], droop = 0.4, sway = 0.012, ...o } = {}) => { const a0 = r() * TAU; for (let i = 0; i < n; i++) { const a = a0 + i * 2.4, e = lean[1] - i / n * (lean[1] - lean[0]) + (r() - 0.5) * 0.15, k = 0.8 + r() * 0.4; blade(p, V(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)), [w * k, h * k], kind, L, { droop, sway, ...o }) } }

  for (const [kind, at, s, turn] of anchors) {
    const p = V(...at)
    if (kind === 'blossom') { const L = sampleLight(p.x, p.y, p.z, 1.6).multiplyScalar(1.15); clump(p, s * 0.46, s * 0.36, 6, s * 0.62, turn % 2 ? 'blossom' : 'blossom2', L, { sway: 0.012, y0: -0.7, inner: 0.62 }) }
    else if (kind === 'ficus') clump(p, s * 1.05, s * 0.86, 15, s * 0.98, 'ficus', sampleLight(p.x, p.y - 0.4, p.z, 2.4), { sway: 0.007, y0: -0.7, inner: 0.42 })
    else if (kind === 'fern') crown(p, 9, 0.34 * s, 0.72 * s, 'fern', sampleLight(p.x, p.y + 0.2, p.z, 1.2), { thin: 1 })
    else if (kind === 'monstera') crown(p, 7, 0.52 * s, 0.86 * s, 'monstera', sampleLight(p.x, p.y + 0.3, p.z, 1.2), { lean: [0.55, 1.2], droop: 0.32, vary: 0.35 })
    else if (kind === 'palm') crown(p, 9, 0.66 * s, 1.75 * s, 'palm', sampleLight(p.x, p.y + 0.6, p.z, 1.5), { lean: [0.72, 1.38], droop: 0.42, sway: 0.02 })
    else if (kind === 'hydrangea') { const L = sampleLight(p.x, p.y + 0.3, p.z, 1.2), tint = HYDRANGEA[Math.floor((Math.sin(p.x * 1.7 + p.z * 2.3) * 0.5 + 0.5) * 3.99)]; tuft(p, 4, [0.78 * s, 0.70 * s], 'hydrangea', L, { tint, vary: 0.16, droop: 0.05 }) }
    else if (kind === 'orchid') tuft(p, 3, [0.52 * s, 0.62 * s], 'orchid', sampleLight(p.x, p.y + 0.3, p.z, 1.2), { tint: ORCHID[Math.floor(turn * 7) % 4], vary: 0.1 })
    else if (kind === 'grass') tuft(p, 4, [0.56 * s, 0.42 * s], 'grass', sampleLight(p.x, p.y + 0.2, p.z, 1.2), { thin: 1, vary: 0.4 })
    else if (kind === 'lavender') tuft(p, 4, [0.56 * s, 0.62 * s], 'lavender', sampleLight(p.x, p.y + 0.2, p.z, 1.2), { vary: 0.25 })
    else if (kind === 'lily') { const L = sampleLight(p.x, 0.3, p.z, 2); p.y = 0.030 + r() * 0.01; card(p, V(0.01, 1, 0.01), s * 1.7, 'lily', L, { up: V(Math.sin(turn), 0, Math.cos(turn)), sway: 0.002, tip: 0.2 }); if (r() < 0.55) for (let i = 0; i < 3; i++) card(V(p.x + 0.1, 0.02, p.z + 0.08), V(Math.cos(i * 1.05), 0.25, Math.sin(i * 1.05)), [0.26, 0.24], 'lotus', L, { roll: 0, centre: false, sway: 0.002, vary: 0.1 }) }
    else if (kind === 'ivy') { // climbs a rib of the dome, which leans in as it rises
      const out = V(Math.sin(turn), 0, -Math.cos(turn)), n = Math.round(s * 4.2)
      for (let i = 0; i < n; i++) { const t = i / n, h = t * s, q = p.clone().addScaledVector(out, -0.10 - 0.055 * h * h).add(V((r() - 0.5) * 0.3 * (1 - t * 0.5), h, (r() - 0.5) * 0.3 * (1 - t * 0.5))); card(q, out.clone().multiplyScalar(-1).add(V((r() - 0.5) * 0.9, 0.35, (r() - 0.5) * 0.9)).normalize(), 0.52 * (1.1 - t * 0.5), 'ivy', sampleLight(q.x, q.y, q.z, 1.4), { sway: 0.006 }) }
    }
  }
  const group = cards.build(woodMaterial, { shadows: true })
  return { group, thin: group.thin, dispose: cards.dispose }
}
