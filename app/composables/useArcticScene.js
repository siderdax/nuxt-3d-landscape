import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { Reflector } from 'three/addons/objects/Reflector.js'
import { useCameraMove } from './useCameraMove'

const WATER_Y = -1.4
const SAFE_H = -0.35
// winding fjord channel: far glacier wall near z=-44, open lead winding toward z=94
const FJORD_MIN_Z = -46
const FJORD_MAX_Z = 94
const GLACIER_Z = -43.4
const MOON_DIR = new THREE.Vector3(-0.28, 0.3, -0.91).normalize()

function sstepJS(a, b, x) {
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

// ---------- terrain ----------

function fjordCenterX(z) {
  return Math.sin(z * 0.04) * 6 + Math.sin(z * 0.09 + 0.4) * 2.2
}

function fjordHalfWidth(z) {
  const widen = 1 + sstepJS(18, 90, z) * 0.32
  const base = 12.6 + Math.sin(z * 0.06 + 0.8) * 2.2 + Math.sin(z * 0.17 - 0.4) * 1.1
  return Math.max(8.5, base * widen)
}

// width of the ice-free lead running down the middle of the fjord
function leadHalfWidth(z) {
  const df = sstepJS(12, 82, z) * 1.5
  return 2.5 + Math.max(0, Math.sin(z * 0.075 + 0.9)) * 1.7 + df
}

function terrainBase(x, z) {
  let h = 3.0 +
    Math.sin(x * 0.05 + 1.2) * Math.cos(z * 0.044 - 0.6) * 2.3 +
    Math.sin(x * 0.12 + z * 0.085) * 1.15 +
    Math.cos(x * 0.26 - z * 0.19) * 0.55
  const dx = x - fjordCenterX(z)
  const dist = Math.abs(dx)
  const mountain = sstepJS(22, 78, dist)
  h += mountain * (
    10.5 +
    5.0 * Math.sin(z * 0.05 + dx * 0.018) * Math.cos(x * 0.032) +
    3.0 * Math.sin(z * 0.11 - dx * 0.01)
  )
  return h
}

function basinFactor(x, z) {
  if (z < FJORD_MIN_Z || z > 112) return 0
  const e = Math.abs(x - fjordCenterX(z)) / fjordHalfWidth(z)
  const zfade = sstepJS(FJORD_MIN_Z, FJORD_MIN_Z + 2, z) * (1 - sstepJS(96, 112, z))
  return (1 - sstepJS(0.72, 1.10, e)) * zfade
}

function getHeight(x, z) {
  let h = terrainBase(x, z)
  const bf = basinFactor(x, z)
  if (bf > 0) {
    const bed = -8.0 + 1.5 * Math.sin(x * 0.11 + 1.0) * Math.cos(z * 0.08 - 0.4)
    h = h * (1 - bf) + bed * bf
  }
  // glacier headwall closing the valley behind the ice arch
  const head = sstepJS(42, 69, -z)
  const wallMask = 1 - sstepJS(26, 56, Math.abs(x - fjordCenterX(-44))) * 0.35
  h += head * (17 + 6 * Math.sin(x * 0.1 + 1.0) * Math.cos(z * 0.08)) * wallMask
  return h
}

function inFjord(x, z, margin = 0) {
  return z > FJORD_MIN_Z - margin && z < FJORD_MAX_Z + 8 + margin &&
    Math.abs(x - fjordCenterX(z)) < fjordHalfWidth(z) + margin
}

// Blends the natural terrain height toward a level pad height near placed
// structures, so a flat-bottomed building sits on flat ground instead of
// straddling the surrounding hillside noise. Each pad is flat within
// `inner` and eases back to natural terrain by `outer`.
function applyBuildingPads(x, z, h, pads) {
  let weight = 0
  let target = h
  for (const p of pads) {
    const d = Math.hypot(x - p.x, z - p.z)
    if (d >= p.outer) continue
    const w = 1 - THREE.MathUtils.smoothstep(d, p.inner, p.outer)
    if (w > weight) {
      weight = w
      target = p.h
    }
  }
  return h * (1 - weight) + target * weight
}

// ---------- helpers ----------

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

function makeTileTexture(size, draw, repeat = 1) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')
  draw(ctx, size)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(repeat, repeat)
  return tex
}

// seamless radial-blob painter (drawn with wrap offsets so tiles match)
function tileBlobs(ctx, size, n, rMin, rMax, colors) {
  for (let i = 0; i < n; i++) {
    const x = Math.random() * size
    const y = Math.random() * size
    const r = rMin + Math.random() * (rMax - rMin)
    const col = colors[i % colors.length]
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        const g = ctx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r)
        g.addColorStop(0, col)
        g.addColorStop(1, 'rgba(0,0,0,0)')
        ctx.fillStyle = g
        ctx.fillRect(x + ox - r, y + oy - r, r * 2, r * 2)
      }
    }
  }
}

function tileStreaks(ctx, size, n, color, wMin, wMax, lenMin, lenMax) {
  ctx.strokeStyle = color
  for (let i = 0; i < n; i++) {
    const x = Math.random() * size
    const y = Math.random() * size
    const len = lenMin + Math.random() * (lenMax - lenMin)
    const dy = (Math.random() - 0.5) * 6
    ctx.lineWidth = wMin + Math.random() * (wMax - wMin)
    for (const ox of [-size, 0, size]) {
      ctx.beginPath()
      ctx.moveTo(x + ox, y)
      ctx.lineTo(x + ox + len, y + dy)
      ctx.stroke()
    }
  }
}

function tileCracks(ctx, size, n, color, wMin, wMax, steps = 6, step = 26) {
  ctx.strokeStyle = color
  for (let i = 0; i < n; i++) {
    const pts = []
    let x = 30 + Math.random() * (size - 60)
    let y = 30 + Math.random() * (size - 60)
    for (let s = 0; s <= steps; s++) {
      pts.push([x, y])
      x += (Math.random() - 0.5) * step * 2
      y += (Math.random() - 0.5) * step * 2
    }
    ctx.lineWidth = wMin + Math.random() * (wMax - wMin)
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        ctx.beginPath()
        for (let k = 0; k < pts.length; k++) {
          if (k) ctx.lineTo(pts[k][0] + ox, pts[k][1] + oy)
          else ctx.moveTo(pts[k][0] + ox, pts[k][1] + oy)
        }
        ctx.stroke()
      }
    }
  }
}

// ---------- canvas textures ----------

function makeSnowGroundTexture(repeat) {
  return makeTileTexture(256, (ctx, s) => {
    ctx.fillStyle = '#dfeaf4'
    ctx.fillRect(0, 0, s, s)
    tileBlobs(ctx, s, 26, 18, 55, ['rgba(255,255,255,0.10)', 'rgba(125,155,190,0.07)'])
    tileStreaks(ctx, s, 70, 'rgba(130,160,195,0.10)', 0.5, 1.6, 20, 70)
    tileBlobs(ctx, s, 90, 0.6, 1.6, ['rgba(90,120,155,0.16)', 'rgba(255,255,255,0.2)'])
  }, repeat)
}

function makeIceTexture() {
  return makeTileTexture(256, (ctx, s) => {
    const g = ctx.createLinearGradient(0, 0, s, s)
    g.addColorStop(0, '#e8f6fe')
    g.addColorStop(0.5, '#c2e4f4')
    g.addColorStop(1, '#9ccbe4')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, s, s)
    tileBlobs(ctx, s, 34, 10, 42, ['rgba(255,255,255,0.28)', 'rgba(60,130,180,0.14)', 'rgba(140,200,235,0.2)'])
    tileCracks(ctx, s, 10, 'rgba(25,70,110,0.30)', 0.7, 1.8)
    tileCracks(ctx, s, 6, 'rgba(255,255,255,0.4)', 0.4, 0.9)
  }, 2)
}

function makePackIceTexture() {
  return makeTileTexture(256, (ctx, s) => {
    ctx.fillStyle = '#f0f7fc'
    ctx.fillRect(0, 0, s, s)
    tileBlobs(ctx, s, 24, 12, 48, ['rgba(255,255,255,0.5)', 'rgba(130,180,215,0.12)'])
    tileCracks(ctx, s, 14, 'rgba(60,110,150,0.4)', 0.6, 1.6)
  }, 1)
}

function makeMoonTexture() {
  const s = 256
  const c = document.createElement('canvas')
  c.width = c.height = s
  const ctx = c.getContext('2d')
  const cx = s / 2, cy = s / 2, R = s / 2 - 2
  const g = ctx.createRadialGradient(cx - R * 0.35, cy - R * 0.35, R * 0.1, cx, cy, R * 1.15)
  g.addColorStop(0, '#f6f9fd')
  g.addColorStop(0.55, '#dbe6f2')
  g.addColorStop(0.85, '#b8c8da')
  g.addColorStop(1, '#93a5bc')
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(cx, cy, R, 0, Math.PI * 2)
  ctx.fill()
  ctx.save()
  ctx.beginPath()
  ctx.arc(cx, cy, R, 0, Math.PI * 2)
  ctx.clip()
  for (let i = 0; i < 7; i++) {
    const a = Math.random() * Math.PI * 2
    const d = Math.random() * R * 0.55
    const x = cx + Math.cos(a) * d
    const y = cy + Math.sin(a) * d
    const r = R * (0.12 + Math.random() * 0.2)
    const mg = ctx.createRadialGradient(x, y, 0, x, y, r)
    mg.addColorStop(0, 'rgba(110,130,158,0.30)')
    mg.addColorStop(1, 'rgba(110,130,158,0)')
    ctx.fillStyle = mg
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }
  for (let i = 0; i < 42; i++) {
    const a = Math.random() * Math.PI * 2
    const d = Math.sqrt(Math.random()) * R * 0.92
    const x = cx + Math.cos(a) * d
    const y = cy + Math.sin(a) * d
    const r = 2 + Math.random() * 9
    ctx.fillStyle = 'rgba(95,115,142,0.32)'
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = 'rgba(255,255,255,0.4)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.arc(x, y, r, -0.4, 1.6)
    ctx.stroke()
  }
  ctx.restore()
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function makeFurTexture(base, speckA, speckB) {
  return makeTileTexture(128, (ctx, s) => {
    ctx.fillStyle = base
    ctx.fillRect(0, 0, s, s)
    for (let i = 0; i < 420; i++) {
      const x = Math.random() * s
      const y = Math.random() * s
      ctx.strokeStyle = Math.random() > 0.5 ? speckA : speckB
      ctx.lineWidth = 0.6
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x + (Math.random() - 0.5) * 3, y + 2 + Math.random() * 3)
      ctx.stroke()
    }
    tileBlobs(ctx, s, 24, 4, 14, [speckB])
  }, 1)
}

// polar bear coat: warm white with blue-grey shadow patches, dense short
// guard hairs and a few long highlights
function makeBearFurTexture() {
  return makeTileTexture(256, (ctx, s) => {
    ctx.fillStyle = '#f2efe9'
    ctx.fillRect(0, 0, s, s)
    for (let i = 0; i < 26; i++) {
      ctx.fillStyle = 'rgba(150,158,168,' + (0.05 + Math.random() * 0.08).toFixed(3) + ')'
      ctx.beginPath()
      ctx.ellipse(Math.random() * s, Math.random() * s, 8 + Math.random() * 22, 5 + Math.random() * 14, Math.random() * Math.PI, 0, Math.PI * 2)
      ctx.fill()
    }
    for (let i = 0; i < 1400; i++) {
      const x = Math.random() * s
      const y = Math.random() * s
      ctx.strokeStyle = Math.random() > 0.55 ? 'rgba(255,255,255,0.5)' : 'rgba(186,180,168,0.42)'
      ctx.lineWidth = 0.7
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x + (Math.random() - 0.5) * 3, y + 2.5 + Math.random() * 4)
      ctx.stroke()
    }
    for (let i = 0; i < 90; i++) {
      const x = Math.random() * s
      const y = Math.random() * s
      ctx.strokeStyle = 'rgba(255,255,255,0.55)'
      ctx.lineWidth = 0.9
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.quadraticCurveTo(x + (Math.random() - 0.5) * 5, y + 6, x + (Math.random() - 0.5) * 7, y + 10 + Math.random() * 8)
      ctx.stroke()
    }
  }, 1)
}

// reindeer roan coat: brown base with dark/light roan mottling and tan
// guard hairs
function makeReindeerCoatTexture() {
  return makeTileTexture(256, (ctx, s) => {
    ctx.fillStyle = '#6a5140'
    ctx.fillRect(0, 0, s, s)
    for (let i = 0; i < 40; i++) {
      const light = Math.random() > 0.5
      ctx.fillStyle = light
        ? 'rgba(140,112,86,' + (0.07 + Math.random() * 0.09).toFixed(3) + ')'
        : 'rgba(45,32,22,' + (0.08 + Math.random() * 0.1).toFixed(3) + ')'
      ctx.beginPath()
      ctx.ellipse(Math.random() * s, Math.random() * s, 7 + Math.random() * 20, 5 + Math.random() * 12, Math.random() * Math.PI, 0, Math.PI * 2)
      ctx.fill()
    }
    for (let i = 0; i < 1500; i++) {
      const x = Math.random() * s
      const y = Math.random() * s
      ctx.strokeStyle = Math.random() > 0.5 ? 'rgba(40,28,18,0.4)' : 'rgba(128,101,76,0.38)'
      ctx.lineWidth = 0.7
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x + (Math.random() - 0.5) * 3, y + 2.5 + Math.random() * 4)
      ctx.stroke()
    }
    for (let i = 0; i < 80; i++) {
      const x = Math.random() * s
      const y = Math.random() * s
      ctx.strokeStyle = 'rgba(150,124,94,0.5)'
      ctx.lineWidth = 0.9
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.quadraticCurveTo(x + (Math.random() - 0.5) * 5, y + 6, x + (Math.random() - 0.5) * 7, y + 10 + Math.random() * 8)
      ctx.stroke()
    }
  }, 1)
}

function makeIglooTexture() {
  return makeTileTexture(256, (ctx, s) => {
    ctx.fillStyle = '#e4f0f9'
    ctx.fillRect(0, 0, s, s)
    const rowH = 32
    for (let row = 0; row < s / rowH; row++) {
      const y = row * rowH
      const shade = row % 2 ? 'rgba(150,185,215,0.16)' : 'rgba(255,255,255,0.14)'
      ctx.fillStyle = shade
      ctx.fillRect(0, y, s, rowH)
      ctx.strokeStyle = 'rgba(105,150,190,0.55)'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(s, y)
      ctx.stroke()
      const off = row % 2 ? 32 : 0
      ctx.strokeStyle = 'rgba(105,150,190,0.4)'
      ctx.lineWidth = 1.5
      for (let x = off; x < s + 32; x += 64) {
        ctx.beginPath()
        ctx.moveTo(x, y)
        ctx.lineTo(x, y + rowH)
        ctx.stroke()
      }
    }
    tileBlobs(ctx, s, 30, 6, 26, ['rgba(255,255,255,0.25)', 'rgba(120,160,200,0.12)'])
  }, 3)
}

function makeTentTexture() {
  return makeTileTexture(128, (ctx, s) => {
    ctx.fillStyle = '#d3e2ee'
    ctx.fillRect(0, 0, s, s)
    ctx.strokeStyle = 'rgba(90,125,155,0.4)'
    ctx.lineWidth = 2
    for (let x = 0; x <= s; x += 32) {
      ctx.beginPath()
      ctx.moveTo(x, 0)
      ctx.lineTo(x, s)
      ctx.stroke()
    }
    tileBlobs(ctx, s, 18, 8, 26, ['rgba(255,255,255,0.3)', 'rgba(100,130,160,0.14)'])
    tileCracks(ctx, s, 4, 'rgba(70,100,130,0.25)', 0.5, 1, 4, 18)
  }, 1)
}

function makeWoodTexture() {
  return makeTileTexture(128, (ctx, s) => {
    ctx.fillStyle = '#8a6a4c'
    ctx.fillRect(0, 0, s, s)
    for (let i = 0; i < 46; i++) {
      const y = Math.random() * s
      ctx.strokeStyle = Math.random() > 0.5 ? 'rgba(60,42,28,0.35)' : 'rgba(190,155,120,0.3)'
      ctx.lineWidth = 0.8 + Math.random() * 1.4
      ctx.beginPath()
      ctx.moveTo(0, y)
      for (let x = 0; x <= s; x += 16) {
        ctx.lineTo(x, y + Math.sin(x * 0.05 + i) * 2 + (Math.random() - 0.5) * 2)
      }
      ctx.stroke()
    }
    for (let i = 0; i < 4; i++) {
      const x = Math.random() * s
      const y = Math.random() * s
      ctx.strokeStyle = 'rgba(50,35,22,0.5)'
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.ellipse(x, y, 4, 7, Math.random() * 0.6, 0, Math.PI * 2)
      ctx.stroke()
    }
  }, 1)
}

// horizontal log courses for the trapper cabin
function makeLogCabinTexture() {
  return makeTileTexture(512, (ctx, s) => {
    ctx.fillStyle = '#5b3d28'
    ctx.fillRect(0, 0, s, s)
    const rowH = s / 6
    for (let row = 0; row < 6; row++) {
      const y = row * rowH
      const g = ctx.createLinearGradient(0, y, 0, y + rowH)
      g.addColorStop(0, '#4b3120')
      g.addColorStop(0.16, '#c5915c')
      g.addColorStop(0.42, '#99693f')
      g.addColorStop(0.78, '#6c482c')
      g.addColorStop(1, '#352216')
      ctx.fillStyle = g
      ctx.fillRect(0, y + 3, s, rowH - 6)
      ctx.fillStyle = 'rgba(20,12,7,0.65)'
      ctx.fillRect(0, y, s, 5)
      ctx.fillStyle = 'rgba(235,215,185,0.18)'
      ctx.fillRect(0, y + 7, s, 3)
      for (let i = 0; i < 34; i++) {
        const gy = y + 10 + Math.random() * (rowH - 20)
        ctx.strokeStyle = Math.random() > 0.5 ? 'rgba(48,29,17,0.3)' : 'rgba(224,182,128,0.2)'
        ctx.lineWidth = 0.7 + Math.random() * 1.2
        ctx.beginPath()
        ctx.moveTo(0, gy)
        for (let x = 0; x <= s; x += 24) ctx.lineTo(x, gy + Math.sin(x * 0.03 + i) * 2.2 + (Math.random() - 0.5) * 1.5)
        ctx.stroke()
      }
      for (let k = 0; k < 2; k++) {
        const kx = 30 + Math.random() * (s - 60)
        const ky = y + rowH * (0.35 + Math.random() * 0.35)
        ctx.strokeStyle = 'rgba(42,25,14,0.55)'
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.ellipse(kx, ky, 5 + Math.random() * 5, 7 + Math.random() * 4, 0.3, 0, Math.PI * 2)
        ctx.stroke()
      }
    }
    for (let i = 0; i < 140; i++) {
      ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.2)' : 'rgba(190,220,245,0.16)'
      ctx.fillRect(Math.random() * s, Math.random() * s, 1 + Math.random() * 2, 1 + Math.random() * 2)
    }
  }, 1)
}

// warm glowing window with mullions and curtain silhouettes
function makeWindowGlowTexture() {
  const w = 256, h = 192
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#1b1009'
  ctx.fillRect(0, 0, w, h)
  const g = ctx.createRadialGradient(w * 0.46, h * 0.52, 8, w * 0.5, h * 0.5, w * 0.62)
  g.addColorStop(0, '#fff2cf')
  g.addColorStop(0.38, '#ffd07a')
  g.addColorStop(0.72, '#e08a32')
  g.addColorStop(1, '#8a4616')
  ctx.fillStyle = g
  ctx.fillRect(14, 14, w - 28, h - 28)
  // curtain folds
  ctx.fillStyle = 'rgba(105,48,18,0.42)'
  for (const sx of [0, 1]) {
    for (let i = 0; i < 4; i++) {
      const x = sx ? w - 26 - i * 12 : 14 + i * 12
      ctx.fillRect(x, 14, 7, h - 28)
    }
    ctx.beginPath()
    ctx.moveTo(sx ? w - 14 : 14, 14)
    ctx.lineTo(sx ? w - 62 : 62, 14)
    ctx.lineTo(sx ? w - 14 : 14, h - 72)
    ctx.closePath()
    ctx.fill()
  }
  // plant pot on the sill
  ctx.fillStyle = 'rgba(56,30,14,0.75)'
  ctx.fillRect(w * 0.58, h - 56, 34, 28)
  ctx.beginPath()
  ctx.ellipse(w * 0.62, h - 66, 20, 16, 0, 0, Math.PI * 2)
  ctx.fill()
  // dark mullions + frame
  ctx.fillStyle = '#24140a'
  ctx.fillRect(w / 2 - 5, 0, 10, h)
  ctx.fillRect(0, h * 0.44 - 5, w, 10)
  ctx.lineWidth = 22
  ctx.strokeStyle = '#2a180d'
  ctx.strokeRect(0, 0, w, h)
  ctx.lineWidth = 3
  ctx.strokeStyle = 'rgba(255,225,170,0.35)'
  ctx.strokeRect(20, 20, w - 40, h - 40)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

// layered blue glacier ice with white veining
function makeGlacierTexture() {
  return makeTileTexture(512, (ctx, s) => {
    const g = ctx.createLinearGradient(0, 0, 0, s)
    g.addColorStop(0, '#dff6ff')
    g.addColorStop(0.3, '#a5ddf1')
    g.addColorStop(0.62, '#58a9ce')
    g.addColorStop(1, '#1f5f86')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, s, s)
    tileBlobs(ctx, s, 46, 16, 70, ['rgba(235,250,255,0.22)', 'rgba(15,75,120,0.22)', 'rgba(120,210,245,0.16)'])
    for (let i = 0; i < 34; i++) {
      const x = Math.random() * s
      ctx.strokeStyle = Math.random() > 0.45 ? 'rgba(240,252,255,0.36)' : 'rgba(8,42,72,0.34)'
      ctx.lineWidth = 1 + Math.random() * 3
      ctx.beginPath()
      ctx.moveTo(x, 0)
      for (let y = 0; y <= s; y += 26) ctx.lineTo(x + Math.sin(y * 0.024 + i) * 14 + (Math.random() - 0.5) * 10, y)
      ctx.stroke()
    }
    tileCracks(ctx, s, 16, 'rgba(232,250,255,0.45)', 0.8, 2.2, 7, 24)
    tileCracks(ctx, s, 9, 'rgba(10,45,80,0.38)', 0.8, 2, 6, 20)
    for (let i = 0; i < 120; i++) {
      ctx.fillStyle = 'rgba(255,255,255,0.55)'
      ctx.fillRect(Math.random() * s, Math.random() * s, 1 + Math.random() * 2, 1 + Math.random() * 2)
    }
  }, 1)
}

// glowing ice-cave interior gradient
function makeCaveTexture() {
  const s = 512
  const c = document.createElement('canvas')
  c.width = c.height = s
  const ctx = c.getContext('2d')
  const g = ctx.createLinearGradient(0, 0, 0, s)
  g.addColorStop(0, '#020710')
  g.addColorStop(0.42, '#041724')
  g.addColorStop(0.78, '#0a3d55')
  g.addColorStop(1, '#1a7f9d')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, s, s)
  const glow = ctx.createRadialGradient(s * 0.5, s * 0.76, 8, s * 0.5, s * 0.76, s * 0.66)
  glow.addColorStop(0, 'rgba(175,246,255,0.95)')
  glow.addColorStop(0.36, 'rgba(70,190,230,0.62)')
  glow.addColorStop(0.7, 'rgba(24,100,140,0.28)')
  glow.addColorStop(1, 'rgba(5,30,50,0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, s, s)
  ctx.strokeStyle = 'rgba(190,246,255,0.3)'
  for (let i = 0; i < 46; i++) {
    const x = Math.random() * s
    const y0 = Math.random() * s * 0.5
    const len = 60 + Math.random() * 180
    ctx.lineWidth = 1 + Math.random() * 5
    ctx.beginPath()
    ctx.moveTo(x, y0)
    ctx.lineTo(x + (Math.random() - 0.5) * 18, y0 + len)
    ctx.stroke()
  }
  ctx.fillStyle = 'rgba(2,8,14,0.75)'
  for (let i = 0; i < 26; i++) {
    const x = Math.random() * s
    const len = 24 + Math.random() * 90
    ctx.fillRect(x, 0, 2 + Math.random() * 5, len)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

// soft lunar ice-halo ring
function makeHaloTexture() {
  const s = 256
  const c = document.createElement('canvas')
  c.width = c.height = s
  const ctx = c.getContext('2d')
  const R = s / 2
  const g = ctx.createRadialGradient(R, R, R * 0.5, R, R, R)
  g.addColorStop(0, 'rgba(190,220,255,0)')
  g.addColorStop(0.5, 'rgba(180,215,255,0)')
  g.addColorStop(0.64, 'rgba(190,225,255,0.05)')
  g.addColorStop(0.74, 'rgba(200,230,255,0.18)')
  g.addColorStop(0.81, 'rgba(225,240,255,0.3)')
  g.addColorStop(0.88, 'rgba(160,200,255,0.13)')
  g.addColorStop(0.95, 'rgba(140,180,240,0.03)')
  g.addColorStop(1, 'rgba(140,180,240,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, s, s)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

// ---------- shaders ----------

const WATER_VERT = /* glsl */ `
uniform float uTime;
varying vec3 vWorldPos;
varying vec3 vNormalW;
void main() {
  vec3 pos = position;
  float h = 0.0;
  float dhx = 0.0;
  float dhz = 0.0;
  {
    vec2 d = vec2(0.9, 0.3); float f = 0.17; float sp = 1.0; float amp = 0.16;
    float p = dot(pos.xz, d) * f + uTime * sp;
    h += amp * sin(p); dhx += amp * f * d.x * cos(p); dhz += amp * f * d.y * cos(p);
  }
  {
    vec2 d = vec2(0.35, 0.94); float f = 0.3; float sp = 1.45; float amp = 0.085;
    float p = dot(pos.xz, d) * f - uTime * sp;
    h += amp * sin(p); dhx += amp * f * d.x * cos(p); dhz += amp * f * d.y * cos(p);
  }
  {
    vec2 d = vec2(0.75, -0.66); float f = 0.56; float sp = 2.0; float amp = 0.04;
    float p = dot(pos.xz, d) * f + uTime * sp;
    h += amp * sin(p); dhx += amp * f * d.x * cos(p); dhz += amp * f * d.y * cos(p);
  }
  {
    vec2 d = vec2(-0.42, 0.91); float f = 1.02; float sp = 2.8; float amp = 0.017;
    float p = dot(pos.xz, d) * f - uTime * sp;
    h += amp * sin(p); dhx += amp * f * d.x * cos(p); dhz += amp * f * d.y * cos(p);
  }
  pos.y += h;
  vNormalW = normalize(vec3(-dhx, 1.0, -dhz));
  vec4 wp = modelMatrix * vec4(pos, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`

const WATER_FRAG = /* glsl */ `
uniform vec3 uDeep;
uniform vec3 uMoonDir;
uniform vec3 uAuroraDir;
varying vec3 vWorldPos;
varying vec3 vNormalW;
void main() {
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 N = normalize(vNormalW);
  float facing = clamp(dot(N, V), 0.0, 1.0);
  float fres = pow(1.0 - facing, 3.0);
  vec3 sky = mix(vec3(0.008, 0.024, 0.042), vec3(0.028, 0.085, 0.1), fres);
  vec3 col = mix(uDeep, sky, fres * 0.7);

  vec3 R = reflect(-normalize(uMoonDir), N);
  float rv = max(dot(R, V), 0.0);
  col += vec3(0.72, 0.86, 1.0) * (pow(rv, 260.0) * 0.8 + pow(rv, 30.0) * 0.045);

  vec3 Ra = reflect(-normalize(uAuroraDir), N);
  float av = max(dot(Ra, V), 0.0);
  col += vec3(0.06, 0.55, 0.34) * pow(av, 36.0) * 0.15;
  col += vec3(0.2, 0.85, 0.6) * pow(av, 180.0) * 0.34;

  col += vec3(0.018, 0.05, 0.06) * fres * smoothstep(0.55, 1.0, N.y);
  // thin overlay at grazing angles so the planar Reflector beneath shows through
  float alpha = mix(0.76, 0.34, fres);
  gl_FragColor = vec4(col, alpha);
}
`

const AURORA_VERT = /* glsl */ `
uniform float uTime;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec3 pos = position;
  float fold = sin(uv.x * 21.0 + uTime * 0.28 + uv.y * 3.0) * 1.2
    + sin(uv.x * 9.0 - uTime * 0.17) * 2.4;
  pos.y += fold * (0.35 + uv.y * 0.65);
  pos.x += sin(uv.x * 12.0 + uv.y * 5.0 + uTime * 0.1) * (1.2 + uv.y * 3.0);
  pos.z += cos(uv.x * 10.0 - uTime * 0.08) * uv.y * 2.5;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
}
`

const AURORA_FRAG = /* glsl */ `
uniform float uTime;
uniform float uIntensity;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform vec3 uColorC;
varying vec2 vUv;
float hash1(float p) { return fract(sin(p * 127.1) * 43758.5453); }
float noise1(float x) {
  float i = floor(x);
  float f = fract(x);
  float u = f * f * (3.0 - 2.0 * f);
  return mix(hash1(i), hash1(i + 1.0), u);
}
float fbm1(float x) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise1(x);
    x = x * 2.13 + 17.0;
    a *= 0.5;
  }
  return v;
}
void main() {
  float v = vUv.y;
  float n1 = fbm1(vUv.x * 5.0 + uTime * 0.1);
  float n2 = fbm1(vUv.x * 13.0 - uTime * 0.22 + 43.0);
  float rays = fbm1(vUv.x * 34.0 + v * 2.6 + uTime * 0.3);
  float fine = noise1(vUv.x * 150.0 - uTime * 0.55 + v * 3.0);
  float streak = smoothstep(0.24, 0.82, rays) * (0.55 + 0.45 * fine);
  float curtain = (0.28 + 0.72 * n1) * (0.55 + 0.45 * n2) * (0.3 + 0.95 * streak);
  float falloff = smoothstep(0.0, 0.1, v) * pow(1.0 - v, 1.15);
  float baseLine = smoothstep(0.1, 0.0, v);
  vec3 col = mix(uColorA, uColorB, smoothstep(0.0, 0.52, v));
  col = mix(col, uColorC, smoothstep(0.52, 1.0, v) * 0.78);
  float b = (curtain * falloff * 1.35 + baseLine * 0.55) * uIntensity;
  gl_FragColor = vec4(col * b, b * 0.72);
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
  float tw = 0.76 + 0.24 * sin(uTime * (0.4 + fract(aPhase) * 1.2) + aPhase * 27.0);
  vColor = aColor * tw;
  float dist = max(1.0, -mv.z);
  gl_PointSize = clamp(aSize * uPixelRatio * (540.0 / dist), 1.0 * uPixelRatio, 9.0 * uPixelRatio);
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
  float halo = pow(core, 1.6) * 0.24;
  float cross = max(0.0, 1.0 - abs(p.x) * 16.0) * max(0.0, 1.0 - abs(p.y) * 3.2)
    + max(0.0, 1.0 - abs(p.y) * 16.0) * max(0.0, 1.0 - abs(p.x) * 3.2);
  gl_FragColor = vec4(vColor * (glow * 1.9 + halo + cross * 0.28), 1.0);
}
`

const SNOW_VERT = /* glsl */ `
attribute float aSize;
uniform float uPixelRatio;
varying float vFade;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float dist = max(1.0, -mv.z);
  gl_PointSize = clamp(aSize * uPixelRatio * (130.0 / dist), 1.0 * uPixelRatio, 7.0 * uPixelRatio);
  vFade = 0.35 + 0.65 * smoothstep(110.0, 35.0, dist);
}
`

const SNOW_FRAG = /* glsl */ `
varying float vFade;
void main() {
  vec2 p = gl_PointCoord - 0.5;
  float d = length(p);
  if (d > 0.5) discard;
  float a = smoothstep(0.5, 0.0, d);
  gl_FragColor = vec4(vec3(0.86, 0.93, 1.0), a * 0.72 * vFade);
}
`

// ---------- animals ----------

// Lofted body: sweeps elliptical cross-sections (x = forward) into one
// closed polygon mesh with end caps and UVs. Sections: { x, cy, ry, rz }.
function makeLoft(sections, seg = 10) {
  const n = sections.length
  const positions = []
  const uvs = []
  const index = []
  const minX = sections[0].x
  const maxX = sections[n - 1].x
  const span = Math.max(maxX - minX, 0.0001)
  for (let si = 0; si < n; si++) {
    const s = sections[si]
    for (let k = 0; k < seg; k++) {
      const a = (k / seg) * Math.PI * 2
      positions.push(s.x, s.cy + s.ry * Math.sin(a), s.rz * Math.cos(a))
      uvs.push((s.x - minX) / span, k / seg)
    }
  }
  for (let si = 0; si < n - 1; si++) {
    for (let k = 0; k < seg; k++) {
      const a = si * seg + k
      const b = si * seg + (k + 1) % seg
      const d = (si + 1) * seg + k
      const c = (si + 1) * seg + (k + 1) % seg
      index.push(a, d, c, a, c, b)
    }
  }
  const addCap = (si, dir) => {
    const s = sections[si]
    const base = positions.length / 3
    positions.push(s.x, s.cy, 0)
    uvs.push(dir > 0 ? 1 : 0, 0.5)
    const ring = si * seg
    for (let k = 0; k < seg; k++) {
      const v0 = ring + k
      const v1 = ring + (k + 1) % seg
      if (dir > 0) index.push(base, v1, v0)
      else index.push(base, v0, v1)
    }
  }
  addCap(0, -1)
  addCap(n - 1, 1)
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.setIndex(index)
  geo.computeVertexNormals()
  return geo
}

function makeBear(kit) {
  const g = new THREE.Group()
  const X_AXIS = new THREE.Vector3(1, 0, 0)
  const { fur: furMat, dark, cream, shine } = kit
  // ---- body: sculpted loft (rump -> haunch -> deep belly -> chest -> shoulder hump)
  const body = new THREE.Group()
  body.add(new THREE.Mesh(makeLoft([
    { x: -0.92, cy: 0.95, ry: 0.30, rz: 0.27 },
    { x: -0.62, cy: 1.00, ry: 0.44, rz: 0.40 },
    { x: -0.30, cy: 1.02, ry: 0.50, rz: 0.46 },
    { x: 0.00, cy: 1.00, ry: 0.52, rz: 0.48 },
    { x: 0.28, cy: 1.02, ry: 0.52, rz: 0.48 },
    { x: 0.55, cy: 1.10, ry: 0.50, rz: 0.46 },
    { x: 0.78, cy: 1.22, ry: 0.46, rz: 0.42 },
    { x: 0.95, cy: 1.32, ry: 0.42, rz: 0.38 },
    { x: 1.05, cy: 1.38, ry: 0.38, rz: 0.35 },
    { x: 1.15, cy: 1.42, ry: 0.32, rz: 0.30 }
  ], 36), furMat))
  // neck: separate loft rising off the withers
  body.add(new THREE.Mesh(makeLoft([
    { x: 1.05, cy: 1.38, ry: 0.33, rz: 0.31 },
    { x: 1.22, cy: 1.50, ry: 0.28, rz: 0.27 },
    { x: 1.38, cy: 1.60, ry: 0.25, rz: 0.24 },
    { x: 1.52, cy: 1.66, ry: 0.23, rz: 0.22 }
  ], 36), furMat))
  g.add(body)

  // ---- head: group pivoted at the neck base so it can bob and look around
  const head = new THREE.Group()
  head.position.set(1.52, 1.66, 0)
  head.add(new THREE.Mesh(makeLoft([
    { x: -0.08, cy: 0, ry: 0.21, rz: 0.20 },
    { x: 0.05, cy: 0.01, ry: 0.20, rz: 0.19 },
    { x: 0.18, cy: 0.0, ry: 0.175, rz: 0.165 },
    { x: 0.30, cy: -0.005, ry: 0.145, rz: 0.135 },
    { x: 0.42, cy: -0.01, ry: 0.115, rz: 0.105 },
    { x: 0.52, cy: -0.012, ry: 0.09, rz: 0.085 }
  ], 36), furMat))
  const throat = new THREE.Mesh(new THREE.SphereGeometry(0.09, 20, 14), cream)
  throat.scale.set(0.65, 0.42, 0.55)
  throat.position.set(0.38, -0.1, 0)
  head.add(throat)
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.065, 24, 18), dark)
  nose.scale.set(0.8, 0.9, 1.1)
  nose.position.set(0.555, -0.005, 0)
  head.add(nose)
  const nostrilGeo = new THREE.SphereGeometry(0.016, 12, 10)
  const nostrilL = new THREE.Mesh(nostrilGeo, dark)
  nostrilL.position.set(0.57, 0.008, 0.032)
  const nostrilR = nostrilL.clone()
  nostrilR.position.z = -0.032
  head.add(nostrilL, nostrilR)
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.02, 0.1), dark)
  mouth.position.set(0.5, -0.1, 0)
  head.add(mouth)
  const eyeGeo = new THREE.SphereGeometry(0.035, 24, 18)
  const shineGeo = new THREE.SphereGeometry(0.012, 14, 10)
  const eyeL = new THREE.Mesh(eyeGeo, dark)
  eyeL.position.set(0.14, 0.075, 0.155)
  const eyeR = eyeL.clone()
  eyeR.position.z = -0.155
  const shineL = new THREE.Mesh(shineGeo, shine)
  shineL.position.set(0.155, 0.088, 0.168)
  const shineR = shineL.clone()
  shineR.position.z = -0.168
  head.add(eyeL, eyeR, shineL, shineR)
  // small round ears: flattened sphere with a dark inner disc
  const earGeo = new THREE.SphereGeometry(0.055, 18, 14)
  const earInnerGeo = new THREE.SphereGeometry(0.038, 14, 10)
  const makeEar = (side) => {
    const ear = new THREE.Group()
    ear.position.set(0.0, 0.2, 0.165 * side)
    ear.rotation.z = -0.25 * side
    const outer = new THREE.Mesh(earGeo, furMat)
    outer.scale.set(0.45, 0.9, 0.85)
    const inner = new THREE.Mesh(earInnerGeo, dark)
    inner.scale.set(0.2, 0.75, 0.7)
    inner.position.z = -0.02 * side
    ear.add(outer, inner)
    return ear
  }
  const earL = makeEar(1)
  const earR = makeEar(-1)
  head.add(earL, earR)
  body.add(head)

  // ---- legs: two joints each (shoulder -> upper arm, elbow/hock -> forearm + paw)
  // sections above the pivot stay buried in the body through the full swing
  const upperGeoF = makeLoft([
    { x: -0.35, cy: 0, ry: 0.24, rz: 0.22 },
    { x: -0.15, cy: 0, ry: 0.21, rz: 0.19 },
    { x: 0, cy: 0, ry: 0.19, rz: 0.175 },
    { x: 0.3, cy: 0, ry: 0.15, rz: 0.14 },
    { x: 0.55, cy: 0, ry: 0.12, rz: 0.115 }
  ], 36)
  upperGeoF.rotateZ(-Math.PI / 2)
  const upperGeoH = makeLoft([
    { x: -0.3, cy: 0, ry: 0.25, rz: 0.23 },
    { x: -0.15, cy: 0, ry: 0.22, rz: 0.20 },
    { x: 0, cy: 0, ry: 0.19, rz: 0.175 },
    { x: 0.3, cy: 0, ry: 0.15, rz: 0.14 },
    { x: 0.55, cy: 0, ry: 0.12, rz: 0.115 }
  ], 36)
  upperGeoH.rotateZ(-Math.PI / 2)
  const cannonGeo = makeLoft([
    { x: 0, cy: 0, ry: 0.105, rz: 0.10 },
    { x: 0.25, cy: 0, ry: 0.085, rz: 0.082 },
    { x: 0.45, cy: 0, ry: 0.075, rz: 0.078 }
  ], 30)
  cannonGeo.rotateZ(-Math.PI / 2)
  const jointGeo = new THREE.SphereGeometry(0.105, 18, 14)
  const pawGeo = new THREE.SphereGeometry(0.155, 18, 14)
  const toeGeo = new THREE.SphereGeometry(0.05, 10, 8)
  const legDefs = [
    { name: 'frontLeft', x: 0.6, z: 0.34, hind: false, amp: 0.42 },
    { name: 'frontRight', x: 0.6, z: -0.34, hind: false, amp: 0.42 },
    { name: 'backLeft', x: -0.6, z: 0.36, hind: true, amp: 0.42 },
    { name: 'backRight', x: -0.6, z: -0.36, hind: true, amp: 0.42 }
  ]
  const legs = []
  legDefs.forEach((ld) => {
    const hip = new THREE.Group()
    hip.position.set(ld.x, 1.05, ld.z)
    hip.add(new THREE.Mesh(ld.hind ? upperGeoH : upperGeoF, furMat))
    const lower = new THREE.Group()
    lower.position.set(0, -0.55, 0)
    const base = ld.hind ? 0.42 : 0
    lower.rotation.z = base
    lower.add(new THREE.Mesh(cannonGeo, furMat))
    lower.add(new THREE.Mesh(jointGeo, furMat))
    const paw = new THREE.Mesh(pawGeo, furMat)
    paw.scale.set(1.15, 0.55, 1.35)
    paw.position.set(0.08, -0.42, 0.02)
    lower.add(paw)
    for (const [tx, tz] of [[0.17, 0], [0.16, 0.075], [0.16, -0.075]]) {
      const toe = new THREE.Mesh(toeGeo, furMat)
      toe.position.set(tx, -0.47, tz + 0.02)
      lower.add(toe)
    }
    hip.add(lower)
    hip.userData = { name: ld.name, lower, base, hind: ld.hind, amp: ld.amp }
    g.add(hip)
    legs.push(hip)
  })

  // small stub tail: lofted, base buried in the rump, pointing down-back
  const tail = new THREE.Group()
  tail.position.set(-0.72, 0.88, 0)
  const tailMesh = new THREE.Mesh(makeLoft([
    { x: 0, cy: 0, ry: 0.1, rz: 0.1 },
    { x: 0.1, cy: 0, ry: 0.08, rz: 0.075 },
    { x: 0.18, cy: 0, ry: 0.05, rz: 0.045 }
  ], 10), furMat)
  tailMesh.quaternion.setFromUnitVectors(X_AXIS, new THREE.Vector3(-1, -0.45, 0).normalize())
  tail.add(tailMesh)
  g.add(tail)
  g.traverse((c) => { if (c.isMesh) c.castShadow = true })
  return { group: g, legs, body, head, earL, earR, tail }
}

function makeFox(kit) {
  const g = new THREE.Group()
  const { fur: furMat, dark } = kit
  // one sculpted body: haunches -> spine -> chest -> rising neck -> head -> pointed snout
  const body = new THREE.Mesh(makeLoft([
    { x: -0.55, cy: 0.40, ry: 0.15, rz: 0.14 },
    { x: -0.3, cy: 0.44, ry: 0.20, rz: 0.19 },
    { x: 0.0, cy: 0.46, ry: 0.22, rz: 0.20 },
    { x: 0.3, cy: 0.44, ry: 0.20, rz: 0.18 },
    { x: 0.48, cy: 0.50, ry: 0.14, rz: 0.14 },
    { x: 0.65, cy: 0.58, ry: 0.12, rz: 0.12 },
    { x: 0.82, cy: 0.58, ry: 0.11, rz: 0.10 },
    { x: 1.0, cy: 0.55, ry: 0.065, rz: 0.055 },
    { x: 1.12, cy: 0.545, ry: 0.028, rz: 0.03 }
  ], 10), furMat)
  g.add(body)
  // accents: ears (fur + dark inner), eyes, nose
  const earGeo = new THREE.ConeGeometry(0.06, 0.15, 6)
  const innerGeo = new THREE.ConeGeometry(0.035, 0.09, 5)
  const earL = new THREE.Mesh(earGeo, furMat)
  earL.position.set(0.6, 0.73, 0.08)
  earL.rotation.z = -0.25
  const earR = earL.clone()
  earR.position.z = -0.08
  earR.rotation.z = 0.25
  const innerL = new THREE.Mesh(innerGeo, dark)
  innerL.position.set(0.615, 0.72, 0.095)
  innerL.rotation.z = -0.25
  const innerR = innerL.clone()
  innerR.position.z = -0.095
  innerR.rotation.z = 0.25
  const eyeGeo = new THREE.SphereGeometry(0.028, 8, 6)
  const eyeL = new THREE.Mesh(eyeGeo, dark)
  eyeL.position.set(0.84, 0.63, 0.08)
  const eyeR = eyeL.clone()
  eyeR.position.z = -0.08
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), dark)
  nose.position.set(1.13, 0.55, 0)
  g.add(earL, earR, innerL, innerR, eyeL, eyeR, nose)
  // tail: one lofted plume (base -> fluffy bulge -> taper) with dark tip, wags at base
  const tail = new THREE.Group()
  const tailMesh = new THREE.Mesh(makeLoft([
    { x: 0, cy: 0, ry: 0.13, rz: 0.12 },
    { x: -0.22, cy: 0, ry: 0.145, rz: 0.13 },
    { x: -0.4, cy: 0, ry: 0.11, rz: 0.10 },
    { x: -0.55, cy: 0, ry: 0.06, rz: 0.055 },
    { x: -0.62, cy: 0, ry: 0.025, rz: 0.025 }
  ], 8), furMat)
  const tailTip = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), dark)
  tailTip.position.set(-0.6, 0, 0)
  tail.add(tailMesh, tailTip)
  tail.position.set(-0.48, 0.42, 0)
  tail.rotation.z = 0.45
  g.add(tail)
  // legs: thin lofted columns, hip buried in the body
  const legGeo = makeLoft([
    { x: -0.14, cy: 0, ry: 0.085, rz: 0.08 },
    { x: -0.06, cy: 0, ry: 0.075, rz: 0.068 },
    { x: 0, cy: 0, ry: 0.065, rz: 0.06 },
    { x: 0.2, cy: 0, ry: 0.048, rz: 0.05 },
    { x: 0.34, cy: 0, ry: 0.045, rz: 0.06 }
  ], 10)
  legGeo.rotateZ(-Math.PI / 2)
  const legs = []
  for (const [sx, sz] of [[0.38, 0.13], [0.38, -0.13], [-0.35, 0.14], [-0.35, -0.14]]) {
    const pivot = new THREE.Group()
    pivot.position.set(sx, 0.34, sz)
    pivot.add(new THREE.Mesh(legGeo, furMat))
    g.add(pivot)
    legs.push(pivot)
  }
  g.traverse((c) => { if (c.isMesh) c.castShadow = true })
  return { group: g, legs, tail }
}

function makeReindeer(withAntlers, kit) {
  const g = new THREE.Group()
  const X_AXIS = new THREE.Vector3(1, 0, 0)
  const { fur: furMat, dark, antler, cream, shine } = kit
  // ---- body: sculpted loft (rump -> haunch -> belly -> brisket -> chest -> rising neck base)
  const body = new THREE.Group()
  body.add(new THREE.Mesh(makeLoft([
    { x: -0.78, cy: 1.02, ry: 0.30, rz: 0.27 },
    { x: -0.52, cy: 1.08, ry: 0.38, rz: 0.34 },
    { x: -0.22, cy: 1.12, ry: 0.40, rz: 0.36 },
    { x: 0.05, cy: 1.10, ry: 0.39, rz: 0.35 },
    { x: 0.30, cy: 1.12, ry: 0.37, rz: 0.33 },
    { x: 0.50, cy: 1.22, ry: 0.33, rz: 0.29 },
    { x: 0.66, cy: 1.38, ry: 0.27, rz: 0.24 },
    { x: 0.78, cy: 1.52, ry: 0.22, rz: 0.19 },
    { x: 0.88, cy: 1.64, ry: 0.19, rz: 0.17 }
  ], 32), furMat))
  // pale belly patch under the barrel
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 12), cream)
  belly.scale.set(0.55, 0.26, 0.28)
  belly.position.set(-0.05, 0.79, 0)
  body.add(belly)
  // neck: separate loft rising off the chest
  body.add(new THREE.Mesh(makeLoft([
    { x: 0.78, cy: 1.52, ry: 0.20, rz: 0.18 },
    { x: 0.92, cy: 1.68, ry: 0.17, rz: 0.155 },
    { x: 1.04, cy: 1.82, ry: 0.15, rz: 0.14 },
    { x: 1.14, cy: 1.92, ry: 0.13, rz: 0.12 }
  ], 28), furMat))
  g.add(body)

  // ---- head: group pivoted at the neck base so it can bob and look around
  const head = new THREE.Group()
  head.position.set(1.14, 1.92, 0)
  head.add(new THREE.Mesh(makeLoft([
    { x: -0.06, cy: 0, ry: 0.15, rz: 0.14 },
    { x: 0.04, cy: 0.01, ry: 0.145, rz: 0.135 },
    { x: 0.16, cy: 0.005, ry: 0.12, rz: 0.105 },
    { x: 0.30, cy: 0, ry: 0.09, rz: 0.08 },
    { x: 0.42, cy: -0.005, ry: 0.07, rz: 0.065 },
    { x: 0.52, cy: -0.01, ry: 0.055, rz: 0.052 }
  ], 28), furMat))
  const throat = new THREE.Mesh(new THREE.SphereGeometry(0.07, 18, 12), cream)
  throat.scale.set(0.6, 0.45, 0.5)
  throat.position.set(0.28, -0.07, 0)
  head.add(throat)
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.045, 20, 14), dark)
  nose.scale.set(0.75, 0.85, 1.0)
  nose.position.set(0.545, -0.012, 0)
  head.add(nose)
  const nostrilGeo = new THREE.SphereGeometry(0.012, 10, 8)
  const nostrilL = new THREE.Mesh(nostrilGeo, dark)
  nostrilL.position.set(0.56, 0.0, 0.026)
  const nostrilR = nostrilL.clone()
  nostrilR.position.z = -0.026
  head.add(nostrilL, nostrilR)
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.014, 0.07), dark)
  mouth.position.set(0.5, -0.06, 0)
  head.add(mouth)
  const eyeGeo = new THREE.SphereGeometry(0.03, 24, 16)
  const shineGeo = new THREE.SphereGeometry(0.01, 12, 8)
  const eyeL = new THREE.Mesh(eyeGeo, dark)
  eyeL.position.set(0.12, 0.055, 0.12)
  const eyeR = eyeL.clone()
  eyeR.position.z = -0.12
  const shineL = new THREE.Mesh(shineGeo, shine)
  shineL.position.set(0.132, 0.066, 0.13)
  const shineR = shineL.clone()
  shineR.position.z = -0.13
  head.add(eyeL, eyeR, shineL, shineR)
  // large horizontal ears: flat tapered loft with a dark inner surface
  const earOuterGeo = makeLoft([
    { x: 0, cy: 0, ry: 0.05, rz: 0.015 },
    { x: 0.12, cy: 0, ry: 0.065, rz: 0.021 },
    { x: 0.26, cy: 0, ry: 0.048, rz: 0.014 },
    { x: 0.38, cy: 0, ry: 0.01, rz: 0.007 }
  ], 16)
  const earInnerGeo = makeLoft([
    { x: 0.03, cy: 0, ry: 0.038, rz: 0.012 },
    { x: 0.14, cy: 0, ry: 0.046, rz: 0.015 },
    { x: 0.28, cy: 0, ry: 0.02, rz: 0.008 }
  ], 14)
  const makeEar = (side) => {
    const ear = new THREE.Group()
    ear.position.set(0.0, 0.12, 0.115 * side)
    ear.quaternion.copy(new THREE.Quaternion().setFromUnitVectors(X_AXIS, new THREE.Vector3(0.5, 0.3, 0.82 * side).normalize()))
    const outer = new THREE.Mesh(earOuterGeo, furMat)
    const inner = new THREE.Mesh(earInnerGeo, dark)
    inner.position.z = -0.01 * side
    ear.add(outer, inner)
    return ear
  }
  const earL = makeEar(1)
  const earR = makeEar(-1)
  head.add(earL, earR)
  // antlers (adults only): curved crown beam + tines as tube sweeps
  if (withAntlers) {
    const addTube = (pts, r) => {
      const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(p[0], p[1], p[2])))
      head.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 14, r, 12), antler))
    }
    for (const s of [1, -1]) {
      addTube([[0.02, 0.12, 0.11 * s], [-0.02, 0.4, 0.12 * s], [-0.14, 0.66, 0.09 * s], [-0.28, 0.8, 0.03 * s], [-0.3, 0.68, -0.02 * s], [-0.2, 0.56, -0.06 * s]], 0.026)
      addTube([[0.0, 0.2, 0.13 * s], [0.1, 0.3, 0.14 * s], [0.2, 0.32, 0.12 * s]], 0.018)
      addTube([[-0.08, 0.5, 0.1 * s], [-0.2, 0.58, 0.08 * s], [-0.3, 0.6, 0.06 * s]], 0.015)
      addTube([[-0.18, 0.72, 0.05 * s], [-0.3, 0.8, 0.02 * s], [-0.38, 0.76, -0.02 * s]], 0.013)
      addTube([[-0.26, 0.62, -0.04 * s], [-0.3, 0.5, -0.07 * s]], 0.01)
      for (const [jx, jy, jz] of [[-0.08, 0.5, 0.1], [-0.18, 0.72, 0.05], [0.0, 0.2, 0.13]]) {
        const joint = new THREE.Mesh(new THREE.SphereGeometry(0.028, 14, 10), antler)
        joint.position.set(jx, jy, jz * s)
        head.add(joint)
      }
    }
  }
  body.add(head)

  // ---- legs: two joints each (hip -> thigh, hock/knee -> cannon + dark hoof)
  // sections above the pivot stay buried in the body through the full swing
  const thighGeo = makeLoft([
    { x: -0.3, cy: 0, ry: 0.15, rz: 0.14 },
    { x: -0.15, cy: 0, ry: 0.13, rz: 0.12 },
    { x: 0, cy: 0, ry: 0.115, rz: 0.108 },
    { x: 0.3, cy: 0, ry: 0.085, rz: 0.08 },
    { x: 0.5, cy: 0, ry: 0.07, rz: 0.068 }
  ], 28)
  thighGeo.rotateZ(-Math.PI / 2)
  const cannonGeo = makeLoft([
    { x: 0, cy: 0, ry: 0.068, rz: 0.064 },
    { x: 0.22, cy: 0, ry: 0.052, rz: 0.05 },
    { x: 0.42, cy: 0, ry: 0.048, rz: 0.05 }
  ], 24)
  cannonGeo.rotateZ(-Math.PI / 2)
  const kneeGeo = new THREE.SphereGeometry(0.06, 16, 12)
  const hoofGeo = makeLoft([
    { x: 0, cy: 0, ry: 0.05, rz: 0.042 },
    { x: 0.05, cy: 0, ry: 0.055, rz: 0.05 },
    { x: 0.1, cy: 0, ry: 0.045, rz: 0.058 }
  ], 20)
  hoofGeo.rotateZ(-Math.PI / 2)
  const legDefs = [
    { name: 'frontLeft', x: 0.45, z: 0.18, hind: false, amp: 0.42 },
    { name: 'frontRight', x: 0.45, z: -0.18, hind: false, amp: 0.42 },
    { name: 'backLeft', x: -0.5, z: 0.19, hind: true, amp: 0.5 },
    { name: 'backRight', x: -0.5, z: -0.19, hind: true, amp: 0.5 }
  ]
  const legs = []
  legDefs.forEach((ld) => {
    const hip = new THREE.Group()
    hip.position.set(ld.x, 0.95, ld.z)
    hip.add(new THREE.Mesh(thighGeo, furMat))
    const lower = new THREE.Group()
    lower.position.set(0, -0.5, 0)
    const base = ld.hind ? 0.42 : 0
    lower.rotation.z = base
    lower.add(new THREE.Mesh(cannonGeo, furMat))
    lower.add(new THREE.Mesh(kneeGeo, furMat))
    const hoof = new THREE.Mesh(hoofGeo, dark)
    hoof.position.set(0.01, -0.36, 0)
    lower.add(hoof)
    hip.add(lower)
    hip.userData = { name: ld.name, lower, base, hind: ld.hind, amp: ld.amp }
    g.add(hip)
    legs.push(hip)
  })

  // small tail: lofted stub, base buried in the rump, pointing back
  const tail = new THREE.Group()
  tail.position.set(-0.56, 1.16, 0)
  const tailMesh = new THREE.Mesh(makeLoft([
    { x: 0, cy: 0, ry: 0.08, rz: 0.08 },
    { x: 0.09, cy: 0.01, ry: 0.06, rz: 0.055 },
    { x: 0.16, cy: 0.03, ry: 0.035, rz: 0.03 }
  ], 10), furMat)
  tailMesh.quaternion.setFromUnitVectors(X_AXIS, new THREE.Vector3(-1, 0.25, 0).normalize())
  tail.add(tailMesh)
  g.add(tail)
  g.traverse((c) => { if (c.isMesh) c.castShadow = true })
  return { group: g, legs, body, head, earL, earR, tail }
}

// ---------- structures ----------

function buildIgloo(iglooMat, doorMat) {
  const g = new THREE.Group()
  const shell = new THREE.Mesh(new THREE.SphereGeometry(2.1, 14, 9, 0, Math.PI * 2, 0, Math.PI / 2), iglooMat)
  g.add(shell)
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.75, 0.9), doorMat)
  door.position.set(0, 0.375, 2.0)
  g.add(door)
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.22, 0.55), iglooMat)
  lintel.position.set(0, 0.82, 1.95)
  lintel.rotation.x = -0.5
  g.add(lintel)
  // snow skirt around the base
  const skirt = new THREE.Mesh(new THREE.TorusGeometry(2.05, 0.16, 6, 18), iglooMat)
  skirt.rotation.x = Math.PI / 2
  skirt.position.y = 0.05
  g.add(skirt)
  g.traverse((c) => { if (c.isMesh) c.castShadow = true })
  return g
}

function buildTent(tentMat, doorMat) {
  const g = new THREE.Group()
  const body = new THREE.Mesh(new THREE.ConeGeometry(1.5, 1.7, 4), tentMat)
  body.rotation.y = Math.PI / 4
  body.position.y = 0.85
  g.add(body)
  // slanted dark entrance on the +Z face
  const door = new THREE.Mesh(new THREE.ConeGeometry(0.52, 0.9, 4), doorMat)
  door.rotation.y = Math.PI / 4
  door.position.set(0, 0.45, 0.7)
  g.add(door)
  // snow patch on the roof
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.55, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), tentMat)
  cap.scale.set(1.3, 0.4, 1.3)
  cap.position.y = 1.55
  g.add(cap)
  g.traverse((c) => { if (c.isMesh) c.castShadow = true })
  return g
}

function buildSled(woodMat) {
  const g = new THREE.Group()
  const runnerGeo = new THREE.BoxGeometry(2.2, 0.07, 0.12)
  for (const z of [-0.32, 0.32]) {
    const r = new THREE.Mesh(runnerGeo, woodMat)
    r.position.set(0, 0.08, z)
    g.add(r)
    const curl = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.3, 0.12), woodMat)
    curl.position.set(1.1, 0.18, z)
    curl.rotation.z = -0.5
    g.add(curl)
  }
  for (const x of [-0.7, -0.1, 0.5]) {
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.06, 0.76), woodMat)
    s.position.set(x, 0.24, 0)
    g.add(s)
  }
  g.traverse((c) => { if (c.isMesh) c.castShadow = true })
  return g
}

// ---------- extra arctic wildlife ----------

function makeOwl(kit, flying = false) {
  const g = new THREE.Group()
  const { feather, dark, eye, beak } = kit
  const bodyGeo = makeLoft([
    { x: -0.42, cy: 0.03, ry: 0.18, rz: 0.20 },
    { x: -0.25, cy: 0.02, ry: 0.30, rz: 0.32 },
    { x: 0.00, cy: 0.00, ry: 0.35, rz: 0.36 },
    { x: 0.25, cy: 0.00, ry: 0.31, rz: 0.32 },
    { x: 0.44, cy: -0.01, ry: 0.22, rz: 0.24 },
    { x: 0.56, cy: -0.01, ry: 0.17, rz: 0.19 }
  ], 18)
  bodyGeo.rotateZ(Math.PI / 2)
  bodyGeo.translate(0, 0.42, 0)
  g.add(new THREE.Mesh(bodyGeo, feather))

  const head = new THREE.Group()
  head.position.set(0.04, 1.12, 0)
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.27, 20, 16), feather)
  skull.scale.set(1.05, 0.95, 1.0)
  head.add(skull)
  for (const s of [1, -1]) {
    const disc = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12), feather)
    disc.scale.set(0.35, 1.0, 0.82)
    disc.position.set(0.21, 0.03, 0.09 * s)
    head.add(disc)
    const socket = new THREE.Mesh(new THREE.SphereGeometry(0.07, 14, 10), dark)
    socket.scale.set(0.5, 0.95, 0.95)
    socket.position.set(0.245, 0.04, 0.095 * s)
    head.add(socket)
    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.045, 14, 10), eye)
    iris.position.set(0.285, 0.045, 0.095 * s)
    head.add(iris)
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), dark)
    pupil.position.set(0.322, 0.045, 0.095 * s)
    head.add(pupil)
    const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.2, 5), feather)
    tuft.position.set(-0.02, 0.3, 0.14 * s)
    tuft.rotation.x = -0.25 * s
    tuft.rotation.z = 0.2
    head.add(tuft)
  }
  const beakMesh = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.16, 6), beak)
  beakMesh.rotation.z = -Math.PI / 2
  beakMesh.position.set(0.31, -0.01, 0)
  head.add(beakMesh)
  g.add(head)

  const tail = new THREE.Mesh(makeLoft([
    { x: 0, cy: 0, ry: 0.16, rz: 0.09 },
    { x: -0.3, cy: -0.04, ry: 0.2, rz: 0.07 },
    { x: -0.62, cy: -0.08, ry: 0.13, rz: 0.04 }
  ], 12), feather)
  tail.position.set(-0.16, 0.34, 0)
  tail.rotation.z = 0.15
  g.add(tail)

  let wingL = null
  let wingR = null
  if (flying) {
    const wingGeoR = makeLoft([
      { x: 0, cy: 0, ry: 0.035, rz: 0.2 },
      { x: 0.25, cy: 0.02, ry: 0.045, rz: 0.3 },
      { x: 0.55, cy: 0.04, ry: 0.03, rz: 0.23 },
      { x: 0.84, cy: 0.05, ry: 0.012, rz: 0.08 }
    ], 10)
    wingGeoR.rotateY(-Math.PI / 2)
    const wingGeoL = wingGeoR.clone()
    wingGeoL.rotateY(Math.PI)
    wingR = new THREE.Group()
    wingR.position.set(0, 0.94, 0.25)
    wingR.add(new THREE.Mesh(wingGeoR, feather))
    wingL = new THREE.Group()
    wingL.position.set(0, 0.94, -0.25)
    wingL.add(new THREE.Mesh(wingGeoL, feather))
    g.add(wingR, wingL)
  } else {
    for (const s of [1, -1]) {
      const wing = new THREE.Mesh(new THREE.SphereGeometry(0.28, 14, 10), feather)
      wing.scale.set(0.55, 1.55, 0.32)
      wing.position.set(-0.06, 0.72, 0.3 * s)
      wing.rotation.x = 0.16 * s
      wing.rotation.z = 0.12
      g.add(wing)
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.05, 0.02), dark)
      bar.position.set(-0.06, 0.72, 0.39 * s)
      bar.rotation.x = 0.16 * s
      g.add(bar)
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, 0.1), dark)
      foot.position.set(0.08, 0.03, 0.11 * s)
      g.add(foot)
    }
  }
  g.traverse((c) => { if (c.isMesh) c.castShadow = true })
  return { group: g, head, tail, wingL, wingR, flying }
}

function makeSeal(kit) {
  const g = new THREE.Group()
  const { fur, dark, shine, whisker } = kit
  g.add(new THREE.Mesh(makeLoft([
    { x: -0.95, cy: 0.16, ry: 0.10, rz: 0.09 },
    { x: -0.70, cy: 0.24, ry: 0.22, rz: 0.20 },
    { x: -0.30, cy: 0.32, ry: 0.34, rz: 0.32 },
    { x: 0.10, cy: 0.36, ry: 0.36, rz: 0.33 },
    { x: 0.45, cy: 0.40, ry: 0.28, rz: 0.26 },
    { x: 0.70, cy: 0.45, ry: 0.20, rz: 0.19 }
  ], 20), fur))

  const head = new THREE.Group()
  head.position.set(0.68, 0.46, 0)
  head.add(new THREE.Mesh(makeLoft([
    { x: -0.08, cy: 0, ry: 0.17, rz: 0.16 },
    { x: 0.08, cy: 0.02, ry: 0.19, rz: 0.18 },
    { x: 0.22, cy: 0, ry: 0.15, rz: 0.14 },
    { x: 0.34, cy: -0.03, ry: 0.10, rz: 0.095 },
    { x: 0.43, cy: -0.05, ry: 0.07, rz: 0.075 }
  ], 18), fur))
  const eyeGeo = new THREE.SphereGeometry(0.04, 16, 12)
  const shineGeo = new THREE.SphereGeometry(0.013, 10, 8)
  for (const s of [1, -1]) {
    const eye = new THREE.Mesh(eyeGeo, dark)
    eye.position.set(0.17, 0.075, 0.145 * s)
    head.add(eye)
    const glint = new THREE.Mesh(shineGeo, shine)
    glint.position.set(0.185, 0.088, 0.157 * s)
    head.add(glint)
    for (let i = 0; i < 3; i++) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.3, 5), whisker)
      w.position.set(0.36, -0.045 - i * 0.028, (0.13 + i * 0.02) * s)
      w.rotation.z = Math.PI / 2
      w.rotation.y = -0.35 * s
      head.add(w)
    }
  }
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.045, 14, 10), dark)
  nose.scale.set(0.85, 0.7, 1.1)
  nose.position.set(0.44, -0.045, 0)
  head.add(nose)
  g.add(head)

  for (const s of [1, -1]) {
    const flipper = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 8), fur)
    flipper.scale.set(0.85, 0.16, 0.42)
    flipper.position.set(0.32, 0.13, 0.42 * s)
    flipper.rotation.y = 0.55 * s
    flipper.rotation.z = 0.1
    g.add(flipper)
  }
  const tail = new THREE.Group()
  tail.position.set(-0.95, 0.16, 0)
  for (const s of [1, -1]) {
    const fl = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 8), dark)
    fl.scale.set(1.35, 0.16, 0.55)
    fl.position.set(-0.18, 0.02, 0.15 * s)
    fl.rotation.y = 0.5 * s
    tail.add(fl)
  }
  g.add(tail)
  g.traverse((c) => { if (c.isMesh) c.castShadow = true })
  return { group: g, head, tail }
}

function makeOrca(kit) {
  const g = new THREE.Group()
  const { black, white, grey, eye } = kit
  const bodyGeo = makeLoft([
    { x: -2.0, cy: 0, ry: 0.10, rz: 0.08 },
    { x: -1.65, cy: 0, ry: 0.24, rz: 0.16 },
    { x: -1.0, cy: 0, ry: 0.42, rz: 0.30 },
    { x: -0.2, cy: 0, ry: 0.52, rz: 0.40 },
    { x: 0.6, cy: 0, ry: 0.54, rz: 0.42 },
    { x: 1.25, cy: 0, ry: 0.44, rz: 0.36 },
    { x: 1.75, cy: 0, ry: 0.28, rz: 0.24 },
    { x: 2.05, cy: 0, ry: 0.10, rz: 0.09 }
  ], 20)
  bodyGeo.rotateY(-Math.PI / 2)
  g.add(new THREE.Mesh(bodyGeo, black))

  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.5, 18, 12), white)
  belly.scale.set(0.82, 0.26, 1.8)
  belly.position.set(0, -0.4, 0.45)
  g.add(belly)
  const chin = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 10), white)
  chin.scale.set(0.9, 0.55, 1.5)
  chin.position.set(0, -0.22, 1.68)
  g.add(chin)
  for (const s of [1, -1]) {
    const patch = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 10), white)
    patch.scale.set(0.46, 0.35, 1.25)
    patch.position.set(0.385 * s, 0.13, 1.35)
    patch.rotation.z = 0.15 * s
    g.add(patch)
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), eye)
    pupil.position.set(0.43 * s, 0.1, 1.27)
    g.add(pupil)
  }

  const finGeo = makeLoft([
    { x: 0, cy: 0, ry: 0.04, rz: 0.36 },
    { x: 0.3, cy: 0, ry: 0.035, rz: 0.3 },
    { x: 0.62, cy: 0.01, ry: 0.028, rz: 0.18 },
    { x: 0.88, cy: 0.02, ry: 0.014, rz: 0.08 }
  ], 12)
  finGeo.rotateZ(Math.PI / 2)
  const dorsal = new THREE.Mesh(finGeo, black)
  dorsal.position.set(0, 0.46, -0.25)
  dorsal.rotation.x = -0.26
  g.add(dorsal)
  // pale saddle patch behind the dorsal fin, visible whenever the orca surfaces
  const saddle = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8), grey)
  saddle.scale.set(0.62, 0.16, 1.45)
  saddle.position.set(0, 0.46, -0.72)
  g.add(saddle)

  for (const s of [1, -1]) {
    const pec = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 8), black)
    pec.scale.set(0.95, 0.2, 0.62)
    pec.position.set(0.52 * s, -0.2, 0.55)
    pec.rotation.z = 0.5 * s
    pec.rotation.y = -0.45 * s
    g.add(pec)
  }

  const tail = new THREE.Group()
  tail.position.set(0, 0, -1.86)
  for (const s of [1, -1]) {
    const fluke = new THREE.Mesh(new THREE.SphereGeometry(0.42, 14, 8), black)
    fluke.scale.set(1.35, 0.16, 0.7)
    fluke.position.set(0.48 * s, 0, -0.28)
    fluke.rotation.y = 0.4 * s
    tail.add(fluke)
  }
  g.add(tail)
  g.traverse((c) => { if (c.isMesh) c.castShadow = false })
  return { group: g, tail, dorsal }
}

// ---------- structures (extended camp) ----------

function buildCabin(mats) {
  const g = new THREE.Group()
  const { log, logEnd, roof, snow, stone, window: windowMat, door, ice, metal, lantern } = mats
  const addBox = (w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0, parent = g) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat)
    m.position.set(x, y, z)
    m.rotation.set(rx, ry, rz)
    m.castShadow = true
    m.receiveShadow = true
    parent.add(m)
    return m
  }
  const W = 6.2, D = 4.8, H = 2.75, base = 0.7
  addBox(W + 0.4, base, D + 0.25, stone, 0, base / 2, 0)
  addBox(W, H, D, log, 0, base + H / 2, 0)
  const wallTop = base + H

  // gables
  const gShape = new THREE.Shape()
  gShape.moveTo(-D / 2 - 0.15, 0)
  gShape.lineTo(D / 2 + 0.15, 0)
  gShape.lineTo(0, 2.15)
  gShape.closePath()
  const gGeo = new THREE.ExtrudeGeometry(gShape, { depth: 0.26, bevelEnabled: false })
  gGeo.rotateY(Math.PI / 2)
  gGeo.translate(-0.13, 0, 0)
  for (const sx of [-1, 1]) {
    const gable = new THREE.Mesh(gGeo, log)
    gable.position.set(sx * (W / 2 - 0.13), wallTop, 0)
    gable.castShadow = true
    g.add(gable)
  }

  // roof + snow slabs
  const ridgeY = wallTop + 2.15
  const halfSpan = D / 2 + 0.85
  const rise = 2.15
  const slopeLen = Math.hypot(halfSpan, rise)
  const ang = Math.atan2(rise, halfSpan)
  for (const s of [1, -1]) {
    addBox(W + 1.25, 0.16, slopeLen + 0.12, roof, 0, (ridgeY + wallTop) / 2, s * halfSpan / 2, s * ang, 0, 0)
    addBox(
      W + 1.45, 0.28, slopeLen + 0.16, snow,
      0, (ridgeY + wallTop) / 2 + Math.cos(ang) * 0.3,
      s * (halfSpan / 2 + Math.sin(ang) * 0.3), s * ang, 0, 0
    )
  }
  const ridgeCap = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, W + 1.5, 8), snow)
  ridgeCap.rotation.z = Math.PI / 2
  ridgeCap.position.set(0, ridgeY + 0.14, 0)
  ridgeCap.castShadow = true
  g.add(ridgeCap)

  // icicles under both eaves
  const dum = new THREE.Object3D()
  const icGeo = new THREE.ConeGeometry(0.06, 0.6, 6)
  const icicles = new THREE.InstancedMesh(icGeo, ice, 26)
  for (let i = 0; i < 26; i++) {
    const s = i < 13 ? 1 : -1
    const x = -W / 2 - 0.45 + ((i % 13) / 12) * (W + 0.9)
    const len = 0.45 + ((i * 37) % 10) / 10 * 0.95
    dum.position.set(x, wallTop - 0.28 - len / 2, s * (halfSpan + 0.02))
    dum.rotation.set(Math.PI, 0, 0)
    dum.scale.set(1, len / 0.6, 1)
    dum.updateMatrix()
    icicles.setMatrixAt(i, dum.matrix)
  }
  icicles.instanceMatrix.needsUpdate = true
  g.add(icicles)

  // protruding log ends at the four corners
  const endGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.55, 10)
  endGeo.rotateX(Math.PI / 2)
  const logEnds = new THREE.InstancedMesh(endGeo, logEnd, 20)
  let ei = 0
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      for (let k = 0; k < 5; k++) {
        dum.position.set(sx * (W / 2 - 0.08), base + 0.35 + k * 0.47, sz * (D / 2 + 0.06))
        dum.rotation.set(0, 0, 0)
        dum.scale.set(1, 1, 1)
        dum.updateMatrix()
        logEnds.setMatrixAt(ei++, dum.matrix)
      }
    }
  }
  logEnds.instanceMatrix.needsUpdate = true
  g.add(logEnds)

  // stone chimney
  addBox(0.8, 2.4, 0.8, stone, 1.9, wallTop + 1.1, -0.9)
  addBox(1.0, 0.18, 1.0, stone, 1.9, wallTop + 2.38, -0.9)
  addBox(0.36, 0.14, 0.36, metal, 1.9, wallTop + 2.54, -0.9)

  // framed lit windows
  const addWindow = (x, y, z, ry) => {
    const wg = new THREE.Group()
    wg.position.set(x, y, z)
    wg.rotation.y = ry
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 0.92), windowMat)
    glass.position.z = 0.045
    wg.add(glass)
    for (const [bw, bh, bx, by] of [
      [1.4, 0.13, 0, 0.53], [1.4, 0.13, 0, -0.53],
      [0.13, 1.19, -0.64, 0], [0.13, 1.19, 0.64, 0],
      [0.05, 0.93, 0, 0]
    ]) {
      const f = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 0.12), roof)
      f.position.set(bx, by, 0.08)
      f.castShadow = true
      wg.add(f)
    }
    g.add(wg)
  }
  addWindow(1.45, base + 1.72, D / 2 + 0.02, 0)
  addWindow(-0.4, base + 1.72, -D / 2 - 0.02, Math.PI)
  addWindow(W / 2 + 0.02, base + 1.7, 0.35, Math.PI / 2)
  addWindow(-W / 2 - 0.02, base + 1.7, -0.5, -Math.PI / 2)

  // door + frame
  addBox(0.98, 1.86, 0.1, door, -1.25, base + 0.95, D / 2 + 0.05)
  addBox(0.36, 0.55, 0.03, roof, -1.45, base + 0.55, D / 2 + 0.11)
  addBox(0.36, 0.55, 0.03, roof, -1.05, base + 0.55, D / 2 + 0.11)
  addBox(0.36, 0.55, 0.03, roof, -1.45, base + 1.2, D / 2 + 0.11)
  addBox(0.36, 0.55, 0.03, roof, -1.05, base + 1.2, D / 2 + 0.11)
  addBox(1.3, 0.16, 0.18, roof, -1.25, base + 1.96, D / 2 + 0.08)
  addBox(0.15, 2.02, 0.18, roof, -1.82, base + 1.0, D / 2 + 0.08)
  addBox(0.15, 2.02, 0.18, roof, -0.68, base + 1.0, D / 2 + 0.08)
  const doorPane = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.42), windowMat)
  doorPane.position.set(-1.25, base + 1.5, D / 2 + 0.11)
  g.add(doorPane)
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), metal)
  knob.position.set(-0.86, base + 0.98, D / 2 + 0.13)
  g.add(knob)

  // porch deck, steps, canopy
  addBox(3.3, 0.14, 1.4, roof, -1.0, 0.62, D / 2 + 0.7)
  addBox(0.14, 1.95, 0.14, roof, -2.45, 1.62, D / 2 + 1.24)
  addBox(0.14, 1.95, 0.14, roof, 0.45, 1.62, D / 2 + 1.24)
  addBox(1.3, 0.13, 0.55, roof, -1.0, 0.38, D / 2 + 1.72)
  addBox(1.3, 0.13, 0.55, roof, -1.0, 0.17, D / 2 + 2.14)
  addBox(3.6, 0.12, 1.75, roof, -1.0, 2.66, D / 2 + 0.66, 0.3, 0, 0)
  addBox(3.8, 0.16, 1.86, snow, -1.0, 2.82 + Math.cos(0.3) * 0.08, D / 2 + 0.7, 0.3, 0, 0)

  // hanging porch lantern
  addBox(0.05, 0.32, 0.05, metal, -1.1, 2.47, D / 2 + 1.05)
  addBox(0.24, 0.34, 0.24, metal, -1.1, 2.2, D / 2 + 1.05)
  addBox(0.16, 0.24, 0.16, lantern, -1.1, 2.2, D / 2 + 1.05)
  const lampCap = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.16, 4), metal)
  lampCap.rotation.y = Math.PI / 4
  lampCap.position.set(-1.1, 2.45, D / 2 + 1.05)
  g.add(lampCap)
  const porchLight = new THREE.PointLight(0xffb45a, 11, 18, 2)
  porchLight.position.set(-1.1, 2.05, D / 2 + 1.05)
  g.add(porchLight)

  // snow drifts banking the foundation
  for (const [sx, sz, sc] of [[-W / 2 + 0.4, D / 2 + 0.75, 1.25], [W / 2 - 0.2, -D / 2 - 0.35, 1.45], [-W / 2 - 0.35, -D / 2 + 0.2, 1.15]]) {
    const drift = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), snow)
    drift.position.set(sx, 0.06, sz)
    drift.scale.set(sc, sc * 0.38, sc * 0.8)
    drift.receiveShadow = true
    g.add(drift)
  }

  return {
    group: g,
    chimneyTop: new THREE.Vector3(1.9, wallTop + 2.7, -0.9),
    porchLight
  }
}

function buildDome(mats) {
  const g = new THREE.Group()
  const { panel, metal, glass, window: windowMat, door } = mats
  const base = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 4.85, 1.25, 36), panel)
  base.position.y = 0.625
  base.castShadow = true
  base.receiveShadow = true
  g.add(base)
  const trimLow = new THREE.Mesh(new THREE.TorusGeometry(4.87, 0.09, 8, 52), metal)
  trimLow.rotation.x = Math.PI / 2
  trimLow.position.y = 0.14
  g.add(trimLow)
  const trimTop = new THREE.Mesh(new THREE.TorusGeometry(4.56, 0.11, 8, 52), metal)
  trimTop.rotation.x = Math.PI / 2
  trimTop.position.y = 1.24
  g.add(trimTop)

  // drum seams
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2 + 0.26
    const seam = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.05, 0.06), metal)
    seam.position.set(Math.sin(a) * 4.68, 0.7, Math.cos(a) * 4.68)
    seam.rotation.y = a
    g.add(seam)
  }
  // lit base windows (skip the door side at local +Z)
  const wGeo = new THREE.PlaneGeometry(1.05, 0.52)
  for (let k = 1; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2
    const win = new THREE.Mesh(wGeo, windowMat)
    win.position.set(Math.sin(a) * 4.66, 0.88, Math.cos(a) * 4.66)
    win.rotation.y = a
    g.add(win)
  }
  // door on +Z
  const doorBox = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.42, 0.12), door)
  doorBox.position.set(0, 0.84, 4.68)
  g.add(doorBox)
  const doorWin = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.48), windowMat)
  doorWin.position.set(0, 1.02, 4.75)
  g.add(doorWin)
  for (const [bw, bh, bx, by] of [[1.5, 0.15, 0, 1.62], [0.15, 1.55, -0.7, 0.87], [0.15, 1.55, 0.7, 0.87]]) {
    const f = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 0.16), metal)
    f.position.set(bx, by, 4.66)
    g.add(f)
  }

  // glass hemisphere + rib cage
  const domeGeo = new THREE.SphereGeometry(4.28, 36, 20, 0, Math.PI * 2, 0, Math.PI / 2)
  domeGeo.scale(1, 0.82, 1)
  const glassDome = new THREE.Mesh(domeGeo, glass)
  glassDome.position.y = 1.24
  g.add(glassDome)
  const ribGeo = new THREE.TorusGeometry(4.29, 0.055, 6, 28, Math.PI)
  ribGeo.scale(1, 0.82, 1)
  for (let k = 0; k < 6; k++) {
    const rib = new THREE.Mesh(ribGeo, metal)
    rib.position.y = 1.24
    rib.rotation.y = (k / 6) * Math.PI
    g.add(rib)
  }
  for (const phi of [Math.PI / 6, Math.PI / 3]) {
    const latGeo = new THREE.TorusGeometry(4.29 * Math.cos(phi), 0.05, 6, 48)
    latGeo.rotateX(Math.PI / 2)
    const lat = new THREE.Mesh(latGeo, metal)
    lat.position.y = 1.24 + 4.29 * 0.82 * Math.sin(phi)
    g.add(lat)
  }
  const oculus = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.56, 0.34, 16), metal)
  oculus.position.y = 1.24 + 4.29 * 0.82 + 0.1
  g.add(oculus)

  // interior: warm core lamp, console ring, telescope
  const warmMat = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(2.4, 1.45, 0.62) })
  const coreLamp = new THREE.Mesh(new THREE.SphereGeometry(0.4, 18, 14), warmMat)
  coreLamp.position.set(0, 3.3, 0)
  g.add(coreLamp)
  const consoleMat = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(0.35, 1.15, 1.4) })
  const consoleGeo = new THREE.TorusGeometry(2.35, 0.045, 6, 48)
  consoleGeo.rotateX(Math.PI / 2)
  const consoleRing = new THREE.Mesh(consoleGeo, consoleMat)
  consoleRing.position.y = 1.33
  g.add(consoleRing)
  const desk = new THREE.Mesh(new THREE.CylinderGeometry(2.35, 2.5, 0.8, 28, 1, true), metal)
  desk.position.y = 1.56
  g.add(desk)
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 1.9, 10), metal)
  post.position.set(-0.9, 1.98, 0.2)
  g.add(post)
  const tele = new THREE.Group()
  tele.position.set(-0.9, 2.05, 0.2)
  tele.rotation.x = -0.55
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 2.8, 16), metal)
  tube.position.y = 1.4
  tele.add(tube)
  const lens = new THREE.Mesh(new THREE.SphereGeometry(0.21, 14, 10), consoleMat)
  lens.position.y = 2.82
  tele.add(lens)
  g.add(tele)
  const interiorLight = new THREE.PointLight(0xffc078, 18, 26, 2)
  interiorLight.position.set(0, 2.55, 0)
  g.add(interiorLight)

  g.traverse((c) => { if (c.isMesh) c.castShadow = true })
  glassDome.castShadow = false
  return { group: g, interiorLight, warmMat, consoleMat }
}

function buildGlacierArch(ice, iceDeep, icicle, cave) {
  const g = new THREE.Group()
  const shape = new THREE.Shape()
  shape.moveTo(-13.4, -1.6)
  shape.lineTo(-12.8, 3.2)
  shape.quadraticCurveTo(-12.4, 8.2, -8.6, 11.2)
  shape.quadraticCurveTo(-4.6, 14.8, 0.2, 15.4)
  shape.quadraticCurveTo(5.6, 14.9, 9.4, 11.4)
  shape.quadraticCurveTo(12.5, 8.0, 12.8, 3.0)
  shape.lineTo(13.4, -1.6)
  shape.lineTo(-13.4, -1.6)
  const hole = new THREE.Path()
  hole.moveTo(-5.8, -1.5)
  hole.lineTo(-5.8, 3.1)
  hole.quadraticCurveTo(-5.7, 7.8, -2.6, 9.3)
  hole.quadraticCurveTo(0.2, 10.4, 2.6, 9.2)
  hole.quadraticCurveTo(5.7, 7.7, 5.8, 3.0)
  hole.lineTo(5.8, -1.5)
  hole.closePath()
  shape.holes.push(hole)
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 7.4, bevelEnabled: true, bevelThickness: 0.9, bevelSize: 0.8, bevelSegments: 3, curveSegments: 18
  })
  geo.translate(0, 0, -7.4)
  // planar UVs across the arch face (ExtrudeGeometry UVs are raw shape coords,
  // which would tile the ice texture into regular stripes)
  const archPos = geo.attributes.position
  const archUv = geo.attributes.uv
  for (let i = 0; i < archPos.count; i++) {
    archUv.setXY(i, (archPos.getX(i) + 14) / 28, (archPos.getY(i) + 2) / 18)
  }
  archUv.needsUpdate = true
  const wall = new THREE.Mesh(geo, ice)
  wall.castShadow = true
  wall.receiveShadow = true
  g.add(wall)

  // seracs hugging the sides and crown of the arch
  const seracs = [
    [-15.5, 3.2, -3.5, 4.2, 6.0, 3.8, 0.3],
    [14.8, 2.8, -4.0, 4.6, 6.6, 4.0, -0.2],
    [-11.8, 1.2, -5.2, 3.2, 4.6, 3.2, 0.8],
    [11.4, 1.6, -5.8, 3.0, 5.2, 3.0, -0.6],
    [-8.0, 8.2, -5.8, 3.8, 3.3, 3.2, 0.2],
    [8.6, 8.8, -5.9, 3.6, 3.5, 3.0, -0.1]
  ]
  const sGeo = new THREE.IcosahedronGeometry(1, 1)
  for (const [sx, sy, sz, ssx, ssy, ssz, ry] of seracs) {
    const m = new THREE.Mesh(sGeo, iceDeep)
    m.position.set(sx, sy, sz)
    m.rotation.set(0.2, ry, 0.1)
    m.scale.set(ssx, ssy, ssz)
    m.castShadow = true
    g.add(m)
  }

  // hanging icicles following the cave rim
  const topAt = (x) => 3.15 + 6.05 * Math.sqrt(Math.max(0, 1 - (x / 5.8) * (x / 5.8)))
  const count = 18
  const icGeo = new THREE.ConeGeometry(0.1, 0.6, 6)
  icGeo.rotateX(Math.PI)
  icGeo.translate(0, -0.3, 0)
  const im = new THREE.InstancedMesh(icGeo, icicle, count)
  const dum = new THREE.Object3D()
  for (let i = 0; i < count; i++) {
    const x = -5.3 + (i / (count - 1)) * 10.6
    const len = 0.55 + ((i * 29) % 10) / 10 * 1.05
    dum.position.set(x, topAt(x) - 0.12, 0.35 + (i % 3) * 0.16)
    dum.scale.set(0.7 + ((i * 13) % 7) / 10, len / 0.6, 0.7 + ((i * 11) % 5) / 10)
    dum.rotation.set(0, 0, 0)
    dum.updateMatrix()
    im.setMatrixAt(i, dum.matrix)
  }
  im.count = count
  im.instanceMatrix.needsUpdate = true
  g.add(im)

  // glowing cave interior backing
  const caveMesh = new THREE.Mesh(new THREE.PlaneGeometry(11.3, 11.2), cave)
  caveMesh.position.set(0, 4.2, -6.9)
  g.add(caveMesh)
  return { group: g }
}

function buildSnowmobile(mats) {
  const g = new THREE.Group()
  const { paint, dark, metal, glass, headlight } = mats
  const addBox = (w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat)
    m.position.set(x, y, z)
    m.rotation.set(rx, ry, rz)
    m.castShadow = true
    g.add(m)
    return m
  }
  addBox(2.5, 0.3, 0.62, dark, -0.25, 0.42, 0)
  addBox(1.9, 0.12, 0.86, paint, -0.05, 0.62, 0)
  addBox(1.25, 0.34, 0.8, paint, 0.55, 0.78, 0, 0, 0, -0.18)
  addBox(0.5, 0.2, 0.6, paint, 0.98, 0.64, 0, 0, 0, -0.5)
  addBox(0.04, 0.58, 0.72, glass, 0.86, 1.18, 0, 0, 0, -0.36)
  addBox(1.25, 0.2, 0.62, dark, -0.65, 1.02, 0)
  addBox(0.14, 0.42, 0.62, dark, -1.25, 1.14, 0, 0, 0, 0.16)
  const barGeo = new THREE.CylinderGeometry(0.035, 0.035, 1.0, 8)
  barGeo.rotateX(Math.PI / 2)
  const bar = new THREE.Mesh(barGeo, metal)
  bar.position.set(0.42, 1.15, 0)
  g.add(bar)
  addBox(0.05, 0.44, 0.05, metal, 0.42, 0.92, 0, 0, 0, -0.2)
  for (const s of [1, -1]) {
    addBox(1.55, 0.07, 0.16, dark, 1.2, 0.08, 0.38 * s)
    addBox(0.56, 0.07, 0.16, dark, 1.98, 0.17, 0.38 * s, 0, 0, 0.32)
    addBox(0.05, 0.42, 0.05, metal, 0.95, 0.34, 0.38 * s)
    addBox(0.05, 0.42, 0.05, metal, 1.48, 0.34, 0.38 * s)
  }
  addBox(1.65, 0.36, 0.5, dark, -0.55, 0.28, 0)
  for (let i = 0; i < 6; i++) addBox(0.1, 0.04, 0.56, metal, -1.22 + i * 0.25, 0.11, 0)
  addBox(0.65, 0.1, 0.74, metal, -1.55, 0.82, 0)
  addBox(0.32, 0.4, 0.44, paint, -1.55, 1.07, 0)
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 10), headlight)
  lamp.position.set(1.13, 0.86, 0)
  g.add(lamp)
  return g
}

function makeLanternPost(woodMat, metalMat, lanternMat, glowTex, h = 2.8) {
  const g = new THREE.Group()
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, h, 8), woodMat)
  post.position.y = h / 2
  post.castShadow = true
  g.add(post)
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.32), woodMat)
  base.position.y = 0.09
  g.add(base)
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.07, 0.07), woodMat)
  arm.position.set(0.27, h - 0.1, 0)
  g.add(arm)
  const brace = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.05, 0.05), woodMat)
  brace.position.set(0.15, h - 0.36, 0)
  brace.rotation.z = 0.65
  g.add(brace)
  const lx = 0.5, ly = h - 0.58
  const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.24, 6), metalMat)
  chain.position.set(lx, h - 0.23, 0)
  g.add(chain)
  const cage = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.36, 0.26), metalMat)
  cage.position.set(lx, ly, 0)
  g.add(cage)
  const glow = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.26, 0.18), lanternMat)
  glow.position.set(lx, ly, 0)
  g.add(glow)
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.18, 4), metalMat)
  cap.rotation.y = Math.PI / 4
  cap.position.set(lx, ly + 0.27, 0)
  g.add(cap)
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, color: new THREE.Color().setRGB(1.4, 0.8, 0.35),
    transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false
  }))
  halo.position.set(lx, ly, 0)
  halo.scale.setScalar(1.9)
  g.add(halo)
  return { group: g, halo }
}

function buildRadioMast(metal, dark, beaconMat) {
  const g = new THREE.Group()
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 7.2, 8), metal)
  pole.position.y = 3.6
  pole.castShadow = true
  g.add(pole)
  for (let i = 0; i < 6; i++) {
    const y = 1.2 + i * 0.95
    const len = 1.15 - i * 0.1
    const b1 = new THREE.Mesh(new THREE.BoxGeometry(len, 0.045, 0.045), metal)
    b1.position.y = y
    b1.rotation.y = i % 2 ? 0 : Math.PI / 2
    g.add(b1)
    const b2 = b1.clone()
    b2.rotation.y = i % 2 ? Math.PI / 2 : 0
    g.add(b2)
  }
  const dishGeo = new THREE.CylinderGeometry(0.62, 0.42, 0.22, 14)
  const d1 = new THREE.Mesh(dishGeo, metal)
  d1.position.set(0.42, 4.9, 0)
  d1.rotation.set(1.15, 0, 0.55)
  g.add(d1)
  const feed1 = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), dark)
  feed1.position.set(0.75, 5.1, 0)
  g.add(feed1)
  const d2 = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.34, 0.18, 12), metal)
  d2.position.set(-0.3, 5.75, 0.1)
  d2.rotation.set(1.2, 0, -0.55)
  g.add(d2)

  const spin = new THREE.Group()
  spin.position.set(0, 7.0, 0)
  for (let k = 0; k < 3; k++) {
    const a = k * (Math.PI * 2 / 3)
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.03, 0.03), metal)
    arm.position.set(Math.cos(a) * 0.25, 0, Math.sin(a) * 0.25)
    arm.rotation.y = -a
    spin.add(arm)
    const cup = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 7, 0, Math.PI, 0, Math.PI), dark)
    cup.position.set(Math.cos(a) * 0.5, 0, Math.sin(a) * 0.5)
    cup.scale.set(1, 1.2, 1)
    spin.add(cup)
  }
  g.add(spin)
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 8), beaconMat)
  beacon.position.set(0, 7.28, 0)
  g.add(beacon)
  g.traverse((c) => { if (c.isMesh) c.castShadow = true })
  return { group: g, spin, beacon }
}

// ---------- trees ----------

function makeSeededRand(seed) {
  let s = seed % 2147483647
  if (s <= 0) s += 2147483646
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646 }
}

// Merged "real-branch pine": lofted tapered trunk + whorls of lofted drooping
// branches (needles) with a snow loft riding on every other branch.
// Returns three merged geometries (wood / needles / snow) for instancing.
function buildPineGeos(rand) {
  const wood = []
  const needles = []
  const snow = []
  const X = new THREE.Vector3(1, 0, 0)

  // trunk: loft along +X, then stand it up
  const trunk = makeLoft([
    { x: 0, cy: 0, ry: 0.17, rz: 0.17 },
    { x: 0.9, cy: 0, ry: 0.125, rz: 0.125 },
    { x: 1.9, cy: 0, ry: 0.095, rz: 0.095 },
    { x: 2.8, cy: 0, ry: 0.07, rz: 0.07 },
    { x: 3.5, cy: 0.02, ry: 0.05, rz: 0.05 }
  ], 6)
  trunk.rotateZ(Math.PI / 2)
  wood.push(trunk)

  const loftTo = (sections, q, px, py, pz) => {
    const g = makeLoft(sections, 5)
    g.applyQuaternion(q)
    g.translate(px, py, pz)
    return g
  }

  const addBranch = (y, a, len, droop, baseR, withSnow) => {
    const d = new THREE.Vector3(Math.cos(a), -droop, Math.sin(a)).normalize()
    const q = new THREE.Quaternion().setFromUnitVectors(X, d)
    const px = Math.cos(a) * 0.13
    const pz = Math.sin(a) * 0.13
    const sec = (cy, mul) => [
      { x: 0, cy, ry: baseR * mul, rz: baseR * mul },
      { x: len * 0.4, cy, ry: baseR * mul * 0.7, rz: baseR * mul * 0.7 },
      { x: len * 0.75, cy: cy - 0.015, ry: baseR * mul * 0.4, rz: baseR * mul * 0.4 },
      { x: len, cy: cy - 0.04, ry: baseR * mul * 0.12, rz: baseR * mul * 0.12 }
    ]
    needles.push(loftTo(sec(0, 1), q, px, y, pz))
    if (withSnow) snow.push(loftTo(sec(0.035, 0.6), q, px, y, pz))
  }

  const whorls = [
    { y: 1.15, count: 6, len: 1.25, droop: 0.42, r: 0.075 },
    { y: 1.62, count: 6, len: 1.05, droop: 0.4, r: 0.068 },
    { y: 2.08, count: 6, len: 0.85, droop: 0.38, r: 0.06 },
    { y: 2.5, count: 5, len: 0.65, droop: 0.36, r: 0.05 },
    { y: 2.88, count: 4, len: 0.45, droop: 0.34, r: 0.04 }
  ]
  for (const w of whorls) {
    const yaw = rand() * Math.PI * 2
    for (let b = 0; b < w.count; b++) {
      const a = yaw + (b / w.count) * Math.PI * 2 + rand() * 0.5
      const len = w.len * (0.85 + rand() * 0.3)
      addBranch(w.y, a, len, w.droop * (0.8 + rand() * 0.4), w.r, b % 2 === 0)
    }
  }

  const tip = makeLoft([
    { x: 0, cy: 0, ry: 0.09, rz: 0.09 },
    { x: 0.5, cy: 0, ry: 0.05, rz: 0.05 },
    { x: 0.85, cy: 0, ry: 0.015, rz: 0.015 }
  ], 5)
  tip.rotateZ(Math.PI / 2)
  tip.translate(0, 3.1, 0)
  needles.push(tip)
  const tipSnow = makeLoft([
    { x: 0, cy: 0.045, ry: 0.06, rz: 0.06 },
    { x: 0.4, cy: 0.04, ry: 0.035, rz: 0.035 },
    { x: 0.7, cy: 0.03, ry: 0.012, rz: 0.012 }
  ], 5)
  tipSnow.rotateZ(Math.PI / 2)
  tipSnow.translate(0, 3.05, 0)
  snow.push(tipSnow)

  return {
    wood: mergeGeometries(wood, false),
    needles: mergeGeometries(needles, false),
    snow: mergeGeometries(snow, false)
  }
}

// ---------- scene ----------

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const SKY_FRAG = /* glsl */ `
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  float h = clamp(d.y, -1.0, 1.0);
  vec3 zenith = vec3(0.002, 0.005, 0.016);
  vec3 horizon = vec3(0.012, 0.04, 0.062);
  vec3 below = vec3(0.006, 0.012, 0.022);
  vec3 col = mix(horizon, zenith, smoothstep(0.0, 0.58, h));
  col = mix(below, col, smoothstep(-0.15, 0.05, h));
  float band = exp(-pow((h - 0.07) / 0.18, 2.0));
  col += vec3(0.012, 0.062, 0.055) * band;
  gl_FragColor = vec4(col, 1.0);
}
`

const CAMP_PAD_DEFS = [
  { name: 'cabin', x: 27.2, z: 10.2, inner: 4.5, outer: 9.2 },
  { name: 'dome', x: 34.4, z: 17.2, inner: 5.0, outer: 9.6 },
  { name: 'fire', x: 24.0, z: 18.2, inner: 2.2, outer: 4.2 },
  { name: 'igloo', x: 26.4, z: 29.6, inner: 2.9, outer: 5.4 },
  { name: 'tent', x: 31.6, z: 25.2, inner: 2.2, outer: 4.4 },
  { name: 'snowmobile', x: 21.7, z: 5.0, inner: 1.8, outer: 3.6 },
  { name: 'mast', x: 42.2, z: 10.2, inner: 1.4, outer: 2.8 }
]
const LANTERN_POSTS = [
  { x: 22.3, z: 12.6 },
  { x: 22.8, z: 19.8 },
  { x: 22.2, z: 26.4 }
]
const OVERVIEW_CAM = [10, 12.5, 48]
const OVERVIEW_TARGET = [16.5, 4.8, -10]

export function useArcticScene(containerRef) {
  let renderer, scene, camera, orbit, frame, stopCameraMove, composer, bloomPass
  let disposed = false
  let focusController = null
  const autoRotate = ref(true)
  const focusKey = ref('overview')
  const texAssets = []

  const bears = []
  const foxes = []
  const reindeer = []
  const perchedOwls = []
  const flyingOwls = []
  const seals = []
  const orcas = []
  const icebergs = []
  const floatingIce = []
  const flames = []
  const smokes = []
  const lanternHalos = []
  const wisps = []
  const shootingStars = []
  const buildingPads = []
  const occupiedSpots = []

  let waterMat = null
  let waterReflector = null
  let snowParticleMat = null
  let auroraMats = []
  let auroraGroup = null
  let starSkyMat = null
  let skyDomeMat = null
  let snowPts = null
  let fireLight = null
  let caveLight = null
  let cabin = null
  let dome = null
  let radar = null
  let sealFloeGroup = null
  let sealFloeBaseY = WATER_Y + 0.12
  let floeIM = null
  let floeDummy = null
  let floeBaseY = WATER_Y + 0.09
  let campPose = null
  let glacierPose = null
  let smokeTex = null
  let mistTex = null
  let shootingTimer = 5
  let shootingCursor = 0
  let radarBeaconMat = null
  let mistMat = null

  function toggleAutoRotate() {
    autoRotate.value = !autoRotate.value
  }

  function focusOn(key) {
    focusController?.(key)
  }

  function getGround(x, z) {
    return applyBuildingPads(x, z, getHeight(x, z), buildingPads)
  }

  function inBuildingPad(x, z, margin = 0) {
    return buildingPads.some((p) => Math.hypot(x - p.x, z - p.z) < p.inner + margin)
  }

  function init() {
    if (!containerRef.value) return
    const container = containerRef.value
    const width = container.clientWidth
    const height = container.clientHeight

    for (const p of CAMP_PAD_DEFS) {
      buildingPads.push({ ...p, h: getHeight(p.x, p.z) })
    }

    renderer = new THREE.WebGLRenderer({ antialias: true })
    renderer.setSize(width, height)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.0
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFShadowMap
    container.appendChild(renderer.domElement)

    scene = new THREE.Scene()
    scene.background = new THREE.Color(0x040811)
    scene.fog = new THREE.FogExp2(0x07101b, 0.0032)
    camera = new THREE.PerspectiveCamera(width / height < 1 ? 66 : 56, width / height, 0.3, 1000)
    camera.position.fromArray(OVERVIEW_CAM)

    orbit = new OrbitControls(camera, renderer.domElement)
    orbit.target.fromArray(OVERVIEW_TARGET)
    orbit.enableDamping = true
    orbit.dampingFactor = 0.05
    orbit.minDistance = 6
    orbit.maxDistance = 190
    orbit.maxPolarAngle = Math.PI * 0.57
    orbit.autoRotateSpeed = 0.1
    stopCameraMove = useCameraMove(camera, orbit, 22)

    const dpr = Math.min(window.devicePixelRatio, 2)
    composer = new EffectComposer(renderer)
    composer.setPixelRatio(dpr)
    composer.setSize(width, height)
    composer.addPass(new RenderPass(scene, camera))
    bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.34, 0.62, 0.86)
    composer.addPass(bloomPass)
    composer.addPass(new OutputPass())

    // ---- lighting ----
    const moonLight = new THREE.DirectionalLight(0xa9c8ff, 1.1)
    moonLight.position.copy(MOON_DIR).multiplyScalar(130)
    moonLight.castShadow = true
    moonLight.shadow.mapSize.set(2048, 2048)
    moonLight.shadow.camera.left = -68
    moonLight.shadow.camera.right = 68
    moonLight.shadow.camera.top = 68
    moonLight.shadow.camera.bottom = -68
    moonLight.shadow.camera.near = 1
    moonLight.shadow.camera.far = 340
    moonLight.shadow.bias = -0.0005
    moonLight.shadow.normalBias = 0.04
    scene.add(moonLight)
    const auroraLight = new THREE.DirectionalLight(0x3cffb4, 0.16)
    auroraLight.position.set(0, 70, -90)
    scene.add(auroraLight)
    scene.add(new THREE.AmbientLight(0x22334a, 0.4))
    scene.add(new THREE.HemisphereLight(0x35626c, 0x6a7888, 0.42))

    // ---- shared textures ----
    const glowTex = makeRadialTexture(128, [
      [0, 'rgba(255,255,255,1)'],
      [0.38, 'rgba(255,205,140,0.72)'],
      [1, 'rgba(255,140,60,0)']
    ])
    const snowDotTex = makeRadialTexture(32, [
      [0, 'rgba(255,255,255,1)'],
      [0.55, 'rgba(255,255,255,0.6)'],
      [1, 'rgba(255,255,255,0)']
    ])
    const blobTex = makeRadialTexture(128, [
      [0, 'rgba(255,255,255,0.8)'],
      [0.5, 'rgba(255,255,255,0.28)'],
      [1, 'rgba(255,255,255,0)']
    ])
    smokeTex = makeRadialTexture(64, [
      [0, 'rgba(205,215,228,0.6)'],
      [0.55, 'rgba(180,196,214,0.25)'],
      [1, 'rgba(180,196,214,0)']
    ])
    mistTex = makeRadialTexture(128, [
      [0, 'rgba(215,235,250,0.45)'],
      [0.55, 'rgba(190,220,240,0.18)'],
      [1, 'rgba(190,220,240,0)']
    ])
    const moonGlowTex = makeRadialTexture(128, [
      [0, 'rgba(255,255,255,1)'],
      [0.5, 'rgba(220,234,255,0.85)'],
      [0.72, 'rgba(170,200,245,0.24)'],
      [1, 'rgba(150,180,235,0)']
    ])
    const moonDiscTex = makeMoonTexture()
    const haloRingTex = makeHaloTexture()
    texAssets.push(glowTex, snowDotTex, blobTex, smokeTex, mistTex, moonGlowTex, moonDiscTex, haloRingTex)

    // ---- sky dome + stars + moon ----
    skyDomeMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false
    })
    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(520, 32, 16), skyDomeMat)
    skyDome.renderOrder = -10
    skyDome.frustumCulled = false
    scene.add(skyDome)

    {
      const count = 1500
      const pos = new Float32Array(count * 3)
      const col = new Float32Array(count * 3)
      const size = new Float32Array(count)
      const phase = new Float32Array(count)
      const palette = [
        [0.62, 0.78, 1.0],
        [0.82, 0.9, 1.0],
        [1.0, 1.0, 1.0],
        [1.0, 0.9, 0.76],
        [1.0, 0.72, 0.55]
      ]
      const v = new THREE.Vector3()
      for (let i = 0; i < count; i++) {
        v.randomDirection()
        if (v.y < 0.03) { v.y = Math.abs(v.y) * 0.35; v.normalize() }
        v.multiplyScalar(370 + Math.random() * 125)
        pos[i * 3] = v.x
        pos[i * 3 + 1] = v.y
        pos[i * 3 + 2] = v.z
        const c = palette[Math.floor(Math.random() * palette.length)]
        const rare = Math.random() < 0.07
        const b = (0.55 + Math.random() * 0.8) * (rare ? 1.7 : 1)
        col[i * 3] = c[0] * b
        col[i * 3 + 1] = c[1] * b
        col[i * 3 + 2] = c[2] * b
        size[i] = 1.0 + Math.pow(Math.random(), 2.4) * 3.4 + (rare ? 1.2 : 0)
        phase[i] = Math.random() * 10
      }
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
      geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3))
      geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1))
      geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1))
      starSkyMat = new THREE.ShaderMaterial({
        vertexShader: STAR_VERT,
        fragmentShader: STAR_FRAG,
        uniforms: { uTime: { value: 0 }, uPixelRatio: { value: dpr } },
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false
      })
      const points = new THREE.Points(geo, starSkyMat)
      points.frustumCulled = false
      points.renderOrder = -5
      scene.add(points)
    }

    {
      const base = MOON_DIR.clone().multiplyScalar(420)
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({
        map: haloRingTex, color: 0xcfe2ff, transparent: true, opacity: 0.55,
        blending: THREE.AdditiveBlending, depthWrite: false, fog: false
      }))
      halo.position.copy(base).multiplyScalar(1.006)
      halo.scale.setScalar(108)
      halo.renderOrder = 1
      const moonGlow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: moonGlowTex, transparent: true, opacity: 0.82,
        blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
        color: new THREE.Color().setRGB(1.15, 1.32, 1.75)
      }))
      moonGlow.position.copy(base).multiplyScalar(0.999)
      moonGlow.scale.setScalar(46)
      moonGlow.renderOrder = 2
      const moonDisc = new THREE.Sprite(new THREE.SpriteMaterial({
        map: moonDiscTex, transparent: true, depthWrite: false, fog: false
      }))
      moonDisc.position.copy(base)
      moonDisc.scale.setScalar(24)
      moonDisc.renderOrder = 3
      scene.add(halo, moonGlow, moonDisc)
    }

    for (let i = 0; i < 2; i++) {
      const mat = new THREE.SpriteMaterial({
        map: glowTex, color: new THREE.Color().setRGB(1.25, 1.45, 2.0),
        transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false
      })
      const sprite = new THREE.Sprite(mat)
      sprite.visible = false
      scene.add(sprite)
      shootingStars.push({ sprite, mat, life: 0, max: 1, vel: new THREE.Vector3(), active: false })
    }

    // ---- terrain ----
    {
      const snowTex = makeSnowGroundTexture(48)
      texAssets.push(snowTex)
      const geo = new THREE.PlaneGeometry(260, 260, 200, 200)
      geo.rotateX(-Math.PI / 2)
      const pos = geo.attributes.position
      const colors = new Float32Array(pos.count * 3)
      const c = new THREE.Color()
      const snowLow = new THREE.Color(0xb7c9db)
      const snowHigh = new THREE.Color(0xf2f8ff)
      const bedIce = new THREE.Color(0x224966)
      const shoreIce = new THREE.Color(0x98c2dc)
      const rock = new THREE.Color(0x3d4856)
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i)
        const z = pos.getZ(i)
        const h = getGround(x, z)
        pos.setY(i, h)
        if (h < WATER_Y - 0.4) {
          c.copy(bedIce)
        } else if (h < WATER_Y + 0.5) {
          c.copy(shoreIce).lerp(snowLow, sstepJS(WATER_Y - 0.4, WATER_Y + 0.5, h))
        } else {
          c.copy(snowLow).lerp(snowHigh, THREE.MathUtils.clamp((h + 1.5) / 17, 0, 1))
          const n = Math.sin(x * 0.31 + 1.7) * Math.cos(z * 0.27 - 0.8) + Math.sin(x * 0.13 - z * 0.17) * 0.5
          if (n > 0.66 && h > 5.5) c.lerp(rock, THREE.MathUtils.clamp((n - 0.66) * 2.8, 0, 0.8))
          c.offsetHSL(0, 0, (Math.sin(x * 1.3 + z * 1.1) * 0.5 + 0.5) * 0.03 - 0.015)
        }
        colors[i * 3] = c.r
        colors[i * 3 + 1] = c.g
        colors[i * 3 + 2] = c.b
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
      geo.computeVertexNormals()
      const terrain = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
        vertexColors: true, roughness: 0.92, metalness: 0.02,
        map: snowTex, bumpMap: snowTex, bumpScale: 0.035
      }))
      terrain.receiveShadow = true
      scene.add(terrain)
    }

    // ---- fjord water ----
    waterMat = new THREE.ShaderMaterial({
      vertexShader: WATER_VERT,
      fragmentShader: WATER_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uDeep: { value: new THREE.Color(0x040f18) },
        uMoonDir: { value: MOON_DIR },
        uAuroraDir: { value: new THREE.Vector3(0, 0.34, -1).normalize() }
      },
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false
    })
    {
      // planar mirror just under the wave troughs: reflects the moon, aurora curtains and ice camp
      const mirror = new Reflector(new THREE.PlaneGeometry(190, 200), {
        clipBias: 0.003,
        textureWidth: 1024,
        textureHeight: 1024,
        color: 0xaec8e2
      })
      mirror.rotation.x = -Math.PI / 2
      mirror.position.set(0, WATER_Y - 0.34, 24)
      scene.add(mirror)
      waterReflector = mirror

      const geo = new THREE.PlaneGeometry(190, 200, 58, 70)
      geo.rotateX(-Math.PI / 2)
      const water = new THREE.Mesh(geo, waterMat)
      water.position.set(0, WATER_Y, 24)
      water.layers.set(1) // ripple overlay only on the main camera, never in the mirror pass
      scene.add(water)
      camera.layers.enable(1)
      mirror.getReflectionCamera(camera).layers.set(0)
    }

    // ---- pack-ice sheets on both sides of the open lead ----
    {
      const packTex = makePackIceTexture()
      texAssets.push(packTex)
      const packMat = new THREE.MeshStandardMaterial({
        map: packTex, bumpMap: packTex, bumpScale: 0.03,
        color: 0xc8dbe8, roughness: 0.52, metalness: 0.04,
        emissive: 0x06131f, emissiveIntensity: 0.2, side: THREE.DoubleSide
      })
      for (const side of [1, -1]) {
        const steps = 112
        const pos = []
        const uv = []
        const idx = []
        for (let i = 0; i <= steps; i++) {
          const z = FJORD_MIN_Z + (i / steps) * (FJORD_MAX_Z - FJORD_MIN_Z)
          const cx = fjordCenterX(z)
          const edgeX = cx + side * (leadHalfWidth(z) + Math.sin(z * 0.62 + side) * 0.35 + Math.sin(z * 0.21) * 0.55)
          const maxD = fjordHalfWidth(z) + 14
          let d = 0.9
          for (; d < maxD; d += 0.4) {
            if (getHeight(edgeX + side * d, z) > WATER_Y + 0.02) break
          }
          const shoreX = edgeX + side * (d + 0.4)
          pos.push(edgeX, WATER_Y + 0.045 + Math.sin(z * 0.7 + side) * 0.025, z, shoreX, WATER_Y + 0.05, z)
          const w = Math.max(0.3, Math.abs(shoreX - edgeX))
          uv.push(0, z * 0.055, w * 0.09, z * 0.055)
          if (i < steps) {
            const a = i * 2, b = a + 1, cc = a + 2, dd = a + 3
            if (side > 0) idx.push(a, cc, b, b, cc, dd)
            else idx.push(a, b, cc, b, dd, cc)
          }
        }
        const geo = new THREE.BufferGeometry()
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
        geo.setIndex(idx)
        geo.computeVertexNormals()
        const sheet = new THREE.Mesh(geo, packMat)
        sheet.receiveShadow = true
        scene.add(sheet)
      }
    }

    // ---- drifting brash ice chunks along the lead edges ----
    {
      const packTex = makePackIceTexture()
      texAssets.push(packTex)
      const mat = new THREE.MeshStandardMaterial({ map: packTex, color: 0xedf6fc, roughness: 0.45, flatShading: true })
      const geo = new THREE.CylinderGeometry(1, 1.04, 0.34, 7)
      const N = 56
      floeIM = new THREE.InstancedMesh(geo, mat, N)
      floeDummy = new THREE.Object3D()
      let placed = 0
      for (let i = 0; i < N; i++) {
        const z = FJORD_MIN_Z + 3 + Math.random() * (FJORD_MAX_Z - FJORD_MIN_Z - 6)
        const side = Math.random() < 0.5 ? 1 : -1
        const off = leadHalfWidth(z) - 0.25 + Math.random() * 1.7
        const x = fjordCenterX(z) + side * off
        const s = 0.45 + Math.pow(Math.random(), 1.4) * 1.35
        const sx = s * (0.78 + Math.random() * 0.55)
        const sy = 0.75 + Math.random() * 0.55
        const sz = s * (0.82 + Math.random() * 0.4)
        const rot = Math.random() * Math.PI * 2
        floatingIce.push({ x, z, baseX: x, sx, sy, sz, rot, phase: Math.random() * Math.PI * 2 })
        floeDummy.position.set(x, floeBaseY + (Math.random() - 0.5) * 0.04, z)
        floeDummy.rotation.set(0, rot, 0)
        floeDummy.scale.set(sx, sy, sz)
        floeDummy.updateMatrix()
        floeIM.setMatrixAt(placed++, floeDummy.matrix)
      }
      floeIM.count = placed
      floeIM.instanceMatrix.needsUpdate = true
      scene.add(floeIM)
    }

    // ---- seal floe (a flat pan of ice near camp) ----
    {
      const packTex = makePackIceTexture()
      texAssets.push(packTex)
      const floeMat = new THREE.MeshStandardMaterial({
        map: packTex, bumpMap: packTex, bumpScale: 0.03,
        color: 0xe9f4fb, roughness: 0.42, flatShading: true
      })
      sealFloeGroup = new THREE.Group()
      sealFloeGroup.position.set(14.8, sealFloeBaseY, 18.2)
      const base = new THREE.Mesh(new THREE.CylinderGeometry(4.1, 4.7, 0.56, 15), floeMat)
      base.castShadow = true
      base.receiveShadow = true
      sealFloeGroup.add(base)
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(3.75, 3.95, 0.14, 18), new THREE.MeshStandardMaterial({
        color: 0xf0f7fd, roughness: 0.88
      }))
      cap.position.y = 0.33
      cap.receiveShadow = true
      sealFloeGroup.add(cap)
      scene.add(sealFloeGroup)
      const sealLight = new THREE.PointLight(0xa9d8ff, 10, 20, 2)
      sealLight.position.set(16.6, sealFloeBaseY + 3.4, 21.0)
      scene.add(sealLight)
    }

    // ---- icebergs ----
    {
      const iceTex = makeIceTexture()
      texAssets.push(iceTex)
      const iceMat = new THREE.MeshPhysicalMaterial({
        map: iceTex, color: 0xd6eefb, roughness: 0.22, metalness: 0,
        transparent: true, opacity: 0.92,
        clearcoat: 0.65, clearcoatRoughness: 0.28,
        emissive: 0x1b4d6c, emissiveIntensity: 0.34, flatShading: true
      })
      const ghostMat = new THREE.MeshBasicMaterial({
        color: 0x2a6a9a, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide
      })
      const defs = [
        [-13.5, -12, 3.3], [-14.8, -33, 2.9], [11.2, 2.0, 2.4],
        [14.2, 31.8, 2.3], [12.8, 47.5, 2.8], [-3.6, 25.5, 2.3], [9.0, 68.0, 2.6]
      ]
      for (const [x, z, size] of defs) {
        const geo = new THREE.IcosahedronGeometry(size, 2)
        const p = geo.attributes.position
        for (let j = 0; j < p.count; j++) {
          const px = p.getX(j), py = p.getY(j), pz = p.getZ(j)
          const s = 1 + 0.26 * Math.sin(px * 0.9 + py * 1.3) * Math.cos(pz * 1.1) + 0.12 * Math.sin(py * 2.1 + px * 0.5)
          p.setXYZ(j, px * s, py * s * 0.78, pz * s)
        }
        geo.computeVertexNormals()
        const ice = new THREE.Mesh(geo, iceMat)
        ice.position.set(x, WATER_Y + size * 0.3, z)
        ice.rotation.set(Math.random() * 0.35, Math.random() * Math.PI, Math.random() * 0.35)
        ice.castShadow = true
        scene.add(ice)
        const ghost = new THREE.Mesh(geo, ghostMat)
        ghost.scale.set(1.3, -1.25, 1.3)
        const H = size * 0.78
        ghost.position.set(x, WATER_Y + 0.05 - 1.25 * H, z)
        ghost.rotation.copy(ice.rotation)
        scene.add(ghost)
        icebergs.push({
          mesh: ice, ghost, baseY: ice.position.y, ghostBaseY: ghost.position.y,
          phase: Math.random() * Math.PI * 2, bobAmp: 0.12 + Math.random() * 0.2,
          rotSp: (Math.random() - 0.5) * 0.045
        })
      }
    }

    // ---- glacier arch (hero landmark at the head of the fjord) ----
    {
      const glacierTex = makeGlacierTexture()
      const caveTex = makeCaveTexture()
      texAssets.push(glacierTex, caveTex)
      const iceMat = new THREE.MeshPhysicalMaterial({
        map: glacierTex, bumpMap: glacierTex, bumpScale: 0.045,
        color: 0xa9e0f5, roughness: 0.17, metalness: 0.02,
        clearcoat: 0.8, clearcoatRoughness: 0.2,
        transparent: true, opacity: 0.94,
        emissive: 0x8fd2ee, emissiveMap: glacierTex, emissiveIntensity: 0.85
      })
      const iceDeepMat = new THREE.MeshPhysicalMaterial({
        color: 0x5aa9cc, roughness: 0.28, metalness: 0.02,
        transparent: true, opacity: 0.93, clearcoat: 0.6,
        emissive: 0x276f92, emissiveIntensity: 0.55, flatShading: true
      })
      const icicleMat = new THREE.MeshPhysicalMaterial({
        color: 0xcdf4ff, roughness: 0.08, metalness: 0,
        transparent: true, opacity: 0.84, clearcoat: 1,
        emissive: 0x1a5c7a, emissiveIntensity: 0.62
      })
      const caveMat = new THREE.MeshBasicMaterial({
        map: caveTex, color: new THREE.Color().setRGB(1.75, 2.0, 2.25)
      })
      const arch = buildGlacierArch(iceMat, iceDeepMat, icicleMat, caveMat)
      const archX = fjordCenterX(GLACIER_Z)
      arch.group.position.set(archX, WATER_Y, GLACIER_Z)
      scene.add(arch.group)
      caveLight = new THREE.PointLight(0x56e4ff, 24, 36, 2)
      caveLight.position.set(archX, WATER_Y + 4.8, GLACIER_Z - 2.2)
      scene.add(caveLight)
      glacierPose = {
        target: new THREE.Vector3(archX, WATER_Y + 6.2, GLACIER_Z),
        offset: new THREE.Vector3(8.2, 5.2, 34)
      }
    }

    // ---- aurora ribbons ----
    {
      auroraGroup = new THREE.Group()
      const group = auroraGroup
      const makeRibbon = (radius, yBase, hgt, arc, intensity, colors, phase = 0) => {
        const segU = 84
        const segV = 12
        const pos = new Float32Array((segU + 1) * (segV + 1) * 3)
        const uv = new Float32Array((segU + 1) * (segV + 1) * 2)
        const idx = []
        for (let ui = 0; ui <= segU; ui++) {
          const u = ui / segU
          const th = Math.PI + (-arc / 2 + arc * u)
          const R = radius + Math.sin(th * 3.1 + phase) * 7
          for (let vi = 0; vi <= segV; vi++) {
            const v = vi / segV
            const k = ui * (segV + 1) + vi
            pos[k * 3] = Math.sin(th) * R
            pos[k * 3 + 1] = yBase + v * hgt
            pos[k * 3 + 2] = Math.cos(th) * R
            uv[k * 2] = u
            uv[k * 2 + 1] = v
          }
        }
        for (let ui = 0; ui < segU; ui++) {
          for (let vi = 0; vi < segV; vi++) {
            const a = ui * (segV + 1) + vi
            const b = a + segV + 1
            idx.push(a, b, a + 1, b, b + 1, a + 1)
          }
        }
        const geo = new THREE.BufferGeometry()
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
        geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
        geo.setIndex(idx)
        const mat = new THREE.ShaderMaterial({
          vertexShader: AURORA_VERT,
          fragmentShader: AURORA_FRAG,
          uniforms: {
            uTime: { value: 0 },
            uIntensity: { value: intensity },
            uColorA: { value: new THREE.Color().setRGB(...colors[0]) },
            uColorB: { value: new THREE.Color().setRGB(...colors[1]) },
            uColorC: { value: new THREE.Color().setRGB(...colors[2]) }
          },
          transparent: true,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
        auroraMats.push(mat)
        group.add(new THREE.Mesh(geo, mat))
      }
      const green = [0.1, 1.3, 0.52]
      const teal = [0.14, 1.1, 0.92]
      const violet = [0.62, 0.24, 1.18]
      const lime = [0.42, 1.25, 0.4]
      makeRibbon(100, 12, 36, 1.9, 1.05, [green, teal, violet], 0.2)
      makeRibbon(120, 16, 50, 2.4, 0.95, [teal, green, violet], 1.1)
      makeRibbon(142, 21, 62, 2.9, 0.82, [lime, teal, violet], 2.2)
      makeRibbon(168, 28, 74, 3.3, 0.64, [violet, teal, [0.18, 0.32, 0.95]], 0.7)
      makeRibbon(84, 9, 27, 1.5, 0.7, [lime, green, teal], 1.8)
      scene.add(group)
    }


    // ---- camp structures ----
    const cabinPad = buildingPads.find((p) => p.name === 'cabin')
    const domePad = buildingPads.find((p) => p.name === 'dome')
    const firePad = buildingPads.find((p) => p.name === 'fire')
    const iglooPad = buildingPads.find((p) => p.name === 'igloo')
    const tentPad = buildingPads.find((p) => p.name === 'tent')
    const snowPad = buildingPads.find((p) => p.name === 'snowmobile')
    const mastPad = buildingPads.find((p) => p.name === 'mast')

    const woodTex = makeWoodTexture()
    const iglooTex = makeIglooTexture()
    const tentTex = makeTentTexture()
    const logTex = makeLogCabinTexture()
    const windowTex = makeWindowGlowTexture()
    const packPieceTex = makePackIceTexture()
    texAssets.push(woodTex, iglooTex, tentTex, logTex, windowTex, packPieceTex)

    const woodMat = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.86 })
    const roofMat = new THREE.MeshStandardMaterial({ map: woodTex, color: 0x5c4130, roughness: 0.85 })
    const logMat = new THREE.MeshStandardMaterial({ map: logTex, bumpMap: logTex, bumpScale: 0.03, roughness: 0.82 })
    const logEndMat = new THREE.MeshStandardMaterial({ map: woodTex, color: 0xc39666, roughness: 0.85 })
    const snowMat = new THREE.MeshStandardMaterial({ color: 0xeef6fd, roughness: 0.88, metalness: 0.02 })
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x56616e, roughness: 0.95, flatShading: true })
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x687684, roughness: 0.35, metalness: 0.75 })
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1c2229, roughness: 0.7, metalness: 0.2 })
    const windowMat = new THREE.MeshStandardMaterial({
      map: windowTex, emissiveMap: windowTex, emissive: 0xffffff, emissiveIntensity: 1.35,
      roughness: 0.35, metalness: 0.1
    })
    const cabinDoorMat = new THREE.MeshStandardMaterial({ map: woodTex, color: 0x5a3822, roughness: 0.9 })
    const lanternMat = new THREE.MeshStandardMaterial({ color: 0x3a2410, emissive: 0xffb04a, emissiveIntensity: 2.2, roughness: 0.4 })
    const paintMat = new THREE.MeshStandardMaterial({ color: 0xb5462c, roughness: 0.42, metalness: 0.35 })
    const headlightMat = new THREE.MeshStandardMaterial({ color: 0x2a2414, emissive: 0xfff0c2, emissiveIntensity: 3.4 })
    const cabinIcicleMat = new THREE.MeshPhysicalMaterial({
      color: 0xcdf4ff, roughness: 0.08, metalness: 0,
      transparent: true, opacity: 0.84, clearcoat: 1,
      emissive: 0x1a5c7a, emissiveIntensity: 0.55
    })

    cabin = buildCabin({
      log: logMat, logEnd: logEndMat, roof: roofMat, snow: snowMat, stone: stoneMat,
      window: windowMat, door: cabinDoorMat, ice: cabinIcicleMat, metal: metalMat, lantern: lanternMat
    })
    cabin.group.position.set(cabinPad.x, cabinPad.h - 0.06, cabinPad.z)
    cabin.group.rotation.y = -1.15
    scene.add(cabin.group)

    for (let i = 0; i < 5; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({
        map: smokeTex, transparent: true, opacity: 0.24, depthWrite: false, color: 0x9aa7b4
      }))
      sp.position.copy(cabin.chimneyTop)
      cabin.group.add(sp)
      smokes.push({
        sprite: sp, base: cabin.chimneyTop.clone(), phase: i / 5, rise: 3.4,
        driftX: 1.15, driftZ: 0.55, startScale: 0.6, grow: 2.7, maxOp: 0.25
      })
    }

    const domeGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0x9ad4ff, transparent: true, opacity: 0.22, roughness: 0.08, metalness: 0.15,
      clearcoat: 1, clearcoatRoughness: 0.12, emissive: 0x123a4c, emissiveIntensity: 0.55,
      side: THREE.DoubleSide, depthWrite: false
    })
    dome = buildDome({
      panel: new THREE.MeshStandardMaterial({ color: 0x52616d, roughness: 0.5, metalness: 0.42 }),
      metal: metalMat, glass: domeGlassMat, window: windowMat, door: cabinDoorMat
    })
    dome.group.position.set(domePad.x, domePad.h - 0.12, domePad.z)
    dome.group.rotation.y = -1.75
    scene.add(dome.group)

    const iglooGroup = buildIgloo(new THREE.MeshStandardMaterial({ map: iglooTex, roughness: 0.6 }), darkMat)
    iglooGroup.position.set(iglooPad.x, iglooPad.h - 0.1, iglooPad.z)
    iglooGroup.rotation.y = -Math.PI / 2 + 0.2
    iglooGroup.scale.setScalar(1.18)
    const iglooDoorGlow = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.34, 0.1), lanternMat)
    iglooDoorGlow.position.set(0, 0.4, 2.4)
    iglooGroup.add(iglooDoorGlow)
    const iglooHalo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: new THREE.Color().setRGB(1.3, 0.75, 0.35), transparent: true, opacity: 0.42,

      blending: THREE.AdditiveBlending, depthWrite: false
    }))
    iglooHalo.position.set(0, 0.46, 2.7)
    iglooHalo.scale.setScalar(1.7)
    iglooGroup.add(iglooHalo)
    lanternHalos.push({ mat: iglooHalo.material, phase: 1.4, base: 0.42, speed: 3.2 })
    scene.add(iglooGroup)

    const tent = buildTent(new THREE.MeshStandardMaterial({ map: tentTex, color: 0xd97a3d, roughness: 0.85 }), darkMat)
    tent.position.set(tentPad.x, tentPad.h - 0.06, tentPad.z)
    tent.rotation.y = -1.45
    scene.add(tent)

    const snowmobile = buildSnowmobile({
      paint: paintMat, dark: darkMat, metal: metalMat, glass: domeGlassMat, headlight: headlightMat
    })
    snowmobile.position.set(snowPad.x, snowPad.h - 0.05, snowPad.z)
    snowmobile.rotation.y = 0.65
    scene.add(snowmobile)

    // sled with cargo
    {
      const sled = buildSled(roofMat)
      sled.position.set(23.2, getGround(23.2, 23.5), 23.5)
      sled.rotation.y = -0.55
      const crateA = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.46, 0.55), woodMat)
      crateA.position.set(-0.35, 0.48, 0)
      crateA.rotation.y = 0.2
      crateA.castShadow = true
      sled.add(crateA)
      const crateB = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.36, 0.46), paintMat)
      crateB.position.set(0.35, 0.45, 0.05)
      crateB.rotation.y = -0.15
      crateB.castShadow = true
      sled.add(crateB)
      scene.add(sled)
    }

    // campfire with log seats and a cooking tripod
    {
      const fx = firePad.x, fy = firePad.h, fz = firePad.z
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + 0.2
        const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.14 + (i % 3) * 0.03, 0), stoneMat)
        st.position.set(fx + Math.cos(a) * 0.46, fy + 0.08, fz + Math.sin(a) * 0.46)
        st.castShadow = true
        scene.add(st)
      }
      for (let i = 0; i < 4; i++) {
        const log = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.78, 6), woodMat)
        log.rotation.z = Math.PI / 2
        log.rotation.y = (i / 4) * Math.PI + 0.3
        log.position.set(fx, fy + 0.11, fz)
        scene.add(log)
      }
      for (const a of [0.6, 2.45, 4.25]) {
        const bench = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.3, 0.44), woodMat)
        bench.position.set(fx + Math.cos(a) * 2.15, fy + 0.2, fz + Math.sin(a) * 2.15)
        bench.rotation.y = -(a + Math.PI / 2)
        bench.castShadow = true
        bench.receiveShadow = true
        scene.add(bench)
      }
      // cooking tripod + pot
      const UP = new THREE.Vector3(0, 1, 0)
      for (let k = 0; k < 3; k++) {
        const a = k * (Math.PI * 2 / 3) + 0.3
        const foot = new THREE.Vector3(fx + Math.cos(a) * 0.82, fy, fz + Math.sin(a) * 0.82)
        const apex = new THREE.Vector3(fx, fy + 1.35, fz)
        const dir = apex.clone().sub(foot)
        const len = dir.length()
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, len, 6), metalMat)
        rod.position.copy(foot).add(apex).multiplyScalar(0.5)
        rod.quaternion.setFromUnitVectors(UP, dir.normalize())
        scene.add(rod)
      }
      const pot = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 10), darkMat)
      pot.scale.set(1, 0.78, 1)
      pot.position.set(fx, fy + 0.98, fz)
      scene.add(pot)
      const potHandle = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.02, 6, 14, Math.PI), metalMat)
      potHandle.position.set(fx, fy + 1.16, fz)
      scene.add(potHandle)

      const flameGeo = new THREE.ConeGeometry(0.11, 0.42, 6)
      flameGeo.translate(0, 0.21, 0)
      const flameCols = [
        new THREE.Color().setRGB(2.4, 1.12, 0.24),
        new THREE.Color().setRGB(1.95, 0.52, 0.12),
        new THREE.Color().setRGB(1.5, 0.78, 0.32),
        new THREE.Color().setRGB(2.1, 0.85, 0.2)
      ]
      for (let i = 0; i < 4; i++) {
        const fmat = new THREE.MeshBasicMaterial({
          color: flameCols[i], transparent: true, opacity: 0.86,
          blending: THREE.AdditiveBlending, depthWrite: false
        })
        const f = new THREE.Mesh(flameGeo, fmat)
        f.position.set(fx + (Math.random() - 0.5) * 0.18, fy + 0.12, fz + (Math.random() - 0.5) * 0.18)
        scene.add(f)
        flames.push(f)
      }
      fireLight = new THREE.PointLight(0xff7a33, 14, 28, 2)
      fireLight.position.set(fx, fy + 0.95, fz)
      scene.add(fireLight)
      for (let i = 0; i < 4; i++) {
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, transparent: true, opacity: 0.25, depthWrite: false }))
        sp.position.set(fx, fy + 1.25, fz)
        scene.add(sp)
        smokes.push({
          sprite: sp, base: new THREE.Vector3(fx, fy + 1.25, fz), phase: i / 4, rise: 4.4,
          driftX: 1.0, driftZ: 0.35, startScale: 0.5, grow: 2.5, maxOp: 0.26
        })
      }
    }

    // lantern posts along the shore path
    LANTERN_POSTS.forEach((p, i) => {
      const post = makeLanternPost(woodMat, metalMat, lanternMat, glowTex, 2.7 + (i % 2) * 0.25)
      post.group.position.set(p.x, getGround(p.x, p.z) - 0.02, p.z)
      post.group.rotation.y = -0.85 + i * 0.55
      scene.add(post.group)
      lanternHalos.push({ mat: post.halo.material, phase: i * 1.9, base: 0.55, speed: 4.6 })
    })

    // radio mast with dishes + rotating anemometer
    radar = buildRadioMast(metalMat, darkMat, new THREE.MeshStandardMaterial({
      color: 0x3a0d0b, emissive: 0xff3322, emissiveIntensity: 2.4
    }))
    radar.group.position.set(mastPad.x, mastPad.h - 0.04, mastPad.z)
    radar.group.rotation.y = 0.5
    scene.add(radar.group)
    radarBeaconMat = radar.beacon.material

    // ---- camp props: crates, barrels, firewood ----
    {
      const crateGeo = new THREE.BoxGeometry(0.78, 0.72, 0.78)
      const crateMat = new THREE.MeshStandardMaterial({ map: woodTex, color: 0xb08a5e, roughness: 0.85 })
      const cratePos = [
        [cabinPad.x + 2.5, cabinPad.z + 3.7, 0.9, 0.2], [cabinPad.x + 3.0, cabinPad.z + 2.9, 0.7, 0.6],
        [domePad.x - 4.5, domePad.z + 2.5, 0.8, 0.1], [domePad.x - 4.2, domePad.z + 3.3, 0.55, 0.5],
        [tentPad.x + 2.1, tentPad.z + 0.6, 0.75, 0.3], [tentPad.x - 1.9, tentPad.z + 1.3, 0.65, 0.8],
        [snowPad.x + 2.1, snowPad.z - 0.4, 0.7, 0.4], [iglooPad.x + 3.2, iglooPad.z - 1.3, 0.85, 0.2],
        [snowPad.x + 2.3, snowPad.z + 1.4, 0.65, 1.0], [cabinPad.x - 3.9, cabinPad.z - 2.7, 0.8, 0.5],
        [domePad.x + 3.7, domePad.z - 2.2, 0.75, 0.9], [iglooPad.x - 3.2, iglooPad.z + 2.2, 0.7, 0.3]
      ]
      const crates = new THREE.InstancedMesh(crateGeo, crateMat, cratePos.length)
      const dum = new THREE.Object3D()
      cratePos.forEach(([x, z, sc, ry], i) => {
        dum.position.set(x, getGround(x, z) + 0.36 * sc, z)
        dum.rotation.set(0, ry, 0)
        dum.scale.setScalar(sc)
        dum.updateMatrix()
        crates.setMatrixAt(i, dum.matrix)
      })
      crates.instanceMatrix.needsUpdate = true
      crates.castShadow = true
      crates.receiveShadow = true
      scene.add(crates)

      const barrelMat = new THREE.MeshStandardMaterial({ color: 0x8a3c2e, roughness: 0.45, metalness: 0.45 })
      const barrelPos = [
        [cabinPad.x + 4.4, cabinPad.z - 0.2], [cabinPad.x + 4.7, cabinPad.z + 0.7],
        [domePad.x - 5.0, domePad.z - 0.4], [domePad.x - 5.2, domePad.z - 1.2],
        [snowPad.x + 1.2, snowPad.z + 1.9], [tentPad.x + 2.4, tentPad.z - 1.0]
      ]
      const barrels = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.3, 0.32, 0.86, 12), barrelMat, barrelPos.length)
      barrelPos.forEach(([x, z], i) => {
        dum.position.set(x, getGround(x, z) + 0.43, z)
        dum.rotation.set(0, i * 1.1, 0)
        dum.scale.set(1, 1, 1)
        dum.updateMatrix()
        barrels.setMatrixAt(i, dum.matrix)
      })
      barrels.instanceMatrix.needsUpdate = true
      barrels.castShadow = true
      scene.add(barrels)

      // firewood stacked against the cabin side wall (cabin local space)
      const logGeo = new THREE.CylinderGeometry(0.1, 0.11, 0.9, 7)
      logGeo.rotateZ(Math.PI / 2)
      const pile = new THREE.InstancedMesh(logGeo, logEndMat, 20)
      let pi = 0
      for (let row = 0; row < 4; row++) {
        for (let col = 0; col < 5; col++) {
          dum.position.set(4.0 + (row % 2) * 0.1, 0.17 + row * 0.19, -2.15 + col * 0.23)
          dum.rotation.set(0, 0.04 * (col - 2), 0)
          dum.scale.set(1, 1, 1)
          dum.updateMatrix()
          pile.setMatrixAt(pi++, dum.matrix)
        }
      }
      pile.instanceMatrix.needsUpdate = true
      pile.castShadow = true
      cabin.group.add(pile)
    }

    // ---- terrain sampling helpers used by wandering animals ----
    function findLandSpot(placed, minDist, xMin = -82, xMax = 92, zMin = -36, zMax = 84) {
      for (let attempt = 0; attempt < 420; attempt++) {
        const z = zMin + Math.random() * (zMax - zMin)
        const side = Math.random() < 0.5 ? -1 : 1
        const x = fjordCenterX(z) + side * (fjordHalfWidth(z) + 4 + Math.random() * 22)
        if (x < xMin || x > xMax) continue
        const h = getGround(x, z)
        if (h < SAFE_H + 0.6 || h > 11) continue
        if (inFjord(x, z, 4) || inBuildingPad(x, z, 2.4)) continue
        if (occupiedSpots.some((q) => Math.hypot(q.x - x, q.z - z) < 7)) continue
        if (placed.some((q) => Math.hypot(q.x - x, q.z - z) < minDist)) continue
        return { x, z, h }
      }
      const z = 44
      const x = fjordCenterX(z) + fjordHalfWidth(z) + 12
      return { x, z, h: getGround(x, z) }
    }

    function findNearLand(bx, bz, dMin, dMax) {
      for (let attempt = 0; attempt < 120; attempt++) {
        const a = Math.random() * Math.PI * 2
        const d = dMin + Math.random() * (dMax - dMin)
        const x = bx + Math.cos(a) * d
        const z = bz + Math.sin(a) * d
        const h = getGround(x, z)
        if (h < SAFE_H + 0.5 || h > 10 || inFjord(x, z, 4) || inBuildingPad(x, z, 2)) continue
        return { x, z, h }
      }
      return null
    }

    function pickDryTarget(a, spread = 44) {
      const side = Math.sign(a.pos.x - fjordCenterX(a.pos.z)) || 1
      for (let attempt = 0; attempt < 80; attempt++) {
        const z = THREE.MathUtils.clamp(a.pos.z + (Math.random() - 0.5) * spread, -36, 86)
        const x = fjordCenterX(z) + side * (fjordHalfWidth(z) + 4.5 + Math.random() * 26)
        const h = getGround(x, z)
        if (h < SAFE_H + 0.5 || h > 12) continue
        if (inBuildingPad(x, z, 1.5) || inFjord(x, z, 3.5)) continue
        a.target.set(x, h, z)
        return
      }
      a.target.copy(a.pos)
    }

    function stepToward(a, delta, speed, minH) {
      const dx = a.target.x - a.pos.x
      const dz = a.target.z - a.pos.z
      const dist = Math.hypot(dx, dz)
      if (dist < 1.4) return false
      let dirX = dx / dist
      let dirZ = dz / dist
      for (const p of buildingPads) {
        const avoid = p.inner + 1.8
        const ex = a.pos.x - p.x
        const ez = a.pos.z - p.z
        const ed = Math.hypot(ex, ez)
        if (ed < avoid) {
          const ux = ed > 0.0001 ? ex / ed : 1
          const uz = ed > 0.0001 ? ez / ed : 0
          let tx = -uz
          let tz = ux
          if (tx * dx + tz * dz < 0) { tx = -tx; tz = -tz }
          const closeness = (1 - Math.min(1, ed / avoid)) * 2.3
          dirX += (tx * 0.85 + ux * 0.55) * closeness
          dirZ += (tz * 0.85 + uz * 0.55) * closeness
        }
      }
      const dl = Math.hypot(dirX, dirZ) || 1
      dirX /= dl
      dirZ /= dl
      let nx = a.pos.x + dirX * speed * delta
      let nz = a.pos.z + dirZ * speed * delta
      for (const p of buildingPads) {
        const ex = nx - p.x
        const ez = nz - p.z
        const ed = Math.hypot(ex, ez)
        if (ed < p.inner) {
          const ux = ed > 0.0001 ? ex / ed : 1
          const uz = ed > 0.0001 ? ez / ed : 0
          nx = p.x + ux * p.inner
          nz = p.z + uz * p.inner
        }
      }
      const nh = getGround(nx, nz)
      if (a.pos.y >= minH && (nh < minH || inFjord(nx, nz, 1.2))) return false
      a.pos.set(nx, nh, nz)
      return true
    }

    // ---- snowy pines (branchy merged geometry, instanced) ----
    {
      const wood = new THREE.MeshStandardMaterial({ color: 0x342b23, roughness: 0.95 })
      const needles = new THREE.MeshStandardMaterial({ color: 0x193c30, roughness: 0.85, flatShading: true })
      const snow = new THREE.MeshStandardMaterial({ color: 0xf0f6fc, roughness: 0.9, flatShading: true })
      const total = 324
      const perVariant = Math.ceil(total / 3)
      const variants = [0, 1, 2].map((v) => {
        const vg = buildPineGeos(makeSeededRand(9100 + v * 911))
        return {
          vUsed: 0,
          wood: new THREE.InstancedMesh(vg.wood, wood, perVariant),
          needles: new THREE.InstancedMesh(vg.needles, needles, perVariant),
          snow: new THREE.InstancedMesh(vg.snow, snow, perVariant)
        }
      })
      const dum = new THREE.Object3D()
      let placed = 0
      const placeTree = (x, z, h, s) => {
        const m = variants[placed % 3]
        const k = m.vUsed
        if (k >= perVariant) return
        m.vUsed++
        dum.position.set(x, h + 0.02, z)
        dum.rotation.set(0, Math.random() * Math.PI * 2, 0)
        dum.scale.setScalar(s)
        dum.updateMatrix()
        for (const im of [m.wood, m.needles, m.snow]) im.setMatrixAt(k, dum.matrix)
        placed++
      }
      let attempts = 0
      while (placed < 296 && attempts < 4600) {
        attempts++
        const x = (Math.random() - 0.5) * 200
        const z = -86 + Math.random() * 192
        const h = getHeight(x, z)
        if (inFjord(x, z, 4) || h < 1.1 || h > 13.5) continue
        if (inBuildingPad(x, z, 2.6)) continue
        if (x > 16 && x < 47 && z > -5 && z < 38) continue
        if (Math.abs(x - fjordCenterX(GLACIER_Z)) < 22 && z < -32) continue
        placeTree(x, z, h, 0.52 + Math.random() * 0.85)
      }
      const heroSpots = []
      attempts = 0
      while (placed < total && attempts < 1200) {
        attempts++
        const side = Math.random() < 0.5 ? -1 : 1
        const z = -34 + Math.random() * 112
        const x = fjordCenterX(z) + side * (fjordHalfWidth(z) + 5 + Math.random() * 24)
        const h = getHeight(x, z)
        if (h < 1.3 || h > 11.5 || inFjord(x, z, 4) || inBuildingPad(x, z, 3.2)) continue
        if (x > 14 && x < 48 && z > -8 && z < 40) continue
        if (heroSpots.some((p) => Math.hypot(p.x - x, p.z - z) < 12)) continue
        heroSpots.push({ x, z })
        placeTree(x, z, h, 1.55 + Math.random() * 0.95)
      }
      for (const m of variants) {
        for (const im of [m.wood, m.needles, m.snow]) {
          im.count = m.vUsed
          im.instanceMatrix.needsUpdate = true
          im.castShadow = true
        }
        scene.add(m.wood, m.needles, m.snow)
      }
    }

    // ---- rocks (with snow caps) + snow drifts ----
    {
      const dum = new THREE.Object3D()
      const rockGeo = new THREE.DodecahedronGeometry(1, 0)
      const rockMat = new THREE.MeshStandardMaterial({ color: 0x48535f, roughness: 0.95, flatShading: true })
      const capMat = new THREE.MeshStandardMaterial({ color: 0xeef4fa, roughness: 0.9, flatShading: true })
      const rocks = new THREE.InstancedMesh(rockGeo, rockMat, 56)
      const caps = new THREE.InstancedMesh(rockGeo, capMat, 56)
      let placed = 0
      let attempts = 0
      while (placed < 56 && attempts < 700) {
        attempts++
        const z = -40 + Math.random() * 132
        const side = Math.random() < 0.5 ? -1 : 1
        const x = fjordCenterX(z) + side * (fjordHalfWidth(z) + 1.5 + Math.random() * 35)
        const h = getGround(x, z)
        if (h < 0.4 || inBuildingPad(x, z, 1.5) || (x > 15 && x < 46 && z > -5 && z < 38)) continue
        const sx = 0.5 + Math.random() * 1.4
        const sy = 0.4 + Math.random() * 0.9
        const sz = 0.5 + Math.random() * 1.4
        dum.position.set(x, h + sy * 0.32, z)
        dum.rotation.set(Math.random(), Math.random() * Math.PI, Math.random())
        dum.scale.set(sx, sy, sz)
        dum.updateMatrix()
        rocks.setMatrixAt(placed, dum.matrix)
        dum.position.set(x, h + sy * 0.68, z)
        dum.scale.set(sx * 0.72, sy * 0.4, sz * 0.72)
        dum.updateMatrix()
        caps.setMatrixAt(placed, dum.matrix)
        placed++
      }
      rocks.count = placed
      caps.count = placed
      rocks.instanceMatrix.needsUpdate = true
      caps.instanceMatrix.needsUpdate = true
      rocks.castShadow = true
      scene.add(rocks, caps)

      const N = 32
      const dGeo = new THREE.SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2)
      const drifts = new THREE.InstancedMesh(dGeo, snowMat, N)
      let dPlaced = 0
      for (let a = 0; dPlaced < N && a < N * 16; a++) {
        const z = -34 + Math.random() * 118
        const side = Math.random() < 0.5 ? -1 : 1
        const x = fjordCenterX(z) + side * (fjordHalfWidth(z) + 2.5 + Math.random() * 26)
        const h = getGround(x, z)
        if (h < 0.3 || h > 10 || inBuildingPad(x, z, 1.0)) continue
        dum.position.set(x, h - 0.06, z)
        dum.rotation.set(0, 0.7 + (Math.random() - 0.5) * 0.8, 0)
        dum.scale.set(2.2 + Math.random() * 3.2, 0.3 + Math.random() * 0.45, 1.0 + Math.random() * 1.6)
        dum.updateMatrix()
        drifts.setMatrixAt(dPlaced++, dum.matrix)
      }
      drifts.count = dPlaced
      drifts.instanceMatrix.needsUpdate = true
      drifts.receiveShadow = true
      scene.add(drifts)
    }

    // ---- wildlife ----
    {
      const bearFurTex = makeBearFurTexture()
      const foxFurTex = makeFurTexture('#e9e4d8', 'rgba(150,140,125,0.32)', 'rgba(255,255,255,0.4)')
      const reinFurTex = makeReindeerCoatTexture()
      const owlFurTex = makeFurTexture('#e8e3d8', 'rgba(86,76,66,0.48)', 'rgba(255,255,255,0.45)')
      const sealFurTex = makeFurTexture('#aebbc6', 'rgba(58,72,86,0.38)', 'rgba(232,242,248,0.36)')
      texAssets.push(bearFurTex, foxFurTex, reinFurTex, owlFurTex, sealFurTex)

      const darkMatA = new THREE.MeshStandardMaterial({ color: 0x1d1b19, roughness: 0.6 })
      const antlerMat = new THREE.MeshStandardMaterial({ color: 0x4a3a28, roughness: 0.8 })
      const creamMat = new THREE.MeshStandardMaterial({ color: 0xe8ddc8, roughness: 0.85 })
      const shineMat = new THREE.MeshBasicMaterial({ color: 0xfff6e0 })
      const whiskerMat = new THREE.MeshBasicMaterial({ color: 0xd8e2ea })
      const owlEyeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(1.8, 1.25, 0.2) })
      const owlBeakMat = new THREE.MeshStandardMaterial({ color: 0x3a342c, roughness: 0.6 })

      const bearKit = {
        fur: new THREE.MeshStandardMaterial({ map: bearFurTex, roughness: 0.88 }),
        dark: darkMatA, cream: creamMat, shine: shineMat
      }
      const foxKit = {
        fur: new THREE.MeshStandardMaterial({ map: foxFurTex, roughness: 0.85 }),
        dark: darkMatA
      }
      const reinKit = {
        fur: new THREE.MeshStandardMaterial({ map: reinFurTex, roughness: 0.9 }),
        dark: darkMatA, antler: antlerMat, cream: creamMat, shine: shineMat
      }
      const owlKit = {
        feather: new THREE.MeshStandardMaterial({
          map: owlFurTex, roughness: 0.85, side: THREE.DoubleSide,
          emissive: 0x4a5666, emissiveIntensity: 0.55
        }),
        dark: darkMatA, eye: owlEyeMat, beak: owlBeakMat
      }
      const sealKit = {
        fur: new THREE.MeshStandardMaterial({
          map: sealFurTex, roughness: 0.55, metalness: 0.04,
          emissive: 0x2a3644, emissiveIntensity: 0.4
        }),
        dark: darkMatA, shine: shineMat, whisker: whiskerMat
      }

      const placed = []
      const spawn = (minDist) => {
        const p = findLandSpot(placed, minDist)
        placed.push(p)
        return p
      }

      // polar bears
      for (let i = 0; i < 2; i++) {
        const p = spawn(15)
        const b = makeBear(bearKit)
        b.group.scale.setScalar(1.35 + Math.random() * 0.25)
        b.group.position.set(p.x, p.h, p.z)
        scene.add(b.group)
        bears.push({
          group: b.group, legs: b.legs, body: b.body, head: b.head,
          earL: b.earL, earR: b.earR, tail: b.tail,
          pos: new THREE.Vector3(p.x, p.h, p.z), target: new THREE.Vector3(),
          state: 'idle', idle: 1 + Math.random() * 4, phase: Math.random() * 10,
          seed: Math.random() * Math.PI * 2, earTwitch: 2 + Math.random() * 5, earAmp: 0
        })
      }

      // arctic foxes
      for (let i = 0; i < 6; i++) {
        const p = spawn(11)
        const f = makeFox(foxKit)
        f.group.scale.setScalar(0.62 + Math.random() * 0.2)
        f.group.position.set(p.x, p.h, p.z)
        scene.add(f.group)
        foxes.push({
          group: f.group, legs: f.legs, tail: f.tail,
          pos: new THREE.Vector3(p.x, p.h, p.z), target: new THREE.Vector3(),
          state: 'idle', idle: Math.random() * 3, phase: Math.random() * 10
        })
      }

      // reindeer herds (2 adults + 2 calves each)
      for (let h = 0; h < 2; h++) {
        const hp = spawn(18)
        const herdSpots = [hp, findNearLand(hp.x, hp.z, 3, 6), findNearLand(hp.x, hp.z, 4, 7), findNearLand(hp.x, hp.z, 2, 6)].filter(Boolean)
        for (let i = 0; i < herdSpots.length; i++) {
          const p = herdSpots[i]
          const adult = i < 2
          const r = makeReindeer(adult, reinKit)
          r.group.scale.setScalar(adult ? (i === 0 ? 1.12 : 1.0) : 0.58)
          r.group.position.set(p.x, p.h, p.z)
          scene.add(r.group)
          reindeer.push({
            group: r.group, legs: r.legs, body: r.body, head: r.head,
            earL: r.earL, earR: r.earR, tail: r.tail,
            pos: new THREE.Vector3(p.x, p.h, p.z), target: new THREE.Vector3(),
            state: 'idle', idle: 2 + Math.random() * 5, speed: adult ? 0.9 : 1.1,
            seed: Math.random() * Math.PI * 2, earTwitch: 2 + Math.random() * 5, earAmp: 0
          })
        }
      }

      // perched snowy owls: one on the cabin porch canopy, one on a shore perch
      {
        const owl1 = makeOwl(owlKit, false)
        cabin.group.add(owl1.group)
        owl1.group.position.set(-1.0, 2.94, 3.05)
        owl1.group.rotation.y = -Math.PI / 2 + 0.3
        owl1.group.scale.setScalar(1.25)
        perchedOwls.push({ group: owl1.group, head: owl1.head, tail: owl1.tail, phase: 0.6 })

        const perchX = 21.8, perchZ = 16.4
        const perchY = getGround(perchX, perchZ)
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 2.05, 8), roofMat)
        post.position.set(perchX, perchY + 1.0, perchZ)
        post.castShadow = true
        scene.add(post)
        const cross = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.09, 0.09), roofMat)
        cross.position.set(perchX, perchY + 1.94, perchZ)
        cross.rotation.y = 0.6
        cross.castShadow = true
        scene.add(cross)
        const owl2 = makeOwl(owlKit, false)
        owl2.group.position.set(perchX + 0.18, perchY + 2.01, perchZ - 0.1)
        owl2.group.rotation.y = -Math.PI / 2 - 0.55
        owl2.group.scale.setScalar(1.3)
        scene.add(owl2.group)
        perchedOwls.push({ group: owl2.group, head: owl2.head, tail: owl2.tail, phase: 2.8 })
      }

      // flying snowy owls circling over the fjord and camp
      {
        const specs = [
          { cx: 10, cz: 4, rx: 21, rz: 25, y: 20, speed: 0.16, dir: 1, scale: 1.25, phase: 0 },
          { cx: 6, cz: -4, rx: 26, rz: 30, y: 25, speed: 0.12, dir: -1, scale: 1.35, phase: 2.6 }
        ]
        for (const spec of specs) {
          const owl = makeOwl(owlKit, true)
          owl.group.rotation.y = -Math.PI / 2
          const outer = new THREE.Group()
          outer.add(owl.group)
          outer.scale.setScalar(spec.scale)
          scene.add(outer)
          flyingOwls.push({
            group: outer, wingL: owl.wingL, wingR: owl.wingR, head: owl.head, tail: owl.tail,
            cx: spec.cx, cz: spec.cz, rx: spec.rx, rz: spec.rz, y: spec.y,
            speed: spec.speed, dir: spec.dir, scale: spec.scale, phase: spec.phase
          })
        }
      }

      // seals hauled out on the pan ice near camp
      {
        const sealDefs = [
          { x: 0.3, y: 0.38, z: 0.4, ry: -2.6, s: 1.15, phase: 0.4 },
          { x: -1.5, y: 0.38, z: -0.5, ry: -0.7, s: 0.95, phase: 2.1 },
          { x: 1.2, y: 0.38, z: -1.6, ry: -2.9, s: 0.66, phase: 4.0 }
        ]
        for (const def of sealDefs) {
          const s = makeSeal(sealKit)
          s.group.position.set(def.x, def.y, def.z)
          s.group.rotation.y = def.ry
          s.group.scale.setScalar(def.s)
          sealFloeGroup.add(s.group)
          seals.push({ group: s.group, head: s.head, tail: s.tail, phase: def.phase })
        }
      }

      // orcas cruising the open lead (opaque bodies, water rendered over submerged parts)
      {
        const orcaKit = {
          black: new THREE.MeshStandardMaterial({ color: 0x111923, roughness: 0.3, metalness: 0.14 }),
          white: new THREE.MeshStandardMaterial({ color: 0xe8eef2, roughness: 0.42 }),
          grey: new THREE.MeshStandardMaterial({ color: 0x9eadb8, roughness: 0.45 }),
          eye: new THREE.MeshStandardMaterial({ color: 0x05080c, roughness: 0.3 })
        }
        const orcaDefs = [
          { homeOffset: 44, lane: -0.3, phase: 0, speed: 2.25, scale: 0.92 },
          { homeOffset: 92, lane: 0.35, phase: 2.4, speed: 2.0, scale: 0.72 }
        ]
        for (const def of orcaDefs) {
          const o = makeOrca(orcaKit)
          o.group.scale.setScalar(def.scale)
          o.group.position.set(fjordCenterX(40) + def.lane, WATER_Y - 1, 40)
          scene.add(o.group)
          orcas.push({
            group: o.group, tail: o.tail, lane: def.lane, phase: def.phase,
            speed: def.speed, homeOffset: def.homeOffset, scale: def.scale
          })
        }
      }
    }

    // ---- falling snow (clamped point size: no giant near-camera flakes) ----
    {
      const count = 2800
      const pos = new Float32Array(count * 3)
      const flakeSize = new Float32Array(count)
      for (let i = 0; i < count; i++) {
        pos[i * 3] = -75 + Math.random() * 160
        pos[i * 3 + 1] = -1 + Math.random() * 39
        pos[i * 3 + 2] = -60 + Math.random() * 160
        flakeSize[i] = 0.55 + Math.pow(Math.random(), 1.6) * 1.5
      }
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
      geo.setAttribute('aSize', new THREE.BufferAttribute(flakeSize, 1))
      snowParticleMat = new THREE.ShaderMaterial({
        vertexShader: SNOW_VERT,
        fragmentShader: SNOW_FRAG,
        uniforms: { uPixelRatio: { value: dpr } },
        transparent: true,
        depthWrite: false,
        fog: false
      })
      snowPts = new THREE.Points(geo, snowParticleMat)
      snowPts.frustumCulled = false
      scene.add(snowPts)
    }

    // ---- ground spindrift + lead mist ----
    for (let i = 0; i < 8; i++) {
      const z = -14 + i * 9 + Math.random() * 4
      const side = i % 2 ? 1 : -1
      const x = fjordCenterX(z) + side * (fjordHalfWidth(z) + 6 + Math.random() * 10)
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({
        map: mistTex, color: 0xcfe4f4, transparent: true, opacity: 0.11, depthWrite: false
      }))
      sp.position.set(x, getGround(x, z) + 1.4, z)
      sp.scale.set(18 + Math.random() * 10, 3.4 + Math.random() * 1.8, 1)
      scene.add(sp)
      wisps.push({
        sprite: sp, lead: false, baseX: x, baseZ: z, baseY: sp.position.y,
        phase: Math.random() * 8, speed: 0.16 + Math.random() * 0.12,
        amp: 6 + Math.random() * 8, baseOp: 0.08 + Math.random() * 0.05
      })
    }
    for (let i = 0; i < 6; i++) {
      const z = -28 + i * 15 + Math.random() * 4
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({
        map: mistTex, color: 0xbfe2ec, transparent: true, opacity: 0.12, depthWrite: false
      }))
      sp.position.set(fjordCenterX(z), WATER_Y + 1.0, z)
      sp.scale.set(10 + Math.random() * 5, 2.8 + Math.random() * 1.4, 1)
      scene.add(sp)
      wisps.push({
        sprite: sp, lead: true, baseX: 0, baseZ: z, baseY: WATER_Y + 1.0,
        phase: Math.random() * 8, speed: 0.15 + Math.random() * 0.08,
        amp: 1.4 + Math.random() * 1.2, baseOp: 0.1 + Math.random() * 0.04
      })
    }

    // ---- camp focus pose ----
    campPose = {
      target: new THREE.Vector3(29.2, cabinPad.h + 1.4, 15.6),
      offset: new THREE.Vector3(-13.0, 5.2, 14.6)
    }


    // ---- camera focus presets ----
    const VIEW_DEFS = {
      overview: {},
      aurora: {},
      camp: {},
      glacier: {},
      seals: { following: true },
      orca: { following: true }
    }
    const camAnim = { tween: null, followKey: null, prevAnchor: new THREE.Vector3(), focusOrca: 0 }
    const _viewPos = new THREE.Vector3()
    const _viewTgt = new THREE.Vector3()
    const _viewAnchor = new THREE.Vector3()
    const _viewDelta = new THREE.Vector3()
    const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

    function getViewPose(key, outPos, outTarget) {
      const aspect = camera.aspect
      if (key === 'overview') {
        outTarget.fromArray(OVERVIEW_TARGET)
        outPos.fromArray(OVERVIEW_CAM)
        if (aspect < 1) {
          const pull = Math.min(1.6, 1 / Math.max(0.62, Math.sqrt(aspect)))
          outPos.sub(outTarget).multiplyScalar(pull).add(outTarget)
        }
      } else if (key === 'aurora') {
        outPos.set(4, 3.2, 38)
        outTarget.set(2, 16, -30)
        if (aspect < 1) {
          const pull = Math.min(1.16, 1 / Math.max(0.84, Math.sqrt(aspect)))
          outPos.sub(outTarget).multiplyScalar(pull).add(outTarget)
        }
      } else if (key === 'camp') {
        outTarget.copy(campPose.target)
        outPos.copy(campPose.target).add(campPose.offset)
      } else if (key === 'glacier') {
        outTarget.copy(glacierPose.target)
        outPos.copy(glacierPose.target).add(glacierPose.offset)
      } else if (key === 'seals') {
        const p = sealFloeGroup.position
        outTarget.set(p.x, p.y + 1.15, p.z)
        outPos.set(p.x + 4.8, p.y + 3.1, p.z + 6.6)
      } else if (key === 'orca') {
        const o = (orcas[camAnim.focusOrca] || orcas[0]).group.position
        outTarget.set(o.x, WATER_Y + 0.35, o.z)
        outPos.set(o.x + 4.8, WATER_Y + 4.1, o.z + 6.4)
      }
    }

    function getFollowAnchor(key, out) {
      if (key === 'seals') return out.copy(sealFloeGroup.position)
      if (key === 'orca') {
        const o = (orcas[camAnim.focusOrca] || orcas[0]).group.position
        return out.set(o.x, WATER_Y + 0.35, o.z)
      }
      getViewPose(key, _viewPos, out)
      return out
    }

    function updateCameraFocus(delta) {
      if (camAnim.tween) {
        const tw = camAnim.tween
        tw.t = Math.min(1, tw.t + delta / tw.dur)
        getViewPose(tw.key, _viewPos, _viewTgt)
        const k = easeInOutCubic(tw.t)
        camera.position.lerpVectors(tw.fromPos, _viewPos, k)
        orbit.target.lerpVectors(tw.fromTgt, _viewTgt, k)
        if (tw.t >= 1) {
          camAnim.tween = null
          if (VIEW_DEFS[tw.key].following) {
            camAnim.followKey = tw.key
            getFollowAnchor(tw.key, camAnim.prevAnchor)
          }
        }
        return
      }
      if (camAnim.followKey) {
        getFollowAnchor(camAnim.followKey, _viewAnchor)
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
      if (key === 'orca' && orcas.length > 1) {
        camAnim.focusOrca = orcas[1].group.position.y > orcas[0].group.position.y ? 1 : 0
      }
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
        getFollowAnchor(key, camAnim.prevAnchor)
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

    // ---- animation ----
    let CLOCK_DELTA = 0.016
    const clock = { last: performance.now() }
    const _birdNext = new THREE.Vector3()
    const _orcaNext = new THREE.Vector3()

    function spawnShootingStar() {
      const s = shootingStars[shootingCursor++ % shootingStars.length]
      const az = -Math.PI * 0.75 + Math.random() * Math.PI * 0.5
      const el = 0.35 + Math.random() * 0.45
      s.sprite.position.set(Math.cos(el) * Math.cos(az) * 380, Math.sin(el) * 360, Math.cos(el) * Math.sin(az) * 380)
      s.vel.set(60 + Math.random() * 70, -28 - Math.random() * 26, -30 - Math.random() * 30)
      s.max = 0.8 + Math.random() * 0.4
      s.life = 0
      s.mat.opacity = 0
      s.mat.rotation = 0.55
      s.sprite.scale.set(17, 0.6, 1)
      s.sprite.visible = true
      s.active = true
    }

    function updateSky(elapsed, delta) {
      if (starSkyMat) starSkyMat.uniforms.uTime.value = elapsed
      if (waterMat) waterMat.uniforms.uTime.value = elapsed
      for (const m of auroraMats) m.uniforms.uTime.value = elapsed
      if (auroraGroup) auroraGroup.rotation.y = Math.sin(elapsed * 0.016) * 0.1

      shootingTimer -= delta
      if (shootingTimer <= 0) {
        spawnShootingStar()
        shootingTimer = 6 + Math.random() * 9
      }
      for (const s of shootingStars) {
        if (!s.active) continue
        s.life += delta
        const t = s.life / s.max
        s.sprite.position.addScaledVector(s.vel, delta)
        s.mat.opacity = Math.sin(Math.min(1, t) * Math.PI) * 0.9
        if (t >= 1) {
          s.active = false
          s.sprite.visible = false
        }
      }
    }

    function updateSnow(elapsed, delta) {
      if (!snowPts) return
      const arr = snowPts.geometry.attributes.position.array
      for (let i = 0; i < arr.length; i += 3) {
        arr[i + 1] -= delta * (1.15 + (i % 9) * 0.13)
        arr[i] += Math.sin(elapsed * 0.6 + i * 0.27) * delta * 0.35 + delta * 0.55
        arr[i + 2] += Math.cos(elapsed * 0.45 + i * 0.19) * delta * 0.22
        if (arr[i + 1] < -1) {
          arr[i] = -75 + Math.random() * 160
          arr[i + 1] = 34 + Math.random() * 5
          arr[i + 2] = -60 + Math.random() * 160
        }
        if (arr[i] > 92) arr[i] = -75
        if (arr[i] < -80) arr[i] = 88
      }
      snowPts.geometry.attributes.position.needsUpdate = true
    }

    function updateMist(elapsed) {
      for (const w of wisps) {
        if (w.lead) {
          w.sprite.position.x = fjordCenterX(w.baseZ) + Math.sin(elapsed * w.speed + w.phase) * w.amp
          w.sprite.position.z = w.baseZ + Math.cos(elapsed * w.speed * 0.7 + w.phase) * 2.6
          w.sprite.position.y = w.baseY + Math.sin(elapsed * 0.4 + w.phase) * 0.25
        } else {
          w.sprite.position.x = w.baseX + Math.sin(elapsed * w.speed + w.phase) * w.amp
          w.sprite.position.z = w.baseZ + Math.cos(elapsed * w.speed * 0.7 + w.phase) * w.amp * 0.45
          w.sprite.position.y = w.baseY + Math.sin(elapsed * 0.35 + w.phase) * 0.35
        }
        w.sprite.material.opacity = w.baseOp * (0.82 + 0.18 * Math.sin(elapsed * 0.4 + w.phase))
      }
    }

    function updateIce(elapsed, delta) {
      for (const ib of icebergs) {
        const bob = Math.sin(elapsed * 0.32 + ib.phase) * ib.bobAmp
        ib.mesh.position.y = ib.baseY + bob
        ib.ghost.position.y = ib.ghostBaseY + bob
        ib.mesh.rotation.y += delta * ib.rotSp
      }
      if (floeIM && floeDummy) {
        for (let i = 0; i < floatingIce.length; i++) {
          const f = floatingIce[i]
          const x = f.baseX + Math.sin(elapsed * 0.18 + f.phase) * 0.35 + Math.sin(elapsed * 0.07 + f.phase * 2) * 0.55
          floeDummy.position.set(x, floeBaseY + Math.sin(elapsed * 0.6 + f.phase) * 0.035, f.z)
          floeDummy.rotation.set(0, f.rot + Math.sin(elapsed * 0.12 + f.phase) * 0.09, 0)
          floeDummy.scale.set(f.sx, f.sy, f.sz)
          floeDummy.updateMatrix()
          floeIM.setMatrixAt(i, floeDummy.matrix)
        }
        floeIM.instanceMatrix.needsUpdate = true
      }
      sealFloeGroup.position.y = sealFloeBaseY + Math.sin(elapsed * 0.45) * 0.045
    }

    function updateCamp(elapsed, delta) {
      if (fireLight) fireLight.intensity = 12 + Math.sin(elapsed * 11.3) * 2.4 + Math.sin(elapsed * 23.7) * 1.3
      if (caveLight) caveLight.intensity = 22 + Math.sin(elapsed * 1.3) * 3 + Math.sin(elapsed * 4.1) * 1.5
      if (cabin?.porchLight) cabin.porchLight.intensity = 10 + Math.sin(elapsed * 7.3) * 0.9 + Math.sin(elapsed * 15.7) * 0.5
      if (dome?.interiorLight) dome.interiorLight.intensity = 17 + Math.sin(elapsed * 1.7) * 2
      if (radar) {
        radar.spin.rotation.y += delta * 1.6
        if (radarBeaconMat) {
          radarBeaconMat.emissiveIntensity = 0.25 + 2.7 * Math.pow(Math.max(0, Math.sin(elapsed * 2.4)), 6)
        }
      }
      for (let i = 0; i < flames.length; i++) {
        const f = flames[i]
        f.scale.set(
          0.85 + 0.15 * Math.sin(elapsed * 9 + i * 2.1),
          0.7 + 0.35 * Math.sin(elapsed * 9 + i * 2.1) + 0.2 * Math.sin(elapsed * 17.3 + i * 1.7),
          0.85 + 0.15 * Math.cos(elapsed * 8 + i * 1.3)
        )
        f.material.opacity = 0.68 + 0.22 * Math.sin(elapsed * 13 + i * 1.7)
      }
      for (const h of lanternHalos) {
        h.mat.opacity = h.base * (0.88 + 0.12 * Math.sin(elapsed * h.speed + h.phase)) + 0.035 * Math.sin(elapsed * 13.7 + h.phase * 2)
      }
      for (const s of smokes) {
        const f = (elapsed * 0.19 + s.phase) % 1
        s.sprite.position.set(
          s.base.x + s.driftX * f + Math.sin(elapsed * 0.55 + f * 7 + s.phase * 10) * 0.28,
          s.base.y + s.rise * f,
          s.base.z + s.driftZ * f + Math.cos(elapsed * 0.45 + f * 5 + s.phase * 9) * 0.2
        )
        const sc = s.startScale + s.grow * Math.pow(f, 1.15)
        s.sprite.scale.set(sc, sc, 1)
        s.sprite.material.opacity = s.maxOp * Math.sin(Math.PI * f)
      }
    }

    function updateOrcas(elapsed) {
      const SPAN = 126
      const Z_MAX = 88
      for (const o of orcas) {
        const p = elapsed * o.speed + o.homeOffset
        const z = Z_MAX - (((p % SPAN) + SPAN) % SPAN)
        const edge = sstepJS(-38, -28, z) * (1 - sstepJS(78, 88, z))
        const wave = Math.sin(elapsed * 0.46 + o.phase)
        const y = WATER_Y + 0.36 + wave * 0.48 - (1 - edge) * 3.2
        const x = fjordCenterX(z) + o.lane
        _orcaNext.set(fjordCenterX(z - 1.6) + o.lane, y, z - 1.6)
        o.group.position.set(x, y, z)
        o.group.lookAt(_orcaNext)
        o.group.rotateX(Math.cos(elapsed * 0.46 + o.phase) * 0.12)
        o.tail.rotation.x = Math.sin(elapsed * 2.5 + o.phase) * 0.25
      }
    }

    function faceToward(obj, a, lerp) {
      const dx = a.target.x - a.pos.x
      const dz = a.target.z - a.pos.z
      const desired = Math.atan2(-dz, dx)
      let diff = desired - obj.rotation.y
      while (diff > Math.PI) diff -= Math.PI * 2
      while (diff < -Math.PI) diff += Math.PI * 2
      obj.rotation.y += diff * lerp * CLOCK_DELTA
    }

    function walkLegs(legs, phase) {
      legs.forEach((leg, i) => {
        const p = i % 4 === 0 || i % 4 === 3 ? phase : phase + Math.PI
        leg.rotation.z = Math.sin(p) * 0.4
      })
    }

    function gait2(legs, phase) {
      legs.forEach((leg, i) => {
        const ud = leg.userData
        const p = i % 4 === 0 || i % 4 === 3 ? phase : phase + Math.PI
        const s = Math.sin(p)
        leg.rotation.z = s * ud.amp
        ud.lower.rotation.z = ud.base + (ud.hind ? -Math.max(0, s) * 0.8 : s * 0.3)
      })
    }

    function settleLegs(legs, settle) {
      legs.forEach((leg) => {
        leg.rotation.z += (0 - leg.rotation.z) * settle
        const ud = leg.userData
        ud.lower.rotation.z += (ud.base - ud.lower.rotation.z) * settle
      })
    }

    function updateAnimals(elapsed, delta) {
      // polar bears
      for (const bear of bears) {
        const settle = Math.min(1, delta * 5)
        if (bear.state === 'idle') {
          bear.idle -= delta
          settleLegs(bear.legs, settle)
          bear.body.position.y += (Math.sin(elapsed * 1.2 + bear.phase) * 0.02 - bear.body.position.y) * settle
          bear.body.rotation.z += (0 - bear.body.rotation.z) * settle
          bear.tail.rotation.z += (0 - bear.tail.rotation.z) * settle
          bear.head.rotation.x += (0.04 - bear.head.rotation.x) * settle
          bear.head.rotation.y = Math.sin(elapsed * 0.3 + bear.phase) * 0.22
          bear.earTwitch -= delta
          if (bear.earTwitch <= 0) { bear.earTwitch = 3 + Math.random() * 6; bear.earAmp = 1 }
          bear.earAmp *= Math.max(0, 1 - delta * 8)
          const tw = Math.sin(elapsed * 30) * bear.earAmp * 0.15
          bear.earL.rotation.y = tw
          bear.earR.rotation.y = -tw * 0.7
          if (bear.idle <= 0) {
            bear.state = 'walk'
            pickDryTarget(bear, 42)
          }
        } else {
          const moving = stepToward(bear, delta, 1.4, SAFE_H)
          if (!moving) {
            bear.state = 'idle'
            bear.idle = 2.5 + Math.random() * 3
            pickDryTarget(bear, 42)
          } else {
            bear.group.position.copy(bear.pos)
            faceToward(bear.group, bear, 3)
            const gaitPhase = elapsed * 2.2 + bear.phase
            gait2(bear.legs, gaitPhase)
            bear.body.position.y = Math.sin(gaitPhase * 2) * 0.035
            bear.body.rotation.z = Math.sin(gaitPhase * 2 + 0.7) * 0.01
            bear.head.rotation.x = 0.03 + Math.sin(gaitPhase) * 0.03
            bear.head.rotation.y = Math.sin(elapsed * 0.4 + bear.phase) * 0.05
            bear.tail.rotation.z = Math.sin(gaitPhase * 2 + 1) * 0.15
          }
        }
      }

      // arctic foxes (dash + freeze)
      for (const fox of foxes) {
        if (fox.state === 'idle') {
          fox.idle -= delta
          fox.tail.rotation.x = Math.sin(elapsed * 3 + fox.phase) * 0.2
          if (fox.idle <= 0) {
            fox.state = 'dash'
            pickDryTarget(fox, 32)
          }
        } else {
          const moving = stepToward(fox, delta, 5.5, SAFE_H)
          if (!moving) {
            fox.state = 'idle'
            fox.idle = 0.8 + Math.random() * 2.5
            pickDryTarget(fox, 32)
          } else {
            fox.group.position.copy(fox.pos)
            faceToward(fox.group, fox, 6)
            walkLegs(fox.legs, elapsed * 11 + fox.phase)
          }
        }
      }

      // reindeer
      for (const r of reindeer) {
        const settle = Math.min(1, delta * 5)
        if (r.state === 'idle') {
          r.idle -= delta
          settleLegs(r.legs, settle)
          r.body.position.y += (Math.sin(elapsed * 1.6 + r.seed) * 0.015 - r.body.position.y) * settle
          r.body.rotation.z += (0 - r.body.rotation.z) * settle
          r.tail.rotation.z += (0 - r.tail.rotation.z) * settle
          r.tail.rotation.y *= 1 - settle
          r.head.rotation.x += (0.05 - r.head.rotation.x) * settle
          r.head.rotation.y = Math.sin(elapsed * 0.35 + r.seed) * 0.25
          r.earTwitch -= delta
          if (r.earTwitch <= 0) { r.earTwitch = 3 + Math.random() * 6; r.earAmp = 1 }
          r.earAmp *= Math.max(0, 1 - delta * 8)
          const tw = Math.sin(elapsed * 34) * r.earAmp * 0.18
          r.earL.rotation.y = Math.sin(elapsed * 0.9 + r.seed) * 0.06 + tw
          r.earR.rotation.y = -Math.sin(elapsed * 0.9 + r.seed + 0.7) * 0.06 + tw * 0.6
          if (r.idle <= 0) {
            r.state = 'walk'
            pickDryTarget(r, 38)
          }
        } else {
          const moving = stepToward(r, delta, r.speed, SAFE_H)
          if (!moving) {
            r.state = 'idle'
            r.idle = 3 + Math.random() * 4
            pickDryTarget(r, 38)
          } else {
            r.group.position.copy(r.pos)
            faceToward(r.group, r, 2.5)
            const gaitPhase = elapsed * r.speed * 2.2 + r.pos.x * 0.3
            gait2(r.legs, gaitPhase)
            r.body.position.y = Math.sin(gaitPhase * 2) * 0.04
            r.body.rotation.z = Math.sin(gaitPhase * 2 + 0.7) * 0.015
            r.head.rotation.x = 0.04 + Math.sin(gaitPhase) * 0.03
            r.head.rotation.y = Math.sin(elapsed * 0.5 + r.seed) * 0.05
            r.tail.rotation.z = Math.sin(gaitPhase * 2 + 1) * 0.18
            r.tail.rotation.y = Math.sin(elapsed * 2.4 + r.seed) * 0.1
          }
        }
      }

      // perched owls: slow scanning + occasional sharp glance
      for (const o of perchedOwls) {
        const snap = Math.pow(Math.max(0, Math.sin(elapsed * 0.19 + o.phase)), 10) * Math.sign(Math.sin(elapsed * 0.27 + o.phase))
        o.head.rotation.y = Math.sin(elapsed * 0.42 + o.phase) * 0.38 + snap * 0.7
        o.head.rotation.z = Math.sin(elapsed * 0.7 + o.phase) * 0.06
        o.tail.rotation.z = 0.15 + Math.sin(elapsed * 1.2 + o.phase) * 0.05
      }
      // flying owls
      for (const o of flyingOwls) {
        const a = elapsed * o.speed * o.dir + o.phase
        const px = o.cx + Math.cos(a) * o.rx
        const pz = o.cz + Math.sin(a) * o.rz
        const py = o.y + Math.sin(elapsed * 0.37 + o.phase) * 1.7
        const a2 = a + 0.035 * o.dir
        _birdNext.set(
          o.cx + Math.cos(a2) * o.rx,
          py + Math.cos(elapsed * 0.37 + o.phase) * 0.35,
          o.cz + Math.sin(a2) * o.rz
        )
        o.group.position.set(px, py, pz)
        o.group.lookAt(_birdNext)
        o.group.rotateZ(-o.dir * 0.28)
        const flap = Math.sin(elapsed * 7.2 + o.phase)
        o.wingR.rotation.x = -flap * 0.62
        o.wingL.rotation.x = flap * 0.62
        o.head.rotation.x = Math.sin(elapsed * 7.2 + o.phase) * 0.04
        o.tail.rotation.z = 0.15 + Math.sin(elapsed * 3.6 + o.phase) * 0.05
      }
      // seals on the pan ice
      for (const s of seals) {
        const dip = Math.pow(Math.max(0, Math.sin(elapsed * 0.23 + s.phase)), 6)
        s.head.rotation.y = Math.sin(elapsed * 0.38 + s.phase) * 0.5 + Math.sin(elapsed * 0.13 + s.phase * 2) * 0.25
        s.head.rotation.x = 0.05 + dip * 0.32
        s.head.position.y = 0.46 - dip * 0.13 + Math.sin(elapsed * 1.1 + s.phase) * 0.012
        s.tail.rotation.y = Math.sin(elapsed * 1.9 + s.phase) * 0.3
        s.tail.rotation.x = Math.sin(elapsed * 0.9 + s.phase) * 0.08
      }
    }

    function animate() {
      if (disposed) return
      frame = requestAnimationFrame(animate)
      const now = performance.now()
      CLOCK_DELTA = Math.min((now - clock.last) / 1000, 0.05)
      clock.last = now
      const elapsed = clock.last / 1000

      orbit.autoRotate = autoRotate.value && !camAnim.tween
      updateSky(elapsed, CLOCK_DELTA)
      updateSnow(elapsed, CLOCK_DELTA)
      updateMist(elapsed)
      updateIce(elapsed, CLOCK_DELTA)
      updateCamp(elapsed, CLOCK_DELTA)
      updateOrcas(elapsed)
      updateAnimals(elapsed, CLOCK_DELTA)
      orbit.update()
      updateCameraFocus(CLOCK_DELTA)
      // keep the orbit camera above the fjord water and snow slopes so it can't dip under the world;
      // re-aim after lifting because OrbitControls' lookAt used the pre-clamp position
      const camFloor = Math.max(WATER_Y + 1.05, getGround(camera.position.x, camera.position.z) + 1.15)
      if (camera.position.y < camFloor) {
        camera.position.y = camFloor
        camera.lookAt(orbit.target)
      }
      composer.render()
    }
    animate()

    const onResize = () => {
      const w = container.clientWidth
      const h = container.clientHeight
      const curDpr = Math.min(window.devicePixelRatio, 2)
      camera.aspect = w / h
      camera.fov = camera.aspect < 1 ? 66 : 56
      camera.updateProjectionMatrix()
      renderer.setPixelRatio(curDpr)
      renderer.setSize(w, h)
      composer.setPixelRatio(curDpr)
      composer.setSize(w, h)
      if (starSkyMat) starSkyMat.uniforms.uPixelRatio.value = curDpr
      if (snowParticleMat) snowParticleMat.uniforms.uPixelRatio.value = curDpr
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
    waterReflector?.dispose()
    waterReflector = null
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
