import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { useCameraMove } from './useCameraMove'

const PLANET_POS = new THREE.Vector3(-8, 0, -6)
const PLANET_R = 26
const BELT_TILT = 0.31
const STAR_POS = new THREE.Vector3(144, 30, -241)
const SUN_DIR = new THREE.Vector3(0.75, 0.35, 0.555).normalize()
const SUN_POS = SUN_DIR.clone().multiplyScalar(520)
const RING_INNER = 33
const RING_OUTER = 62

const OUTPOST_SCALE = 1.6
const OUTPOST_CENTER = new THREE.Vector3(55, 10, -50)
const OUTPOST_RING_R = 7.6
const MS_ORBIT_R = 18.5
const SQUADRON_RX = 112
const SQUADRON_RZ = 104
const SQUADRON_SPEED = 0.045
// V formation: radial offset, vertical lift, trailing arc distance
const SQUADRON_FORMATION = [
  { radial: 0, lift: 0, trail: 0 },
  { radial: -5.5, lift: 1.8, trail: 7.5 },
  { radial: 5.5, lift: 1.8, trail: 7.5 },
  { radial: -10.8, lift: -1.4, trail: 15.5 },
  { radial: 10.8, lift: -1.4, trail: 15.5 }
]
const RAIDER_MIN_R = 128
const RAIDER_MAX_R = 235

// Saturn-like ring bands: inner/outer radius, rock count, size range, flatness
const RING_BANDS = [
  { inner: 33.0, outer: 36.6, count: 400, sMin: 0.22, sMax: 0.62, thick: 0.28 },
  { inner: 37.3, outer: 41.0, count: 350, sMin: 0.26, sMax: 0.75, thick: 0.32 },
  { inner: 41.0, outer: 42.6, count: 30, sMin: 0.2, sMax: 0.5, thick: 0.22 },
  { inner: 42.6, outer: 49.8, count: 650, sMin: 0.3, sMax: 0.95, thick: 0.38 },
  { inner: 50.6, outer: 56.4, count: 430, sMin: 0.38, sMax: 1.15, thick: 0.42 },
  { inner: 57.4, outer: 61.3, count: 170, sMin: 0.42, sMax: 1.45, thick: 0.48 }
]

// ---------- canvas texture helpers ----------

function makeRadialTexture(size, stops) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  for (const [offset, color] of stops) g.addColorStop(offset, color)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  return new THREE.CanvasTexture(canvas)
}

function hash1(n) {
  const s = Math.sin(n) * 43758.5453123
  return s - Math.floor(s)
}

function sstep(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

// Generic weathered metal panel texture: tonal patches, grain, panel lines,
// rivets, scratches, grime streaks, optional hazard stripe + stencil label.
function makePanelTexture({ size = 512, base = '#8e98a3', label = null, labelSub = null, hazard = false }) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')
  ctx.fillStyle = base
  ctx.fillRect(0, 0, size, size)

  for (let i = 0; i < 26; i++) {
    const x = Math.random() * size
    const y = Math.random() * size
    const r = 40 + Math.random() * 130
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, Math.random() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.07)')
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
  for (let i = 0; i < 2600; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.045)'
    ctx.fillRect(Math.random() * size, Math.random() * size, 1 + Math.random() * 2, 1 + Math.random() * 2)
  }

  const vlines = []
  let x = 24 + Math.random() * 40
  while (x < size - 20) { vlines.push(x); x += 48 + Math.random() * 70 }
  const hlines = []
  let y = 24 + Math.random() * 40
  while (y < size - 20) { hlines.push(y); y += 58 + Math.random() * 80 }

  ctx.strokeStyle = 'rgba(18,22,28,0.4)'
  ctx.lineWidth = 2
  for (const vx of vlines) { ctx.beginPath(); ctx.moveTo(vx, 0); ctx.lineTo(vx, size); ctx.stroke() }
  for (const hy of hlines) { ctx.beginPath(); ctx.moveTo(0, hy); ctx.lineTo(size, hy); ctx.stroke() }
  ctx.lineWidth = 1
  ctx.strokeStyle = 'rgba(18,22,28,0.25)'
  vlines.forEach((vx, i) => {
    if (i % 3 === 0) { ctx.beginPath(); ctx.moveTo(vx + 6, 0); ctx.lineTo(vx + 6, size); ctx.stroke() }
  })
  ctx.fillStyle = 'rgba(12,15,19,0.5)'
  vlines.forEach((vx, i) => {
    if (i % 2 === 0) for (let ry = 14; ry < size; ry += 24) { ctx.beginPath(); ctx.arc(vx + 4, ry, 1.3, 0, Math.PI * 2); ctx.fill() }
  })
  hlines.forEach((hy, i) => {
    if (i % 2 === 1) for (let rx = 14; rx < size; rx += 24) { ctx.beginPath(); ctx.arc(rx, hy + 4, 1.3, 0, Math.PI * 2); ctx.fill() }
  })

  for (let i = 0; i < 26; i++) {
    const sx = Math.random() * size
    const sy = Math.random() * size
    const len = 8 + Math.random() * 42
    const ang = Math.random() * Math.PI * 2
    ctx.strokeStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.12)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(sx, sy)
    ctx.lineTo(sx + Math.cos(ang) * len, sy + Math.sin(ang) * len)
    ctx.stroke()
  }
  for (let i = 0; i < 7; i++) {
    const dx = Math.random() * size
    const g = ctx.createLinearGradient(dx, size, dx, size - 70 - Math.random() * 90)
    g.addColorStop(0, 'rgba(28,24,16,0.18)')
    g.addColorStop(1, 'rgba(28,24,16,0)')
    ctx.fillStyle = g
    ctx.fillRect(dx - 5, size - 160, 10, 160)
  }

  if (hazard) {
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, size - 42, 150, 42)
    ctx.clip()
    for (let i = -2; i < 11; i++) {
      ctx.fillStyle = i % 2 ? '#c9a227' : '#23272c'
      ctx.beginPath()
      ctx.moveTo(i * 26, size)
      ctx.lineTo(i * 26 + 26, size)
      ctx.lineTo(i * 26 + 42, size - 42)
      ctx.lineTo(i * 26 + 16, size - 42)
      ctx.closePath()
      ctx.fill()
    }
    ctx.restore()
  }
  if (label) {
    ctx.fillStyle = 'rgba(238,243,248,0.88)'
    ctx.font = `bold ${Math.round(size * 0.11)}px "Courier New", monospace`
    ctx.textBaseline = 'alphabetic'
    ctx.fillText(label, size * 0.06, size * 0.44)
    if (labelSub) {
      ctx.fillStyle = 'rgba(238,243,248,0.55)'
      ctx.font = `${Math.round(size * 0.04)}px "Courier New", monospace`
      ctx.fillText(labelSub, size * 0.062, size * 0.44 + size * 0.06)
    }
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  return tex
}

function makeDecalTexture(main, sub) {
  const w = 256
  const h = 96
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')
  ctx.fillStyle = 'rgba(201,162,39,0.9)'
  ctx.fillRect(10, 14, 6, h - 28)
  ctx.fillStyle = 'rgba(238,242,247,0.92)'
  ctx.font = 'bold 42px "Courier New", monospace'
  ctx.textBaseline = 'alphabetic'
  ctx.fillText(main, 30, 54)
  ctx.fillStyle = 'rgba(220,228,236,0.6)'
  ctx.font = '17px "Courier New", monospace'
  ctx.fillText(sub, 31, 80)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

function makeRockTexture() {
  const size = 256
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#8a7d6c'
  ctx.fillRect(0, 0, size, size)
  for (let i = 0; i < 900; i++) {
    const x = Math.random() * size
    const y = Math.random() * size
    const r = 1 + Math.random() * 7
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(40,32,24,0.10)' : 'rgba(220,210,190,0.08)'
    ctx.beginPath()
    ctx.ellipse(x, y, r, r * (0.5 + Math.random() * 0.7), Math.random() * Math.PI, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.strokeStyle = 'rgba(25,20,15,0.35)'
  ctx.lineWidth = 1
  for (let i = 0; i < 45; i++) {
    let x = Math.random() * size
    let y = Math.random() * size
    ctx.beginPath()
    ctx.moveTo(x, y)
    const steps = 3 + Math.floor(Math.random() * 5)
    for (let s = 0; s < steps; s++) {
      x += (Math.random() - 0.5) * 30
      y += (Math.random() - 0.5) * 30
      ctx.lineTo(x, y)
    }
    ctx.stroke()
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  return tex
}

function makeSolarTexture() {
  const size = 256
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#0c1526'
  ctx.fillRect(0, 0, size, size)
  const cell = 32
  for (let gy = 0; gy < size / cell; gy++) {
    for (let gx = 0; gx < size / cell; gx++) {
      const v = 0.75 + Math.random() * 0.5
      ctx.fillStyle = `rgb(${Math.round(24 * v)}, ${Math.round(40 * v)}, ${Math.round(74 * v)})`
      ctx.fillRect(gx * cell + 2, gy * cell + 2, cell - 4, cell - 4)
    }
  }
  ctx.strokeStyle = '#31415f'
  ctx.lineWidth = 2
  for (let i = 0; i <= size / cell; i++) {
    ctx.beginPath(); ctx.moveTo(i * cell, 0); ctx.lineTo(i * cell, size); ctx.stroke()
    ctx.beginPath(); ctx.moveTo(0, i * cell); ctx.lineTo(size, i * cell); ctx.stroke()
  }
  ctx.strokeStyle = '#4a5568'
  ctx.lineWidth = 8
  ctx.strokeRect(4, 4, size - 8, size - 8)
  const g = ctx.createLinearGradient(0, 0, size, size)
  g.addColorStop(0.3, 'rgba(255,255,255,0)')
  g.addColorStop(0.45, 'rgba(255,255,255,0.09)')
  g.addColorStop(0.55, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

// Banded ring texture. RingGeometry uses planar UVs, so ring radius r maps to
// canvas radius (r / RING_OUTER) * R: we draw concentric bands directly.
function makeRingTexture() {
  const size = 1024
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')
  const R = size / 2
  const g1 = (r, m, w) => Math.exp(-((r - m) * (r - m)) / (2 * w * w))
  const ringlets = [35.1, 36.2, 44.3, 46.1, 47.9, 51.9, 54.6, 58.9]
  const density = (r) => {
    let d =
      g1(r, 34.8, 1.5) * 0.7 +
      g1(r, 39.1, 1.8) * 0.8 +
      g1(r, 46.2, 3.2) * 1.0 +
      g1(r, 53.4, 2.4) * 0.75 +
      g1(r, 59.3, 1.5) * 0.42 +
      0.08
    for (const rm of ringlets) d += g1(r, rm, 0.16) * 0.55
    d *= 1 - 0.88 * g1(r, 41.8, 0.85)
    d *= 1 - 0.7 * g1(r, 56.9, 0.5)
    d *= sstep(33.0, 33.9, r) * (1 - sstep(60.4, 61.9, r))
    return Math.min(1, d)
  }
  for (let px = Math.ceil((RING_INNER / RING_OUTER) * R); px < R - 1; px++) {
    const r = (px / R) * RING_OUTER
    let d = density(r)
    d *= 0.7 + 0.3 * hash1(r * 7.3)
    d *= 0.85 + 0.15 * hash1(r * 23.7 + 5)
    const a = Math.min(0.8, 0.05 + 0.75 * d)
    const tint = 195 + 30 * hash1(r * 3.1 + 11)
    ctx.strokeStyle = `rgba(${Math.round(tint)}, ${Math.round(tint * 0.95)}, ${Math.round(tint * 0.88)}, ${a.toFixed(3)})`
    ctx.beginPath()
    ctx.arc(R, R, px, 0, Math.PI * 2)
    ctx.stroke()
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  return tex
}

function makeSeededRandom(seed) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6D2B79F5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// Wispy nebula sprite: curved spine of soft colour puffs, dark dust lanes, tiny stars.
function makeNebulaTexture(seed, palette) {
  const size = 512
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')
  const rnd = makeSeededRandom(seed)
  const rgb = (col, a) => `rgba(${Math.round(col[0] * 255)},${Math.round(col[1] * 255)},${Math.round(col[2] * 255)},${a})`
  const phase = seed * 0.37

  ctx.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 28; i++) {
    const t = i / 27
    const x = size * (0.16 + 0.68 * t + Math.sin(t * 4.2 + phase) * 0.09)
    const y = size * (0.5 + Math.sin(t * 3.1 + phase * 1.3) * 0.16 + Math.cos(t * 6.4 + phase) * 0.04)
    const r = (42 + Math.sin(t * Math.PI) * 96) * (0.7 + rnd() * 0.55)
    const col = palette[i % palette.length]
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, rgb(col, 0.11 + rnd() * 0.06))
    g.addColorStop(0.45, rgb(col, 0.05))
    g.addColorStop(1, rgb(col, 0))
    ctx.fillStyle = g
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
  for (let i = 0; i < 12; i++) {
    const t = 0.15 + rnd() * 0.7
    const x = size * (0.18 + 0.64 * t + Math.sin(t * 4.2 + phase) * 0.09)
    const y = size * (0.5 + Math.sin(t * 3.1 + phase * 1.3) * 0.16)
    const r = 16 + rnd() * 34
    const col = palette[Math.floor(rnd() * palette.length)]
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, rgb(col, 0.16))
    g.addColorStop(1, rgb(col, 0))
    ctx.fillStyle = g
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }

  ctx.globalCompositeOperation = 'destination-out'
  for (let i = 0; i < 9; i++) {
    const t = 0.2 + rnd() * 0.6
    const x = size * (0.18 + 0.64 * t + Math.sin(t * 4.2 + phase) * 0.09 + (rnd() - 0.5) * 0.08)
    const y = size * (0.5 + Math.sin(t * 3.1 + phase * 1.3) * 0.16 + (rnd() - 0.5) * 0.16)
    const r = 14 + rnd() * 30
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, 'rgba(0,0,0,0.32)')
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }

  ctx.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 80; i++) {
    const x = rnd() * size
    const y = rnd() * size
    const r = 0.5 + rnd() * 1.3
    ctx.fillStyle = `rgba(235,242,255,${(0.25 + rnd() * 0.6).toFixed(3)})`
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

// Outpost landing pad top: plate seams, hazard frame, painted circle/crosshair, scorch marks.
function makeDeckTexture() {
  const size = 512
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')
  const rnd = makeSeededRandom(701)

  ctx.fillStyle = '#4d5661'
  ctx.fillRect(0, 0, size, size)
  for (let i = 0; i < 28; i++) {
    const x = rnd() * size
    const y = rnd() * size
    const r = 40 + rnd() * 100
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, rnd() > 0.5 ? 'rgba(255,255,255,0.055)' : 'rgba(0,0,0,0.09)')
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
  for (let i = 0; i < 1800; i++) {
    ctx.fillStyle = rnd() > 0.5 ? 'rgba(230,238,246,0.035)' : 'rgba(0,0,0,0.05)'
    ctx.fillRect(rnd() * size, rnd() * size, 1 + rnd() * 2, 1 + rnd() * 2)
  }

  // plate seams + rivets
  ctx.strokeStyle = 'rgba(15,19,24,0.55)'
  ctx.lineWidth = 3
  for (let p = 0; p <= size; p += 128) {
    ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, size); ctx.stroke()
    ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(size, p); ctx.stroke()
  }
  ctx.fillStyle = 'rgba(12,15,20,0.6)'
  for (let gy = 0; gy < 4; gy++) {
    for (let gx = 0; gx < 4; gx++) {
      for (const [ox, oy] of [[12, 12], [116, 12], [12, 116], [116, 116]]) {
        ctx.beginPath()
        ctx.arc(gx * 128 + ox, gy * 128 + oy, 2, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  }

  // hazard frame
  const inset = 18
  const band = 18
  ctx.save()
  ctx.beginPath()
  ctx.rect(inset, inset, size - inset * 2, band)
  ctx.rect(inset, size - inset - band, size - inset * 2, band)
  ctx.rect(inset, inset + band, band, size - inset * 2 - band * 2)
  ctx.rect(size - inset - band, inset + band, band, size - inset * 2 - band * 2)
  ctx.clip()
  for (let i = -10; i < 40; i++) {
    ctx.fillStyle = i % 2 ? '#d2aa2e' : '#1e2329'
    ctx.beginPath()
    ctx.moveTo(i * 26, size)
    ctx.lineTo(i * 26 + 26, size)
    ctx.lineTo(i * 26 + 78, 0)
    ctx.lineTo(i * 26 + 52, 0)
    ctx.closePath()
    ctx.fill()
  }
  ctx.restore()

  // landing circle
  const cx = size / 2, cy = size / 2, R = 166
  ctx.strokeStyle = 'rgba(236,240,244,0.82)'
  ctx.lineWidth = 7
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke()
  ctx.strokeStyle = 'rgba(210,170,46,0.9)'
  ctx.lineWidth = 4
  ctx.setLineDash([26, 18])
  ctx.beginPath(); ctx.arc(cx, cy, R - 22, 0, Math.PI * 2); ctx.stroke()
  ctx.setLineDash([])
  ctx.strokeStyle = 'rgba(236,240,244,0.55)'
  ctx.lineWidth = 4
  ctx.beginPath(); ctx.moveTo(cx - 110, cy); ctx.lineTo(cx + 110, cy); ctx.stroke()
  ctx.beginPath(); ctx.moveTo(cx, cy - 110); ctx.lineTo(cx, cy + 110); ctx.stroke()
  ctx.fillStyle = 'rgba(210,170,46,0.9)'
  ctx.beginPath()
  ctx.moveTo(cx, cy - 38); ctx.lineTo(cx + 24, cy); ctx.lineTo(cx, cy + 38); ctx.lineTo(cx - 24, cy)
  ctx.closePath(); ctx.fill()
  ctx.fillStyle = '#1b2026'
  ctx.beginPath()
  ctx.moveTo(cx, cy - 20); ctx.lineTo(cx + 11, cy); ctx.lineTo(cx, cy + 20); ctx.lineTo(cx - 11, cy)
  ctx.closePath(); ctx.fill()

  // stencil labels
  ctx.fillStyle = 'rgba(238,243,248,0.8)'
  ctx.font = 'bold 34px "Courier New", monospace'
  ctx.textAlign = 'center'
  ctx.fillText('K-7  LANDING PAD', cx, size - 58)
  ctx.font = 'bold 22px "Courier New", monospace'
  ctx.fillStyle = 'rgba(238,243,248,0.55)'
  ctx.fillText('TERAN OUTPOST  //  BAY A', cx, 66)

  // scorch + wear
  for (let i = 0; i < 5; i++) {
    const x = cx + (rnd() - 0.5) * R * 1.2
    const y = cy + (rnd() - 0.5) * R * 1.2
    const r = 22 + rnd() * 48
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, 'rgba(16,13,11,0.28)')
    g.addColorStop(1, 'rgba(16,13,11,0)')
    ctx.fillStyle = g
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
  for (let i = 0; i < 24; i++) {
    const x = rnd() * size, y = rnd() * size
    ctx.strokeStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.18)'
    ctx.lineWidth = 1 + rnd()
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (rnd() - 0.5) * 50, y + (rnd() - 0.5) * 26); ctx.stroke()
  }

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  return tex
}

// Lit window strip for the outpost tower (also used as emissive map).
function makeWindowTexture() {
  const w = 256, h = 128
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')
  const rnd = makeSeededRandom(412)
  ctx.fillStyle = '#101821'
  ctx.fillRect(0, 0, w, h)
  ctx.fillStyle = '#2a3440'
  ctx.fillRect(8, 8, w -16, h -16)
  const cw = 34, ch = 42, gapX = 8, gapY = 12
  const startX = 14, startY = 16
  for (let r = 0; r < 2; r++) {
    for (let i = 0; i < 6; i++) {
      const x = startX + i * (cw + gapX)
      const y = startY + r * (ch + gapY)
      const lit = rnd() > 0.28
      const warm = rnd() > 0.45
      ctx.fillStyle = lit ? (warm ? '#ffd28a' : '#a8dcff') : '#0b1118'
      ctx.fillRect(x, y, cw, ch)
      if (lit) {
        ctx.fillStyle = 'rgba(255,255,255,0.45)'
        ctx.fillRect(x + 4, y + 5, cw - 8, 5)
        ctx.fillStyle = 'rgba(0,0,0,0.35)'
        ctx.fillRect(x + cw / 2 - 1, y, 2, ch)
      }
    }
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

// ---------- planet shaders ----------

const PLANET_VERT = /* glsl */ `
varying vec3 vObjDir;
varying vec3 vWorldPos;
varying vec3 vNormalW;
void main() {
  vObjDir = normalize(position);
  vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const PLANET_FRAG = /* glsl */ `
uniform vec3 uSunDir;
varying vec3 vObjDir;
varying vec3 vWorldPos;
varying vec3 vNormalW;
float hash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.1));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float vnoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash(i + vec3(0.0, 0.0, 0.0)), hash(i + vec3(1.0, 0.0, 0.0)), f.x),
        mix(hash(i + vec3(0.0, 1.0, 0.0)), hash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
    mix(mix(hash(i + vec3(0.0, 0.0, 1.0)), hash(i + vec3(1.0, 0.0, 1.0)), f.x),
        mix(hash(i + vec3(0.0, 1.0, 1.0)), hash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y),
    f.z);
}
float fbm(vec3 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 5; i++) {
    v += a * vnoise(p);
    p = p * 2.03 + vec3(11.1);
    a *= 0.5;
  }
  return v;
}
void main() {
  vec3 n = normalize(vObjDir);
  vec3 N = normalize(vNormalW);
  vec3 L = normalize(uSunDir);
  vec3 V = normalize(cameraPosition - vWorldPos);

  float cont = fbm(n * 2.3 + vec3(7.3)) + 0.12 * fbm(n * 4.9 + vec3(1.7));
  float landMask = smoothstep(0.50, 0.57, cont);
  float elev = fbm(n * 5.2 + vec3(3.1));
  float coastal = 1.0 - smoothstep(0.51, 0.62, cont + 0.02);

  vec3 ocean = mix(vec3(0.012, 0.035, 0.075), vec3(0.045, 0.16, 0.18), coastal * 0.9);
  vec3 land = mix(vec3(0.30, 0.145, 0.08), vec3(0.62, 0.38, 0.20), elev);
  float c = fbm(n * 5.5 + vec3(40.7));
  float pit = smoothstep(0.58, 0.68, c);
  float rim = smoothstep(0.53, 0.58, c) * (1.0 - pit);
  land = mix(land, land * 0.52, pit * 0.85);
  land = mix(land, land * 1.35, rim * 0.3);

  float polar = smoothstep(0.80, 0.94, abs(n.y) + 0.05 * (fbm(n * 9.0 + vec3(2.2)) - 0.5));
  vec3 col = mix(ocean, land, landMask);
  col = mix(col, vec3(0.78, 0.84, 0.90), polar * (0.55 + 0.35 * landMask));

  float day = dot(N, L);
  float daySmooth = smoothstep(-0.14, 0.38, day);
  vec3 H = normalize(V + L);
  float spec = pow(max(dot(N, H), 0.0), 64.0);
  col += vec3(0.28, 0.48, 0.72) * spec * (1.0 - landMask) * (1.0 - polar) * daySmooth * 0.85;
  col *= 0.035 + 1.05 * daySmooth;

  float twilight = smoothstep(-0.22, 0.0, day) * (1.0 - smoothstep(0.0, 0.28, day));
  col += vec3(0.55, 0.18, 0.06) * twilight * (0.18 + 0.28 * landMask);

  float night = 1.0 - smoothstep(-0.2, 0.06, day);
  float city = smoothstep(0.62, 0.74, fbm(n * 9.5 + vec3(21.5)));
  float cityNoise = 0.55 + 0.45 * fbm(n * 24.0 + vec3(4.0));
  float coastBias = mix(0.82, 1.15, 1.0 - smoothstep(0.0, 0.7, landMask));
  float lights = city * landMask * night * cityNoise * coastBias * (1.0 - polar);
  col += vec3(1.0, 0.58, 0.24) * lights * 0.95;

  gl_FragColor = vec4(col, 1.0);
}
`

const CLOUD_VERT = /* glsl */ `
varying vec3 vObjDir;
varying vec3 vWorldPos;
varying vec3 vNormalW;
void main() {
  vObjDir = normalize(position);
  vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const CLOUD_FRAG = /* glsl */ `
uniform vec3 uSunDir;
uniform float uTime;
varying vec3 vObjDir;
varying vec3 vWorldPos;
varying vec3 vNormalW;
float hash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.1));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float vnoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash(i + vec3(0.0, 0.0, 0.0)), hash(i + vec3(1.0, 0.0, 0.0)), f.x),
        mix(hash(i + vec3(0.0, 1.0, 0.0)), hash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
    mix(mix(hash(i + vec3(0.0, 0.0, 1.0)), hash(i + vec3(1.0, 0.0, 1.0)), f.x),
        mix(hash(i + vec3(0.0, 1.0, 1.0)), hash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y),
    f.z);
}
float fbm(vec3 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * vnoise(p);
    p = p * 2.06 + vec3(7.7);
    a *= 0.5;
  }
  return v;
}
void main() {
  vec3 n = normalize(vObjDir);
  float c1 = fbm(n * 3.1 + vec3(uTime * 0.6, 2.0, 5.0));
  float c2 = fbm(n * 7.0 + vec3(5.0, uTime * 0.35, 1.0));
  float cloud = smoothstep(0.50, 0.68, c1 + 0.35 * (c2 - 0.5));
  float day = smoothstep(-0.2, 0.35, dot(normalize(vNormalW), normalize(uSunDir)));
  float banding = 0.84 + 0.16 * sin(n.y * 18.0 + c1 * 8.0);
  vec3 cloudCol = mix(vec3(0.24, 0.32, 0.46), vec3(1.0, 0.95, 0.88), day);
  cloudCol *= 0.55 + 0.65 * day * banding;
  float alpha = cloud * (0.10 + 0.62 * day);
  gl_FragColor = vec4(cloudCol, alpha);
}
`

const RIM_VERT = /* glsl */ `
varying vec3 vWorldPos;
varying vec3 vNormalW;
void main() {
  vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const RIM_FRAG = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uPlanetPos;
varying vec3 vWorldPos;
varying vec3 vNormalW;
void main() {
  vec3 V = normalize(cameraPosition - vWorldPos);
  float f = pow(1.0 - abs(dot(V, normalize(vNormalW))), 3.0);
  vec3 fromPlanet = normalize(vWorldPos - uPlanetPos);
  float sunAmt = smoothstep(-0.35, 0.45, dot(fromPlanet, normalize(uSunDir)));
  vec3 dayRim = vec3(1.05, 0.62, 0.30);
  vec3 nightRim = vec3(0.16, 0.28, 0.55);
  vec3 col = mix(nightRim, dayRim, sunAmt);
  gl_FragColor = vec4(col * f * (0.35 + 0.85 * sunAmt), f * 0.9);
}
`

const STAR_VERT = /* glsl */ `
attribute float aSize;
attribute vec3 aColor;
attribute float aPhase;
uniform float uTime;
uniform float uPixelRatio;
varying vec3 vColor;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float tw = 0.8 + 0.2 * sin(uTime * (0.35 + fract(aPhase) * 1.1) + aPhase * 23.0);
  vColor = aColor * tw;
  float dist = max(1.0, -mv.z);
  gl_PointSize = clamp(aSize * uPixelRatio * (620.0 / dist), 1.0 * uPixelRatio, 10.0 * uPixelRatio);
}
`

const STAR_FRAG = /* glsl */ `
varying vec3 vColor;
void main() {
  vec2 p = gl_PointCoord - 0.5;
  float d = length(p);
  if (d > 0.5) discard;
  float core = smoothstep(0.5, 0.0, d);
  float glow = pow(core, 4.0);
  float halo = pow(core, 1.6) * 0.25;
  gl_FragColor = vec4(vColor * (glow * 1.9 + halo), 1.0);
}
`

const TRAIL_VERT = /* glsl */ `
attribute vec3 aColor;
attribute float aSize;
attribute float aAlpha;
uniform float uScale;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(aSize * uScale / max(1.0, -mv.z), 1.0, 56.0);
  vColor = aColor;
  vAlpha = aAlpha;
}
`

const TRAIL_FRAG = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec2 p = gl_PointCoord - 0.5;
  float d = length(p);
  if (d > 0.5) discard;
  float core = smoothstep(0.5, 0.0, d);
  float a = pow(core, 1.8);
  float hot = smoothstep(0.2, 0.0, d);
  gl_FragColor = vec4(vColor * (a * 1.35 + hot * 0.7) * vAlpha, 1.0);
}
`

// ---------- rock geometry ----------

function makeRockGeometry(seed) {
  const geo = new THREE.IcosahedronGeometry(1, 1)
  const pos = geo.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    const z = pos.getZ(i)
    const bump = 0.35 * Math.sin(x * 3.1 + seed) * Math.cos(z * 2.7 + seed * 1.3)
      + 0.2 * Math.sin(y * 4.3 + seed * 2.1)
    const s = 1 + bump * 0.5
    pos.setXYZ(i, x * s, y * s, z * s)
  }
  geo.computeVertexNormals()
  return geo
}

// ---------- dropship ----------

function roundedRectShape(w, h, r) {
  const s = new THREE.Shape()
  const x = -w / 2
  const y = -h / 2
  s.moveTo(x + r, y)
  s.lineTo(x + w - r, y)
  s.quadraticCurveTo(x + w, y, x + w, y + r)
  s.lineTo(x + w, y + h - r)
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  s.lineTo(x + r, y + h)
  s.quadraticCurveTo(x, y + h, x, y + h - r)
  s.lineTo(x, y + r)
  s.quadraticCurveTo(x, y, x + r, y)
  return s
}

function wingShape(mirror) {
  const s = new THREE.Shape()
  const X = (v) => (mirror ? -v : v)
  s.moveTo(X(0.5), 0.35)
  s.lineTo(X(1.95), 0.12)
  s.quadraticCurveTo(X(2.08), 0.0, X(1.98), -0.2)
  s.lineTo(X(0.5), -0.45)
  s.closePath()
  return s
}

function finShape() {
  const s = new THREE.Shape()
  s.moveTo(0.45, 0)
  s.lineTo(-0.3, 0.85)
  s.lineTo(-0.85, 0.85)
  s.lineTo(-0.85, 0)
  s.closePath()
  return s
}

// Shared geometry + base materials, built once and reused by all ships.
function makeShipKit(track) {
  const fusTex = makePanelTexture({ base: '#8e98a3', label: 'TC-77', labelSub: 'TERAN COAST GUARD' })
  const noseTex = makePanelTexture({ base: '#d9dee5', hazard: true })
  const decalTex = makeDecalTexture('TC-77', 'K-7 FLOTILLA')
  track.push(fusTex, noseTex, decalTex)

  const mats = {
    hull: new THREE.MeshStandardMaterial({ map: fusTex, bumpMap: fusTex, bumpScale: 0.02, roughness: 0.55, metalness: 0.55 }),
    nose: new THREE.MeshStandardMaterial({ map: noseTex, bumpMap: noseTex, bumpScale: 0.012, roughness: 0.5, metalness: 0.35 }),
    red: new THREE.MeshStandardMaterial({ color: 0xb03434, roughness: 0.5, metalness: 0.4 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x2c343d, roughness: 0.65, metalness: 0.5 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x8fd0f0, roughness: 0.12, metalness: 0.7, emissive: 0x1c4a5e, emissiveIntensity: 0.6 }),
    tire: new THREE.MeshStandardMaterial({ color: 0x1e2329, roughness: 0.9, metalness: 0.1 }),
    hub: new THREE.MeshStandardMaterial({ color: 0x98a4b0, roughness: 0.4, metalness: 0.7 }),
    navRed: new THREE.MeshStandardMaterial({ color: 0x330a08, emissive: 0xff3322, emissiveIntensity: 2.2 }),
    navGreen: new THREE.MeshStandardMaterial({ color: 0x0a3315, emissive: 0x33ff66, emissiveIntensity: 2.2 }),
    navCyan: new THREE.MeshStandardMaterial({ color: 0x0a2a30, emissive: 0x66e0ff, emissiveIntensity: 1.4 }),
    landingLight: new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xfff2cc, emissiveIntensity: 1.6 }),
    decal: new THREE.MeshBasicMaterial({ map: decalTex, transparent: true, depthWrite: false })
  }

  const geos = {}
  geos.fuselage = (() => {
    const geo = new THREE.ExtrudeGeometry(roundedRectShape(1.2, 0.72, 0.18), {
      depth: 2.2, bevelEnabled: true, bevelThickness: 0.2, bevelSize: 0.13, bevelSegments: 3, curveSegments: 6
    })
    geo.translate(0, 0, -1.1)
    return geo
  })()
  geos.nose = new THREE.SphereGeometry(0.55, 20, 14)
  geos.nose.scale(1, 0.62, 1.55)
  geos.spinner = new THREE.ConeGeometry(0.09, 0.34, 10)
  geos.spinner.rotateX(Math.PI / 2)
  geos.canopy = new THREE.SphereGeometry(0.34, 16, 12)
  geos.canopy.scale(1, 0.5, 1.25)
  geos.wingR = (() => {
    const geo = new THREE.ExtrudeGeometry(wingShape(false), { depth: 0.045, bevelEnabled: true, bevelThickness: 0.018, bevelSize: 0.02, bevelSegments: 2, curveSegments: 4 })
    geo.rotateX(Math.PI / 2)
    return geo
  })()
  geos.wingL = (() => {
    const geo = new THREE.ExtrudeGeometry(wingShape(true), { depth: 0.045, bevelEnabled: true, bevelThickness: 0.018, bevelSize: 0.02, bevelSegments: 2, curveSegments: 4 })
    geo.rotateX(Math.PI / 2)
    return geo
  })()
  geos.nacelle = new THREE.CylinderGeometry(0.26, 0.3, 1.2, 14)
  geos.nacelle.rotateX(Math.PI / 2)
  geos.nozzle = new THREE.CylinderGeometry(0.3, 0.21, 0.16, 14)
  geos.nozzle.rotateX(Math.PI / 2)
  geos.nozzleGlow = new THREE.CylinderGeometry(0.19, 0.19, 0.05, 12)
  geos.nozzleGlow.rotateX(Math.PI / 2)
  geos.flame = new THREE.ConeGeometry(0.16, 0.95, 10)
  geos.flame.rotateX(-Math.PI / 2)
  geos.flame.translate(0, 0, -0.475)
  geos.wheel = new THREE.CylinderGeometry(0.085, 0.085, 0.055, 12)
  geos.wheel.rotateZ(Math.PI / 2)
  geos.wheelBig = new THREE.CylinderGeometry(0.1, 0.1, 0.05, 12)
  geos.wheelBig.rotateZ(Math.PI / 2)
  geos.hub = new THREE.CylinderGeometry(0.045, 0.045, 0.06, 8)
  geos.hub.rotateZ(Math.PI / 2)
  geos.fin = (() => {
    const geo = new THREE.ExtrudeGeometry(finShape(), { depth: 0.05, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.02, bevelSegments: 2, curveSegments: 4 })
    geo.rotateY(-Math.PI / 2)
    return geo
  })()
  geos.decalPlane = new THREE.PlaneGeometry(0.82, 0.3)
  geos.gunBarrel = new THREE.CylinderGeometry(0.05, 0.068, 0.85, 10)
  geos.gunBarrel.rotateX(Math.PI / 2)
  geos.gunTip = new THREE.CylinderGeometry(0.08, 0.08, 0.16, 10)
  geos.gunTip.rotateX(Math.PI / 2)
  return { mats, geos }
}

function makeDropship(kit) {
  const { mats, geos } = kit
  const g = new THREE.Group()
  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat)
    m.position.set(x, y, z)
    if (rx) m.rotation.x = rx
    if (ry) m.rotation.y = ry
    if (rz) m.rotation.z = rz
    g.add(m)
    return m
  }

  const engineMat = new THREE.MeshStandardMaterial({ color: 0x223038, emissive: 0x66eaff, emissiveIntensity: 1.2, roughness: 0.4 })
  const flameMat = new THREE.MeshBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false })
  const beaconMat = new THREE.MeshStandardMaterial({ color: 0x330806, emissive: 0xff2211, emissiveIntensity: 2 })
  const flames = []

  add(geos.fuselage, mats.hull)
  add(geos.nose, mats.nose, 0, -0.03, 1.15)
  add(geos.spinner, mats.dark, 0, -0.03, 2.06)
  add(geos.canopy, mats.glass, 0, 0.34, 0.95)
  add(new THREE.BoxGeometry(0.66, 0.028, 0.05), mats.dark, 0, 0.475, 0.95)
  add(new THREE.BoxGeometry(0.05, 0.028, 0.72), mats.dark, 0, 0.475, 0.95)
  add(new THREE.BoxGeometry(0.5, 0.055, 0.14), mats.dark, 0, 0.3, 1.32)

  add(geos.wingR, mats.hull, 0, 0.09, 0.05)
  add(geos.wingL, mats.hull, 0, 0.09, 0.05)
  add(new THREE.BoxGeometry(0.5, 0.13, 0.95), mats.hull, 0.55, -0.07, 0.05)
  add(new THREE.BoxGeometry(0.5, 0.13, 0.95), mats.hull, -0.55, -0.07, 0.05)
  add(new THREE.BoxGeometry(0.26, 0.1, 0.5), mats.red, 1.84, 0.05, -0.02)
  add(new THREE.BoxGeometry(0.26, 0.1, 0.5), mats.red, -1.84, 0.05, -0.02)
  add(new THREE.SphereGeometry(0.045, 8, 8), mats.navRed, -1.97, 0.1, -0.02)
  add(new THREE.SphereGeometry(0.045, 8, 8), mats.navGreen, 1.97, 0.1, -0.02)

  for (const sx of [-1, 1]) {
    const x = sx * 1.0
    add(geos.nacelle, mats.hull, x, 0.02, -0.75)
    add(new THREE.BoxGeometry(0.32, 0.1, 0.42), mats.dark, x, 0.3, -0.62)
    add(new THREE.BoxGeometry(0.36, 0.14, 0.5), mats.hull, x * 0.72, -0.02, -0.55)
    add(geos.nozzle, mats.dark, x, 0.02, -1.38)
    add(geos.nozzleGlow, engineMat, x, 0.02, -1.47)
    const flame = add(geos.flame, flameMat, x, 0.02, -1.5)
    flames.push(flame)
  }

  add(geos.fin, mats.hull, 0.028, 0.3, -0.75)
  add(new THREE.BoxGeometry(1.5, 0.045, 0.34), mats.hull, 0, 1.06, -1.32)
  add(new THREE.BoxGeometry(0.2, 0.06, 0.36), mats.red, 0.68, 1.06, -1.32)
  add(new THREE.BoxGeometry(0.2, 0.06, 0.36), mats.red, -0.68, 1.06, -1.32)
  add(new THREE.SphereGeometry(0.05, 8, 8), beaconMat, 0, 1.2, -1.45)

  add(new THREE.CylinderGeometry(0.03, 0.03, 0.34, 8), mats.dark, 0, -0.5, 1.0)
  add(geos.wheel, mats.tire, 0.06, -0.66, 1.0)
  add(geos.wheel, mats.tire, -0.06, -0.66, 1.0)
  add(geos.hub, mats.hub, 0.095, -0.66, 1.0)
  add(geos.hub, mats.hub, -0.095, -0.66, 1.0)
  for (const sx of [-1, 1]) {
    add(new THREE.BoxGeometry(0.07, 0.38, 0.09), mats.dark, sx * 0.85, -0.44, 0.15)
    add(geos.wheelBig, mats.tire, sx * 0.85, -0.64, 0.22)
    add(geos.wheelBig, mats.tire, sx * 0.85, -0.64, 0.08)
  }

  for (let i = 0; i < 3; i++) {
    add(new THREE.BoxGeometry(0.015, 0.09, 0.22), mats.dark, 0.608, -0.1, -0.7 - i * 0.16)
    add(new THREE.BoxGeometry(0.015, 0.09, 0.22), mats.dark, -0.608, -0.1, -0.7 - i * 0.16)
  }
  add(new THREE.CylinderGeometry(0.015, 0.015, 0.26, 6), mats.dark, 0, 0.47, -0.35)
  add(new THREE.SphereGeometry(0.032, 8, 8), mats.navCyan, 0, 0.61, -0.35)
  add(new THREE.SphereGeometry(0.04, 8, 8), mats.landingLight, 0, -0.37, 1.5)
  add(new THREE.BoxGeometry(1.22, 0.09, 0.5), mats.red, 0, 0.31, -0.55)

  add(geos.decalPlane, mats.decal, 0.612, 0.05, 0.32, 0, Math.PI / 2, 0)
  add(geos.decalPlane, mats.decal, -0.612, 0.05, 0.32, 0, -Math.PI / 2, 0)

  // wingtip cannons + muzzle anchors (used by the outpost defence fire control)
  const muzzles = []
  const nozzles = []
  for (const sx of [-1, 1]) {
    const gx = sx * 1.48
    add(new THREE.BoxGeometry(0.16, 0.11, 0.38), mats.dark, gx, -0.14, 0.18)
    add(geos.gunBarrel, mats.dark, gx, -0.14, 0.32, 0, 0, 0)
    add(geos.gunTip, mats.red, gx, -0.14, 0.79)
    const muzzle = new THREE.Object3D()
    muzzle.position.set(gx, -0.14, 0.9)
    g.add(muzzle)
    muzzles.push(muzzle)
    const nozzle = new THREE.Object3D()
    nozzle.position.set(sx * 1.0, 0.02, -1.58)
    g.add(nozzle)
    nozzles.push(nozzle)
  }

  g.scale.setScalar(2.2)
  return { group: g, engineMat, flameMat, flames, beaconMat, muzzles, nozzles }
}

// ---------- alien raiders (dropship gun targets) ----------

function skiffHullShape() {
  const s = new THREE.Shape()
  s.moveTo(0, 1.5)
  s.lineTo(0.55, 0.45)
  s.lineTo(1.75, -0.1)
  s.lineTo(1.1, -0.8)
  s.lineTo(0.45, -0.5)
  s.lineTo(0, -1.0)
  s.lineTo(-0.45, -0.5)
  s.lineTo(-1.1, -0.8)
  s.lineTo(-1.75, -0.1)
  s.lineTo(-0.55, 0.45)
  s.closePath()
  return s
}

function skiffFinShape() {
  const s = new THREE.Shape()
  s.moveTo(0, 0)
  s.lineTo(-0.15, 0.9)
  s.lineTo(-0.75, 0.9)
  s.lineTo(-0.55, 0)
  s.closePath()
  return s
}

function bladeShape() {
  const s = new THREE.Shape()
  s.moveTo(0, 0.1)
  s.lineTo(0.9, 0.03)
  s.lineTo(1.15, 0)
  s.lineTo(0.9, -0.03)
  s.lineTo(0, -0.1)
  s.closePath()
  return s
}

function makeRaiderKit(track) {
  const hullATex = makePanelTexture({ base: '#9b8299', label: 'KRAV', labelSub: 'VOID HIVE', hazard: true })
  const hullBTex = makePanelTexture({ base: '#8d7390', label: 'VOID' })
  track.push(hullATex, hullBTex)
  const matsA = {
    hull: new THREE.MeshStandardMaterial({ map: hullATex, bumpMap: hullATex, bumpScale: 0.02, roughness: 0.45, metalness: 0.55, emissive: 0x4a3a4a, emissiveIntensity: 0.45 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x4a3d4d, roughness: 0.6, metalness: 0.5 }),
    accent: new THREE.MeshStandardMaterial({ color: 0x3a1c12, emissive: 0xff7a3a, emissiveIntensity: 2.0, roughness: 0.4 }),
    glass: new THREE.MeshStandardMaterial({ color: 0xffc898, roughness: 0.15, metalness: 0.6, emissive: 0x884422, emissiveIntensity: 0.8 }),
    beacon: null
  }
  const matsB = {
    hull: new THREE.MeshStandardMaterial({ map: hullBTex, bumpMap: hullBTex, bumpScale: 0.02, roughness: 0.45, metalness: 0.55, emissive: 0x46364a, emissiveIntensity: 0.45 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x423748, roughness: 0.6, metalness: 0.5 }),
    accent: new THREE.MeshStandardMaterial({ color: 0x3a1c12, emissive: 0xff9944, emissiveIntensity: 2.2, roughness: 0.4 }),
    eye: new THREE.MeshStandardMaterial({ color: 0x441008, emissive: 0xff5533, emissiveIntensity: 2.8 })
  }
  return { matsA, matsB }
}

function makeRaider(type, kit) {
  const g = new THREE.Group()
  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat)
    m.position.set(x, y, z)
    if (rx) m.rotation.x = rx
    if (ry) m.rotation.y = ry
    if (rz) m.rotation.z = rz
    g.add(m)
    return m
  }
  const flames = []
  const engineMat = new THREE.MeshStandardMaterial({ color: 0x30180f, emissive: 0xff8844, emissiveIntensity: 1.3, roughness: 0.4 })
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xffc088, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false })
  let beaconMat = null
  let hullMat = null

  if (type === 'skiff') {
    const { dark, accent, glass } = kit.matsA
    const hull = kit.matsA.hull.clone()
    hullMat = hull
    beaconMat = new THREE.MeshStandardMaterial({ color: 0x330806, emissive: 0xff3322, emissiveIntensity: 2 })
    // angular dart hull (built +Z forward)
    const hullGeo = new THREE.ExtrudeGeometry(skiffHullShape(), {
      depth: 0.85, bevelEnabled: true, bevelThickness: 0.16, bevelSize: 0.12, bevelSegments: 5, curveSegments: 4
    })
    hullGeo.rotateX(Math.PI / 2)
    hullGeo.translate(0, 0.4, -0.425)
    add(hullGeo, hull, 0, 0, 0)
    // armor pods (faceted icosahedra) for a bio-mechanical silhouette
    const podGeo = new THREE.IcosahedronGeometry(0.24, 2)
    add(podGeo, dark, 0.62, 0.16, 0.35)
    add(podGeo, dark, -0.62, 0.16, 0.35)
    add(podGeo, dark, 0.3, 0.1, -0.75)
    add(podGeo, dark, -0.3, 0.1, -0.75)
    // angular nose spike + tip
    const spikeGeo = new THREE.ConeGeometry(0.34, 0.9, 6)
    spikeGeo.rotateX(Math.PI / 2)
    add(spikeGeo, hull, 0, 0.05, 1.55)
    add(new THREE.SphereGeometry(0.1, 10, 8), dark, 0, 0.05, 2.0)
    // glass canopy dome
    const canopyGeo = new THREE.SphereGeometry(0.3, 20, 16)
    canopyGeo.scale(1.1, 0.55, 1.3)
    add(canopyGeo, glass, 0, 0.38, 0.45)
    add(new THREE.BoxGeometry(0.7, 0.03, 0.5), dark, 0, 0.52, 0.45)
    // dorsal spine fin
    const finGeo = new THREE.ExtrudeGeometry(skiffFinShape(), {
      depth: 0.06, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2, curveSegments: 4
    })
    finGeo.rotateY(-Math.PI / 2)
    add(finGeo, hull, 0, 0.5, -0.4, 0, 0, 0)
    add(new THREE.BoxGeometry(0.05, 0.05, 0.5), accent, 0, 1.32, -0.62)
    // twin swept side fins
    for (const sx of [-1, 1]) {
      const sideGeo = new THREE.ExtrudeGeometry(skiffFinShape(), {
        depth: 0.05, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 2, curveSegments: 4
      })
      sideGeo.rotateY(-Math.PI / 2)
      sideGeo.rotateZ(Math.PI / 2)
      sideGeo.rotateX(sx * 0.25)
      add(sideGeo, hull, sx * 0.75, -0.18, -0.45)
      // wingtip gun
      const gunGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.7, 8)
      gunGeo.rotateX(Math.PI / 2)
      add(gunGeo, dark, sx * 1.42, -0.05, 0.3)
      add(new THREE.CylinderGeometry(0.02, 0.02, 0.12, 6).rotateX(Math.PI / 2), accent, sx * 1.42, -0.05, 0.68)
    }
    // twin hex engines with halo rings
    for (const sx of [-1, 1]) {
      const nacGeo = new THREE.CylinderGeometry(0.34, 0.44, 1.25, 6)
      nacGeo.rotateX(Math.PI / 2)
      add(nacGeo, hull, sx * 1.05, 0.05, -0.6)
      add(new THREE.TorusGeometry(0.4, 0.05, 8, 20), dark, sx * 1.05, 0.05, -0.05)
      const nozGeo = new THREE.CylinderGeometry(0.44, 0.3, 0.3, 6)
      nozGeo.rotateX(Math.PI / 2)
      add(nozGeo, dark, sx * 1.05, 0.05, -1.28)
      const glowGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.08, 8)
      glowGeo.rotateX(Math.PI / 2)
      add(glowGeo, engineMat, sx * 1.05, 0.05, -1.44)
      const flameGeo = new THREE.ConeGeometry(0.2, 1.0, 8)
      flameGeo.rotateX(-Math.PI / 2)
      flameGeo.translate(0, 0, -0.5)
      flames.push(add(flameGeo, flameMat, sx * 1.05, 0.05, -1.48))
    }
    // glowing edge strips
    add(new THREE.BoxGeometry(1.0, 0.02, 0.06), accent, 0.62, 0.1, -0.15, 0, 0, 0.1)
    add(new THREE.BoxGeometry(1.0, 0.02, 0.06), accent, -0.62, 0.1, -0.15, 0, 0, -0.1)
    add(new THREE.BoxGeometry(0.05, 0.05, 0.7), accent, 0, -0.35, -0.55)
    // sensor mast + dish
    add(new THREE.CylinderGeometry(0.018, 0.018, 0.5, 6), dark, 0, 0.78, -0.3)
    const dishGeo = new THREE.SphereGeometry(0.2, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2)
    dishGeo.rotateX(-Math.PI / 2)
    add(dishGeo, hull, 0, 1.02, -0.3)
    add(new THREE.SphereGeometry(0.045, 10, 8), beaconMat, 0, 1.42, -0.62)
    g.scale.setScalar(1.7)
  } else {
    const { dark, accent, eye } = kit.matsB
    const hull = kit.matsB.hull.clone()
    hullMat = hull
    // faceted core + armor pods
    add(new THREE.IcosahedronGeometry(0.5, 3), hull, 0, 0, 0)
    add(new THREE.IcosahedronGeometry(0.34, 1), dark, 0, 0.02, 0.28)
    add(new THREE.IcosahedronGeometry(0.2, 2), dark, 0.42, 0.2, -0.2)
    add(new THREE.IcosahedronGeometry(0.2, 2), dark, -0.42, -0.16, -0.25)
    // halo rings
    const ring1 = new THREE.TorusGeometry(0.85, 0.09, 12, 36)
    ring1.rotateX(Math.PI / 2)
    const ring1M = add(ring1, dark, 0, 0, 0, 0, 0, 0.15)
    ring1M.rotation.x = 0.12
    const ring2 = new THREE.TorusGeometry(0.62, 0.05, 12, 32)
    ring2.rotateY(Math.PI / 2)
    add(ring2, hull, 0, 0, 0, 0, 0, -0.2)
    // forward stinger
    const stingGeo = new THREE.ConeGeometry(0.13, 1.0, 14)
    stingGeo.rotateX(Math.PI / 2)
    add(stingGeo, hull, 0, 0, 0.95)
    add(new THREE.BoxGeometry(0.03, 0.03, 0.9), accent, 0.1, 0.05, 0.75)
    add(new THREE.BoxGeometry(0.03, 0.03, 0.9), accent, -0.1, 0.05, 0.75)
    // single tracker eye
    const eyeGeo = new THREE.SphereGeometry(0.11, 16, 12)
    add(eyeGeo, eye, 0, 0.12, 0.62)
    // three rear spikes (faceted cones tilted back-out)
    const spikeGeo = new THREE.ConeGeometry(0.09, 0.7, 10)
    const spikeDir = new THREE.Vector3()
    const Y_AXIS = new THREE.Vector3(0, 1, 0)
    for (let i = 0; i < 3; i++) {
      const phi = i * (Math.PI * 2 / 3)
      spikeDir.set(Math.sin(phi) * 0.62, -0.3, Math.cos(phi) * 0.62).normalize()
      const sp = add(spikeGeo, dark, Math.sin(phi) * 0.45, -0.12, Math.cos(phi) * 0.45)
      sp.quaternion.setFromUnitVectors(Y_AXIS, spikeDir)
    }
    // four swept blades
    const bladeGeo = new THREE.ExtrudeGeometry(bladeShape(), {
      depth: 0.03, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 2, curveSegments: 4
    })
    bladeGeo.rotateX(Math.PI / 2)
    for (const s of [1, -1]) {
      for (const yOff of [0.14, -0.14]) {
        const b = add(bladeGeo, hull, s * 0.3, yOff, 0.1)
        b.rotation.y = s * (Math.PI / 2 - 0.5)
        if (yOff < 0) b.rotation.z = 0.25
        else b.rotation.z = -0.25
      }
    }
    // twin pods with thrusters
    for (const sx of [-1, 1]) {
      const podGeo = new THREE.CylinderGeometry(0.16, 0.2, 0.5, 8)
      podGeo.rotateX(Math.PI / 2)
      add(podGeo, hull, sx * 0.55, -0.15, -0.35)
      const glowGeo = new THREE.CylinderGeometry(0.1, 0.1, 0.06, 10)
      glowGeo.rotateX(Math.PI / 2)
      add(glowGeo, engineMat, sx * 0.55, -0.15, -0.62)
      const flameGeo = new THREE.ConeGeometry(0.09, 0.55, 10)
      flameGeo.rotateX(-Math.PI / 2)
      flameGeo.translate(0, 0, -0.28)
      flames.push(add(flameGeo, flameMat, sx * 0.55, -0.15, -0.65))
    }
    g.scale.setScalar(1.15)
  }
  return { group: g, engineMat, flameMat, flames, beaconMat, hullMat, hullEmissiveBase: hullMat.emissiveIntensity }
}

// ---------- mobile suit (MS-01, outpost hover guard) ----------

function finBladeShape() {
  const s = new THREE.Shape()
  s.moveTo(0, 0)
  s.lineTo(0.5, 0.075)
  s.lineTo(0.62, 0)
  s.lineTo(0.5, -0.075)
  s.closePath()
  return s
}

// centered rounded armor plate, front facing +Z
function plateGeo(w, h, r, depth) {
  const g = new THREE.ExtrudeGeometry(roundedRectShape(w, h, r), {
    depth, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.035, bevelSegments: 4, curveSegments: 6
  })
  g.translate(0, 0, -depth / 2)
  return g
}

function makeMobileSuit(track) {
  const whiteTex = makePanelTexture({ base: '#eef1f5', label: 'MS-01', labelSub: 'TERAN ARMADA' })
  const blueTex = makePanelTexture({ base: '#3d5f92', hazard: true })
  const redTex = makePanelTexture({ base: '#a03636' })
  const yellowTex = makePanelTexture({ base: '#c9992e' })
  track.push(whiteTex, blueTex, redTex, yellowTex)

  const white = new THREE.MeshStandardMaterial({ map: whiteTex, bumpMap: whiteTex, bumpScale: 0.015, roughness: 0.4, metalness: 0.5 })
  const blue = new THREE.MeshStandardMaterial({ map: blueTex, bumpMap: blueTex, bumpScale: 0.015, roughness: 0.4, metalness: 0.5 })
  const red = new THREE.MeshStandardMaterial({ map: redTex, bumpMap: redTex, bumpScale: 0.015, roughness: 0.45, metalness: 0.45 })
  const yellow = new THREE.MeshStandardMaterial({ map: yellowTex, bumpMap: yellowTex, bumpScale: 0.012, roughness: 0.42, metalness: 0.5 })
  const joint = new THREE.MeshStandardMaterial({ color: 0x46505e, roughness: 0.55, metalness: 0.6 })
  const face = new THREE.MeshStandardMaterial({ color: 0xe8c86a, roughness: 0.35, metalness: 0.65 })
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x0a2a30, emissive: 0x9fe8ff, emissiveIntensity: 2.2 })
  const ventMat = new THREE.MeshStandardMaterial({ color: 0x3a0f0f, emissive: 0xff5544, emissiveIntensity: 1.2 })
  const glowCyan = new THREE.MeshStandardMaterial({ color: 0x0a2a30, emissive: 0x55e0ff, emissiveIntensity: 1.6 })
  const beamGlow = new THREE.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false })
  const flameMat = new THREE.MeshBasicMaterial({ color: 0x9fdcff, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false })

  const g = new THREE.Group()
  const flames = []
  function add(parent, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
    const m = new THREE.Mesh(geo, mat)
    m.position.set(x, y, z)
    if (rx) m.rotation.x = rx
    if (ry) m.rotation.y = ry
    if (rz) m.rotation.z = rz
    parent.add(m)
    return m
  }

  // ---- legs (running stride: front leg reaching, back leg folded) ----
  function buildLeg(sx, stride, kneeBend) {
    const leg = new THREE.Group()
    leg.position.set(sx * 0.38, 2.9, 0)
    leg.rotation.x = stride
    const hipGeo = new THREE.CylinderGeometry(0.17, 0.17, 0.15, 18)
    hipGeo.rotateZ(Math.PI / 2)
    add(leg, hipGeo, joint, 0, 0, 0)
    add(leg, plateGeo(0.46, 1.0, 0.14, 0.12), blue, 0, -0.5, 0.14)
    add(leg, plateGeo(0.34, 0.85, 0.1, 0.1), blue, sx * 0.2, -0.5, 0, 0, Math.PI / 2, 0)
    add(leg, plateGeo(0.38, 0.7, 0.1, 0.09), blue, 0, -0.5, -0.14)
    add(leg, new THREE.BoxGeometry(0.06, 0.62, 0.05), yellow, sx * 0.17, -0.5, 0.21)
    add(leg, new THREE.SphereGeometry(0.16, 24, 18), joint, 0, -1.05, 0.03)
    // lower leg folds at the knee (heel toward the back)
    const shin = new THREE.Group()
    shin.position.set(0, -1.05, 0.03)
    shin.rotation.x = kneeBend
    add(shin, plateGeo(0.24, 0.34, 0.06, 0.08), white, 0, 0.05, 0.13)
    add(shin, plateGeo(0.38, 0.95, 0.1, 0.12), blue, 0, -0.57, 0.09)
    add(shin, plateGeo(0.22, 0.55, 0.06, 0.07), white, 0, -0.5, -0.17)
    add(shin, new THREE.BoxGeometry(0.04, 0.5, 0.04), red, 0, -0.5, -0.22)
    add(shin, new THREE.CylinderGeometry(0.09, 0.11, 0.16, 14), joint, 0, -1.13, 0)
    add(shin, plateGeo(0.42, 0.3, 0.09, 0.64), red, 0, -1.57, 0.02)
    add(shin, plateGeo(0.34, 0.18, 0.06, 0.3), red, 0, -1.65, 0.29)
    add(shin, plateGeo(0.4, 0.2, 0.06, 0.12), white, 0, -1.37, 0.08)
    add(shin, new THREE.BoxGeometry(0.3, 0.05, 0.5), yellow, 0, -1.45, 0.02)
    leg.add(shin)
    g.add(leg)
    return leg
  }
  buildLeg(1, -0.55, 0.5)   // front leg: reaching forward
  buildLeg(-1, 0.45, 0.95)  // back leg: trailing, heel up

  // ---- torso: leans forward for the running posture (pivot at the waist) ----
  const TORSO_TILT = 0.26
  const torso = new THREE.Group()
  torso.position.set(0, 3.3, 0)
  torso.rotation.x = TORSO_TILT
  g.add(torso)

  // waist / pelvis
  add(torso, plateGeo(0.72, 0.42, 0.1, 0.18), white, 0, -0.12, 0)
  add(torso, plateGeo(0.5, 0.2, 0.06, 0.1), blue, 0, -0.3, 0.16, 0.45)
  for (const sx of [-1, 1]) {
    add(torso, plateGeo(0.18, 0.26, 0.05, 0.06), red, sx * 0.2, -0.34, 0.14, 0.6)
    add(torso, new THREE.BoxGeometry(0.08, 0.14, 0.06), yellow, sx * 0.34, -0.2, 0.1)
  }

  // chest
  add(torso, plateGeo(0.44, 0.8, 0.12, 0.16), white, -0.25, 0.75, 0.16, 0, -0.06, 0)
  add(torso, plateGeo(0.44, 0.8, 0.12, 0.16), white, 0.25, 0.75, 0.16, 0, 0.06, 0)
  add(torso, plateGeo(0.14, 0.6, 0.04, 0.06), yellow, 0, 0.75, 0.27)
  // signature round chest vents
  for (const sx of [-1, 1]) {
    add(torso, new THREE.TorusGeometry(0.15, 0.05, 12, 28), white, sx * 0.25, 0.98, 0.28)
    const ventDisc = new THREE.CylinderGeometry(0.115, 0.115, 0.03, 20)
    ventDisc.rotateX(Math.PI / 2)
    add(torso, ventDisc, ventMat, sx * 0.25, 0.98, 0.27)
  }
  // side intakes
  for (const sx of [-1, 1]) {
    const intakeGeo = new THREE.CylinderGeometry(0.13, 0.13, 0.08, 18)
    intakeGeo.rotateZ(Math.PI / 2)
    add(torso, intakeGeo, joint, sx * 0.5, 0.6, 0.1)
    const intakeCore = new THREE.CylinderGeometry(0.08, 0.08, 0.1, 16)
    intakeCore.rotateZ(Math.PI / 2)
    add(torso, intakeCore, glowCyan, sx * 0.52, 0.6, 0.1)
  }
  add(torso, plateGeo(0.34, 0.4, 0.08, 0.12), white, 0, 0.32, 0.12)
  add(torso, new THREE.BoxGeometry(0.26, 0.03, 0.04), joint, 0, 0.38, 0.19)
  add(torso, new THREE.BoxGeometry(0.26, 0.03, 0.04), joint, 0, 0.3, 0.19)
  add(torso, new THREE.BoxGeometry(0.26, 0.03, 0.04), joint, 0, 0.22, 0.19)
  // backplate + backpack with quad thrusters
  add(torso, plateGeo(0.74, 0.9, 0.12, 0.12), white, 0, 0.75, -0.17)
  add(torso, plateGeo(0.5, 0.6, 0.06, 0.08), blue, 0, 0.75, -0.26)
  add(torso, new THREE.BoxGeometry(0.5, 0.55, 0.24), joint, 0, 0.8, -0.42)
  for (const [nx, ny] of [[-0.15, 0.12], [0.15, 0.12], [-0.15, -0.12], [0.15, -0.12]]) {
    const nozGeo = new THREE.CylinderGeometry(0.08, 0.11, 0.3, 14)
    nozGeo.rotateX(Math.PI / 2)
    add(torso, nozGeo, joint, nx, 0.8 + ny, -0.62)
    const glowGeo = new THREE.CylinderGeometry(0.065, 0.065, 0.05, 14)
    glowGeo.rotateX(Math.PI / 2)
    add(torso, glowGeo, glowCyan, nx, 0.8 + ny, -0.79)
    const flameGeo = new THREE.ConeGeometry(0.065, 0.55, 12)
    flameGeo.rotateX(-Math.PI / 2)
    flameGeo.translate(0, 0, -0.27)
    flames.push(add(torso, flameGeo, flameMat, nx, 0.8 + ny, -0.81))
  }
  // shoulder-side thrusters
  for (const sx of [-1, 1]) {
    const stGeo = new THREE.CylinderGeometry(0.07, 0.09, 0.26, 12)
    stGeo.rotateX(Math.PI / 2)
    add(torso, stGeo, joint, sx * 0.66, 0.6, -0.3)
    const sgGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.04, 12)
    sgGeo.rotateX(Math.PI / 2)
    add(torso, sgGeo, glowCyan, sx * 0.66, 0.6, -0.44)
    const sfGeo = new THREE.ConeGeometry(0.055, 0.4, 10)
    sfGeo.rotateX(-Math.PI / 2)
    sfGeo.translate(0, 0, -0.2)
    flames.push(add(torso, sfGeo, flameMat, sx * 0.66, 0.6, -0.46))
  }

  // ---- arms: shoulder -> forearm (elbow bent for a natural ready pose) ----
  const SHOULDER_TILT = -0.42, FOREARM_TILT = -0.75  // right arm aim-ready
  function buildRifle(parent) {
    const rifle = new THREE.Group()
    // origin at the hand: red grip hangs below the receiver, stock behind, barrel ahead.
    // pushed ahead of the forearm plane so the stock rides the arm's upper side, not inside it
    rifle.position.set(0, -0.7, 0.28)
    // barrel continues the forearm line, muzzle a touch below the fist line
    rifle.rotation.x = Math.PI / 2 + 0.15
    // pistol grip hanging under the receiver (the fist wraps this)
    add(rifle, new THREE.BoxGeometry(0.11, 0.32, 0.14), red, 0, -0.16, -0.02, 0.25)
    // receiver
    add(rifle, new THREE.BoxGeometry(0.15, 0.18, 0.95), blue, 0, 0.02, 0.42)
    // buttstock: overlaps the receiver rear, rests on the forearm
    add(rifle, new THREE.BoxGeometry(0.09, 0.16, 0.3), joint, 0, -0.02, -0.18)
    // barrel + beam core
    const barrelGeo = new THREE.CylinderGeometry(0.04, 0.055, 0.55, 14)
    barrelGeo.rotateX(Math.PI / 2)
    add(rifle, barrelGeo, joint, 0, 0.06, 1.15)
    const beamGeo = new THREE.CylinderGeometry(0.02, 0.02, 0.34, 10)
    beamGeo.rotateX(Math.PI / 2)
    add(rifle, beamGeo, beamGlow, 0, 0.06, 1.55)
    // foregrip + accents
    add(rifle, new THREE.BoxGeometry(0.06, 0.14, 0.06), joint, 0, -0.11, 0.72)
    add(rifle, new THREE.BoxGeometry(0.16, 0.05, 0.6), yellow, 0, 0.1, 0.4)
    add(rifle, new THREE.BoxGeometry(0.08, 0.07, 0.4), joint, 0, 0.04, 0.95)
    parent.add(rifle)
  }
  function buildArm(sx, holdRifle) {
    const shoulder = new THREE.Group()
    shoulder.position.set(sx * 0.56, 1.15, 0)
    add(shoulder, plateGeo(0.54, 0.62, 0.16, 0.36), white, sx * 0.1, 0.05, 0)
    add(shoulder, plateGeo(0.16, 0.46, 0.05, 0.07), red, sx * 0.31, 0.05, 0.03, 0, sx * Math.PI / 2, 0)
    add(shoulder, new THREE.BoxGeometry(0.05, 0.3, 0.05), yellow, sx * 0.1, -0.18, 0.17)
    add(shoulder, new THREE.CylinderGeometry(0.1, 0.115, 0.5, 16), joint, 0, -0.4, 0)
    add(shoulder, new THREE.SphereGeometry(0.12, 20, 16), joint, 0, -0.72, 0)
    // forearm group pivoted at the elbow
    const forearm = new THREE.Group()
    forearm.position.set(0, -0.72, 0)
    add(forearm, plateGeo(0.18, 0.22, 0.05, 0.12), yellow, 0, 0, sx * 0.15, 0, sx * Math.PI / 2, 0)
    add(forearm, plateGeo(0.32, 0.6, 0.09, 0.14), white, 0, -0.33, 0.09)
    add(forearm, plateGeo(0.24, 0.4, 0.07, 0.09), white, 0, -0.28, -0.11)
    add(forearm, new THREE.BoxGeometry(0.05, 0.3, 0.05), red, 0, -0.3, 0.17)
    // fist with knuckle plates + thumb
    add(forearm, new THREE.SphereGeometry(0.15, 22, 18), white, 0, -0.7, 0.08)
    add(forearm, new THREE.SphereGeometry(0.06, 14, 12), white, sx * -0.11, -0.66, 0.19)
    for (let i = 0; i < 3; i++) {
      add(forearm, new THREE.BoxGeometry(0.05, 0.05, 0.06), joint, -0.045 + (i - 1) * 0.055, -0.7, 0.23)
    }
    shoulder.add(forearm)
    torso.add(shoulder)
    if (holdRifle) {
      shoulder.rotation.x = SHOULDER_TILT
      shoulder.rotation.z = -sx * 0.12
      forearm.rotation.x = FOREARM_TILT
      buildRifle(forearm)
    } else {
      shoulder.rotation.x = -0.28
      shoulder.rotation.z = sx * 0.1
      forearm.rotation.x = -0.55
      // beam saber on the left fist, held level and forward
      const saber = new THREE.Group()
      saber.position.set(0, -0.7, 0.1)
      // mic grip: blade stays perpendicular to the arm, tilting with the ~45 deg arm angle
      const hiltGeo = new THREE.CylinderGeometry(0.03, 0.035, 0.3, 12)
      hiltGeo.rotateX(Math.PI / 2)
      add(saber, hiltGeo, joint, 0, 0, 0.05)
      const saberGeo = new THREE.CylinderGeometry(0.028, 0.028, 0.95, 10)
      saberGeo.rotateX(Math.PI / 2)
      add(saber, saberGeo, beamGlow, 0, 0, 0.6)
      const saberTip = new THREE.SphereGeometry(0.03, 10, 8)
      add(saber, saberTip, beamGlow, 0, 0, 1.08)
      forearm.add(saber)
    }
    return shoulder
  }
  buildArm(1, false)
  buildArm(-1, true)

  // ---- head ----
  const head = new THREE.Group()
  head.position.set(0, 1.3, 0)
  add(head, new THREE.CylinderGeometry(0.12, 0.15, 0.24, 16), joint, 0, 0.02, 0)
  add(head, plateGeo(0.44, 0.5, 0.12, 0.32), white, 0, 0.38, 0)
  add(head, plateGeo(0.3, 0.34, 0.08, 0.1), face, 0, 0.34, 0.2)
  add(head, new THREE.SphereGeometry(0.04, 16, 12), eyeMat, -0.075, 0.4, 0.28)
  add(head, new THREE.SphereGeometry(0.04, 16, 12), eyeMat, 0.075, 0.4, 0.28)
  add(head, new THREE.BoxGeometry(0.26, 0.035, 0.035), yellow, 0, 0.47, 0.27)
  add(head, plateGeo(0.22, 0.14, 0.05, 0.06), white, 0, 0.18, 0.23)
  for (const sx of [-1, 1]) {
    const podGeo = new THREE.CylinderGeometry(0.09, 0.11, 0.09, 14)
    podGeo.rotateZ(Math.PI / 2)
    add(head, podGeo, white, sx * 0.24, 0.36, 0)
    add(head, new THREE.SphereGeometry(0.045, 12, 10), yellow, sx * 0.3, 0.36, 0)
  }
  // V-fin
  const bladeGeo = new THREE.ExtrudeGeometry(finBladeShape(), {
    depth: 0.04, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 2, curveSegments: 4
  })
  add(head, bladeGeo, red, 0, 0.6, 0.05, 0, 0, 0.42)
  add(head, bladeGeo, red, 0, 0.6, 0.05, 0, 0, Math.PI - 0.42)
  torso.add(head)

  return { group: g, head, flameMat, flames, eyeMat, ventMat, glowCyan }
}

// ---------- teran outpost ----------

function buildOutpost(track) {
  const g = new THREE.Group()
  const hullTex = makePanelTexture({ base: '#99a2ac', label: 'K-7', labelSub: 'TERAN OUTPOST' })
  const solarTex = makeSolarTexture()
  const contTexA = makePanelTexture({ base: '#8a4a38', hazard: true })
  const contTexB = makePanelTexture({ base: '#9a8a6a', label: 'C-07' })
  const decalTexO = makeDecalTexture('K-7', 'TERAN OUTPOST')
  const deckTex = makeDeckTexture()
  const winTex = makeWindowTexture()
  track.push(hullTex, solarTex, contTexA, contTexB, decalTexO, deckTex, winTex)

  const steelMat = new THREE.MeshStandardMaterial({ map: hullTex, bumpMap: hullTex, bumpScale: 0.015, roughness: 0.45, metalness: 0.5 })
  const steelLight = new THREE.MeshStandardMaterial({ color: 0xb9c2cc, roughness: 0.5, metalness: 0.4 })
  const redMat = new THREE.MeshStandardMaterial({ color: 0xa52a2a, roughness: 0.5, metalness: 0.4 })
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x2c343d, roughness: 0.6, metalness: 0.5 })
  const solarMat = new THREE.MeshStandardMaterial({ map: solarTex, roughness: 0.35, metalness: 0.6 })
  const tankMat = new THREE.MeshStandardMaterial({ color: 0xc8cdd4, roughness: 0.4, metalness: 0.6 })
  const contA = new THREE.MeshStandardMaterial({ map: contTexA, bumpMap: contTexA, bumpScale: 0.012, roughness: 0.6, metalness: 0.35 })
  const contB = new THREE.MeshStandardMaterial({ map: contTexB, bumpMap: contTexB, bumpScale: 0.012, roughness: 0.6, metalness: 0.35 })
  const decalMat = new THREE.MeshBasicMaterial({ map: decalTexO, transparent: true, depthWrite: false })
  const deckMat = new THREE.MeshStandardMaterial({ map: deckTex, bumpMap: deckTex, bumpScale: 0.012, roughness: 0.62, metalness: 0.35 })
  const windowMat = new THREE.MeshStandardMaterial({
    map: winTex, emissiveMap: winTex, emissive: 0xffffff, emissiveIntensity: 0.9,
    roughness: 0.35, metalness: 0.25
  })
  const stripAmber = new THREE.MeshStandardMaterial({ color: 0x3a2c14, emissive: 0xffaa33, emissiveIntensity: 1.4 })
  const stripCyan = new THREE.MeshStandardMaterial({ color: 0x14282c, emissive: 0x66e0ff, emissiveIntensity: 1.4 })
  const stationFlameMat = new THREE.MeshBasicMaterial({ color: 0x9fdcff, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false })

  const core = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 5.0, 0.6, 6), steelMat)
  g.add(core)
  for (let k = 0; k < 6; k++) {
    const a = ((60 + k * 60) * Math.PI) / 180
    const strip = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.1, 0.14), redMat)
    strip.position.set(Math.cos(a) * 3.9, 0.35, Math.sin(a) * 3.9)
    strip.rotation.y = Math.atan2(-Math.cos(a), -Math.sin(a))
    g.add(strip)
  }
  const deck = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.9, 2.6), steelLight)
  deck.position.set(-0.8, 0.75, 0)
  g.add(deck)
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(3.44, 0.25, 2.64), redMat)
  stripe.position.set(-0.8, 0.45, 0)
  g.add(stripe)
  const tower = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.2, 1.4), steelMat)
  tower.position.set(1.4, 1.4, 0.6)
  g.add(tower)
  const towerDecal = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.48), decalMat)
  towerDecal.position.set(1.4, 1.5, 1.31)
  g.add(towerDecal)
  // lit control-room windows: front, both sides, back
  const winGeo = new THREE.PlaneGeometry(1.15, 0.4)
  for (const [wx, wy, wz, ry] of [
    [1.4, 2.15, 1.306, 0],
    [0.696, 2.15, 0.6, -Math.PI / 2],
    [2.104, 2.15, 0.6, Math.PI / 2],
    [1.4, 2.15, -0.106, Math.PI]
  ]) {
    const win = new THREE.Mesh(winGeo, windowMat)
    win.position.set(wx, wy, wz)
    win.rotation.y = ry
    g.add(win)
  }
  // hangar bay door on the deck front with warm light spill
  const bayFrame = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.66, 0.06), darkMat)
  bayFrame.position.set(-1.05, 0.76, 1.32)
  g.add(bayFrame)
  const bayDoor = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.5, 0.035), steelLight)
  bayDoor.position.set(-1.05, 0.74, 1.355)
  g.add(bayDoor)
  for (let i = 0; i < 4; i++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.035, 0.045), i === 3 ? stripAmber : darkMat)
    slat.position.set(-1.05, 0.55 + i * 0.1, 1.362)
    g.add(slat)
  }
  const bayLight = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.05, 0.06), stripAmber)
  bayLight.position.set(-1.05, 1.1, 1.36)
  g.add(bayLight)
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.4, 6), steelLight)
  mast.position.set(1.4, 3.05, 0.6)
  g.add(mast)
  const dish = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 2.0, 0.35, 8), steelLight)
  dish.position.set(1.4, 3.85, 0.6)
  dish.rotation.x = 0.55
  g.add(dish)
  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.6, 6), steelLight)
  antenna.position.set(-2.4, 1.5, -0.8)
  g.add(antenna)

  const solarPivot = new THREE.Group()
  solarPivot.position.set(-0.8, 1.72, -2.8)
  solarPivot.rotation.set(0.3, 0, -0.25)
  const solarFrame = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.04, 2.15), darkMat)
  solarFrame.position.y = -0.045
  const solarPanel = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.05, 2.0), solarMat)
  solarPivot.add(solarFrame, solarPanel)
  g.add(solarPivot)
  for (const [px, pz] of [[-1.5, -2.4], [-0.1, -3.2]]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.45, 6), steelLight)
    post.position.set(px, 1.0, pz)
    g.add(post)
  }

  const contDefs = [
    { pos: [3.0, 0.85, 2.1], rot: 0.35, mat: contA },
    { pos: [3.8, 0.85, 1.0], rot: -0.2, mat: contB },
    { pos: [3.3, 1.95, 2.0], rot: 0.12, mat: contB },
    { pos: [1.1, 0.85, 3.6], rot: 0.9, mat: contA }
  ]
  for (const { pos, rot, mat } of contDefs) {
    const c = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.1, 0.85), mat)
    c.position.set(...pos)
    c.rotation.y = rot
    g.add(c)
  }

  const tankGeo = new THREE.CapsuleGeometry(0.4, 0.9, 4, 10)
  tankGeo.rotateZ(Math.PI / 2)
  for (const [tx, tz] of [[-1.6, 2.6], [-2.6, 1.2]]) {
    const t = new THREE.Mesh(tankGeo, tankMat)
    t.position.set(tx, 0.72, tz)
    g.add(t)
  }

  const walkPivot = new THREE.Group()
  walkPivot.position.set(-6.0, 1.9, 0)
  walkPivot.rotation.y = Math.PI
  const walk = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.07, 1.05), steelLight)
  const railL = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.5, 0.04), steelLight)
  railL.position.set(0, 0.28, 0.5)
  const railR = railL.clone()
  railR.position.z = -0.5
  const walkPost = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.6, 0.14), darkMat)
  walkPost.position.set(-2.05, -0.78, 0)
  walkPivot.add(walk, railL, railR, walkPost)
  g.add(walkPivot)

  const mast2 = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.3, 6), steelLight)
  mast2.position.set(-3.3, 0.95, -1.9)
  g.add(mast2)
  const radar = new THREE.Group()
  radar.position.set(-3.3, 1.65, -1.9)
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.08, 0.1), steelMat)
  const barTip = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 0.14), darkMat)
  barTip.position.x = 0.45
  radar.add(bar, barTip)
  g.add(radar)

  const spire = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.9, 8), steelLight)
  spire.position.set(0, 0.75, -4.15)
  g.add(spire)

  // pipes feeding the deck from the tank rack
  const pipeGeo = new THREE.CylinderGeometry(0.085, 0.085, 1.9, 10)
  pipeGeo.rotateZ(Math.PI / 2)
  const pipeA = new THREE.Mesh(pipeGeo, darkMat)
  pipeA.position.set(-2.05, 0.8, 2.06)
  const pipeB = new THREE.Mesh(pipeGeo, redMat)
  pipeB.position.set(-2.2, 0.54, 1.48)
  pipeB.scale.x = 0.88
  const pipeElbowGeo = new THREE.SphereGeometry(0.105, 10, 8)
  for (const [ex, ey, ez] of [[-2.95, 0.8, 2.06], [-1.15, 0.8, 2.06], [-3.04, 0.54, 1.48], [-1.36, 0.54, 1.48]]) {
    const elbow = new THREE.Mesh(pipeElbowGeo, ey > 0.7 ? darkMat : redMat)
    elbow.position.set(ex, ey, ez)
    g.add(elbow)
  }
  g.add(pipeA, pipeB)

  // cantilevered landing pad (Bay A) with truss underframe
  const addStrut = (ax, ay, az, bx, by, bz, r, mat) => {
    const a = new THREE.Vector3(ax, ay, az)
    const b = new THREE.Vector3(bx, by, bz)
    const dir = b.clone().sub(a)
    const len = dir.length()
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 8), mat)
    strut.position.copy(a).add(b).multiplyScalar(0.5)
    strut.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize())
    g.add(strut)
    return strut
  }
  const padBase = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.16, 3.2), steelMat)
  padBase.position.set(-0.15, 0.38, -6.35)
  g.add(padBase)
  const padTop = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 3.1), deckMat)
  padTop.rotation.x = -Math.PI / 2
  padTop.position.set(-0.15, 0.466, -6.35)
  g.add(padTop)
  const padBridge = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.14, 0.75), steelLight)
  padBridge.position.set(-0.15, 0.35, -4.55)
  g.add(padBridge)
  const padEdgeL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 3.2), darkMat)
  padEdgeL.position.set(-1.85, 0.45, -6.35)
  const padEdgeR = padEdgeL.clone()
  padEdgeR.position.x = 1.55
  g.add(padEdgeL, padEdgeR)
  const padRailGeo = new THREE.BoxGeometry(0.05, 0.34, 3.1)
  const padRailL = new THREE.Mesh(padRailGeo, steelLight)
  padRailL.position.set(-1.78, 0.68, -6.35)
  const padRailR = padRailL.clone()
  padRailR.position.x = 1.48
  g.add(padRailL, padRailR)
  for (const rx of [-1.2, 0.9]) {
    const spine = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 3.2), darkMat)
    spine.position.set(rx, 0.24, -6.35)
    g.add(spine)
  }
  for (const rz of [-5.2, -7.45]) {
    const cross = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.12, 0.14), darkMat)
    cross.position.set(-0.15, 0.245, rz)
    g.add(cross)
  }
  addStrut(-0.9, 0.02, -3.55, -0.9, 0.27, -7.15, 0.075, darkMat)
  addStrut(0.55, 0.02, -3.55, 0.55, 0.27, -7.15, 0.075, darkMat)

  // station-keeping thruster pods under the hex rim
  const thrusters = []
  const thrusterPodGeo = new THREE.CylinderGeometry(0.14, 0.23, 0.36, 10)
  const thrusterGlowGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.04, 10)
  const thrusterFlameGeo = new THREE.ConeGeometry(0.12, 0.62, 8)
  thrusterFlameGeo.rotateX(Math.PI)
  thrusterFlameGeo.translate(0, -0.31, 0)
  for (let k = 0; k < 6; k++) {
    const a = ((30 + k * 60) * Math.PI) / 180
    const px = Math.cos(a) * 4.15
    const pz = Math.sin(a) * 4.15
    const pod = new THREE.Mesh(thrusterPodGeo, darkMat)
    pod.position.set(px, -0.48, pz)
    const glowDisc = new THREE.Mesh(thrusterGlowGeo, stripCyan)
    glowDisc.position.set(px, -0.68, pz)
    const flame = new THREE.Mesh(thrusterFlameGeo, stationFlameMat)
    flame.position.set(px, -0.72, pz)
    flame.userData.phase = k * 1.7
    g.add(pod, glowDisc, flame)
    thrusters.push(flame)
  }

  const ringPivot = new THREE.Group()
  ringPivot.rotation.x = 0.35
  const ring = new THREE.Mesh(new THREE.TorusGeometry(OUTPOST_RING_R, 0.28, 10, 64), steelMat)
  ring.rotation.x = Math.PI / 2
  ringPivot.add(ring)
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.14, 0.16), k % 2 ? stripAmber : stripCyan)
    strip.position.set(Math.cos(a) * OUTPOST_RING_R, 0.02, Math.sin(a) * OUTPOST_RING_R)
    strip.rotation.y = -a
    ringPivot.add(strip)
  }
  g.add(ringPivot)

  const blinkers = []
  const blinkDefs = [
    { pos: [3.9, 0.4, 0], color: 0xff5544 },
    { pos: [-3.9, 0.4, 0], color: 0xffffff },
    { pos: [0, 0.4, 4.4], color: 0xffffff },
    { pos: [1.4, 4.1, 0.6], color: 0xff5544 },
    { pos: [0, 1.3, -4.15], color: 0xffffff },
    { pos: [-1.7, 1.8, -3.6], color: 0x66e0ff },
    { pos: [0.1, 1.8, -1.95], color: 0x66e0ff },
    { pos: [-1.7, 0.56, -4.9], color: 0xffaa33 },
    { pos: [1.4, 0.56, -4.9], color: 0xffaa33 },
    { pos: [-1.7, 0.56, -7.8], color: 0xffaa33 },
    { pos: [1.4, 0.56, -7.8], color: 0xffaa33 },
    { pos: [-0.15, 0.58, -7.86], color: 0xff5544 }
  ]
  for (const { pos, color } of blinkDefs) {
    const mat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, emissive: color, emissiveIntensity: 2 })
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), mat)
    bulb.position.set(...pos)
    g.add(bulb)
    blinkers.push(mat)
  }

  const light = new THREE.PointLight(0x88ccff, 30, 68, 2)
  light.position.set(0, 2.5, 0)
  g.add(light)

  g.position.copy(OUTPOST_CENTER)
  g.scale.setScalar(OUTPOST_SCALE)
  return { group: g, ringPivot, blinkers, radar, solarPivot, thrusters, stationFlameMat }
}

// ---------- scene ----------

export function useSpaceScene(containerRef) {
  let renderer, scene, camera, orbit, frame, stopCameraMove, composer, bloomPass
  let disposed = false
  let focusController = null
  const autoRotate = ref(true)
  const focusKey = ref('overview')
  const texAssets = []

  function toggleAutoRotate() {
    autoRotate.value = !autoRotate.value
  }

  function focusOn(key) {
    focusController?.(key)
  }

  function init() {
    if (!containerRef.value) return
    const container = containerRef.value
    const width = container.clientWidth
    const height = container.clientHeight

    renderer = new THREE.WebGLRenderer({ antialias: true })
    renderer.setSize(width, height)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.08
    container.appendChild(renderer.domElement)

    scene = new THREE.Scene()
    camera = new THREE.PerspectiveCamera(55, width / height, 0.5, 2000)
    camera.position.set(8, 40, 170)

    orbit = new OrbitControls(camera, renderer.domElement)
    orbit.target.copy(PLANET_POS)
    orbit.enableDamping = true
    orbit.dampingFactor = 0.05
    orbit.minDistance = 12
    orbit.maxDistance = 300
    orbit.autoRotateSpeed = 0.12
    stopCameraMove = useCameraMove(camera, orbit, 50)

    // ---- post-processing: HDR bloom + ACES/output pass ----
    const dpr = Math.min(window.devicePixelRatio, 2)
    composer = new EffectComposer(renderer)
    composer.setPixelRatio(dpr)
    composer.setSize(width, height)
    composer.addPass(new RenderPass(scene, camera))
    bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.5, 0.55, 0.82)
    composer.addPass(bloomPass)
    composer.addPass(new OutputPass())

    scene.add(new THREE.AmbientLight(0x1c2a3a, 0.72))
    const sunLight = new THREE.DirectionalLight(0xffeedd, 1.3)
    sunLight.position.copy(SUN_DIR).multiplyScalar(100)
    scene.add(sunLight)
    const fillLight = new THREE.DirectionalLight(0x5f7dff, 0.4)
    fillLight.position.set(-SUN_DIR.x * 100, 48, -SUN_DIR.z * 100)
    scene.add(fillLight)

    const starTex = makeRadialTexture(128, [
      [0, 'rgba(255,255,255,1)'],
      [0.35, 'rgba(255,235,205,0.5)'],
      [1, 'rgba(255,220,180,0)']
    ])
    const glowTex = makeRadialTexture(128, [
      [0, 'rgba(255,255,255,1)'],
      [0.4, 'rgba(255,170,90,0.7)'],
      [1, 'rgba(255,120,40,0)']
    ])
    const blobTex = makeRadialTexture(256, [
      [0, 'rgba(255,255,255,0.85)'],
      [0.5, 'rgba(255,255,255,0.28)'],
      [1, 'rgba(255,255,255,0)']
    ])
    texAssets.push(starTex, glowTex, blobTex)

    // ---- sun (aligned with SUN_DIR) + a distant pulsar ----
    const sunGlow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, transparent: true, opacity: 1,
      blending: THREE.AdditiveBlending, depthWrite: false,
      color: new THREE.Color().setRGB(2.0, 1.35, 0.7)
    }))
    sunGlow.position.copy(SUN_POS)
    sunGlow.scale.setScalar(46)
    const sunCore = new THREE.Sprite(new THREE.SpriteMaterial({
      map: starTex, transparent: true, opacity: 1,
      blending: THREE.AdditiveBlending, depthWrite: false,
      color: new THREE.Color().setRGB(2.6, 2.15, 1.55)
    }))
    sunCore.position.copy(SUN_POS)
    sunCore.scale.setScalar(12)
    scene.add(sunGlow, sunCore)

    const pulsar = new THREE.Sprite(new THREE.SpriteMaterial({
      map: starTex, transparent: true, opacity: 0.9,
      blending: THREE.AdditiveBlending, depthWrite: false,
      color: new THREE.Color().setRGB(0.8, 1.0, 1.45)
    }))
    pulsar.position.copy(STAR_POS)
    pulsar.scale.setScalar(8)
    const pulsarStreak = new THREE.Sprite(new THREE.SpriteMaterial({
      map: starTex, transparent: true, opacity: 0.16,
      blending: THREE.AdditiveBlending, depthWrite: false, color: 0xbfd8ff
    }))
    pulsarStreak.position.copy(STAR_POS)
    pulsarStreak.scale.set(34, 1.8, 1)
    scene.add(pulsar, pulsarStreak)

    // ---- custom starfield: 3000 field stars + 2200 tilted galactic-band stars ----
    const FIELD_STARS = 3000
    const BAND_STARS = 2200
    const starCount = FIELD_STARS + BAND_STARS
    const starPos = new Float32Array(starCount * 3)
    const starCol = new Float32Array(starCount * 3)
    const starSize = new Float32Array(starCount)
    const starPhase = new Float32Array(starCount)
    const starPalette = [
      [0.62, 0.76, 1.0],
      [0.78, 0.88, 1.0],
      [1.0, 1.0, 1.0],
      [1.0, 0.9, 0.76],
      [1.0, 0.68, 0.5]
    ]
    const bandTilt = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.5, 0, 0.2))
    const tmpStar = new THREE.Vector3()
    for (let i = 0; i < starCount; i++) {
      const inBand = i >= FIELD_STARS
      if (!inBand) {
        tmpStar.randomDirection().multiplyScalar(320 + Math.random() * 620)
      } else {
        tmpStar.randomDirection().multiplyScalar(420 + Math.random() * 380)
        tmpStar.y *= 0.11
        tmpStar.applyQuaternion(bandTilt)
      }
      starPos[i * 3] = tmpStar.x
      starPos[i * 3 + 1] = tmpStar.y
      starPos[i * 3 + 2] = tmpStar.z
      const palIdx = inBand ? [0, 1, 1, 2][Math.floor(Math.random() * 4)] : Math.floor(Math.random() * starPalette.length)
      const c = starPalette[palIdx]
      const rare = Math.random() < 0.06
      const bright = (inBand ? 0.55 + Math.random() * 0.5 : 0.55 + Math.random() * 0.85) * (rare ? 1.7 : 1)
      starCol[i * 3] = c[0] * bright
      starCol[i * 3 + 1] = c[1] * bright
      starCol[i * 3 + 2] = c[2] * bright
      starSize[i] = inBand
        ? 0.9 + Math.random() * 1.7
        : 1.1 + Math.pow(Math.random(), 2.6) * 4.2 + (rare ? 1.4 : 0)
      starPhase[i] = Math.random() * 10
    }
    const starGeo = new THREE.BufferGeometry()
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3))
    starGeo.setAttribute('aColor', new THREE.BufferAttribute(starCol, 3))
    starGeo.setAttribute('aSize', new THREE.BufferAttribute(starSize, 1))
    starGeo.setAttribute('aPhase', new THREE.BufferAttribute(starPhase, 1))
    const starSkyMat = new THREE.ShaderMaterial({
      vertexShader: STAR_VERT,
      fragmentShader: STAR_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: dpr }
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    })
    const starSky = new THREE.Points(starGeo, starSkyMat)
    starSky.frustumCulled = false
    scene.add(starSky)

    // ---- far galaxies (irregular wispy canvas sprites) ----
    const galaxyPalettes = [
      [[0.32, 0.45, 0.78], [0.62, 0.72, 1.0], [0.46, 0.34, 0.72]],
      [[0.2, 0.48, 0.6], [0.62, 0.8, 0.95], [0.35, 0.38, 0.7]],
      [[0.62, 0.38, 0.62], [0.8, 0.62, 0.8], [0.35, 0.4, 0.78]]
    ]
    for (let i = 0; i < 3; i++) {
      const tex = makeNebulaTexture(910 + i * 23, galaxyPalettes[i])
      texAssets.push(tex)
      const mat = new THREE.SpriteMaterial({
        map: tex, color: 0xffffff, transparent: true, opacity: 0.45,
        blending: THREE.AdditiveBlending, depthWrite: false
      })
      const galaxy = new THREE.Sprite(mat)
      galaxy.position.copy(new THREE.Vector3().randomDirection()).multiplyScalar(620 + Math.random() * 230)
      const gs = 48 + Math.random() * 34
      galaxy.scale.set(gs * 1.2, gs * 0.8, 1)
      mat.rotation = Math.random() * Math.PI * 2
      scene.add(galaxy)
    }

    // ---- nebulae (irregular wispy canvas textures) ----
    const nebulaMats = []
    const nebulaPalettes = [
      [[0.35, 0.16, 0.55], [0.58, 0.28, 0.72], [0.2, 0.4, 0.78]],
      [[0.08, 0.36, 0.4], [0.2, 0.56, 0.52], [0.12, 0.3, 0.6]],
      [[0.5, 0.2, 0.33], [0.72, 0.34, 0.3], [0.35, 0.2, 0.58]],
      [[0.24, 0.26, 0.62], [0.4, 0.36, 0.82], [0.3, 0.56, 0.76]]
    ]
    for (let i = 0; i < 7; i++) {
      const tex = makeNebulaTexture(101 + i * 37, nebulaPalettes[i % nebulaPalettes.length])
      texAssets.push(tex)
      const mat = new THREE.SpriteMaterial({
        map: tex, color: 0xffffff, transparent: true, opacity: 0.3 + Math.random() * 0.16,
        blending: THREE.AdditiveBlending, depthWrite: false
      })
      const nebula = new THREE.Sprite(mat)
      nebula.position.copy(new THREE.Vector3().randomDirection()).multiplyScalar(380 + Math.random() * 260)
      const s = 110 + Math.random() * 110
      nebula.scale.set(s * (1.0 + Math.random() * 0.45), s * (0.68 + Math.random() * 0.3), 1)
      nebula.material.rotation = Math.random() * Math.PI * 2
      scene.add(nebula)
      nebulaMats.push(mat)
    }

    // ---- planet (char-like barren world) ----
    const sunDir = SUN_DIR
    const planetMat = new THREE.ShaderMaterial({
      vertexShader: PLANET_VERT,
      fragmentShader: PLANET_FRAG,
      uniforms: { uSunDir: { value: sunDir } }
    })
    const planet = new THREE.Mesh(new THREE.SphereGeometry(PLANET_R, 96, 64), planetMat)
    planet.position.copy(PLANET_POS)
    scene.add(planet)

    const cloudMat = new THREE.ShaderMaterial({
      vertexShader: CLOUD_VERT,
      fragmentShader: CLOUD_FRAG,
      uniforms: {
        uSunDir: { value: sunDir },
        uTime: { value: 0 }
      },
      transparent: true,
      depthWrite: false
    })
    const clouds = new THREE.Mesh(new THREE.SphereGeometry(PLANET_R * 1.018, 96, 64), cloudMat)
    clouds.position.copy(PLANET_POS)
    clouds.rotation.y = 1.1
    scene.add(clouds)

    const rimMat = new THREE.ShaderMaterial({
      vertexShader: RIM_VERT,
      fragmentShader: RIM_FRAG,
      uniforms: {
        uSunDir: { value: sunDir },
        uPlanetPos: { value: PLANET_POS }
      },
      side: THREE.BackSide,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    })
    const rim = new THREE.Mesh(new THREE.SphereGeometry(PLANET_R * 1.045, 64, 48), rimMat)
    rim.position.copy(PLANET_POS)
    scene.add(rim)

    // ---- Saturn-style ring: fine dust disc + ~2000 flat banded rocks ----
    const rockTex = makeRockTexture()
    texAssets.push(rockTex)
    const rockGeos = [makeRockGeometry(1.7), makeRockGeometry(5.3), makeRockGeometry(9.1)]
    const rockMat = new THREE.MeshStandardMaterial({ map: rockTex, roughness: 0.9, metalness: 0.08 })
    const beltGroup = new THREE.Group()
    beltGroup.position.copy(PLANET_POS)
    beltGroup.rotation.x = BELT_TILT
    scene.add(beltGroup)

    const ringTex = makeRingTexture()
    texAssets.push(ringTex)
    const ringDisc = new THREE.Mesh(
      new THREE.RingGeometry(RING_INNER, RING_OUTER, 180, 1),
      new THREE.MeshStandardMaterial({
        map: ringTex, transparent: true, side: THREE.DoubleSide,
        depthWrite: false, roughness: 1, metalness: 0
      })
    )
    ringDisc.rotation.x = -Math.PI / 2
    ringDisc.position.y = -0.2
    beltGroup.add(ringDisc)

    const beltData = []
    for (const band of RING_BANDS) {
      for (let i = 0; i < band.count; i++) {
        const radius = band.inner + Math.random() * (band.outer - band.inner)
        const s = band.sMin + Math.pow(Math.random(), 1.3) * (band.sMax - band.sMin)
        beltData.push({
          angle: Math.random() * Math.PI * 2,
          radius,
          yOff: (Math.random() - 0.5) * 2 * band.thick,
          speed: 0.085 * Math.pow(PLANET_R / radius, 1.5),
          rotX: Math.random() * Math.PI,
          rotY: Math.random() * Math.PI,
          rotSp: { x: 0.1 + Math.random() * 0.5, y: 0.1 + Math.random() * 0.5 },
          scale: {
            x: s * (0.7 + Math.random() * 0.9),
            y: s * (0.16 + Math.random() * 0.3),
            z: s * (0.7 + Math.random() * 0.9)
          }
        })
      }
    }
    const beltMeshes = []
    const beltSlots = [0, 0, 0]
    const _cA = new THREE.Color(0x6e635a)
    const _cB = new THREE.Color(0x9a8d7f)
    for (let gI = 0; gI < 3; gI++) {
      const im = new THREE.InstancedMesh(rockGeos[gI], rockMat, Math.ceil(beltData.length / 3) + 2)
      beltMeshes.push(im)
      beltGroup.add(im)
    }
    for (let i = 0; i < beltData.length; i++) {
      const gI = i % 3
      const k = beltSlots[gI]++
      const sh = 0.55 + Math.random() * 0.5
      beltMeshes[gI].setColorAt(k, new THREE.Color().lerpColors(_cA, _cB, Math.random()).multiplyScalar(sh))
    }
    for (let gI = 0; gI < 3; gI++) {
      beltMeshes[gI].count = beltSlots[gI]
      beltMeshes[gI].instanceColor.needsUpdate = true
    }

    const beltDummy = new THREE.Object3D()
    const beltTiltQuat = beltGroup.quaternion.clone()
    function beltRockWorld(elapsed, idx, out) {
      const d = beltData[idx]
      const a = d.angle + elapsed * d.speed
      out.set(Math.cos(a) * d.radius, d.yOff, Math.sin(a) * d.radius)
      out.applyQuaternion(beltTiltQuat)
      out.add(PLANET_POS)
      return out
    }
    function updateBelt(elapsed) {
      let i = 0
      for (let gI = 0; gI < 3; gI++) {
        const im = beltMeshes[gI]
        for (let k = 0; k < beltSlots[gI]; k++, i++) {
          const d = beltData[i]
          const a = d.angle + elapsed * d.speed
          beltDummy.position.set(Math.cos(a) * d.radius, d.yOff, Math.sin(a) * d.radius)
          beltDummy.rotation.set(d.rotX + elapsed * d.rotSp.x, d.rotY + elapsed * d.rotSp.y, 0)
          beltDummy.scale.set(d.scale.x, d.scale.y, d.scale.z)
          beltDummy.updateMatrix()
          im.setMatrixAt(k, beltDummy.matrix)
        }
        im.instanceMatrix.needsUpdate = true
      }
    }

    // ---- exhaust particle trails (single additive Points draw call) ----
    const TRAIL_MAX = 340
    const trailPos = new Float32Array(TRAIL_MAX * 3)
    const trailCol = new Float32Array(TRAIL_MAX * 3)
    const trailSize = new Float32Array(TRAIL_MAX)
    const trailAlpha = new Float32Array(TRAIL_MAX)
    const trailGeo = new THREE.BufferGeometry()
    trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPos, 3))
    trailGeo.setAttribute('aColor', new THREE.BufferAttribute(trailCol, 3))
    trailGeo.setAttribute('aSize', new THREE.BufferAttribute(trailSize, 1))
    trailGeo.setAttribute('aAlpha', new THREE.BufferAttribute(trailAlpha, 1))
    const trailMat = new THREE.ShaderMaterial({
      vertexShader: TRAIL_VERT,
      fragmentShader: TRAIL_FRAG,
      uniforms: {
        uScale: { value: (height * dpr) / (2 * Math.tan(THREE.MathUtils.degToRad(55 / 2))) }
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    })
    const trailPoints = new THREE.Points(trailGeo, trailMat)
    trailPoints.frustumCulled = false
    scene.add(trailPoints)
    const trailItems = []
    let trailCursor = 0
    for (let i = 0; i < TRAIL_MAX; i++) {
      trailItems.push({ vel: new THREE.Vector3(), life: 0, max: 1, r: 1, g: 1, b: 1, size: 0.3 })
    }
    function emitTrail(pos, dir, speed, r, g, b, size, life) {
      const idx = trailCursor++ % TRAIL_MAX
      const it = trailItems[idx]
      trailPos[idx * 3] = pos.x + (Math.random() - 0.5) * 0.25
      trailPos[idx * 3 + 1] = pos.y + (Math.random() - 0.5) * 0.25
      trailPos[idx * 3 + 2] = pos.z + (Math.random() - 0.5) * 0.25
      it.vel.copy(dir).multiplyScalar(speed * (0.65 + Math.random() * 0.5))
      it.vel.x += (Math.random() - 0.5) * 0.9
      it.vel.y += (Math.random() - 0.5) * 0.9
      it.vel.z += (Math.random() - 0.5) * 0.9
      it.life = it.max = life
      it.r = r
      it.g = g
      it.b = b
      it.size = size
    }
    function updateTrails(delta) {
      const drag = Math.max(0, 1 - delta * 1.6)
      for (let i = 0; i < TRAIL_MAX; i++) {
        const it = trailItems[i]
        if (it.life > 0) {
          it.life = Math.max(0, it.life - delta)
          trailPos[i * 3] += it.vel.x * delta
          trailPos[i * 3 + 1] += it.vel.y * delta
          trailPos[i * 3 + 2] += it.vel.z * delta
          it.vel.multiplyScalar(drag)
        }
        const f = it.max > 0 ? it.life / it.max : 0
        trailAlpha[i] = f * f
        trailCol[i * 3] = it.r
        trailCol[i * 3 + 1] = it.g
        trailCol[i * 3 + 2] = it.b
        trailSize[i] = it.size * (0.55 + 0.75 * f)
      }
      trailGeo.attributes.position.needsUpdate = true
      trailGeo.attributes.aColor.needsUpdate = true
      trailGeo.attributes.aSize.needsUpdate = true
      trailGeo.attributes.aAlpha.needsUpdate = true
    }

    // ---- outpost + mobile suit + squadron share a drifting station frame ----
    const _outCenter = new THREE.Vector3()
    function outpostCenterAt(elapsed, out) {
      out.set(
        OUTPOST_CENTER.x + Math.sin(elapsed * 0.017) * 4,
        OUTPOST_CENTER.y + Math.sin(elapsed * 0.023) * 2,
        OUTPOST_CENTER.z + Math.cos(elapsed * 0.017) * 4
      )
      return out
    }

    const outpost = buildOutpost(texAssets)
    scene.add(outpost.group)
    function updateOutpost(elapsed, delta) {
      outpostCenterAt(elapsed, _outCenter)
      outpost.group.position.copy(_outCenter)
      outpost.group.rotation.y = Math.sin(elapsed * 0.01) * 0.4
      outpost.ringPivot.rotation.y += 0.05 * delta
      outpost.radar.rotation.y += 1.1 * delta
      outpost.solarPivot.rotation.x = 0.3 + Math.sin(elapsed * 0.11) * 0.08
      outpost.solarPivot.rotation.z = -0.25 + Math.sin(elapsed * 0.07 + 1.2) * 0.07
      outpost.stationFlameMat.opacity = 0.42 + 0.24 * (0.5 + 0.5 * Math.sin(elapsed * 8.5))
      for (const flame of outpost.thrusters) {
        flame.scale.set(1, 0.7 + 0.55 * (0.5 + 0.5 * Math.sin(elapsed * 12 + flame.userData.phase)), 1)
      }
      for (let i = 0; i < outpost.blinkers.length; i++) {
        outpost.blinkers[i].emissiveIntensity = 0.4 + 1.8 * Math.pow(Math.max(0, Math.sin(elapsed * 2 + i * 1.7)), 3)
      }
    }

    // ---- mobile suit (MS-01): patrol orbit safely outside the station ring ----
    const ms = makeMobileSuit(texAssets)
    ms.trailAcc = 0
    ms.trailIdx = 0
    const msFill = new THREE.PointLight(0x8fd8ff, 16, 18, 2)
    msFill.position.set(1.8, 4.8, 6)
    ms.group.add(msFill)
    scene.add(ms.group)
    const _msPos = new THREE.Vector3()
    const _msTan = new THREE.Vector3()
    const _msExhaustPos = new THREE.Vector3()
    const _msExhaustDir = new THREE.Vector3()
    function updateMobileSuit(elapsed, delta) {
      const a = elapsed * 0.06
      outpostCenterAt(elapsed, _outCenter)
      _msPos.set(
        _outCenter.x + Math.cos(a) * MS_ORBIT_R,
        _outCenter.y + 3.4 + Math.sin(elapsed * 0.4) * 1.1,
        _outCenter.z + Math.sin(a) * MS_ORBIT_R
      )
      _msTan.set(-Math.sin(a), 0, Math.cos(a))
      ms.group.position.copy(_msPos)
      ms.group.lookAt(_msPos.x + _msTan.x, _msPos.y, _msPos.z + _msTan.z)
      ms.group.rotateZ(0.04 + Math.sin(elapsed * 0.3) * 0.035)
      ms.head.rotation.y = Math.sin(elapsed * 0.21) * 0.45
      ms.head.rotation.x = Math.sin(elapsed * 0.13) * 0.1
      ms.flameMat.opacity = 0.45 + 0.35 * (0.5 + 0.5 * Math.sin(elapsed * 15))
      for (const f of ms.flames) {
        f.scale.set(1, 1, 0.7 + 0.5 * (0.5 + 0.5 * Math.sin(elapsed * 17 + f.position.x * 3.1)))
      }
      ms.eyeMat.emissiveIntensity = 1.8 + 0.5 * Math.sin(elapsed * 2.4)
      ms.ventMat.emissiveIntensity = 0.9 + 0.6 * (0.5 + 0.5 * Math.sin(elapsed * 1.7))
      ms.glowCyan.emissiveIntensity = 1.2 + 0.6 * (0.5 + 0.5 * Math.sin(elapsed * 9))

      ms.trailAcc = (ms.trailAcc || 0) + delta * 11
      _msExhaustDir.set(0, 0, -1).applyQuaternion(ms.group.quaternion)
      while (ms.trailAcc >= 1) {
        ms.trailAcc -= 1
        const f = ms.flames[ms.trailIdx++ % ms.flames.length]
        f.getWorldPosition(_msExhaustPos)
        emitTrail(_msExhaustPos, _msExhaustDir, 2.2, 0.32, 0.78, 1.3, 0.22 + Math.random() * 0.13, 0.45 + Math.random() * 0.35)
      }
    }

    // ---- dropship squadron: V formation on a ring-free outer patrol lane ----
    const shipKit = makeShipKit(texAssets)
    const ships = []
    for (let i = 0; i < 5; i++) {
      const ship = makeDropship(shipKit)
      scene.add(ship.group)
      ships.push({
        group: ship.group, engineMat: ship.engineMat, flameMat: ship.flameMat,
        flames: ship.flames, beaconMat: ship.beaconMat, muzzles: ship.muzzles, nozzles: ship.nozzles,
        fwd: new THREE.Vector3(0, 0, 1), trailAcc: 0, trailIdx: 0, gunIdx: 0, phase: i * 1.37
      })
    }
    const _shipPos = new THREE.Vector3()
    const _shipTan = new THREE.Vector3()
    const _shipNext = new THREE.Vector3()
    const _shipAnchor = new THREE.Vector3()
    const _shipBackDir = new THREE.Vector3()
    function shipLanePos(elapsed, slot, posOut, tanOut) {
      const f = SQUADRON_FORMATION[slot]
      const rx = SQUADRON_RX + f.radial
      const rz = SQUADRON_RZ + f.radial
      const avgR = (rx + rz) * 0.5
      const a = elapsed * SQUADRON_SPEED - f.trail / avgR
      const y = -3 + f.lift + Math.sin(elapsed * 0.25 + slot * 1.1) * 0.8
      posOut.set(
        PLANET_POS.x + Math.cos(a) * rx,
        PLANET_POS.y + y,
        PLANET_POS.z + Math.sin(a) * rz
      )
      tanOut.set(-Math.sin(a) * rx, 0, Math.cos(a) * rz).normalize()
      return posOut
    }
    function updateSquadron(elapsed, delta) {
      for (let i = 0; i < ships.length; i++) {
        const ship = ships[i]
        shipLanePos(elapsed, i, _shipPos, _shipTan)
        _shipNext.copy(_shipPos).add(_shipTan)
        ship.group.position.copy(_shipPos)
        ship.group.lookAt(_shipNext)
        ship.group.rotateZ(-(0.22 + 0.12 * Math.sin(elapsed * 0.4 + i * 1.3)))
        ship.fwd.copy(_shipTan)
        ship.engineMat.emissiveIntensity = 0.9 + Math.sin(elapsed * 11 + i * 1.7) * 0.35
        for (const f of ship.flames) {
          f.scale.set(1, 1, 0.7 + 0.45 * (0.5 + 0.5 * Math.sin(elapsed * 13 + i * 1.7)))
        }
        ship.flameMat.opacity = 0.5 + 0.3 * (0.5 + 0.5 * Math.sin(elapsed * 17 + i * 2.3))
        ship.beaconMat.emissiveIntensity = 0.15 + 2.0 * Math.pow(Math.max(0, Math.sin(elapsed * 2.2 + i * 1.1)), 6)

        ship.trailAcc += delta * 16
        _shipBackDir.copy(ship.fwd).negate()
        while (ship.trailAcc >= 1) {
          ship.trailAcc -= 1
          const nozzle = ship.nozzles[ship.trailIdx++ % ship.nozzles.length]
          nozzle.getWorldPosition(_shipAnchor)
          emitTrail(_shipAnchor, _shipBackDir, 3.2, 0.3, 0.74, 1.35, 0.26 + Math.random() * 0.14, 0.55 + Math.random() * 0.45)
        }
      }
    }

    // ---- alien raiders (wander the high ground; dropship guns track them) ----
    const raiderKit = makeRaiderKit(texAssets)
    const raiders = []
    function spawnRaider(type) {
      const raider = makeRaider(type, raiderKit)
      const isA = type === 'skiff'
      const homeRadius = isA ? 140 + Math.random() * 28 : 164 + Math.random() * 36
      const az = Math.random() * Math.PI * 2
      const el = (Math.random() - 0.5) * 0.7
      const pos = new THREE.Vector3(
        Math.cos(el) * Math.cos(az),
        Math.sin(el) * 0.6,
        Math.cos(el) * Math.sin(az)
      ).multiplyScalar(homeRadius)
      pos.y = THREE.MathUtils.clamp(pos.y, -24, 42)
      pos.add(PLANET_POS)
      // initial heading: tangent to the planet, random direction
      const heading = new THREE.Vector3(0, 1, 0)
        .cross(pos.clone().sub(PLANET_POS))
        .normalize()
      if (Math.random() > 0.5) heading.multiplyScalar(-1)
      heading.y *= 0.4
      heading.normalize()
      raider.group.position.copy(pos)
      scene.add(raider.group)
      raiders.push({
        group: raider.group, pos, heading,
        speed: isA ? 7 + Math.random() * 2 : 10.5 + Math.random() * 2.5,
        homeRadius,
        yaw0: Math.atan2(heading.x, heading.z),
        f1: 0.09 + Math.random() * 0.07,
        f2: 0.037 + Math.random() * 0.05,
        f3: 0.11 + Math.random() * 0.09,
        p1: Math.random() * Math.PI * 2,
        p2: Math.random() * Math.PI * 2,
        p3: Math.random() * Math.PI * 2,
        bank: 0,
        engineMat: raider.engineMat, flameMat: raider.flameMat, flames: raider.flames, beaconMat: raider.beaconMat,
        hullMat: raider.hullMat, hullEmissiveBase: raider.hullEmissiveBase,
        hitFlash: 0, trailAcc: 0, trailIdx: 0
      })
    }
    for (let i = 0; i < 3; i++) spawnRaider('skiff')
    for (let i = 0; i < 4; i++) spawnRaider('wasp')

    const _rw = new THREE.Vector3(), _rc = new THREE.Vector3(), _ro = new THREE.Vector3()
    const _rf = new THREE.Vector3(), _rcr = new THREE.Vector3()
    function updateRaiders(elapsed, delta) {
      for (const r of raiders) {
        // heading wanders with layered sines (pseudo-noise)
        const yaw = r.yaw0 + Math.sin(elapsed * r.f1 + r.p1) * 1.15 + Math.sin(elapsed * r.f2 + r.p2) * 0.55
        const pitch = Math.sin(elapsed * r.f3 + r.p3) * 0.5
        _rw.set(Math.cos(pitch) * Math.sin(yaw), Math.sin(pitch), Math.cos(pitch) * Math.cos(yaw))
        // containment: pull back toward the home shell (stronger the farther
        // out), soft y band
        _rc.subVectors(PLANET_POS, r.pos)
        const err = r.pos.distanceTo(PLANET_POS) - r.homeRadius
        _rw.addScaledVector(_rc.normalize(), THREE.MathUtils.clamp(err / 30, -0.5, 2.2))
        _rw.y += THREE.MathUtils.clamp(-r.pos.y / 90, -0.35, 0.35)
        _rw.normalize()
        // ease the heading toward the steer direction, then advance
        const o = _ro.copy(r.heading)
        r.heading.lerp(_rw, 1 - Math.exp(-delta * 0.8)).normalize()
        r.pos.addScaledVector(r.heading, r.speed * delta)
        // hard radial corridor: keep raiders outside the squadron lane
        _rc.copy(r.pos).sub(PLANET_POS)
        const rad = _rc.length()
        if (rad < RAIDER_MIN_R || rad > RAIDER_MAX_R) {
          const targetR = THREE.MathUtils.clamp(rad, RAIDER_MIN_R, RAIDER_MAX_R)
          _rc.multiplyScalar(1 / Math.max(rad, 1e-4))
          r.pos.copy(PLANET_POS).addScaledVector(_rc, targetR)
          r.heading.addScaledVector(_rc, rad < targetR ? 0.25 : -0.25).normalize()
        }
        // bank into the turn from the signed yaw rate
        _rcr.crossVectors(o, r.heading)
        const ang = o.angleTo(r.heading)
        if (delta > 1e-4) r.bank += (-(_rcr.y * ang / delta) * 1.1 - r.bank) * Math.min(1, delta * 2.5)
        r.bank = THREE.MathUtils.clamp(r.bank, -0.6, 0.6)
        r.group.position.copy(r.pos)
        _rf.addVectors(r.pos, r.heading)
        r.group.lookAt(_rf)
        r.group.rotateZ(r.bank)
        r.engineMat.emissiveIntensity = 0.9 + Math.sin(elapsed * 12 + r.p1) * 0.4
        for (const f of r.flames) {
          f.scale.set(1, 1, 0.7 + 0.45 * (0.5 + 0.5 * Math.sin(elapsed * 14 + r.p2)))
        }
        r.flameMat.opacity = 0.5 + 0.3 * (0.5 + 0.5 * Math.sin(elapsed * 18 + r.p3))
        if (r.beaconMat) r.beaconMat.emissiveIntensity = 0.15 + 2.0 * Math.pow(Math.max(0, Math.sin(elapsed * 2.4 + r.p1)), 6)

        r.hitFlash = Math.max(0, r.hitFlash - delta * 2.4)
        r.hullMat.emissiveIntensity = r.hullEmissiveBase + r.hitFlash * 2.6

        r.trailAcc += delta * 10
        _rf.copy(r.heading).negate()
        while (r.trailAcc >= 1) {
          r.trailAcc -= 1
          const f = r.flames[r.trailIdx++ % r.flames.length]
          f.getWorldPosition(_rc)
          emitTrail(_rc, _rf, 1.8, 1.45, 0.52, 0.2, 0.22 + Math.random() * 0.13, 0.4 + Math.random() * 0.35)
        }
      }
    }

    // ---- laser bolts ----
    const UP = new THREE.Vector3(0, 1, 0)
    const bolts = []
    for (let i = 0; i < 8; i++) {
      const mesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.15, 0.15, 3.0, 6),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color().setRGB(0.62, 1.85, 1.6), transparent: true, opacity: 1,
          blending: THREE.AdditiveBlending, depthWrite: false
        })
      )
      mesh.visible = false
      scene.add(mesh)
      bolts.push({
        mesh, pos: new THREE.Vector3(), prev: new THREE.Vector3(), dir: new THREE.Vector3(),
        target: new THREE.Vector3(), raider: null, life: 0, speed: 110, active: false
      })
    }
    const muzzleFlashes = []
    for (let i = 0; i < 6; i++) {
      const mat = new THREE.SpriteMaterial({
        map: glowTex, transparent: true, opacity: 1,
        blending: THREE.AdditiveBlending, depthWrite: false,
        color: new THREE.Color().setRGB(0.55, 1.8, 1.5)
      })
      const sprite = new THREE.Sprite(mat)
      sprite.visible = false
      scene.add(sprite)
      muzzleFlashes.push({ sprite, mat, life: 0, max: 0.09 })
    }
    let muzzleCursor = 0
    let gunShipCursor = 0
    let boltTimer = 0.9
    const _boltAim = new THREE.Vector3()
    const _boltDir = new THREE.Vector3()
    const _boltSeg = new THREE.Vector3()
    const _boltToT = new THREE.Vector3()
    const _boltClosest = new THREE.Vector3()
    function spawnMuzzleFlash(pos, dir) {
      const f = muzzleFlashes[muzzleCursor++ % muzzleFlashes.length]
      f.sprite.position.copy(pos).addScaledVector(dir, 0.4)
      f.sprite.scale.setScalar(2.4)
      f.mat.opacity = 1
      f.life = f.max
      f.sprite.visible = true
    }
    function fireBolt(elapsed) {
      const b = bolts.find((x) => !x.active)
      if (!b) return
      const ship = ships[gunShipCursor++ % ships.length]
      const muzzle = ship.muzzles[ship.gunIdx++ % ship.muzzles.length]
      muzzle.getWorldPosition(b.pos)
      // aim at the raider nearest the shooter; fall back to a belt rock
      let best = null, bd = Infinity
      for (const r of raiders) {
        const d = r.pos.distanceTo(ship.group.position)
        if (d < bd) { bd = d; best = r }
      }
      b.raider = best
      b.life = 0
      b.speed = 110
      if (best) {
        const lead = b.pos.distanceTo(best.pos) / b.speed
        b.target.copy(best.pos).addScaledVector(best.heading, best.speed * lead * 0.9)
      } else {
        beltRockWorld(elapsed, Math.floor(Math.random() * beltData.length), b.target)
      }
      b.dir.subVectors(b.target, b.pos).normalize()
      b.mesh.position.copy(b.pos)
      b.mesh.quaternion.setFromUnitVectors(UP, b.dir)
      b.active = true
      b.mesh.visible = true
      spawnMuzzleFlash(b.pos, b.dir)
    }
    function updateBolts(elapsed, delta) {
      boltTimer -= delta
      if (boltTimer <= 0) {
        fireBolt(elapsed)
        boltTimer = 0.85 + Math.random() * 1.1
      }
      for (const f of muzzleFlashes) {
        if (f.life <= 0) continue
        f.life = Math.max(0, f.life - delta)
        const k = f.life / f.max
        f.sprite.scale.setScalar(2.4 + (1 - k) * 2.2)
        f.mat.opacity = k
        if (f.life <= 0) f.sprite.visible = false
      }
      for (const b of bolts) {
        if (!b.active) continue
        if (b.raider) {
          // light homing: keep re-leading the moving raider so shots converge
          const leadT = b.pos.distanceTo(b.raider.pos) / b.speed
          _boltAim.copy(b.raider.pos).addScaledVector(b.raider.heading, b.raider.speed * leadT * 0.9)
          _boltDir.subVectors(_boltAim, b.pos)
          const d = _boltDir.length()
          if (d > 1e-4) {
            _boltDir.multiplyScalar(1 / d)
            b.dir.lerp(_boltDir, Math.min(1, delta * 4.5)).normalize()
            b.mesh.quaternion.setFromUnitVectors(UP, b.dir)
          }
          b.target.copy(b.raider.pos)
        }
        b.prev.copy(b.pos)
        b.pos.addScaledVector(b.dir, b.speed * delta)
        b.life += delta
        b.mesh.position.copy(b.pos)

        if (b.raider) {
          // swept closest approach on this frame's segment (no tunneling at low FPS)
          _boltSeg.subVectors(b.pos, b.prev)
          _boltToT.subVectors(b.raider.pos, b.prev)
          const segLenSq = _boltSeg.lengthSq()
          const t = THREE.MathUtils.clamp(_boltToT.dot(_boltSeg) / Math.max(segLenSq, 1e-6), 0, 1)
          _boltClosest.copy(b.prev).addScaledVector(_boltSeg, t)
          if (_boltClosest.distanceToSquared(b.raider.pos) < 9) {
            spawnExplosion(_boltClosest)
            b.raider.hitFlash = 1
            b.active = false
            b.mesh.visible = false
            continue
          }
        } else if (b.pos.distanceTo(b.target) < 3.2) {
          spawnExplosion(b.pos)
          b.active = false
          b.mesh.visible = false
          continue
        }
        if (b.life > 1.8) {
          b.active = false
          b.mesh.visible = false
        }
      }
    }

    // ---- explosions (fireball + shock halo + smoke puff + spark points) ----
    const explosions = []
    const SPARKS = 16
    for (let i = 0; i < 8; i++) {
      const spriteMat = new THREE.SpriteMaterial({
        map: glowTex, transparent: true, opacity: 0.95,
        blending: THREE.AdditiveBlending, depthWrite: false,
        color: new THREE.Color().setRGB(2.2, 1.15, 0.5)
      })
      const sprite = new THREE.Sprite(spriteMat)
      sprite.visible = false
      scene.add(sprite)

      const haloMat = new THREE.SpriteMaterial({
        map: glowTex, transparent: true, opacity: 0.8,
        blending: THREE.AdditiveBlending, depthWrite: false,
        color: new THREE.Color().setRGB(1.35, 1.65, 2.15)
      })
      const halo = new THREE.Sprite(haloMat)
      halo.visible = false
      scene.add(halo)

      const smokeMat = new THREE.SpriteMaterial({
        map: blobTex, transparent: true, opacity: 0.34,
        depthWrite: false, color: 0x35251c
      })
      const smoke = new THREE.Sprite(smokeMat)
      smoke.visible = false
      scene.add(smoke)

      const sparkGeo = new THREE.BufferGeometry()
      sparkGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SPARKS * 3), 3))
      const sparkMat = new THREE.PointsMaterial({
        color: new THREE.Color().setRGB(2.1, 1.25, 0.55), size: 0.8, transparent: true, opacity: 1,
        blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true
      })
      const pts = new THREE.Points(sparkGeo, sparkMat)
      pts.visible = false
      scene.add(pts)
      const vels = []
      for (let s = 0; s < SPARKS; s++) vels.push(new THREE.Vector3())
      explosions.push({
        sprite, spriteMat, halo, haloMat, smoke, smokeMat, pts, sparkMat, vels,
        center: new THREE.Vector3(), life: 1, active: false
      })
    }
    function spawnExplosion(pos) {
      const e = explosions.find((x) => !x.active)
      if (!e) return
      e.active = true
      e.life = 0
      e.center.copy(pos)
      e.sprite.position.copy(pos)
      e.sprite.scale.setScalar(0.7)
      e.spriteMat.opacity = 0.95
      e.halo.position.copy(pos)
      e.halo.scale.setScalar(1.0)
      e.haloMat.opacity = 0.8
      e.haloMat.rotation = Math.random() * Math.PI * 2
      e.smoke.position.copy(pos)
      e.smoke.scale.setScalar(1.4)
      e.smokeMat.opacity = 0.34
      e.smokeMat.rotation = Math.random() * Math.PI * 2
      const attr = e.pts.geometry.attributes.position
      for (let s = 0; s < SPARKS; s++) {
        attr.setXYZ(s, pos.x, pos.y, pos.z)
        e.vels[s].randomDirection().multiplyScalar(7 + Math.random() * 13)
      }
      attr.needsUpdate = true
      e.sparkMat.opacity = 1
      e.sprite.visible = true
      e.halo.visible = true
      e.smoke.visible = true
      e.pts.visible = true
    }
    function updateExplosions(delta) {
      for (const e of explosions) {
        if (!e.active) continue
        e.life += delta
        const fireT = Math.min(1, e.life / 0.75)
        e.sprite.scale.setScalar(0.7 + (1 - (1 - fireT) * (1 - fireT)) * 8.5)
        e.spriteMat.opacity = Math.pow(1 - fireT, 1.6) * 0.95

        const haloEnd = 0.55
        const haloOp = Math.max(0, 1 - e.life / haloEnd)
        e.halo.scale.setScalar(1.0 + (1 - haloOp) * 11)
        e.haloMat.opacity = haloOp * haloOp * 0.8

        const smokeEnd = 1.55
        const smokeT = Math.min(1, e.life / smokeEnd)
        e.smoke.scale.setScalar(1.4 + (1 - (1 - smokeT) * (1 - smokeT)) * 8.5)
        e.smokeMat.opacity = 0.34 * (1 - smokeT) * Math.min(1, e.life / 0.12)
        e.smoke.position.copy(e.center)
        e.smoke.position.y += smokeT * 0.9
        e.smokeMat.rotation += delta * 0.25

        const sparkT = Math.min(1, e.life / 0.9)
        e.sparkMat.opacity = 1 - sparkT
        const attr = e.pts.geometry.attributes.position
        const p = attr.array
        for (let s = 0; s < SPARKS; s++) {
          p[s * 3] += e.vels[s].x * delta
          p[s * 3 + 1] += e.vels[s].y * delta
          p[s * 3 + 2] += e.vels[s].z * delta
          e.vels[s].multiplyScalar(Math.max(0, 1 - delta * 1.2))
        }
        attr.needsUpdate = true

        if (e.life >= smokeEnd) {
          e.active = false
          e.sprite.visible = false
          e.halo.visible = false
          e.smoke.visible = false
          e.pts.visible = false
        }
      }
    }

    // ---- camera focus presets (smooth fly-to + soft follow for moving targets) ----
    const VIEW_DEFS = {
      overview: { cam: [8, 40, 170], target: [-8, 0, -6] },
      planet: { anchor: 'planet', cam: [46, 42, 112], target: [0, -2, 0] },
      ring: { anchor: 'planet', cam: [58, 26, 88], target: [0, -4, 0] },
      outpost: { anchor: 'outpost', cam: [31, 17, -27], target: [0, 2.4, -1.5], following: true },
      ms: { anchor: 'ms', cam: [5.5, 2.8, 12.5], target: [0, 3.3, 0], local: true, following: true },
      squadron: { anchor: 'squadron', cam: [13, 8, 34], target: [0, 0, 0], local: true, following: true }
    }
    const camAnim = { tween: null, followKey: null, prevAnchor: new THREE.Vector3() }
    const _viewCam = new THREE.Vector3()
    const _viewTgt = new THREE.Vector3()
    const _viewCamPos = new THREE.Vector3()
    const _viewTgtPos = new THREE.Vector3()
    const _viewAnchor = new THREE.Vector3()
    const _viewDelta = new THREE.Vector3()
    const _viewQuat = new THREE.Quaternion()
    const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

    function getAnchor(key, out) {
      const def = VIEW_DEFS[key]
      if (!def) return out.copy(PLANET_POS)
      if (def.anchor === 'outpost') return out.copy(outpost.group.position)
      if (def.anchor === 'ms') return out.copy(ms.group.position)
      if (def.anchor === 'squadron') return out.copy(ships[0].group.position)
      return out.copy(PLANET_POS)
    }
    function getViewPose(key, outPos, outTarget) {
      const def = VIEW_DEFS[key]
      if (!def) return
      if (!def.anchor) {
        outPos.fromArray(def.cam)
        outTarget.fromArray(def.target)
        // pull the overview camera back on portrait screens so the ring fits
        if (key === 'overview' && camera.aspect < 1) {
          const pullBack = Math.min(1.65, 1 / Math.max(0.6, Math.sqrt(camera.aspect)))
          _viewTgt.fromArray(def.target)
          outPos.sub(_viewTgt).multiplyScalar(pullBack).add(_viewTgt)
        }
        return
      }
      if (def.anchor === 'planet') {
        outPos.copy(PLANET_POS).add(_viewCam.fromArray(def.cam))
        outTarget.copy(PLANET_POS).add(_viewTgt.fromArray(def.target))
        return
      }
      if (def.anchor === 'outpost') {
        outPos.copy(outpost.group.position).add(_viewCam.fromArray(def.cam))
        outTarget.copy(outpost.group.position).add(_viewTgt.fromArray(def.target))
        return
      }
      const obj = def.anchor === 'ms' ? ms.group : ships[0].group
      obj.updateWorldMatrix(true, false)
      obj.getWorldQuaternion(_viewQuat)
      outPos.fromArray(def.cam).applyQuaternion(_viewQuat).add(obj.position)
      outTarget.fromArray(def.target).applyQuaternion(_viewQuat).add(obj.position)
    }
    function updateCameraFocus(delta) {
      if (camAnim.tween) {
        const tw = camAnim.tween
        tw.t = Math.min(1, tw.t + delta / tw.dur)
        getViewPose(tw.key, _viewCamPos, _viewTgtPos)
        const k = easeInOutCubic(tw.t)
        camera.position.lerpVectors(tw.fromPos, _viewCamPos, k)
        orbit.target.lerpVectors(tw.fromTgt, _viewTgtPos, k)
        if (tw.t >= 1) {
          camAnim.tween = null
          if (VIEW_DEFS[tw.key].following) {
            camAnim.followKey = tw.key
            getAnchor(tw.key, camAnim.prevAnchor)
          }
        }
        return
      }
      if (camAnim.followKey) {
        getAnchor(camAnim.followKey, _viewAnchor)
        _viewDelta.subVectors(_viewAnchor, camAnim.prevAnchor)
        camera.position.add(_viewDelta)
        orbit.target.add(_viewDelta)
        camAnim.prevAnchor.copy(_viewAnchor)
      }
    }
    focusController = (key) => {
      const def = VIEW_DEFS[key]
      if (!def || !camera || !orbit) return
      focusKey.value = key
      autoRotate.value = key === 'overview'
      camAnim.tween = {
        key, t: 0, dur: 1.6,
        fromPos: camera.position.clone(),
        fromTgt: orbit.target.clone()
      }
      camAnim.followKey = null
    }
    const cancelFocusTween = () => {
      if (!camAnim.tween) return
      const key = camAnim.tween.key
      camAnim.tween = null
      if (VIEW_DEFS[key]?.following) {
        camAnim.followKey = key
        getAnchor(key, camAnim.prevAnchor)
      }
    }
    const onFocusPointer = () => cancelFocusTween()
    const onFocusWheel = () => cancelFocusTween()
    const onFocusKeyDown = (e) => {
      if (!['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) return
      if (camAnim.tween || camAnim.followKey) {
        camAnim.tween = null
        camAnim.followKey = null
        if (focusKey.value !== 'overview' && focusKey.value !== 'free') focusKey.value = 'free'
      }
    }
    renderer.domElement.addEventListener('pointerdown', onFocusPointer)
    renderer.domElement.addEventListener('wheel', onFocusWheel, { passive: true })
    window.addEventListener('keydown', onFocusKeyDown)

    let CLOCK_DELTA = 0.016
    const clock = { last: performance.now() }
    function animate() {
      if (disposed) return
      frame = requestAnimationFrame(animate)
      const now = performance.now()
      CLOCK_DELTA = Math.min((now - clock.last) / 1000, 0.05)
      clock.last = now
      const elapsed = clock.last / 1000

      orbit.autoRotate = autoRotate.value && !camAnim.tween
      planet.rotation.y = elapsed * 0.008
      clouds.rotation.y = 1.1 + elapsed * 0.007
      cloudMat.uniforms.uTime.value = elapsed * 0.06
      starSkyMat.uniforms.uTime.value = elapsed
      updateBelt(elapsed)
      updateOutpost(elapsed, CLOCK_DELTA)
      updateMobileSuit(elapsed, CLOCK_DELTA)
      updateSquadron(elapsed, CLOCK_DELTA)
      updateRaiders(elapsed, CLOCK_DELTA)
      updateBolts(elapsed, CLOCK_DELTA)
      updateExplosions(CLOCK_DELTA)
      updateTrails(CLOCK_DELTA)
      for (const m of nebulaMats) m.rotation += CLOCK_DELTA * 0.008
      orbit.update()
      updateCameraFocus(CLOCK_DELTA)
      composer.render()
    }
    animate()

    const onResize = () => {
      const w = container.clientWidth
      const h = container.clientHeight
      const curDpr = Math.min(window.devicePixelRatio, 2)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setPixelRatio(curDpr)
      renderer.setSize(w, h)
      composer.setPixelRatio(curDpr)
      composer.setSize(w, h)
      starSkyMat.uniforms.uPixelRatio.value = curDpr
      trailMat.uniforms.uScale.value = (h * curDpr) / (2 * Math.tan(THREE.MathUtils.degToRad(55 / 2)))
    }
    window.addEventListener('resize', onResize)

    dispose.onCleanup = () => {
      window.removeEventListener('resize', onResize)
      renderer.domElement.removeEventListener('pointerdown', onFocusPointer)
      renderer.domElement.removeEventListener('wheel', onFocusWheel)
      window.removeEventListener('keydown', onFocusKeyDown)
    }
  }

  function dispose() {
    disposed = true
    cancelAnimationFrame(frame)
    dispose.onCleanup?.()
    dispose.onCleanup = null
    focusController = null
    if (!scene) return
    stopCameraMove?.()
    orbit?.dispose()
    scene.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose()
      const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : []
      for (const m of mats) m?.dispose?.()
    })
    composer?.passes?.slice().forEach((pass) => pass.dispose?.())
    composer?.dispose?.()
    composer = null
    bloomPass = null
    for (const t of texAssets) t.dispose()
    renderer?.dispose()
    renderer = scene = camera = orbit = null
  }

  return { init, dispose, autoRotate, toggleAutoRotate, focusOn, focusKey }
}
