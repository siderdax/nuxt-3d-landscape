import * as THREE from 'three'
import { TAU, createCards, hsl } from '../kit/cards'

// Trees, meadow and shore plants of the lake. The Blender build modelled trunks and limbs and says
// where every crown, tuft and lily pad belongs.

// twigs with leaves on both sides; paint(p, x, y, angle, size, i) draws one leaf
function spray(p, w, { twigs = 7, leaves = 60, spread = 0.40, bark = [24, 28, 20] }, paint) {
  const { r } = p
  for (let i = 0; i < twigs; i++) { const a = r() * TAU, d = w * spread * (0.6 + r() * 0.4); p.stem(-Math.cos(a) * d * 0.4, -Math.sin(a) * d * 0.4, Math.cos(a) * d, Math.sin(a) * d, 2.6, hsl(...bark), 40) }
  for (let i = 0; i < leaves; i++) { const a = r() * TAU, d = Math.sqrt(r()) * w * spread; paint(Math.cos(a) * d, Math.sin(a) * d, a + (r() - 0.5) * 2.2, i / leaves) }
}
function mapleLeaf(p, x, y, a, R, h, s, l) {
  const { g } = p; g.save(); g.translate(x, y); g.rotate(a)
  const path = () => { g.beginPath(); for (let k = 0; k < 5; k++) { const c = -1.9 + k * 0.95, q = R * (k === 2 ? 1 : (k === 1 || k === 3 ? 0.88 : 0.56)); if (!k) g.moveTo(-R * 0.28, 0); g.lineTo(Math.cos(c - 0.24) * q * 0.52, Math.sin(c - 0.24) * q * 0.52); g.lineTo(Math.cos(c - 0.10) * q * 0.72, Math.sin(c - 0.10) * q * 0.72); g.lineTo(Math.cos(c) * q, Math.sin(c) * q); g.lineTo(Math.cos(c + 0.10) * q * 0.72, Math.sin(c + 0.10) * q * 0.72); g.lineTo(Math.cos(c + 0.24) * q * 0.52, Math.sin(c + 0.24) * q * 0.52) } g.closePath() }
  g.fillStyle = 'rgba(20,8,2,.35)'; g.save(); g.translate(2, 3); path(); g.fill(); g.restore()
  const gr = g.createRadialGradient(0, 0, 1, 0, 0, R); gr.addColorStop(0, hsl(h + 6, s, l * 1.25)); gr.addColorStop(1, hsl(h, s, l)); g.fillStyle = gr; path(); g.fill()
  g.strokeStyle = hsl(h + 12, s * 0.8, l * 1.7, 0.6); g.lineWidth = 1; for (let k = 0; k < 5; k++) { const c = -1.9 + k * 0.95; g.beginPath(); g.moveTo(-R * 0.2, 0); g.lineTo(Math.cos(c) * R * 0.7, Math.sin(c) * R * 0.7); g.stroke() }
  g.restore()
}
function oakLeaf(p, x, y, a, L, h, s, l) {
  const { g } = p; g.save(); g.translate(x, y); g.rotate(a)
  const path = () => { g.beginPath(); g.moveTo(0, 0); for (const q of [-1, 1]) { for (let k = 0; k <= 16; k++) { const t = q < 0 ? k / 16 : 1 - k / 16, wd = L * 0.30 * Math.sin(Math.PI * Math.min(1, t * 0.92 + 0.06)) ** 0.8 * (0.72 + 0.28 * Math.sin(t * 21)); g.lineTo(t * L, q * wd) } } g.closePath() }
  g.fillStyle = 'rgba(10,10,2,.35)'; g.save(); g.translate(2, 3); path(); g.fill(); g.restore()
  const gr = g.createLinearGradient(0, -L * 0.3, 0, L * 0.3); gr.addColorStop(0, hsl(h, s, l * 1.15)); gr.addColorStop(0.49, hsl(h, s, l)); gr.addColorStop(0.51, hsl(h, s, l * 0.86)); gr.addColorStop(1, hsl(h, s, l * 0.74)); g.fillStyle = gr; path(); g.fill()
  g.strokeStyle = hsl(h - 6, s * 0.7, l * 1.9, 0.6); g.lineWidth = 1.2; g.beginPath(); g.moveTo(0, 0); g.lineTo(L * 0.94, 0); g.stroke(); g.restore()
}
// a pine bough from above: needles in tufts along the twigs
function pineBough(p, w, h) {
  const { g, r } = p, bot = h / 2 - 2, L = h - 22, twigs = []
  for (let i = 0; i < 15; i++) for (const s of [-1, 1]) { const t = 0.06 + i / 15 * 0.92; twigs.push([(r() - 0.5) * 4, bot - t * L, -Math.PI / 2 + s * (1.0 - t * 0.4 + (r() - 0.5) * 0.18), Math.max(18, w * 0.46 * Math.sin(Math.min(1, t * 1.4 + 0.3) * 1.75) ** 0.9 * (1.02 - t * 0.82) * (0.82 + r() * 0.3))]) }
  g.lineCap = 'round'
  for (const [x, y, a, len] of twigs) { g.strokeStyle = hsl(96, 36, 7); g.lineWidth = 13; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * len * 0.9, y + Math.sin(a) * len * 0.9); g.stroke() }
  p.stem(0, bot, 0, -h / 2 + 34, 7, hsl(24, 34, 17), 4)
  const tuft = (x, y, a, len, n, reach) => { for (let i = 0; i < n; i++) { const t = i / n, s = i % 2 ? 1 : -1, nx = x + Math.cos(a) * len * t, ny = y + Math.sin(a) * len * t, q = a + s * (0.55 + r() * 0.35), k = reach * (0.75 + r() * 0.5) * (1 - t * 0.3); g.strokeStyle = hsl(80 + r() * 28, 38 + r() * 12, 10 + r() * 14 + t * 9); g.lineWidth = 2.2; g.beginPath(); g.moveTo(nx, ny); g.lineTo(nx + Math.cos(q) * k, ny + Math.sin(q) * k); g.stroke() } }
  tuft(0, bot - 8, -Math.PI / 2, L * 0.96, 100, 18)
  for (const [x, y, a, len] of twigs) tuft(x, y, a, len, Math.round(len / 2.5), 17)
}
function pineTree(p, w, h) {
  const { g, r } = p, top = -h / 2 + 8, bot = h / 2 - 4, H = bot - top
  p.stem(0, bot, 0, top + 30, 10, hsl(22, 34, 15), 3)
  for (let k = 0; k < 19; k++) {
    const t = k / 19, y = bot - 44 - t * (H - 54), R = (1 - t) ** 0.85 * w * 0.44 + 5, drop = 13 + R * 0.24
    for (let i = 0; i < 34; i++) { const u = (i / 33 * 2 - 1) * (0.86 + r() * 0.26), x = u * R, y0 = y - drop * 0.9 * (1 - Math.abs(u)), dy = drop * (0.4 + r() * 0.7); g.strokeStyle = hsl(84 + r() * 26, 36, 7 + r() * 12 + (1 - t) * 1 + Math.abs(u) * 4); g.lineWidth = 4.4; g.beginPath(); g.moveTo(x * 0.74, y0 - 3); g.lineTo(x, y0 + dy); g.stroke() }
  }
}
// broadleaf tree for the far shore: billows of small leaves, dark below and between them, painted
// pale so every tree can take its own autumn tint
function crown(p, w, h, tall, bark = [26, 26, 20]) {
  const { g, r } = p, bot = h / 2 - 3, cy = -h * (tall ? 0.10 : 0.13), rx = w * (tall ? 0.25 : 0.38), ry = h * (tall ? 0.36 : 0.30), px = w / 256, billows = []
  p.stem(0, bot, 0, cy, (tall ? 7 : 12) * px, hsl(...bark), 5); for (let i = 0; i < 7; i++) { const a = -Math.PI / 2 + (i - 3) * 0.33; p.stem(0, cy + ry * (0.9 - i * 0.05), Math.cos(a) * rx * 0.8, cy + ry * 0.55 + Math.sin(a) * ry * 0.9, 3.4 * px, hsl(...bark), 14) }
  for (let i = 0; i < (tall ? 34 : 40); i++) { const a = r() * TAU, q = Math.sqrt(r()) * 0.86; billows.push([Math.cos(a) * q * rx, cy + Math.sin(a) * q * ry, (tall ? 0.24 : 0.23) * w * (0.75 + r() * 0.5) * (1 - q * 0.35)]) }
  billows.sort((a, b) => a[1] - b[1])
  for (let k = billows.length - 1; k >= 0; k--) {
    const [x, y, R] = billows[k]
    for (let i = 0; i < 95; i++) {
      const a = r() * TAU, q = Math.sqrt(r()), dx = Math.cos(a) * q * R, dy = Math.sin(a) * q * R * 0.78, lit = 30 - (dy / R) * 30 - ((y - cy) / ry) * 13 + r() * 20 - (q > 0.8 ? 4 : 0)
      g.fillStyle = hsl(50 + r() * 22, 14, Math.max(9, lit)); g.beginPath(); g.ellipse(x + dx, y + dy, (2.6 + r() * 2.4) * px, (1.8 + r() * 1.4) * px, r() * 3, 0, TAU); g.fill()
    }
  }
}
const blades = (p, w, h, n, spread, len, wide, hue, sat, lum, dry = 0) => { const { r } = p; for (let i = 0; i < n; i++) { const x = (r() - 0.5) * w * spread, d = r() < dry; p.leaf(x, h / 2 - 3, -Math.PI / 2 + x * 0.010 + (r() - 0.5) * 0.6, h * (len[0] + r() * (len[1] - len[0])), wide + r() * 1.4, d ? 44 : hue + r() * 14, d ? 44 : sat, (d ? 34 : lum) + r() * 16, { veins: 0, vein: 0.06, fold: 0.25 }) } }

const CELLS = {
  pine: { at: [0, 0], span: [2, 2], paint: pineBough },
  tree0: { at: [2, 0], span: [1, 2], paint: pineTree },
  tree1: { at: [3, 0], span: [1, 2], paint: (p, w, h) => pineTree(p, w * 0.84, h) },
  crown0: { at: [4, 4], span: [2, 2], paint: (p, w, h) => crown(p, w, h, false) },
  crown1: { at: [0, 5], paint: (p, w, h) => crown(p, w, h, true, [30, 14, 62]) },
  crown2: { at: [1, 5], paint: (p, w, h) => crown(p, w, h, false) },
  birch: { at: [5, 0], paint: (p, w) => spray(p, w, { twigs: 9, leaves: 105, spread: 0.42, bark: [18, 20, 26] }, (x, y, a, t) => { const gold = p.r() < 0.45; p.leaf(x, y, a, 21 + p.r() * 8, 8.5 + p.r() * 2, gold ? 46 + p.r() * 8 : 68 + p.r() * 14, gold ? 74 : 50, (gold ? 38 : 24) + t * 12 + p.r() * 8, { veins: 3, vein: 0.12 }) }) },
  oak: { at: [5, 1], paint: (p, w) => spray(p, w, { leaves: 62 }, (x, y, a, t) => { const rust = p.r() < 0.22; oakLeaf(p, x, y, a, 42 + p.r() * 14, rust ? 32 + p.r() * 8 : 66 + p.r() * 18, rust ? 62 : 46, 15 + t * 13 + p.r() * 6) }) },
  maple: { at: [0, 2], paint: (p, w) => spray(p, w, { leaves: 58 }, (x, y, a, t) => mapleLeaf(p, x, y, a, 25 + p.r() * 9, 5 + p.r() * 25, 92, 17 + t * 12 + p.r() * 6)) },
  grass: { at: [1, 2], paint: (p, w, h) => blades(p, w, h, 110, 0.70, [0.30, 0.88], 3.0, 72, 46, 17, 0.13) },
  tall: { at: [2, 2], paint: (p, w, h) => { blades(p, w, h, 56, 0.44, [0.34, 0.80], 2.6, 66, 40, 19, 0.28); const { g, r } = p; for (let i = 0; i < 11; i++) { const x0 = (r() - 0.5) * w * 0.26, x1 = x0 * 1.9 + (r() - 0.5) * 40, y1 = -h * (0.18 + r() * 0.27); p.stem(x0, h / 2, x1, y1, 1.6, hsl(50, 32, 34), 20); for (let k = 0; k < 22; k++) { const t = k / 22; g.fillStyle = hsl(38 + r() * 8, 34, 34 + r() * 20); g.beginPath(); g.ellipse(x1 + (r() - 0.5) * 9 * (1 - t * 0.6), y1 + 40 - t * 52, 1.9, 4.4, (r() - 0.5) * 1.2, 0, TAU); g.fill() } } } },
  daisy: { at: [3, 2], paint: (p, w, h) => { blades(p, w, h, 34, 0.42, [0.2, 0.45], 3.0, 78, 42, 20); const { g, r } = p; for (let i = 0; i < 13; i++) { const x = (r() - 0.5) * w * 0.80, y = -h * (0.42 - r() * 0.62), R = 13 + r() * 6, q = 0.55 + r() * 0.45; p.stem(x * 0.3, h / 2, x, y, 1.8, hsl(82, 36, 26), 24); g.save(); g.translate(x, y); g.rotate(r()); g.scale(1, q); for (let k = 0; k < 15; k++) { g.rotate(TAU / 15); g.fillStyle = hsl(48, 20, 86 + r() * 10); g.beginPath(); g.ellipse(R * 0.62, 0, R * 0.42, R * 0.15, 0, 0, TAU); g.fill() } g.fillStyle = hsl(44, 90, 50); g.beginPath(); g.arc(0, 0, R * 0.30, 0, TAU); g.fill(); g.restore() } } },
  lupin: { at: [4, 2], paint: (p, w, h) => { const { g, r } = p; for (let i = 0; i < 16; i++) { const x = (r() - 0.5) * w * 0.5, y = h * (0.22 + r() * 0.18); for (let k = 0; k < 7; k++) p.leaf(x, y, k / 7 * TAU + r(), 25, 4.6, 92 + r() * 12, 36, 18 + r() * 10, { veins: 0 }) } for (let i = 0; i < 7; i++) { const x0 = (i - 3) * 13, x1 = (i - 3) * 32 + (r() - 0.5) * 14, y1 = -h * (0.30 + r() * 0.16), hue = [262, 274, 318, 252, 290, 266, 330][i]; p.stem(x0, h / 2, x1, y1, 3, hsl(96, 26, 28), 14); for (let k = 0; k < 54; k++) { const t = k / 54, a = (r() - 0.5) * 2; g.fillStyle = hsl(hue + r() * 12, 54, 34 + r() * 26 + (1 - t) * 8); g.beginPath(); g.ellipse(x1 + a * 9.5 * (1 - t * 0.75) + (x0 - x1) * (1 - t) * 0.30, y1 + (1 - t) * 104, 5.6 * (1 - t * 0.55), 4 * (1 - t * 0.5), a, 0, TAU); g.fill() } } } },
  poppy: { at: [5, 2], paint: (p, w, h) => { blades(p, w, h, 30, 0.40, [0.2, 0.44], 2.8, 84, 34, 20); const { g, r } = p; for (let i = 0; i < 10; i++) { const x = (r() - 0.5) * w * 0.78, y = -h * (0.40 - r() * 0.55), R = 15 + r() * 7; p.stem(x * 0.25, h / 2, x, y, 1.7, hsl(88, 28, 26), 30); for (let k = 0; k < 4; k++) { const a = k * 1.57 + r() * 0.5; g.fillStyle = hsl(6 + r() * 10, 84, 40 + r() * 12 - (k < 2 ? 6 : 0)); g.beginPath(); g.ellipse(x + Math.cos(a) * R * 0.4, y + Math.sin(a) * R * 0.30, R * 0.74, R * 0.56, a, 0, TAU); g.fill() } g.fillStyle = '#1a120f'; g.beginPath(); g.ellipse(x, y, R * 0.2, R * 0.16, 0, 0, TAU); g.fill() } } },
  fern: { at: [0, 3], paint: (p, w, h) => { const { r } = p; p.stem(0, h / 2, 0, -h / 2 + 16, 3, hsl(66, 34, 24), 6); for (let i = 1; i < 21; i++) { const t = i / 21, y = h / 2 - 8 - t * (h - 24), len = w * 0.46 * Math.sin(Math.PI * Math.min(1, t * 0.84 + 0.19)) ** 0.85, gold = r() < 0.12; for (const s of [-1, 1]) { const a = -Math.PI / 2 + s * (1.28 - t * 0.35); p.leaf(0, y, a, len, 5.2, gold ? 46 : 84 + r() * 10, gold ? 56 : 46, gold ? 32 : 17 + r() * 5, { veins: 0, vein: 0.1, fold: 0.2 }); for (let k = 1; k < 7; k++) { const q = k / 7.4; for (const e of [-1, 1]) p.leaf(Math.cos(a) * len * q, y + Math.sin(a) * len * q, a + e * 0.80, 21 * (1 - q * 0.62), 4.6, gold ? 46 : 80 + r() * 14, gold ? 58 : 48, (gold ? 36 : 20) + r() * 10 + q * 4, { veins: 0, vein: 0 }) } } } } },
  reed: { at: [1, 3], paint: (p, w, h) => { blades(p, w, h, 34, 0.42, [0.55, 0.95], 4.2, 66, 38, 22, 0.35); const { g, r } = p; for (let i = 0; i < 6; i++) { const x0 = (r() - 0.5) * w * 0.3, x1 = x0 * 1.7 + 12, y1 = -h * (0.32 + r() * 0.12); p.stem(x0, h / 2, x1, y1, 2, hsl(46, 38, 40), 12); for (let k = 0; k < 40; k++) { const t = r(); g.strokeStyle = hsl(26 + r() * 10, 32, 34 + r() * 26); g.lineWidth = 1.6; g.beginPath(); g.moveTo(x1 + t * 8, y1 + 46 - t * 58); g.lineTo(x1 + t * 8 + (6 + r() * 14) * (1 - t * 0.6), y1 + 54 - t * 56 + r() * 10); g.stroke() } } } },
  cattail: { at: [2, 3], paint: (p, w, h) => { blades(p, w, h, 26, 0.34, [0.6, 0.97], 4.6, 74, 36, 22, 0.25); const { g, r } = p; for (let i = 0; i < 5; i++) { const x0 = (i - 2) * 12, x1 = (i - 2) * 26 + (r() - 0.5) * 12, y1 = -h * (0.26 + r() * 0.18); p.stem(x0, h / 2, x1, y1 - 22, 2.6, hsl(62, 32, 34), 8); const gr = g.createLinearGradient(x1 - 7, 0, x1 + 7, 0); gr.addColorStop(0, hsl(22, 50, 15)); gr.addColorStop(0.4, hsl(26, 52, 30)); gr.addColorStop(1, hsl(20, 48, 13)); g.fillStyle = gr; g.beginPath(); g.roundRect(x1 - 7, y1, 14, 56, 7); g.fill() } } },
  lily: { at: [3, 3], paint: ({ g, r }) => { for (const [x, y, R] of [[-52, -44, 60], [56, 10, 56], [-34, 66, 48], [58, -80, 32]]) { const n = r() * TAU, l = 24 + r() * 7; g.save(); g.translate(x, y); g.rotate(n); g.fillStyle = 'rgba(4,10,4,.5)'; g.beginPath(); g.arc(2, 3, R, 0.2, TAU - 0.2); g.lineTo(0, 0); g.fill(); const gr = g.createRadialGradient(0, 0, 3, 0, 0, R); gr.addColorStop(0, hsl(76, 46, l * 1.3)); gr.addColorStop(0.9, hsl(92, 44, l)); gr.addColorStop(1, hsl(24, 40, l * 0.9)); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, R, 0.2, TAU - 0.2); g.lineTo(0, 0); g.fill(); g.strokeStyle = hsl(72, 40, l * 1.6, 0.45); g.lineWidth = 1.4; for (let k = 1; k < 15; k++) { const a = 0.2 + k / 15 * (TAU - 0.4); g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * R * 0.93, Math.sin(a) * R * 0.93); g.stroke() } g.restore() } } },
  lotus: { at: [4, 3], paint: ({ g, r }) => { for (const [n, R, l] of [[11, 104, 74], [9, 84, 84], [7, 58, 93]]) for (let k = 0; k < n; k++) { g.save(); g.translate(0, 34); g.rotate(-Math.PI / 2 + ((k + 0.5) / n - 0.5) * 2.7 + (r() - 0.5) * 0.08); const gr = g.createLinearGradient(0, 0, R, 0); gr.addColorStop(0, hsl(52, 60, 82)); gr.addColorStop(0.5, hsl(340, 40, l)); gr.addColorStop(1, hsl(338, 62, l * 0.86)); g.fillStyle = gr; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(R * 0.3, -R * 0.22, R * 0.75, -R * 0.20, R, 0); g.bezierCurveTo(R * 0.75, R * 0.20, R * 0.3, R * 0.22, 0, 0); g.fill(); g.restore() } g.fillStyle = hsl(44, 92, 58); for (let k = 0; k < 26; k++) { g.beginPath(); g.arc((r() - 0.5) * 40, 28 - r() * 24, 3, 0, TAU); g.fill() } } },
  moss: { at: [5, 3], paint: (p, w, h) => { const { r } = p; for (let i = 0; i < 520; i++) { const a = r() * TAU, d = Math.sqrt(r()) * w * 0.40 * (0.8 + 0.2 * Math.sin(a * 5)); p.leaf(Math.cos(a) * d, Math.sin(a) * d, r() * TAU, 7 + r() * 6, 2.2, 64 + r() * 18, 52, 15 + r() * 20, { veins: 0, vein: 0 }) } } },
  roseLeaf: { at: [0, 4], paint: (p, w) => spray(p, w, { leaves: 78, bark: [90, 24, 20] }, (x, y, a, t) => p.leaf(x, y, a, 27 + p.r() * 9, 11 + p.r() * 3, 96 + p.r() * 18, 40, 12 + t * 13 + p.r() * 5, { fold: 0.22 })) },
  rose: { at: [1, 4], paint: ({ g, r }) => { for (const [x, y, R] of [[-58, -50, 50], [54, -30, 56], [-26, 58, 54], [70, 74, 38], [-92, 34, 28]]) { for (let ring = 0; ring < 5; ring++) { const q = R * (1 - ring * 0.19), n = 7 - ring; for (let k = 0; k < n; k++) { const a = k / n * TAU + ring * 0.7 + r() * 0.2, cx = x + Math.cos(a) * q * 0.42, cy = y + Math.sin(a) * q * 0.42; const gr = g.createRadialGradient(cx, cy, 1, cx, cy, q * 0.66); gr.addColorStop(0, hsl(0, 0, 66 + ring * 3)); gr.addColorStop(0.75, hsl(0, 0, 86 + r() * 8)); gr.addColorStop(1, hsl(0, 0, 99)); g.fillStyle = gr; g.beginPath(); g.ellipse(cx, cy, q * 0.62, q * 0.52, a + 1.57, 0, TAU); g.fill(); g.strokeStyle = 'rgba(90,20,30,.20)'; g.lineWidth = 1.4; g.stroke() } } } } },
  bed: { at: [2, 4], paint: (p, w, h) => { const { g, r } = p; spray(p, w, { leaves: 60, spread: 0.36, bark: [90, 24, 22] }, (x, y, a, t) => p.leaf(x, y + 22, a, 26, 13, 96 + r() * 12, 40, 14 + t * 12 + r() * 6, { fold: 0.2 })); for (let i = 0; i < 19; i++) { const a = r() * TAU, d = Math.sqrt(r()) * w * 0.34, x = Math.cos(a) * d, y = Math.sin(a) * d * 0.8 - 18, hue = [350, 12, 330, 46][i % 4]; for (let k = 0; k < 5; k++) { g.fillStyle = hsl(hue + r() * 8, 78, 46 + r() * 16); g.beginPath(); g.ellipse(x + Math.cos(k * 1.257) * 8, y + Math.sin(k * 1.257) * 8, 8, 6.4, k * 1.257, 0, TAU); g.fill() } g.fillStyle = hsl(48, 90, 64); g.beginPath(); g.arc(x, y, 3.4, 0, TAU); g.fill() } } },
  bunch: { at: [3, 4], paint: (p, w, h) => { const { g, r } = p; for (let i = 0; i < 26; i++) { const a = -Math.PI / 2 + (r() - 0.5) * 1.9, L = h * (0.42 + r() * 0.42); p.stem(0, h / 2, Math.cos(a) * L * 0.8, h / 2 + Math.sin(a) * L, 1.8, hsl(90, 34, 28), 12); p.leaf(Math.cos(a) * L * 0.4, h / 2 + Math.sin(a) * L * 0.5, a + (r() - 0.5), 30, 7, 92, 36, 22 + r() * 10, { veins: 2 }) } for (let i = 0; i < 24; i++) { const a = -Math.PI / 2 + (r() - 0.5) * 2.0, L = h * (0.44 + r() * 0.40), x = Math.cos(a) * L * 0.86, y = h / 2 + Math.sin(a) * L, hue = [268, 48, 344, 20][i % 4]; for (let k = 0; k < 8; k++) { g.fillStyle = hsl(hue + r() * 8, 66, 52 + r() * 20); g.beginPath(); g.ellipse(x + Math.cos(k * 0.785) * 8, y + Math.sin(k * 0.785) * 7, 7.6, 3.6, k * 0.785, 0, TAU); g.fill() } g.fillStyle = hsl(40, 80, 44); g.beginPath(); g.arc(x, y, 4, 0, TAU); g.fill() } } }
}
const SOWN = ['grass', 'tall', 'daisy', 'lupin', 'poppy', 'fern', 'reed', 'cattail', 'lily', 'grass']

export function createFoliage({ anchors, sow, ground, sampleLight, uTime, lightScale, woodMaterial, centre = [4, 4] }) {
  const cards = createCards({
    name: 'landscape', cells: CELLS, grid: 6, cell: 256, seed: 613, uTime, lightScale, segments: [1, 2], bend: 0.42, curl: 0,
    chunk: (p) => { const d = Math.hypot(p.x - centre[0], p.z - centre[1]); return d > 62 ? `far${Math.floor((Math.atan2(p.x - centre[0], p.z - centre[1]) / TAU + 0.5) * 8)}` : `${Math.round(p.x / 14)}_${Math.round(p.z / 14)}` },
    look: { fast: true, round: 0.30, sky: [0.15, 0.80, -0.58], back: [1.25, 0.95, 0.38], through: 1.25, sheen: [0.20, 0.17, 0.12], alphaTest: 0.40, roughness: 0.7 }
  })
  const { card, clump, r } = cards, V = (x, y, z) => new THREE.Vector3(x, y, z), up = V(0, 1, 0), side = V(0, 0, 0), face = V(0, 0, 0)
  const blade = (p, d, size, kind, L, o) => { side.crossVectors(d, up).normalize(); face.crossVectors(side, d); card(p, face, size, kind, L, { up: d, roll: 0, centre: false, ...o }) }
  const tuft = (p, n, size, kind, L, o = {}) => { const a0 = r() * TAU; for (let i = 0; i < n; i++) { const a = a0 + i / n * Math.PI + (r() - 0.5) * 0.5; card(V(p.x + (r() - 0.5) * size[0] * 0.4, p.y - 0.03, p.z + (r() - 0.5) * size[0] * 0.4), V(Math.cos(a), 0.22, Math.sin(a)), [size[0] * (0.85 + r() * 0.3), size[1] * (0.8 + r() * 0.4)], kind, L, { roll: 0, centre: false, sway: 0.035, tip: 1, droop: 0.12, ...o }) } }
  const dist = (p) => Math.hypot(p.x - centre[0], p.z - centre[1])

  // ---------- trees ----------
  for (const [kind, at, s, turn] of anchors) {
    const p = V(...at)
    if (kind === 'birch' || kind === 'oak' || kind === 'maple') {
      const near = dist(p) < 30, L = sampleLight(p.x, p.y, p.z, 3).multiplyScalar(1.05), id = turn, warm = Math.sin(id * 12.9) * 0.5 + 0.5
      const tint = kind === 'birch' ? ['#ffffff', '#ffe9b0', '#e9f0c0'][Math.floor(warm * 2.99)] : kind === 'maple' ? ['#ffffff', '#ffc890', '#ffe2a0'][Math.floor(warm * 2.99)] : ['#ffffff', '#f0f4c8', '#ffe0a8'][Math.floor(warm * 2.99)]
      const n = kind === 'birch' ? (near ? 13 : 7) : (near ? 17 : 8), size = s * (kind === 'birch' ? 1.10 : 0.92) * (near ? 0.92 : 1.35)
      clump(p, s * 1.18, s * (kind === 'birch' ? 1.05 : 0.86), n, size, kind, L, { sway: kind === 'birch' ? 0.05 : 0.03, y0: -0.6, tint, inner: 0.5 })
    } else if (kind === 'pine') {
      const h = s, near = dist(p) < 34, whorls = Math.round(near ? 7 + h * 0.75 : 4 + h * 0.35), R = 0.155 * h + 0.5, L = sampleLight(p.x, p.y + h * 0.4, p.z, 3)
      for (let k = 0; k < whorls; k++) {
        const t = (k + 0.25) / whorls, y = h * (0.16 + 0.80 * t), len = R * (1 - t) ** 0.72 + 0.22, n = near && t < 0.8 ? 6 : 4, e = -0.40 + t * 0.95
        for (let i = 0; i < n; i++) { const a = turn + k * 1.13 + i / n * TAU + (r() - 0.5) * 0.35, q = len * (0.82 + r() * 0.34), el = e + (r() - 0.5) * 0.2; blade(V(p.x, p.y + y, p.z), V(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)), [q * (near ? 0.95 : 1.2), q * 1.1], 'pine', L.clone().multiplyScalar(0.62 + 0.55 * t), { droop: 0.18, sway: 0.012 + 0.016 * t, tip: 0.7 }) }
      }
      for (let i = 0; i < 2; i++) { const a = turn + i * 1.57; card(V(p.x, p.y + h * 0.05, p.z), V(Math.cos(a), 0.05, Math.sin(a)), [R * 1.8, h * 0.98], i ? 'tree1' : 'tree0', L.clone().multiplyScalar(0.75), { roll: 0, centre: false, sway: 0.004, tip: 0.3, vary: 0.12 }) }
      blade(V(p.x, p.y + h * 0.93, p.z), V(0.03, 1, 0.02).normalize(), [0.36, 0.8], 'pine', L, { sway: 0.03 })
    } else if (kind === 'far') {
      const L = sampleLight(p.x, p.y + 3, p.z, 8), to = V(centre[0] - p.x, 0, centre[1] - p.z).normalize(), pine = turn < 0.58, birch = turn > 0.80
      if (pine) card(p, to, [s * 0.44, s * 1.15], turn < 0.3 ? 'tree0' : 'tree1', L, { roll: 0, centre: false, sway: 0, tip: 0.4, vary: 0.35 })
      else card(p, to, birch ? [s * 0.78, s * 0.98] : [s * 1.0, s * 0.92], birch ? 'crown1' : (dist(p) < 105 ? 'crown0' : 'crown2'), L, { roll: 0, centre: false, sway: 0.004, tip: 0.7, vary: 0.3, tint: birch ? ['#f2cf5a', '#e6c24a', '#c9cc62'][Math.floor(turn * 97) % 3] : ['#93a544', '#c08f30', '#c9702a', '#7d9440', '#a8482a', '#b3a03e', '#8a9a48'][Math.floor(turn * 97) % 7] })
    } else if (kind === 'rose') {
      const out = V(Math.sin(turn), 0, Math.cos(turn)), L = sampleLight(p.x + out.x * 0.4, p.y + 1, p.z + out.z * 0.4, 1.4), h = s, pink = ['#ff9aa8', '#ffd2b0', '#ff6f86', '#fff1e4', '#ffb2c4'][Math.floor(r() * 5)]
      for (let k = 0; k < 9; k++) { const t = (k + 0.3) / 9, a = k * 2.1, q = 0.10 + 0.05 * Math.sin(k * 1.7), c = V(p.x + Math.cos(a) * q, p.y + t * h, p.z + Math.sin(a) * q); clump(c, 0.24 + 0.16 * Math.sin(t * 3.1), 0.24, 8, 0.36, 'roseLeaf', L, { sway: 0.012, y0: -0.7 }); for (let i = 0; i < 3; i++) { const d = cards.dirIn(-0.2, 0.9).addScaledVector(out, 0.8).normalize(); card(V(c.x + d.x * 0.32, c.y + d.y * 0.26, c.z + d.z * 0.32), d, 0.25 + r() * 0.08, 'rose', L, { tint: pink, tip: 0.9, sway: 0.012, vary: 0.2 }) } }
      cards.stem([V(p.x, p.y - 0.1, p.z), V(p.x + 0.06, p.y + h * 0.3, p.z - 0.05), V(p.x - 0.05, p.y + h * 0.65, p.z + 0.05), V(p.x, p.y + h, p.z)], 0.022, 0.010, L, '#7a5a3c', { seg: 6 })
      // along the eave
      for (let i = 0; i < 5; i++) { const w = (i / 4 - 0.5) * 1.7, c = V(p.x + Math.cos(turn) * w - out.x * 0.12, p.y + h * 1.02 + r() * 0.12, p.z - Math.sin(turn) * w - out.z * 0.12); clump(c, 0.30, 0.18, 6, 0.36, 'roseLeaf', L, { sway: 0.015, y0: -0.7 }); card(V(c.x + out.x * 0.22, c.y - 0.05, c.z + out.z * 0.22), out.clone().add(V(0, 0.2, 0)).normalize(), 0.27, 'rose', L, { tint: pink, sway: 0.015 }) }
    } else if (kind === 'bed') { const L = sampleLight(p.x, p.y + 0.1, p.z, 0.8); for (let i = 0; i < 3; i++) card(V(p.x + (r() - 0.5) * 0.1, p.y - 0.05, p.z + (r() - 0.5) * 0.08), V(r() - 0.5, 0.5, r() - 0.5).normalize(), [s * 1.15, s * 1.0], 'bed', L, { roll: 0, centre: false, sway: 0.012, tip: 0.8 }) } else if (kind === 'bunch') { const L = sampleLight(p.x, p.y, p.z, 1); for (let i = 0; i < 3; i++) card(V(p.x, p.y - 0.05, p.z), V(Math.cos(i * 1.05), 0.1, Math.sin(i * 1.05)), [s, s * 1.05], 'bunch', L, { roll: 0, centre: false, sway: 0.006, tip: 0.8 }) } else if (kind === 'moss') { const L = sampleLight(p.x, p.y + 0.1, p.z, 0.9); card(V(p.x, p.y, p.z), V((r() - 0.5) * 0.5, 1, (r() - 0.5) * 0.5).normalize(), s * 1.25, 'moss', L, { sway: 0, tip: 0.2, up: V(0, 0, 1) }) }
  }

  // ---------- everything that was sown ----------
  for (const [x, z, k, s] of sow) {
    const kind = SOWN[k], wet = k >= 6 && k <= 8, y = wet ? Math.max(ground.height(x, z), -0.55) : ground.height(x, z), p = V(x, y, z), L = sampleLight(x, Math.max(y, 0) + 0.3, z, 2)
    const near = dist(p) < 24
    if (kind === 'lily') {
      p.y = 0.018 + r() * 0.012; card(p, V((r() - 0.5) * 0.03, 1, (r() - 0.5) * 0.03).normalize(), 0.95 * s, 'lily', L, { up: V(0, 0, 1), sway: 0.004, tip: 0.2, vary: 0.35 })
      if (r() < 0.42) for (let i = 0; i < 3; i++) card(V(x + 0.12, 0.0, z + 0.1), V(Math.cos(i * 1.05), 0.25, Math.sin(i * 1.05)), [0.23, 0.21], 'lotus', L, { roll: 0, centre: false, sway: 0.004, tip: 0.9, vary: 0.1 })
    } else if (kind === 'fern') { const n = near ? 7 : 5; for (let i = 0; i < n; i++) { const a = i * 2.4 + r(), e = 1.0 - i / n * 0.6 + (r() - 0.5) * 0.15; blade(p, V(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)), [0.40 * s, 0.84 * s], 'fern', L, { droop: 0.42, sway: 0.025, thin: 1 }) } } else if (kind === 'reed' || kind === 'cattail') tuft(p, near ? 4 : 3, [1.0 * s, (1.55 + Math.max(0, -y) * 0.9) * s], kind, L, { sway: 0.045, droop: 0.06 })
    else if (kind === 'grass') tuft(p, near ? 3 : 2, [0.86 * s, 0.36 * s], kind, L, { thin: 1, vary: 0.45, tint: ['#ffffff', '#f7f4cc', '#e8f0cc'][Math.floor(r() * 3)] })
    else if (kind === 'tall') tuft(p, near ? 3 : 2, [0.72 * s, 0.78 * s], kind, L, { thin: 1, sway: 0.06, vary: 0.35 })
    else tuft(p, 3, kind === 'lupin' ? [0.66 * s, 0.78 * s] : [0.56 * s, 0.50 * s], kind, L, { thin: 1, vary: 0.2, sway: 0.045 })
  }
  const group = cards.build(woodMaterial, { shadows: true })
  group.traverse((o) => { if (o.name.includes('far')) { o.castShadow = false; o.layers.set(0) } })
  return { group, thin: group.thin, dispose: cards.dispose }
}
export function readSow(base64) {
  const b = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)), v = new Int16Array(b.buffer), out = []
  for (let i = 0; i < v.length; i += 3) out.push([v[i] / 100, v[i + 1] / 100, Math.floor(v[i + 2] / 1000), (v[i + 2] % 1000) / 100])
  return out
}
