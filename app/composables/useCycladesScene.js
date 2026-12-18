import * as THREE from 'three'
import { LoftGeometry } from 'three/addons/geometries/LoftGeometry.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { Reflector } from 'three/addons/objects/Reflector.js'
import { createNoise2D } from 'simplex-noise'
import { createGull, createGullMaterials, createPerchedGull, updateGull, updatePerchedGull } from '../models/gull'

// ---------- layout constants ----------
// FPS walkthrough: the village is designed to be walked, not looked at from one spot.
// street spine runs along Z (x = 0): z = 34 (village entrance) .. z = -19.5 (cliff edge / sea)
const SIDE = 2.7          // half street width
const EYE = 1.66          // eye height
const RADIUS = 0.32       // player collision radius
const MOVE_SPEED = 6.4 // always-on run speed (no walk/sprint toggle)

// walkable union of rects [x1, x2, z1, z2] — movement is clamped to this set.
// rects must OVERLAP their neighbours by > 2*RADIUS or the radius shrink in
// walkable() creates an uncrossable seam between them.
const WALK_RECTS = [
  [-SIDE, SIDE, -19.5, 34],      // main street
  [-6.5, SIDE, -7.5, 1.5],       // bell tower plaza (bulges west)
  [1.9, 8.2, -3.2, -0.8],        // right alley (overlaps street + terrace)
  [6.6, 13.2, -8, 2.5],          // sea terrace (cliff top, east)
  [-7.0, -1.9, 4.8, 7.8],        // left alley dead end (blue door)
  [-11.2, -1.9, -12.5, -8.5],    // shore alley upper leg (overlaps street)
  [-11.2, -7.4, -20, -11.6],     // shore alley north leg (overlaps upper leg)
  [-11.2, -7.4, -31.2, -19.2],   // cliff stairs trench (descends north, ramp height)
  [-26.5, -11.2, -39, -21],      // cove beach west
  [-12.1, -6.1, -39, -30.0],     // cove beach center (trench mouth)
  [-6.9, 2.5, -39, -21]          // cove beach east
]

// cliff stair descent: north-facing ramp from the cliff top (y=0) to the beach
const STAIR = { x1: -11.2, x2: -7.4, zTop: -20, zBot: -30.4, yTop: 0, yBot: -7.2 }
const BEACH_Y = -7.2
const SEA_Y = -8.0

// golden-hour sun low over the north-west sea
const CY_SUN_DIR = new THREE.Vector3(-0.52, 0.19, -0.835).normalize()
const CY_SUN_POS = CY_SUN_DIR.clone().multiplyScalar(340)

const CYCLADES_MODELS = {
  windmill: '/models/cyclades/cyclades-windmill.glb',
  caique: '/models/cyclades/cyclades-caique.glb',
  donkey: '/models/cyclades/cyclades-donkey.glb'
}

// photo spots (teleport + smooth camera glide; walking still works from any spot)
const SPOTS = {
  street: { x: 0, z: 28, yaw: 0, pitch: -0.01 },
  plaza: { x: -0.8, z: 0.0, yaw: 54, pitch: 0.32 },
  taverna: { x: 10.5, z: -2.7, yaw: 176, pitch: 0.04 },
  terrace: { x: 11.4, z: -2.1, yaw: -62, pitch: 0.03 },
  overlook: { x: 0.4, z: -17.6, yaw: 12, pitch: 0.03 },
  cove: { x: -12.4, z: -32.7, yaw: 0, pitch: 0.03 }
}

// ground height at (x, z): cliff top y=0, stairs lerp down along z, beach sits low
function groundY(x, z) {
  if (z >= STAIR.zBot && z <= STAIR.zTop && x >= STAIR.x1 - 0.4 && x <= STAIR.x2 + 0.4) {
    const t = (STAIR.zTop - z) / (STAIR.zTop - STAIR.zBot)
    return STAIR.yTop + (STAIR.yBot - STAIR.yTop) * Math.min(1, Math.max(0, t))
  }
  if (z < STAIR.zTop - 0.4 && x < 2.5) return BEACH_Y
  return 0
}

// ---------- canvas texture helpers ----------

function makeCanvas(size, draw) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  draw(ctx, canvas)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function makeRadialTexture(size, stops) {
  return makeCanvas(size, (ctx) => {
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
    for (const [offset, color] of stops) g.addColorStop(offset, color)
    ctx.fillStyle = g
    ctx.fillRect(0, 0, size, size)
  })
}

function toTex(canvas) {
  const t = new THREE.CanvasTexture(canvas)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}

// linear-space texture (normal maps must stay NoColorSpace)
function toTexLinear(canvas) {
  const t = new THREE.CanvasTexture(canvas)
  t.colorSpace = THREE.NoColorSpace
  t.anisotropy = 8
  return t
}

// deterministic hash so shared wall corners get identical jitter (no cracks)
function vhash(x, y, z) {
  const h = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453
  return (h - Math.floor(h)) * 2 - 1
}

function mulberry32(seed) {
  let a = seed >>> 0
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function makeFbm(seed, octaves = 4) {
  const noise = createNoise2D(mulberry32(seed))
  return (x, y) => {
    let v = 0, amp = 0.5, f = 1, norm = 0
    for (let o = 0; o < octaves; o++) {
      v += noise(x * f, y * f) * amp
      norm += amp
      amp *= 0.5
      f *= 2.1
    }
    return v / norm
  }
}

// Sobel height->normal (OpenGL +Y up), luminance of src canvas used as height
function heightToNormalCanvas(src, strength = 2.0) {
  const w = src.width, h = src.height
  const sctx = src.getContext('2d')
  const sdata = sctx.getImageData(0, 0, w, h).data
  const out = document.createElement('canvas')
  out.width = w
  out.height = h
  const octx = out.getContext('2d')
  const img = octx.createImageData(w, h)
  const dst = img.data
  const sample = (x, y) => {
    const sx = ((x % w) + w) % w
    const sy = ((y % h) + h) % h
    const i = (sy * w + sx) * 4
    return (sdata[i] * 0.299 + sdata[i + 1] * 0.587 + sdata[i + 2] * 0.114) / 255
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1), t = sample(x, y - 1), tr = sample(x + 1, y - 1)
      const l = sample(x - 1, y), r = sample(x + 1, y)
      const bl = sample(x - 1, y + 1), b = sample(x, y + 1), br = sample(x + 1, y + 1)
      const dX = (tr + 2 * r + br) - (tl + 2 * l + bl)
      const dY = (bl + 2 * b + br) - (tl + 2 * t + tr)
      const nx = -dX * strength, ny = dY * strength, nz = 1
      const inv = 1 / Math.hypot(nx, ny, nz)
      const i = (y * w + x) * 4
      dst[i] = ((nx * inv) * 0.5 + 0.5) * 255
      dst[i + 1] = ((ny * inv) * 0.5 + 0.5) * 255
      dst[i + 2] = ((nz * inv) * 0.5 + 0.5) * 255
      dst[i + 3] = 255
    }
  }
  octx.putImageData(img, 0, 0)
  return out
}

// tileable fBm-based normal map texture (for plaster/mortar micro-relief)
function makeTileNormalTex(seed, S = 256, strength = 1.8, repeat = 3) {
  const fbm = makeFbm(seed, 5)
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')
  const img = ctx.createImageData(S, S)
  const d = img.data
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const a = (x / S) * Math.PI * 2, b = (y / S) * Math.PI * 2
      const v = fbm(Math.cos(a) * 3 + Math.cos(b) * 0.7, Math.sin(a) * 3 + Math.sin(b) * 0.7)
      const g = (v * 0.5 + 0.5) * 255
      const i = (y * S + x) * 4
      d[i] = d[i + 1] = d[i + 2] = g
      d[i + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  const tex = toTexLinear(heightToNormalCanvas(c, strength))
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(repeat, repeat)
  return tex
}

// loft a chain of elliptical cross-sections along +X into one solid mesh.
// sections: [{x, cy, cz=0, ry, rz}] — every ring gets `seg` verts, caps sealed.
function makeLoft(sections, seg = 14) {
  const rings = sections.map((s) => {
    const cz = s.cz || 0
    const ring = []
    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * Math.PI * 2
      ring.push(new THREE.Vector3(s.x, s.cy + Math.cos(a) * s.ry, cz + Math.sin(a) * s.rz))
    }
    return ring
  })
  const g = new LoftGeometry(rings, { closed: true, capStart: true, capEnd: true })
  return g
}

// taverna sign board: painted fish + greek lettering over dark wood
function makeSignCanvas(S = 256) {
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#5a4632'
  ctx.fillRect(0, 0, S, S)
  ctx.strokeStyle = 'rgba(0,0,0,0.25)'
  for (let i = 0; i < 8; i++) {
    ctx.lineWidth = 1 + Math.random() * 2
    ctx.beginPath()
    ctx.moveTo(0, (i + Math.random()) * S / 8)
    ctx.lineTo(S, (i + Math.random()) * S / 8)
    ctx.stroke()
  }
  ctx.fillStyle = '#f2ead6'
  ctx.beginPath()
  ctx.ellipse(S * 0.32, S * 0.5, S * 0.16, S * 0.09, 0, 0, Math.PI * 2)
  ctx.moveTo(S * 0.46, S * 0.5)
  ctx.lineTo(S * 0.56, S * 0.38)
  ctx.lineTo(S * 0.56, S * 0.62)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = '#3a2c1c'
  ctx.beginPath()
  ctx.arc(S * 0.24, S * 0.48, S * 0.018, 0, Math.PI * 2)
  ctx.fill()
  ctx.font = `bold ${Math.floor(S * 0.17)}px Georgia, serif`
  ctx.textAlign = 'center'
  ctx.fillText('ΤΑΒΕΡΝΑ', S * 0.62, S * 0.78)
  ctx.strokeStyle = 'rgba(242,234,214,0.85)'
  ctx.lineWidth = 4
  ctx.strokeRect(6, 6, S - 12, S - 12)
  return c
}

// sea foam speckle (tiled alpha texture)
function makeFoamCanvas(S = 256) {
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')
  const fbm = makeFbm(1337, 4)
  const img = ctx.createImageData(S, S)
  const d = img.data
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const a = (x / S) * Math.PI * 2, b = (y / S) * Math.PI * 2
      const v = fbm(Math.cos(a) * 4, Math.sin(a) * 4) * 0.6 + fbm(Math.cos(b) * 4 + 9, Math.sin(b) * 4 + 9) * 0.4
      const i = (y * S + x) * 4
      d[i] = d[i + 1] = d[i + 2] = 255
      d[i + 3] = v > 0.28 ? Math.min(255, (v - 0.28) * 420) : 0
    }
  }
  ctx.putImageData(img, 0, 0)
  return c
}

// ---------- whitewash plaster textures ----------

// limewash wall: mottled white, drip streaks, base grime
function makePlasterCanvas(S = 1024) {
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#f4f1ea'
  ctx.fillRect(0, 0, S, S)
  for (let i = 0; i < 60; i++) {
    const x = Math.random() * S, y = Math.random() * S
    const r = 30 + Math.random() * 110
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    const dark = Math.random() < 0.55
    g.addColorStop(0, dark ? `rgba(190,184,168,${0.10 + Math.random() * 0.16})` : `rgba(255,255,250,${0.12 + Math.random() * 0.2})`)
    g.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = g
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
  for (let i = 0; i < 40; i++) {
    const x = Math.random() * S
    const y0 = Math.random() * S * 0.8
    const len = 20 + Math.random() * 90
    const w = 1 + Math.random() * 3
    const g = ctx.createLinearGradient(0, y0, 0, y0 + len)
    g.addColorStop(0, `rgba(160,152,132,${0.10 + Math.random() * 0.14})`)
    g.addColorStop(1, 'rgba(160,152,132,0)')
    ctx.fillStyle = g
    ctx.fillRect(x, y0, w, len)
  }
  for (let i = 0; i < 5000; i++) {
    ctx.fillStyle = Math.random() < 0.5
      ? `rgba(255,255,255,${0.05 + Math.random() * 0.08})`
      : `rgba(120,112,96,${0.03 + Math.random() * 0.06})`
    ctx.fillRect(Math.random() * S, Math.random() * S, 1 + Math.random(), 1 + Math.random())
  }
  {
    const fbm = makeFbm(42, 5)
    const img = ctx.getImageData(0, 0, S, S)
    const d = img.data
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const v = fbm(x * 0.015, y * 0.015) * 14
        const i = (y * S + x) * 4
        d[i] = Math.max(0, Math.min(255, d[i] + v))
        d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + v))
        d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + v * 0.9))
      }
    }
    ctx.putImageData(img, 0, 0)
  }
  const gB = ctx.createLinearGradient(0, S, 0, S - S * 0.16)
  gB.addColorStop(0, 'rgba(96,88,70,0.30)')
  gB.addColorStop(1, 'rgba(96,88,70,0)')
  ctx.fillStyle = gB
  ctx.fillRect(0, S - S * 0.16, S, S * 0.16)
  const gT = ctx.createLinearGradient(0, 0, 0, S * 0.12)
  gT.addColorStop(0, 'rgba(255,255,255,0.5)')
  gT.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = gT
  ctx.fillRect(0, 0, S, S * 0.12)
  return c
}

function makePlasterBumpCanvas(S = 512) {
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#808080'
  ctx.fillRect(0, 0, S, S)
  for (let i = 0; i < 40; i++) {
    const x = Math.random() * S, y = Math.random() * S
    const r = 20 + Math.random() * 80
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, Math.random() < 0.5 ? 'rgba(255,255,255,0.25)' : 'rgba(0,0,0,0.25)')
    g.addColorStop(1, 'rgba(128,128,128,0)')
    ctx.fillStyle = g
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
  for (let i = 0; i < 3000; i++) {
    ctx.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.14)'
    ctx.fillRect(Math.random() * S, Math.random() * S, 1 + Math.random() * 2, 1 + Math.random() * 2)
  }
  return c
}

// ---------- cobbler's mortar base ----------

function makeMortarCanvas(S = 1024) {
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#ece6d4'
  ctx.fillRect(0, 0, S, S)
  ctx.strokeStyle = 'rgba(120,112,96,0.2)'
  ctx.lineWidth = 2
  for (let i = 0; i < 220; i++) {
    const x = Math.random() * S, y = Math.random() * S
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + (Math.random() - 0.5) * 55, y + (Math.random() - 0.5) * 55)
    ctx.stroke()
  }
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = Math.random() < 0.5
      ? `rgba(120,112,94,${0.05 + Math.random() * 0.08})`
      : `rgba(255,255,255,${0.04 + Math.random() * 0.06})`
    ctx.fillRect(Math.random() * S, Math.random() * S, 1 + Math.random() * 2, 1 + Math.random() * 2)
  }
  return c
}

// ---------- wood ----------

function makeWoodCanvas(base, S = 256) {
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')
  ctx.fillStyle = base
  ctx.fillRect(0, 0, S, S)
  for (let i = 0; i < 40; i++) {
    const y = Math.random() * S
    const g = ctx.createLinearGradient(0, y, 0, y + 8)
    g.addColorStop(0, 'rgba(0,0,0,0)')
    g.addColorStop(0.5, `rgba(0,0,0,${0.08 + Math.random() * 0.14})`)
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, y, S, 8)
  }
  for (let i = 0; i < 12; i++) {
    const x = Math.random() * S, y = Math.random() * S
    ctx.strokeStyle = `rgba(0,0,0,${0.12 + Math.random() * 0.1})`
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.ellipse(x, y, 2 + Math.random() * 5, 1 + Math.random() * 3, Math.random(), 0, Math.PI * 2)
    ctx.stroke()
  }
  const g = ctx.createLinearGradient(0, 0, 0, S)
  g.addColorStop(0, 'rgba(255,255,255,0.08)')
  g.addColorStop(1, 'rgba(30,18,10,0.45)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, S, S)
  return c
}

// ---------- bougainvillea bract + leaf ----------

function makeBractCanvas(S = 64) {
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.random() * 0.7
    const px = S / 2 + Math.cos(a) * S * 0.24
    const py = S / 2 + Math.sin(a) * S * 0.24
    const g = ctx.createRadialGradient(px, py, 0, px, py, S * 0.34)
    g.addColorStop(0, 'rgba(236,44,148,0.98)')
    g.addColorStop(0.55, 'rgba(214,28,138,0.92)')
    g.addColorStop(1, 'rgba(180,16,118,0)')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.ellipse(px, py, S * 0.3, S * 0.22, a, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.fillStyle = 'rgba(255,235,240,0.5)'
  ctx.beginPath()
  ctx.arc(S / 2, S / 2, S * 0.035, 0, Math.PI * 2)
  ctx.fill()
  return c
}

function makeLeafCanvas(S = 32) {
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2)
  g.addColorStop(0, 'rgba(110,160,90,0.7)')
  g.addColorStop(0.7, 'rgba(80,130,70,0.45)')
  g.addColorStop(1, 'rgba(60,110,55,0)')
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.ellipse(S / 2, S / 2, S / 2, S * 0.3, 0.5, 0, Math.PI * 2)
  ctx.fill()
  return c
}

// ---------- terracotta ----------

function makeTerracottaCanvas(S = 128) {
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')
  const g = ctx.createLinearGradient(0, 0, S, S)
  g.addColorStop(0, '#a85a38')
  g.addColorStop(0.5, '#96502f')
  g.addColorStop(1, '#7e4226')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, S, S)
  for (let i = 0; i < 40; i++) {
    const y = Math.random() * S
    ctx.fillStyle = `rgba(60,30,16,${0.06 + Math.random() * 0.1})`
    ctx.fillRect(0, y, S, 1 + Math.random() * 2)
  }
  const hl = ctx.createLinearGradient(0, 0, S, 0)
  hl.addColorStop(0, 'rgba(255,220,190,0.25)')
  hl.addColorStop(0.5, 'rgba(255,220,190,0)')
  ctx.fillStyle = hl
  ctx.fillRect(0, 0, S, S)
  return c
}

// open-water fBm: deep blue base with brightness variation + white glints
// (sampled directly + MirroredRepeat so tiling never shows seams or ring artifacts)
function makeSeaCanvas(S = 512) {
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')
  const fbm = makeFbm(909, 4)
  const img = ctx.createImageData(S, S)
  const d = img.data
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const v = fbm(x * 0.014, y * 0.014) * 0.65 + fbm(x * 0.05 + 40, y * 0.05 + 40) * 0.35
      const k = v * 0.5 + 0.5
      const i = (y * S + x) * 4
      d[i] = 10 + k * 34      // R
      d[i + 1] = 58 + k * 54  // G
      d[i + 2] = 118 + k * 64 // B
      d[i + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  // scattered wave glints
  for (let i = 0; i < 200; i++) {
    const y = Math.random() * S
    const x = Math.random() * S
    const w = 3 + Math.random() * 14
    ctx.fillStyle = `rgba(255,255,255,${0.04 + Math.random() * 0.09})`
    ctx.fillRect(x, y, w, 1)
  }
  return c
}

// beach sand: warm fBm speckle (tileable; wet waterline band is a separate mesh)
function makeSandCanvas(S = 512) {
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')
  const fbm = makeFbm(2024, 4)
  const img = ctx.createImageData(S, S)
  const d = img.data
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const v = fbm(x * 0.02, y * 0.02) * 0.5 + fbm(x * 0.09 + 11, y * 0.09 + 11) * 0.5
      const k = v * 0.5 + 0.5
      const i = (y * S + x) * 4
      d[i] = 196 + k * 44
      d[i + 1] = 178 + k * 40
      d[i + 2] = 142 + k * 34
      d[i + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  for (let i = 0; i < 2400; i++) {
    ctx.fillStyle = Math.random() < 0.5 ? 'rgba(120,96,64,0.14)' : 'rgba(255,248,230,0.14)'
    ctx.fillRect(Math.random() * S, Math.random() * S, 1.5, 1.5)
  }
  return c
}

// soft radial contact shadow (black center -> transparent edge)
function makeContactShadowCanvas(S = 128) {
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2)
  g.addColorStop(0, 'rgba(0,0,0,0.62)')
  g.addColorStop(0.45, 'rgba(0,0,0,0.34)')
  g.addColorStop(0.75, 'rgba(0,0,0,0.12)')
  g.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, S, S)
  return c
}

// wall base grime: damp band fading upward
function makeWallGrimeCanvas(W = 256, H = 128) {
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')
  const g = ctx.createLinearGradient(0, H, 0, 0)
  g.addColorStop(0, 'rgba(58,50,38,0.68)')
  g.addColorStop(0.35, 'rgba(66,58,46,0.42)')
  g.addColorStop(0.72, 'rgba(78,70,56,0.16)')
  g.addColorStop(1, 'rgba(78,70,56,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)
  for (let i = 0; i < 140; i++) {
    ctx.fillStyle = `rgba(48,42,32,${0.04 + Math.random() * 0.12})`
    ctx.fillRect(Math.random() * W, H * 0.35 + Math.random() * H * 0.65, 1 + Math.random() * 2, 2 + Math.random() * 9)
  }
  return c
}

// transparent weathering decal: stains, salt streaks, cracks
function makeWeatheringCanvas(S = 256) {
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')
  for (let i = 0; i < 9; i++) {
    const x = Math.random() * S
    const y = Math.random() * S
    const r = 18 + Math.random() * 72
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, `rgba(68,60,46,${0.07 + Math.random() * 0.15})`)
    g.addColorStop(0.65, `rgba(68,60,46,${0.03 + Math.random() * 0.07})`)
    g.addColorStop(1, 'rgba(68,60,46,0)')
    ctx.fillStyle = g
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
  for (let i = 0; i < 7; i++) {
    const x = Math.random() * S
    const y = Math.random() * S * 0.5
    const len = 35 + Math.random() * 120
    const g = ctx.createLinearGradient(x, y, x, y + len)
    g.addColorStop(0, 'rgba(255,255,250,0.22)')
    g.addColorStop(1, 'rgba(255,255,250,0)')
    ctx.fillStyle = g
    ctx.fillRect(x, y, 2 + Math.random() * 4, len)
  }
  ctx.strokeStyle = 'rgba(52,45,36,0.32)'
  ctx.lineWidth = 1
  for (let i = 0; i < 4; i++) {
    let x = Math.random() * S
    let y = Math.random() * S * 0.35
    ctx.beginPath()
    ctx.moveTo(x, y)
    for (let j = 0; j < 5; j++) {
      x += (Math.random() - 0.5) * 22
      y += 10 + Math.random() * 22
      ctx.lineTo(x, y)
    }
    ctx.stroke()
  }
  return c
}

// shutter with horizontal slats
function makeShutterCanvas(base, S = 128) {
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')
  ctx.fillStyle = base
  ctx.fillRect(0, 0, S, S)
  for (let i = 0; i < 24; i++) {
    ctx.fillStyle = `rgba(0,0,0,${0.03 + Math.random() * 0.08})`
    ctx.fillRect(0, Math.random() * S, S, 1 + Math.random() * 2)
  }
  for (let i = 0; i < 5; i++) {
    const y = S * (0.1 + i * 0.18)
    ctx.fillStyle = 'rgba(0,0,0,0.24)'
    ctx.fillRect(0, y, S, 3)
    ctx.fillStyle = 'rgba(255,255,255,0.1)'
    ctx.fillRect(0, y + 3, S, 2)
  }
  ctx.strokeStyle = 'rgba(0,0,0,0.38)'
  ctx.lineWidth = 7
  ctx.strokeRect(3, 3, S - 6, S - 6)
  return c
}

// awning stripes: cream + aegean blue
function makeAwningCanvas(W = 256, H = 128) {
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')
  const stripe = W / 8
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 ? '#4a8ab0' : '#f6f1e5'
    ctx.fillRect(i * stripe, 0, stripe + 1, H)
  }
  for (let i = 0; i < 400; i++) {
    ctx.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.05)'
    ctx.fillRect(Math.random() * W, Math.random() * H, 1 + Math.random() * 3, 1)
  }
  return c
}

// chalkboard menu
function makeMenuCanvas(S = 128) {
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#22302a'
  ctx.fillRect(0, 0, S, S)
  ctx.strokeStyle = 'rgba(240,230,200,0.75)'
  ctx.lineWidth = 2
  ctx.strokeRect(7, 7, S - 14, S - 14)
  ctx.fillStyle = '#f2ead6'
  ctx.textAlign = 'center'
  ctx.font = 'bold 15px Georgia'
  ctx.fillText('TAVERNA', S / 2, 30)
  ctx.font = '10px Georgia'
  ctx.fillText('grilled octopus', S / 2, 50)
  ctx.fillText('fava  ·  olives', S / 2, 66)
  ctx.fillText('ouzo  ·  wine', S / 2, 82)
  ctx.strokeStyle = 'rgba(240,230,200,0.5)'
  ctx.lineWidth = 1
  for (let i = 0; i < 3; i++) {
    ctx.beginPath()
    ctx.moveTo(S * 0.22, S * 0.6 + i * 14)
    ctx.lineTo(S * 0.78, S * 0.6 + i * 14)
    ctx.stroke()
  }
  return c
}

// enamel house number plate
function makeHouseNumberCanvas(n, S = 64) {
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#f4f1e6'
  ctx.fillRect(0, 0, S, S)
  ctx.fillStyle = '#2a5aa8'
  ctx.fillRect(4, 4, S - 8, S - 8)
  ctx.fillStyle = '#f4f1e6'
  ctx.font = `bold ${Math.floor(S * 0.55)}px Georgia`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(String(n), S / 2, S / 2 + 2)
  return c
}

// window glass: dark interior with a faint sky reflection
function makeWindowGlassCanvas(W = 128, H = 128) {
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')
  const g = ctx.createLinearGradient(0, 0, 0, H)
  g.addColorStop(0, '#2a3c4e')
  g.addColorStop(0.6, '#1a2733')
  g.addColorStop(1, '#101820')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)
  ctx.fillStyle = 'rgba(190,220,240,0.13)'
  ctx.beginPath()
  ctx.moveTo(0, H * 0.12)
  ctx.lineTo(W * 0.45, 0)
  ctx.lineTo(W, H * 0.28)
  ctx.lineTo(0, H * 0.56)
  ctx.closePath()
  ctx.fill()
  return c
}

// simple cloth with folds
function makeClothCanvas(base, S = 64) {
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')
  ctx.fillStyle = base
  ctx.fillRect(0, 0, S, S)
  for (let i = 0; i < 6; i++) {
    const x = Math.random() * S
    const g = ctx.createLinearGradient(x, 0, x + 9, 0)
    g.addColorStop(0, 'rgba(0,0,0,0)')
    g.addColorStop(0.5, 'rgba(0,0,0,0.12)')
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.fillRect(x, 0, 9, S)
  }
  ctx.fillStyle = 'rgba(255,255,255,0.14)'
  ctx.fillRect(0, S - 4, S, 4)
  return c
}

// worn dirt patch for cobbles
function makeDirtCanvas(S = 128) {
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')
  for (let i = 0; i < 6; i++) {
    const x = Math.random() * S
    const y = Math.random() * S
    const r = 18 + Math.random() * 52
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, `rgba(92,78,58,${0.32 + Math.random() * 0.2})`)
    g.addColorStop(0.7, `rgba(92,78,58,${0.14 + Math.random() * 0.1})`)
    g.addColorStop(1, 'rgba(92,78,58,0)')
    ctx.fillStyle = g
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
  for (let i = 0; i < 220; i++) {
    ctx.fillStyle = Math.random() < 0.5 ? 'rgba(70,58,40,0.24)' : 'rgba(160,140,110,0.2)'
    ctx.fillRect(Math.random() * S, Math.random() * S, 1 + Math.random() * 3, 1 + Math.random() * 3)
  }
  return c
}

// grass/weed tuft
function makeWeedCanvas(S = 64) {
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')
  ctx.lineCap = 'round'
  for (let i = 0; i < 14; i++) {
    ctx.strokeStyle = `rgba(${70 + Math.random() * 40},${100 + Math.random() * 40},${45 + Math.random() * 25},${0.7 + Math.random() * 0.25})`
    ctx.lineWidth = 1 + Math.random() * 1.5
    const x = S / 2 + (Math.random() - 0.5) * S * 0.42
    ctx.beginPath()
    ctx.moveTo(x, S)
    ctx.quadraticCurveTo(x + (Math.random() - 0.5) * 24, S * 0.55, x + (Math.random() - 0.5) * 32, S * 0.08 + Math.random() * S * 0.25)
    ctx.stroke()
  }
  return c
}

// flagstone paving: cut slabs in courses with darker grout (subtle, reads as stone at distance)
function makeFlagstoneCanvas(S = 512) {
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#c9c1ac'
  ctx.fillRect(0, 0, S, S)
  const shades = ['#ddd5c0', '#d6cdb8', '#e2dac6', '#d0c7b2', '#d9d1bd']
  let y = -8
  while (y < S) {
    const h = 26 + Math.random() * 18
    let x = -14 - Math.random() * 40
    while (x < S) {
      const w = 44 + Math.random() * 60
      ctx.fillStyle = shades[Math.floor(Math.random() * shades.length)]
      ctx.beginPath()
      const j = 3
      const bx = x + 2, by = y + 2, bw = w - 4, bh = h - 4
      const corners = [
        [bx + Math.random() * j, by + Math.random() * j],
        [bx + bw - Math.random() * j, by + Math.random() * j],
        [bx + bw - Math.random() * j, by + bh - Math.random() * j],
        [bx + Math.random() * j, by + bh - Math.random() * j]
      ]
      ctx.moveTo(corners[0][0], corners[0][1])
      for (let k = 1; k < 4; k++) ctx.lineTo(corners[k][0], corners[k][1])
      ctx.closePath()
      ctx.fill()
      for (let m = 0; m < 14; m++) {
        ctx.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.05)'
        ctx.fillRect(bx + Math.random() * bw, by + Math.random() * bh, 1.5, 1.5)
      }
      x += w
    }
    y += h
  }
  return c
}

// rectangular panel with a centered round-top arch opening (extruded, walk-under friendly)
function archWallGeo(w, h, aw, ah, depth) {
  const s = new THREE.Shape()
  s.moveTo(-w / 2, 0)
  s.lineTo(w / 2, 0)
  s.lineTo(w / 2, h)
  s.lineTo(-w / 2, h)
  s.closePath()
  const hole = new THREE.Path()
  const r = aw / 2
  const cy = ah - r
  hole.moveTo(r, 0)
  hole.lineTo(r, cy)
  hole.absarc(0, cy, r, 0, Math.PI, false)
  hole.lineTo(-r, 0)
  hole.closePath()
  s.holes.push(hole)
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 20 })
  g.translate(0, 0, -depth / 2)
  return g
}

// ---------- scene ----------

export function useCycladesScene(containerRef) {
  let renderer, scene, camera, frame, disposed = false, composer, bloomPass
  const texAssets = []
  let swayUniforms = []
  let bells = null
  let gulls = null
  let perchedGull = null
  let gullMaterials = null
  let extraPerched = []
  let laundryGroups = null
  let flames = null
  let seaMapRef = null
  let seaReflector = null
  let foamMapRef = null
  let sunPathMats = []
  let windmill = null
  let windmillSails = null
  let caique = null
  let caiqueLight = null
  const caiqueSmoke = []
  let donkey = null
  let critters = []
  let beachFire = null
  const spotKey = ref('street')
  const spotFade = ref(false)
  let spotTimers = []
  let spotOnRef = null

  // shared materials, built once in init
  const M = {}

  // FPS controller state
  const ctrl = {
    yaw: 0, pitch: -0.02,
    pos: new THREE.Vector3(0, 0, 30),
    vel: new THREE.Vector3(),
    keys: new Set(),
    drag: false, lx: 0, ly: 0,
    bob: 0, bobAmp: 0
  }
  let cleanupInput = null

  function init() {
    if (!containerRef.value) return
    const container = containerRef.value
    const width = container.clientWidth
    const height = container.clientHeight

    const dpr = Math.min(window.devicePixelRatio, 2)
    renderer = new THREE.WebGLRenderer({ antialias: true })
    renderer.setSize(width, height)
    renderer.setPixelRatio(dpr)
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 0.98
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFShadowMap
    container.appendChild(renderer.domElement)

    scene = new THREE.Scene()
    scene.background = new THREE.Color(0xf0b184)
    scene.fog = new THREE.Fog(0xf1b28a, 85, 520)

    // first-person camera: YXZ euler (yaw around world up, then pitch)
    camera = new THREE.PerspectiveCamera(72, width / height, 0.1, 700)
    camera.rotation.order = 'YXZ'

    composer = new EffectComposer(renderer)
    composer.setPixelRatio(dpr)
    composer.setSize(width, height)
    composer.addPass(new RenderPass(scene, camera))
    bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.18, 0.42, 0.92)
    composer.addPass(bloomPass)
    composer.addPass(new OutputPass())

    // debug: ?pos=x,z,yawDeg overrides the spawn point/facing
    if (typeof window !== 'undefined') {
      const m = new URLSearchParams(window.location.search).get('pos')
      if (m) {
        const p = m.split(',').map(Number)
        if (p.length === 3 && p.every((n) => Number.isFinite(n))) {
          ctrl.pos.set(p[0], groundY(p[0], p[1]), p[1])
          ctrl.yaw = p[2] * Math.PI / 180
          spotKey.value = 'free'
        }
      }
    }

    setupInput(renderer.domElement)

    // ---- lights: golden-hour sun low over the north-west sea ----
    scene.add(new THREE.AmbientLight(0x5a4b6e, 0.44))
    scene.add(new THREE.HemisphereLight(0xa9c2ee, 0x9a6e52, 0.64))
    const sun = new THREE.DirectionalLight(0xffb26a, 2.35)
    sun.position.copy(CY_SUN_DIR).multiplyScalar(110)
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    sun.shadow.camera.left = -44
    sun.shadow.camera.right = 44
    sun.shadow.camera.top = 44
    sun.shadow.camera.bottom = -44
    sun.shadow.camera.near = 5
    sun.shadow.camera.far = 260
    sun.shadow.bias = -0.0005
    sun.shadow.normalBias = 0.03
    scene.add(sun)
    // warm sky/bounce fill from the east so shaded whitewash stays readable
    const fill = new THREE.DirectionalLight(0xb58f98, 0.62)
    fill.position.set(40, 26, 30)
    scene.add(fill)

    // warm bounce in the plaza + terrace lantern glow + soft cove fill
    const plazaLight = new THREE.PointLight(0xffc890, 20, 26, 2)
    plazaLight.position.set(-2, 4.5, -3)
    scene.add(plazaLight)
    const terraceLight = new THREE.PointLight(0xffbd7e, 9, 11, 2)
    terraceLight.position.set(11.8, 2.4, 0.9)
    scene.add(terraceLight)
    const coveFill = new THREE.PointLight(0xffb47c, 16, 34, 2)
    coveFill.position.set(-13, BEACH_Y + 4, -32)
    scene.add(coveFill)

    // ---- sunset sky dome + low sun glow ----
    {
      const skyGeo = new THREE.SphereGeometry(420, 32, 18)
      const skyMat = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          top: { value: new THREE.Color(0x1e2c58) },
          mid: { value: new THREE.Color(0x8a5478) },
          bot: { value: new THREE.Color(0xffb678) },
          deep: { value: new THREE.Color(0x2a4660) },
          sunDir: { value: CY_SUN_DIR }
        },
        vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: `
          varying vec3 vP; uniform vec3 top; uniform vec3 mid; uniform vec3 bot; uniform vec3 deep; uniform vec3 sunDir;
          void main(){
            vec3 d = normalize(vP);
            float h = d.y;
            vec3 c = mix(bot, mid, smoothstep(-0.02, 0.22, h));
            c = mix(c, top, smoothstep(0.18, 0.72, h));
            vec3 under = mix(deep, bot, 0.35);
            c = mix(under, c, smoothstep(-0.12, 0.02, h));
            float s = max(dot(d, normalize(sunDir)), 0.0);
            if (h > 0.0) {
              vec2 sp = d.xz / (h + 0.22);
              float n = sin(sp.x * 1.3 + sin(sp.y * 0.9 + 0.6) * 1.6) * 0.5 + 0.5;
              n *= sin(sp.y * 2.2 - sp.x * 0.5 + 1.7) * 0.5 + 0.5;
              n += 0.3 * (sin(sp.x * 3.9 + sp.y * 2.1 + 0.2) * 0.5 + 0.5);
              float cloud = smoothstep(0.52, 0.93, n) * smoothstep(0.015, 0.08, h) * (1.0 - smoothstep(0.38, 0.72, h));
              vec3 cloudCol = mix(vec3(0.36, 0.15, 0.3), vec3(1.28, 0.56, 0.32), pow(1.0 - clamp(h * 2.1, 0.0, 1.0), 1.5));
              cloudCol = mix(cloudCol, vec3(1.5, 0.9, 0.52), pow(s, 5.0) * 0.7);
              c = mix(c, cloudCol, cloud * 0.6);
            }
            c += vec3(1.0, 0.66, 0.36) * (pow(s, 80.0) * 0.55 + pow(s, 10.0) * 0.16);
            gl_FragColor = vec4(c, 1.0);
          }`
      })
      scene.add(new THREE.Mesh(skyGeo, skyMat))
      const sunTex = makeRadialTexture(128, [
        [0, 'rgba(255,252,240,1)'],
        [0.22, 'rgba(255,236,190,0.92)'],
        [0.5, 'rgba(255,188,110,0.45)'],
        [1, 'rgba(255,140,70,0)']
      ])
      texAssets.push(sunTex)
      const sunGlow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: sunTex, color: new THREE.Color().setRGB(1.25, 0.78, 0.42),
        transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false, fog: false
      }))
      sunGlow.position.copy(CY_SUN_POS)
      sunGlow.scale.setScalar(34)
      scene.add(sunGlow)
      const sunHalo = new THREE.Sprite(new THREE.SpriteMaterial({
        map: sunTex, color: 0xffb064, transparent: true, opacity: 0.1,
        blending: THREE.AdditiveBlending, depthWrite: false, fog: false
      }))
      sunHalo.position.copy(CY_SUN_POS)
      sunHalo.scale.setScalar(110)
      scene.add(sunHalo)
    }

    // ---- shared materials ----
    const plasterTex = toTex(makePlasterCanvas())
    const plasterBump = toTex(makePlasterBumpCanvas())
    const plasterNormal = toTexLinear(heightToNormalCanvas(makePlasterBumpCanvas(), 2.6))
    plasterNormal.wrapS = plasterNormal.wrapT = THREE.RepeatWrapping
    plasterNormal.repeat.set(3, 3)
    texAssets.push(plasterTex, plasterBump, plasterNormal)
    M.plaster = new THREE.MeshStandardMaterial({
      map: plasterTex, bumpMap: plasterBump, bumpScale: 0.25,
      normalMap: plasterNormal, normalScale: new THREE.Vector2(0.8, 0.8),
      color: 0xffffff, roughness: 0.92, metalness: 0
    })
    M.plasterDark = new THREE.MeshStandardMaterial({
      map: plasterTex, bumpMap: plasterBump, bumpScale: 0.2,
      normalMap: plasterNormal, normalScale: new THREE.Vector2(0.7, 0.7),
      color: 0xd8d2c4, roughness: 0.95
    })
    M.white = new THREE.MeshStandardMaterial({ color: 0xfdfcf6, roughness: 0.85 })
    M.wood = new THREE.MeshStandardMaterial({ map: toTex(makeWoodCanvas('#7a5a38')), roughness: 0.8 })
    M.woodDark = new THREE.MeshStandardMaterial({ map: toTex(makeWoodCanvas('#5a4632')), roughness: 0.85 })
    M.shutter = new THREE.MeshStandardMaterial({ map: toTex(makeShutterCanvas('#2e6b6b')), roughness: 0.75 })
    M.woodShutter = new THREE.MeshStandardMaterial({ map: toTex(makeShutterCanvas('#7a5a38')), roughness: 0.8 })
    M.windowGlass = new THREE.MeshStandardMaterial({
      map: toTex(makeWindowGlassCanvas()), roughness: 0.16, metalness: 0.15,
      emissive: 0xffa64a, emissiveIntensity: 0.4
    })
    M.blue = new THREE.MeshStandardMaterial({ color: 0x2a5aa8, roughness: 0.55 })
    M.dome = new THREE.MeshStandardMaterial({ color: 0x3f6fb5, roughness: 0.5 })
    M.terra = new THREE.MeshStandardMaterial({ map: toTex(makeTerracottaCanvas()), roughness: 0.85 })
    M.leaf = new THREE.MeshStandardMaterial({ map: toTex(makeLeafCanvas()), alphaTest: 0.3, side: THREE.DoubleSide, roughness: 0.8 })
    const sandTex = toTex(makeSandCanvas())
    sandTex.wrapS = sandTex.wrapT = THREE.MirroredRepeatWrapping
    sandTex.repeat.set(6, 4)
    texAssets.push(sandTex)
    M.sand = new THREE.MeshStandardMaterial({ map: sandTex, roughness: 0.96 })
    M.wetSand = new THREE.MeshStandardMaterial({ color: 0x9b8a6a, roughness: 0.55, transparent: true, opacity: 0.5 })
    M.rock = new THREE.MeshStandardMaterial({ color: 0x8d8578, roughness: 0.95 })
    M.driftwood = new THREE.MeshStandardMaterial({ color: 0x8a7a66, roughness: 0.9 })

    // detail-pass materials: contact shadows, weathering, trim, taverna, laundry
    M.contactShadow = new THREE.MeshBasicMaterial({ map: toTex(makeContactShadowCanvas()), transparent: true, depthWrite: false, opacity: 0.9 })
    M.wallGrime = new THREE.MeshBasicMaterial({ map: toTex(makeWallGrimeCanvas()), transparent: true, depthWrite: false, opacity: 0.95 })
    M.weathering = new THREE.MeshBasicMaterial({ map: toTex(makeWeatheringCanvas()), transparent: true, depthWrite: false, opacity: 0.8 })
    M.dirt = new THREE.MeshBasicMaterial({ map: toTex(makeDirtCanvas()), transparent: true, depthWrite: false, opacity: 0.95 })
    M.weed = new THREE.MeshStandardMaterial({ map: toTex(makeWeedCanvas()), alphaTest: 0.3, side: THREE.DoubleSide, roughness: 0.9 })
    M.iron = new THREE.MeshStandardMaterial({ color: 0x3a3a36, roughness: 0.55, metalness: 0.55 })
    M.downspout = new THREE.MeshStandardMaterial({ color: 0xa8a49a, roughness: 0.7, metalness: 0.1 })
    M.cable = new THREE.MeshStandardMaterial({ color: 0x2a2724, roughness: 0.7 })
    M.awning = new THREE.MeshStandardMaterial({ map: toTex(makeAwningCanvas()), side: THREE.DoubleSide, roughness: 0.82 })
    M.menu = new THREE.MeshStandardMaterial({ map: toTex(makeMenuCanvas()), roughness: 0.8 })
    M.plantGreen = new THREE.MeshStandardMaterial({ color: 0x4e7a3d, roughness: 0.9 })
    M.geranium = new THREE.MeshStandardMaterial({ color: 0xc23a4a, roughness: 0.75 })
    M.soil = new THREE.MeshStandardMaterial({ color: 0x3a2c1c, roughness: 0.98 })
    M.bottleGreen = new THREE.MeshStandardMaterial({ color: 0x2a5a32, roughness: 0.25, metalness: 0.1 })
    M.glassCup = new THREE.MeshStandardMaterial({ color: 0xe8f0f0, roughness: 0.12, metalness: 0.05, transparent: true, opacity: 0.55 })
    M.bulb = new THREE.MeshStandardMaterial({ color: 0xffd9a0, emissive: 0xffa845, emissiveIntensity: 3.4, roughness: 0.4 })
    M.laundryWhite = new THREE.MeshStandardMaterial({ map: toTex(makeClothCanvas('#f2efe4')), side: THREE.DoubleSide, roughness: 0.9 })
    M.laundryBlue = new THREE.MeshStandardMaterial({ map: toTex(makeClothCanvas('#6f9fc4')), side: THREE.DoubleSide, roughness: 0.9 })
    M.laundryRed = new THREE.MeshStandardMaterial({ map: toTex(makeClothCanvas('#b45a50')), side: THREE.DoubleSide, roughness: 0.9 })
    texAssets.push(
      M.wood.map, M.woodDark.map, M.shutter.map, M.woodShutter.map, M.terra.map, M.leaf.map,
      M.windowGlass.map, M.contactShadow.map, M.wallGrime.map, M.weathering.map, M.dirt.map,
      M.weed.map, M.awning.map, M.menu.map,
      M.laundryWhite.map, M.laundryBlue.map, M.laundryRed.map
    )

    // ---- build ----
    createGround()
    createSea()
    createBeach()
    createTown()
    createShorePath()
    createBellTower()
    createArchway()
    createWindows()
    createBougainvillea()
    createProps()
    createTaverna()
    createLaundry()
    createFauna()
    // golden-hour detail pass
    createSunPath()
    createPlazaLights()
    createBeachDressing()
    createBeachFire()
    createCats()
    loadCycladesAssets()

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
    }
    window.addEventListener('resize', onResize)
    dispose.onCleanup = () => {
      window.removeEventListener('resize', onResize)
      cleanupInput?.()
    }

    // ---- animation ----
    const clock = { last: performance.now() }
    function animate() {
      if (disposed) return
      frame = requestAnimationFrame(animate)
      const now = performance.now()
      const delta = Math.min((now - clock.last) / 1000, 0.05)
      clock.last = now
      const elapsed = clock.last / 1000

      for (const u of swayUniforms) u.value = elapsed
      if (bells) {
        bells.forEach((b, i) => {
          b.rotation.x = Math.sin(elapsed * 1.6 + i * 1.7) * 0.14
          b.rotation.z = Math.cos(elapsed * 1.3 + i * 2.1) * 0.09
        })
      }
      if (gulls) for (const g of gulls) updateGullFlight(g, elapsed)
      if (perchedGull) updatePerchedGull(perchedGull, elapsed)
      if (laundryGroups) {
        laundryGroups.forEach((g, i) => {
          g.rotation.z = Math.sin(elapsed * 1.1 + i * 1.7) * 0.06
        })
      }
      if (flames) for (const f of flames) f.material.emissiveIntensity = 3.3 + Math.sin(elapsed * 13 + f.userData.i) * 0.8
      if (seaMapRef) seaMapRef.offset.x += delta * 0.003
      if (foamMapRef) foamMapRef.offset.x -= delta * 0.012

      updateCycladesLife(elapsed, delta)
      updateController(delta)
      composer.render()
    }
    animate()
  }

  // ---------- FPS controller: drag-look + WASD, clamped to WALK_RECTS ----------

  function pointWalkable(x, z) {
    for (const [x1, x2, z1, z2] of WALK_RECTS) {
      if (x >= x1 && x <= x2 && z >= z1 && z <= z2) return true
    }
    return false
  }

  // test the player's whole footprint against the raw walk-rect union so overlapping
  // rects (doorways / alley junctions) never create narrow seams that snag or slow movement
  const _WALK_SAMPLES = []
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2
    _WALK_SAMPLES.push([Math.cos(a) * RADIUS, Math.sin(a) * RADIUS])
  }
  function walkable(x, z) {
    if (!pointWalkable(x, z)) return false
    for (const [ox, oz] of _WALK_SAMPLES) {
      if (!pointWalkable(x + ox, z + oz)) return false
    }
    return true
  }

  function cancelSpot() {
    for (const t of spotTimers) clearTimeout(t)
    spotTimers = []
    spotFade.value = false
    if (spotKey.value !== 'free') spotKey.value = 'free'
  }

  function teleportToSpot(key) {
    const s = SPOTS[key]
    if (!s) return
    spotKey.value = key
    ctrl.keys.clear()
    ctrl.vel.set(0, 0, 0)
    spotFade.value = true
    for (const t of spotTimers) clearTimeout(t)
    spotTimers = []
    spotTimers.push(setTimeout(() => {
      if (disposed) return
      ctrl.pos.set(s.x, groundY(s.x, s.z), s.z)
      ctrl.yaw = s.yaw * Math.PI / 180
      ctrl.pitch = s.pitch
      ctrl.vel.set(0, 0, 0)
      camera.position.set(ctrl.pos.x, ctrl.pos.y + EYE, ctrl.pos.z)
      camera.rotation.set(ctrl.pitch, ctrl.yaw, 0)
    }, 170))
    spotTimers.push(setTimeout(() => {
      if (disposed) return
      spotFade.value = false
    }, 290))
  }
  spotOnRef = teleportToSpot

  function setupInput(dom) {
    const MOVE_CODES = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'])
    const isEditable = (t) => t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)
    const onKeyDown = (e) => {
      if (isEditable(e.target)) return
      if (!MOVE_CODES.has(e.code)) return
      e.preventDefault()
      // ignore OS auto-repeat: re-running cancelSpot on every repeat used to zero velocity
      if (e.repeat || ctrl.keys.has(e.code)) return
      ctrl.keys.add(e.code)
      cancelSpot()
    }
    const onKeyUp = (e) => ctrl.keys.delete(e.code)
    const onBlur = () => ctrl.keys.clear()
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)

    const onDown = (e) => {
      ctrl.drag = true
      ctrl.lx = e.clientX
      ctrl.ly = e.clientY
      dom.setPointerCapture?.(e.pointerId)
    }
    const onMove = (e) => {
      if (!ctrl.drag) return
      const dx = e.clientX - ctrl.lx
      const dy = e.clientY - ctrl.ly
      ctrl.lx = e.clientX
      ctrl.ly = e.clientY
      if (dx !== 0 || dy !== 0) cancelSpot()
      ctrl.yaw -= dx * 0.0038
      ctrl.pitch = Math.max(-1.45, Math.min(1.45, ctrl.pitch - dy * 0.0038))
    }
    const onUp = () => { ctrl.drag = false }
    dom.addEventListener('pointerdown', onDown)
    dom.addEventListener('pointermove', onMove)
    dom.addEventListener('pointerup', onUp)
    dom.addEventListener('pointerleave', onUp)

    cleanupInput = () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
      dom.removeEventListener('pointerdown', onDown)
      dom.removeEventListener('pointermove', onMove)
      dom.removeEventListener('pointerup', onUp)
      dom.removeEventListener('pointerleave', onUp)
    }
  }

  const _fw = new THREE.Vector3()
  const _rt = new THREE.Vector3()
  const _tv = new THREE.Vector3()

  function updateController(dt) {
    // arrow-key look
    if (ctrl.keys.has('ArrowLeft')) ctrl.yaw += 1.9 * dt
    if (ctrl.keys.has('ArrowRight')) ctrl.yaw -= 1.9 * dt
    if (ctrl.keys.has('ArrowUp')) ctrl.pitch = Math.min(1.45, ctrl.pitch + 1.4 * dt)
    if (ctrl.keys.has('ArrowDown')) ctrl.pitch = Math.max(-1.45, ctrl.pitch - 1.4 * dt)

    // WASD on the ground plane
    const f = (ctrl.keys.has('KeyW') ? 1 : 0) - (ctrl.keys.has('KeyS') ? 1 : 0)
    const s = (ctrl.keys.has('KeyD') ? 1 : 0) - (ctrl.keys.has('KeyA') ? 1 : 0)
    _fw.set(-Math.sin(ctrl.yaw), 0, -Math.cos(ctrl.yaw))
    _rt.set(Math.cos(ctrl.yaw), 0, -Math.sin(ctrl.yaw))
    _tv.set(0, 0, 0)
    if (f || s) {
      _tv.addScaledVector(_fw, f).addScaledVector(_rt, s)
      if (_tv.lengthSq() > 0) _tv.normalize().multiplyScalar(MOVE_SPEED)
    }
    const k = 1 - Math.exp(-14 * dt)
    ctrl.vel.lerp(_tv, k)

    const nx = ctrl.pos.x + ctrl.vel.x * dt
    const nz = ctrl.pos.z + ctrl.vel.z * dt
    if (walkable(nx, nz)) {
      ctrl.pos.x = nx
      ctrl.pos.z = nz
    } else if (walkable(nx, ctrl.pos.z)) {
      ctrl.pos.x = nx
    } else if (walkable(ctrl.pos.x, nz)) {
      ctrl.pos.z = nz
    }

    // follow the ground height smoothly (stairs ramp, beach); no head bob for comfortable walking
    const gy = groundY(ctrl.pos.x, ctrl.pos.z)
    ctrl.pos.y += (gy - ctrl.pos.y) * Math.min(1, 12 * dt)

    camera.position.set(ctrl.pos.x, ctrl.pos.y + EYE, ctrl.pos.z)
    camera.rotation.set(ctrl.pitch, ctrl.yaw, 0)
  }

  // ---------- detail helpers: contact shadows, grime, trim, pipes, props ----------

  function addContactShadow(x, z, sx, sz, y = 0.012) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), M.contactShadow)
    m.rotation.x = -Math.PI / 2
    m.scale.set(sx, sz, 1)
    m.position.set(x, y, z)
    m.renderOrder = 2
    scene.add(m)
  }

  function addWallBaseGrime(x, z, width, ry, y = 0.25, height = 0.6) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), M.wallGrime)
    m.scale.set(width, height, 1)
    m.position.set(x, y, z)
    m.rotation.y = ry
    m.renderOrder = 1
    scene.add(m)
  }

  function addWeatheringDecal(x, z, width, height, ry, y) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), M.weathering)
    m.scale.set(width, height, 1)
    m.position.set(x, y, z)
    m.rotation.y = ry
    m.renderOrder = 1
    scene.add(m)
  }

  function addDownspout(x, z, height, dir = 1) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, height, 8), M.downspout)
    pipe.position.set(x, height / 2, z)
    pipe.castShadow = true
    scene.add(pipe)
    const elbow = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.28, 8), M.downspout)
    elbow.rotation.z = Math.PI / 2
    elbow.position.set(x + dir * 0.14, 0.12, z)
    elbow.castShadow = true
    scene.add(elbow)
    for (const y of [1.5, 3.0, height - 0.7]) {
      const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 0.1), M.iron)
      bracket.position.set(x, y, z)
      scene.add(bracket)
    }
  }

  function addCable(points, radius = 0.012) {
    const curve = new THREE.CatmullRomCurve3(points)
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, radius, 5, false), M.cable)
    scene.add(tube)
  }

  function addPottedPlant(x, z, scale = 1, flower = true) {
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.28 * scale, 0.22 * scale, 0.42 * scale, 10), M.terra)
    pot.position.set(x, 0.21 * scale, z)
    pot.castShadow = true
    scene.add(pot)
    const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.25 * scale, 0.25 * scale, 0.03 * scale, 10), M.soil)
    soil.position.set(x, 0.41 * scale, z)
    scene.add(soil)
    const bush = new THREE.Mesh(new THREE.SphereGeometry(0.28 * scale, 10, 8), M.plantGreen)
    bush.position.set(x, 0.6 * scale, z)
    bush.scale.set(1, 0.9, 1)
    bush.castShadow = true
    scene.add(bush)
    if (flower) {
      for (let i = 0; i < 5; i++) {
        const f = new THREE.Mesh(new THREE.SphereGeometry(0.035 * scale, 6, 5), M.geranium)
        const a = Math.random() * Math.PI * 2
        const r = 0.22 * scale
        f.position.set(x + Math.cos(a) * r, 0.66 * scale + Math.random() * 0.1 * scale, z + Math.sin(a) * r)
        scene.add(f)
      }
    }
    addContactShadow(x, z, 0.9 * scale, 0.9 * scale)
  }

  function createLaundry() {
    const lineZ = 8.5
    const points = [
      new THREE.Vector3(-2.7, 3.8, lineZ),
      new THREE.Vector3(0, 3.4, lineZ + 0.1),
      new THREE.Vector3(2.7, 3.7, lineZ)
    ]
    const curve = new THREE.CatmullRomCurve3(points)
    const line = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.01, 4, false), M.cable)
    scene.add(line)

    const cloths = [
      { t: 0.2, mat: M.laundryWhite, w: 0.7, h: 0.9 },
      { t: 0.38, mat: M.laundryBlue, w: 0.55, h: 0.7 },
      { t: 0.55, mat: M.laundryWhite, w: 0.6, h: 0.8 },
      { t: 0.72, mat: M.laundryRed, w: 0.5, h: 0.65 }
    ]
    laundryGroups = []
    for (const c of cloths) {
      const p = curve.getPoint(c.t)
      const g = new THREE.Group()
      g.position.copy(p)
      g.rotation.y = (Math.random() - 0.5) * 0.12
      const cloth = new THREE.Mesh(new THREE.PlaneGeometry(c.w, c.h), c.mat)
      cloth.position.y = -c.h / 2
      cloth.castShadow = true
      g.add(cloth)
      for (const sx of [-c.w / 2 + 0.04, c.w / 2 - 0.04]) {
        const pin = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.08, 0.03), M.woodDark)
        pin.position.set(sx, 0, 0.01)
        g.add(pin)
      }
      scene.add(g)
      laundryGroups.push(g)
    }
  }

  function createTaverna() {
    // striped awning over the terrace taverna front
    const canopy = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 2.2), M.awning)
    canopy.rotation.x = -Math.PI / 2 - 0.12
    canopy.position.set(9.9, 2.72, 1.4)
    canopy.castShadow = true
    scene.add(canopy)

    const valance = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 0.28), M.awning)
    valance.position.set(9.9, 2.48, 0.3)
    valance.rotation.y = Math.PI
    scene.add(valance)

    for (const x of [7.35, 12.45]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 2.55, 8), M.woodDark)
      pole.position.set(x, 1.275, 0.3)
      pole.castShadow = true
      scene.add(pole)
    }
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 5.2, 8), M.woodDark)
    rod.rotation.z = Math.PI / 2
    rod.position.set(9.9, 2.5, 0.3)
    scene.add(rod)

    // tables + chairs under the awning
    for (const [tx, tz] of [[8.7, 1.0], [11.4, 0.7]]) {
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.05, 16), M.wood)
      top.position.set(tx, 0.76, tz)
      top.castShadow = true
      scene.add(top)
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.74, 8), M.iron)
      leg.position.set(tx, 0.37, tz)
      scene.add(leg)
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.04, 12), M.iron)
      base.position.set(tx, 0.02, tz)
      scene.add(base)
      addContactShadow(tx, tz, 1.3, 1.3)

      for (const dx of [-0.75, 0.75]) {
        const cx = tx + dx
        const seat = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.05, 0.42), M.wood)
        seat.position.set(cx, 0.46, tz)
        seat.castShadow = true
        scene.add(seat)
        const back = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.5, 0.42), M.wood)
        back.position.set(cx + (dx > 0 ? 0.18 : -0.18), 0.72, tz)
        back.castShadow = true
        scene.add(back)
        for (const [lx, lz] of [[-0.16, -0.16], [0.16, -0.16], [-0.16, 0.16], [0.16, 0.16]]) {
          const leg2 = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.44, 0.04), M.woodDark)
          leg2.position.set(cx + lx, 0.22, tz + lz)
          scene.add(leg2)
        }
        addContactShadow(cx, tz, 0.6, 0.6)
      }

      const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.22, 8), M.bottleGreen)
      bottle.position.set(tx + 0.15, 0.89, tz - 0.1)
      scene.add(bottle)
      for (const [gx, gz] of [[tx - 0.15, tz + 0.1], [tx + 0.05, tz + 0.15]]) {
        const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.02, 0.1, 8), M.glassCup)
        glass.position.set(gx, 0.83, gz)
        scene.add(glass)
      }
    }

    // chalkboard menu beside the taverna door
    const menuFrame = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.82, 0.05), M.woodDark)
    menuFrame.position.set(7.2, 2.0, 2.44)
    menuFrame.castShadow = true
    scene.add(menuFrame)
    const menu = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.72), M.menu)
    menu.position.set(7.2, 2.0, 2.415)
    menu.rotation.y = Math.PI
    scene.add(menu)

    // warm string lights along the awning front
    const wirePoints = []
    for (let i = 0; i <= 10; i++) {
      const t = i / 10
      const x = 7.4 + t * 5.0
      const y = 2.55 - Math.sin(t * Math.PI) * 0.18
      wirePoints.push(new THREE.Vector3(x, y, 0.3))
      if (i > 0 && i < 10) {
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), M.bulb)
        bulb.position.set(x, y - 0.05, 0.3)
        scene.add(bulb)
      }
    }
    const wireCurve = new THREE.CatmullRomCurve3(wirePoints)
    const wire = new THREE.Mesh(new THREE.TubeGeometry(wireCurve, 24, 0.008, 4, false), M.cable)
    scene.add(wire)
  }

  // ---------- ground: cobblestone street + flagstone plaza/alleys/terrace ----------

  function createGround() {
    // land base: x -40..13.4, z -19.5..70 (sea beyond the north + east cliff edges)
    const baseMat = new THREE.MeshStandardMaterial({ color: 0xe2dbcb, roughness: 0.96 })
    const base = new THREE.Mesh(new THREE.PlaneGeometry(53.4, 89.5), baseMat)
    base.rotation.x = -Math.PI / 2
    base.position.set(-13.3, -0.06, 25.25)
    base.receiveShadow = true
    scene.add(base)

    const mortarTex = toTex(makeMortarCanvas())
    texAssets.push(mortarTex)
    const mortarNormal = toTexLinear(heightToNormalCanvas(makeMortarCanvas(512), 2.4))
    mortarNormal.wrapS = mortarNormal.wrapT = THREE.RepeatWrapping
    mortarNormal.repeat.set(4, 8)
    texAssets.push(mortarNormal)
    const streetMat = new THREE.MeshStandardMaterial({
      map: mortarTex,
      normalMap: mortarNormal,
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughnessMap: mortarTex,
      color: 0xffffff, roughness: 0.9
    })
    const flagMat = (rx, ry) => {
      const t = toTex(makeFlagstoneCanvas(512))
      t.wrapS = t.wrapT = THREE.RepeatWrapping
      t.repeat.set(rx, ry)
      texAssets.push(t)
      return new THREE.MeshStandardMaterial({ map: t, roughness: 0.92 })
    }

    // gently curving street, entrance (z=34) to the cliff overlook (z=-19.5)
    const ST_ZMIN = -19.5, ST_ZMAX = 34
    const stMid = (ST_ZMIN + ST_ZMAX) / 2
    const path = new THREE.PlaneGeometry(SIDE * 2 + 2.4, ST_ZMAX - ST_ZMIN, 24, 96)
    path.rotateX(-Math.PI / 2)
    {
      const pos = path.attributes.position
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), z = pos.getZ(i) + stMid
        pos.setX(i, x + Math.sin(z * 0.12) * 0.35)
        pos.setY(i, Math.sin(x * 2.1 + z * 1.7) * 0.02 + Math.cos(x * 3.3 - z * 0.9) * 0.015)
      }
      path.computeVertexNormals()
    }
    const pathMesh = new THREE.Mesh(path, streetMat)
    pathMesh.position.set(0, -0.02, stMid)
    pathMesh.receiveShadow = true
    scene.add(pathMesh)

    // flagstones: plaza, right alley, sea terrace, left alley
    const flag = (w, d, x, z, rx, ry) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), flagMat(rx, ry))
      m.rotation.x = -Math.PI / 2
      m.position.set(x, -0.02, z)
      m.receiveShadow = true
      scene.add(m)
    }
    flag(9.2, 9, -1.9, -3, 3, 3)       // plaza
    flag(4.7, 2.4, 5.05, -2, 2, 1)     // right alley
    flag(5.8, 10.5, 10.3, -2.75, 2, 3) // sea terrace
    flag(4.3, 3.0, -4.85, 6.3, 2, 1)   // left alley

    // instanced rounded cobbles across the street
    const stoneGeo = new THREE.IcosahedronGeometry(0.085, 1)
    stoneGeo.scale(1, 0.45, 1)
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0.05 })
    const dummy = new THREE.Object3D()
    const color = new THREE.Color()
    const STONES = 2600
    const stones = new THREE.InstancedMesh(stoneGeo, stoneMat, STONES)
    stones.castShadow = true
    stones.receiveShadow = true
    for (let i = 0; i < STONES; i++) {
      const z = ST_ZMIN + 1 + Math.random() * (ST_ZMAX - ST_ZMIN - 2)
      const halfW = SIDE - 0.35
      const x = (Math.random() - 0.5) * halfW * 2
      const s = 0.6 + Math.random() * 0.7
      dummy.position.set(x + Math.sin(z * 0.12) * 0.35, 0.035, z)
      dummy.rotation.set(Math.random() * 0.4 - 0.2, Math.random() * Math.PI, Math.random() * 0.4 - 0.2)
      dummy.scale.set(s, s * (0.8 + Math.random() * 0.4), s * (0.85 + Math.random() * 0.3))
      dummy.updateMatrix()
      stones.setMatrixAt(i, dummy.matrix)
      const v = 0.58 + Math.random() * 0.24
      color.setRGB(v * 1.02, v * 0.98, v * 0.9)
      stones.setColorAt(i, color)
    }
    stones.count = STONES
    stones.instanceMatrix.needsUpdate = true
    if (stones.instanceColor) stones.instanceColor.needsUpdate = true
    scene.add(stones)

    // worn dirt patches + weeds in the joints
    for (const [x, z, s] of [[-1.2, -8.0, 1.6], [1.5, 3.8, 1.2], [-1.8, 12.5, 1.4], [1.2, 20.5, 1.8], [-0.6, 29.0, 1.3]]) {
      const patch = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), M.dirt)
      patch.rotation.x = -Math.PI / 2
      patch.rotation.z = Math.random() * Math.PI
      patch.scale.set(s, s * (0.6 + Math.random() * 0.5), 1)
      patch.position.set(x, 0.006, z)
      patch.renderOrder = 1
      scene.add(patch)
    }
    for (let i = 0; i < 18; i++) {
      const z = ST_ZMIN + 2 + Math.random() * (ST_ZMAX - ST_ZMIN - 4)
      const side = Math.random() < 0.5 ? -1 : 1
      const x = side * (SIDE - 0.1 - Math.random() * 0.2)
      const weed = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.22), M.weed)
      weed.position.set(x, 0.11, z)
      weed.rotation.y = Math.random() * Math.PI
      scene.add(weed)
    }
    for (const [x, z] of [[-6.3, -3.2], [1.0, -6.5], [5.0, -2.2], [-4.6, 6.1], [-6.8, 5.9], [10.5, -7.2]]) {
      const weed = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.2), M.weed)
      weed.position.set(x, 0.1, z)
      weed.rotation.y = Math.random() * Math.PI
      scene.add(weed)
    }
  }

  // ---------- sea: the village sits on a headland — cliff north + east, open water beyond ----------

  function createSea() {
    const CLIFF_Z = -19.5, CLIFF_X = 13.4
    const cliffMat = new THREE.MeshStandardMaterial({ color: 0xc3b89f, roughness: 0.96 })
    // north cliff face, split around the stair trench gap (x -11.7..-6.9)
    const cliffNW = new THREE.Mesh(new THREE.BoxGeometry(29.6, 9, 1.2), cliffMat)
    cliffNW.position.set(-26.5, -4.5, CLIFF_Z - 0.6)
    cliffNW.receiveShadow = true
    scene.add(cliffNW)
    const cliffNE = new THREE.Mesh(new THREE.BoxGeometry(21.6, 9, 1.2), cliffMat)
    cliffNE.position.set(3.9, -4.5, CLIFF_Z - 0.6)
    cliffNE.receiveShadow = true
    scene.add(cliffNE)
    // stair trench cliff cheeks: the cut faces where the north cliff was opened
    const cheekW = new THREE.Mesh(new THREE.BoxGeometry(0.9, 9, 5.6), cliffMat)
    cheekW.position.set(-11.65, -4.5, -22.2)
    cheekW.receiveShadow = true
    scene.add(cheekW)
    const cheekE = new THREE.Mesh(new THREE.BoxGeometry(0.9, 9, 5.6), cliffMat)
    cheekE.position.set(-6.95, -4.5, -22.2)
    cheekE.receiveShadow = true
    scene.add(cheekE)
    // east cliff face (drop from the sea terrace)
    const cliffE = new THREE.Mesh(new THREE.BoxGeometry(1.2, 9, 92), cliffMat)
    cliffE.position.set(CLIFF_X + 0.6, -4.5, 26)
    cliffE.receiveShadow = true
    scene.add(cliffE)

    // planar mirror just under the sea surface: reflects the sunset sky, sun path, cliffs,
    // windmill islet, caique and headlands
    const seaMirror = new Reflector(new THREE.PlaneGeometry(400, 320), {
      clipBias: 0.003,
      textureWidth: 1024,
      textureHeight: 1024,
      color: 0x8f8cc0 // cool violet tint keeps dusk reflections deep instead of milky
    })
    seaMirror.rotation.x = -Math.PI / 2
    seaMirror.position.set(30, SEA_Y - 0.07, -100)
    scene.add(seaMirror)
    seaReflector = seaMirror
    camera.layers.enable(1)
    seaMirror.getReflectionCamera(camera).layers.set(0)

    // sea surface: tileable fBm water, translucent so the mirror beneath shows through,
    // fogged into the horizon haze
    const seaTex = toTex(makeSeaCanvas())
    seaTex.wrapS = seaTex.wrapT = THREE.MirroredRepeatWrapping
    seaTex.repeat.set(40, 25)
    seaMapRef = seaTex
    texAssets.push(seaTex)
    const sea = new THREE.Mesh(
      new THREE.PlaneGeometry(1600, 1000),
      new THREE.MeshStandardMaterial({
        map: seaTex, roughness: 0.25, metalness: 0.05,
        transparent: true, opacity: 0.66, depthWrite: false
      })
    )
    sea.rotation.x = -Math.PI / 2
    sea.position.set(100, SEA_Y, -150)
    sea.layers.set(1) // water overlay only on the main camera, never in the mirror pass
    scene.add(sea)

    // waterline foam: band climbing each cliff face + slick on the water at its foot
    foamMapRef = toTex(makeFoamCanvas())
    foamMapRef.wrapS = foamMapRef.wrapT = THREE.RepeatWrapping
    texAssets.push(foamMapRef)
    const foamMat = new THREE.MeshStandardMaterial({
      map: foamMapRef, transparent: true, opacity: 0.85, roughness: 0.4, fog: false, depthWrite: false
    })
    const foamWallNW = new THREE.Mesh(new THREE.PlaneGeometry(29.6, 1.6), foamMat)
    foamWallNW.position.set(-26.5, -7.65, CLIFF_Z - 1.17)
    scene.add(foamWallNW)
    const foamWallNE = new THREE.Mesh(new THREE.PlaneGeometry(21.6, 1.6), foamMat)
    foamWallNE.position.set(3.9, -7.65, CLIFF_Z - 1.17)
    scene.add(foamWallNE)
    const foamFloorNW = new THREE.Mesh(new THREE.PlaneGeometry(29.6, 1.0), foamMat)
    foamFloorNW.rotation.x = -Math.PI / 2
    foamFloorNW.position.set(-26.5, -7.985, CLIFF_Z - 1.4)
    foamFloorNW.layers.set(1) // flat water decal: main camera only, not mirrored
    scene.add(foamFloorNW)
    const foamFloorNE = new THREE.Mesh(new THREE.PlaneGeometry(21.6, 1.0), foamMat)
    foamFloorNE.rotation.x = -Math.PI / 2
    foamFloorNE.position.set(3.9, -7.985, CLIFF_Z - 1.4)
    foamFloorNE.layers.set(1)
    scene.add(foamFloorNE)
    const foamWallE = new THREE.Mesh(new THREE.PlaneGeometry(92, 1.6), foamMat)
    foamWallE.rotation.y = -Math.PI / 2
    foamWallE.position.set(CLIFF_X + 1.17, -7.65, 26)
    scene.add(foamWallE)
    const foamFloorE = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 92), foamMat)
    foamFloorE.rotation.x = -Math.PI / 2
    foamFloorE.position.set(CLIFF_X + 1.4, -7.985, 26)
    foamFloorE.layers.set(1)
    scene.add(foamFloorE)

    // distant headlands: flat silhouette cards standing in the haze (view-corridor facing)
    const isleMat1 = new THREE.MeshStandardMaterial({ color: 0x8fb0c6, roughness: 0.95, side: THREE.DoubleSide })
    const isleMat2 = new THREE.MeshStandardMaterial({ color: 0x9bbccd, roughness: 0.95, side: THREE.DoubleSide })
    const addRidge = (x, z, len, h, mat, ry = 0) => {
      const s = new THREE.Shape()
      const L = len / 2
      s.moveTo(-L, 0)
      s.bezierCurveTo(-L * 0.6, h, -L * 0.15, h * 0.4, 0, h * 0.85)
      s.bezierCurveTo(L * 0.2, h * 1.15, L * 0.55, h * 0.5, L, 0)
      s.closePath()
      const m = new THREE.Mesh(new THREE.ShapeGeometry(s, 12), mat)
      m.position.set(x, -7.9, z)
      m.rotation.y = ry
      scene.add(m)
    }
    addRidge(-55, -195, 150, 11, isleMat1)          // north headland (seen from the overlook)
    addRidge(-150, -230, 90, 7, isleMat1)
    addRidge(200, -90, 120, 9, isleMat2, -Math.PI / 2)  // east islet (seen from the terrace)
    addRidge(235, -20, 70, 6, isleMat2, -Math.PI / 2)

    // a small white yacht on the water, framed by the terrace view
    const yacht = new THREE.Group()
    const hullMat = new THREE.MeshStandardMaterial({ color: 0xf6f4ec, roughness: 0.5, fog: false })
    const hull = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.7, 1.1), hullMat)
    yacht.add(hull)
    const bow = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.0, 4), hullMat)
    bow.rotation.z = -Math.PI / 2
    bow.rotation.y = Math.PI / 4
    bow.position.set(1.95, 0, 0)
    yacht.add(bow)
    const mast = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.03, 2.6, 6),
      new THREE.MeshStandardMaterial({ color: 0x8a7a5c, roughness: 0.6, fog: false })
    )
    mast.position.set(-0.4, 1.3, 0)
    yacht.add(mast)
    const sailShape = new THREE.Shape()
    sailShape.moveTo(0, 0)
    sailShape.lineTo(0, 2.4)
    sailShape.lineTo(1.3, 0.25)
    sailShape.closePath()
    const sail = new THREE.Mesh(
      new THREE.ShapeGeometry(sailShape),
      new THREE.MeshStandardMaterial({ color: 0xfbfaf5, side: THREE.DoubleSide, roughness: 0.7, fog: false })
    )
    sail.position.set(-0.4, 0.4, 0)
    sail.rotation.y = Math.PI / 2
    yacht.add(sail)
    yacht.position.set(60, -7.7, -50)
    yacht.rotation.y = Math.PI / 2 + 0.15
    yacht.scale.setScalar(1.6)
    scene.add(yacht)
  }

  // ---------- town: whitewashed massing enclosing the walkable network ----------

  function createTown() {
    // wall: deterministically warped box (no cracks at shared corners)
    const wall = (w, h, d, x, y, z, mat = M.plaster) => {
      const geo = new THREE.BoxGeometry(w, h, d, 6, 8, 2)
      const pos = geo.attributes.position
      for (let i = 0; i < pos.count; i++) {
        const px = pos.getX(i), py = pos.getY(i), pz = pos.getZ(i)
        pos.setX(i, px + vhash(px, py, pz) * 0.05)
        pos.setY(i, py + vhash(py, pz, px) * 0.05)
        pos.setZ(i, pz + vhash(pz, px, py) * 0.05)
      }
      geo.computeVertexNormals()
      const m = new THREE.Mesh(geo, mat)
      m.position.set(x, y, z)
      m.castShadow = true
      m.receiveShadow = true
      scene.add(m)
      return m
    }
    // bright coping band along the top of a block
    const coping = (w, d, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w + 0.12, 0.14, d + 0.12), M.white)
      m.position.set(x, y, z)
      m.castShadow = true
      scene.add(m)
    }

    // [x1, x2, z1, z2, height] — every block fully encloses the non-walkable side of a walk rect
    const blocks = [
      // left column (faces +x toward the street / plaza); split at z -12.5..-8.5 for the shore alley
      [-7.4, -2.7, -20, -16, 7.5],
      [-7.4, -2.7, -16, -12.5, 10.5],
      [-7.4, -2.7, -8.5, -7.5, 8.5],
      [-15.4, -11.2, -20, -8.5, 7.2],   // shore alley west wall (both legs, to the cliff edge)
      [-11.2, -7.4, -8.5, -4.65, 7.0],  // shore alley upper-leg south closure
      [-9.4, -6.5, -4.65, 1.5, 9.0],    // plaza west wall (bell tower sits at its north end)
      [-7.4, -2.7, 1.5, 4.8, 7.0],
      [-8.2, -7.0, 4.8, 7.8, 6.5],      // left alley dead end (blue door)
      [-7.4, -2.7, 7.8, 13, 8.0],
      [-7.4, -2.7, 13, 19, 9.5],
      [-7.4, -2.7, 19, 25, 7.5],
      [-7.4, -2.7, 25, 29.5, 10.0],
      [-7.4, -2.7, 29.5, 34.5, 8.0],
      // right column (faces -x toward the street)
      [2.7, 7.4, -19.5, -3.2, 8.5],
      [2.7, 7.4, -0.8, 6, 6.5],
      [2.7, 7.4, 6, 12, 9.0],
      [2.7, 7.4, 12, 18, 7.0],
      [2.7, 7.4, 18, 24, 8.5],
      [2.7, 7.4, 24, 29, 7.0],
      [2.7, 7.4, 29, 34.5, 9.5],
      // sea terrace framing (east headland)
      [7.4, 13.4, -10.5, -8, 7.0],
      [7.4, 13.4, 2.5, 5.5, 6.0],
      [7.4, 14.4, -19.5, -10.5, 7.5],
      // south end: church facade closing the street vista
      [-3.4, 3.4, 34.5, 36.8, 9.5]
    ]
    blocks.forEach(([x1, x2, z1, z2, h], i) => {
      const w = x2 - x1, d = z2 - z1
      const cx = (x1 + x2) / 2, cz = (z1 + z2) / 2
      const hh = h + (vhash(cx, 0, cz) * 0.5 + 0.5) * 0.8
      const mat = i % 4 === 3 ? M.plasterDark : M.plaster
      wall(w, hh, d, cx, hh / 2, cz, mat)
      coping(w, d, cx, hh + 0.07, cz)
    })

    // far-town backdrop volumes, visible above the rooflines to the west
    const far = [
      [-12.4, -3.2, 4.5, 4.5, 6.5],
      [-14.5, 1.5, 5.5, 5.5, 9.0],
      [-19.5, -15.5, 4.5, 6.5, 8.0],
      [-13.5, 20.5, 4.5, 5.0, 6.0],
      [-12.8, 30.0, 4.0, 4.0, 7.5]
    ]
    for (const [x, z, w, d, h] of far) {
      wall(w, h, d, x, h / 2, z, M.plaster)
      coping(w, d, x, h + 0.07, z)
    }
    // one blue dome on the far cluster
    const farDome = new THREE.Mesh(new THREE.SphereGeometry(1.3, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), M.dome)
    farDome.position.set(-14.5, 9.05, 1.5)
    farDome.castShadow = true
    scene.add(farDome)

    // church dome + drum closing the south vista
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.85, 0.9, 18), M.white)
    drum.position.set(0, 9.95, 35.65)
    drum.castShadow = true
    scene.add(drum)
    const churchDome = new THREE.Mesh(new THREE.SphereGeometry(1.7, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), M.dome)
    churchDome.position.set(0, 10.4, 35.65)
    churchDome.castShadow = true
    scene.add(churchDome)
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.7, 0.06), M.white)
    crossV.position.set(0, 12.35, 35.65)
    scene.add(crossV)
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.06, 0.06), M.white)
    crossH.position.set(0, 12.45, 35.65)
    scene.add(crossH)

    // blue arched door on the church (south vista payoff) with a dark recess
    const churchDoor = new THREE.Mesh(archWallGeo(2.3, 3.1, 1.25, 2.3, 0.16), M.blue)
    churchDoor.position.set(0, 0, 34.42)
    churchDoor.castShadow = true
    scene.add(churchDoor)
    const churchRecess = new THREE.Mesh(new THREE.BoxGeometry(1.3, 2.4, 0.06), new THREE.MeshStandardMaterial({ color: 0x14203a, roughness: 0.9 }))
    churchRecess.position.set(0, 1.2, 34.48)
    scene.add(churchRecess)
    // flanking pots + wall lamp above the arch
    for (const sx of [-1.05, 1.05]) {
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.22, 0.44, 10), M.terra)
      pot.position.set(sx, 0.22, 34.35)
      pot.castShadow = true
      scene.add(pot)
      const bush = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 8), new THREE.MeshStandardMaterial({ color: 0x4e7a3d, roughness: 0.9 }))
      bush.position.set(sx, 0.6, 34.35)
      bush.castShadow = true
      scene.add(bush)
      addContactShadow(sx, 34.35, 0.8, 0.8)
    }
    const churchLamp = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.22, 0.16),
      new THREE.MeshStandardMaterial({ color: 0x2a2a24, roughness: 0.6, emissive: 0xffb256, emissiveIntensity: 2.4 })
    )
    churchLamp.position.set(0, 3.55, 34.38)
    scene.add(churchLamp)
    const churchBracket = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.22), M.woodDark)
    churchBracket.position.set(0, 3.7, 34.42)
    scene.add(churchBracket)

    // cliff-edge parapets (lean-on railings at the overlook + terrace)
    const parapet = (w, d, x, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.72, d), M.plaster)
      m.position.set(x, 0.36, z)
      m.castShadow = true
      m.receiveShadow = true
      scene.add(m)
      const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.09, d + 0.08), M.white)
      cap.position.set(x, 0.765, z)
      cap.castShadow = true
      scene.add(cap)
    }
    // overlook parapet: split with a gap where the stair trench passes (x -11.2..-7.4)
    parapet(0.8, 0.35, -11.6, -19.55)  // west stub
    parapet(11.4, 0.35, -1.7, -19.55)  // east run across the overlook
    parapet(0.35, 10.5, 13.25, -2.75) // terrace: along the east cliff
    parapet(5.8, 0.35, 10.3, -8.05)  // terrace north return

    // base grime on the street-facing facades
    addWallBaseGrime(-2.685, -18.0, 4.0, Math.PI / 2)
    addWallBaseGrime(-2.685, -14.25, 3.5, Math.PI / 2)
    addWallBaseGrime(-2.685, 3.15, 3.3, Math.PI / 2)
    addWallBaseGrime(-2.685, 10.4, 5.2, Math.PI / 2)
    addWallBaseGrime(-2.685, 16.0, 6.0, Math.PI / 2)
    addWallBaseGrime(-2.685, 22.0, 6.0, Math.PI / 2)
    addWallBaseGrime(-2.685, 27.25, 4.5, Math.PI / 2)
    addWallBaseGrime(-2.685, 32.0, 5.0, Math.PI / 2)
    addWallBaseGrime(2.685, -11.35, 16.3, -Math.PI / 2)
    addWallBaseGrime(2.685, 2.6, 6.8, -Math.PI / 2)
    addWallBaseGrime(2.685, 9.0, 6.0, -Math.PI / 2)
    addWallBaseGrime(2.685, 15.0, 6.0, -Math.PI / 2)
    addWallBaseGrime(2.685, 21.0, 6.0, -Math.PI / 2)
    addWallBaseGrime(2.685, 26.5, 5.0, -Math.PI / 2)
    addWallBaseGrime(2.685, 31.75, 5.5, -Math.PI / 2)
    addWallBaseGrime(-6.485, -1.575, 6.15, Math.PI / 2)
    addWallBaseGrime(0, 34.485, 6.4, Math.PI)
    addWallBaseGrime(-11.185, -14.25, 11.5, Math.PI / 2)

    // weathering decals high on the facades (stains, salt streaks, cracks)
    addWeatheringDecal(-2.68, -17.0, 1.6, 1.8, Math.PI / 2, 6.2)
    addWeatheringDecal(-2.68, -11.0, 1.4, 1.6, Math.PI / 2, 5.8)
    addWeatheringDecal(-2.68, 5.0, 1.6, 1.8, Math.PI / 2, 6.0)
    addWeatheringDecal(-2.68, 13.0, 1.4, 1.6, Math.PI / 2, 6.4)
    addWeatheringDecal(-2.68, 23.0, 1.6, 1.8, Math.PI / 2, 5.6)
    addWeatheringDecal(-2.68, 30.0, 1.4, 1.6, Math.PI / 2, 6.2)
    addWeatheringDecal(2.68, -14.0, 1.6, 1.8, -Math.PI / 2, 6.0)
    addWeatheringDecal(2.68, -4.0, 1.4, 1.6, -Math.PI / 2, 5.4)
    addWeatheringDecal(2.68, 10.0, 1.6, 1.8, -Math.PI / 2, 6.2)
    addWeatheringDecal(2.68, 17.0, 1.4, 1.6, -Math.PI / 2, 5.8)
    addWeatheringDecal(2.68, 28.0, 1.6, 1.8, -Math.PI / 2, 6.4)
    addWeatheringDecal(-6.48, -3.0, 1.4, 1.6, Math.PI / 2, 5.0)
    addWeatheringDecal(1.5, 34.48, 1.4, 1.8, Math.PI, 6.5)

    // downspouts at the building corners
    addDownspout(-2.66, -19.6, 7.4, 1)
    addDownspout(-2.66, 1.3, 7.0, 1)
    addDownspout(-2.66, 13.2, 8.2, 1)
    addDownspout(-2.66, 29.4, 9.8, 1)
    addDownspout(2.66, -3.4, 8.4, -1)
    addDownspout(2.66, 6.2, 6.6, -1)
    addDownspout(2.66, 18.2, 7.2, -1)
    addDownspout(2.66, 29.2, 9.4, -1)
    addDownspout(-6.46, 1.4, 9.0, 1)
    addDownspout(-11.16, -8.7, 7.0, 1)

    // cables: a couple across the street + runs along the walls
    addCable([new THREE.Vector3(-2.7, 4.6, 12.0), new THREE.Vector3(0, 4.1, 12.1), new THREE.Vector3(2.7, 4.4, 12.0)])
    addCable([new THREE.Vector3(-2.7, 4.3, 21.5), new THREE.Vector3(0, 3.9, 21.6), new THREE.Vector3(2.7, 4.2, 21.5)])
    addCable([
      new THREE.Vector3(-2.68, 3.4, 2.0), new THREE.Vector3(-2.68, 3.3, 8.0),
      new THREE.Vector3(-2.68, 3.5, 14.0), new THREE.Vector3(-2.68, 3.4, 20.0),
      new THREE.Vector3(-2.68, 3.6, 27.0)
    ])
    addCable([
      new THREE.Vector3(2.68, 3.6, -2.0), new THREE.Vector3(2.68, 3.5, 4.0),
      new THREE.Vector3(2.68, 3.7, 10.0), new THREE.Vector3(2.68, 3.6, 16.0),
      new THREE.Vector3(2.68, 3.8, 23.0)
    ])
    for (const [x, y, z] of [[-2.66, 3.4, 8.0], [2.66, 3.6, 16.0]]) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.18, 0.08), M.iron)
      box.position.set(x, y, z)
      scene.add(box)
    }
  }

  // ---------- shore path: alley dressing + cliff stair trench down to the cove ----------

  function createShorePath() {
    // door + windows dressing the shore alley walls
    // west wall (block face x = -11.2, faces +x)
    addDoorAt(-11.18, 1.1, -10.0, Math.PI / 2, M.wood, { number: 1 })
    addWindowAt(-11.18, 3.6, -13.5, Math.PI / 2, { planter: true })
    addWindowAt(-11.18, 3.2, -17.0, Math.PI / 2, { woodShutter: true })
    // north-leg east wall (block face x = -7.4, faces -x)
    addWindowAt(-7.42, 3.2, -17.5, -Math.PI / 2, {})
    addDoorAt(-7.42, 1.08, -15.5, -Math.PI / 2, M.woodDark, { number: 5 })
    // upper-leg south wall (block face z = -8.5, faces +z)
    addWindowAt(-4.5, 3.2, -8.48, 0, { planter: true })
    // upper-leg north wall (block face z = -12.5, faces -z)
    addWindowAt(-4.8, 4.4, -12.52, Math.PI, {})
    addDoorAt(-6.2, 1.1, -12.52, Math.PI, M.woodDark, { number: 6 })

    // lantern post at the L junction + votive lamp on the west wall
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 2.3, 8), M.woodDark)
    post.position.set(-11.0, 1.15, -9.1)
    post.castShadow = true
    scene.add(post)
    addContactShadow(-11.0, -9.1, 0.7, 0.7)
    const lantern = new THREE.Mesh(
      new THREE.BoxGeometry(0.26, 0.32, 0.26),
      new THREE.MeshStandardMaterial({ color: 0x2a2a24, roughness: 0.6, emissive: 0xffb256, emissiveIntensity: 2.8 })
    )
    lantern.position.set(-11.0, 2.44, -9.1)
    scene.add(lantern)
    const capT = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.15, 4), M.woodDark)
    capT.position.set(-11.0, 2.67, -9.1)
    capT.rotation.y = Math.PI / 4
    scene.add(capT)

    const lampMat = new THREE.MeshStandardMaterial({ color: 0xb8863f, roughness: 0.5, metalness: 0.3 })
    const lamp = new THREE.Mesh(new THREE.LatheGeometry([
      new THREE.Vector2(0.02, 0), new THREE.Vector2(0.09, 0.015), new THREE.Vector2(0.11, 0.05),
      new THREE.Vector2(0.09, 0.07), new THREE.Vector2(0.05, 0.075), new THREE.Vector2(0.045, 0.1)
    ], 12), lampMat)
    lamp.position.set(-10.98, 1.78, -11.4)
    lamp.castShadow = true
    scene.add(lamp)
    const flame = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), new THREE.MeshStandardMaterial({ color: 0xffd9a0, emissive: 0xffa040, emissiveIntensity: 2.4 }))
    flame.position.set(-10.98, 1.9, -11.4)
    flame.userData.i = 1
    scene.add(flame)
    if (flames) flames.push(flame)
    else flames = [flame]
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 0.6), new THREE.MeshStandardMaterial({ color: 0x9a9284, roughness: 0.95 }))
    shelf.position.set(-10.99, 1.75, -11.4)
    shelf.castShadow = true
    scene.add(shelf)

    // ---- cliff stair trench ----
    // retaining walls flanking the descent (from the cove sand up to cliff grade + parapet)
    const wallMat = M.plaster
    const wallW = new THREE.Mesh(new THREE.BoxGeometry(0.5, 7.8, 11.0), wallMat)
    wallW.position.set(-11.45, -3.3, -24.9)
    wallW.castShadow = true
    wallW.receiveShadow = true
    scene.add(wallW)
    const wallE = new THREE.Mesh(new THREE.BoxGeometry(0.5, 7.8, 9.0), wallMat)
    wallE.position.set(-7.15, -3.3, -24.5)
    wallE.castShadow = true
    wallE.receiveShadow = true
    scene.add(wallE)
    for (const [wx, wz, wl] of [[-11.45, -24.9, 11.0], [-7.15, -24.5, 9.0]]) {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.1, wl + 0.08), M.white)
      cap.position.set(wx, 0.65, wz)
      cap.castShadow = true
      scene.add(cap)
    }

    // cliff-top landing bridging the base plane edge to the first step
    const landing = new THREE.Mesh(new THREE.BoxGeometry(3.8, 7.2, 0.9), wallMat)
    landing.position.set(-9.3, -3.6, -19.75)
    landing.receiveShadow = true
    scene.add(landing)

    // 12 stone steps descending north (rise 0.6, run 0.867 — matches the groundY ramp)
    const STEPS = 12
    const run = (STAIR.zTop - STAIR.zBot) / STEPS
    for (let i = 0; i < STEPS; i++) {
      const top = -0.6 * (i + 1)
      const h = top - BEACH_Y
      if (h <= 0.01) break
      const zMid = STAIR.zTop - (i + 0.5) * run
      const step = new THREE.Mesh(new THREE.BoxGeometry(3.8, h, run), wallMat)
      step.position.set(-9.3, BEACH_Y + h / 2, zMid)
      step.castShadow = true
      step.receiveShadow = true
      scene.add(step)
      // bright nosing on each step edge
      const nose = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.06, 0.1), M.white)
      nose.position.set(-9.3, top + 0.03, zMid - run / 2 + 0.06)
      scene.add(nose)
    }
  }

  // ---------- cove beach: sand below the northwest cliff ----------

  function createBeach() {
    // sand floor (tucked under the cliff face at the south edge)
    const sand = new THREE.Mesh(new THREE.PlaneGeometry(29, 19.2), M.sand)
    sand.rotation.x = -Math.PI / 2
    sand.position.set(-12, BEACH_Y, -29.4)
    sand.receiveShadow = true
    scene.add(sand)
    // wet sand band along the waterline
    const wet = new THREE.Mesh(new THREE.PlaneGeometry(29, 3.4), M.wetSand)
    wet.rotation.x = -Math.PI / 2
    wet.position.set(-12, BEACH_Y + 0.02, -37.3)
    scene.add(wet)
    // foam line where the water meets the sand
    foamMapRef = foamMapRef || toTex(makeFoamCanvas())
    const foamMat = new THREE.MeshStandardMaterial({
      map: foamMapRef, transparent: true, opacity: 0.85, roughness: 0.4, depthWrite: false
    })
    foamMapRef.wrapS = foamMapRef.wrapT = THREE.RepeatWrapping
    const foamLine = new THREE.Mesh(new THREE.PlaneGeometry(29, 1.1), foamMat)
    foamLine.rotation.x = -Math.PI / 2
    foamLine.position.set(-12, BEACH_Y - 0.2, -38.9)
    foamLine.layers.set(1) // flat waterline decal: main camera only, not mirrored
    scene.add(foamLine)

    // rock outcrops closing the cove's east and west ends
    const outcrops = [
      [-28.5, -25.5, 3.5, 4.0, 3.0], [-29, -33, 4.0, 5.0, 3.4], [-28, -37.5, 3.0, 3.6, 3.0],
      [4.0, -24, 3.0, 3.5, 3.0], [4.5, -30, 3.5, 4.5, 3.2], [3.8, -36.5, 2.8, 3.2, 2.8]
    ]
    for (const [x, z, sx, sy, sz] of outcrops) {
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 0), M.rock)
      rock.scale.set(sx / 2, sy / 2, sz / 2)
      rock.position.set(x, -8 + sy / 2 - 0.3, z)
      rock.rotation.set(vhash(x, 0, z) * 0.4, vhash(0, z, x) * Math.PI, vhash(z, x, 0) * 0.4)
      rock.castShadow = true
      rock.receiveShadow = true
      scene.add(rock)
    }
    // scattered small boulders on the sand
    for (const [x, z, s] of [[-15, -36.2, 0.5], [-19.5, -27.5, 0.38], [0.5, -31, 0.45], [-6, -33.5, 0.3]]) {
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), M.rock)
      rock.position.set(x, BEACH_Y + s * 0.4, z)
      rock.rotation.set(Math.random(), Math.random() * Math.PI, Math.random())
      rock.castShadow = true
      scene.add(rock)
      addContactShadow(x, z, s * 2.2, s * 2.2, BEACH_Y + 0.012)
    }

    // pulled-up rowboat resting on the sand
    const boat = new THREE.Group()
    const hull = new THREE.Mesh(makeLoft([
      { x: -1.5, cy: 0, cz: 0, ry: 0.28, rz: 0.42 },
      { x: -0.9, cy: 0, cz: 0, ry: 0.34, rz: 0.55 },
      { x: 0, cy: 0, cz: 0, ry: 0.36, rz: 0.6 },
      { x: 0.9, cy: 0, cz: 0, ry: 0.3, rz: 0.5 },
      { x: 1.4, cy: 0.02, cz: 0, ry: 0.2, rz: 0.3 },
      { x: 1.62, cy: 0.05, cz: 0, ry: 0.08, rz: 0.12 }
    ], 12), M.woodDark)
    hull.castShadow = true
    boat.add(hull)
    for (const bx of [-0.5, 0.5]) {
      const thwart = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 1.0), M.wood)
      thwart.position.set(bx, 0.18, 0)
      boat.add(thwart)
    }
    boat.position.set(-9.5, BEACH_Y + 0.16, -36)
    boat.rotation.y = 0.5
    boat.rotation.z = 0.05
    scene.add(boat)
    addContactShadow(-9.5, -36, 3.4, 1.8, BEACH_Y + 0.012)

    // driftwood
    const dw1 = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 2.0, 7), M.driftwood)
    dw1.rotation.set(0, 0.4, Math.PI / 2)
    dw1.position.set(-4.5, BEACH_Y + 0.08, -32.5)
    dw1.castShadow = true
    scene.add(dw1)
    addContactShadow(-4.5, -32.5, 2.2, 0.5, BEACH_Y + 0.012)
    const dw2 = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.4, 7), M.driftwood)
    dw2.rotation.set(0, -0.7, Math.PI / 2)
    dw2.position.set(-13.5, BEACH_Y + 0.07, -30.8)
    dw2.castShadow = true
    scene.add(dw2)
    addContactShadow(-13.5, -30.8, 1.6, 0.4, BEACH_Y + 0.012)
    const dw3 = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.12, 0.18), M.driftwood)
    dw3.rotation.y = 1.2
    dw3.position.set(-17, BEACH_Y + 0.07, -34)
    dw3.castShadow = true
    scene.add(dw3)
    addContactShadow(-17, -34, 2.0, 0.5, BEACH_Y + 0.012)
  }

  // ---------- bell tower at the plaza's northwest corner ----------

  function createBellTower() {
    const cx = -7.95, cz = -6.08
    const W = 2.9, D = 2.85, H = 6.5

    const tower = new THREE.Mesh(new THREE.BoxGeometry(W, H, D, 4, 6, 2), M.plaster)
    const pos = tower.geometry.attributes.position
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i), py = pos.getY(i), pz = pos.getZ(i)
      pos.setX(i, px + vhash(px, py, pz) * 0.05)
      pos.setY(i, py + vhash(py, pz, px) * 0.05)
      pos.setZ(i, pz + vhash(pz, px, py) * 0.05)
    }
    tower.geometry.computeVertexNormals()
    tower.position.set(cx, H / 2, cz)
    tower.castShadow = true
    tower.receiveShadow = true
    scene.add(tower)
    // tower entrance on the plaza-facing (east) face: blue arch frame + wood door
    const blind = new THREE.Mesh(archWallGeo(1.45, 2.3, 0.8, 1.75, 0.12), M.blue)
    blind.position.set(cx + W / 2 + 0.06, 0, cz)
    blind.rotation.y = Math.PI / 2
    blind.castShadow = true
    scene.add(blind)
    const towerDoor = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.6, 0.72), new THREE.MeshStandardMaterial({ color: 0x14203a, roughness: 0.9 }))
    towerDoor.position.set(cx + W / 2, 0.8, cz)
    scene.add(towerDoor)
    const cap = new THREE.Mesh(new THREE.BoxGeometry(W + 0.14, 0.16, D + 0.14), M.white)
    cap.position.set(cx, H + 0.08, cz)
    cap.castShadow = true
    scene.add(cap)

    // belfry: corner posts + arched panels on each side
    const B_H = 2.2
    const posts = [
      [cx - W / 2 + 0.22, cz - D / 2 + 0.22], [cx + W / 2 - 0.22, cz - D / 2 + 0.22],
      [cx - W / 2 + 0.22, cz + D / 2 - 0.22], [cx + W / 2 - 0.22, cz + D / 2 - 0.22]
    ]
    for (const [px, pz] of posts) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.4, B_H, 0.4), M.white)
      p.position.set(px, H + B_H / 2, pz)
      p.castShadow = true
      scene.add(p)
    }
    const archFaces = [
      { x: cx, z: cz - D / 2, ry: 0 },
      { x: cx, z: cz + D / 2, ry: Math.PI },
      { x: cx - W / 2, z: cz, ry: Math.PI / 2 },
      { x: cx + W / 2, z: cz, ry: -Math.PI / 2 }
    ]
    for (const f of archFaces) {
      const a = new THREE.Mesh(archWallGeo(Math.min(W, D) - 0.3, B_H, 1.4, 1.75, 0.22), M.plaster)
      a.position.set(f.x, H, f.z)
      a.rotation.y = f.ry
      a.castShadow = true
      scene.add(a)
    }

    // dome cap + finial cross
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.5, 0.5, 16), M.white)
    drum.position.set(cx, H + B_H + 0.25, cz)
    drum.castShadow = true
    scene.add(drum)
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1.35, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), M.dome)
    dome.position.set(cx, H + B_H + 0.5, cz)
    dome.castShadow = true
    scene.add(dome)
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.6, 0.05), M.white)
    crossV.position.set(cx, H + B_H + 2.1, cz)
    scene.add(crossV)
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.05, 0.05), M.white)
    crossH.position.set(cx, H + B_H + 2.18, cz)
    scene.add(crossH)

    // swinging bell inside the belfry
    const bell = new THREE.Group()
    const bellMat = new THREE.MeshStandardMaterial({ color: 0xc9a24b, roughness: 0.35, metalness: 0.75 })
    const bellBody = new THREE.Mesh(new THREE.LatheGeometry([
      new THREE.Vector2(0.0, 0.42), new THREE.Vector2(0.16, 0.4), new THREE.Vector2(0.22, 0.28),
      new THREE.Vector2(0.26, 0.1), new THREE.Vector2(0.27, 0.0), new THREE.Vector2(0.24, -0.02)
    ], 14), bellMat)
    bell.add(bellBody)
    const clapper = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), bellMat)
    clapper.position.y = -0.06
    bell.add(clapper)
    bell.position.set(cx, H + B_H - 0.55, cz)
    scene.add(bell)
    bells = [bell]
  }

  // ---------- street archway (walk under it between plaza and entrance stretch) ----------

  function createArchway() {
    const arch = new THREE.Mesh(archWallGeo(SIDE * 2 + 0.6, 4.6, 3.3, 3.4, 0.7), M.plaster)
    arch.position.set(0, 0, 3.0)
    arch.castShadow = true
    arch.receiveShadow = true
    scene.add(arch)
    const cap = new THREE.Mesh(new THREE.BoxGeometry(SIDE * 2 + 0.72, 0.14, 0.82), M.white)
    cap.position.set(0, 4.67, 3.0)
    cap.castShadow = true
    scene.add(cap)
    addContactShadow(-2.3, 3.0, 1.2, 1.0)
    addContactShadow(2.3, 3.0, 1.2, 1.0)
  }

  // ---------- windows + doors dressing the walkway-facing walls ----------

  // window / door dressers shared by the town and the shore path
  function addWindowAt(px, py, pz, ry, opt = {}) {
    const g = new THREE.Group()
    g.position.set(px, py, pz)
    g.rotation.y = ry
    // white reveal frame
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.16, 1.52, 0.07), M.white)
    frame.position.z = 0.0
    frame.castShadow = true
    g.add(frame)
    // dark recess
    const recess = new THREE.Mesh(new THREE.BoxGeometry(0.94, 1.3, 0.1), new THREE.MeshStandardMaterial({ color: 0x1e2430, roughness: 0.9 }))
    recess.position.z = 0.05
    g.add(recess)
    // open shutters with horizontal slats
    const shutMat = opt.woodShutter ? M.woodShutter : M.shutter
    for (const side of [-1, 1]) {
      const sh = new THREE.Mesh(new THREE.BoxGeometry(0.46, 1.28, 0.05), shutMat)
      sh.position.set(side * 0.72, 0, 0.12)
      sh.rotation.y = side * -0.55
      sh.castShadow = true
      g.add(sh)
    }
    // stone sill + lintel
    const sill = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.09, 0.2), M.white)
    sill.position.set(0, -0.8, 0.1)
    sill.castShadow = true
    g.add(sill)
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.12, 0.16), M.white)
    lintel.position.set(0, 0.84, 0.08)
    lintel.castShadow = true
    g.add(lintel)
    // dark glass with a faint sky reflection
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 1.26), M.windowGlass)
    glass.position.z = 0.105
    g.add(glass)
    if (opt.planter) {
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.22, 0.26, 10), M.terra)
      pot.position.set(0, -0.92, 0.18)
      pot.castShadow = true
      g.add(pot)
      for (let i = 0; i < 4; i++) {
        const leaf = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.16), M.leaf)
        leaf.position.set((Math.random() - 0.5) * 0.4, -0.72 + Math.random() * 0.12, 0.14 + (Math.random() - 0.5) * 0.2)
        leaf.rotation.set(Math.random() * 0.8 - 0.4, Math.random() * Math.PI, Math.random() * 0.6 - 0.3)
        g.add(leaf)
      }
      for (let i = 0; i < 3; i++) {
        const f = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 5), M.geranium)
        f.position.set((Math.random() - 0.5) * 0.34, -0.62 + Math.random() * 0.1, 0.16 + (Math.random() - 0.5) * 0.16)
        g.add(f)
      }
    }
    scene.add(g)
  }

  function addDoorAt(px, py, pz, ry, mat = M.woodDark, opt = {}) {
    const g = new THREE.Group()
    g.position.set(px, py, pz)
    g.rotation.y = ry
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.42, 2.34, 0.1), M.white)
    g.add(frame)
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.12, 0.18), M.white)
    lintel.position.set(0, 1.2, 0.04)
    lintel.castShadow = true
    g.add(lintel)
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(1.14, 2.14, 0.09), mat)
    leaf.position.z = 0.04
    leaf.castShadow = true
    g.add(leaf)
    const threshold = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.08, 0.28), M.white)
    threshold.position.set(0, -1.06, 0.06)
    threshold.castShadow = true
    g.add(threshold)
    for (const y of [-0.62, 0.62]) {
      const hinge = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.2, 0.02), M.iron)
      hinge.position.set(-0.52, y, 0.095)
      g.add(hinge)
    }
    const slot = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.04, 0.02), M.iron)
    slot.position.set(0.12, 0.22, 0.095)
    g.add(slot)
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), new THREE.MeshStandardMaterial({ color: 0xb8863f, roughness: 0.4, metalness: 0.6 }))
    knob.position.set(0.42, 0, 0.1)
    g.add(knob)
    if (opt.number) {
      const numTex = toTex(makeHouseNumberCanvas(opt.number))
      texAssets.push(numTex)
      const plaque = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.18), new THREE.MeshBasicMaterial({ map: numTex }))
      plaque.position.set(0.86, 0.72, 0.07)
      g.add(plaque)
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.21, 0.02), M.white)
      back.position.set(0.86, 0.72, 0.05)
      g.add(back)
    }
    scene.add(g)
  }

  function createWindows() {
    // left column faces (+x), street side
    for (const [z, y, opt] of [
      [-17.8, 3.2, {}], [-14.2, 4.6, { planter: true }], [-9.6, 3.4, { woodShutter: true }],
      [2.6, 3.0, { planter: true }], [9.8, 3.4, {}], [15.2, 4.2, { planter: true }],
      [21.4, 3.2, { woodShutter: true }], [27.0, 4.6, {}], [31.8, 3.4, { planter: true }]
    ]) {
      addWindowAt(-2.72, y, z, Math.PI / 2, opt)
    }
    // plaza west wall faces (+x)
    addWindowAt(-6.52, 3.6, -4.6, Math.PI / 2, { planter: true })
    addWindowAt(-6.52, 5.9, 0.4, Math.PI / 2, {})
    addWindowAt(-6.52, 4.3, -6.4, Math.PI / 2, { planter: true })
    addDoorAt(-6.52, 1.1, -1.6, Math.PI / 2, M.wood, { number: 2 })
    // left alley dead end: blue door + window above
    addDoorAt(-7.0 + 0.02, 1.12, 6.3, Math.PI / 2, M.blue, { number: 4 })
    addWindowAt(-7.02, 3.9, 6.3, Math.PI / 2, { woodShutter: true })

    // right column faces (-x), street side
    for (const [z, y, opt] of [
      [-16.8, 3.4, { planter: true }], [-12.4, 4.2, {}], [-6.8, 3.2, { woodShutter: true }],
      [2.4, 3.0, {}], [8.4, 3.8, { planter: true }], [14.6, 3.2, { woodShutter: true }],
      [20.6, 4.4, {}], [26.4, 3.4, { planter: true }], [31.6, 4.0, {}]
    ]) {
      addWindowAt(2.72, y, z, -Math.PI / 2, opt)
    }
    // right alley: wood door on the south wall face + window on the north wall
    addDoorAt(4.4, 1.08, -0.8 - 0.02, Math.PI, M.wood, { number: 8 })
    addWindowAt(5.8, 2.7, -3.2 + 0.02, 0, { planter: true })

    // sea terrace framing walls
    addWindowAt(9.0, 3.0, -8 + 0.02, 0, { planter: true })
    addWindowAt(11.6, 3.7, -8 + 0.02, 0, { woodShutter: true })
    addWindowAt(9.2, 2.9, 2.5 - 0.02, Math.PI, { planter: true })
    addWindowAt(11.5, 3.5, 2.5 - 0.02, Math.PI, {})
    // terrace taverna door
    addDoorAt(8.2, 1.1, 2.5 - 0.02, Math.PI, M.woodDark, { number: 3 })
  }

  // ---------- bougainvillea: trunk + instanced bract/leaf cards with GPU sway ----------

  function addSway(material) {
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = { value: 0 }
      swayUniforms.push(shader.uniforms.uTime)
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          #ifdef USE_INSTANCING
            vec3 ipos = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
            float ph = ipos.x * 1.7 + ipos.z * 2.3;
            transformed.x += sin(uTime * 1.3 + ph) * 0.05 * (0.6 + ipos.y * 0.08);
            transformed.z += cos(uTime * 1.1 + ph * 1.3) * 0.04 * (0.6 + ipos.y * 0.08);
            transformed.y += sin(uTime * 2.1 + ph) * 0.02;
          #endif`)
    }
  }

  function createBougainvilleaAt(bx, bz, rotY, scale, height) {
    const g = new THREE.Group()
    g.position.set(bx, 0, bz)
    g.rotation.y = rotY
    // planter pot at the base so the vine reads as planted, not wild
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.34 * scale, 0.26 * scale, 0.5 * scale, 10), M.terra)
    pot.position.y = 0.25 * scale
    pot.castShadow = true
    g.add(pot)
    addContactShadow(bx, bz, 1.1 * scale, 1.1 * scale)
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b5744, roughness: 0.95 })
    const pts = [
      new THREE.Vector3(0, 0.2, 0),
      new THREE.Vector3(0.1, height * 0.25, -0.25),
      new THREE.Vector3(-0.05, height * 0.5, 0.2),
      new THREE.Vector3(0.12, height * 0.75, -0.15),
      new THREE.Vector3(0, height, 0)
    ]
    const curve = new THREE.CatmullRomCurve3(pts)
    const trunk = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.11 * scale, 8, false), trunkMat)
    trunk.castShadow = true
    g.add(trunk)

    // canopy centers hugging the wall + draping outward
    const centers = [{ x: 0.3, y: height - 0.9, z: 0.1, r: 1.5 * scale }]
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2
      centers.push({
        x: Math.cos(a) * 1.0 * scale + 0.2,
        y: height * (0.5 + Math.random() * 0.35),
        z: Math.sin(a) * 1.0 * scale,
        r: (0.9 + Math.random() * 0.5) * scale
      })
    }
    const rSum = centers.reduce((s, c) => s + c.r, 0)

    const bractTex = toTex(makeBractCanvas())
    const leafTex = toTex(makeLeafCanvas())
    texAssets.push(bractTex, leafTex)
    const bractMat = new THREE.MeshStandardMaterial({
      map: bractTex, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.7,
      emissive: 0xd8207a, emissiveIntensity: 0.18
    })
    addSway(bractMat)
    const PETALS = 2600
    const bracts = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.15, 0.15), bractMat, PETALS)
    bracts.castShadow = true
    const dummy = new THREE.Object3D()
    const col = new THREE.Color()
    let pi = 0
    for (const c of centers) {
      const share = Math.floor(PETALS * (c.r / rSum))
      for (let i = 0; i < share && pi < PETALS; i++, pi++) {
        const v = new THREE.Vector3().randomDirection().multiplyScalar(c.r * (0.15 + Math.random() * 0.9))
        dummy.position.set(c.x + v.x, c.y + v.y * 0.8, c.z + v.z)
        dummy.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI)
        dummy.scale.setScalar(0.7 + Math.random() * 0.9)
        dummy.updateMatrix()
        bracts.setMatrixAt(pi, dummy.matrix)
        col.setHSL(0.91 + Math.random() * 0.06, 0.85, 0.45 + Math.random() * 0.25)
        bracts.setColorAt(pi, col)
      }
    }
    while (pi < PETALS) {
      const c = centers[pi % centers.length]
      dummy.position.set(c.x + (Math.random() - 0.5) * c.r * 2, c.y + (Math.random() - 0.5) * c.r * 1.6, c.z + (Math.random() - 0.5) * c.r * 2)
      dummy.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI)
      dummy.scale.setScalar(0.7 + Math.random() * 0.9)
      dummy.updateMatrix()
      bracts.setMatrixAt(pi, dummy.matrix)
      col.setHSL(0.93, 0.85, 0.5)
      bracts.setColorAt(pi, col)
      pi++
    }
    bracts.count = PETALS
    bracts.instanceMatrix.needsUpdate = true
    if (bracts.instanceColor) bracts.instanceColor.needsUpdate = true
    g.add(bracts)

    const leafMat = new THREE.MeshStandardMaterial({ map: leafTex, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.8 })
    addSway(leafMat)
    const LEAVES = 450
    const leaves = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.1, 0.1), leafMat, LEAVES)
    let li = 0
    for (const c of centers) {
      const share = Math.floor(LEAVES * (c.r / rSum))
      for (let i = 0; i < share && li < LEAVES; i++, li++) {
        const v = new THREE.Vector3().randomDirection().multiplyScalar(c.r * (0.7 + Math.random() * 0.4))
        dummy.position.set(c.x + v.x, c.y + v.y * 0.85, c.z + v.z)
        dummy.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI)
        dummy.scale.setScalar(0.8 + Math.random() * 0.8)
        dummy.updateMatrix()
        leaves.setMatrixAt(li, dummy.matrix)
      }
    }
    while (li < LEAVES) {
      const c = centers[li % centers.length]
      dummy.position.set(c.x + (Math.random() - 0.5) * c.r * 2, c.y + (Math.random() - 0.5) * c.r * 1.6, c.z + (Math.random() - 0.5) * c.r * 2)
      dummy.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI)
      dummy.updateMatrix()
      leaves.setMatrixAt(li, dummy.matrix)
      li++
    }
    leaves.count = LEAVES
    leaves.instanceMatrix.needsUpdate = true
    g.add(leaves)

    scene.add(g)
  }

  function createBougainvillea() {
    // flanking the street archway, hugging the building faces
    createBougainvilleaAt(2.62, 4.4, -Math.PI / 2, 0.85, 4.6)
    createBougainvilleaAt(-2.62, 2.4, Math.PI / 2, 0.8, 4.4)
    // over the blue door at the left alley dead end
    createBougainvilleaAt(-7.1, 6.3, Math.PI / 2, 1.0, 5.2)
    // terrace south wall corner
    createBougainvilleaAt(8.0, 2.3, Math.PI, 0.85, 4.0)
  }

  // ---------- props: bench, lantern, topiaries, sign, votive lamp, amphora ----------

  function createProps() {
    // terrace bench facing the sea
    const bench = new THREE.Group()
    bench.position.set(12.35, 0, -2.75)
    bench.rotation.y = -Math.PI / 2
    for (const dy of [0.42, 0.55]) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.06, 0.4), M.wood)
      slat.position.y = dy
      slat.castShadow = true
      bench.add(slat)
    }
    const back = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.5, 0.06), M.wood)
    back.position.set(0, 0.78, -0.18)
    back.rotation.x = -0.15
    back.castShadow = true
    bench.add(back)
    for (const sx of [-0.72, 0.72]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.44, 0.36), M.plasterDark)
      leg.position.set(sx, 0.22, 0)
      leg.castShadow = true
      bench.add(leg)
    }
    scene.add(bench)
    addContactShadow(12.35, -2.75, 2.2, 1.2)

    // terrace lantern post
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 2.5, 8), M.woodDark)
    post.position.set(12.55, 1.25, 1.6)
    post.castShadow = true
    scene.add(post)
    const lantern = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.34, 0.28),
      new THREE.MeshStandardMaterial({ color: 0x2a2a24, roughness: 0.6, emissive: 0xffb256, emissiveIntensity: 2.8 })
    )
    lantern.position.set(12.55, 2.62, 1.6)
    scene.add(lantern)
    const capT = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.16, 4), M.woodDark)
    capT.position.set(12.55, 2.86, 1.6)
    capT.rotation.y = Math.PI / 4
    scene.add(capT)
    addContactShadow(12.55, 1.6, 0.7, 0.7)

    // votive oil lamp + shelf on the right alley wall (with flickering flame)
    const lampMat = new THREE.MeshStandardMaterial({ color: 0xb8863f, roughness: 0.5, metalness: 0.3 })
    const lamp = new THREE.Mesh(new THREE.LatheGeometry([
      new THREE.Vector2(0.02, 0), new THREE.Vector2(0.09, 0.015), new THREE.Vector2(0.11, 0.05),
      new THREE.Vector2(0.09, 0.07), new THREE.Vector2(0.05, 0.075), new THREE.Vector2(0.045, 0.1)
    ], 12), lampMat)
    lamp.position.set(6.3, 1.78, -3.12)
    lamp.castShadow = true
    scene.add(lamp)
    const flame = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), new THREE.MeshStandardMaterial({ color: 0xffd9a0, emissive: 0xffa040, emissiveIntensity: 2.4 }))
    flame.position.set(6.3, 1.9, -3.12)
    flame.userData.i = 0
    scene.add(flame)
    flames = [flame]
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 0.6), new THREE.MeshStandardMaterial({ color: 0x9a9284, roughness: 0.95 }))
    shelf.position.set(6.3, 1.75, -3.14)
    shelf.castShadow = true
    scene.add(shelf)

    // taverna sign on the terrace taverna wall
    const signTex = toTex(makeSignCanvas())
    texAssets.push(signTex)
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(0.85, 0.85),
      new THREE.MeshStandardMaterial({ map: signTex, side: THREE.DoubleSide, roughness: 0.7 })
    )
    sign.position.set(12.3, 2.55, 2.42)
    sign.rotation.y = Math.PI
    sign.castShadow = true
    scene.add(sign)
    const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.5), M.woodDark)
    bracket.position.set(12.3, 3.06, 2.2)
    scene.add(bracket)

    // topiary pots along the plaza's north edge
    for (const [x, z, s] of [[-5.6, -6.9, 1.0], [-2.4, -7.0, 0.85], [1.6, -6.9, 1.1]]) {
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.3 * s, 0.24 * s, 0.42 * s, 10), M.terra)
      pot.position.set(x, 0.21 * s, z)
      pot.castShadow = true
      scene.add(pot)
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.5 * s, 6), new THREE.MeshStandardMaterial({ color: 0x6b5744, roughness: 0.95 }))
      stem.position.set(x, 0.62 * s, z)
      scene.add(stem)
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.3 * s, 10, 8), new THREE.MeshStandardMaterial({ color: 0x4e7a3d, roughness: 0.9 }))
      ball.position.set(x, 1.0 * s, z)
      ball.castShadow = true
      scene.add(ball)
      addContactShadow(x, z, 0.9 * s, 0.9 * s)
    }

    // amphora at the left alley entrance
    const amphora = new THREE.Mesh(new THREE.LatheGeometry([
      new THREE.Vector2(0.1, 0), new THREE.Vector2(0.24, 0.1), new THREE.Vector2(0.3, 0.32),
      new THREE.Vector2(0.22, 0.55), new THREE.Vector2(0.14, 0.62), new THREE.Vector2(0.16, 0.68)
    ], 14), M.terra)
    amphora.position.set(-3.2, 0, 5.3)
    amphora.castShadow = true
    scene.add(amphora)
    addContactShadow(-3.2, 5.3, 0.8, 0.8)

    // street-side potted plants
    addPottedPlant(-2.45, 12.0, 1.0)
    addPottedPlant(2.45, 17.0, 0.9)
    addPottedPlant(-2.45, 23.5, 1.1)
    addPottedPlant(2.45, 27.0, 0.85)
    addPottedPlant(-5.9, -1.8, 1.0)
    addPottedPlant(1.9, -6.4, 0.9)
    addPottedPlant(-6.2, 5.9, 0.9)
    addPottedPlant(7.0, -1.2, 0.9)
    addPottedPlant(12.8, 0.2, 0.8)
  }

  // ---------- golden-hour detail pass: sun path, beach dressing, bonfire, cats, plaza lights ----------

  function makeParasolTex(c1, c2) {
    const canvas = document.createElement('canvas')
    canvas.width = 256
    canvas.height = 64
    const ctx = canvas.getContext('2d')
    const stripes = 8
    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 === 0 ? c1 : c2
      ctx.fillRect(i * (256 / stripes), 0, 256 / stripes + 0.5, 64)
    }
    const g = ctx.createLinearGradient(0, 0, 0, 64)
    g.addColorStop(0, 'rgba(255,255,255,0.2)')
    g.addColorStop(0.55, 'rgba(0,0,0,0)')
    g.addColorStop(1, 'rgba(40,20,10,0.18)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 256, 64)
    const tex = new THREE.CanvasTexture(canvas)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.wrapS = THREE.RepeatWrapping
    tex.anisotropy = 4
    texAssets.push(tex)
    return tex
  }

  function createSunPath() {
    const tex = makeRadialTexture(128, [
      [0, 'rgba(255,236,196,0.95)'],
      [0.28, 'rgba(255,196,120,0.55)'],
      [0.62, 'rgba(255,150,84,0.2)'],
      [1, 'rgba(255,130,70,0)']
    ])
    texAssets.push(tex)
    const dirXZ = new THREE.Vector2(CY_SUN_DIR.x, CY_SUN_DIR.z).normalize()
    const yaw = Math.atan2(dirXZ.x, dirXZ.y)
    const defs = [
      { dist: 155, w: 30, l: 240, opacity: 0.18, y: SEA_Y + 0.055 },
      { dist: 105, w: 11, l: 120, opacity: 0.32, y: SEA_Y + 0.062 },
      { dist: 62, w: 5.5, l: 52, opacity: 0.4, y: SEA_Y + 0.07 }
    ]
    for (const d of defs) {
      const mat = new THREE.MeshBasicMaterial({
        map: tex, color: 0xffbf7e, transparent: true, opacity: d.opacity,
        blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide
      })
      const geo = new THREE.PlaneGeometry(d.w, d.l)
      geo.rotateX(-Math.PI / 2)
      const mesh = new THREE.Mesh(geo, mat)
      mesh.position.set(dirXZ.x * d.dist, d.y, dirXZ.y * d.dist)
      mesh.rotation.y = yaw
      mesh.renderOrder = 2
      mesh.layers.set(1) // additive water decal: main camera only, not mirrored
      scene.add(mesh)
      sunPathMats.push({ mat, base: d.opacity, phase: d.dist * 0.02 })
    }
  }

  function createBeachDressing() {
    const tealTex = makeParasolTex('#2b8580', '#f3e8d2')
    const coralTex = makeParasolTex('#c9563a', '#f3e8d2')
    const blueTex = makeParasolTex('#2f67a8', '#f3e8d2')
    const parasolMats = [tealTex, coralTex, blueTex].map((tex) => new THREE.MeshStandardMaterial({
      map: tex, roughness: 0.82, side: THREE.DoubleSide, emissive: 0x3a2414, emissiveIntensity: 0.12
    }))
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x8a6a48, roughness: 0.85 })
    const fabricCream = new THREE.MeshStandardMaterial({ color: 0xf2e6cf, roughness: 0.9, side: THREE.DoubleSide })
    const fabricTeal = new THREE.MeshStandardMaterial({ color: 0x2f7f82, roughness: 0.9, side: THREE.DoubleSide })
    const fabricCoral = new THREE.MeshStandardMaterial({ color: 0xc9563a, roughness: 0.9, side: THREE.DoubleSide })

    const addLounger = (x, z, ry, fabricMat) => {
      const g = new THREE.Group()
      for (const sx of [-0.34, 0.34]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 1.5), M.wood)
        rail.position.set(sx, 0.3, 0.2)
        rail.castShadow = true
        g.add(rail)
        for (const lz of [-0.42, 0.08, 0.78]) {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.3, 0.06), M.woodDark)
          leg.position.set(sx, 0.15, lz)
          g.add(leg)
        }
      }
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.045, 0.95), fabricMat)
      seat.position.set(0, 0.4, 0.32)
      seat.rotation.x = -0.06
      seat.castShadow = true
      g.add(seat)
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.045, 0.82), fabricMat)
      back.position.set(0, 0.62, -0.42)
      back.rotation.x = 0.62
      back.castShadow = true
      g.add(back)
      const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.09, 0.24), fabricCream)
      pillow.position.set(0, 0.87, -0.62)
      pillow.rotation.x = 0.62
      g.add(pillow)
      g.position.set(x, BEACH_Y + 0.01, z)
      g.rotation.y = ry
      scene.add(g)
      addContactShadow(x, z, 1.5, 1.9, BEACH_Y + 0.014)
    }

    const addParasol = (x, z, matIndex, tilt = 0.1, sideTable = false) => {
      const g = new THREE.Group()
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 2.3, 8), poleMat)
      pole.position.y = 1.15
      pole.castShadow = true
      g.add(pole)
      const canopy = new THREE.Mesh(new THREE.ConeGeometry(1.42, 0.48, 12, 1, true), parasolMats[matIndex])
      canopy.position.y = 2.14
      canopy.castShadow = true
      g.add(canopy)
      const finial = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), M.woodDark)
      finial.position.y = 2.43
      g.add(finial)
      const valance = new THREE.Mesh(new THREE.CylinderGeometry(1.42, 1.42, 0.12, 12, 1, true), parasolMats[matIndex])
      valance.position.y = 1.9
      g.add(valance)
      g.position.set(x, BEACH_Y, z)
      g.rotation.z = tilt
      g.rotation.x = 0.05
      scene.add(g)
      addContactShadow(x, z, 2.2, 2.2, BEACH_Y + 0.013)
      if (sideTable) {
        const table = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.36, 0.4), M.wood)
        table.position.set(x + 0.95, BEACH_Y + 0.18, z + 0.3)
        table.castShadow = true
        scene.add(table)
        const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.24, 8), M.bottleGreen)
        bottle.position.set(x + 0.95, BEACH_Y + 0.48, z + 0.3)
        scene.add(bottle)
        const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.028, 0.1, 8), M.glassCup)
        cup.position.set(x + 0.82, BEACH_Y + 0.41, z + 0.42)
        scene.add(cup)
      }
    }

    // camp A (west) + camp B (center-west) + lone lounger by the east rocks
    addParasol(-21.4, -35.2, 0, 0.1)
    addLounger(-22.3, -34.2, Math.PI + 0.12, fabricCream)
    addLounger(-20.6, -34.6, Math.PI - 0.12, fabricTeal)
    addParasol(-23.2, -31.8, 1, -0.08, true)
    addLounger(-22.4, -31.0, Math.PI - 0.18, fabricCoral)
    addParasol(-2.9, -35.9, 2, 0.09)
    addLounger(-3.4, -35.2, Math.PI + 0.2, fabricCream)
    for (const [tx, tz, mat] of [[-22.28, -34.25, fabricTeal], [-22.42, -31.05, fabricCream], [-3.48, -35.22, fabricCoral]]) {
      const towel = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.07, 0.3), mat)
      towel.position.set(tx + 0.15, BEACH_Y + 0.55, tz + 0.15)
      towel.rotation.y = 0.2
      scene.add(towel)
    }
  }

  function createBeachFire() {
    const fx = -17.6, fz = -36.4
    const g = new THREE.Group()
    g.position.set(fx, BEACH_Y, fz)
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x6f675c, roughness: 0.95, flatShading: true })
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4
      const s = new THREE.Mesh(new THREE.DodecahedronGeometry(0.16 + (i % 2) * 0.04, 0), stoneMat)
      s.position.set(Math.cos(a) * 0.58, 0.08, Math.sin(a) * 0.58)
      s.rotation.set(a, i, 0)
      s.castShadow = true
      g.add(s)
    }
    const logMat = new THREE.MeshStandardMaterial({ color: 0x3a2c22, roughness: 0.95 })
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 4 + 0.3
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.85, 7), logMat)
      log.position.set(Math.cos(a) * 0.16, 0.24, Math.sin(a) * 0.16)
      log.rotation.z = Math.PI / 2 - 0.35
      log.rotation.y = a
      log.castShadow = true
      g.add(log)
    }
    const emberMat = new THREE.MeshStandardMaterial({ color: 0xff7a2a, emissive: 0xff5a14, emissiveIntensity: 2.2, roughness: 0.6 })
    for (let i = 0; i < 5; i++) {
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), emberMat)
      const a = i * 1.3
      e.position.set(Math.cos(a) * 0.2, 0.16 + (i % 2) * 0.08, Math.sin(a) * 0.2)
      g.add(e)
    }
    const flameDefs = [
      { x: 0, z: 0, r: 0.24, h: 0.82, color: 0xff5e1c, opacity: 0.58 },
      { x: 0.06, z: 0.05, r: 0.15, h: 0.62, color: 0xff9430, opacity: 0.68 },
      { x: -0.04, z: 0.02, r: 0.08, h: 0.44, color: 0xffd27a, opacity: 0.76 }
    ]
    const fireFlames = []
    for (const fd of flameDefs) {
      const f = new THREE.Mesh(
        new THREE.ConeGeometry(fd.r, fd.h, 8, 3, true),
        new THREE.MeshBasicMaterial({ color: fd.color, transparent: true, opacity: fd.opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
      )
      f.geometry.translate(0, fd.h / 2, 0)
      f.position.set(fd.x, 0.24, fd.z)
      g.add(f)
      fireFlames.push({ mesh: f, baseH: fd.h, phase: fd.x * 10 })
    }
    const light = new THREE.PointLight(0xff8a3c, 13, 18, 2)
    light.position.set(0, 0.9, 0)
    g.add(light)
    const bench = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 1.7, 9), M.wood)
    bench.rotation.z = Math.PI / 2
    bench.rotation.y = 0.5
    bench.position.set(-1.1, 0.22, 1.0)
    bench.castShadow = true
    g.add(bench)
    scene.add(g)
    addContactShadow(fx, fz, 1.8, 1.8, BEACH_Y + 0.015)
    beachFire = { group: g, light, flames: fireFlames, baseIntensity: 13 }
  }

  function createPlazaLights() {
    const addStrand = (a, b, sag, bulbCount) => {
      const pts = []
      for (let i = 0; i <= 12; i++) {
        const t = i / 12
        pts.push(new THREE.Vector3(
          a.x + (b.x - a.x) * t,
          a.y + (b.y - a.y) * t - Math.sin(t * Math.PI) * sag,
          a.z + (b.z - a.z) * t
        ))
      }
      const curve = new THREE.CatmullRomCurve3(pts)
      scene.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.012, 4, false), M.cable))
      for (let k = 1; k <= bulbCount; k++) {
        const t = k / (bulbCount + 1)
        const p = curve.getPoint(t)
        const socket = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.1, 6), M.iron)
        socket.position.set(p.x, p.y - 0.05, p.z)
        scene.add(socket)
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), M.bulb)
        bulb.position.set(p.x, p.y - 0.13, p.z)
        scene.add(bulb)
      }
    }
    addStrand(new THREE.Vector3(-6.25, 4.7, -6.3), new THREE.Vector3(2.55, 4.8, -6.1), 0.55, 8)
    addStrand(new THREE.Vector3(-6.25, 4.2, -0.3), new THREE.Vector3(2.55, 4.35, -1.5), 0.4, 7)
  }

  function createCats() {
    const makeCat = ({ fur, belly, stripe = null, pose = 'sit' }) => {
      const g = new THREE.Group()
      const furMat = new THREE.MeshStandardMaterial({ color: fur, roughness: 0.86 })
      const bellyMat = new THREE.MeshStandardMaterial({ color: belly, roughness: 0.88 })
      const darkMat = new THREE.MeshStandardMaterial({ color: 0x2c2622, roughness: 0.7 })
      const eyeMat = new THREE.MeshStandardMaterial({ color: 0xd4ea62, emissive: 0x7a9a20, emissiveIntensity: 0.55, roughness: 0.25 })
      if (pose === 'sit') {
        const haunch = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 9), furMat)
        haunch.scale.set(1.0, 0.95, 1.15)
        haunch.position.set(0, 0.17, -0.05)
        g.add(haunch)
        const chest = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 9), furMat)
        chest.scale.set(0.86, 1.35, 0.86)
        chest.position.set(0, 0.31, 0.06)
        chest.rotation.x = -0.22
        g.add(chest)
        const bib = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), bellyMat)
        bib.scale.set(0.8, 1.2, 0.6)
        bib.position.set(0, 0.31, 0.14)
        g.add(bib)
        for (const sx of [-0.07, 0.07]) {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.3, 8), furMat)
          leg.position.set(sx, 0.15, 0.12)
          g.add(leg)
          const paw = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), bellyMat)
          paw.scale.set(1.0, 0.5, 1.3)
          paw.position.set(sx, 0.03, 0.16)
          g.add(paw)
        }
        const tailCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0.02, 0.08, -0.16),
          new THREE.Vector3(0.19, 0.05, 0.0),
          new THREE.Vector3(0.22, 0.05, 0.22),
          new THREE.Vector3(0.1, 0.06, 0.34)
        ])
        g.add(new THREE.Mesh(new THREE.TubeGeometry(tailCurve, 18, 0.034, 6), furMat))
      } else {
        const body = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 9), furMat)
        body.scale.set(1.5, 0.62, 0.82)
        body.position.set(0, 0.12, 0.0)
        g.add(body)
        const bellyLoaf = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), bellyMat)
        bellyLoaf.scale.set(1.35, 0.4, 0.75)
        bellyLoaf.position.set(0, 0.07, -0.02)
        g.add(bellyLoaf)
        const tailCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0.22, 0.07, -0.02),
          new THREE.Vector3(0.36, 0.05, -0.08),
          new THREE.Vector3(0.46, 0.04, 0.0),
          new THREE.Vector3(0.5, 0.04, 0.12)
        ])
        g.add(new THREE.Mesh(new THREE.TubeGeometry(tailCurve, 16, 0.032, 6), furMat))
      }
      // head pivot
      const head = new THREE.Group()
      head.position.set(0, pose === 'sit' ? 0.46 : 0.19, pose === 'sit' ? 0.11 : 0.24)
      const skull = new THREE.Mesh(new THREE.SphereGeometry(0.115, 12, 10), furMat)
      skull.scale.set(1.0, 0.92, 1.0)
      head.add(skull)
      const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), bellyMat)
      muzzle.scale.set(1.15, 0.75, 0.9)
      muzzle.position.set(0, -0.035, 0.085)
      head.add(muzzle)
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 5), new THREE.MeshStandardMaterial({ color: 0xe58a8a, roughness: 0.5 }))
      nose.position.set(0, -0.02, 0.14)
      head.add(nose)
      for (const sx of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.13, 4), furMat)
        ear.position.set(sx * 0.072, 0.115, -0.01)
        ear.rotation.y = Math.PI / 4
        ear.rotation.z = sx * -0.16
        head.add(ear)
        const inner = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.08, 4), new THREE.MeshStandardMaterial({ color: 0xf2b6b0, roughness: 0.7 }))
        inner.position.set(sx * 0.072, 0.112, 0.008)
        inner.rotation.y = Math.PI / 4
        inner.rotation.z = sx * -0.16
        head.add(inner)
        if (pose === 'sit') {
          const eye = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 6), eyeMat)
          eye.scale.set(0.8, 1.0, 0.5)
          eye.position.set(sx * 0.05, 0.025, 0.095)
          head.add(eye)
          const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.009, 6, 5), darkMat)
          pupil.scale.set(0.45, 1.3, 0.6)
          pupil.position.set(sx * 0.05, 0.025, 0.113)
          head.add(pupil)
        } else {
          const eye = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.009, 0.02), darkMat)
          eye.position.set(sx * 0.05, 0.02, 0.098)
          eye.rotation.z = sx * 0.15
          head.add(eye)
        }
        for (let w = 0; w < 2; w++) {
          const wh = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.005, 0.005), new THREE.MeshBasicMaterial({ color: 0xf5efe2 }))
          wh.position.set(sx * 0.13, -0.04 + w * 0.025, 0.105)
          wh.rotation.y = sx * 0.3
          wh.rotation.z = sx * (w === 0 ? 0.12 : -0.06)
          head.add(wh)
        }
      }
      if (stripe !== null) {
        const stripeMat = new THREE.MeshStandardMaterial({ color: stripe, roughness: 0.86 })
        for (let k = -1; k <= 1; k++) {
          const st = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.012, 0.12), stripeMat)
          st.position.set(k * 0.045, 0.112, 0.0)
          head.add(st)
        }
      }
      g.add(head)
      g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true } })
      return { group: g, head }
    }

    // 1. orange tabby sitting on a taverna chair
    const tabby = makeCat({ fur: 0xd8863f, belly: 0xf4e3c8, stripe: 0xa55a24, pose: 'sit' })
    tabby.group.position.set(12.15, 0.49, 0.7)
    tabby.group.rotation.y = -1.25
    tabby.group.scale.setScalar(0.78)
    scene.add(tabby.group)
    critters.push({ ...tabby, kind: 'sit', phase: 0.4, baseY: 0.49 })

    // 2. white-grey cat loafing on the terrace parapet facing the sunset sea
    const loaf = makeCat({ fur: 0xdcd6cb, belly: 0xf5f1e6, stripe: null, pose: 'loaf' })
    loaf.group.position.set(13.22, 0.815, -1.6)
    loaf.group.rotation.y = Math.PI / 2 + 0.1
    loaf.group.scale.setScalar(0.9)
    scene.add(loaf.group)
    critters.push({ ...loaf, kind: 'loaf', phase: 2.1, baseY: 0.815 })

    // 3. tuxedo beach cat sitting by the shoreline watching the caique
    const tux = makeCat({ fur: 0x2e2f33, belly: 0xf3efe4, stripe: null, pose: 'sit' })
    tux.group.position.set(-11.0, BEACH_Y + 0.01, -33.6)
    tux.group.rotation.y = 2.9
    tux.group.scale.setScalar(0.8)
    scene.add(tux.group)
    addContactShadow(-11.0, -33.6, 0.9, 0.9, BEACH_Y + 0.014)
    critters.push({ ...tux, kind: 'sit', phase: 4.2, baseY: BEACH_Y + 0.01 })
  }

  // ---------- Blender hero assets: windmill islet, caique, plaza donkey ----------

  function createWindmillIslet() {
    const cx = 27.0, cz = -19.2
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x918779, roughness: 0.95, flatShading: true })
    const rockDark = new THREE.MeshStandardMaterial({ color: 0x746b5f, roughness: 0.96, flatShading: true })
    const rocks = [
      [0.0, -5.2, 0.0, 5.3, 4.2, 4.4, rockMat],
      [-3.8, -5.7, 1.6, 3.5, 3.4, 3.2, rockDark],
      [3.4, -5.9, 2.0, 3.2, 3.0, 3.0, rockMat],
      [3.8, -5.5, -2.2, 3.6, 3.5, 3.2, rockDark],
      [-3.2, -6.0, -2.4, 3.1, 2.9, 2.8, rockMat],
      [0.8, -6.3, 3.2, 2.5, 2.6, 2.4, rockDark],
      [-1.0, -4.6, -0.4, 4.6, 3.7, 4.0, rockMat]
    ]
    for (const [dx, dy, dz, sx, sy, sz, mat] of rocks) {
      const m = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 0), mat)
      m.position.set(cx + dx, dy, cz + dz)
      m.scale.set(sx, sy, sz)
      m.rotation.set(vhash(dx, 1, dz) * 0.4, vhash(2, dz, dx) * Math.PI, vhash(dz, dx, 3) * 0.4)
      m.castShadow = true
      m.receiveShadow = true
      scene.add(m)
    }
    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 3.9, 4.2, 12), rockDark)
    skirt.position.set(cx, -3.2, cz)
    scene.add(skirt)
    // whitewashed terrace pad under the windmill
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 3.5, 0.5, 20), M.plasterDark)
    pad.position.set(cx, -1.28, cz)
    pad.receiveShadow = true
    pad.castShadow = true
    scene.add(pad)
    // tiny whitewashed chapel with blue dome beside the windmill
    const chapel = new THREE.Group()
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.8, 2.4), M.white)
    body.position.y = 0.9
    body.castShadow = true
    chapel.add(body)
    const domeBase = new THREE.Mesh(new THREE.CylinderGeometry(0.98, 1.02, 0.32, 18), M.white)
    domeBase.position.y = 1.92
    domeBase.castShadow = true
    chapel.add(domeBase)
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.95, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), M.dome)
    dome.position.y = 2.06
    dome.castShadow = true
    chapel.add(dome)
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.45, 0.04), M.white)
    crossV.position.y = 3.3
    chapel.add(crossV)
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.04, 0.04), M.white)
    crossH.position.y = 3.38
    chapel.add(crossH)
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.0, 0.08), M.blue)
    door.position.set(0, 0.55, 1.22)
    chapel.add(door)
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.38, 0.05), M.windowGlass)
    win.position.set(0, 1.25, 1.24)
    chapel.add(win)
    chapel.position.set(cx + 2.45, -1.03, cz - 0.55)
    chapel.rotation.y = -0.85
    scene.add(chapel)
  }

  function loadCycladesAssets() {
    const loader = new GLTFLoader()
    const load = (url) => loader.loadAsync(url)
    const smokeTex = makeRadialTexture(64, [
      [0, 'rgba(240,234,224,0.6)'],
      [0.55, 'rgba(200,194,186,0.24)'],
      [1, 'rgba(170,166,160,0)']
    ])
    texAssets.push(smokeTex)
    const UP = new THREE.Vector3(0, 1, 0)

    // ---- windmill on the rocky islet (east / north-east of the terrace) ----
    load(CYCLADES_MODELS.windmill).then((gltf) => {
      if (disposed) return
      const root = gltf.scene
      root.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = true
          o.receiveShadow = true
          if (o.material?.name === 'CycSailCanvas') {
            o.material.emissive = new THREE.Color(0x5a3a22)
            o.material.emissiveIntensity = 0.32
          }
        }
      })
      windmillSails = root.getObjectByName('WindmillSails')
      if (windmillSails) windmillSails.castShadow = true
      root.position.set(27.0, -1.05, -19.2)
      root.rotation.y = -0.75
      root.scale.setScalar(1.12)
      scene.add(root)
      windmill = { group: root }
      createWindmillIslet()
    }).catch((err) => console.warn('[cyclades] windmill GLB failed to load', err))

    // ---- caique floating in the cove off the beach ----
    load(CYCLADES_MODELS.caique).then((gltf) => {
      if (disposed) return
      const group = gltf.scene
      group.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = true
          o.receiveShadow = true
          if (o.material?.name === 'FurledCanvas') {
            o.material.emissive = new THREE.Color(0x5a3a22)
            o.material.emissiveIntensity = 0.28
          }
        }
      })
      const baseX = -14.4, baseZ = -43.4, baseY = SEA_Y + 0.02, baseYaw = -Math.PI / 2 - 0.12
      group.position.set(baseX, baseY, baseZ)
      group.rotation.y = baseYaw
      scene.add(group)
      caique = { group, baseX, baseY, baseZ, baseYaw, phase: 0.7 }
      caiqueLight = new THREE.PointLight(0xffb46c, 16, 16, 2)
      caiqueLight.position.set(0.55, 1.9, -1.15)
      group.add(caiqueLight)
      const bowFill = new THREE.PointLight(0xffc07a, 6, 9, 2)
      bowFill.position.set(0, 1.3, 3.3)
      group.add(bowFill)
      const smokeBase = new THREE.Vector3(0.36, 2.66, -2.28).applyAxisAngle(UP, baseYaw).add(group.position)
      for (let i = 0; i < 5; i++) {
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({
          map: smokeTex, color: 0xe0d2bc, transparent: true, opacity: 0.2, depthWrite: false
        }))
        sp.position.copy(smokeBase)
        sp.scale.setScalar(0.55)
        scene.add(sp)
        caiqueSmoke.push({ sprite: sp, base: smokeBase.clone(), phase: i / 5 })
      }
      if (gullMaterials) {
        const pg = createPerchedGull(gullMaterials)
        pg.group.scale.setScalar(0.78)
        pg.group.position.set(0.05, 1.12, 3.52)
        pg.group.rotation.y = Math.PI * 0.85
        group.add(pg.group)
        extraPerched.push({ ...pg, phase: 1.7 })
      }
    }).catch((err) => console.warn('[cyclades] caique GLB failed to load', err))

    // ---- donkey standing in the plaza by the bell tower ----
    load(CYCLADES_MODELS.donkey).then((gltf) => {
      if (disposed) return
      const root = gltf.scene
      root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true } })
      root.position.set(-4.55, 0, -5.05)
      root.rotation.y = 1.1
      root.scale.setScalar(0.86)
      scene.add(root)
      donkey = {
        group: root,
        head: root.getObjectByName('DonkeyHead'),
        tail: root.getObjectByName('DonkeyTail'),
        phase: 0.6
      }
      addContactShadow(-4.55, -5.05, 2.4, 1.6, 0.014)
    }).catch((err) => console.warn('[cyclades] donkey GLB failed to load', err))
  }

  function updateCycladesLife(elapsed, delta) {
    if (windmillSails) windmillSails.rotation.z = -elapsed * 0.55
    if (caique) {
      const c = caique
      c.group.position.y = c.baseY + Math.sin(elapsed * 0.9 + c.phase) * 0.06
      c.group.rotation.y = c.baseYaw + Math.sin(elapsed * 0.28 + c.phase) * 0.03
      c.group.rotation.x = Math.sin(elapsed * 0.75 + c.phase) * 0.03
      c.group.rotation.z = Math.sin(elapsed * 0.85 + c.phase * 1.3) * 0.045
      if (caiqueLight) caiqueLight.intensity = 15 + Math.sin(elapsed * 6.7 + 0.8) * 1.8 + Math.sin(elapsed * 13.1) * 0.8
    }
    for (const s of caiqueSmoke) {
      const f = (elapsed * 0.16 + s.phase) % 1
      s.sprite.position.set(
        s.base.x + f * 1.4 + Math.sin(elapsed * 0.6 + f * 6.5 + s.phase * 9) * 0.22,
        s.base.y + f * 2.6,
        s.base.z + f * 0.7 + Math.cos(elapsed * 0.5 + f * 5) * 0.2
      )
      const sc = 0.45 + f * 1.9
      s.sprite.scale.set(sc, sc, 1)
      s.sprite.material.opacity = 0.24 * Math.sin(Math.PI * f) * (1 - f * 0.4)
    }
    if (donkey) {
      const d = donkey
      const nod = Math.sin(elapsed * 0.8 + d.phase) * 0.08 + Math.max(0, Math.sin(elapsed * 1.7 + d.phase)) * 0.04
      if (d.head) {
        d.head.rotation.x = nod
        d.head.rotation.y = Math.sin(elapsed * 0.36 + d.phase) * 0.22
        d.head.rotation.z = Math.sin(elapsed * 0.5 + 1.2) * 0.04
      }
      if (d.tail) {
        d.tail.rotation.z = Math.sin(elapsed * 2.1 + d.phase) * 0.28
        d.tail.rotation.x = Math.sin(elapsed * 1.4 + d.phase) * 0.12
      }
      d.group.position.y = Math.sin(elapsed * 0.9 + d.phase) * 0.008
    }
    for (const c of critters) {
      const look = Math.sin(elapsed * 0.55 + c.phase) + 0.35 * Math.sin(elapsed * 1.7 + c.phase * 2.3)
      if (c.kind === 'loaf') {
        c.head.rotation.y = look * 0.25
        c.head.rotation.x = -0.15 + Math.sin(elapsed * 0.9 + c.phase) * 0.05
        c.group.scale.y = (c.group.userData.baseScaleY || (c.group.userData.baseScaleY = c.group.scale.y)) * (1 + Math.sin(elapsed * 1.1 + c.phase) * 0.025)
      } else {
        const quick = Math.max(0, Math.sin(elapsed * 0.23 + c.phase)) > 0.92 ? Math.sin(elapsed * 14 + c.phase) * 0.25 : 0
        c.head.rotation.y = look * 0.5 + quick
        c.head.rotation.x = Math.sin(elapsed * 0.8 + c.phase) * 0.08
      }
    }
    if (beachFire) {
      const bf = beachFire
      for (const f of bf.flames) {
        const k = 0.82 + 0.26 * Math.sin(elapsed * 9 + f.phase) + 0.1 * Math.sin(elapsed * 17.3 + f.phase * 2)
        f.mesh.scale.set(0.9 + 0.12 * Math.sin(elapsed * 7 + f.phase), k, 0.9 + 0.12 * Math.cos(elapsed * 6 + f.phase))
      }
      bf.light.intensity = bf.baseIntensity + Math.sin(elapsed * 11.2) * 3.5 + Math.sin(elapsed * 17.7 + 1) * 2
    }
    for (const s of sunPathMats) {
      s.mat.opacity = s.base * (0.9 + 0.1 * Math.sin(elapsed * 0.8 + s.phase))
    }
    for (const pg of extraPerched) updatePerchedGull(pg, elapsed)
  }

  // ---------- fauna: gulls circling overhead (shared model from models/gull.js) ----------

  function createFauna() {
    const materials = createGullMaterials()
    gullMaterials = materials
    texAssets.push(materials.wingTex, materials.tailTex)

    const CFG = [
      { cx: 0, cy: 13, cz: -8, r: 11, speed: 0.32, phase: 0 },
      { cx: 26, cy: 10, cz: -38, r: 16, speed: 0.24, phase: 2.2 },
      { cx: -4, cy: 9, cz: 16, r: 8, speed: 0.4, phase: 4.1 },
      { cx: -12, cy: 3.5, cz: -30, r: 9, speed: 0.36, phase: 5.4 },
      { cx: 24, cy: 16, cz: -16, r: 13, speed: 0.29, phase: 3.3 },
      { cx: -8, cy: 7.5, cz: -34, r: 10.5, speed: 0.34, phase: 1.8 }
    ]
    gulls = []
    for (const cfg of CFG) {
      const gull = createGull(materials)
      // keep the apparent size of the old 1.6-unit wingspan in the village
      gull.group.scale.setScalar(0.82)
      scene.add(gull.group)
      gulls.push({ ...gull, cfg })
    }

    // one gull perched on the terrace sea parapet
    const PERCH_SCALE = 0.82
    const perched = createPerchedGull(materials)
    perched.group.scale.setScalar(PERCH_SCALE)
    perched.group.position.set(13.2, 0.81 + 0.215 * PERCH_SCALE, -4.0)
    perched.group.rotation.y = Math.PI / 2
    scene.add(perched.group)
    addContactShadow(13.2, -4.0, 0.55, 0.75, 0.812)
    perchedGull = perched
  }

  function updateGullFlight(b, elapsed) {
    const { group, cfg } = b
    const a = elapsed * cfg.speed + cfg.phase
    group.position.set(
      cfg.cx + Math.cos(a) * cfg.r,
      cfg.cy + Math.sin(elapsed * 0.7 + cfg.phase) * 0.9,
      cfg.cz + Math.sin(a) * cfg.r
    )
    // model faces +x; heading is the circle tangent (-sin a, cos a)
    group.rotation.y = Math.atan2(-Math.cos(a), -Math.sin(a))
    group.rotation.z = -0.32
    updateGull(b, elapsed, 'auto', cfg.phase)
  }

  function dispose() {
    disposed = true
    cancelAnimationFrame(frame)
    for (const t of spotTimers) clearTimeout(t)
    spotTimers = []
    spotOnRef = null
    dispose.onCleanup?.()
    if (!scene) return
    seaReflector?.dispose()
    seaReflector = null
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
    texAssets.length = 0
    windmill = windmillSails = caique = donkey = null
    caiqueLight = null
    beachFire = null
    critters = []
    extraPerched = []
    caiqueSmoke.length = 0
    sunPathMats = []
    renderer?.dispose()
    renderer = scene = camera = null
  }

  function spotOn(key) {
    spotOnRef?.(key)
  }

  return { init, dispose, spotOn, spotKey, spotFade }
}
