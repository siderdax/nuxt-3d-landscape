import * as THREE from 'three'
import { createCards, hsl, TAU } from '../kit/cards'

// Snow-laden spruces (trunks come from the Blender build), whole-tree cards for the far slopes,
// frosted dwarf birch and dry sedge.

// a spruce bough seen from above: twigs of needles on both sides of a stem, snow lying along them
function bough(p, w, h, snow, rich) {
  const { g, r } = p, top = -h / 2 + 14, bot = h / 2 - 2, L = bot - top, twigs = []
  for (let i = 0; i < 15; i++) for (const s of [-1, 1]) { const t = 0.05 + i / 15 * 0.93 + (r() - 0.5) * 0.02, y = bot - t * L, len = w * 0.47 * Math.sin(Math.min(1, t * 1.5 + 0.28) * 1.75) ** 0.9 * (1.03 - t * 0.84) * (0.84 + r() * 0.26); twigs.push([(r() - 0.5) * 4, y, -Math.PI / 2 + s * (1.02 - t * 0.38 + (r() - 0.5) * 0.14), Math.max(16, len)]) }
  twigs.push([0, bot - L * 0.90, -Math.PI / 2, L * 0.10])
  const needles = (x, y, a, len, n, reach, l0) => { for (let i = 0; i < n; i++) { const t = i / n, s = i % 2 ? 1 : -1, nx = x + Math.cos(a) * len * t, ny = y + Math.sin(a) * len * t, q = a + s * (0.62 + r() * 0.3), k = reach * (0.75 + r() * 0.5) * (1 - t * 0.35); g.strokeStyle = hsl(146 + r() * 26, 26 + r() * 14, l0 + r() * 9 + t * 4); g.lineWidth = 2.3; g.beginPath(); g.moveTo(nx, ny); g.lineTo(nx + Math.cos(q) * k, ny + Math.sin(q) * k); g.stroke() } }
  g.lineCap = 'round'
  for (const [x, y, a, len] of twigs) { g.strokeStyle = hsl(158, 30, 7); g.lineWidth = 13 * rich; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * len * 0.9, y + Math.sin(a) * len * 0.9); g.stroke() }
  p.stem(0, bot, 0, top + 20, 7, hsl(24, 26, 15), 4)
  needles(0, bot - 10, -Math.PI / 2, L * 0.95, 90, 17, 6)
  for (const [x, y, a, len] of twigs) needles(x, y, a, len, Math.round(len / 2.7), 16 * rich, 7)
  // snow: a soft ridge on each twig, broken where it slid off
  const lie = (x, y, a, len, wide) => {
    const n = Math.max(3, Math.round(len / 7)); let gap = r() * 5
    for (let i = 0; i < n; i++) { if ((gap -= 1) < 0 && r() < 0.42) { gap = 2 + r() * 5; continue } const t = (i + 0.4) / n; if (t > 0.92) break; const R = wide * (1 - t * 0.55) * (0.7 + r() * 0.6), px = x + Math.cos(a) * len * t + (r() - 0.5) * 3, py = y + Math.sin(a) * len * t + (r() - 0.5) * 3
      g.fillStyle = hsl(212, 26, 66, 0.95); g.beginPath(); g.ellipse(px + 1.6, py + 2.2, R * 1.25, R, a, 0, TAU); g.fill(); g.fillStyle = hsl(208, 30, 91); g.beginPath(); g.ellipse(px, py, R * 1.1, R * 0.82, a, 0, TAU); g.fill() }
  }
  if (snow > 0) { for (const [x, y, a, len] of twigs) if (r() < 0.55 + snow * 0.4) lie(x, y, a, len, 8.5 * snow); lie(0, bot - 6, -Math.PI / 2, L * 0.95, 12 * snow) }
}

// a whole tree for the slopes across the water
function wholeTree(p, w, h, lean) {
  const { g, r } = p, top = -h / 2 + 8, bot = h / 2 - 4, H = bot - top
  p.stem(0, bot, lean * 4, top + 30, 9, hsl(22, 24, 11), 2)
  for (let k = 0; k < 17; k++) {
    const t = k / 17, y = bot - 34 - t * (H - 44), R = (1 - t) ** 0.82 * w * 0.45 + 5, drop = 16 + R * 0.20
    for (const pass of [0, 1]) for (let i = 0; i < 26; i++) { const u = (i / 25 * 2 - 1) * (0.94 + r() * 0.12), x = u * R + lean * t * 4, y0 = y - drop * 0.9 * (1 - Math.abs(u)), dy = drop * (0.55 + r() * 0.5)
      if (!pass) { g.strokeStyle = hsl(152 + r() * 20, 26, 5 + r() * 9 + (1 - Math.abs(u)) * 2); g.lineWidth = 5; g.beginPath(); g.moveTo(x * 0.72, y0 - 3); g.lineTo(x, y0 + dy); g.stroke() } else if (r() < 0.62) { g.fillStyle = hsl(210, 26, 74 + r() * 18); g.beginPath(); g.ellipse(x * 0.92, y0 + dy * 0.35 - 3, 5 + r() * 6, 2.4 + r() * 2.2, u * 0.5, 0, TAU); g.fill() } }
  }
  g.fillStyle = hsl(210, 28, 88); g.beginPath(); g.ellipse(lean * 4, top + 6, 3, 8, 0, 0, TAU); g.fill()
}

const CELLS = {
  bough: { at: [0, 0], span: [2, 2], paint: (p, w, h) => bough(p, w, h, 1, 1) },
  bare: { at: [2, 0], span: [2, 2], paint: (p, w, h) => bough(p, w, h, 0.42, 1.05) },
  tree0: { at: [0, 2], span: [1, 2], paint: (p, w, h) => wholeTree(p, w, h, 0) },
  tree1: { at: [1, 2], span: [1, 2], paint: (p, w, h) => wholeTree(p, w * 0.86, h, 0) },
  sedge: { at: [2, 2], paint: (p, w, h) => { const { r } = p; for (let i = 0; i < 64; i++) { const x = (r() - 0.5) * w * 0.3; p.leaf(x, h / 2 - 3, -Math.PI / 2 + x * 0.014 + (r() - 0.5) * 0.9, h * (0.35 + r() * 0.55), 2.6 + r() * 1.4, 40 + r() * 8, 20, 17 + r() * 17, { veins: 0, vein: 0, fold: 0.3 }) } } },
  birch: { at: [3, 2], paint: (p, w, h) => {
    const { g, r } = p, grow = (x, y, a, len, wd) => { const x1 = x + Math.cos(a) * len, y1 = y + Math.sin(a) * len; g.lineCap = 'round'; g.strokeStyle = hsl(20, 16, wd > 3 ? 40 : 24); g.lineWidth = wd; g.beginPath(); g.moveTo(x, y); g.lineTo(x1, y1); g.stroke(); g.strokeStyle = hsl(208, 28, 88); g.lineWidth = wd * 0.6; g.beginPath(); g.moveTo(x, y - wd * 0.5); g.lineTo(x1, y1 - wd * 0.5); g.stroke(); if (len > 9) for (let i = 0; i < 3; i++) grow(x + (x1 - x) * (0.55 + i * 0.22), y + (y1 - y) * (0.55 + i * 0.22), a + (r() - 0.5) * 1.5, len * (0.5 + r() * 0.2), Math.max(1.5, wd * 0.62)) }
    for (let i = 0; i < 5; i++) grow((i - 2) * 6, h / 2 - 3, -Math.PI / 2 + (i - 2) * 0.24, h * 0.36, 5)
  } }
}

export function createFoliage({ anchors, sampleLight, uTime, lightScale, centre = [14, 6] }) {
  const cards = createCards({
    name: 'arctic', cells: CELLS, grid: 4, cell: 256, seed: 907, uTime, lightScale, segments: [2, 3], bend: 0.5, curl: 0, chunk: (p) => { const d = Math.hypot(p.x - centre[0], p.z - centre[1]); return d > 85 ? `far${Math.floor((Math.atan2(p.x, p.z) / TAU + 0.5) * 7)}` : `${Math.round(p.x / 34)}_${Math.round(p.z / 34)}` },
    // too little moonlight gets through needles to pay for it; seen from below a bough shows no snow
    look: { round: 0.22, back: [0.7, 0.95, 0.8], through: 0, sheen: [0.10, 0.12, 0.14], alphaTest: 0.38, roughness: 0.8, tweak: 'if (!gl_FrontFacing) { float sn = smoothstep(0.16, 0.42, min(diffuseColor.r, diffuseColor.g)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.020, 0.040, 0.034), sn * vTip); }' }
  })
  const { card, r } = cards, V = (x, y, z) => new THREE.Vector3(x, y, z), up = V(0, 1, 0), side = V(0, 0, 0), face = V(0, 0, 0)
  const blade = (p, d, size, kind, L, o) => { side.crossVectors(d, up).normalize(); face.crossVectors(side, d); card(p, face, size, kind, L, { up: d, roll: 0, centre: false, ...o }) }

  for (const [kind, at, s, turn] of anchors) {
    const p = V(...at)
    if (kind === 'spruce') {
      const h = s, near = p.x > 5 && p.z > -33 && p.z < 47, whorls = Math.round(near ? 5 + h * 0.85 : 3 + h * 0.3), R = 0.20 * h + 0.42, L = sampleLight(p.x, p.y + h * 0.45, p.z, 2.2)
      for (let k = 0; k < whorls; k++) {
        const t = (k + 0.25) / whorls, y = h * (0.10 + 0.86 * t), len = R * (1 - t) ** 0.78 + 0.16, n = near && t < 0.75 ? 6 : 4, e = -0.62 + t * 1.05
        for (let i = 0; i < n; i++) {
          const a = turn + k * 1.13 + i / n * TAU + (r() - 0.5) * 0.35, q = len * (0.84 + r() * 0.30), el = e + (r() - 0.5) * 0.16, d = V(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el))
          blade(V(p.x, p.y + y, p.z), d, [q * (near ? 0.92 : 1.15), q * 1.08], r() < 0.68 ? 'bough' : 'bare', L.clone().multiplyScalar(0.72 + 0.42 * t), { droop: 0.20, sway: 0.012 + 0.012 * t, vary: 0.22 })
        }
      }
      // whole-tree cards through the trunk fill the silhouette behind the boughs
      for (let i = 0; i < 3; i++) { const a = turn + i / 3 * Math.PI; card(V(p.x, p.y, p.z), V(Math.cos(a), 0.05, Math.sin(a)), [R * 1.85, h * 1.03], i % 2 ? 'tree1' : 'tree0', L.clone().multiplyScalar(0.72), { roll: 0, centre: false, sway: 0.004, tip: 0, vary: 0.12, droop: 0 }) }
      blade(V(p.x, p.y + h * 0.93, p.z), V(0.03, 1, 0.02).normalize(), [0.34, 0.62], 'bough', L.clone().multiplyScalar(1.1), { sway: 0.03 })
      blade(V(p.x, p.y + h * 0.93, p.z), V(-0.02, 1, 0.03).normalize(), [0.34, 0.60], 'bough', L, { sway: 0.03 })
    } else if (kind === 'far') {
      const L = sampleLight(p.x, p.y + 2, p.z, 6), to = V(centre[0] - p.x, 0, centre[1] - p.z).normalize()
      card(p, to, [s * 0.46, s * 1.04], r() < 0.6 ? 'tree0' : 'tree1', L, { roll: 0, centre: false, sway: 0, tip: 0, vary: 0.35 })
    } else {
      const L = sampleLight(p.x, p.y + 0.3, p.z, 1.6), birch = kind === 'birch'
      for (let i = 0; i < 3; i++) { const a = turn + i * 1.05; card(V(p.x + (r() - 0.5) * 0.2, p.y - 0.02, p.z + (r() - 0.5) * 0.2), V(Math.cos(a), 0.1, Math.sin(a)), birch ? [1.15 * s, 1.25 * s] : [0.62 * s, 0.6 * s], birch ? 'birch' : 'sedge', L, { roll: 0, centre: false, tip: 0, sway: birch ? 0.012 : 0.04, droop: 0.06 }) }
    }
  }
  const group = cards.build(null, { shadows: true })
  group.traverse((o) => { if (o.name.includes('far')) { o.castShadow = false; o.layers.set(0) } })
  return { group, dispose: cards.dispose }
}
