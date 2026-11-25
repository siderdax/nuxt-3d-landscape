import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { LoftGeometry } from 'three/addons/geometries/LoftGeometry.js'
import { DecalGeometry } from 'three/addons/geometries/DecalGeometry.js'
import { Brush, Evaluator, SUBTRACTION } from 'three-bvh-csg'
import { createNoise2D } from 'simplex-noise'
import { useCameraMove } from './useCameraMove'
import * as BufferGeometryUtils from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// ---------- alley layout constants ----------
// alley runs along Z, centered on x=0. walls face at x=±SIDE. z: -16 (far/courtyard) .. +16 (near/entrance)
const SIDE = 2.6      // half alley width
const AL = 32         // alley length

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

// linear-space texture (normal maps must stay NoColorSpace)
function toTexLinear(canvas) {
  const t = new THREE.CanvasTexture(canvas)
  t.colorSpace = THREE.NoColorSpace
  t.anisotropy = 8
  return t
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
      // wrap-safe noise via 2D torus embedding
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

// ---------- animal + decal canvases ----------

// orange tabby / grey coat: base, stripes along the body, speckle
function makeCoatCanvas(base, stripe, S = 256) {
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')
  const g = ctx.createLinearGradient(0, 0, 0, S)
  g.addColorStop(0, base)
  g.addColorStop(1, stripe)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, S, S)
  ctx.strokeStyle = 'rgba(0,0,0,0.15)'
  for (let i = 0; i < 14; i++) {
    const y = Math.random() * S
    ctx.lineWidth = 3 + Math.random() * 6
    ctx.beginPath()
    ctx.moveTo(-10, y)
    ctx.bezierCurveTo(S * 0.3, y - 14 - Math.random() * 10, S * 0.7, y + 10 + Math.random() * 12, S + 10, y - 6)
    ctx.stroke()
  }
  for (let i = 0; i < 2600; i++) {
    ctx.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)'
    ctx.fillRect(Math.random() * S, Math.random() * S, 1.5, 1.5)
  }
  return c
}

// gull wing: white base, grey coverts, black primaries with feather separations
function makeWingCanvas(S = 256) {
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')
  const g = ctx.createLinearGradient(0, 0, S, 0)
  g.addColorStop(0, '#f4f4f0')
  g.addColorStop(0.55, '#d8dad6')
  g.addColorStop(0.78, '#9aa0a4')
  g.addColorStop(0.9, '#3c4044')
  g.addColorStop(1, '#26292c')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, S, S)
  ctx.strokeStyle = 'rgba(255,255,255,0.5)'
  ctx.lineWidth = 2
  for (let i = 0; i < 10; i++) {
    const x = S * (0.55 + i * 0.045)
    ctx.beginPath()
    ctx.moveTo(x, S * 0.08)
    ctx.quadraticCurveTo(x + S * 0.05, S * 0.5, x - S * 0.02, S * 0.95)
    ctx.stroke()
  }
  ctx.strokeStyle = 'rgba(0,0,0,0.18)'
  for (let i = 0; i < 7; i++) {
    const y = S * (0.12 + i * 0.12)
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.quadraticCurveTo(S * 0.3, y + 8, S * 0.55, y)
    ctx.stroke()
  }
  return c
}

// branching plaster crack (transparent bg)
function makeCrackCanvas(S = 256) {
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')
  const branch = (x, y, ang, len, w) => {
    if (len < 6 || w < 0.4) return
    ctx.strokeStyle = `rgba(40,36,30,${0.14 + Math.random() * 0.1})`
    ctx.lineWidth = w
    const nx = x + Math.cos(ang) * len
    const ny = y + Math.sin(ang) * len
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(nx, ny)
    ctx.stroke()
    ctx.strokeStyle = 'rgba(255,255,255,0.12)'
    ctx.lineWidth = Math.max(0.4, w * 0.5)
    ctx.beginPath()
    ctx.moveTo(x + 1, y - 1)
    ctx.lineTo(nx + 1, ny - 1)
    ctx.stroke()
    branch(nx, ny, ang + (Math.random() - 0.5) * 0.9, len * 0.72, w * 0.72)
    if (Math.random() < 0.5) branch(nx, ny, ang + (Math.random() - 0.5) * 2, len * 0.5, w * 0.6)
  }
  branch(S * 0.5, 4, Math.PI / 2 + (Math.random() - 0.5) * 0.6, S * 0.24, 1.4)
  branch(S * 0.3, S * 0.15, Math.PI / 2 + (Math.random() - 0.5) * 0.8, S * 0.18, 1)
  branch(S * 0.7, S * 0.3, Math.PI / 2 + (Math.random() - 0.5) * 0.5, S * 0.16, 1)
  return c
}

// white bird-droppings / limewash drip streaks (transparent bg)
function makeStainCanvas(S = 256) {
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')
  for (let i = 0; i < 26; i++) {
    const x = Math.random() * S
    const len = S * (0.2 + Math.random() * 0.6)
    const w = 2 + Math.random() * 7
    const g = ctx.createLinearGradient(0, 0, 0, len)
    g.addColorStop(0, 'rgba(252,250,244,0.6)')
    g.addColorStop(0.75, 'rgba(250,247,240,0.35)')
    g.addColorStop(1, 'rgba(250,247,240,0)')
    ctx.fillStyle = g
    ctx.fillRect(x, 0, w, len)
    ctx.beginPath()
    ctx.arc(x + w / 2, len * 0.9, w * 1.4, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(252,250,244,0.35)'
    ctx.fill()
  }
  return c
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

// limewash wall: mottled white, drip streaks, base grime, hand-darkening
function makePlasterCanvas(S = 1024) {
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#f4f1ea'
  ctx.fillRect(0, 0, S, S)
  // large soft patches (uneven lime application)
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
  // lime streaks dripping downward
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
  // fine grain
  for (let i = 0; i < 5000; i++) {
    ctx.fillStyle = Math.random() < 0.5
      ? `rgba(255,255,255,${0.05 + Math.random() * 0.08})`
      : `rgba(120,112,96,${0.03 + Math.random() * 0.06})`
    ctx.fillRect(Math.random() * S, Math.random() * S, 1 + Math.random(), 1 + Math.random())
  }
  // organic fBm mottling (lime application unevenness beyond random blobs)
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
  // base grime (darker near the ground / hand-touch height)
  const gB = ctx.createLinearGradient(0, S, 0, S - S * 0.16)
  gB.addColorStop(0, 'rgba(96,88,70,0.30)')
  gB.addColorStop(1, 'rgba(96,88,70,0)')
  ctx.fillStyle = gB
  ctx.fillRect(0, S - S * 0.16, S, S * 0.16)
  // soft sun-bleach at the top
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
  // grout shadows between stones (irregular web)
  ctx.strokeStyle = 'rgba(120,112,96,0.35)'
  ctx.lineWidth = 3
  for (let i = 0; i < 220; i++) {
    const x = Math.random() * S, y = Math.random() * S
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + (Math.random() - 0.5) * 90, y + (Math.random() - 0.5) * 90)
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
  // grain lines
  for (let i = 0; i < 40; i++) {
    const y = Math.random() * S
    const g = ctx.createLinearGradient(0, y, 0, y + 8)
    g.addColorStop(0, 'rgba(0,0,0,0)')
    g.addColorStop(0.5, `rgba(0,0,0,${0.08 + Math.random() * 0.14})`)
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, y, S, 8)
  }
  // knots
  for (let i = 0; i < 12; i++) {
    const x = Math.random() * S, y = Math.random() * S
    ctx.strokeStyle = `rgba(0,0,0,${0.12 + Math.random() * 0.1})`
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.ellipse(x, y, 2 + Math.random() * 5, 1 + Math.random() * 3, Math.random(), 0, Math.PI * 2)
    ctx.stroke()
  }
  // aged patina (darker at the bottom)
  const g = ctx.createLinearGradient(0, 0, 0, S)
  g.addColorStop(0, 'rgba(255,255,255,0.08)')
  g.addColorStop(1, 'rgba(30,18,10,0.45)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, S, S)
  return c
}

// ---------- exposed volcanic stone patch ----------

function makeStonePatchCanvas(S = 256) {
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')
  // mortar bedding fills the whole patch; stone blocks are laid in courses over it
  ctx.fillStyle = '#ddd6c4'
  ctx.fillRect(0, 0, S, S)
  const shades = ['#8a8378', '#97907f', '#7c766c', '#a29a8c', '#6f6a60', '#8f887a']
  let y = -6
  while (y < S) {
    const h = 16 + Math.random() * 18
    let x = -10 - Math.random() * 30
    while (x < S) {
      const w = 22 + Math.random() * 38
      ctx.fillStyle = shades[Math.floor(Math.random() * shades.length)]
      ctx.beginPath()
      const pts = 6
      const bx = x + 2, by = y + 2, bw = w - 4, bh = h - 4
      for (let k = 0; k <= pts; k++) {
        const j = 2
        const corners = [
          [bx + Math.random() * j, by + Math.random() * j],
          [bx + bw - Math.random() * j, by + Math.random() * j],
          [bx + bw - Math.random() * j, by + bh - Math.random() * j],
          [bx + Math.random() * j, by + bh - Math.random() * j]
        ]
        const p = corners[k % 4]
        if (k === 0) ctx.moveTo(p[0], p[1])
        else ctx.lineTo(p[0], p[1])
      }
      ctx.closePath()
      ctx.fill()
      for (let m = 0; m < 26; m++) {
        ctx.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,0.16)' : 'rgba(255,255,255,0.12)'
        ctx.fillRect(bx + Math.random() * bw, by + Math.random() * bh, 1.5, 1.5)
      }
      x += w
    }
    y += h
  }
  return c
}

// ---------- bougainvillea bract + leaf ----------

function makeBractCanvas(S = 64) {
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')
  // papery magenta bracts (dense, no bold white center)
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
  // tiny pale true flower center (subtle)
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

// open-water gradient: near (canvas bottom) deep blue -> far/horizon (top) hazy light blue
function makeSeaCanvas(S = 256) {
  const c = document.createElement('canvas')
  c.width = S
  c.height = S
  const ctx = c.getContext('2d')
  const g = ctx.createLinearGradient(0, 0, 0, S)
  g.addColorStop(0, '#8fbdd8')
  g.addColorStop(0.14, '#2f77b4')
  g.addColorStop(0.5, '#1560a8')
  g.addColorStop(1, '#0a3d75')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, S, S)
  // faint scattered wave glints
  for (let i = 0; i < 140; i++) {
    const y = Math.random() * S
    const x = Math.random() * S
    const w = 3 + Math.random() * 18
    ctx.fillStyle = `rgba(255,255,255,${0.03 + Math.random() * 0.06})`
    ctx.fillRect(x, y, w, 1)
  }
  return c
}

// vertical sea backdrop (for the right side alley vista): sky on top, a sharp horizon, sea below
function makeSeaBackCanvas(S = 512) {
  const c = document.createElement('canvas')
  c.width = S
  c.height = S
  const ctx = c.getContext('2d')
  const H = Math.floor(S * 0.5)
  const sky = ctx.createLinearGradient(0, 0, 0, H)
  sky.addColorStop(0, '#cfe8f4')
  sky.addColorStop(1, '#8fc4e0')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, S, H)
  const sea = ctx.createLinearGradient(0, H, 0, S)
  sea.addColorStop(0, '#2f77b4')
  sea.addColorStop(0.5, '#1560a8')
  sea.addColorStop(1, '#0a3d75')
  ctx.fillStyle = sea
  ctx.fillRect(0, H, S, S - H)
  ctx.fillStyle = 'rgba(255,255,255,0.45)'
  ctx.fillRect(0, H - 1, S, 2)
  for (let i = 0; i < 220; i++) {
    const y = H + Math.random() * (S - H)
    const x = Math.random() * S
    const w = 3 + Math.random() * 22
    ctx.fillStyle = `rgba(255,255,255,${0.03 + Math.random() * 0.08})`
    ctx.fillRect(x, y, w, 1)
  }
  return c
}

// ---------- scene ----------

export function useCycladesScene(containerRef) {
  let renderer, scene, camera, orbit, frame, stopCameraMove
  let disposed = false
  const texAssets = []

  let bells = null
  let birds = null
  let cat = null
  let seaMapRef = null
  let foamMapRef = null
  let swayUniforms = []

  function init() {
    if (!containerRef.value) return
    const container = containerRef.value
    const width = container.clientWidth
    const height = container.clientHeight

    renderer = new THREE.WebGLRenderer({ antialias: true })
    renderer.setSize(width, height)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.18
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    container.appendChild(renderer.domElement)

    scene = new THREE.Scene()
    scene.background = new THREE.Color(0xcfe4f4)
    scene.fog = new THREE.Fog(0xdcecf7, 40, 200)

    // street-level, nearly level camera with a wide lens so the alley walls
    // converge at ~45° (matching the reference photo's diagonal view)
    camera = new THREE.PerspectiveCamera(68, width / height, 0.1, 600)
    camera.position.set(-0.5, 1.6, 11.0)

    orbit = new OrbitControls(camera, renderer.domElement)
    orbit.target.set(-1.1, 1.9, -6.0)
    orbit.enableDamping = true
    orbit.dampingFactor = 0.05
    orbit.minDistance = 1.5
    orbit.maxDistance = 45
    orbit.maxPolarAngle = Math.PI / 1.92

    // debug: ?cam=x,y,z,tx,ty,tz overrides the camera for verification
    if (typeof window !== 'undefined') {
      const m = new URLSearchParams(window.location.search).get('cam')
      if (m) {
        const p = m.split(',').map(Number)
        if (p.length === 6 && p.every((n) => Number.isFinite(n))) {
          camera.position.set(p[0], p[1], p[2])
          orbit.target.set(p[3], p[4], p[5])
        }
      }
    }
    stopCameraMove = useCameraMove(camera, orbit, 8)

    // ---- lights: bright midday-afternoon sun from the upper right ----
    scene.add(new THREE.AmbientLight(0xfff6ea, 0.5))
    scene.add(new THREE.HemisphereLight(0xdcefff, 0xfff8ec, 0.85))
    const sun = new THREE.DirectionalLight(0xfff3da, 3.0)
    sun.position.set(26, 42, 14)
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    sun.shadow.camera.left = -24
    sun.shadow.camera.right = 24
    sun.shadow.camera.top = 26
    sun.shadow.camera.bottom = -24
    sun.shadow.camera.near = 5
    sun.shadow.camera.far = 120
    sun.shadow.bias = -0.0004
    scene.add(sun)

    // warm bounce light inside the courtyard
    const courtLight = new THREE.PointLight(0xfff0d0, 30, 30, 2)
    courtLight.position.set(0, 5, -17)
    scene.add(courtLight)

    // ---- sky dome + sun disc ----
    {
      const skyGeo = new THREE.SphereGeometry(400, 24, 12)
      const skyMat = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          top: { value: new THREE.Color(0x7cb0de) },
          mid: { value: new THREE.Color(0xd2e8f6) },
          bot: { value: new THREE.Color(0xf2f8fd) }
        },
        vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: `
          varying vec3 vP; uniform vec3 top; uniform vec3 mid; uniform vec3 bot;
          void main(){
            float h = normalize(vP).y;
            vec3 c = h < 0.08 ? mix(bot, mid, smoothstep(-0.15, 0.08, h)) : mix(mid, top, smoothstep(0.08, 0.6, h));
            gl_FragColor = vec4(c, 1.0);
          }`
      })
      scene.add(new THREE.Mesh(skyGeo, skyMat))
      const sunTex = makeRadialTexture(128, [
        [0, 'rgba(255,255,255,1)'],
        [0.25, 'rgba(255,250,235,0.95)'],
        [0.55, 'rgba(255,244,214,0.35)'],
        [1, 'rgba(255,240,200,0)']
      ])
      texAssets.push(sunTex)
      const sunSprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: sunTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false
      }))
      sunSprite.position.set(-190, 190, -160)
      sunSprite.scale.setScalar(120)
      scene.add(sunSprite)
    }

    // ---- build ----
    createGround()
    createSea()
    createBuildings()
    createBellTower()
    createDoors()
    createBlueGate()
    createRooftopDomes()
    createSideAlleys()
    createWindows()
    createBougainvillea()
    createProps()
    createCourt()
    createFauna()

    const onResize = () => {
      const w = container.clientWidth
      const h = container.clientHeight
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setSize(w, h)
    }
    window.addEventListener('resize', onResize)
    dispose.onCleanup = () => {
      window.removeEventListener('resize', onResize)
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
          b.group.rotation.x = Math.sin(elapsed * 1.6 + i * 1.7) * 0.12
          b.group.rotation.z = Math.cos(elapsed * 1.3 + i * 2.1) * 0.08
        })
      }
      if (birds) for (const b of birds) updateBird(b, elapsed, delta)
      if (cat) updateCat(cat, elapsed)
      if (seaMapRef) seaMapRef.offset.x += delta * 0.003
      if (foamMapRef) foamMapRef.offset.x -= delta * 0.012
      orbit.update()
      renderer.render(scene, camera)
    }
    animate()
  }

  // ---------- ground: cobblestone alley ----------

  function createGround() {
    // land (cliff top) — ends at the sea cliff edge (z = -20); the sea fills everything beyond
    // the base is split into four slabs, leaving a hole for the left side alley's lower terrace (pit)
    const baseMat = new THREE.MeshStandardMaterial({ color: 0xe2dbcb, roughness: 0.96 })
    const addBase = (w, d, x, z) => {
      const g = new THREE.PlaneGeometry(w, d)
      g.rotateX(-Math.PI / 2)
      const m = new THREE.Mesh(g, baseMat)
      m.position.set(x, -0.06, z)
      m.receiveShadow = true
      scene.add(m)
    }
    addBase(139.5, 160, -80.25, 60)   // A: x -150..-10.5
    addBase(155, 160, 72.5, 60)       // B: x -5..150
    addBase(5.5, 21.5, -7.75, -9.25)  // C: x -10.5..-5, z -20..1.5
    addBase(5.5, 131.6, -7.75, 74.2)  // D: x -10.5..-5, z 8.4..140

    const mortarTex = toTex(makeMortarCanvas())
    texAssets.push(mortarTex)
    const mortarNormal = toTexLinear(heightToNormalCanvas(makeMortarCanvas(512), 2.4))
    mortarNormal.wrapS = mortarNormal.wrapT = THREE.RepeatWrapping
    mortarNormal.repeat.set(4, 8)
    const mortarMicro = makeTileNormalTex(77, 256, 1.4, 10)
    texAssets.push(mortarNormal, mortarMicro)
    const mortarMat = new THREE.MeshStandardMaterial({
      map: mortarTex,
      normalMap: mortarNormal,
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughnessMap: mortarTex,
      color: 0xffffff, roughness: 0.9
    })
    // gently curving street, extended both behind the camera (+z) and into the far town (-z)
    const ST_ZMIN = -19, ST_ZMAX = 40
    const path = new THREE.PlaneGeometry(SIDE * 2 + 2.4, ST_ZMAX - ST_ZMIN, 24, 96)
    path.rotateX(-Math.PI / 2)
    {
      const pos = path.attributes.position
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), z = pos.getZ(i)
        pos.setX(i, x + Math.sin(z * 0.12) * 0.35)
        pos.setY(i, Math.sin(x * 2.1 + z * 1.7) * 0.02 + Math.cos(x * 3.3 - z * 0.9) * 0.015)
      }
      path.computeVertexNormals()
    }
    const pathMesh = new THREE.Mesh(path, mortarMat)
    pathMesh.position.y = -0.02
    pathMesh.receiveShadow = true
    scene.add(pathMesh)

    // instanced rounded basalt cobbles across the full street
    const stoneGeo = new THREE.IcosahedronGeometry(0.085, 1)
    stoneGeo.scale(1, 0.45, 1)
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0.05, normalMap: mortarMicro, normalScale: new THREE.Vector2(0.6, 0.6) })
    const dummy = new THREE.Object3D()
    const color = new THREE.Color()
    const STONES = 2700
    const stones = new THREE.InstancedMesh(stoneGeo, stoneMat, STONES)
    stones.castShadow = true
    stones.receiveShadow = true
    for (let i = 0; i < STONES; i++) {
      const z = ST_ZMIN + 2 + Math.random() * (ST_ZMAX - ST_ZMIN - 4)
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
  }

  // ---------- sea: the town sits on a cliff above open water ----------

  function createSea() {
    const CLIFF_Z = -20
    // cliff face dropping from the terrace (y = 0) down to below sea level
    const cliff = new THREE.Mesh(
      new THREE.BoxGeometry(300, 9, 1.2),
      new THREE.MeshStandardMaterial({ color: 0xc3b89f, roughness: 0.96 })
    )
    cliff.position.set(0, -4.5, CLIFF_Z - 0.55)
    cliff.receiveShadow = true
    scene.add(cliff)

    // sea surface: deep blue with a gradient toward a hazy horizon (fog-free so it reads at distance)
    const seaTex = toTex(makeSeaCanvas())
    seaTex.wrapS = THREE.RepeatWrapping
    seaTex.repeat.set(2, 1)
    seaMapRef = seaTex
    texAssets.push(seaTex)
    const sea = new THREE.Mesh(
      new THREE.PlaneGeometry(900, 480),
      new THREE.MeshStandardMaterial({ map: seaTex, roughness: 0.2, metalness: 0.1, fog: false })
    )
    sea.rotation.x = -Math.PI / 2
    sea.position.set(0, -8, -200)
    scene.add(sea)

    // waterline foam: band climbing the cliff face + slick on the water at its foot
    foamMapRef = toTex(makeFoamCanvas())
    foamMapRef.wrapS = foamMapRef.wrapT = THREE.RepeatWrapping
    foamMapRef.repeat.set(24, 1)
    texAssets.push(foamMapRef)
    const foamMat = new THREE.MeshStandardMaterial({
      map: foamMapRef, transparent: true, opacity: 0.85, roughness: 0.4, fog: false, depthWrite: false
    })
    const foamWall = new THREE.Mesh(new THREE.PlaneGeometry(300, 1.6), foamMat)
    foamWall.position.set(0, -7.65, -19.93)
    scene.add(foamWall)
    const foamFloor = new THREE.Mesh(new THREE.PlaneGeometry(300, 1.0), foamMat)
    foamFloor.rotation.x = -Math.PI / 2
    foamFloor.position.set(0, -7.985, -20.4)
    scene.add(foamFloor)

    // distant hazy headlands (clusters of low hills) on the water
    const isleMat1 = new THREE.MeshStandardMaterial({ color: 0x5484ad, roughness: 0.95, fog: false })
    const isleMat2 = new THREE.MeshStandardMaterial({ color: 0x658fb2, roughness: 0.95, fog: false })
    const addIsle = (x, z, r, sx, sy, sz, mat) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 12), mat)
      m.scale.set(sx, sy, sz)
      m.position.set(x, -8 + r * sy, z)
      scene.add(m)
    }
    addIsle(-64, -300, 26, 1.25, 0.4, 0.7, isleMat1)   // left headland (two low hills)
    addIsle(-38, -294, 15, 1.15, 0.34, 0.6, isleMat1)
    addIsle(90, -330, 20, 1.2, 0.4, 0.6, isleMat2)     // right headland
    addIsle(112, -324, 12, 1.05, 0.3, 0.5, isleMat2)

    // a small white yacht on the water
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
    yacht.position.set(22, -7.7, -140)
    yacht.rotation.y = -0.4
    yacht.scale.setScalar(1.4)
    yacht.traverse((o) => { if (o.isMesh) o.castShadow = false })
    scene.add(yacht)
  }

  // ---------- buildings: whitewashed cubist massing ----------

  function createBuildings() {
    const plasterTex = toTex(makePlasterCanvas())
    const plasterBump = toTex(makePlasterBumpCanvas())
    const plasterNormal = toTexLinear(heightToNormalCanvas(makePlasterBumpCanvas(), 2.6))
    plasterNormal.wrapS = plasterNormal.wrapT = THREE.RepeatWrapping
    plasterNormal.repeat.set(3, 3)
    texAssets.push(plasterTex, plasterBump, plasterNormal)
    const plasterMat = new THREE.MeshStandardMaterial({
      map: plasterTex, bumpMap: plasterBump, bumpScale: 0.25,
      normalMap: plasterNormal, normalScale: new THREE.Vector2(0.8, 0.8),
      color: 0xffffff, roughness: 0.92, metalness: 0
    })
    const darkPlaster = new THREE.MeshStandardMaterial({
      map: plasterTex, bumpMap: plasterBump, bumpScale: 0.2,
      normalMap: plasterNormal, normalScale: new THREE.Vector2(0.7, 0.7),
      color: 0xd8d2c4, roughness: 0.95
    })

    // wall: deterministically warped box (no cracks at shared corners)
    const wall = (w, h, d, x, y, z, mat = plasterMat) => {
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
    // bright coping band along the top of a wall
    const coping = (w, d, x, y, z, rotY = 0) => {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.1, 0.12, d + 0.1),
        new THREE.MeshStandardMaterial({ color: 0xfdfcf6, roughness: 0.85 })
      )
      m.position.set(x, y, z)
      m.rotation.y = rotY
      m.castShadow = true
      scene.add(m)
    }

    // left side (face at x = -SIDE): tall house with the blue door + bougainvillea wall
    const L1 = wall(4.5, 10.5, 9, -4.85, 5.25, -5)          // L1: z -9.5..-0.5
    const L2a = wall(4.5, 8.5, 7, -4.85, 4.25, 3)            // L2a: z -0.5..6.5 (blue door + tree)
    wall(4.5, 13, 5.5, -4.85, 6.5, -16.25)       // L3: far high house
    wall(4.5, 9.5, 4.5, -4.85, 4.75, -11.5)      // L4: fills the gap
    coping(9, 4.5, -4.85, 10.55, -5)
    coping(7, 4.5, -4.85, 8.55, 3)
    coping(5.5, 4.5, -4.85, 13.05, -16.25)
    // upper floor jutting over the alley (eave)
    wall(1.9, 0.35, 7, -2.75, 8.7, -4)

    // right side (face at x = +SIDE): church wall + bell tower + houses
    const R1a = wall(4.5, 9, 3, 4.85, 4.5, -9.5)             // R1a: z -11..-8
    const R1b = wall(4.5, 9, 3, 4.85, 4.5, -2.5)             // R1b: z -4..-1 (stone patch)
    const R2 = wall(4.5, 7.5, 10, 4.85, 3.75, 4)             // R2: z -1..9 (wooden door)
    wall(4.5, 12, 6, 4.85, 6, -13.5, darkPlaster) // R3: far
    coping(3, 4.5, 4.85, 9.05, -9.5)
    coping(3, 4.5, 4.85, 9.05, -2.5)
    coping(10, 4.5, 4.85, 7.55, 4)
    coping(6, 4.5, 4.85, 12.05, -13.5)

    // the street continues behind the camera (+z) so turning around keeps the town going
    const L5 = wall(4.5, 9.5, 7.5, -4.85, 4.75, 13.25)        // L5: z 9.5..17
    wall(4.5, 12, 6.5, -4.85, 6, 20.25)            // L6: z 17..23.5
    const R4 = wall(4.5, 8.5, 7, 4.85, 4.25, 12.5)            // R4: z 9..16
    wall(4.5, 11, 7, 4.85, 5.5, 19.5, darkPlaster) // R5: z 16..23
    coping(7.5, 4.5, -4.85, 9.55, 13.25)
    coping(6.5, 4.5, -4.85, 12.05, 20.25)
    coping(7, 4.5, 4.85, 8.55, 12.5)
    coping(7, 4.5, 4.85, 11.05, 19.5)
    // one more block so the street keeps going behind
    wall(4.5, 10, 6.5, -4.85, 5, 26.75)            // L7: z 23.5..30
    wall(4.5, 9, 6, 4.85, 4.5, 26, darkPlaster)    // R6: z 23..29
    coping(6.5, 4.5, -4.85, 10.05, 26.75)
    coping(6, 4.5, 4.85, 9.05, 26)

    // far end: low side walls framing the courtyard gap
    wall(2.5, 5.0, 0.9, -2.65, 2.5, -15.5)       // C-left
    wall(2.5, 6.0, 0.9, 2.65, 3.0, -15.5)        // C-right
    coping(0.9, 2.5, -2.65, 5.05, -15.5)
    coping(0.9, 2.5, 2.65, 6.05, -15.5)

    // the far end opens onto the sea (see createSea) — no town cluster beyond the cliff

    // ---- wall detail pass: crack/stain decals + wall-mounted votive lamp ----
    // votive oil lamp on a small shelf fixed to the right wall (R1b face at x = 2.6)
    const lampMat = new THREE.MeshStandardMaterial({ color: 0xb8863f, roughness: 0.5, metalness: 0.3 })
    const lamp = new THREE.Mesh(new THREE.LatheGeometry([
      new THREE.Vector2(0.02, 0), new THREE.Vector2(0.09, 0.015), new THREE.Vector2(0.11, 0.05),
      new THREE.Vector2(0.09, 0.07), new THREE.Vector2(0.05, 0.075), new THREE.Vector2(0.045, 0.1)
    ], 12), lampMat)
    lamp.position.set(SIDE - 0.22, 1.78, -2.5)
    lamp.castShadow = true
    scene.add(lamp)
    const flame = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), new THREE.MeshStandardMaterial({ color: 0xffd9a0, emissive: 0xffa040, emissiveIntensity: 2.4 }))
    flame.position.set(SIDE - 0.22, 1.9, -2.5)
    scene.add(flame)
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 0.6), new THREE.MeshStandardMaterial({ color: 0x9a9284, roughness: 0.95 }))
    shelf.position.set(SIDE - 0.21, 1.75, -2.5)
    shelf.castShadow = true
    scene.add(shelf)
    for (const sz of [-0.22, 0.22]) {
      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.05, 0.05), shelf.material)
      brace.position.set(SIDE - 0.24, 1.69, -2.5 + sz)
      brace.rotation.z = 0.5
      scene.add(brace)
    }

    const crackTex = toTex(makeCrackCanvas())
    const stainTex = toTex(makeStainCanvas())
    texAssets.push(crackTex, stainTex)
    const decalMat = (tex, op) => new THREE.MeshStandardMaterial({
      map: tex, transparent: true, opacity: op, roughness: 1, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
    })
    const crackMat = decalMat(crackTex, 0.6)
    const stainMat = decalMat(stainTex, 0.6)
    const addDecal = (mesh, mat, px, py, pz, ry, sx, sy, sz) => {
      const dg = new DecalGeometry(mesh, new THREE.Vector3(px, py, pz), new THREE.Euler(0, ry, 0), new THREE.Vector3(sx, sy, sz))
      scene.add(new THREE.Mesh(dg, mat))
    }
    const HALF_PI = Math.PI / 2
    // ground-level stress cracks on both alley faces
    addDecal(L1, crackMat, -2.66, 0.6, -2.8, HALF_PI, 0.7, 2.0, 0.5)
    addDecal(L2a, crackMat, -2.66, 0.5, 4.8, HALF_PI, 0.55, 1.6, 0.5)
    addDecal(L5, crackMat, -2.66, 0.7, 12.2, HALF_PI, 0.6, 1.8, 0.5)
    addDecal(R2, crackMat, 2.66, 0.55, 7.2, -HALF_PI, 0.6, 1.5, 0.5)
    addDecal(R4, crackMat, 2.66, 0.6, 15.2, -HALF_PI, 0.65, 1.7, 0.5)
    // limewash drip streaks below windows
    addDecal(R1a, stainMat, 2.66, 5.3, -8.5, -HALF_PI, 0.5, 1.6, 0.5)
    addDecal(L1, stainMat, -2.66, 5.9, -2.5, HALF_PI, 0.5, 1.4, 0.5)
  }

  // ---------- bell tower ----------

  function createBellTower() {
    const g = new THREE.Group()
    const plasterTex = toTex(makePlasterCanvas(512))
    texAssets.push(plasterTex)
    const mat = new THREE.MeshStandardMaterial({ map: plasterTex, color: 0xffffff, roughness: 0.9 })
    const T = (geo, m = mat) => {
      const mesh = new THREE.Mesh(geo, m)
      mesh.castShadow = true
      mesh.receiveShadow = true
      g.add(mesh)
      return mesh
    }
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.9 })

    // stepped body (narrowing courses)
    T(new THREE.BoxGeometry(2.6, 4.4, 2.6, 4, 6, 4).translate(0, 2.2, 0))
    T(new THREE.BoxGeometry(2.9, 0.5, 2.9, 4, 2, 4).translate(0, 4.65, 0))
    const tier = T(new THREE.BoxGeometry(2.2, 3.6, 2.2, 4, 5, 4).translate(0, 6.8, 0))
    T(new THREE.BoxGeometry(2.4, 0.45, 2.4, 4, 2, 4).translate(0, 8.9, 0))
    T(new THREE.BoxGeometry(1.9, 0.3, 1.9).translate(0, 9.25, 0))
    // cross
    const crossMat = new THREE.MeshStandardMaterial({ color: 0xe8e4da, roughness: 0.85 })
    T(new THREE.BoxGeometry(0.1, 1.1, 0.1).translate(0, 9.95, 0), crossMat)
    T(new THREE.BoxGeometry(0.6, 0.1, 0.1).translate(0, 10.25, 0), crossMat)

    // arched opening on the +z face: dark recessed opening + raised frame
    const recessShape = new THREE.Shape()
    recessShape.moveTo(-0.7, 0)
    recessShape.lineTo(0.7, 0)
    recessShape.lineTo(0.7, 0.9)
    recessShape.absarc(0, 0.9, 0.7, 0, Math.PI, false)
    recessShape.closePath()
    const frameShape = new THREE.Shape()
    frameShape.moveTo(-0.82, 0)
    frameShape.lineTo(0.82, 0)
    frameShape.lineTo(0.82, 0.9)
    frameShape.absarc(0, 0.9, 0.82, 0, Math.PI, false)
    frameShape.closePath()
    const holePath = new THREE.Path()
    holePath.moveTo(-0.7, 0)
    holePath.lineTo(0.7, 0)
    holePath.lineTo(0.7, 0.9)
    holePath.absarc(0, 0.9, 0.7, 0, Math.PI, false)
    holePath.closePath()
    frameShape.holes.push(holePath)
    // real through-cut arch (CSG): the bells now read against the sky from both sides
    {
      const cutGeo = new THREE.ExtrudeGeometry(recessShape, { depth: 3, bevelEnabled: false, curveSegments: 18 })
      cutGeo.translate(0, 0, -1.5)
      const towerBrush = new Brush(tier.geometry)
      towerBrush.updateMatrixWorld()
      const archBrush = new Brush(cutGeo)
      archBrush.position.set(0, 6.0, 0)
      archBrush.updateMatrixWorld()
      const evTower = new Evaluator()
      evTower.useGroups = false
      const towerCut = evTower.evaluate(towerBrush, archBrush, SUBTRACTION)
      tier.geometry.dispose()
      tier.geometry = towerCut.geometry
      tier.geometry.computeVertexNormals()
    }
    const frameMatT = new THREE.MeshStandardMaterial({ color: 0xece8dd, roughness: 0.8, side: THREE.DoubleSide })
    const archFrame = new THREE.Mesh(new THREE.ShapeGeometry(frameShape), frameMatT)
    archFrame.position.set(0, 6.05, 1.135)
    g.add(archFrame)
    const archFrame2 = new THREE.Mesh(new THREE.ShapeGeometry(frameShape), frameMatT)
    archFrame2.position.set(0, 6.05, -1.135)
    g.add(archFrame2)
    // stone sill under the opening on both faces
    for (const sz of [1.16, -1.16]) {
      const sill = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.09, 0.16), frameMatT)
      sill.position.set(0, 6.0, sz)
      sill.castShadow = true
      g.add(sill)
    }
    // small niche on the base course (alley side, -x)
    T(new THREE.BoxGeometry(0.12, 0.9, 0.7).translate(-1.31, 2.0, 0.8), darkMat)

    // two bronze bells hanging in the arch
    const bellTex = makeRadialTexture(64, [
      [0, 'rgba(120,90,50,0.9)'],
      [0.7, 'rgba(90,64,34,0.9)'],
      [1, 'rgba(60,40,20,0.9)']
    ])
    texAssets.push(bellTex)
    const bronze = new THREE.MeshStandardMaterial({
      map: bellTex, color: 0xcfa75f, roughness: 0.45, metalness: 0.4,
      emissive: 0x6a4a24, emissiveIntensity: 0.75
    })
    const bellProfile = [
      new THREE.Vector2(0.02, 0.9),
      new THREE.Vector2(0.1, 0.88),
      new THREE.Vector2(0.13, 0.8),
      new THREE.Vector2(0.12, 0.72),
      new THREE.Vector2(0.14, 0.6),
      new THREE.Vector2(0.19, 0.45),
      new THREE.Vector2(0.24, 0.34),
      new THREE.Vector2(0.3, 0.26),
      new THREE.Vector2(0.33, 0.2),
      new THREE.Vector2(0.34, 0.14),
      new THREE.Vector2(0.31, 0.1)
    ]
    const bellGeo = new THREE.LatheGeometry(bellProfile, 18)
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x3a3d42, metalness: 0.6, roughness: 0.5 })
    if (!bells) bells = []
    // shared yoke bar across the top of the arch
    const yoke = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.08, 0.1), ironMat)
    yoke.position.set(0, 7.4, 1.18)
    g.add(yoke)
    // two bells hanging from the yoke (pivot at the top so they swing naturally)
    const makeBell = (xOff) => {
      const bg = new THREE.Group()
      bg.position.set(xOff, 7.4, 1.2)
      const bell = new THREE.Mesh(bellGeo, bronze)
      bell.position.y = -0.9
      bell.castShadow = true
      bg.add(bell)
      g.add(bg)
      bells.push({ group: bg })
    }
    makeBell(-0.34)
    makeBell(0.34)
    g.position.set(1.7, 0, -4.5)
    scene.add(g)
  }

  // ---------- doors ----------

  function createDoors() {
    // blue glass door, left wall (front faces +x, into the alley)
    const blueMat = new THREE.MeshStandardMaterial({ color: 0x1568b8, roughness: 0.5, metalness: 0.2 })
    const doorG = new THREE.Group()
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.5, 1.5), blueMat)
    frame.position.set(0, 1.25, 0)
    doorG.add(frame)
    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 2.2, 1.2),
      new THREE.MeshStandardMaterial({ color: 0x1c2a30, roughness: 0.15, metalness: 0.6, transparent: true, opacity: 0.8 })
    )
    glass.position.set(0.05, 1.2, 0)
    doorG.add(glass)
    // mullion on the glass
    const mull = new THREE.Mesh(new THREE.BoxGeometry(0.02, 2.2, 0.05), blueMat)
    mull.position.set(0.09, 1.2, 0)
    doorG.add(mull)
    const step = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 0.16, 1.7),
      new THREE.MeshStandardMaterial({ color: 0xd8d2c4, roughness: 0.8 })
    )
    step.position.set(0.45, 0.08, 0)
    doorG.add(step)
    const handle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.02, 0.02, 0.3, 8),
      new THREE.MeshStandardMaterial({ color: 0xd8c26a, metalness: 0.8, roughness: 0.3 })
    )
    handle.rotation.x = Math.PI / 2
    handle.position.set(0.11, 1.1, 0.5)
    doorG.add(handle)
    doorG.position.set(-SIDE + 0.05, 0, 5.5)
    doorG.traverse((o) => { o.castShadow = true })
    scene.add(doorG)
    // second blue door on the street-continuation (L5 inner face, seen from the street)
    const doorG2 = doorG.clone()
    doorG2.position.set(-SIDE + 0.05, 0, 13)
    scene.add(doorG2)
    // blue door on the far front face (L6, seen when the camera turns around)
    const doorG3 = doorG.clone()
    doorG3.rotation.y = -Math.PI / 2
    doorG3.position.set(-4.0, 0, 23.45)
    scene.add(doorG3)

    // dark wood double door with iron grille, right wall (front faces -x)
    const woodTex = toTex(makeWoodCanvas('#5a3a24'))
    texAssets.push(woodTex)
    const woodMat = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.7, metalness: 0.05 })
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x23252a, roughness: 0.5, metalness: 0.7 })
    const door2 = new THREE.Group()
    const slab = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.7, 1.9), woodMat)
    slab.position.y = 1.35
    door2.add(slab)
    for (let i = 0; i < 2; i++) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.3, 0.8), woodMat)
      panel.position.set(-0.08, 1.35, i === 0 ? -0.48 : 0.48)
      door2.add(panel)
      for (let b = 0; b < 5; b++) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.03, 2.2, 0.03), ironMat)
        bar.position.set(-0.11, 1.35, (i === 0 ? -0.48 : 0.48) + (b - 2) * 0.18)
        door2.add(bar)
      }
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.8), ironMat)
      rail.position.set(-0.11, 2.2, i === 0 ? -0.48 : 0.48)
      door2.add(rail)
    }
    const handle2 = new THREE.Mesh(
      new THREE.CylinderGeometry(0.015, 0.015, 0.25, 8),
      new THREE.MeshStandardMaterial({ color: 0xc8b050, metalness: 0.8, roughness: 0.35 })
    )
    handle2.position.set(-0.13, 1.3, -0.1)
    door2.add(handle2)
    // stone threshold
    const thr = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 0.12, 2.1),
      new THREE.MeshStandardMaterial({ color: 0x8a8378, roughness: 0.9 })
    )
    thr.position.set(-0.2, 0.06, 0)
    thr.castShadow = true
    door2.add(thr)
    door2.position.set(SIDE - 0.05, 0, 3.0)
    door2.traverse((o) => { o.castShadow = true })
    scene.add(door2)
  }

  // ---------- blue arched gate + stone steps (ref2b) ----------

  function createBlueGate() {
    const g = new THREE.Group()
    const GZ = 3
    const blueMat = new THREE.MeshStandardMaterial({ color: 0x1c5fa6, roughness: 0.45, metalness: 0.2 })
    const blueWoodTex = toTex(makeWoodCanvas('#1c5fa6'))
    texAssets.push(blueWoodTex)
    const gateMat = new THREE.MeshStandardMaterial({ map: blueWoodTex, roughness: 0.55, metalness: 0.1, color: 0xa6c4ec })
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x9a9284, roughness: 0.95 })
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x14181c, roughness: 0.9 })
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xd8c26a, metalness: 0.8, roughness: 0.3 })
    // left wall faces +x (into the alley); steps run toward +x, gate face at local x = 0

    // stone staircase: 3 steps rising toward a raised platform at the gate
    const plat = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.6, 2.6), stoneMat)
    plat.position.set(0.5, 0.3, GZ)
    g.add(plat)
    for (const [sx, sh] of [[1.2, 0.4], [1.6, 0.27], [2.0, 0.14]]) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.4, sh, 2.4), stoneMat)
      s.position.set(sx, sh / 2, GZ)
      g.add(s)
    }
    // dark recessed opening behind the gate (reads as a shadowed doorway)
    const recess = new THREE.Mesh(new THREE.BoxGeometry(0.3, 3.4, 1.7), darkMat)
    recess.position.set(-0.08, 1.7, GZ)
    g.add(recess)
    // blue double gate: rectangular body + semicircular top
    const gateBody = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.5, 1.5), gateMat)
    gateBody.position.set(0.12, 1.25, GZ)
    g.add(gateBody)
    const topShape = new THREE.Shape()
    topShape.absarc(0, 0, 0.75, 0, Math.PI, false)
    topShape.closePath()
    const gateTop = new THREE.Mesh(new THREE.ShapeGeometry(topShape), gateMat)
    gateTop.rotation.y = Math.PI / 2
    gateTop.position.set(0.12, 2.5, GZ)
    g.add(gateTop)
    // center split (double doors) + gold handles
    const split = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.5, 0.05), darkMat)
    split.position.set(0.15, 1.25, GZ)
    g.add(split)
    for (const hz of [-0.2, 0.2]) {
      const h = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), goldMat)
      h.position.set(0.18, 1.15, GZ + hz)
      g.add(h)
    }
    // blue arch frame: jambs + lintel + semicircular torus
    for (const jz of [-0.82, 0.82]) {
      const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.6, 0.2), blueMat)
      jamb.position.set(0.02, 1.3, GZ + jz)
      g.add(jamb)
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, 1.84), blueMat)
    lintel.position.set(0.02, 2.59, GZ)
    g.add(lintel)
    const arch = new THREE.Mesh(new THREE.TorusGeometry(0.82, 0.1, 8, 24, Math.PI), blueMat)
    arch.rotation.y = Math.PI / 2
    arch.position.set(0.02, 2.59, GZ)
    g.add(arch)

    // bougainvillea pots flanking the gate (ref2b)
    const terraTex = toTex(makeTerracottaCanvas())
    texAssets.push(terraTex)
    const bractTex = toTex(makeBractCanvas())
    texAssets.push(bractTex)
    const potProfile = [
      new THREE.Vector2(0.05, 0), new THREE.Vector2(0.16, 0.02), new THREE.Vector2(0.19, 0.1),
      new THREE.Vector2(0.17, 0.24), new THREE.Vector2(0.2, 0.28), new THREE.Vector2(0.19, 0.3)
    ]
    const potGeo = new THREE.LatheGeometry(potProfile, 12)
    const terraMat = new THREE.MeshStandardMaterial({ map: terraTex, roughness: 0.85 })
    for (const pz of [GZ - 1.05, GZ + 1.05]) {
      const p = new THREE.Mesh(potGeo, terraMat)
      p.position.set(0.5, 0.6, pz)
      p.scale.setScalar(1.1)
      g.add(p)
      const fol = new THREE.InstancedMesh(
        new THREE.PlaneGeometry(0.34, 0.34),
        new THREE.MeshStandardMaterial({ map: bractTex, alphaTest: 0.4, side: THREE.DoubleSide, color: 0xe0407a, roughness: 0.8 }),
        50
      )
      const dd = new THREE.Object3D()
      for (let i = 0; i < 50; i++) {
        const v = new THREE.Vector3().randomDirection().multiplyScalar(0.45)
        dd.position.set(0.5 + v.x, 0.95 + v.y, pz + v.z)
        dd.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI)
        dd.updateMatrix()
        fol.setMatrixAt(i, dd.matrix)
      }
      fol.count = 50
      fol.instanceMatrix.needsUpdate = true
      fol.castShadow = true
      g.add(fol)
    }

    g.position.set(-SIDE + 0.02, 0, 0)
    g.traverse((o) => { if (o.isMesh) o.castShadow = true })
    scene.add(g)
  }

  // ---------- small rooftop domes (ref2b) ----------

  function createRooftopDomes() {
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xd8c26a, metalness: 0.7, roughness: 0.4 })
    const addDome = (x, y, z, r, color) => {
      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(r * 1.05, r * 1.12, 0.3, 20),
        new THREE.MeshStandardMaterial({ color: 0xf0ece2, roughness: 0.9 })
      )
      base.position.set(x, y + 0.15, z)
      base.castShadow = true
      scene.add(base)
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(r, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2),
        new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.1 })
      )
      dome.scale.y = 0.9
      dome.position.set(x, y + 0.3, z)
      dome.castShadow = true
      scene.add(dome)
      const fin = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.35, 8), goldMat)
      fin.position.set(x, y + 0.3 + r * 0.9 + 0.08, z)
      scene.add(fin)
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), goldMat)
      orb.position.set(x, y + 0.3 + r * 0.9 + 0.3, z)
      scene.add(orb)
    }
    addDome(4.85, 7.5, 5.5, 0.55, 0x2f6fb0)    // blue dome over the blue-gate house (R2)
    addDome(-4.85, 8.5, 5.0, 0.5, 0xb0503a)    // red dome on L2
    addDome(4.85, 12.0, -13.5, 0.5, 0xf0ece2)  // white dome on R3
    addDome(-4.85, 12.0, 20.25, 0.5, 0x2f6fb0) // blue dome on L6
  }

  // ---------- side alleys: left (ref2a descending stairs) + right (ref3a cliff vista) ----------

  function createSideAlleys() {
    const plasterTex = toTex(makePlasterCanvas())
    texAssets.push(plasterTex)
    const plasterMat = new THREE.MeshStandardMaterial({ map: plasterTex, color: 0xffffff, roughness: 0.92 })
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xd8d2c4, roughness: 0.9 })
    const floorMat = new THREE.MeshStandardMaterial({ color: 0xe6e0d2, roughness: 0.95 })

    // ================= LEFT side alley (ref2a) =================
    // opening in the left wall (L2a ends z=6.5, L5 starts z=9.5) -> gap z 6.5..9.5
    // open corridor (ground) + curved descending stone stairs into a sunken terrace + blue door
    const AX0 = -2.6, AX1 = -5.0, AZ0 = 6.5, AZ1 = 9.5   // corridor bounds
    const ccx = (AX0 + AX1) / 2, ccz = (AZ0 + AZ1) / 2
    const cpw = AX0 - AX1, cpz = AZ1 - AZ0
    // corridor floor (ground level)
    const cf = new THREE.Mesh(new THREE.PlaneGeometry(cpw, cpz), floorMat)
    cf.rotation.x = -Math.PI / 2
    cf.position.set(ccx, 0.02, ccz)
    cf.receiveShadow = true
    scene.add(cf)
    // corridor walls (north z=9.5, south z=6.5), open to the sky
    for (const wz of [AZ0, AZ1]) {
      const w = new THREE.Mesh(new THREE.BoxGeometry(cpw, 3.2, 0.4, 6, 4, 1), plasterMat)
      w.position.set(ccx, 1.6, wz)
      w.castShadow = true; w.receiveShadow = true
      scene.add(w)
    }
    // sunken terrace (trench) floor — matches the hole left in the base ground (x -10.5..-5, z 1.5..8.4)
    const TRENCH = { x0: -10.5, x1: -5.0, z0: 1.5, z1: 8.4, y: -1.8 }
    const tFloor = new THREE.Mesh(new THREE.PlaneGeometry(TRENCH.x1 - TRENCH.x0, TRENCH.z1 - TRENCH.z0), floorMat)
    tFloor.rotation.x = -Math.PI / 2
    tFloor.position.set((TRENCH.x0 + TRENCH.x1) / 2, TRENCH.y + 0.02, (TRENCH.z0 + TRENCH.z1) / 2)
    tFloor.receiveShadow = true
    scene.add(tFloor)
    // trench walls (west x=-10.5 with door, north z=1.5, south z=8.4); east open to the corridor
    const tw = (w, h, d, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d, 4, 4, 2), plasterMat)
      m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true
      scene.add(m)
    }
    const tH = 2.85, tcy = TRENCH.y + tH / 2
    const tcx = (TRENCH.x0 + TRENCH.x1) / 2, tcz = (TRENCH.z0 + TRENCH.z1) / 2
    tw(0.4, tH, TRENCH.z1 - TRENCH.z0, TRENCH.x0, tcy, tcz)   // west wall (door)
    tw(TRENCH.x1 - TRENCH.x0, tH, 0.4, tcx, tcy, TRENCH.z0)   // north wall
    tw(TRENCH.x1 - TRENCH.x0, tH, 0.4, tcx, tcy, TRENCH.z1)   // south wall
    // curved descending stairs (corridor y=0 -> trench y=-1.8), run toward (-x, -z)
    // solid stone mass: every step extends down to the trench floor
    const ST_N = 9
    const stYaw = Math.atan2(-3.5, -4.5)
    for (let i = 0; i < ST_N; i++) {
      const t = i / (ST_N - 1)
      const sx = -5.0 - 3.5 * t
      const sz = 7.5 - 4.5 * t
      const top = TRENCH.y * t
      const bot = TRENCH.y - 0.1
      const h = Math.max(0.1, top - bot)
      const step = new THREE.Mesh(new THREE.BoxGeometry(2.0, h, 0.8), stoneMat)
      step.position.set(sx, bot + h / 2, sz)
      step.rotation.y = stYaw
      step.castShadow = true; step.receiveShadow = true
      scene.add(step)
    }
    // blue arched door on the west wall
    const dg = new THREE.Group()
    const dFrame = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.1, 1.3), new THREE.MeshStandardMaterial({ color: 0x1c5fa6, roughness: 0.45, metalness: 0.2 }))
    dFrame.position.set(0.2, 1.05, 0)
    dg.add(dFrame)
    const dTop = new THREE.Shape()
    dTop.absarc(0, 0, 0.65, 0, Math.PI, false)
    dTop.closePath()
    const dArch = new THREE.Mesh(new THREE.ShapeGeometry(dTop), new THREE.MeshStandardMaterial({ color: 0x1c5fa6, roughness: 0.45, metalness: 0.2 }))
    dArch.rotation.y = Math.PI / 2
    dArch.position.set(0.2, 2.1, 0)
    dg.add(dArch)
    const dGlass = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.8, 1.0), new THREE.MeshStandardMaterial({ color: 0x16242c, roughness: 0.2, metalness: 0.5, transparent: true, opacity: 0.8 }))
    dGlass.position.set(0.28, 0.95, 0)
    dg.add(dGlass)
    dg.position.set(TRENCH.x0, TRENCH.y, 4.5)
    scene.add(dg)

    // ================= RIGHT side alley (ref3a): cliffside vista =================
    // opening in the right wall (R1a ends z=-8, R1b starts z=-4) -> gap z -8..-4
    // short alley -> a raised cliff with a cascading white town, blue domes, bell tower + sea backdrop
    const RX0 = 2.6, RX1 = 6.0, RZ0 = -10.5, RZ1 = -4   // alley bounds (open end faces the cliff court)
    const rcx = (RX0 + RX1) / 2, rcz = (RZ0 + RZ1) / 2
    const rw = RX1 - RX0, rz = RZ1 - RZ0
    // alley floor
    const rf = new THREE.Mesh(new THREE.PlaneGeometry(rw, rz), floorMat)
    rf.rotation.x = -Math.PI / 2
    rf.position.set(rcx, 0.02, rcz)
    rf.receiveShadow = true
    scene.add(rf)
    // alley walls (north z=-8, south z=-4)
    for (const wz of [RZ0, RZ1]) {
      const w = new THREE.Mesh(new THREE.BoxGeometry(rw, 3.6, 0.4, 5, 4, 1), plasterMat)
      w.position.set(rcx, 1.8, wz)
      w.castShadow = true; w.receiveShadow = true
      scene.add(w)
    }
    // the raised cliff (the vista platform) — warm stone, distinct from the white town
    const CLIFFT = 5.0
    const cliffMat = new THREE.MeshStandardMaterial({ color: 0xc3b89f, roughness: 0.95 })
    const cliff = new THREE.Mesh(new THREE.BoxGeometry(7, CLIFFT, 20, 4, 2, 6), cliffMat)
    cliff.position.set(11.5, CLIFFT / 2, -5)
    cliff.castShadow = true; cliff.receiveShadow = true
    scene.add(cliff)
    // stepped terrace descending toward the alley so the town cascades (sheer wall is hidden)
    const terrace = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.4, 8, 2, 1, 3), cliffMat)
    terrace.position.set(7.3, 1.2, -6)
    terrace.castShadow = true; terrace.receiveShadow = true
    scene.add(terrace)
    // solid stone steps from the alley floor up to the terrace
    for (let i = 1; i <= 4; i++) {
      const st = new THREE.Mesh(new THREE.BoxGeometry(0.45, 2.4 - 0.6 * i, 2.6, 1, 2, 2), cliffMat)
      st.position.set(5.95 - 0.45 * i, (2.4 - 0.6 * i) / 2, -5.5)
      st.castShadow = true; st.receiveShadow = true
      scene.add(st)
    }
    // cascading white buildings on the cliff (different heights)
    const bld = (w, h, d, x, y, z, mat = plasterMat) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d, 4, 4, 2), mat)
      m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true
      scene.add(m)
    }
    const domes = new THREE.MeshStandardMaterial({ color: 0x2f6fb0, roughness: 0.5, metalness: 0.1 })
    const addVistaDome = (x, y, z, r) => {
      const dome = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), domes)
      dome.position.set(x, y, z)
      dome.castShadow = true
      scene.add(dome)
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), new THREE.MeshStandardMaterial({ color: 0xc9a227, metalness: 0.6, roughness: 0.3 }))
      orb.position.set(x, y + r + 0.06, z)
      scene.add(orb)
    }
    const terraMat = new THREE.MeshStandardMaterial({ color: 0xc0622a, roughness: 0.85 })
    const winMat = new THREE.MeshStandardMaterial({ color: 0x1d3a4a, roughness: 0.4, metalness: 0.3 })
    // white town massing (cascading) with small dark windows on the alley-facing side
    const addVistaHouse = (w, h, d, x, y, z) => {
      bld(w, h, d, x, y, z)
      const rows = Math.max(1, Math.floor(h / 1.3))
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < 2; c++) {
          const win = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.55, 0.08), winMat)
          win.position.set(x - w / 2 + 0.5 + c * (w - 1.0), y - h / 2 + 0.7 + r * 1.3, z - d / 2 - 0.02)
          scene.add(win)
        }
      }
    }
    addVistaHouse(2.6, 3.5, 2.6, 9.5, CLIFFT + 1.75, -10)
    addVistaHouse(2.6, 4.5, 3.0, 12, CLIFFT + 2.25, -7)
    addVistaHouse(3.0, 5.5, 3.0, 14.5, CLIFFT + 2.75, -11)
    addVistaHouse(2.6, 3.0, 2.6, 10.5, CLIFFT + 1.5, -13.5)
    addVistaHouse(2.6, 4.0, 3.0, 13.5, CLIFFT + 2.0, -3.5)
    addVistaHouse(2.4, 3.2, 2.4, 11.2, CLIFFT + 1.6, -4.2)
    // small houses on the lower terrace (first tier seen from the alley)
    addVistaHouse(2.2, 2.0, 2.2, 7.3, 2.4 + 1.0, -5.0)
    addVistaHouse(2.0, 1.6, 2.0, 7.2, 2.4 + 0.8, -7.4)
    // two blue domes
    addVistaDome(12, CLIFFT + 4.5, -7, 0.95)
    addVistaDome(14.5, CLIFFT + 5.5, -11, 1.05)
    // orange (terracotta) bell tower
    const tower = new THREE.Group()
    const tBody = new THREE.Mesh(new THREE.BoxGeometry(1.4, 6.5, 1.4, 3, 6, 3), terraMat)
    tBody.position.y = 3.25
    tower.add(tBody)
    const tTop = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.05, 0.7, 10), new THREE.MeshStandardMaterial({ color: 0xf0ece2, roughness: 0.8 }))
    tTop.position.y = 6.85
    tower.add(tTop)
    const tDome = new THREE.Mesh(new THREE.SphereGeometry(0.9, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), domes)
    tDome.position.y = 7.2
    tower.add(tDome)
    const tOrb = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), new THREE.MeshStandardMaterial({ color: 0xc9a227, metalness: 0.6, roughness: 0.3 }))
    tOrb.position.y = 8.15
    tower.add(tOrb)
    // bell arch (dark opening) on the tower face toward the alley
    const tArch = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.1, 0.3), new THREE.MeshStandardMaterial({ color: 0x2a1a10, roughness: 0.9 }))
    tArch.position.set(0, 4.6, -0.72)
    tower.add(tArch)
    tower.position.set(14.6, CLIFFT, -4.5)
    tower.castShadow = true
    scene.add(tower)
    // sea backdrop: a large vertical plane with sky + horizon + sea, behind the cliff
    const seaTex = toTex(makeSeaBackCanvas())
    texAssets.push(seaTex)
    const seaBack = new THREE.Mesh(
      new THREE.PlaneGeometry(50, 24),
      new THREE.MeshStandardMaterial({ map: seaTex, roughness: 0.4, metalness: 0.0, fog: false })
    )
    seaBack.rotation.y = -Math.PI / 2
    seaBack.position.set(21, 5, -5)
    scene.add(seaBack)
  }

  // ---------- windows with hinged shutters ----------

  function createWindows() {
    const woodTex = toTex(makeWoodCanvas('#7a4a2a'))
    texAssets.push(woodTex)
    const frameMat = new THREE.MeshStandardMaterial({ color: 0xf0ece2, roughness: 0.85 })
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x22343c, roughness: 0.2, metalness: 0.5, transparent: true, opacity: 0.85 })
    const slatMat = new THREE.MeshStandardMaterial({ map: woodTex, color: 0xb06a44, roughness: 0.7 })

    // hinged shutter: back + slats, hinged at x=0, opens toward the alley (-z local)
    const makeShutter = (w, h, side) => {
      const s = new THREE.Group()
      const back = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.03), slatMat)
      back.position.x = -side * w / 2
      s.add(back)
      const slats = Math.floor(h / 0.14)
      for (let i = 0; i < slats; i++) {
        const slat = new THREE.Mesh(new THREE.BoxGeometry(w - 0.06, 0.09, 0.045), slatMat)
        slat.position.set(-side * (w / 2 - 0.03), -h / 2 + (i + 0.5) * (h / slats), -0.035)
        slat.rotation.x = 0.5
        s.add(slat)
      }
      s.position.x = side * (w / 2 - 0.02)
      s.rotation.y = -side * (Math.random() < 0.25 ? 0.95 : 0.08)
      return s
    }

    const makeWindow = (x, y, z, rotY, w = 0.9, h = 1.1, shut = true) => {
      const g = new THREE.Group()
      const frame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.24, h + 0.24, 0.1), frameMat)
      g.add(frame)
      const glass = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.05), glassMat)
      glass.position.z = -0.03
      g.add(glass)
      // mullion cross
      const mv = new THREE.Mesh(new THREE.BoxGeometry(0.05, h, 0.02), frameMat)
      mv.position.z = -0.06
      g.add(mv)
      const mh = new THREE.Mesh(new THREE.BoxGeometry(w, 0.05, 0.02), frameMat)
      mh.position.z = -0.06
      g.add(mh)
      // sill (juts into the alley)
      const sill = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.08, 0.18), frameMat)
      sill.position.set(0, -h / 2 - 0.04, -0.06)
      g.add(sill)
      if (shut) {
        g.add(makeShutter(w, h, -1))
        g.add(makeShutter(w, h, 1))
      }
      g.position.set(x, y, z)
      g.rotation.y = rotY
      g.traverse((o) => { o.castShadow = true })
      scene.add(g)
    }

    // left wall windows (face +x → rotY = -PI/2)
    makeWindow(-SIDE + 0.02, 5.2, -2.5, -Math.PI / 2)
    makeWindow(-SIDE + 0.02, 8.2, -6, -Math.PI / 2, 0.7, 0.85, false)
    makeWindow(-SIDE + 0.02, 6.9, -7.5, -Math.PI / 2, 1.1, 1.3)
    // upper window behind the bougainvillea (red shutters from the photo)
    makeWindow(-SIDE + 0.02, 7.2, 5.5, -Math.PI / 2, 1.0, 1.2)
    // right wall windows (face -x → rotY = +PI/2)
    makeWindow(SIDE - 0.02, 5.0, -8.5, Math.PI / 2)
    makeWindow(SIDE - 0.02, 3.4, -10.5, Math.PI / 2, 0.7, 0.7, false)

    // windows on the street-continuation buildings behind the camera (+z)
    makeWindow(-SIDE + 0.02, 5.0, 12, -Math.PI / 2)
    makeWindow(-SIDE + 0.02, 5.0, 14.5, -Math.PI / 2, 0.8, 1.0)
    makeWindow(-SIDE + 0.02, 4.5, 19, -Math.PI / 2)
    makeWindow(-SIDE + 0.02, 7.6, 21.5, -Math.PI / 2, 0.8, 1.0, false)
    makeWindow(SIDE - 0.02, 4.2, 11, Math.PI / 2)
    makeWindow(SIDE - 0.02, 4.2, 13.5, Math.PI / 2, 0.8, 1.0)
    makeWindow(SIDE - 0.02, 5.0, 18.5, Math.PI / 2)
    makeWindow(SIDE - 0.02, 7.2, 21, Math.PI / 2, 0.8, 1.0, false)
    makeWindow(-SIDE + 0.02, 4.8, 26, -Math.PI / 2)
    makeWindow(-SIDE + 0.02, 4.8, 28.5, -Math.PI / 2, 0.8, 1.0)
    makeWindow(SIDE - 0.02, 4.5, 25.5, Math.PI / 2)
    makeWindow(SIDE - 0.02, 4.5, 27.8, Math.PI / 2, 0.8, 1.0)
    // front faces (facing +z, seen when the camera turns around) → rotY = PI
    makeWindow(-4.0, 5.0, 23.5, Math.PI, 1.0, 1.2)
    makeWindow(4.0, 5.5, 23.0, Math.PI)
    makeWindow(-4.0, 7.8, 20.25, Math.PI, 0.7, 0.9, false)
    makeWindow(4.2, 5.0, 29.05, Math.PI, 1.0, 1.2)

    // arched-top window above the wooden door (photo detail)
    {
      const g = new THREE.Group()
      const fr = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.7, 0.1), frameMat)
      g.add(fr)
      const ar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.25, 0.25, 0.1, 14, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2),
        frameMat
      )
      ar.position.y = 0.35
      g.add(ar)
      const gl = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.6, 0.05), glassMat)
      gl.position.z = -0.04
      g.add(gl)
      g.position.set(SIDE - 0.05, 4.1, 3.0)
      g.rotation.y = Math.PI / 2
      g.traverse((o) => { o.castShadow = true })
      scene.add(g)
    }

    // small cross-shaped vent on the far right courtyard wall (photo detail)
    {
      const vMat = new THREE.MeshStandardMaterial({ color: 0x3a3c40, roughness: 0.8 })
      const cv = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.5, 0.06), vMat)
      cv.position.set(1.9, 5.2, -15.0)
      scene.add(cv)
      const ch = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.4), vMat)
      ch.position.set(1.9, 5.32, -15.0)
      scene.add(ch)
    }
  }

  // ---------- bougainvillea ----------

  // GPU wind sway for instanced petal/leaf materials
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

  function createBougainvillea() {
    const g = new THREE.Group()
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b5744, roughness: 0.95 })
    // gnarled trunk in the left foreground, rising past the blue door
    const pts = [
      new THREE.Vector3(-1.5, 0.2, 9.0),
      new THREE.Vector3(-1.42, 1.5, 8.7),
      new THREE.Vector3(-1.5, 2.8, 9.3),
      new THREE.Vector3(-1.36, 4.2, 8.8),
      new THREE.Vector3(-1.44, 5.8, 9.2),
      new THREE.Vector3(-1.3, 7.8, 8.9)
    ]
    const curve = new THREE.CatmullRomCurve3(pts)
    const trunk = new THREE.Mesh(new THREE.TubeGeometry(curve, 32, 0.13, 8, false), trunkMat)
    trunk.castShadow = true
    g.add(trunk)
    // root flare at the base
    const flare = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.5, 8), trunkMat)
    flare.scale.set(1, 1, 1.6)
    flare.position.set(-1.5, 0.12, 9.0)
    flare.castShadow = true
    g.add(flare)
    // a couple of low side branches hugging the wall
    for (const [by, bx, bz] of [[1.2, -0.5, 0.3], [2.4, -0.7, -0.4]]) {
      const bp = curve.getPointAt(by / 8)
      const side = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
          bp, bp.clone().add(new THREE.Vector3(bx, 0.4, bz))
        ]), 8, 0.09, 6, false), trunkMat
      )
      side.castShadow = true
      g.add(side)
    }

    // branches reaching out over the alley
    const branchDirs = [
      new THREE.Vector3(1, 0.5, 0.4), new THREE.Vector3(0.7, 0.7, -0.5),
      new THREE.Vector3(0.4, 0.9, 0.8), new THREE.Vector3(0.9, 0.3, -0.8)
    ]
    const branchEnds = []
    for (let i = 0; i < 4; i++) {
      const t = 0.55 + i * 0.13
      const p = curve.getPointAt(t)
      const dir = branchDirs[i].clone().normalize()
      const bc = new THREE.CatmullRomCurve3([
        p,
        p.clone().add(dir.clone().multiplyScalar(1.4)),
        p.clone().add(dir.clone().multiplyScalar(3.0)).add(new THREE.Vector3(0.4, 0.8, (Math.random() - 0.5)))
      ])
      const br = new THREE.Mesh(new THREE.TubeGeometry(bc, 12, Math.max(0.03, 0.05 - i * 0.006), 6, false), trunkMat)
      br.castShadow = true
      g.add(br)
      branchEnds.push(bc.getPoint(1))
    }
    const apex = curve.getPoint(1)

    // canopy centers: hugging the left wall + draping down into the alley (like the photo)
    const centers = []
    const push = (x, y, z, r) => centers.push({ x, y, z, r })
    push(apex.x + 0.5, apex.y - 1.6, apex.z, 1.9)
    for (const e of branchEnds) push(Math.min(e.x, 0.5), e.y - 0.6, e.z, 1.2)
    push(-1.9, 6.6, 8.0, 1.9)
    push(-1.4, 5.2, 9.6, 1.7)
    push(-0.7, 5.8, 8.4, 2.0)
    push(-0.2, 4.4, 9.2, 1.6)
    push(-1.7, 3.8, 10.0, 1.4)
    push(-0.9, 3.4, 8.6, 1.4)
    push(-2.1, 4.8, 9.0, 1.5)
    push(0.1, 4.8, 9.6, 1.4)
    const rSum = centers.reduce((s, c) => s + c.r, 0)

    // petal bracts: instanced textured quads with per-instance magenta variation
    const bractTex = toTex(makeBractCanvas())
    const leafTex = toTex(makeLeafCanvas())
    texAssets.push(bractTex, leafTex)
    const bractMat = new THREE.MeshStandardMaterial({
      map: bractTex, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.7,
      emissive: 0xd8207a, emissiveIntensity: 0.18
    })
    addSway(bractMat)
    const PETALS = 7200
    const bractGeo = new THREE.PlaneGeometry(0.15, 0.15)
    const bracts = new THREE.InstancedMesh(bractGeo, bractMat, PETALS)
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

    // leaf layer under the flowers
    const leafMat = new THREE.MeshStandardMaterial({ map: leafTex, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.8 })
    addSway(leafMat)
    const LEAVES = 1200
    const leaves = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.1, 0.1), leafMat, LEAVES)
    leaves.castShadow = true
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

  // ---------- props ----------

  function createProps() {
    // stone patch on the right wall (the T-shaped one from the photo)
    const stoneTex = toTex(makeStonePatchCanvas())
    texAssets.push(stoneTex)
    const patch = new THREE.Mesh(
      new THREE.PlaneGeometry(1.4, 3.2, 8, 18),
      new THREE.MeshStandardMaterial({ map: stoneTex, bumpMap: stoneTex, bumpScale: 0.3, roughness: 0.95 })
    )
    {
      const pos = patch.geometry.attributes.position
      for (let i = 0; i < pos.count; i++) pos.setZ(i, pos.getZ(i) + (Math.random() - 0.5) * 0.03)
      patch.geometry.computeVertexNormals()
    }
    patch.position.set(SIDE - 0.03, 2.6, -1.2)
    patch.rotation.y = -Math.PI / 2
    scene.add(patch)

    // white balustrade: on the courtyard gap edges + courtyard back wall
    const balMat = new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.85 })
    const balusterProfile = [
      new THREE.Vector2(0.06, 0), new THREE.Vector2(0.075, 0.05), new THREE.Vector2(0.05, 0.12),
      new THREE.Vector2(0.065, 0.2), new THREE.Vector2(0.05, 0.28), new THREE.Vector2(0.07, 0.34),
      new THREE.Vector2(0.055, 0.4)
    ]
    const balusterGeo = new THREE.LatheGeometry(balusterProfile, 10)
    const railMat = balMat
    const addBalustrade = (x0, z0, x1, z1, y, n) => {
      const m = new THREE.InstancedMesh(balusterGeo, railMat, n)
      const d = new THREE.Object3D()
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1)
        d.position.set(x0 + (x1 - x0) * t, y, z0 + (z1 - z0) * t)
        d.rotation.set(0, 0, 0)
        d.scale.setScalar(1)
        d.updateMatrix()
        m.setMatrixAt(i, d.matrix)
      }
      m.count = n
      m.instanceMatrix.needsUpdate = true
      m.castShadow = true
      scene.add(m)
      const len = Math.hypot(x1 - x0, z1 - z0)
      const rail = new THREE.Mesh(new THREE.BoxGeometry(len + 0.1, 0.07, 0.09), railMat)
      rail.position.set((x0 + x1) / 2, y + 0.42, (z0 + z1) / 2)
      if (Math.abs(x1 - x0) > Math.abs(z1 - z0)) rail.rotation.y = 0
      else rail.rotation.y = Math.PI / 2
      rail.castShadow = true
      scene.add(rail)
    }
    // cliff-edge balustrade: low stone base + white balusters overlooking the sea
    const cliffBase = new THREE.Mesh(
      new THREE.BoxGeometry(11.4, 0.5, 0.16),
      new THREE.MeshStandardMaterial({ color: 0xd8d2c2, roughness: 0.9 })
    )
    cliffBase.position.set(0, 0.25, -19.85)
    cliffBase.castShadow = true
    cliffBase.receiveShadow = true
    scene.add(cliffBase)
    addBalustrade(-5.45, -19.85, 5.45, -19.85, 0.5, 17)

    // terracotta pot + topiary on a pedestal (right side, photo)
    const terraTex = toTex(makeTerracottaCanvas())
    texAssets.push(terraTex)
    const terraMat = new THREE.MeshStandardMaterial({ map: terraTex, roughness: 0.85 })
    const potProfile = [
      new THREE.Vector2(0.05, 0), new THREE.Vector2(0.16, 0.02), new THREE.Vector2(0.19, 0.1),
      new THREE.Vector2(0.17, 0.24), new THREE.Vector2(0.2, 0.28), new THREE.Vector2(0.19, 0.3)
    ]
    const potGeo = new THREE.LatheGeometry(potProfile, 14)
    const leafTex = toTex(makeLeafCanvas())
    texAssets.push(leafTex)
    const topMat = new THREE.MeshStandardMaterial({
      map: leafTex, alphaTest: 0.4, side: THREE.DoubleSide, color: 0x3f7a45, roughness: 0.8
    })
    const addPottedTree = (x, y, z, s = 1) => {
      const p = new THREE.Mesh(potGeo, terraMat)
      p.position.set(x, y, z)
      p.scale.setScalar(s)
      p.castShadow = true
      scene.add(p)
      const stem = new THREE.Mesh(
        new THREE.CylinderGeometry(0.02, 0.03, 0.7, 6),
        new THREE.MeshStandardMaterial({ color: 0x4a3a2a, roughness: 0.9 })
      )
      stem.position.set(x, y + 0.55 * s, z)
      stem.castShadow = true
      scene.add(stem)
      const tuft = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.3, 0.3), topMat, 60)
      const d = new THREE.Object3D()
      for (let i = 0; i < 60; i++) {
        const v = new THREE.Vector3().randomDirection().multiplyScalar(0.28)
        d.position.set(x + v.x, y + 0.85 * s + v.y, z + v.z)
        d.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI)
        d.updateMatrix()
        tuft.setMatrixAt(i, d.matrix)
      }
      tuft.count = 60
      tuft.instanceMatrix.needsUpdate = true
      tuft.castShadow = true
      scene.add(tuft)
    }
    // pedestal + potted topiary beside the bench (photo)
    const pedestal = new THREE.Mesh(
      new THREE.BoxGeometry(0.8, 0.5, 0.8),
      new THREE.MeshStandardMaterial({ color: 0xf0ece2, roughness: 0.9 })
    )
    pedestal.position.set(2.0, 0.25, -2.6)
    pedestal.castShadow = true
    scene.add(pedestal)
    addPottedTree(2.0, 0.5, -2.6, 1.0)

    // black wall lantern (right wall, photo)
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x1c1e22, roughness: 0.45, metalness: 0.7 })
    const lan = new THREE.Group()
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.26, 0.14), ironMat)
    lan.add(body)
    const glassBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.18, 0.08),
      new THREE.MeshStandardMaterial({ color: 0x3a3020, emissive: 0xffb050, emissiveIntensity: 0.35, roughness: 0.3 })
    )
    lan.add(glassBox)
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.1, 4), ironMat)
    cap.position.y = 0.18
    lan.add(cap)
    const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.2), ironMat)
    bracket.position.set(0, 0.05, 0.12)
    lan.add(bracket)
    lan.position.set(SIDE - 0.08, 3.9, 0.5)
    lan.rotation.y = -Math.PI / 2
    lan.traverse((o) => { o.castShadow = true })
    scene.add(lan)

    // stone bench along the right wall
    const bench = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 0.45, 3.4),
      new THREE.MeshStandardMaterial({ color: 0xb8b2a4, roughness: 0.9 })
    )
    bench.position.set(SIDE - 0.55, 0.225, 0.9)
    bench.castShadow = true
    bench.receiveShadow = true
    scene.add(bench)

    // window box with red geraniums under the left window
    {
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(0.28, 0.22, 0.9),
        new THREE.MeshStandardMaterial({ color: 0x5a4632, roughness: 0.8 })
      )
      box.position.set(-SIDE + 0.28, 4.35, -2.5)
      box.castShadow = true
      scene.add(box)
      const bloomMat = new THREE.MeshStandardMaterial({ color: 0xe84a5a, roughness: 0.6 })
      const N = 14
      const blooms = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.05, 1), bloomMat, N)
      const d = new THREE.Object3D()
      for (let i = 0; i < N; i++) {
        d.position.set(-SIDE + 0.28 + (Math.random() - 0.5) * 0.16, 4.5 + Math.random() * 0.08, -2.5 + (Math.random() - 0.5) * 0.8)
        d.updateMatrix()
        blooms.setMatrixAt(i, d.matrix)
      }
      blooms.count = N
      blooms.instanceMatrix.needsUpdate = true
      scene.add(blooms)
    }

    // street-continuation dressing (behind the camera, +z): potted topiaries + a bench
    addPottedTree(2.0, 0, 12, 1.0)
    addPottedTree(-2.0, 0, 14.5, 0.9)
    addPottedTree(1.8, 0, 19, 1.1)
    addPottedTree(-2.1, 0, 21, 0.9)
    addPottedTree(2.1, 0, 25.5, 1.0)
    addPottedTree(-1.9, 0, 28, 0.9)
    const bench2 = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 0.45, 3.2),
      new THREE.MeshStandardMaterial({ color: 0xb8b2a4, roughness: 0.9 })
    )
    bench2.position.set(-SIDE + 0.55, 0.225, 16.5)
    bench2.castShadow = true
    bench2.receiveShadow = true
    scene.add(bench2)

    // potted pink bougainvillea near the street-continuation (colour when looking back)
    {
      const bractMat = new THREE.MeshStandardMaterial({ color: 0xd8207a, roughness: 0.7, side: THREE.DoubleSide, emissive: 0xd8207a, emissiveIntensity: 0.15 })
      const addPotBougain = (x, z, s = 1) => {
        const p = new THREE.Mesh(potGeo, terraMat)
        p.position.set(x, 0, z)
        p.scale.setScalar(s * 1.3)
        p.castShadow = true
        scene.add(p)
        const N = 120
        const blooms = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.12 * s, 0.12 * s), bractMat, N)
        const d = new THREE.Object3D()
        const col = new THREE.Color()
        for (let i = 0; i < N; i++) {
          const v = new THREE.Vector3().randomDirection().multiplyScalar(0.4 * s)
          d.position.set(x + v.x, 0.7 * s + v.y, z + v.z)
          d.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI)
          d.scale.setScalar(0.8 + Math.random() * 0.6)
          d.updateMatrix()
          blooms.setMatrixAt(i, d.matrix)
          col.setHSL(0.91 + Math.random() * 0.06, 0.85, 0.45 + Math.random() * 0.25)
          blooms.setColorAt(i, col)
        }
        blooms.count = N
        blooms.instanceMatrix.needsUpdate = true
        if (blooms.instanceColor) blooms.instanceColor.needsUpdate = true
        blooms.castShadow = true
        scene.add(blooms)
      }
      addPotBougain(2.0, 13, 1)
      addPotBougain(-2.0, 20, 1.1)
      addPotBougain(2.0, 26.5, 1)
    }

    // laundry line crossing the alley: sagging rope + swaying sheets/towels
    {
      const ropeMat = new THREE.MeshStandardMaterial({ color: 0x9a8a6a, roughness: 0.9 })
      const sag = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-SIDE + 0.08, 3.35, 7.2),
        new THREE.Vector3(0, 3.02, 7.4),
        new THREE.Vector3(SIDE - 0.08, 3.32, 7.6)
      ])
      const rope = new THREE.Mesh(new THREE.TubeGeometry(sag, 20, 0.014, 6, false), ropeMat)
      rope.castShadow = true
      scene.add(rope)
      for (const [ax, ay, az] of [[-SIDE + 0.03, 3.35, 7.2], [SIDE - 0.03, 3.32, 7.6]]) {
        const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.14, 6), ironMat)
        pin.rotation.z = Math.PI / 2
        pin.position.set(ax, ay, az)
        scene.add(pin)
      }
      const clothMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, side: THREE.DoubleSide })
      addSway(clothMat)
      const cloths = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), clothMat, 6)
      const dl = new THREE.Object3D()
      const cl = new THREE.Color()
      const palette = [0xf6f4ec, 0x3f7fb8, 0xf6f4ec, 0xd85a5a, 0xf6f4ec, 0x6fae7a]
      for (let i = 0; i < 6; i++) {
        const t = 0.12 + (i / 5) * 0.76
        const p = sag.getPointAt(t)
        const w = 0.34 + Math.random() * 0.16
        const hgt = i % 2 === 0 ? 0.46 : 0.85
        dl.position.set(p.x, p.y - hgt / 2 - 0.02, p.z)
        dl.rotation.set(0, 0.18 + Math.random() * 0.2, 0)
        dl.scale.set(w, hgt, 1)
        dl.updateMatrix()
        cloths.setMatrixAt(i, dl.matrix)
        cl.setHex(palette[i])
        cloths.setColorAt(i, cl)
      }
      cloths.count = 6
      cloths.instanceMatrix.needsUpdate = true
      if (cloths.instanceColor) cloths.instanceColor.needsUpdate = true
      cloths.castShadow = true
      scene.add(cloths)
    }

    // bicycle parked by the bench
    {
      const bike = new THREE.Group()
      const paint = new THREE.MeshStandardMaterial({ color: 0x3f6f8a, roughness: 0.45, metalness: 0.3 })
      const steel = new THREE.MeshStandardMaterial({ color: 0x9aa0a4, roughness: 0.4, metalness: 0.7, side: THREE.DoubleSide })
      const tireMat = new THREE.MeshStandardMaterial({ color: 0x23252a, roughness: 0.9 })
      for (const wx of [-0.55, 0.55]) {
        const wt = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.028, 8, 24), tireMat)
        wt.rotation.y = Math.PI / 2
        wt.position.set(wx, 0.32, 0)
        bike.add(wt)
        const disc = new THREE.Mesh(new THREE.CircleGeometry(0.3, 12), steel)
        disc.rotation.y = Math.PI / 2
        disc.position.set(wx, 0.32, 0)
        bike.add(disc)
      }
      const tube = (a, b, r) => {
        const dir = new THREE.Vector3().subVectors(b, a)
        const len = dir.length()
        const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 6), paint)
        m.position.copy(a).addScaledVector(dir, 0.5)
        m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize())
        bike.add(m)
        return m
      }
      const P = (x, y) => new THREE.Vector3(x, y, 0)
      tube(P(-0.55, 0.32), P(-0.12, 0.78), 0.02)
      tube(P(-0.12, 0.78), P(-0.02, 0.32), 0.02)
      tube(P(-0.12, 0.78), P(0.32, 0.72), 0.018)
      tube(P(0.32, 0.72), P(0.55, 0.32), 0.018)
      tube(P(-0.02, 0.32), P(0.32, 0.72), 0.02)
      tube(P(-0.02, 0.32), P(0.55, 0.32), 0.016)
      tube(P(0.32, 0.72), P(0.34, 0.86), 0.016)
      const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.05, 0.12), tireMat)
      saddle.position.set(-0.14, 0.84, 0)
      bike.add(saddle)
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.34, 6), steel)
      bar.rotation.x = Math.PI / 2
      bar.position.set(0.34, 0.86, 0)
      bike.add(bar)
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.012, 6, 14), steel)
      ring.rotation.y = Math.PI / 2
      ring.position.set(-0.02, 0.32, 0)
      bike.add(ring)
      const basket = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.09, 0.14, 10, 1, true),
        new THREE.MeshStandardMaterial({ color: 0xb08a5a, roughness: 0.9, side: THREE.DoubleSide })
      )
      basket.position.set(0.42, 0.68, 0)
      bike.add(basket)
      bike.position.set(SIDE - 0.72, 0, -6.2)
      bike.rotation.y = 0.12
      bike.traverse((o) => { if (o.isMesh) o.castShadow = true })
      scene.add(bike)
    }

    // brass knocker on the wooden double door
    const knocker = new THREE.Mesh(
      new THREE.TorusGeometry(0.07, 0.014, 8, 16),
      new THREE.MeshStandardMaterial({ color: 0xc8b050, metalness: 0.8, roughness: 0.35 })
    )
    knocker.rotation.y = Math.PI / 2
    knocker.position.set(SIDE - 0.16, 1.75, 2.72)
    knocker.castShadow = true
    scene.add(knocker)

    // terracotta pots on the window sills
    addPottedTree(-SIDE + 0.24, 4.65, -2.5, 0.32)
    addPottedTree(-SIDE + 0.24, 6.25, -7.5, 0.3)
    addPottedTree(SIDE - 0.24, 4.45, -8.5, 0.3)

    // drainpipe hugging the left wall
    {
      const pipeMat = new THREE.MeshStandardMaterial({ color: 0x6a7076, roughness: 0.5, metalness: 0.5 })
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 8.2, 10), pipeMat)
      pipe.position.set(-SIDE + 0.09, 4.1, -0.7)
      pipe.castShadow = true
      scene.add(pipe)
      for (const py of [0.6, 2.8, 5.0, 7.2]) {
        const collar = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.02, 6, 12), pipeMat)
        collar.rotation.x = Math.PI / 2
        collar.position.set(-SIDE + 0.09, py, -0.7)
        scene.add(collar)
      }
      const elbow = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.3), pipeMat)
      elbow.position.set(-SIDE + 0.09, 0.12, -0.55)
      scene.add(elbow)
    }

    // taverna sign board over the blue gate
    {
      const signTex = toTex(makeSignCanvas())
      texAssets.push(signTex)
      const board = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, 0.55, 1.1),
        new THREE.MeshStandardMaterial({ color: 0x5a4632, roughness: 0.85 })
      )
      board.position.set(-SIDE + 0.1, 3.75, 3.0)
      board.castShadow = true
      scene.add(board)
      const face = new THREE.Mesh(
        new THREE.PlaneGeometry(1.0, 0.48),
        new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.8 })
      )
      face.rotation.y = Math.PI / 2
      face.position.set(-SIDE + 0.14, 3.75, 3.0)
      scene.add(face)
      for (const rz of [-0.42, 0.42]) {
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.3, 6), ironMat)
        rod.rotation.z = Math.PI / 2
        rod.position.set(-SIDE + 0.16, 4.06, 3.0 + rz)
        scene.add(rod)
        const drop = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.16, 6), ironMat)
        drop.position.set(-SIDE + 0.28, 3.97, 3.0 + rz)
        scene.add(drop)
      }
    }

    // coiled mooring rope + bucket by the bench
    {
      const ropeMat = new THREE.MeshStandardMaterial({ color: 0xb09868, roughness: 0.95 })
      const coil = new THREE.Group()
      for (let i = 0; i < 4; i++) {
        const t = new THREE.Mesh(new THREE.TorusGeometry(0.17 - i * 0.015, 0.028, 6, 16), ropeMat)
        t.rotation.x = Math.PI / 2
        t.position.y = 0.03 + i * 0.052
        t.scale.setScalar(1 - i * 0.06)
        coil.add(t)
      }
      coil.position.set(SIDE - 0.75, 0, -1.3)
      coil.traverse((o) => { o.castShadow = true })
      scene.add(coil)
      const bucket = new THREE.Mesh(new THREE.LatheGeometry([
        new THREE.Vector2(0.06, 0), new THREE.Vector2(0.11, 0.01), new THREE.Vector2(0.13, 0.18), new THREE.Vector2(0.14, 0.2)
      ], 12), new THREE.MeshStandardMaterial({ color: 0x7a8a94, roughness: 0.5, metalness: 0.4, side: THREE.DoubleSide }))
      bucket.position.set(SIDE - 1.05, 0, -1.35)
      bucket.castShadow = true
      scene.add(bucket)
    }

  }

  // ---------- courtyard beyond the gap ----------

  function createCourt() {
    // sunlit terrace floor
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(12, 7),
      new THREE.MeshStandardMaterial({ color: 0xe6e0d2, roughness: 0.95 })
    )
    floor.rotation.x = -Math.PI / 2
    floor.position.set(0, 0.02, -16.5)
    floor.receiveShadow = true
    scene.add(floor)

    // low buildings framing the sea view (left white w/ dome, right pink) — the cliff is open beyond
    const plasterTex = toTex(makePlasterCanvas(512))
    texAssets.push(plasterTex)
    const wallMat = new THREE.MeshStandardMaterial({ map: plasterTex, color: 0xffffff, roughness: 0.92 })
    const pinkMat = new THREE.MeshStandardMaterial({ map: plasterTex, color: 0xe7c4b1, roughness: 0.9 })
    const leftB = new THREE.Mesh(new THREE.BoxGeometry(2.4, 3.6, 3.6, 4, 4, 2), wallMat)
    leftB.position.set(-4.2, 1.8, -17.2)
    leftB.castShadow = true
    leftB.receiveShadow = true
    scene.add(leftB)
    const rightB = new THREE.Mesh(new THREE.BoxGeometry(2.4, 3.0, 3.4, 4, 4, 2), pinkMat)
    rightB.position.set(4.2, 1.5, -17.3)
    rightB.castShadow = true
    rightB.receiveShadow = true
    scene.add(rightB)

    // red dome crowning the left framing building
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.95, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0xb0503a, roughness: 0.55, metalness: 0.1 })
    )
    dome.scale.y = 0.85
    dome.position.set(-4.2, 3.6, -17.2)
    dome.castShadow = true
    scene.add(dome)
    const domeBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 1.0, 0.35, 24),
      new THREE.MeshStandardMaterial({ color: 0xf0ece2, roughness: 0.9 })
    )
    domeBase.position.set(-4.2, 3.55, -17.2)
    domeBase.castShadow = true
    scene.add(domeBase)

    // white chairs on the terrace
    const chairMat = new THREE.MeshStandardMaterial({ color: 0xf5f2ea, roughness: 0.8 })
    const addChair = (x, z, ry) => {
      const ch = new THREE.Group()
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.05, 0.45), chairMat)
      seat.position.y = 0.45
      ch.add(seat)
      const backP = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.5, 0.05), chairMat)
      backP.position.set(0, 0.7, -0.2)
      ch.add(backP)
      for (const [lx, lz] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.45, 0.04), chairMat)
        leg.position.set(lx, 0.225, lz)
        ch.add(leg)
      }
      ch.position.set(x, 0, z)
      ch.rotation.y = ry
      ch.traverse((o) => { o.castShadow = true })
      scene.add(ch)
    }
    // chairs turned toward the sea
    addChair(0.7, -17.6, Math.PI - 0.4)
    addChair(-0.6, -18.4, Math.PI + 0.3)
    addChair(0.3, -19.0, Math.PI)

    // marble bistro table with coffee cups between the chairs
    {
      const marble = new THREE.MeshStandardMaterial({ color: 0xf2efe8, roughness: 0.5 })
      const ironBlack = new THREE.MeshStandardMaterial({ color: 0x4a4c50, roughness: 0.5, metalness: 0.5 })
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.045, 20), marble)
      top.position.set(0.15, 0.72, -18.0)
      top.castShadow = true
      scene.add(top)
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.7, 8), ironBlack)
      leg.position.set(0.15, 0.36, -18.0)
      scene.add(leg)
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.03, 14), ironBlack)
      foot.position.set(0.15, 0.015, -18.0)
      scene.add(foot)
      const cupMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 })
      const cupGeo = new THREE.LatheGeometry([
        new THREE.Vector2(0.012, 0), new THREE.Vector2(0.03, 0.002), new THREE.Vector2(0.034, 0.045),
        new THREE.Vector2(0.03, 0.048), new THREE.Vector2(0.026, 0.006), new THREE.Vector2(0.012, 0.004)
      ], 12)
      const coffeeMat = new THREE.MeshStandardMaterial({ color: 0x3a2416, roughness: 0.2 })
      for (const [cx, cz, ry] of [[0.05, -17.9, 0.4], [0.24, -18.1, -0.8]]) {
        const cup = new THREE.Mesh(cupGeo, cupMat)
        cup.position.set(cx, 0.745, cz)
        cup.rotation.y = ry
        cup.castShadow = true
        scene.add(cup)
        const coffee = new THREE.Mesh(new THREE.CircleGeometry(0.026, 12), coffeeMat)
        coffee.rotation.x = -Math.PI / 2
        coffee.position.set(cx, 0.793, cz)
        scene.add(coffee)
      }
    }

    // potted plant in the courtyard corner
    const terraTex = toTex(makeTerracottaCanvas())
    texAssets.push(terraTex)
    const potProfile = [
      new THREE.Vector2(0.05, 0), new THREE.Vector2(0.16, 0.02), new THREE.Vector2(0.19, 0.1),
      new THREE.Vector2(0.17, 0.24), new THREE.Vector2(0.2, 0.28), new THREE.Vector2(0.19, 0.3)
    ]
    const pot = new THREE.Mesh(new THREE.LatheGeometry(potProfile, 14), new THREE.MeshStandardMaterial({ map: terraTex, roughness: 0.85 }))
    pot.position.set(-0.95, 0, -19.1)
    pot.scale.setScalar(1.3)
    pot.castShadow = true
    scene.add(pot)
    const bushTex = toTex(makeLeafCanvas())
    texAssets.push(bushTex)
    const bush = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(0.5, 0.5),
      new THREE.MeshStandardMaterial({ map: bushTex, alphaTest: 0.4, side: THREE.DoubleSide, color: 0x4a8a50, roughness: 0.85 }),
      40
    )
    const d = new THREE.Object3D()
    for (let i = 0; i < 40; i++) {
      const v = new THREE.Vector3().randomDirection().multiplyScalar(0.35)
      d.position.set(-0.95 + v.x, 0.8 + v.y, -19.1 + v.z)
      d.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI)
      d.updateMatrix()
      bush.setMatrixAt(i, d.matrix)
    }
    bush.count = 40
    bush.instanceMatrix.needsUpdate = true
    bush.castShadow = true
    scene.add(bush)

    // terracotta pots flanking the terrace (ref2a): pink bougainvillea + green plants
    const potGeo2 = new THREE.LatheGeometry(potProfile, 14)
    const terraMat2 = new THREE.MeshStandardMaterial({ map: terraTex, roughness: 0.85 })
    const bractTex = toTex(makeBractCanvas())
    texAssets.push(bractTex)
    const addTerracePot = (x, z, s, pink) => {
      const p = new THREE.Mesh(potGeo2, terraMat2)
      p.position.set(x, 0, z)
      p.scale.setScalar(s)
      p.castShadow = true
      scene.add(p)
      const n = pink ? 64 : 46
      const fol = new THREE.InstancedMesh(
        new THREE.PlaneGeometry(pink ? 0.34 : 0.42, pink ? 0.34 : 0.42),
        new THREE.MeshStandardMaterial({
          map: pink ? bractTex : bushTex, alphaTest: 0.4, side: THREE.DoubleSide,
          color: pink ? 0xe0407a : 0x4a8a50, roughness: 0.8
        }),
        n
      )
      const dd = new THREE.Object3D()
      for (let i = 0; i < n; i++) {
        const v = new THREE.Vector3().randomDirection().multiplyScalar(pink ? 0.5 : 0.4)
        dd.position.set(x + v.x, s * 0.5 + 0.35 + v.y, z + v.z)
        dd.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI)
        dd.updateMatrix()
        fol.setMatrixAt(i, dd.matrix)
      }
      fol.count = n
      fol.instanceMatrix.needsUpdate = true
      fol.castShadow = true
      scene.add(fol)
    }
    addTerracePot(-2.1, -15.9, 1.5, true)
    addTerracePot(2.2, -16.1, 1.4, true)
    addTerracePot(1.7, -18.7, 1.15, false)
    addTerracePot(-1.7, -17.3, 1.15, false)
  }

  // ---------- fauna: cat + seagulls ----------

  function createFauna() {
    // ---- cats: loafing mother tabby + kitten on the warm stone bench ----
    const coatTex = toTex(makeCoatCanvas('#d8a86c', '#96703f'))
    const kittenTex = toTex(makeCoatCanvas('#cfc0ac', '#948471'))
    texAssets.push(coatTex, kittenTex)
    const catDark = new THREE.MeshStandardMaterial({ color: 0x8a6a44, roughness: 0.92 })
    const kittenDark = new THREE.MeshStandardMaterial({ color: 0x776a5c, roughness: 0.92 })
    const catPink = new THREE.MeshStandardMaterial({ color: 0xd89a94, roughness: 0.85 })
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x241a12, roughness: 0.4 })

    const buildCat = (coatMat, tailMat, scale) => {
      const cg = new THREE.Group()
      // loaf body+neck+head: one lofted chain of elliptical sections, built facing +X
      const body = new THREE.Mesh(makeLoft([
        { x: -0.30, cy: 0.10, ry: 0.055, rz: 0.10 },
        { x: -0.22, cy: 0.115, ry: 0.095, rz: 0.155 },
        { x: -0.05, cy: 0.115, ry: 0.10, rz: 0.17 },
        { x: 0.10, cy: 0.125, ry: 0.11, rz: 0.165 },
        { x: 0.185, cy: 0.135, ry: 0.095, rz: 0.125 },
        { x: 0.235, cy: 0.17, ry: 0.085, rz: 0.10 },
        { x: 0.285, cy: 0.205, ry: 0.08, rz: 0.09 },
        { x: 0.345, cy: 0.19, ry: 0.048, rz: 0.058 }
      ], 18), coatMat)
      body.castShadow = true
      cg.add(body)
      // tucked front paws (small lofts under the chest)
      for (const pz of [0.085, -0.085]) {
        const paw = new THREE.Mesh(makeLoft([
          { x: 0.16, cy: 0.045, ry: 0.03, rz: 0.038 },
          { x: 0.22, cy: 0.038, ry: 0.027, rz: 0.034 },
          { x: 0.30, cy: 0.04, ry: 0.023, rz: 0.028 }
        ], 10), tailMat)
        paw.position.set(0, 0, pz)
        paw.castShadow = true
        cg.add(paw)
      }
      // accent details only: ears, closed eyes, nose
      const earGeo = new THREE.ConeGeometry(0.035, 0.06, 5)
      const ear1 = new THREE.Mesh(earGeo, tailMat)
      ear1.position.set(0.265, 0.285, -0.048)
      ear1.rotation.set(0.18, 0, -0.14)
      cg.add(ear1)
      const ear2 = new THREE.Mesh(earGeo, tailMat)
      ear2.position.set(0.265, 0.29, 0.055)
      ear2.rotation.set(-0.18, 0, -0.1)
      cg.add(ear2)
      for (const ez of [-0.058, 0.058]) {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.013, 8, 6), eyeMat)
        eye.scale.set(0.7, 0.45, 1.7)
        eye.position.set(0.312, 0.215, ez)
        cg.add(eye)
      }
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), catPink)
      nose.position.set(0.345, 0.185, 0)
      cg.add(nose)
      // wrapped tail: lofted taper along the arc around the front, pivoted at the rump
      const tail = new THREE.Mesh(makeLoft([
        { x: 0.00, cz: 0.00, cy: 0.06, ry: 0.032, rz: 0.032 },
        { x: 0.10, cz: 0.095, cy: 0.055, ry: 0.03, rz: 0.03 },
        { x: 0.28, cz: 0.14, cy: 0.05, ry: 0.027, rz: 0.027 },
        { x: 0.42, cz: 0.105, cy: 0.048, ry: 0.023, rz: 0.023 },
        { x: 0.53, cz: 0.02, cy: 0.05, ry: 0.017, rz: 0.017 },
        { x: 0.575, cz: -0.07, cy: 0.06, ry: 0.01, rz: 0.01 }
      ], 10), tailMat)
      tail.castShadow = true
      const tailPivot = new THREE.Group()
      tailPivot.position.set(-0.26, 0, 0.13)
      tailPivot.add(tail)
      cg.add(tailPivot)
      cg.scale.setScalar(scale)
      cg.traverse((o) => { if (o.isMesh) o.castShadow = true })
      return { group: cg, body, tailPivot, ears: [ear1, ear2] }
    }

    const mother = buildCat(
      new THREE.MeshStandardMaterial({ map: coatTex, roughness: 0.94, side: THREE.DoubleSide }),
      catDark, 1
    )
    mother.group.position.set(SIDE - 0.55, 0.455, 1.6)
    scene.add(mother.group)
    const kitten = buildCat(
      new THREE.MeshStandardMaterial({ map: kittenTex, roughness: 0.95, side: THREE.DoubleSide }),
      kittenDark, 0.52
    )
    kitten.group.position.set(SIDE - 0.55, 0.48, 2.3)
    kitten.group.rotation.y = Math.PI / 2
    scene.add(kitten.group)
    cat = {
      group: mother.group, body: mother.body, tailPivot: mother.tailPivot, ears: mother.ears,
      kBody: kitten.body, kTail: kitten.tailPivot
    }

    // stone food saucer by the bench
    const saucer = new THREE.Mesh(new THREE.LatheGeometry([
      new THREE.Vector2(0.02, 0.02), new THREE.Vector2(0.09, 0.015), new THREE.Vector2(0.11, 0.022),
      new THREE.Vector2(0.105, 0.005), new THREE.Vector2(0.085, 0.0), new THREE.Vector2(0.02, 0.002)
    ], 14), new THREE.MeshStandardMaterial({ color: 0x8fa8b8, roughness: 0.4, metalness: 0.15 }))
    saucer.position.set(SIDE - 1.05, 0.0, 1.9)
    saucer.castShadow = true
    scene.add(saucer)

    // ---- seagulls: lofted body+neck+head, extruded feathered wings, legs ----
    const gullMat = new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.8, side: THREE.DoubleSide })
    const wingTex = toTex(makeWingCanvas())
    texAssets.push(wingTex)
    const wingMat = new THREE.MeshStandardMaterial({ map: wingTex, roughness: 0.8, side: THREE.DoubleSide })
    const beakMat = new THREE.MeshStandardMaterial({ color: 0xd8a030, roughness: 0.6 })
    const legMat = new THREE.MeshStandardMaterial({ color: 0xc9c2b2, roughness: 0.7 })

    const wingShape = new THREE.Shape()
    wingShape.moveTo(0, 0.02)
    wingShape.quadraticCurveTo(0.14, 0.055, 0.27, 0.018)
    wingShape.lineTo(0.28, -0.006)
    wingShape.quadraticCurveTo(0.14, -0.02, 0.01, -0.018)
    wingShape.closePath()
    const wingGeo = new THREE.ExtrudeGeometry(wingShape, { depth: 0.012, bevelEnabled: false })
    wingGeo.rotateY(-Math.PI / 2)

    const makeBird = (perched, x, y, z) => {
      const b = new THREE.Group()
      const body = new THREE.Mesh(makeLoft([
        { x: -0.17, cy: 0.005, ry: 0.03, rz: 0.045 },
        { x: -0.10, cy: 0.0, ry: 0.045, rz: 0.062 },
        { x: 0.0, cy: 0.0, ry: 0.055, rz: 0.068 },
        { x: 0.075, cy: 0.03, ry: 0.042, rz: 0.046 },
        { x: 0.125, cy: 0.055, ry: 0.04, rz: 0.042 },
        { x: 0.17, cy: 0.05, ry: 0.016, rz: 0.019 }
      ], 14), gullMat)
      body.castShadow = true
      b.add(body)
      // tail fan
      const tailShape = new THREE.Shape()
      tailShape.moveTo(0, 0)
      tailShape.lineTo(-0.09, 0.05)
      tailShape.lineTo(-0.09, -0.05)
      tailShape.closePath()
      const tail = new THREE.Mesh(new THREE.ShapeGeometry(tailShape), gullMat)
      tail.rotation.x = -Math.PI / 2
      tail.position.set(-0.16, 0.012, 0)
      b.add(tail)
      // beak + eyes (accents)
      const beak = new THREE.Mesh(new THREE.ConeGeometry(0.013, 0.06, 6), beakMat)
      beak.rotation.z = -Math.PI / 2
      beak.position.set(0.205, 0.048, 0)
      b.add(beak)
      for (const ez of [0.03, -0.03]) {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.007, 8, 6), eyeMat)
        eye.position.set(0.148, 0.066, ez)
        b.add(eye)
      }
      // extruded wings at shoulder pivots
      const wingR = new THREE.Group()
      wingR.add(new THREE.Mesh(wingGeo, wingMat))
      wingR.position.set(-0.01, 0.045, 0.04)
      b.add(wingR)
      const wingL = new THREE.Group()
      const wL = new THREE.Mesh(wingGeo, wingMat)
      wL.scale.z = -1
      wingL.add(wL)
      wingL.position.set(-0.01, 0.045, -0.04)
      b.add(wingL)
      // legs + webbed feet (built facing +X, legs array per gait convention)
      const legs = []
      for (const lz of [0.026, -0.026]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.07, 5), legMat)
        leg.position.set(-0.01, -0.072, lz)
        b.add(leg)
        const foot = new THREE.Mesh(new THREE.PlaneGeometry(0.045, 0.03), legMat)
        foot.material = new THREE.MeshStandardMaterial({ color: 0xd8b878, roughness: 0.7, side: THREE.DoubleSide })
        foot.rotation.x = -Math.PI / 2
        foot.position.set(0.012, -0.105, lz)
        b.add(foot)
        legs.push(leg)
      }
      b.traverse((o) => { if (o.isMesh) o.castShadow = true })
      if (perched) {
        b.scale.setScalar(1.4)
        b.position.set(x, y, z)
        b.rotation.y = Math.random() * Math.PI * 2
        scene.add(b)
        return { group: b, mode: 'perched', wingL, wingR, legs, phase: Math.random() * 6 }
      }
      scene.add(b)
      return {
        group: b, mode: 'circle', wingL, wingR, legs,
        radius: 14 + Math.random() * 10, height: 16 + Math.random() * 8,
        speed: 0.25 + Math.random() * 0.15, phase: Math.random() * Math.PI * 2
      }
    }
    birds = [
      makeBird(true, 2.4, 9.55, -3.7),       // bell tower coping
      makeBird(true, -0.4, 1.1, -19.85),     // cliff balustrade rail
      makeBird(false),
      makeBird(false),
      makeBird(false)
    ]
  }

  function updateBird(b, elapsed, delta) {
    if (b.mode === 'circle') {
      const a = elapsed * b.speed + b.phase
      const next = a + b.speed * delta
      b.group.position.set(Math.cos(a) * b.radius, b.height + Math.sin(elapsed * 0.8 + b.phase) * 1.2, Math.sin(a) * b.radius)
      b.group.rotation.y = -(next + Math.PI / 2)
      b.group.rotation.z = 0.22 * Math.sin(a * 0.5 + b.phase)
      const raw = Math.sin(elapsed * 8 + b.phase)
      const flap = raw * 0.7 * (raw > 0.55 ? 0.22 : 1)
      b.wingL.rotation.x = flap
      b.wingR.rotation.x = -flap
    } else {
      const flutter = Math.sin(elapsed * 0.4 + b.phase) > 0.88 ? 0.5 : 0.04
      const flap = Math.sin(elapsed * 2.2 + b.phase) * flutter
      b.wingL.rotation.x = flap
      b.wingR.rotation.x = -flap
      b.group.rotation.y += Math.sin(elapsed * 0.13 + b.phase) * 0.0012
    }
  }

  function updateCat(c, elapsed) {
    const br = 1 + Math.sin(elapsed * 1.4) * 0.022
    c.body.scale.set(1, br, br)
    c.group.rotation.y = Math.sin(elapsed * 0.1) * 0.05
    c.tailPivot.rotation.z = -0.1 + Math.sin(elapsed * 1.1) * 0.1
    const twitch = Math.sin(elapsed * 0.37) > 0.94 ? 0.3 : 0.05
    c.ears[0].rotation.z = -0.14 + Math.sin(elapsed * 2.4) * twitch
    c.ears[1].rotation.z = -0.1 - Math.sin(elapsed * 2.1 + 1) * twitch
    if (c.kBody) {
      const kbr = 1 + Math.sin(elapsed * 1.9 + 2) * 0.03
      c.kBody.scale.set(1, kbr, kbr)
      c.kTail.rotation.z = Math.sin(elapsed * 1.6 + 2) * 0.16
    }
  }

  function dispose() {
    disposed = true
    cancelAnimationFrame(frame)
    dispose.onCleanup?.()
    if (!scene) return
    stopCameraMove?.()
    orbit?.dispose()
    scene.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose()
      const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : []
      for (const m of mats) m?.dispose?.()
    })
    for (const t of texAssets) t.dispose()
    renderer?.dispose()
    renderer = scene = camera = orbit = null
  }

  return { init, dispose }
}
