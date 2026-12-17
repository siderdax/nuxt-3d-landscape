import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { Reflector } from 'three/addons/objects/Reflector.js'
import { useCameraMove } from './useCameraMove'
import * as BufferGeometryUtils from 'three/examples/jsm/utils/BufferGeometryUtils.js'

const MAP = 160
const ROADS = [0, 20, -20, 40, -40, 60, -60, 80, -80]

// Blender-authored hero assets (see scripts/blender/build_*.py)
const CITY_MODELS = {
  coupe: '/models/city/coupe.glb',
  taxi: '/models/city/taxi.glb',
  monorail: '/models/city/monorail.glb',
  airship: '/models/city/airship.glb'
}

const OVERVIEW_CAM = [48, 40, 88]
const OVERVIEW_TARGET = [0, 4.5, 0]
const CAR_LANE = 1.22
const TRACK_STRAIGHT = 30
const TRACK_RADIUS = 5
const TRACK_PERIM = 4 * TRACK_STRAIGHT + 2 * Math.PI * TRACK_RADIUS
const MONORAIL_Y = 7.97

// rounded-square monorail loop around the central plaza (x/z = ±20)
function monorailPointAt(s, out) {
  const L = TRACK_STRAIGHT
  const arc = Math.PI * TRACK_RADIUS / 2
  let u = ((s % TRACK_PERIM) + TRACK_PERIM) % TRACK_PERIM
  if (u < L) { out.set(20, 0, -15 + u); return out }
  u -= L
  if (u < arc) { const a = u / TRACK_RADIUS; out.set(15 + Math.cos(a) * TRACK_RADIUS, 0, 15 + Math.sin(a) * TRACK_RADIUS); return out }
  u -= arc
  if (u < L) { out.set(15 - u, 0, 20); return out }
  u -= L
  if (u < arc) { const a = Math.PI / 2 + u / TRACK_RADIUS; out.set(-15 + Math.cos(a) * TRACK_RADIUS, 0, 15 + Math.sin(a) * TRACK_RADIUS); return out }
  u -= arc
  if (u < L) { out.set(-20, 0, 15 - u); return out }
  u -= L
  if (u < arc) { const a = Math.PI + u / TRACK_RADIUS; out.set(-15 + Math.cos(a) * TRACK_RADIUS, 0, -15 + Math.sin(a) * TRACK_RADIUS); return out }
  u -= arc
  if (u < L) { out.set(-15 + u, 0, -20); return out }
  u -= L
  const a = 1.5 * Math.PI + u / TRACK_RADIUS
  out.set(15 + Math.cos(a) * TRACK_RADIUS, 0, -15 + Math.sin(a) * TRACK_RADIUS)
  return out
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

// ---------- ground texture (baked city grid) ----------

function makeGroundTexture() {
  const SCALE = 4
  const c = document.createElement('canvas')
  c.width = c.height = MAP * SCALE
  const ctx = c.getContext('2d')
  ctx.scale(SCALE, SCALE)
  {
    ctx.fillStyle = '#3a3d48'
    ctx.fillRect(0, 0, MAP, MAP)
    // subtle block speckle so the ground is not flat
    for (let i = 0; i < 9000; i++) {
      ctx.fillStyle = Math.random() < 0.5
        ? `rgba(96,101,118,${0.04 + Math.random() * 0.06})`
        : `rgba(24,26,36,${0.05 + Math.random() * 0.08})`
      ctx.fillRect(Math.random() * MAP, Math.random() * MAP, 0.25, 0.25)
    }
    const roadSpans = (r) => {
      if (r === 40) return [[0, 102], [138, 22]]
      if (r === -40) return [[0, 22], [58, 102]]
      return [[0, MAP]]
    }
    // sidewalks flanking each road
    ctx.fillStyle = '#4a4e5a'
    for (const r of ROADS) {
      for (const [s, l] of roadSpans(r)) {
        ctx.fillRect(MAP / 2 + r - 3.6, s, 1.6, l)
        ctx.fillRect(MAP / 2 + r + 2, s, 1.6, l)
        ctx.fillRect(s, MAP / 2 + r - 3.6, l, 1.6)
        ctx.fillRect(s, MAP / 2 + r + 2, l, 1.6)
      }
    }
    // roads (clearly visible asphalt)
    for (const r of ROADS) {
      ctx.fillStyle = r === 0 ? '#2e313a' : '#33363f'
      for (const [s, l] of roadSpans(r)) {
        ctx.fillRect(MAP / 2 + r - 2, s, 4, l)
        ctx.fillRect(s, MAP / 2 + r - 2, l, 4)
      }
      // road wear patches
      ctx.fillStyle = 'rgba(18,20,28,0.5)'
      for (let i = 0; i < 3; i++) {
        const x = MAP / 2 + r + (Math.random() - 0.5) * 2
        ctx.fillRect(x, Math.random() * MAP, 1.5, 9)
      }
    }
    ctx.fillStyle = '#3f4350'
    ctx.fillRect(MAP / 2 + 22, MAP / 2 + 22, 36, 36)
    ctx.fillRect(MAP / 2 - 58, MAP / 2 - 58, 36, 36)
    ctx.fillRect(MAP / 2 + 22, MAP / 2 - 38, 36, 16)
    ctx.fillStyle = '#d8d8e0'
    for (let k = -4; k < 5; k++) {
      const t = k * 16 + 2
      ctx.fillRect(MAP / 2 + t, MAP / 2 - 1.5, 3, 1)
      ctx.fillRect(MAP / 2 + t, MAP / 2 + 0.5, 3, 1)
      ctx.fillRect(MAP / 2 - 1.5, MAP / 2 + t, 1, 3)
      ctx.fillRect(MAP / 2 + 0.5, MAP / 2 + t, 1, 3)
    }
    ctx.fillStyle = '#4a4e58'
    ctx.fillRect(MAP / 2 - 17, MAP / 2 - 17, 34, 34)
    ctx.fillStyle = '#545a66'
    ctx.fillRect(MAP / 2 - 14, MAP / 2 - 14, 28, 28)
    ctx.strokeStyle = '#62697a'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(MAP / 2, MAP / 2, 6.8, 0, Math.PI * 2)
    ctx.stroke()
    ctx.fillStyle = '#1c4a5e'
    ctx.beginPath()
    ctx.arc(MAP / 2, MAP / 2, 5.8, 0, Math.PI * 2)
    ctx.fill()
    const parks = [[-10, -50], [10, 50], [50, 10], [-50, 10], [-30, -10]]
    for (const [bx, bz] of parks) {
      const x = MAP / 2 + bx
      const z = MAP / 2 + bz
      ctx.fillStyle = '#1f2d22'
      ctx.fillRect(x - 8.5, z - 8.5, 17, 17)
      ctx.fillStyle = '#27402a'
      for (let i = 0; i < 4; i++) {
        ctx.beginPath()
        ctx.arc(x - 5 + (i % 2) * 10, z - 5 + Math.floor(i / 2) * 10, 1.4, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  }
  return c
}

// ---------- building window textures ----------

function makeWindowTexture(base, winA, winB, lit, bands) {
  return makeCanvas(64, (ctx, canvas) => {
    ctx.fillStyle = base
    ctx.fillRect(0, 0, 64, 128)
    if (bands) {
      ctx.fillStyle = winA
      for (let r = 2; r < 128 - 2; r += 9) {
        ctx.fillRect(1, r, 62, 3.5)
      }
      ctx.fillStyle = winB
      for (let r = 2; r < 128 - 2; r += 9) {
        ctx.fillRect(1, r + 4, 62, 1.2)
      }
      return
    }
    for (let r = 1; r < 7; r++) {
      for (let c = 1; c < 4; c++) {
        if (Math.random() > lit) continue
        ctx.fillStyle = Math.random() > 0.5 ? winA : winB
        ctx.fillRect(c * 15 + 2, r * 16 + 2, 10, 9)
      }
    }
  })
}

// ---------- detailed building textures ----------

function toTex(canvas) {
  const t = new THREE.CanvasTexture(canvas)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

function tintGeo(geo, r, g, b) {
  const n = geo.attributes.position.count
  const col = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    col[i * 3] = r
    col[i * 3 + 1] = g
    col[i * 3 + 2] = b
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
  return geo
}

const BUILDING_STYLES = [
  { base: '#3d4a60', win: ['#3a6ea8', '#7ab8e8'], lit: 0.55, shop: ['#ffd28a', '#ffb86a'], glass: true },
  { base: '#4d4a56', win: ['#ffc26a', '#ffe0a0'], lit: 0.5, shop: ['#ffd9a0', '#ffc88a'] },
  { base: '#42525a', win: ['#2f9e9e', '#7adcdc'], lit: 0.5, shop: ['#9ae8e8', '#7adcdc'], glass: true },
  { base: '#484b58', win: ['#ff9a5a', '#ffc88a'], lit: 0.5, bands: true, shop: ['#ffd0a0', '#ffb080'] },
  { base: '#5e4a3c', win: ['#ff6a4a', '#8a4a2a'], lit: 0.35, shop: ['#ffc8a0', '#ff9a6a'], brick: true }
]

function drawWallTexture(ctx, W, H, style, cols, rows, isFactory) {
  if (isFactory) {
    // corrugated ribs + rust streaks + grain
    ctx.fillStyle = 'rgba(255,255,255,0.07)'
    for (let y = 0; y < H; y += 13) ctx.fillRect(0, y, W, 1)
    for (let i = 0; i < 10; i++) {
      const x = Math.random() * W
      const y0 = Math.random() * H * 0.5
      const len = 30 + Math.random() * 60
      const sg = ctx.createLinearGradient(0, y0, 0, y0 + len)
      sg.addColorStop(0, 'rgba(150,90,50,0.28)')
      sg.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = sg
      ctx.fillRect(x, y0, 1.5, len)
    }
    for (let i = 0; i < 2000; i++) {
      ctx.fillStyle = Math.random() < 0.5
        ? `rgba(255,255,255,${0.03 + Math.random() * 0.06})`
        : `rgba(0,0,0,${0.04 + Math.random() * 0.08})`
      ctx.fillRect(Math.random() * W, Math.random() * H, 1, 1)
    }
    return
  }
  if (style.brick) {
    const bh = 9, bl = 18
    for (let y = 0; y < H; y += bh) {
      const off = (Math.floor(y / bh) % 2) * 9
      for (let x = -bl; x < W + bl; x += bl) {
        const v = 0.04 + Math.random() * 0.08
        ctx.fillStyle = Math.random() < 0.5 ? `rgba(0,0,0,${v})` : `rgba(255,190,140,${v * 0.7})`
        ctx.fillRect(x + off, y + 1, bl - 2, bh - 2)
      }
    }
    ctx.fillStyle = 'rgba(52,42,34,0.5)'
    for (let y = 0; y < H; y += bh) ctx.fillRect(0, y, W, 1)
    ctx.fillStyle = 'rgba(0,0,0,0.25)'
    for (let x = 0; x < W; x += 9) ctx.fillRect(x, 0, 1, H)
  } else {
    // panel structure: spandrel bands + vertical seams
    const winTop = 8
    const floorH = (H - 58 - winTop - 8) / rows
    for (let r = 1; r < rows; r++) {
      ctx.fillStyle = 'rgba(255,255,255,0.09)'
      ctx.fillRect(0, winTop + r * floorH - 2, W, 1.5)
      ctx.fillStyle = 'rgba(0,0,0,0.28)'
      ctx.fillRect(0, winTop + r * floorH + 0.5, W, 2)
    }
    const colW = W / cols
    ctx.fillStyle = 'rgba(0,0,0,0.26)'
    for (let c = 1; c < cols; c++) ctx.fillRect(c * colW - 1, 0, 2, H)
    // plaster mottling
    for (let i = 0; i < 30; i++) {
      const x = Math.random() * W, y = Math.random() * H
      const r = 12 + Math.random() * 28
      const g = ctx.createRadialGradient(x, y, 0, x, y, r)
      g.addColorStop(0, Math.random() < 0.5 ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.14)')
      g.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = g
      ctx.fillRect(x - r, y - r, r * 2, r * 2)
    }
    if (style.glass) {
      // diagonal reflection wash
      const rg = ctx.createLinearGradient(0, 0, W, H * 0.7)
      rg.addColorStop(0, 'rgba(255,255,255,0.12)')
      rg.addColorStop(0.35, 'rgba(255,255,255,0.03)')
      rg.addColorStop(0.55, 'rgba(0,0,0,0.09)')
      rg.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = rg
      ctx.fillRect(0, 0, W, H)
    }
  }
  // grime: bottom build-up + top soot + water streaks
  const gB = ctx.createLinearGradient(0, H, 0, H - 70)
  gB.addColorStop(0, 'rgba(0,0,0,0.34)')
  gB.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = gB
  ctx.fillRect(0, H - 70, W, 70)
  const gT = ctx.createLinearGradient(0, 0, 0, 24)
  gT.addColorStop(0, 'rgba(0,0,0,0.42)')
  gT.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = gT
  ctx.fillRect(0, 0, W, 24)
  for (let i = 0; i < 14; i++) {
    const x = Math.random() * W
    const y0 = Math.random() * H * 0.55
    const len = 24 + Math.random() * 66
    const sg = ctx.createLinearGradient(0, y0, 0, y0 + len)
    sg.addColorStop(0, 'rgba(0,0,0,0.22)')
    sg.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = sg
    ctx.fillRect(x, y0, 1.5 + Math.random() * 1.5, len)
  }
  // fine grain
  for (let i = 0; i < 2600; i++) {
    ctx.fillStyle = Math.random() < 0.5
      ? `rgba(255,255,255,${0.03 + Math.random() * 0.05})`
      : `rgba(0,0,0,${0.04 + Math.random() * 0.07})`
    ctx.fillRect(Math.random() * W, Math.random() * H, 1, 1)
  }
}

function makeFacadeCanvases(style, cols, rows, isFactory) {
  const W = 128, H = 256
  const make = () => {
    const c = document.createElement('canvas')
    c.width = W
    c.height = H
    return [c, c.getContext('2d')]
  }
  const [colorC, ctx] = make()
  const [glowC, gctx] = make()
  ctx.fillStyle = style.base
  ctx.fillRect(0, 0, W, H)
  gctx.fillStyle = '#1a1f2e'
  gctx.fillRect(0, 0, W, H)
  const groundY = H - 58
  // wall texture: full detail on the color map, faint on the glow map (night illumination)
  {
    const tmp = document.createElement('canvas')
    tmp.width = W
    tmp.height = H
    const tctx = tmp.getContext('2d')
    drawWallTexture(tctx, W, H, style, cols, rows, isFactory)
    ctx.drawImage(tmp, 0, 0)
    gctx.globalAlpha = 0.4
    gctx.drawImage(tmp, 0, 0)
    gctx.globalAlpha = 1
  }
  if (isFactory) {
    ctx.fillStyle = 'rgba(0,0,0,0.3)'
    for (let i = 0; i < 8; i++) ctx.fillRect(Math.random() * W, Math.random() * H, 3, 9)
    const gh = 52
    const gw = W * 0.4
    const gx = (W - gw) / 2
    ctx.fillStyle = '#4a525e'
    ctx.fillRect(gx, groundY - gh, gw, gh)
    ctx.strokeStyle = 'rgba(15,17,22,0.9)'
    ctx.lineWidth = 2
    for (let x = gx + 7; x < gx + gw; x += 9) {
      ctx.beginPath()
      ctx.moveTo(x, groundY - gh + 2)
      ctx.lineTo(x, groundY - 4)
      ctx.stroke()
    }
    ctx.fillStyle = '#20242c'
    ctx.fillRect(0, groundY - gh - 8, W, 8)
    for (let i = 0; i < 4; i++) {
      const x = 8 + Math.random() * (W - 20)
      const y = Math.random() * (groundY - gh - 30)
      ctx.fillStyle = 'rgba(150,160,175,0.6)'
      ctx.fillRect(x, y, 8, 6)
      gctx.fillStyle = '#9aa4b0'
      gctx.fillRect(x, y, 8, 6)
    }
    gctx.fillStyle = '#ffe8b0'
    gctx.fillRect(0, groundY - gh - 16, W, 4)
    ctx.fillStyle = '#0a0a10'
    ctx.fillRect(0, groundY - gh - 18, W, 8)
    ctx.fillStyle = 'rgba(0,0,0,0.45)'
    ctx.fillRect(0, H - 6, W, 6)
    return [colorC, glowC]
  }
  const winTop = 8
  const winH = groundY - winTop - 8
  const floorH = winH / rows
  const colW = W / cols
  const winState = (roll) => {
    if (roll < 0.34) return 'off'
    if (roll < 0.34 + style.lit * 0.75) return 'lit'
    if (roll < 0.86) return 'glass'
    return 'cool'
  }
  const winColor = (state) => {
    if (state === 'off') return 'rgba(0,0,0,0.6)'
    if (state === 'lit') return style.win[Math.random() > 0.5 ? 0 : 1]
    if (state === 'glass') return '#0a2434'
    return '#7ae8ff'
  }
  if (style.bands) {
    for (let r = 0; r < rows; r++) {
      const y = winTop + r * floorH + floorH * 0.18
      const bh = floorH * 0.6
      const state = Math.random() < style.lit ? 'lit' : 'off'
      const col = winColor(state)
      ctx.fillStyle = col
      ctx.fillRect(2, y, W - 4, bh)
      if (state === 'lit') {
        gctx.fillStyle = col
        gctx.fillRect(2, y, W - 4, bh)
      }
      ctx.fillStyle = 'rgba(0,0,0,0.5)'
      ctx.fillRect(2, y + bh, W - 4, 2)
    }
  } else {
    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        const x = col * colW + colW * 0.14
        const y = winTop + r * floorH + floorH * 0.16
        const ww = colW * 0.72
        const wh = Math.min(floorH * 0.6, 13)
        const state = winState(Math.random())
        const wcol = winColor(state)
        ctx.fillStyle = wcol
        ctx.fillRect(x, y, ww, wh)
        if (state === 'lit' || state === 'cool') {
          gctx.fillStyle = wcol
          gctx.fillRect(x, y, ww, wh)
        }
        ctx.fillStyle = 'rgba(255,255,255,0.05)'
        ctx.fillRect(x, y, ww, 1)
        if (Math.random() < 0.16) {
          ctx.fillStyle = '#555a62'
          ctx.fillRect(x + ww * 0.2, y + wh + 1, ww * 0.6, 4)
        }
        if (Math.random() < 0.1) {
          const len = 14 + Math.random() * 22
          const grad = ctx.createLinearGradient(0, y + wh, 0, y + wh + len)
          grad.addColorStop(0, 'rgba(0,0,0,0.2)')
          grad.addColorStop(1, 'rgba(0,0,0,0)')
          ctx.fillStyle = grad
          ctx.fillRect(x + ww * 0.75, y + wh, 2, len)
        }
      }
    }
  }
  ctx.fillStyle = 'rgba(255,255,255,0.07)'
  ctx.fillRect(0, 0, W, 4)
  ctx.fillStyle = 'rgba(0,0,0,0.45)'
  ctx.fillRect(0, 4, W, 2)
  // shopfront panes (entrance is a separate 3D mesh on one face)
  ctx.fillStyle = 'rgba(0,0,0,0.5)'
  ctx.fillRect(0, groundY - 2, W, 4)
  const panes = 3
  const pw = W / panes
  for (let p = 0; p < panes; p++) {
    const x = p * pw + 4
    if (Math.random() < 0.22) {
      ctx.fillStyle = '#3a3e46'
      ctx.fillRect(x, groundY, pw - 8, 52)
      ctx.fillStyle = 'rgba(0,0,0,0.45)'
      for (let yy = groundY + 5; yy < groundY + 52; yy += 6) ctx.fillRect(x + 3, yy, pw - 14, 2)
    } else {
      const lit = Math.random() < 0.7
      const col = lit ? style.shop[0] : style.shop[1]
      ctx.fillStyle = col
      ctx.fillRect(x, groundY, pw - 8, 52)
      if (lit) {
        gctx.fillStyle = col
        gctx.fillRect(x, groundY, pw - 8, 52)
      }
      ctx.fillStyle = 'rgba(15,15,20,0.85)'
      ctx.fillRect(x + 2, groundY, 2, 52)
      ctx.fillRect(x + pw - 10, groundY, 2, 52)
      ctx.fillRect(x + 2, groundY + 24, pw - 12, 3)
      ctx.fillStyle = 'rgba(255,255,255,0.14)'
      ctx.fillRect(x + 5, groundY + 4, pw - 16, 16)
    }
  }
  ctx.fillStyle = 'rgba(0,0,0,0.5)'
  ctx.fillRect(0, H - 6, W, 6)
  return [colorC, glowC]
}

function makeSignCanvas() {
  const W = 128, H = 48
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')
  const palettes = [
    ['#ff2d95', '#ffffff'], ['#2dffd5', '#111111'], ['#ffe14a', '#222222'],
    ['#ff6a3a', '#ffffff'], ['#3aff6a', '#111111'], ['#3a6aff', '#ffffff'],
    ['#ff3a6a', '#ffffff'], ['#8aff3a', '#111111']
  ]
  const [bg, fg] = palettes[Math.floor(Math.random() * palettes.length)]
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)
  ctx.fillStyle = 'rgba(0,0,0,0.25)'
  ctx.fillRect(0, H - 7, W, 7)
  const nGlyphs = 4 + Math.floor(Math.random() * 3)
  const gw = W / (nGlyphs + 1)
  ctx.fillStyle = fg
  for (let i = 0; i < nGlyphs; i++) {
    const gx = gw * 0.45 + i * gw + (Math.random() - 0.5) * 4
    const bars = 2 + Math.floor(Math.random() * 2)
    for (let b = 0; b < bars; b++) {
      ctx.fillRect(gx + b * 4, 8, 3, H - 16)
    }
    if (Math.random() > 0.4) {
      const hy = 12 + Math.floor(Math.random() * (H - 30))
      ctx.fillRect(gx - 2, hy, bars * 4 + 4, 3)
    }
  }
  ctx.fillStyle = 'rgba(255,255,255,0.8)'
  for (let i = 0; i < 18; i++) ctx.fillRect(Math.random() * W, Math.random() * H, 1, 1)
  return c
}

// big animated-looking neon billboard for the Blender airship's side panels
function makeAirshipAdCanvas() {
  const W = 768, H = 200
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')
  const grad = ctx.createLinearGradient(0, 0, W, H)
  grad.addColorStop(0, '#180a32')
  grad.addColorStop(0.55, '#2c0f47')
  grad.addColorStop(1, '#091b34')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, W, H)
  // scanlines
  ctx.fillStyle = 'rgba(255,255,255,0.035)'
  for (let y = 0; y < H; y += 5) ctx.fillRect(0, y, W, 1)
  // neon frame
  ctx.lineWidth = 10
  ctx.strokeStyle = '#35e6ff'
  ctx.strokeRect(7, 7, W - 14, H - 14)
  ctx.lineWidth = 4
  ctx.strokeStyle = '#ff3fa8'
  ctx.strokeRect(20, 20, W - 40, H - 40)
  // diagonal accent slabs on the right
  ctx.save()
  ctx.beginPath()
  ctx.rect(W * 0.64, 34, W * 0.32, H - 68)
  ctx.clip()
  ctx.fillStyle = 'rgba(53,230,255,0.16)'
  for (let i = -4; i < 14; i++) {
    ctx.beginPath()
    ctx.moveTo(W * 0.62 + i * 44, H)
    ctx.lineTo(W * 0.62 + i * 44 + 20, H)
    ctx.lineTo(W * 0.62 + i * 44 + 64, 0)
    ctx.lineTo(W * 0.62 + i * 44 + 44, 0)
    ctx.closePath()
    ctx.fill()
  }
  ctx.restore()
  // main type
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#ff3fa8'
  ctx.font = '900 88px "Arial Black", "DejaVu Sans", sans-serif'
  ctx.fillText('NOVA', 44, 86)
  ctx.fillStyle = '#fff3fb'
  ctx.font = '700 38px "Courier New", monospace'
  ctx.fillText('NEON DISTRICT', 52, 150)
  ctx.fillStyle = '#35e6ff'
  ctx.font = '700 25px "Courier New", monospace'
  ctx.fillText('AURORA NIGHTS  //  24H', 388, 116)
  ctx.fillStyle = '#ffe35a'
  ctx.font = '700 22px "Courier New", monospace'
  ctx.fillText('SKYLINE TRANSIT  ·  LOOP LINE', 388, 154)
  // bulb dots
  for (let i = 0; i < 20; i++) {
    ctx.fillStyle = i % 2 ? '#35e6ff' : '#ff5fc0'
    ctx.beginPath()
    ctx.arc(36 + i * 36.6, 186, 4, 0, Math.PI * 2)
    ctx.fill()
  }
  return c
}

function makeRoofCanvas() {
  const S = 256
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')
  // bright asphalt base so the roof clearly reads as the building top
  const g = ctx.createLinearGradient(0, 0, S, S)
  g.addColorStop(0, '#5d6176')
  g.addColorStop(0.5, '#4e5264')
  g.addColorStop(1, '#3e4252')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, S, S)
  // bold tarmac patches (large soft contrast shapes)
  for (let i = 0; i < 12; i++) {
    const x = Math.random() * S, y = Math.random() * S
    const r = 18 + Math.random() * 40
    const pg = ctx.createRadialGradient(x, y, 0, x, y, r)
    pg.addColorStop(0, Math.random() < 0.5 ? 'rgba(35,38,50,0.22)' : 'rgba(110,116,140,0.18)')
    pg.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = pg
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
  // wide tar membrane seams
  for (let y = 14; y < S; y += 30) {
    ctx.beginPath()
    for (let x = 0; x <= S; x += 10) {
      const yy = y + Math.sin(x * 0.25 + y) * 2
      if (x === 0) ctx.moveTo(x, yy)
      else ctx.lineTo(x, yy)
    }
    ctx.strokeStyle = 'rgba(15,16,24,0.65)'
    ctx.lineWidth = 4
    ctx.stroke()
    ctx.beginPath()
    for (let x = 0; x <= S; x += 10) {
      const yy = y + 7 + Math.sin(x * 0.25 + y + 1) * 2
      if (x === 0) ctx.moveTo(x, yy)
      else ctx.lineTo(x, yy)
    }
    ctx.strokeStyle = 'rgba(150,158,182,0.16)'
    ctx.lineWidth = 2
    ctx.stroke()
  }
  // coarse gravel (2px dots)
  for (let i = 0; i < 4200; i++) {
    const s = 1 + Math.random() * 1.6
    ctx.fillStyle = Math.random() < 0.6
      ? `rgba(205,210,225,${0.09 + Math.random() * 0.14})`
      : `rgba(25,28,40,${0.1 + Math.random() * 0.15})`
    ctx.fillRect(Math.random() * S, Math.random() * S, s, s)
  }
  // bold puddles
  for (let i = 0; i < 10; i++) {
    const x = Math.random() * S, y = Math.random() * S
    const r = 8 + Math.random() * 18
    const pg = ctx.createRadialGradient(x, y, 0, x, y, r)
    pg.addColorStop(0, 'rgba(10,12,22,0.5)')
    pg.addColorStop(0.75, 'rgba(10,12,22,0.22)')
    pg.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = pg
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
  // AC pad stains
  for (let i = 0; i < 4; i++) {
    const x = 10 + Math.random() * (S - 44), y = 10 + Math.random() * (S - 34)
    ctx.fillStyle = 'rgba(15,17,26,0.45)'
    ctx.fillRect(x, y, 24, 16)
    ctx.fillStyle = 'rgba(255,255,255,0.1)'
    ctx.fillRect(x + 2, y + 2, 18, 12)
  }
  // oxidation streaks
  for (let i = 0; i < 14; i++) {
    const x = Math.random() * S
    const y0 = Math.random() * S
    const len = 14 + Math.random() * 34
    const og = ctx.createLinearGradient(0, y0, 0, y0 + len)
    og.addColorStop(0, 'rgba(130,115,85,0.3)')
    og.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = og
    ctx.fillRect(x, y0, 2.5, len)
  }
  // roof edge catchlight (bright rim reads the building top against the sky)
  const edge = 12
  const eg = ctx.createLinearGradient(0, 0, 0, edge)
  eg.addColorStop(0, 'rgba(215,225,250,0.34)')
  eg.addColorStop(1, 'rgba(215,225,250,0)')
  ctx.fillStyle = eg
  ctx.fillRect(0, 0, S, edge)
  ctx.fillRect(0, S - edge, S, edge)
  const eh = ctx.createLinearGradient(0, 0, edge, 0)
  eh.addColorStop(0, 'rgba(215,225,250,0.34)')
  eh.addColorStop(1, 'rgba(215,225,250,0)')
  ctx.fillStyle = eh
  ctx.fillRect(0, 0, edge, S)
  ctx.fillRect(S - edge, 0, edge, S)
  // bold vents
  for (let i = 0; i < 9; i++) {
    const x = 6 + Math.random() * (S - 12), y = 6 + Math.random() * (S - 12)
    const s = 6 + Math.random() * 5
    if (Math.random() < 0.5) {
      ctx.fillStyle = 'rgba(20,22,32,0.9)'
      ctx.fillRect(x, y, s, s)
      ctx.fillStyle = 'rgba(255,255,255,0.12)'
      ctx.fillRect(x + 1.5, y + 1.5, s * 0.4, s * 0.4)
    } else {
      ctx.fillStyle = 'rgba(20,22,32,0.9)'
      ctx.beginPath()
      ctx.arc(x, y, s / 2, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = 'rgba(255,255,255,0.1)'
      ctx.beginPath()
      ctx.arc(x - s * 0.12, y - s * 0.12, s * 0.22, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  return c
}

function makeSteelCanvas() {
  const S = 128
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')
  // galvanized steel base
  ctx.fillStyle = '#79828e'
  ctx.fillRect(0, 0, S, S)
  // weld / pipe-section rings (horizontal bands wrap around each member)
  for (let y = 0; y < S; y += 10) {
    ctx.fillStyle = 'rgba(40,46,58,0.25)'
    ctx.fillRect(0, y, S, 1.5)
    ctx.fillStyle = 'rgba(200,210,225,0.12)'
    ctx.fillRect(0, y + 2, S, 1)
  }
  // mottled steel patches
  for (let i = 0; i < 40; i++) {
    const x = Math.random() * S, y = Math.random() * S
    const r = 5 + Math.random() * 12
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, Math.random() < 0.5 ? 'rgba(50,58,72,0.2)' : 'rgba(180,192,210,0.16)')
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
  // rust streaks (vertical = along the member)
  for (let i = 0; i < 18; i++) {
    const x = Math.random() * S
    const y0 = Math.random() * S * 0.6
    const len = 14 + Math.random() * 40
    const g = ctx.createLinearGradient(0, y0, 0, y0 + len)
    g.addColorStop(0, 'rgba(140,90,50,0.3)')
    g.addColorStop(1, 'rgba(140,90,50,0)')
    ctx.fillStyle = g
    ctx.fillRect(x, y0, 1.2, len)
  }
  // grain
  for (let i = 0; i < 2400; i++) {
    ctx.fillStyle = Math.random() < 0.5
      ? `rgba(220,228,240,${0.03 + Math.random() * 0.06})`
      : `rgba(30,36,48,${0.04 + Math.random() * 0.07})`
    ctx.fillRect(Math.random() * S, Math.random() * S, 1, 1)
  }
  return c
}

// ---------- landmark textures ----------

function makePanelCanvas() {
  const S = 256
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')
  const g = ctx.createLinearGradient(0, 0, 0, S)
  g.addColorStop(0, '#5f6b80')
  g.addColorStop(0.5, '#4d586c')
  g.addColorStop(1, '#414b5e')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, S, S)
  // vertical cladding seams
  for (let x = 0; x < S; x += 32) {
    ctx.fillStyle = 'rgba(18,22,32,0.55)'
    ctx.fillRect(x, 0, 2, S)
    ctx.fillStyle = 'rgba(210,220,240,0.14)'
    ctx.fillRect(x + 2, 0, 1, S)
  }
  // horizontal joint lines
  for (let y = 0; y < S; y += 42) {
    ctx.fillStyle = 'rgba(15,18,28,0.5)'
    ctx.fillRect(0, y, S, 2.5)
    ctx.fillStyle = 'rgba(215,225,245,0.16)'
    ctx.fillRect(0, y + 2.5, S, 1)
  }
  // rivets at panel intersections
  ctx.fillStyle = 'rgba(190,200,220,0.35)'
  for (let y = 21; y < S; y += 42) {
    for (let x = 16; x < S; x += 32) {
      ctx.beginPath()
      ctx.arc(x, y, 1.4, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  // mottled oxidation
  for (let i = 0; i < 26; i++) {
    const x = Math.random() * S, y = Math.random() * S
    const r = 8 + Math.random() * 22
    const mg = ctx.createRadialGradient(x, y, 0, x, y, r)
    mg.addColorStop(0, Math.random() < 0.5 ? 'rgba(120,135,160,0.14)' : 'rgba(25,30,42,0.16)')
    mg.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = mg
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
  // grime streaks dripping from joints
  for (let i = 0; i < 12; i++) {
    const x = Math.random() * S
    const y0 = Math.floor(Math.random() * 6) * 42
    const len = 16 + Math.random() * 30
    const sg = ctx.createLinearGradient(0, y0, 0, y0 + len)
    sg.addColorStop(0, 'rgba(20,24,34,0.25)')
    sg.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = sg
    ctx.fillRect(x, y0, 1.6, len)
  }
  // fine grain
  for (let i = 0; i < 2400; i++) {
    ctx.fillStyle = Math.random() < 0.5
      ? `rgba(220,228,244,${0.03 + Math.random() * 0.05})`
      : `rgba(12,16,24,${0.04 + Math.random() * 0.06})`
    ctx.fillRect(Math.random() * S, Math.random() * S, 1, 1)
  }
  return c
}

function makeRoofRibCanvas() {
  const S = 128
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  g.addColorStop(0, '#5a6680')
  g.addColorStop(1, '#3c455a')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, S, S)
  // radial ribs
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2
    ctx.strokeStyle = 'rgba(18,22,32,0.6)'
    ctx.lineWidth = 2.5
    ctx.beginPath()
    ctx.moveTo(64 + Math.cos(a) * 6, 64 + Math.sin(a) * 6)
    ctx.lineTo(64 + Math.cos(a) * 64, 64 + Math.sin(a) * 64)
    ctx.stroke()
    ctx.strokeStyle = 'rgba(200,212,235,0.18)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(64 + Math.cos(a + 0.12) * 6, 64 + Math.sin(a + 0.12) * 6)
    ctx.lineTo(64 + Math.cos(a + 0.12) * 64, 64 + Math.sin(a + 0.12) * 64)
    ctx.stroke()
  }
  // ring seams
  for (const r of [22, 40, 56]) {
    ctx.beginPath()
    ctx.arc(64, 64, r, 0, Math.PI * 2)
    ctx.strokeStyle = 'rgba(15,18,28,0.55)'
    ctx.lineWidth = 2
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(64, 64, r + 1.5, 0, Math.PI * 2)
    ctx.strokeStyle = 'rgba(205,216,240,0.14)'
    ctx.lineWidth = 1
    ctx.stroke()
  }
  for (let i = 0; i < 700; i++) {
    ctx.fillStyle = Math.random() < 0.5
      ? `rgba(210,220,240,${0.03 + Math.random() * 0.05})`
      : `rgba(10,14,22,${0.05 + Math.random() * 0.08})`
    ctx.fillRect(Math.random() * S, Math.random() * S, 1, 1)
  }
  return c
}

function makeStoneCanvas() {
  const S = 256
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#31353f'
  ctx.fillRect(0, 0, S, S)
  const bh = 32, bl = 44
  for (let y = 0; y < S; y += bh) {
    const off = (Math.floor(y / bh) % 2) * (bl / 2)
    for (let x = -bl; x < S + bl; x += bl) {
      const v = 0.72 + Math.random() * 0.55
      ctx.fillStyle = `rgb(${Math.floor(104 * v)},${Math.floor(110 * v)},${Math.floor(126 * v)})`
      ctx.fillRect(x + off + 1.5, y + 1.5, bl - 3, bh - 3)
      ctx.fillStyle = 'rgba(255,255,255,0.09)'
      ctx.fillRect(x + off + 1.5, y + 1.5, bl - 3, 2)
      ctx.fillStyle = 'rgba(0,0,0,0.2)'
      ctx.fillRect(x + off + 1.5, y + bh - 3.5, bl - 3, 2)
      ctx.fillRect(x + off + bl - 3.5, y + 1.5, 2, bh - 3)
      for (let i = 0; i < 26; i++) {
        ctx.fillStyle = Math.random() < 0.5
          ? `rgba(255,255,255,${0.03 + Math.random() * 0.05})`
          : `rgba(0,0,0,${0.04 + Math.random() * 0.06})`
        ctx.fillRect(x + off + 2 + Math.random() * (bl - 5), y + 2 + Math.random() * (bh - 5), 1, 1)
      }
    }
  }
  // water stains running down from the top
  for (let i = 0; i < 16; i++) {
    const x = Math.random() * S
    const y0 = 4 + Math.random() * 30
    const len = 20 + Math.random() * 50
    const sg = ctx.createLinearGradient(0, y0, 0, y0 + len)
    sg.addColorStop(0, 'rgba(10,14,20,0.22)')
    sg.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = sg
    ctx.fillRect(x, y0, 1.6 + Math.random(), len)
  }
  // bottom grime build-up
  const gB = ctx.createLinearGradient(0, S, 0, S - 60)
  gB.addColorStop(0, 'rgba(0,0,0,0.3)')
  gB.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = gB
  ctx.fillRect(0, S - 60, S, 60)
  // mossy patches
  for (let i = 0; i < 10; i++) {
    const x = Math.random() * S, y = Math.random() * S
    const r = 6 + Math.random() * 14
    const mg = ctx.createRadialGradient(x, y, 0, x, y, r)
    mg.addColorStop(0, `rgba(60,90,70,${0.12 + Math.random() * 0.1})`)
    mg.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = mg
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
  return c
}

function makeRippleCanvas() {
  const S = 256
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#0d3a50'
  ctx.fillRect(0, 0, S, S)
  // concentric ripples
  for (let r = 12; r < 130; r += 9 + Math.random() * 6) {
    ctx.beginPath()
    ctx.arc(128, 128, r, 0, Math.PI * 2)
    ctx.strokeStyle = `rgba(140,225,255,${0.08 + Math.random() * 0.14})`
    ctx.lineWidth = 1.5 + Math.random() * 1.5
    ctx.stroke()
  }
  // radial shimmer streaks
  for (let i = 0; i < 26; i++) {
    const a = Math.random() * Math.PI * 2
    const r0 = 20 + Math.random() * 40
    const r1 = r0 + 25 + Math.random() * 55
    ctx.beginPath()
    ctx.moveTo(128 + Math.cos(a) * r0, 128 + Math.sin(a) * r0)
    ctx.lineTo(128 + Math.cos(a) * r1, 128 + Math.sin(a) * r1)
    ctx.strokeStyle = `rgba(170,235,255,${0.05 + Math.random() * 0.09})`
    ctx.lineWidth = 1 + Math.random() * 2
    ctx.stroke()
  }
  // bright center glow
  const cg = ctx.createRadialGradient(128, 128, 0, 128, 128, 70)
  cg.addColorStop(0, 'rgba(150,230,255,0.5)')
  cg.addColorStop(1, 'rgba(120,210,255,0)')
  ctx.fillStyle = cg
  ctx.fillRect(0, 0, S, S)
  // sparkle dots
  for (let i = 0; i < 160; i++) {
    const a = Math.random() * Math.PI * 2
    const r = Math.random() * 125
    ctx.fillStyle = `rgba(210,245,255,${0.15 + Math.random() * 0.4})`
    ctx.fillRect(128 + Math.cos(a) * r, 128 + Math.sin(a) * r, 1.5, 1.5)
  }
  return c
}

function makeBarkCanvas() {
  const S = 128
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#6b5744'
  ctx.fillRect(0, 0, S, S)
  // vertical bark furrows
  for (let i = 0; i < 42; i++) {
    const x = Math.random() * S
    const w = 1 + Math.random() * 2.5
    const light = Math.random() < 0.4
    ctx.fillStyle = light
      ? `rgba(160,135,105,${0.25 + Math.random() * 0.3})`
      : `rgba(52,40,30,${0.3 + Math.random() * 0.35})`
    ctx.fillRect(x, 0, w, S)
    for (let j = 0; j < 3; j++) {
      ctx.fillRect(x + (Math.random() - 0.5) * 3, Math.random() * S, w, 4 + Math.random() * 10)
    }
  }
  // knots
  for (let i = 0; i < 3; i++) {
    const x = 12 + Math.random() * (S - 24)
    const y = 16 + Math.random() * (S - 32)
    ctx.fillStyle = 'rgba(40,30,22,0.8)'
    ctx.beginPath()
    ctx.ellipse(x, y, 3, 5, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = 'rgba(30,22,16,0.5)'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.ellipse(x, y, 5.5, 8, 0, 0, Math.PI * 2)
    ctx.stroke()
  }
  // lichen speckle
  for (let i = 0; i < 90; i++) {
    ctx.fillStyle = `rgba(150,160,130,${0.08 + Math.random() * 0.12})`
    ctx.fillRect(Math.random() * S, Math.random() * S, 1.5, 1.5)
  }
  return c
}

function makeFoliageCanvas() {
  const S = 128
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#47854f'
  ctx.fillRect(0, 0, S, S)
  const shades = ['#5c9c62', '#3c7446', '#6aa968', '#35623c', '#549459']
  for (let i = 0; i < 70; i++) {
    const x = Math.random() * S, y = Math.random() * S
    const r = 4 + Math.random() * 12
    ctx.fillStyle = shades[Math.floor(Math.random() * shades.length)]
    ctx.globalAlpha = 0.25 + Math.random() * 0.4
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalAlpha = 1
  // moonlit rim on the upper edge
  const topG = ctx.createLinearGradient(0, 0, 0, S)
  topG.addColorStop(0, 'rgba(190,230,180,0.35)')
  topG.addColorStop(0.35, 'rgba(190,230,180,0)')
  ctx.fillStyle = topG
  ctx.fillRect(0, 0, S, S)
  // fine leaf speckle
  for (let i = 0; i < 1400; i++) {
    ctx.fillStyle = Math.random() < 0.5
      ? `rgba(200,240,190,${0.06 + Math.random() * 0.1})`
      : `rgba(20,50,30,${0.08 + Math.random() * 0.12})`
    ctx.fillRect(Math.random() * S, Math.random() * S, 1, 1)
  }
  return c
}

// ---------- car models (forward = +z) ----------

function makeSedan(color, wheelGeo, wheelMat) {
  const g = new THREE.Group()
  const bodyMat = new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.5 })
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x9fd8ff, roughness: 0.15, metalness: 0.2, transparent: true, opacity: 0.55
  })
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.5, 2.0), bodyMat)
  body.position.y = 0.42
  g.add(body)
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.42, 1.1), glassMat)
  cabin.position.set(0, 0.85, -0.15)
  g.add(cabin)
  const hood = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.22, 0.9), bodyMat)
  hood.position.set(0, 0.62, 0.55)
  g.add(hood)
  const front = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.18, 1.0), bodyMat)
  front.position.set(0, 0.45, 1.0)
  g.add(front)
  const lightMat = new THREE.MeshStandardMaterial({ color: 0xfff2c8, emissive: 0xffe88a, emissiveIntensity: 0.9 })
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x8a1a12, emissive: 0xff2211, emissiveIntensity: 0.6 })
  for (const sx of [0.36, -0.36]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.06), lightMat)
    hl.position.set(sx, 0.42, 1.0)
    g.add(hl)
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.06), tailMat)
    tl.position.set(sx, 0.42, -1.0)
    g.add(tl)
  }
  const wheels = []
  for (const [wx, wz] of [[0.55, 0.62], [0.55, -0.62], [-0.55, 0.62], [-0.55, -0.62]]) {
    const w = new THREE.Mesh(wheelGeo, wheelMat)
    w.rotation.x = Math.PI / 2
    w.position.set(wx, 0.22, wz)
    g.add(w)
    wheels.push(w)
  }
  return { group: g, wheels }
}

function makeTaxi(wheelGeo, wheelMat) {
  const t = makeSedan(0xf5b400, wheelGeo, wheelMat)
  const signMat = new THREE.MeshStandardMaterial({
    color: 0xfff6d8, emissive: 0xffe08a, emissiveIntensity: 1.1
  })
  const sign = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.2, 0.3), signMat)
  sign.position.set(0, 1.12, -0.1)
  t.group.add(sign)
  return t
}

function makeBus(color, wheelGeo, wheelMat) {
  const g = new THREE.Group()
  const bodyMat = new THREE.MeshStandardMaterial({ color, roughness: 0.4, metalness: 0.3 })
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xa8d8f8, roughness: 0.15, metalness: 0.2, transparent: true, opacity: 0.55
  })
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.95, 2.6), bodyMat)
  body.position.y = 0.75
  g.add(body)
  const band = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.5, 2.45), glassMat)
  band.position.y = 1.25
  g.add(band)
  const lightMat = new THREE.MeshStandardMaterial({ color: 0xfff2c8, emissive: 0xffe88a, emissiveIntensity: 0.9 })
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x8a1a12, emissive: 0xff2211, emissiveIntensity: 0.6 })
  for (const sx of [0.42, -0.42]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.06), lightMat)
    hl.position.set(sx, 0.8, 1.3)
    g.add(hl)
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.16, 0.06), tailMat)
    tl.position.set(sx, 0.8, -1.3)
    g.add(tl)
  }
  const wheels = []
  for (const [wx, wz] of [[0.72, 0.75], [0.72, -0.75], [-0.72, 0.75], [-0.72, -0.75]]) {
    const w = new THREE.Mesh(wheelGeo, wheelMat)
    w.rotation.x = Math.PI / 2
    w.position.set(wx, 0.24, wz)
    g.add(w)
    wheels.push(w)
  }
  return { group: g, wheels }
}

function makeTruck(wheelGeo, wheelMat) {
  const g = new THREE.Group()
  const cabMat = new THREE.MeshStandardMaterial({ color: 0x3a8a4a, roughness: 0.45, metalness: 0.3 })
  const cargoMat = new THREE.MeshStandardMaterial({ color: 0x9aa4ae, roughness: 0.6, metalness: 0.35 })
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xa8d8f8, roughness: 0.15, metalness: 0.2, transparent: true, opacity: 0.55
  })
  const cab = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.9, 1.1), cabMat)
  cab.position.set(0, 0.85, 0.85)
  g.add(cab)
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.5, 1.05), glassMat)
  windshield.position.set(0, 0.95, 0.42)
  g.add(windshield)
  const cargo = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.2, 1.65), cargoMat)
  cargo.position.set(0, 0.95, -0.35)
  g.add(cargo)
  const lightMat = new THREE.MeshStandardMaterial({ color: 0xfff2c8, emissive: 0xffe88a, emissiveIntensity: 0.9 })
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x8a1a12, emissive: 0xff2211, emissiveIntensity: 0.6 })
  for (const sx of [0.35, -0.35]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.06), lightMat)
    hl.position.set(sx, 0.85, 1.3)
    g.add(hl)
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.06), tailMat)
    tl.position.set(sx, 0.85, -1.3)
    g.add(tl)
  }
  const wheels = []
  for (const [wx, wz] of [[0.72, 0.7], [0.72, -0.7], [-0.72, 0.7], [-0.72, -0.7]]) {
    const w = new THREE.Mesh(wheelGeo, wheelMat)
    w.rotation.x = Math.PI / 2
    w.position.set(wx, 0.24, wz)
    g.add(w)
    wheels.push(w)
  }
  return { group: g, wheels }
}

// ---------- detailed building kit (tiled facades + shop displays + billboards) ----------

const FACADE_TILE_W = 3.4
const FACADE_TILE_H = 6.4

const FACADE_STYLES = [
  {
    kind: 'glass', base: '#31445f', wall: '#243247', frame: '#0c141f',
    glassMid: '#15364f', litA: '#dc9a52', litB: '#ffe0b0', lit: 0.46,
    coolA: '#63b2e6', coolB: '#d4f2ff',
    trim: [0.17, 0.22, 0.3], accent: [0.24, 0.78, 1.0], metal: [0.24, 0.29, 0.36],
    neon: [[0.22, 1.55, 2.0], [1.7, 0.45, 1.35], [0.3, 0.85, 2.2]]
  },
  {
    kind: 'warm', base: '#57525a', wall: '#463f48', frame: '#151110',
    glassMid: '#172c3a', litA: '#e09648', litB: '#ffdca6', lit: 0.48,
    coolA: '#6b9cbc', coolB: '#c9e4f2',
    trim: [0.26, 0.22, 0.2], accent: [1.0, 0.56, 0.26], metal: [0.2, 0.19, 0.19],
    neon: [[1.9, 0.86, 0.3], [1.6, 1.15, 0.65], [1.65, 0.4, 1.0]]
  },
  {
    kind: 'teal', base: '#23484e', wall: '#193338', frame: '#091317',
    glassMid: '#133c45', litA: '#8fd6c2', litB: '#d8fff0', lit: 0.44,
    coolA: '#3fa99a', coolB: '#b0f0e4',
    trim: [0.12, 0.26, 0.29], accent: [0.14, 0.88, 0.84], metal: [0.16, 0.28, 0.31],
    neon: [[0.22, 1.75, 1.45], [0.25, 1.2, 2.0], [1.1, 0.42, 2.0]]
  },
  {
    kind: 'deco', base: '#55504a', wall: '#433e38', frame: '#17130f',
    glassMid: '#193242', litA: '#dc9946', litB: '#ffd594', lit: 0.46,
    coolA: '#6e4f38', coolB: '#a37952',
    trim: [0.3, 0.26, 0.2], accent: [1.35, 0.66, 0.25], metal: [0.27, 0.24, 0.2],
    neon: [[2.0, 1.15, 0.34], [2.1, 0.64, 0.25], [0.25, 1.35, 1.75]]
  },
  {
    kind: 'brick', base: '#64392e', wall: '#562e24', frame: '#160f0c',
    glassMid: '#162c39', litA: '#dc9044', litB: '#ffd092', lit: 0.42,
    coolA: '#5d8099', coolB: '#b2cedd',
    trim: [0.24, 0.17, 0.14], accent: [1.3, 0.45, 0.25], metal: [0.14, 0.13, 0.12],
    neon: [[1.9, 0.72, 0.3], [1.9, 0.32, 0.26], [0.3, 1.1, 1.5]]
  },
  {
    kind: 'factory', base: '#4e565e', wall: '#3c444b', frame: '#14181c',
    glassMid: '#1b343c', litA: '#98bca9', litB: '#d4ead8', lit: 0.38,
    coolA: '#4c7886', coolB: '#a2c8d2',
    trim: [0.2, 0.22, 0.25], accent: [0.95, 0.62, 0.26], metal: [0.22, 0.25, 0.28],
    neon: [[1.8, 0.75, 0.25], [0.4, 1.35, 0.55], [0.25, 1.0, 1.4]]
  }
]

function cityRand(seed) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6D2B79F5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function hexRgba(hex, a = 1) {
  const h = hex.replace('#', '')
  const n = parseInt(h.length === 3 ? h.split('').map((x) => x + x).join('') : h, 16)
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`
}

function makeKitTexture(canvas, repeat = true, aniso = 8) {
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = aniso
  if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  return tex
}

// 256x256 tile = 2 window bays x 2 floors. Vertically/horizontally tileable.
function makeFacadeTile(styleIdx, variant) {
  const style = FACADE_STYLES[styleIdx]
  const kind = style.kind
  const rnd = cityRand(1301 + styleIdx * 733 + variant * 977)
  const S = 256
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')
  const gC = document.createElement('canvas')
  gC.width = gC.height = S
  const gctx = gC.getContext('2d')

  ctx.fillStyle = style.base
  ctx.fillRect(0, 0, S, S)
  gctx.fillStyle = '#000000'
  gctx.fillRect(0, 0, S, S)

  const windowFrame = (x, y, w, h, mullionsX = 1, mullionsY = 1) => {
    ctx.strokeStyle = style.frame
    ctx.lineWidth = 4
    ctx.strokeRect(x + 2, y + 2, w - 4, h - 4)
    ctx.lineWidth = 2
    for (let i = 1; i <= mullionsX; i++) {
      const mx = x + (w * i) / (mullionsX + 1)
      ctx.beginPath(); ctx.moveTo(mx, y + 2); ctx.lineTo(mx, y + h - 2); ctx.stroke()
    }
    for (let i = 1; i <= mullionsY; i++) {
      const my = y + (h * i) / (mullionsY + 1)
      ctx.beginPath(); ctx.moveTo(x + 2, my); ctx.lineTo(x + w - 2, my); ctx.stroke()
    }
  }

  const litWindow = (x, y, w, h, lit, opts = {}) => {
    const curtains = opts.curtains ?? rnd() < 0.6
    const blinds = opts.blinds ?? rnd() < 0.35
    const useCool = lit && style.coolA && rnd() < (kind === 'glass' || kind === 'teal' ? 0.46 : 0.2)
    const winA = useCool ? style.coolA : style.litA
    const winB = useCool ? style.coolB : style.litB
    ctx.fillStyle = style.frame
    ctx.fillRect(x - 2, y - 2, w + 4, h + 4)
    const g = ctx.createLinearGradient(x, y, x + w * 0.6, y + h)
    if (lit) {
      g.addColorStop(0, winA)
      g.addColorStop(0.55, winB)
      g.addColorStop(1, opts.dim ? hexRgba(winA, 0.72) : winA)
    } else {
      g.addColorStop(0, '#0a1622')
      g.addColorStop(0.48, style.glassMid)
      g.addColorStop(1, '#08121b')
    }
    ctx.fillStyle = g
    ctx.fillRect(x, y, w, h)
    if (lit) {
      const gg = gctx.createLinearGradient(x, y, x, y + h)
      gg.addColorStop(0, winA)
      gg.addColorStop(0.55, winB)
      gg.addColorStop(1, winA)
      gctx.fillStyle = gg
      gctx.fillRect(x, y, w, h)
      // ceiling fixture + interior furniture silhouettes
      ctx.fillStyle = 'rgba(255,255,255,0.6)'
      ctx.fillRect(x + w * 0.16, y + 4, w * 0.68, 3)
      gctx.fillStyle = 'rgba(255,255,255,0.72)'
      gctx.fillRect(x + w * 0.16, y + 4, w * 0.68, 3)
      ctx.fillStyle = 'rgba(28,18,13,0.36)'
      if (rnd() < 0.6) ctx.fillRect(x + w * 0.12, y + h * 0.58, w * 0.2, h * 0.42)
      if (rnd() < 0.5) ctx.fillRect(x + w * 0.56, y + h * 0.66, w * 0.32, h * 0.34)
      if (rnd() < 0.45) ctx.fillRect(x + w * 0.74, y + h * 0.3, w * 0.14, h * 0.7)
      // floor shadow in the glow map so the window is not flat
      const shade = gctx.createLinearGradient(x, y + h * 0.55, x, y + h)
      shade.addColorStop(0, 'rgba(0,0,0,0)')
      shade.addColorStop(1, 'rgba(0,0,0,0.28)')
      gctx.fillStyle = shade
      gctx.fillRect(x, y + h * 0.55, w, h * 0.45)
    } else {
      // sky/neon reflection streaks
      const rg = ctx.createLinearGradient(x, y, x + w, y + h)
      rg.addColorStop(0.22, 'rgba(255,255,255,0)')
      rg.addColorStop(0.37, 'rgba(150,215,255,0.2)')
      rg.addColorStop(0.47, 'rgba(255,255,255,0.05)')
      rg.addColorStop(0.62, 'rgba(0,0,0,0)')
      rg.addColorStop(0.8, 'rgba(255,105,190,0.09)')
      ctx.fillStyle = rg
      ctx.fillRect(x, y, w, h)
      ctx.fillStyle = 'rgba(120,175,215,0.1)'
      ctx.fillRect(x + w * 0.14, y + h * 0.18, w * 0.24, h * 0.55)
      // faint interior structure
      ctx.fillStyle = 'rgba(0,0,0,0.2)'
      ctx.fillRect(x + w * 0.5, y + h * 0.35, w * 0.3, h * 0.65)
    }
    if (curtains) {
      ctx.fillStyle = lit ? 'rgba(135,62,28,0.45)' : 'rgba(205,210,225,0.16)'
      ctx.fillRect(x, y, w * 0.2, h)
      ctx.fillRect(x + w * 0.8, y, w * 0.2, h)
      ctx.fillStyle = 'rgba(0,0,0,0.25)'
      for (let i = 0; i < 3; i++) ctx.fillRect(x + 2 + i * (w * 0.065), y, 1.5, h)
    }
    if (blinds) {
      ctx.fillStyle = lit ? 'rgba(60,32,18,0.35)' : 'rgba(200,210,225,0.12)'
      for (let i = 0; i < Math.floor(h / 7); i++) ctx.fillRect(x + 2, y + 4 + i * 7, w - 4, 2)
    }
    windowFrame(x, y, w, h, opts.mx ?? 1, opts.my ?? 1)
    ctx.fillStyle = 'rgba(255,255,255,0.16)'
    ctx.fillRect(x, y, w, 2)
    ctx.fillStyle = 'rgba(0,0,0,0.4)'
    ctx.fillRect(x - 2, y + h + 2, w + 4, 3)
  }

  if (kind === 'glass' || kind === 'teal') {
    // curtain wall: spandrel bands + glass panels
    ctx.fillStyle = style.wall
    ctx.fillRect(0, 0, S, S)
    for (let row = 0; row < 2; row++) {
      const y0 = row * 128
      ctx.fillStyle = 'rgba(0,0,0,0.38)'
      ctx.fillRect(0, y0 + 112, S, 16)
      ctx.fillStyle = 'rgba(255,255,255,0.09)'
      ctx.fillRect(0, y0 + 112, S, 2)
      ctx.fillStyle = 'rgba(0,0,0,0.28)'
      ctx.fillRect(0, y0, S, 3)
      for (let col = 0; col < 2; col++) {
        const x = col * 128 + 8
        const y = y0 + 12
        const lit = rnd() < style.lit * (variant === 2 ? 1.08 : 1)
        litWindow(x, y, 112, 98, lit, {
          mx: 2, my: 1, curtains: lit ? rnd() < 0.35 : rnd() < 0.25, blinds: rnd() < 0.28
        })
        // mullion cap + subtle floor cool glow line
        ctx.fillStyle = style.frame
        ctx.fillRect(x + 52, y, 4, 98)
        if (variant === 2) {
          // neon vertical accent on tile seam
          ctx.fillStyle = hexRgba('#25d8ff', 0.8)
          ctx.fillRect(1, y0 + 5, 3, 118)
          gctx.fillStyle = style.neon[0].map((v) => v > 1 ? 255 : Math.round(v * 255))
          gctx.fillStyle = '#35e2ff'
          gctx.fillRect(1, y0 + 5, 4, 118)
        }
      }
      ctx.fillStyle = 'rgba(255,255,255,0.04)'
      ctx.fillRect(0, y0 + 124, S, 2)
    }
    if (kind === 'teal') {
      const rg = ctx.createLinearGradient(0, 0, S, S)
      rg.addColorStop(0, 'rgba(70,220,205,0.08)')
      rg.addColorStop(0.45, 'rgba(0,0,0,0)')
      rg.addColorStop(1, 'rgba(0,0,0,0.08)')
      ctx.fillStyle = rg
      ctx.fillRect(0, 0, S, S)
    }
  } else if (kind === 'deco') {
    ctx.fillStyle = style.wall
    ctx.fillRect(0, 0, S, S)
    for (let row = 0; row < 2; row++) {
      const y0 = row * 128
      // fluted wall bands
      for (let x = 0; x < S; x += 16) {
        ctx.fillStyle = x % 32 === 0 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.11)'
        ctx.fillRect(x, y0, 6, 30)
        ctx.fillRect(x, y0 + 98, 6, 30)
      }
      ctx.fillStyle = 'rgba(0,0,0,0.35)'
      ctx.fillRect(0, y0, S, 4)
      ctx.fillStyle = 'rgba(255,255,255,0.1)'
      ctx.fillRect(0, y0 + 4, S, 2)
      // continuous ribbon window band
      const by = y0 + 34, bh = 60
      ctx.fillStyle = style.frame
      ctx.fillRect(0, by - 3, S, bh + 6)
      for (let p = 0; p < 8; p++) {
        const px = p * 32 + 2
        const lit = rnd() < style.lit
        litWindow(px, by, 28, bh, lit, { mx: 0, my: 1, curtains: rnd() < 0.3, blinds: rnd() < 0.45 })
      }
      ctx.fillStyle = style.trimHex || 'rgba(190,160,110,0.35)'
      ctx.fillRect(0, by - 6, S, 3)
      ctx.fillRect(0, by + bh + 3, S, 3)
      // corner pilasters inside tile seam
      ctx.fillStyle = 'rgba(0,0,0,0.35)'
      ctx.fillRect(S - 5, y0, 5, 128)
      ctx.fillStyle = 'rgba(255,255,255,0.09)'
      ctx.fillRect(0, y0, 3, 128)
    }
  } else if (kind === 'warm') {
    // plaster facade with mottling, ledges and inset windows
    ctx.fillStyle = style.wall
    ctx.fillRect(0, 0, S, S)
    for (let i = 0; i < 28; i++) {
      const x = rnd() * S, y = rnd() * S, r = 14 + rnd() * 44
      const g = ctx.createRadialGradient(x, y, 0, x, y, r)
      g.addColorStop(0, rnd() < 0.5 ? 'rgba(255,255,255,0.055)' : 'rgba(0,0,0,0.1)')
      g.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = g
      ctx.fillRect(x - r, y - r, r * 2, r * 2)
    }
    for (let y = 0; y < S; y += 4) {
      ctx.fillStyle = y % 8 === 0 ? 'rgba(255,255,255,0.018)' : 'rgba(0,0,0,0.025)'
      ctx.fillRect(0, y, S, 1)
    }
    for (let row = 0; row < 2; row++) {
      const y0 = row * 128
      ctx.fillStyle = 'rgba(0,0,0,0.3)'
      ctx.fillRect(0, y0, S, 4)
      ctx.fillStyle = 'rgba(255,255,255,0.1)'
      ctx.fillRect(0, y0 + 4, S, 2)
      ctx.fillStyle = 'rgba(0,0,0,0.12)'
      ctx.fillRect(0, y0 + 116, S, 12)
      for (let col = 0; col < 2; col++) {
        const x = col * 128 + 29
        const y = y0 + 24
        const lit = rnd() < style.lit
        // window recess shadow
        ctx.fillStyle = 'rgba(0,0,0,0.35)'
        ctx.fillRect(x - 5, y - 5, 80, 94)
        litWindow(x, y, 70, 84, lit, { mx: 1, my: 1, blinds: rnd() < 0.42 })
        // stone sill + small AC unit box under some windows
        ctx.fillStyle = 'rgba(205,200,190,0.42)'
        ctx.fillRect(x - 8, y + 86, 86, 5)
        ctx.fillStyle = 'rgba(0,0,0,0.35)'
        ctx.fillRect(x - 8, y + 91, 86, 2)
        if (rnd() < 0.28) {
          ctx.fillStyle = '#737a82'
          ctx.fillRect(x + 8, y + 92, 30, 15)
          ctx.fillStyle = 'rgba(20,22,26,0.8)'
          for (let ly = y + 96; ly < y + 105; ly += 3.5) ctx.fillRect(x + 11, ly, 24, 1.4)
          ctx.fillStyle = 'rgba(0,0,0,0.18)'
          ctx.fillRect(x + 12, y + 107, 22, 10)
        }
        if (rnd() < 0.2) {
          ctx.fillStyle = '#5d3d28'
          ctx.fillRect(x + 42, y + 84, 22, 6)
          ctx.fillStyle = '#426b3b'
          ctx.fillRect(x + 45, y + 79, 5, 6)
          ctx.fillRect(x + 52, y + 77, 6, 8)
          ctx.fillRect(x + 59, y + 80, 4, 5)
        }
      }
      // drain pipe at tile edge (continuous vertically)
      ctx.fillStyle = '#2d3136'
      ctx.fillRect(247, y0, 4, 128)
      ctx.fillStyle = 'rgba(255,255,255,0.14)'
      ctx.fillRect(247, y0, 1, 128)
      ctx.fillStyle = '#191c20'
      ctx.fillRect(245, y0 + 28, 8, 4)
      ctx.fillRect(245, y0 + 94, 8, 4)
    }
  } else if (kind === 'brick') {
    // brick courses
    ctx.fillStyle = style.wall
    ctx.fillRect(0, 0, S, S)
    const bh = 8, bw = 22
    for (let row = 0; row < S / bh; row++) {
      const off = (row % 2) * (bw / 2)
      for (let x = -bw; x < S + bw; x += bw) {
        const bx = x + off
        const t = rnd()
        ctx.fillStyle = t < 0.35 ? 'rgba(255,180,135,0.1)' : t < 0.7 ? 'rgba(40,15,10,0.2)' : 'rgba(190,110,80,0.06)'
        ctx.fillRect(bx + 1, row * bh + 1, bw - 2, bh - 2)
      }
      ctx.fillStyle = 'rgba(22,12,10,0.42)'
      ctx.fillRect(0, row * bh, S, 1)
      for (let x = 0; x < S + bw; x += bw) {
        const off2 = (row % 2) * (bw / 2)
        ctx.fillRect(x + off2, row * bh, 1, bh)
      }
    }
    for (let i = 0; i < 7; i++) {
      ctx.fillStyle = 'rgba(26,16,12,0.22)'
      ctx.fillRect(rnd() * S, 0, 3 + rnd() * 6, S)
    }
    for (let row = 0; row < 2; row++) {
      const y0 = row * 128
      ctx.fillStyle = 'rgba(20,12,10,0.5)'
      ctx.fillRect(0, y0, S, 4)
      ctx.fillStyle = 'rgba(225,205,180,0.14)'
      ctx.fillRect(0, y0 + 4, S, 2)
      for (let col = 0; col < 2; col++) {
        const x = col * 128 + 38
        const y = y0 + 28
        const lit = rnd() < style.lit
        // stone lintel + sill
        ctx.fillStyle = 'rgba(190,180,165,0.32)'
        ctx.fillRect(x - 8, y - 11, 70, 8)
        ctx.fillRect(x - 8, y + 74, 70, 6)
        ctx.fillStyle = 'rgba(0,0,0,0.4)'
        ctx.fillRect(x - 4, y - 3, 62, 78)
        litWindow(x, y, 54, 74, lit, { mx: 1, my: 1, curtains: lit ? rnd() < 0.6 : rnd() < 0.35, blinds: rnd() < 0.25 })
        if (rnd() < 0.3) {
          ctx.fillStyle = '#6a7078'
          ctx.fillRect(x + 2, y + 80, 26, 14)
          ctx.fillStyle = 'rgba(15,17,20,0.8)'
          for (let ly = y + 84; ly < y + 92; ly += 3.2) ctx.fillRect(x + 5, ly, 20, 1.3)
        }
        if (rnd() < 0.22) {
          ctx.fillStyle = '#5b3d2a'
          ctx.fillRect(x + 30, y + 72, 20, 6)
          for (let k = 0; k < 3; k++) {
            ctx.fillStyle = k % 2 ? '#c84d58' : '#4d7a45'
            ctx.beginPath()
            ctx.arc(x + 35 + k * 5.5, y + 69, 3.0, 0, Math.PI * 2)
            ctx.fill()
          }
        }
      }
      // iron down pipe + brackets
      ctx.fillStyle = '#1f1b19'
      ctx.fillRect(244, y0, 5, 128)
      ctx.fillStyle = 'rgba(220,220,220,0.15)'
      ctx.fillRect(244, y0, 1.5, 128)
      ctx.fillRect(240, y0 + 30, 12, 4)
      ctx.fillRect(240, y0 + 96, 12, 4)
    }
  } else if (kind === 'factory') {
    // corrugated cladding
    for (let x = 0; x < S; x += 8) {
      ctx.fillStyle = 'rgba(255,255,255,0.055)'
      ctx.fillRect(x, 0, 2, S)
      ctx.fillStyle = 'rgba(0,0,0,0.18)'
      ctx.fillRect(x + 4, 0, 2, S)
    }
    for (let y = 0; y < S; y += 128) {
      ctx.fillStyle = 'rgba(0,0,0,0.4)'
      ctx.fillRect(0, y, S, 5)
      ctx.fillStyle = 'rgba(255,255,255,0.1)'
      ctx.fillRect(0, y + 5, S, 2)
    }
    for (let i = 0; i < 16; i++) {
      const x = rnd() * S, y0 = rnd() * S * 0.5, len = 30 + rnd() * 90
      const g = ctx.createLinearGradient(0, y0, 0, y0 + len)
      g.addColorStop(0, 'rgba(142,84,44,0.3)')
      g.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = g
      ctx.fillRect(x, y0, 2 + rnd() * 3, len)
    }
    for (let row = 0; row < 2; row++) {
      const y0 = row * 128
      for (let col = 0; col < 2; col++) {
        const x = col * 128 + 12, y = y0 + 22, w = 104, h = 34
        const lit = rnd() < style.lit
        ctx.fillStyle = style.frame
        ctx.fillRect(x - 3, y - 3, w + 6, h + 6)
        ctx.fillStyle = lit ? style.litB : '#10212b'
        ctx.fillRect(x, y, w, h)
        if (lit) {
          gctx.fillStyle = style.litB
          gctx.fillRect(x, y, w, h)
          gctx.fillStyle = style.litA
          gctx.fillRect(x + 4, y + 3, w - 8, 5)
        }
        ctx.fillStyle = style.frame
        for (let mx = x + 17; mx < x + w; mx += 17) ctx.fillRect(mx, y, 2, h)
        ctx.fillStyle = 'rgba(0,0,0,0.35)'
        ctx.fillRect(x, y + 15, w, 2)
        ctx.fillStyle = 'rgba(255,255,255,0.08)'
        ctx.fillRect(x + 6, y + h - 10, w - 12, 2)
      }
      // vents + rivet rows
      ctx.fillStyle = '#272d33'
      ctx.fillRect(150, y0 + 78, 54, 28)
      ctx.fillStyle = 'rgba(0,0,0,0.55)'
      for (let ly = y0 + 83; ly < y0 + 104; ly += 5) ctx.fillRect(154, ly, 46, 2)
      ctx.fillStyle = 'rgba(200,220,236,0.35)'
      for (let rx = 8; rx < S; rx += 32) {
        ctx.beginPath(); ctx.arc(rx, y0 + 108, 1.8, 0, Math.PI * 2); ctx.fill()
      }
    }
  }

  // shared grime: edge shadow, rain streaks, grain
  const top = ctx.createLinearGradient(0, 0, 0, 26)
  top.addColorStop(0, 'rgba(0,0,0,0.3)')
  top.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = top
  ctx.fillRect(0, 0, S, 26)
  const bot = ctx.createLinearGradient(0, S, 0, S - 30)
  bot.addColorStop(0, 'rgba(0,0,0,0.28)')
  bot.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = bot
  ctx.fillRect(0, S - 30, S, 30)
  for (let i = 0; i < 12; i++) {
    const x = rnd() * S
    const y0 = rnd() * S * 0.6
    const len = 22 + rnd() * 48
    const sg = ctx.createLinearGradient(0, y0, 0, y0 + len)
    sg.addColorStop(0, 'rgba(0,0,0,0.2)')
    sg.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = sg
    ctx.fillRect(x, y0, 1.5 + rnd() * 1.5, len)
  }
  for (let i = 0; i < 2200; i++) {
    ctx.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.05)'
    ctx.fillRect(rnd() * S, rnd() * S, 1, 1)
  }
  // variant 2 of glass/deco gets a soft diagonal facade reflection
  if ((kind === 'glass' || kind === 'teal' || kind === 'deco') && variant === 2) {
    const rg = ctx.createLinearGradient(0, S, S, 0)
    rg.addColorStop(0.25, 'rgba(180,230,255,0)')
    rg.addColorStop(0.45, 'rgba(180,230,255,0.1)')
    rg.addColorStop(0.55, 'rgba(180,230,255,0)')
    ctx.fillStyle = rg
    ctx.fillRect(0, 0, S, S)
  }
  return { colorC: c, glowC: gC }
}

// Shop display windows: 8 distinct interior scenes
function makeStorefrontDisplayCanvas(variant) {
  const themes = [
    { bg: ['#2a1306', '#7a3a10'], accent: '#ffb347', title: 'RAMEN', ink: '#fff2cf' },
    { bg: ['#071a22', '#0f4c5c'], accent: '#53e6ff', title: '24H', ink: '#d9fbff' },
    { bg: ['#130a24', '#46205e'], accent: '#ff5ccf', title: 'ARCADE', ink: '#ffe2fb' },
    { bg: ['#0a2214', '#1e5a34'], accent: '#8dff8a', title: 'MART', ink: '#edffe9' },
    { bg: ['#24110c', '#7a2f1f'], accent: '#ff8a5c', title: 'CAFE', ink: '#fff0e6' },
    { bg: ['#0a1430', '#1c3b82'], accent: '#7fb6ff', title: 'TECH', ink: '#e8f2ff' },
    { bg: ['#2a1a05', '#8a5e12'], accent: '#ffe05a', title: 'BOOKS', ink: '#fff6d8' },
    { bg: ['#1a0620', '#6a1d50'], accent: '#ff78c8', title: 'CLUB', ink: '#ffe6f5' }
  ]
  const t = themes[variant % themes.length]
  const rnd = cityRand(7000 + variant * 331)
  const W = 320, H = 144
  const c = document.createElement('canvas')
  c.width = W; c.height = H
  const ctx = c.getContext('2d')
  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, t.bg[0])
  bg.addColorStop(1, t.bg[1])
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)
  // back shelf rows with product shapes
  for (let row = 0; row < 3; row++) {
    const y = 20 + row * 30
    ctx.fillStyle = 'rgba(0,0,0,0.38)'
    ctx.fillRect(8, y, W - 16, 4)
    ctx.fillStyle = 'rgba(255,255,255,0.07)'
    ctx.fillRect(8, y - 2, W - 16, 1)
    for (let x = 12; x < W - 20; x += 9 + rnd() * 10) {
      const bh = 8 + rnd() * 16
      ctx.fillStyle = rnd() < 0.4 ? t.accent : rnd() < 0.5 ? '#f4e4c4' : '#b6c6dc'
      ctx.globalAlpha = 0.55 + rnd() * 0.35
      ctx.fillRect(x, y - bh, 4 + rnd() * 5, bh)
      ctx.globalAlpha = 1
    }
  }
  // counter + silhouettes
  ctx.fillStyle = 'rgba(8,6,8,0.72)'
  ctx.fillRect(0, H - 34, W, 34)
  ctx.fillStyle = 'rgba(255,255,255,0.08)'
  ctx.fillRect(0, H - 34, W, 3)
  for (let i = 0; i < 3; i++) {
    const x = 40 + i * 90 + rnd() * 30
    ctx.fillStyle = 'rgba(0,0,0,0.55)'
    ctx.beginPath()
    ctx.arc(x, H - 56, 7, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillRect(x - 8, H - 50, 16, 20)
  }
  // pendant lights
  for (let i = 0; i < 4; i++) {
    const x = 34 + i * 76
    const g = ctx.createRadialGradient(x, 17, 0, x, 17, 26)
    g.addColorStop(0, hexRgba(t.accent, 0.75))
    g.addColorStop(1, hexRgba(t.accent, 0))
    ctx.fillStyle = g
    ctx.fillRect(x - 26, 0, 52, 48)
    ctx.fillStyle = t.ink
    ctx.fillRect(x - 5, 2, 10, 14)
  }
  // neon title
  ctx.font = '900 34px "Arial Black", "DejaVu Sans", sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.shadowColor = t.accent
  ctx.shadowBlur = 12
  ctx.fillStyle = t.ink
  ctx.fillText(t.title, W / 2, 20)
  ctx.shadowBlur = 0
  ctx.strokeStyle = hexRgba(t.accent, 0.85)
  ctx.lineWidth = 5
  ctx.strokeRect(3, 3, W - 6, H - 6)
  // glass sheen diagonal
  const sheen = ctx.createLinearGradient(0, H, W, 0)
  sheen.addColorStop(0.15, 'rgba(255,255,255,0)')
  sheen.addColorStop(0.34, 'rgba(220,245,255,0.16)')
  sheen.addColorStop(0.4, 'rgba(255,255,255,0.03)')
  sheen.addColorStop(0.55, 'rgba(255,255,255,0)')
  ctx.fillStyle = sheen
  ctx.fillRect(0, 0, W, H)
  return c
}

function makeBillboardCanvas(variant) {
  const ads = [
    { title: 'NOVA', sub: 'NEON DISTRICT', bg: ['#190a32', '#3b1152'], a: '#ff44b2', b: '#38e8ff', ink: '#fff2fb' },
    { title: 'HYPER', sub: 'LOOP TRANSIT', bg: ['#04202b', '#0a4a5c'], a: '#37e7d2', b: '#ffe25a', ink: '#f0fffb' },
    { title: 'ZEN-9', sub: 'SYNTH NOODLES', bg: ['#2a1006', '#6c2a0d'], a: '#ff9a3a', b: '#ffe7b0', ink: '#fff4df' },
    { title: 'ORBIT', sub: 'OFF-WORLD TOURS', bg: ['#101436', '#26308a'], a: '#7b9cff', b: '#ff70c8', ink: '#eef2ff' },
    { title: 'KITE', sub: 'RIDE THE NIGHT', bg: ['#1d0d10', '#5e1528'], a: '#ff5b72', b: '#ffe073', ink: '#fff1ee' },
    { title: 'LUMEN', sub: 'ENERGY FOR ALL', bg: ['#0c2610', '#1e5a2a'], a: '#7dff86', b: '#f2ff9a', ink: '#f2ffee' },
    { title: 'AURA', sub: 'AURORA NIGHTS', bg: ['#1f0a2e', '#4b1b6a'], a: '#c77dff', b: '#59ffd0', ink: '#fbf2ff' },
    { title: 'HELIX', sub: 'SKYLINE BANK', bg: ['#231a05', '#7a5a10'], a: '#ffd24a', b: '#ff8f3a', ink: '#fff9e6' }
  ]
  const ad = ads[variant % ads.length]
  const W = 512, H = 192
  const c = document.createElement('canvas')
  c.width = W; c.height = H
  const ctx = c.getContext('2d')
  const rnd = cityRand(9000 + variant * 193)
  const bg = ctx.createLinearGradient(0, 0, W, H)
  bg.addColorStop(0, ad.bg[0])
  bg.addColorStop(1, ad.bg[1])
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)
  // diagonal shapes
  ctx.save()
  ctx.globalAlpha = 0.25
  ctx.fillStyle = ad.a
  for (let i = 0; i < 5; i++) {
    ctx.beginPath()
    ctx.moveTo(330 + i * 40, H)
    ctx.lineTo(360 + i * 40, H)
    ctx.lineTo(420 + i * 40, 0)
    ctx.lineTo(390 + i * 40, 0)
    ctx.closePath()
    ctx.fill()
  }
  ctx.restore()
  // dotted matrix corners
  for (let i = 0; i < 10; i++) {
    for (let j = 0; j < 3; j++) {
      if (rnd() < 0.7) {
        ctx.fillStyle = hexRgba(j === 1 ? ad.a : ad.b, 0.7)
        ctx.fillRect(16 + i * 12, 16 + j * 12, 5, 5)
      }
    }
  }
  // text
  ctx.textBaseline = 'middle'
  ctx.font = '900 92px "Arial Black", "DejaVu Sans", sans-serif'
  ctx.fillStyle = ad.a
  ctx.shadowColor = ad.a
  ctx.shadowBlur = 16
  ctx.fillText(ad.title, 28, 88)
  ctx.shadowBlur = 0
  ctx.fillStyle = ad.ink
  ctx.font = '900 90px "Arial Black", "DejaVu Sans", sans-serif'
  ctx.globalAlpha = 0.22
  ctx.fillText(ad.title, 24, 84)
  ctx.globalAlpha = 1
  ctx.fillStyle = ad.b
  ctx.font = '700 27px "Courier New", monospace'
  ctx.fillText(ad.sub, 34, 148)
  ctx.fillStyle = ad.ink
  ctx.font = '700 20px "Courier New", monospace'
  ctx.fillText('NIGHT LINE  //  24H', 300, 162)
  // border
  ctx.lineWidth = 10
  ctx.strokeStyle = ad.b
  ctx.strokeRect(5, 5, W - 10, H - 10)
  ctx.lineWidth = 3
  ctx.strokeStyle = hexRgba(ad.ink, 0.55)
  ctx.strokeRect(15, 15, W - 30, H - 30)
  // scanlines + grain
  ctx.fillStyle = 'rgba(0,0,0,0.14)'
  for (let y = 0; y < H; y += 4) ctx.fillRect(0, y, W, 1)
  return c
}

function makeAwningCanvas(variant) {
  const pairs = [
    ['#b53a3d', '#f2e4cb'], ['#1c7f78', '#eef4e8'], ['#d9a420', '#2b2824'],
    ['#d9589a', '#fdeaf2'], ['#3f6fbf', '#edf2fb'], ['#4d8a48', '#f0ecd9']
  ]
  const [a, b] = pairs[variant % pairs.length]
  const W = 128, H = 64
  const c = document.createElement('canvas')
  c.width = W; c.height = H
  const ctx = c.getContext('2d')
  for (let x = 0; x < W; x += 16) {
    ctx.fillStyle = (x / 16) % 2 ? a : b
    ctx.fillRect(x, 0, 16, H)
    ctx.fillStyle = 'rgba(0,0,0,0.14)'
    ctx.fillRect(x, 0, 2, H)
    ctx.fillStyle = 'rgba(255,255,255,0.14)'
    ctx.fillRect(x + 2, 0, 3, H)
  }
  const shade = ctx.createLinearGradient(0, 0, 0, H)
  shade.addColorStop(0, 'rgba(255,255,255,0.16)')
  shade.addColorStop(0.5, 'rgba(0,0,0,0)')
  shade.addColorStop(1, 'rgba(0,0,0,0.3)')
  ctx.fillStyle = shade
  ctx.fillRect(0, 0, W, H)
  ctx.fillStyle = 'rgba(0,0,0,0.3)'
  for (let x = 0; x < W; x += 16) ctx.fillRect(x, H - 5, 16, 5)
  return c
}

// Scale a BoxGeometry's UVs per face so a repeating facade tile fits real bay/floor sizes.
function makeTiledBoxGeometry(w, h, d, tileW, tileH, uOff = 0, vOff = 0) {
  const geo = new THREE.BoxGeometry(w, h, d)
  const uv = geo.attributes.uv
  const sides = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]
  for (let f = 0; f < 6; f++) {
    const uScale = sides[f][0] / tileW
    const vScale = sides[f][1] / tileH
    for (let v = 0; v < 4; v++) {
      const idx = f * 4 + v
      uv.setXY(idx, uv.getX(idx) * uScale + uOff + f * 0.173, uv.getY(idx) * vScale + vOff + (f === 2 || f === 3 ? 0.31 : 0.11))
    }
  }
  uv.needsUpdate = true
  geo.clearGroups()
  return geo
}

// ---------- scene ----------

export function useCityScene(containerRef) {
  let renderer, scene, camera, orbit, frame, stopCameraMove, composer, bloomPass
  let disposed = false
  let focusController = null
  let startFocusRef = null
  let pendingFocus = null
  const autoRotate = ref(true)
  const focusKey = ref('overview')
  const texAssets = []

  const cars = []
  let laneCursor = 0
  const laneUse = []
  let monorailCars = []
  let monorailTrain = null
  let monorailReady = false
  let airship = null
  let airshipReady = false
  let heroCar = null
  let beaconGroup = null
  let blinkMat = null
  let fountain = null
  let fountainReflector = null
  let lampPoles = null
  let lampHeads = null
  let treeTrunks = null
  let treeCrowns = null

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
    renderer.toneMappingExposure = 1.1
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFShadowMap
    container.appendChild(renderer.domElement)

    scene = new THREE.Scene()
    scene.background = new THREE.Color(0x0c0f24)
    scene.fog = new THREE.Fog(0x16162e, 80, 340)
    camera = new THREE.PerspectiveCamera(width / height < 1 ? 60 : 52, width / height, 0.5, 700)
    camera.position.fromArray(OVERVIEW_CAM)

    orbit = new OrbitControls(camera, renderer.domElement)
    orbit.target.fromArray(OVERVIEW_TARGET)
    orbit.enableDamping = true
    orbit.dampingFactor = 0.05
    orbit.minDistance = 12
    orbit.maxDistance = 280
    orbit.maxPolarAngle = Math.PI / 2.06
    orbit.autoRotateSpeed = 0.12
    stopCameraMove = useCameraMove(camera, orbit, 30)

    // ---- post-processing: neon bloom ----
    const dpr = Math.min(window.devicePixelRatio, 2)
    composer = new EffectComposer(renderer)
    composer.setPixelRatio(dpr)
    composer.setSize(width, height)
    composer.addPass(new RenderPass(scene, camera))
    bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.3, 0.55, 0.88)
    composer.addPass(bloomPass)
    composer.addPass(new OutputPass())

    // ---- lights ----
    scene.add(new THREE.AmbientLight(0x334466, 0.98))
    scene.add(new THREE.HemisphereLight(0x425478, 0x1c1c30, 1.12))
    const moon = new THREE.DirectionalLight(0xa8bcd8, 1.55)
    moon.position.set(-120, 160, 60)
    moon.castShadow = true
    moon.shadow.mapSize.set(2048, 2048)
    moon.shadow.camera.left = -70
    moon.shadow.camera.right = 70
    moon.shadow.camera.top = 70
    moon.shadow.camera.bottom = -70
    moon.shadow.camera.near = 10
    moon.shadow.camera.far = 400
    scene.add(moon)

    // ---- sky + moon + stars ----
    const moonTex = makeRadialTexture(128, [
      [0, 'rgba(255,255,255,1)'],
      [0.5, 'rgba(220,228,255,0.9)'],
      [0.7, 'rgba(170,190,240,0.25)'],
      [1, 'rgba(150,170,220,0)']
    ])
    texAssets.push(moonTex)
    const moonSprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: moonTex, transparent: true, opacity: 1,
      blending: THREE.AdditiveBlending, depthWrite: false
    }))
    moonSprite.position.set(-150, 130, -110)
    moonSprite.scale.setScalar(46)
    scene.add(moonSprite)
    const starTex = makeCanvas(128, (ctx) => {
      const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
      g.addColorStop(0, 'rgba(255,255,255,1)')
      g.addColorStop(0.25, 'rgba(255,250,235,0.85)')
      g.addColorStop(0.6, 'rgba(255,240,210,0.12)')
      g.addColorStop(1, 'rgba(255,230,200,0)')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, 128, 128)
      ctx.strokeStyle = 'rgba(255,255,255,0.55)'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(64, 4)
      ctx.lineTo(64, 124)
      ctx.moveTo(4, 64)
      ctx.lineTo(124, 64)
      ctx.stroke()
      ctx.strokeStyle = 'rgba(255,255,255,0.3)'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(64 - 26, 64 - 26)
      ctx.lineTo(64 + 26, 64 + 26)
      ctx.moveTo(64 + 26, 64 - 26)
      ctx.lineTo(64 - 26, 64 + 26)
      ctx.stroke()
    })
    texAssets.push(starTex)
    const polaris = new THREE.Sprite(new THREE.SpriteMaterial({
      map: starTex, transparent: true, opacity: 1,
      blending: THREE.AdditiveBlending, depthWrite: false
    }))
    polaris.position.set(0, 200, -40)
    polaris.scale.setScalar(15)
    scene.add(polaris)
    {
      const count = 500
      const pos = new Float32Array(count * 3)
      for (let i = 0; i < count; i++) {
        const v = new THREE.Vector3().randomDirection()
        v.y = Math.abs(v.y) * 0.8 + 0.2
        v.multiplyScalar(380 + Math.random() * 120)
        pos[i * 3] = v.x
        pos[i * 3 + 1] = v.y
        pos[i * 3 + 2] = v.z
      }
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
      scene.add(new THREE.Points(geo, new THREE.PointsMaterial({
        color: 0xffffff, size: 0.7, transparent: true, opacity: 0.7,
        blending: THREE.AdditiveBlending, depthWrite: false
      })))
    }

    // ---- ground ----
    {
      const groundTex = toTex(makeGroundTexture())
      texAssets.push(groundTex)
      const geo = new THREE.PlaneGeometry(MAP, MAP)
      geo.rotateX(-Math.PI / 2)
      const ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
        map: groundTex, emissiveMap: groundTex, emissive: 0xffffff, emissiveIntensity: 0.3,
        roughness: 0.85, metalness: 0.1
      }))
      ground.position.y = -0.05
      ground.receiveShadow = true
      scene.add(ground)
    }

    // ---- street lamps (instanced) ----
    {
      const count = 40
      const poleGeo = new THREE.CylinderGeometry(0.08, 0.11, 4.2, 6)
      poleGeo.translate(0, 2.1, 0)
      const headGeo = new THREE.BoxGeometry(0.5, 0.18, 0.35)
      headGeo.translate(0, 4.4, 0.35)
      const poleMat = new THREE.MeshStandardMaterial({ color: 0x4a5058, roughness: 0.6, metalness: 0.5, emissive: 0x1e2532, emissiveIntensity: 0.35 })
      const headMat = new THREE.MeshStandardMaterial({
        color: 0xffe8b8, emissive: 0xffd98a, emissiveIntensity: 1.2
      })
      lampPoles = new THREE.InstancedMesh(poleGeo, poleMat, count)
      lampHeads = new THREE.InstancedMesh(headGeo, headMat, count)
      const dummy = new THREE.Object3D()
      let placed = 0
      for (const g of ROADS) {
        for (const o of [-12, 12]) {
          for (const [px, pz] of [[g, o], [o, g]]) {
            if (Math.abs(px) < 5 && pz > 8 && pz < 19) continue // spire platform occupies this spot
            dummy.position.set(px, 0, pz)
            dummy.rotation.set(0, Math.random() * Math.PI, 0)
            dummy.scale.setScalar(1)
            dummy.updateMatrix()
            lampPoles.setMatrixAt(placed, dummy.matrix)
            lampHeads.setMatrixAt(placed, dummy.matrix)
            placed++
          }
        }
      }
      lampPoles.count = placed
      lampHeads.count = placed
      lampPoles.instanceMatrix.needsUpdate = true
      lampHeads.instanceMatrix.needsUpdate = true
      scene.add(lampPoles, lampHeads)
    }

    // ---- trees (parks + plaza) ----
    {
      const count = 34
      // trunk: root flare + curved tapered body + angled branch stubs
      const trunkParts = []
      trunkParts.push(new THREE.CylinderGeometry(0.3, 0.44, 0.35, 7).translate(0, 0.175, 0))
      {
        const body = new THREE.CylinderGeometry(0.1, 0.2, 1.55, 7, 5)
        const pos = body.attributes.position
        for (let i = 0; i < pos.count; i++) {
          const y0 = pos.getY(i)
          const t = (y0 + 0.775) / 1.55
          pos.setY(i, y0 + 1.05)
          pos.setX(i, pos.getX(i) + t * t * 0.3)
          pos.setZ(i, pos.getZ(i) + t * t * 0.12)
        }
        body.computeVertexNormals()
        trunkParts.push(body)
      }
      for (const [a, len, lift] of [[0.6, 0.55, 0], [2.7, 0.45, 0.5], [4.8, 0.6, 1], [0.9, 0.4, 0.75]]) {
        const t = 0.55 + lift * 0.25
        const bx = t * t * 0.3, bz = t * t * 0.12, by = 0.275 + 1.55 * t
        const dir = new THREE.Vector3(Math.cos(a), 0.5, Math.sin(a)).normalize()
        const br = new THREE.CylinderGeometry(0.03, 0.055, len, 5)
        br.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir))
        br.translate(bx + dir.x * len / 2, by + dir.y * len / 2, bz + dir.z * len / 2)
        trunkParts.push(br)
      }
      const trunkGeo = BufferGeometryUtils.mergeGeometries(trunkParts, false)
      // canopy: three joined cones with offset joints for a natural silhouette
      const crownParts = []
      crownParts.push(new THREE.ConeGeometry(1.5, 3.0, 7).translate(0.28, 3.3, 0.1))
      crownParts.push(new THREE.ConeGeometry(1.0, 2.1, 6).translate(0.8, 2.5, 0.4))
      crownParts.push(new THREE.ConeGeometry(0.85, 1.8, 6).translate(-0.4, 2.8, -0.5))
      const crownGeo = BufferGeometryUtils.mergeGeometries(crownParts, false)
      const barkTex = toTex(makeBarkCanvas())
      const leafTex = toTex(makeFoliageCanvas())
      texAssets.push(barkTex, leafTex)
      const trunkMat = new THREE.MeshStandardMaterial({
        map: barkTex, bumpMap: barkTex, bumpScale: 0.2, color: 0xffffff, roughness: 0.95
      })
      const crownMat = new THREE.MeshStandardMaterial({
        map: leafTex, bumpMap: leafTex, bumpScale: 0.15,
        color: 0xffffff, emissive: 0x143219, emissiveIntensity: 0.55,
        roughness: 0.9, flatShading: true
      })
      treeTrunks = new THREE.InstancedMesh(trunkGeo, trunkMat, count)
      treeCrowns = new THREE.InstancedMesh(crownGeo, crownMat, count)
      const dummy = new THREE.Object3D()
      let placed = 0
      const parks = [[-10, -50], [10, 50], [50, 10], [-50, 10], [-30, -10]]
      for (const [bx, bz] of parks) {
        for (let i = 0; i < 6; i++) {
          const x = bx + (Math.random() - 0.5) * 12
          const z = bz + (Math.random() - 0.5) * 12
          const s = 0.7 + Math.random() * 0.7
          dummy.position.set(x, 0, z)
          dummy.rotation.set(0, Math.random() * Math.PI, 0)
          dummy.scale.set(s, s, s)
          dummy.updateMatrix()
          treeTrunks.setMatrixAt(placed, dummy.matrix)
          treeCrowns.setMatrixAt(placed, dummy.matrix)
          placed++
        }
      }
      for (const [x, z] of [[7, 7], [-7, 7], [7, -7], [-7, -7]]) {
        dummy.position.set(x, 0, z)
        dummy.rotation.set(0, Math.random() * Math.PI, 0)
        dummy.scale.set(1.1, 1.1, 1.1)
        dummy.updateMatrix()
        treeTrunks.setMatrixAt(placed, dummy.matrix)
        treeCrowns.setMatrixAt(placed, dummy.matrix)
        placed++
      }
      treeTrunks.count = placed
      treeCrowns.count = placed
      treeTrunks.instanceMatrix.needsUpdate = true
      treeCrowns.instanceMatrix.needsUpdate = true
      treeTrunks.castShadow = true
      treeCrowns.castShadow = true
      scene.add(treeTrunks, treeCrowns)
    }

    // ---- buildings ----
    createBuildings()

    // ---- landmarks ----
    createSpire()
    createDome()
    createTwins()
    createPyramid()
    createRadioTower()
    createFountain()

    // ---- Blender hero assets + traffic ----
    createMonorailGuideway()
    createCars()
    loadCityBlenderAssets()

    // ---- camera focus presets (Overview / Spire / Plaza / Monorail / Airship / Street) ----
    const VIEW_DEFS = {
      overview: { following: null },
      spire: { following: null },
      plaza: { following: null },
      monorail: { following: 'monorail' },
      airship: { following: 'airship' },
      street: { following: 'street' }
    }
    const camAnim = {
      tween: null, followKey: null,
      prevAnchor: new THREE.Vector3(), prevQuat: new THREE.Quaternion()
    }
    const _viewPos = new THREE.Vector3()
    const _viewTgt = new THREE.Vector3()
    const _viewAnchor = new THREE.Vector3()
    const _viewQuat = new THREE.Quaternion()
    const _viewCurQuat = new THREE.Quaternion()
    const _viewInvQuat = new THREE.Quaternion()
    const _viewDq = new THREE.Quaternion()
    const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

    function getViewPose(key, outPos, outTarget) {
      const aspect = camera.aspect
      if (key === 'overview') {
        outTarget.fromArray(OVERVIEW_TARGET)
        outPos.fromArray(OVERVIEW_CAM)
        if (aspect < 1) {
          const pull = Math.min(1.55, 1 / Math.max(0.64, Math.sqrt(aspect)))
          outPos.sub(outTarget).multiplyScalar(pull).add(outTarget)
        }
      } else if (key === 'spire') {
        // stays inside the airship's orbit so the sky barge can never block the tower
        outTarget.set(0, 20, 13.5)
        outPos.set(-22, 46, 30)
        if (aspect < 1) {
          const pull = 1.15
          outPos.sub(outTarget).multiplyScalar(pull).add(outTarget)
        }
      } else if (key === 'plaza') {
        outTarget.set(0, 4.0, 2.0)
        outPos.set(9.5, 9.5, 16.5)
      } else if (key === 'street') {
        if (heroCar) {
          const g = heroCar.group
          g.getWorldQuaternion(_viewQuat)
          outTarget.copy(g.position).add(new THREE.Vector3(0, 0.95, 2.0).applyQuaternion(_viewQuat))
          outPos.copy(g.position).add(new THREE.Vector3(3.2, 2.7, -7.4).applyQuaternion(_viewQuat))
        } else {
          outTarget.set(20.2, 2.8, 8)
          outPos.set(17.0, 4.4, 36)
        }
      } else if (key === 'monorail') {
        if (!monorailReady || !monorailCars.length) {
          outTarget.fromArray(OVERVIEW_TARGET)
          outPos.fromArray(OVERVIEW_CAM)
          return
        }
        const lead = monorailCars[0].group
        lead.getWorldQuaternion(_viewQuat)
        outTarget.copy(lead.position).add(new THREE.Vector3(0, 2.1, 1.3).applyQuaternion(_viewQuat))
        outPos.copy(lead.position).add(new THREE.Vector3(-8.4, 6.6, -9.4).applyQuaternion(_viewQuat))
      } else if (key === 'airship') {
        if (!airshipReady || !airship) {
          outTarget.fromArray(OVERVIEW_TARGET)
          outPos.fromArray(OVERVIEW_CAM)
          return
        }
        const g = airship.group
        g.getWorldQuaternion(_viewQuat)
        outTarget.copy(g.position).add(new THREE.Vector3(0, -0.4, 1.0).applyQuaternion(_viewQuat))
        outPos.copy(g.position).add(new THREE.Vector3(15, 7.5, 18).applyQuaternion(_viewQuat))
      }
    }

    function getFollowAnchor(key, out) {
      if (key === 'monorail' && monorailCars.length) {
        const p = monorailCars[0].group.position
        return out.set(p.x, p.y + 2.2, p.z)
      }
      if (key === 'airship' && airship) {
        return out.copy(airship.group.position)
      }
      if (key === 'street' && heroCar) {
        return out.copy(heroCar.group.position)
      }
      getViewPose(key, _viewPos, out)
      return out
    }

    function getFollowOrientation(key, out) {
      if (key === 'monorail' && monorailCars.length) return out.copy(monorailCars[0].group.quaternion)
      if (key === 'airship' && airship) return out.copy(airship.group.quaternion)
      if (key === 'street' && heroCar) return out.copy(heroCar.group.quaternion)
      return out.identity()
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
            getFollowOrientation(tw.key, camAnim.prevQuat)
          }
        }
        return
      }
      if (camAnim.followKey) {
        const key = camAnim.followKey
        getFollowAnchor(key, _viewAnchor)
        getFollowOrientation(key, _viewCurQuat)
        // rotate the whole camera/target rig around the anchor, then translate it
        _viewInvQuat.copy(camAnim.prevQuat).invert()
        _viewDq.copy(_viewCurQuat).multiply(_viewInvQuat)
        camera.position.sub(camAnim.prevAnchor).applyQuaternion(_viewDq).add(_viewAnchor)
        orbit.target.sub(camAnim.prevAnchor).applyQuaternion(_viewDq).add(_viewAnchor)
        camAnim.prevAnchor.copy(_viewAnchor)
        camAnim.prevQuat.copy(_viewCurQuat)
      }
    }

    function startFocus(key) {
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
    startFocusRef = startFocus

    focusController = (key) => {
      if (!VIEW_DEFS[key] || !camera || !orbit) return
      if ((key === 'monorail' && !monorailReady) || (key === 'airship' && !airshipReady) || (key === 'street' && !heroCar)) {
        pendingFocus = key
        focusKey.value = key
        autoRotate.value = false
        return
      }
      pendingFocus = null
      startFocus(key)
    }
    const cancelFocusTween = () => {
      pendingFocus = null
      if (!camAnim.tween) return
      const key = camAnim.tween.key
      camAnim.tween = null
      if (VIEW_DEFS[key]?.following) {
        camAnim.followKey = key
        getFollowAnchor(key, camAnim.prevAnchor)
        getFollowOrientation(key, camAnim.prevQuat)
      }
    }
    const onFocusPointer = () => cancelFocusTween()
    const onFocusWheel = () => cancelFocusTween()
    const onFocusKeyDown = (e) => {
      if (!['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) return
      if (camAnim.tween || camAnim.followKey || pendingFocus) {
        pendingFocus = null
        camAnim.tween = null
        camAnim.followKey = null
        if (focusKey.value !== 'overview' && focusKey.value !== 'free') focusKey.value = 'free'
      }
    }
    renderer.domElement.addEventListener('pointerdown', onFocusPointer)
    renderer.domElement.addEventListener('wheel', onFocusWheel, { passive: true })
    window.addEventListener('keydown', onFocusKeyDown)

    const onResize = () => {
      const w = container.clientWidth
      const h = container.clientHeight
      const curDpr = Math.min(window.devicePixelRatio, 2)
      camera.aspect = w / h
      camera.fov = camera.aspect < 1 ? 60 : 52
      camera.updateProjectionMatrix()
      renderer.setPixelRatio(curDpr)
      renderer.setSize(w, h)
      composer.setPixelRatio(curDpr)
      composer.setSize(w, h)
    }
    window.addEventListener('resize', onResize)
    dispose.onCleanup = () => {
      window.removeEventListener('resize', onResize)
      renderer.domElement.removeEventListener('pointerdown', onFocusPointer)
      renderer.domElement.removeEventListener('wheel', onFocusWheel)
      window.removeEventListener('keydown', onFocusKeyDown)
    }

    // ---- animation ----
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
      updateCars(CLOCK_DELTA)
      updateMonorail(elapsed)
      updateAirship(elapsed)
      if (beaconGroup) beaconGroup.rotation.y = elapsed * 0.9
      if (blinkMat) blinkMat.emissiveIntensity = 0.4 + 1.8 * Math.pow(Math.max(0, Math.sin(elapsed * 2.2)), 3)
      if (fountain) {
        for (const jet of fountain.jets) {
          const s = 0.7 + 0.5 * Math.abs(Math.sin(elapsed * 1.8 + jet.phase))
          jet.mesh.scale.y = s
          jet.mesh.position.y = jet.baseY + (jet.height * s) / 2
        }
        const p = 1 + Math.sin(elapsed * 1.2) * 0.02
        fountain.disc.scale.set(p, 1, p)
        fountain.disc2.scale.set(p, 1, p)
        fountain.disc.rotation.y = elapsed * 0.1
        fountain.disc2.rotation.y = -elapsed * 0.18
        for (const m of fountain.mist) {
          const t = (elapsed * m.speed + m.phase) % 1
          const rr = m.r * (1 + t * 0.3)
          m.sprite.position.set(Math.cos(m.a) * rr, m.baseY + t * m.rise, Math.sin(m.a) * rr)
          m.sprite.scale.setScalar(m.size * (0.5 + t * 1.2))
          m.sprite.material.opacity = 0.38 * (1 - t) * Math.min(1, t * 5)
        }
      }
      orbit.update()
      updateCameraFocus(CLOCK_DELTA)
      composer.render()
    }
    animate()
  }

  // ---------- buildings ----------

  function createBuildings() {
    const detailMat = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.68, metalness: 0.2
    })
    const glowDetailMat = new THREE.MeshBasicMaterial({ vertexColors: true })

    // shared facade tile library: 6 styles x 3 variants
    const facLib = FACADE_STYLES.map((style, si) =>
      [0, 1, 2].map((v) => {
        const tile = makeFacadeTile(si, v)
        const map = makeKitTexture(tile.colorC, true, 8)
        const glow = makeKitTexture(tile.glowC, true, 8)
        texAssets.push(map, glow)
        return { map, glow }
      })
    )
    // shop display interiors, awnings, signs and rooftop billboards
    const shopMats = Array.from({ length: 8 }, (_, i) => {
      const tex = toTex(makeStorefrontDisplayCanvas(i))
      tex.anisotropy = 8
      texAssets.push(tex)
      return new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color().setRGB(1.06, 1.03, 1.0) })
    })
    const awningMats = Array.from({ length: 6 }, (_, i) => {
      const tex = makeKitTexture(makeAwningCanvas(i), false, 4)
      texAssets.push(tex)
      return new THREE.MeshStandardMaterial({
        map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.28,
        roughness: 0.85, side: THREE.DoubleSide
      })
    })
    const signMats = Array.from({ length: 16 }, () => {
      const tex = toTex(makeSignCanvas())
      tex.anisotropy = 4
      texAssets.push(tex)
      return new THREE.MeshStandardMaterial({
        map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 1.55, roughness: 0.45
      })
    })
    const billboardMats = Array.from({ length: 8 }, (_, i) => {
      const tex = makeKitTexture(makeBillboardCanvas(i), false, 8)
      texAssets.push(tex)
      return new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color().setRGB(1.08, 1.04, 1.1) })
    })

    // small geometry helpers that emit vertex-coloured parts ready for merging
    const addBox = (list, w, h, d, x, y, z, col, rx = 0, ry = 0, rz = 0) => {
      const g = new THREE.BoxGeometry(w, h, d)
      if (rx) g.rotateX(rx)
      if (ry) g.rotateY(ry)
      if (rz) g.rotateZ(rz)
      g.translate(x, y, z)
      list.push(tintGeo(g, col[0], col[1], col[2]))
      return g
    }
    const addBeam = (list, a, b, thick, col) => {
      const A = new THREE.Vector3(...a)
      const B = new THREE.Vector3(...b)
      const dir = B.clone().sub(A)
      const len = dir.length()
      const g = new THREE.BoxGeometry(thick, thick, len)
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir.normalize()))
      const mid = A.add(B).multiplyScalar(0.5)
      g.translate(mid.x, mid.y, mid.z)
      list.push(tintGeo(g, col[0], col[1], col[2]))
      return g
    }
    const addCyl = (list, rTop, rBot, h, x, y, z, col, axis = 'y', seg = 10) => {
      const g = new THREE.CylinderGeometry(rTop, rBot, h, seg)
      if (axis === 'x') g.rotateZ(Math.PI / 2)
      else if (axis === 'z') g.rotateX(Math.PI / 2)
      g.translate(x, y, z)
      list.push(tintGeo(g, col[0], col[1], col[2]))
      return g
    }
    const addCone = (list, r, h, x, y, z, col, seg = 8, rx = 0, rz = 0) => {
      const g = new THREE.ConeGeometry(r, h, seg)
      if (rx) g.rotateX(rx)
      if (rz) g.rotateZ(rz)
      g.translate(x, y, z)
      list.push(tintGeo(g, col[0], col[1], col[2]))
      return g
    }
    const addSphere = (list, r, x, y, z, col, sx = 1, sy = 1, sz = 1) => {
      const g = new THREE.SphereGeometry(r, 8, 6)
      g.scale(sx, sy, sz)
      g.translate(x, y, z)
      list.push(tintGeo(g, col[0], col[1], col[2]))
      return g
    }
    const addRing = (list, rIn, rOut, x, y, z, col) => {
      const g = new THREE.RingGeometry(rIn, rOut, 24)
      g.rotateX(-Math.PI / 2)
      g.translate(x, y, z)
      list.push(tintGeo(g, col[0], col[1], col[2]))
      return g
    }

    const COL = {
      nearBlack: [0.022, 0.027, 0.04], dark: [0.045, 0.052, 0.07],
      roof: [0.065, 0.075, 0.1], metal: [0.2, 0.24, 0.3], steel: [0.28, 0.32, 0.38],
      lightSteel: [0.42, 0.46, 0.52], chrome: [0.58, 0.62, 0.68],
      concrete: [0.28, 0.29, 0.32], lightConc: [0.4, 0.4, 0.42], rust: [0.3, 0.17, 0.1],
      wood: [0.23, 0.145, 0.08], woodDark: [0.12, 0.075, 0.045],
      green: [0.08, 0.24, 0.1], greenL: [0.14, 0.36, 0.14], planter: [0.2, 0.13, 0.1],
      glassDark: [0.035, 0.075, 0.11], skin: [0.05, 0.06, 0.08]
    }

    const makeBuilding = (w, h, d, styleIdx, isFactory, rand, glow) => {
      const style = FACADE_STYLES[isFactory ? 5 : styleIdx]
      const kind = style.kind
      const variant = Math.floor(rand() * 3)
      const lib = facLib[isFactory ? 5 : styleIdx][variant]
      const g = new THREE.Group()
      const detail = []
      const glowP = []
      const shopGeos = []
      const signGeos = []
      const accentIndex = Math.floor(rand() * style.neon.length)
      const accent = style.neon[accentIndex]
      const accent2 = style.neon[(accentIndex + 1) % style.neon.length]
      const warmGlow = [1.8, 1.12, 0.52]

      const facMat = new THREE.MeshStandardMaterial({
        map: lib.map,
        emissiveMap: lib.glow,
        emissive: 0xffffff,
        emissiveIntensity: glow * (kind === 'glass' || kind === 'teal' ? 0.84 : 0.78),
        color: new THREE.Color().setScalar(1.0 + rand() * 0.16),
        roughness: kind === 'glass' || kind === 'teal' ? 0.38 : 0.66,
        metalness: kind === 'glass' || kind === 'teal' ? 0.42 : 0.14
      })

      // ---------- massing: stepped tiers ----------
      const GF = kind === 'factory'
        ? Math.min(3.4, Math.max(2.0, h * 0.52))
        : Math.min(3.6, Math.max(2.5, h * 0.34))
      let fracs
      let shrinks
      if (kind === 'factory' || kind === 'brick') {
        fracs = [1]; shrinks = [0]
      } else if (h >= 22) {
        fracs = [0.58, 0.25, 0.17]
        shrinks = [0, Math.min(1.35, w * 0.11), Math.min(2.35, w * 0.19)]
      } else if (h >= 13) {
        fracs = kind === 'deco' ? [0.63, 0.37] : [0.7, 0.3]
        shrinks = [0, Math.min(1.2, w * 0.12)]
      } else {
        fracs = [1]; shrinks = [0]
      }
      const tiers = []
      let yAcc = 0
      for (let i = 0; i < fracs.length; i++) {
        const th = h * fracs[i]
        const tw = Math.max(3.1, w - 2 * shrinks[i])
        const td = Math.max(3.1, d - 2 * shrinks[i])
        tiers.push({ y0: yAcc, h: th, w: tw, d: td, top: yAcc + th })
        yAcc += th
      }
      const topTier = tiers[tiers.length - 1]

      const towerGeos = tiers.map((t, ti) => {
        const geo = makeTiledBoxGeometry(t.w, t.h, t.d, FACADE_TILE_W, FACADE_TILE_H, rand() * 0.6, ti * 0.37 + rand() * 0.3)
        geo.translate(0, t.y0 + t.h / 2, 0)
        return geo
      })
      const towerMesh = new THREE.Mesh(BufferGeometryUtils.mergeGeometries(towerGeos, false), facMat)
      towerMesh.castShadow = true
      towerMesh.receiveShadow = true
      g.add(towerMesh)

      // ---------- upper-floor architecture on every tier ----------
      for (let ti = 0; ti < tiers.length; ti++) {
        const t = tiers[ti]
        const tw = t.w, td = t.d, th = t.h, y0 = t.y0, yTop = t.top
        const isTop = ti === tiers.length - 1
        const trim = style.trim
        const startArch = ti === 0 ? GF : y0 + 0.25

        // roof / terrace slab + heavy cornice
        addBox(detail, tw + 0.2, 0.16, td + 0.2, 0, yTop - 0.08, 0, COL.roof)
        addBox(detail, tw + (isTop ? 0.6 : 0.44), 0.26, td + (isTop ? 0.6 : 0.44), 0, yTop - 0.2, 0, trim)
        addBox(detail, tw + (isTop ? 0.36 : 0.24), 0.14, td + (isTop ? 0.36 : 0.24), 0, isTop ? yTop - 0.02 : yTop - 0.36, 0, style.metal)

        // horizontal belt courses (aligned to floors)
        const bandStep = kind === 'deco' ? 3.2 : 6.4
        let bandY = y0 + bandStep
        if (ti === 0 && bandY < GF + 0.8) bandY += bandStep
        let bandCount = 0
        while (bandY < yTop - 0.75 && bandCount < 8) {
          addBox(detail, tw + 0.14, 0.11, 0.14, 0, bandY, td / 2 + 0.03, trim)
          addBox(detail, tw + 0.14, 0.11, 0.14, 0, bandY, -(td / 2 + 0.03), trim)
          addBox(detail, 0.14, 0.11, td + 0.14, tw / 2 + 0.03, bandY, 0, trim)
          addBox(detail, 0.14, 0.11, td + 0.14, -(tw / 2 + 0.03), bandY, 0, trim)
          bandY += bandStep
          bandCount++
        }

        // vertical piers / fins + corner pylons
        const verticalStyle = kind === 'glass' || kind === 'teal' || kind === 'deco'
        const archH = yTop - 0.45 - startArch
        if (archH > 1.2) {
          const archY = (startArch + yTop - 0.45) / 2
          if (verticalStyle) {
            const nX = Math.max(2, Math.round(tw / 3.4))
            const nZ = Math.max(2, Math.round(td / 3.4))
            for (let i = 1; i < nX; i++) {
              const x = -tw / 2 + (i * tw) / nX
              addBox(detail, 0.16, archH, 0.18, x, archY, td / 2 + 0.05, style.metal)
              addBox(detail, 0.16, archH, 0.18, x, archY, -(td / 2 + 0.05), style.metal)
            }
            for (let i = 1; i < nZ; i++) {
              const z = -td / 2 + (i * td) / nZ
              addBox(detail, 0.18, archH, 0.16, tw / 2 + 0.05, archY, z, style.metal)
              addBox(detail, 0.18, archH, 0.16, -(tw / 2 + 0.05), archY, z, style.metal)
            }
          }
          if (verticalStyle || kind === 'warm') {
            const pw = verticalStyle ? 0.4 : 0.24
            for (const sx of [-1, 1]) {
              for (const sz of [-1, 1]) {
                addBox(detail, pw, archH, pw, sx * (tw / 2 - 0.02), archY, sz * (td / 2 - 0.02), verticalStyle ? trim : style.metal)
              }
            }
          }
        }

        // exterior drainpipes at the back corners
        if (kind === 'warm' || kind === 'brick' || kind === 'factory') {
          for (const sx of [-1, 1]) {
            const px = sx * (tw / 2 + 0.07)
            const pz = -td / 2 + 0.55
            addCyl(detail, 0.065, 0.065, Math.max(0.5, yTop - y0 - 0.4), px, y0 + (yTop - y0) / 2, pz, COL.metal, 'y', 7)
            addBox(detail, 0.34, 0.09, 0.34, px, yTop - 0.42, pz, COL.metal)
          }
        }

        // --- warm residential: balconies on front (+Z) and one side (+X) ---
        if (kind === 'warm') {
          const floorH = 3.2
          const firstY = (ti === 0 ? GF + 0.85 : y0 + 1.1)
          const nFl = Math.max(0, Math.min(7, Math.floor((yTop - firstY - 1.0) / floorH)))
          const bays = tw >= 6.2 ? 2 : 1
          for (let fl = 0; fl < nFl; fl++) {
            const by = firstY + fl * floorH
            for (let b = 0; b < bays; b++) {
              const bx = bays === 1 ? 0 : -tw / 4 + (b * tw) / 2
              const bw = Math.min(2.0, tw / bays - 0.75)
              const depth = 0.95
              const bz = td / 2 + depth / 2
              addBox(detail, bw, 0.1, depth, bx, by, bz, COL.concrete) // slab
              addBox(detail, bw + 0.08, 0.07, 0.07, bx, by + 0.92, bz + depth / 2 - 0.04, COL.metal) // top rail
              addBox(detail, bw + 0.08, 0.05, 0.05, bx, by + 0.48, bz + depth / 2 - 0.04, COL.metal) // mid rail
              for (const ox of [-bw / 2, 0, bw / 2]) {
                addBox(detail, 0.045, 0.92, 0.045, bx + ox, by + 0.48, bz + depth / 2 - 0.04, COL.metal)
              }
              for (const sx of [-1, 1]) {
                addBox(detail, 0.045, 0.06, depth, bx + sx * bw / 2, by + 0.92, bz, COL.metal)
              }
              if (rand() < 0.45) {
                const px = bx + (b === 0 ? 1 : -1) * bw * 0.32
                addBox(detail, 0.5, 0.24, 0.24, px, by + 0.62, bz + depth / 2 - 0.18, COL.planter)
                addSphere(detail, 0.2, px, by + 0.84, bz + depth / 2 - 0.18, COL.greenL, 1.25, 0.8, 1.0)
                addSphere(detail, 0.13, px + 0.18, by + 0.8, bz + depth / 2 - 0.1, COL.green, 1.0, 0.9, 1.0)
              }
            }
          }
          // side balconies on +X face for some floors
          if (td >= 4.6) {
            const sideBays = td >= 7 ? 2 : 1
            for (let fl = 0; fl < Math.min(nFl, 4); fl++) {
              if (rand() < 0.18) continue
              const by = firstY + fl * floorH
              for (let b = 0; b < sideBays; b++) {
                const bz = sideBays === 1 ? 0 : -td / 4 + (b * td) / 2
                const bw = Math.min(1.8, td / sideBays - 0.8)
                const depth = 0.85
                const bx = tw / 2 + depth / 2
                addBox(detail, depth, 0.1, bw, bx, by, bz, COL.concrete)
                addBox(detail, 0.07, 0.07, bw + 0.08, bx + depth / 2 - 0.04, by + 0.92, bz, COL.metal)
                addBox(detail, 0.05, 0.05, bw + 0.08, bx + depth / 2 - 0.04, by + 0.48, bz, COL.metal)
                for (const oz of [-bw / 2, 0, bw / 2]) {
                  addBox(detail, 0.045, 0.92, 0.045, bx + depth / 2 - 0.04, by + 0.48, bz + oz, COL.metal)
                }
              }
            }
          }
        }

        // --- brick walk-up: fire escape + external pipes ---
        if (kind === 'brick') {
          const floorH = 3.2
          const firstY = GF + 1.1
          const nFl = Math.floor((yTop - firstY - 0.6) / floorH)
          if (nFl >= 1) {
            const fx = tw * 0.16
            const fw = Math.min(2.15, tw * 0.42)
            const fz = td / 2 + 0.52
            const iron = [0.07, 0.08, 0.1]
            for (let k = 0; k <= nFl; k++) {
              const py = firstY + k * floorH
              if (py > yTop - 0.6) break
              addBox(detail, fw, 0.06, 0.92, fx, py, fz, iron)
              addBox(detail, fw + 0.05, 0.055, 0.055, fx, py + 0.86, fz + 0.43, iron)
              addBox(detail, fw + 0.05, 0.04, 0.04, fx, py + 0.45, fz + 0.43, iron)
              for (const ox of [-fw / 2, 0, fw / 2]) {
                addBox(detail, 0.045, 0.86, 0.045, fx + ox, py + 0.43, fz + 0.43, iron)
              }
              for (const sx of [-1, 1]) {
                addBox(detail, 0.04, 0.05, 0.9, fx + sx * fw / 2, py + 0.86, fz, iron)
              }
              if (k < nFl) {
                // zig-zag stair + landing ladder between this platform and the next
                addBeam(detail, [fx - fw * 0.42, py + 0.08, fz + 0.22], [fx + fw * 0.38, py + floorH, fz + 0.22], 0.055, iron)
                addBeam(detail, [fx + fw * 0.42, py + 0.08, fz + 0.05], [fx - fw * 0.38, py + floorH, fz + 0.05], 0.04, iron)
              }
            }
            // drop ladder at the bottom
            addBeam(detail, [fx - fw * 0.38, firstY, fz + 0.4], [fx - fw * 0.38, Math.max(0.6, firstY - 2.8), fz + 0.4], 0.045, iron)
            addBeam(detail, [fx - fw * 0.3, firstY, fz + 0.4], [fx - fw * 0.3, Math.max(0.6, firstY - 2.8), fz + 0.4], 0.04, iron)
            for (let r = 0; r < 5; r++) {
              const ry = Math.max(0.6, firstY - 0.4 - r * 0.55)
              addBox(detail, fw * 0.13, 0.035, 0.035, fx - fw * 0.34, ry, fz + 0.4, iron)
            }
          }
        }

        // --- small AC units on warm/brick facades ---
        if (kind === 'warm' || kind === 'brick') {
          const floorH = 3.2
          const firstY = (ti === 0 ? GF + 1.9 : y0 + 2.0)
          const nFl = Math.min(6, Math.floor((yTop - firstY - 0.8) / floorH))
          const bays = Math.max(1, Math.round(tw / 3.2))
          for (let fl = 0; fl < nFl; fl++) {
            for (let b = 0; b < bays; b++) {
              if (rand() > 0.26) continue
              const ax = -tw / 2 + ((b + 0.5) * tw) / bays
              addBox(detail, 0.56, 0.34, 0.32, ax, firstY + fl * floorH, td / 2 + 0.18, COL.steel)
              addBox(detail, 0.4, 0.05, 0.02, ax, firstY + fl * floorH, td / 2 + 0.355, COL.dark)
              addBox(detail, 0.5, 0.04, 0.36, ax, firstY + fl * floorH - 0.2, td / 2 + 0.16, COL.metal)
            }
          }
        }

        // --- deco crown + glowing vertical accent strips on upper tiers ---
        if (kind === 'deco' && isTop) {
          const cw = tw * 0.62, cd = td * 0.62
          addBox(detail, cw, 0.55, cd, 0, yTop + 0.27, 0, trim)
          addBox(detail, cw * 0.72, 0.48, cd * 0.72, 0, yTop + 0.78, 0, style.metal)
          addBox(detail, cw * 0.44, 0.42, cd * 0.44, 0, yTop + 1.22, 0, trim)
        }
        if ((kind === 'deco' || kind === 'glass' || kind === 'teal') && th > 6) {
          const gx = tw / 2 - 0.3
          const gh = Math.min(th * 0.55, 8)
          addBox(glowP, 0.07, gh, 0.07, gx, yTop - 0.55 - gh / 2, td / 2 + 0.08, accent2)
          addBox(glowP, 0.07, gh, 0.07, -gx, yTop - 0.55 - gh / 2, td / 2 + 0.08, accent2)
        }
      }

      // ---------- ground-floor storefront (or loading dock) ----------
      let awningGeo = null
      let awningMat = null
      {
        const faceIdx = Math.floor(rand() * 4)
        const rotY = [Math.PI / 2, -Math.PI / 2, 0, Math.PI][faceIdx]
        const fx = faceIdx === 0 ? w / 2 : faceIdx === 1 ? -w / 2 : 0
        const fz = faceIdx === 2 ? d / 2 : faceIdx === 3 ? -d / 2 : 0
        const frontM = new THREE.Matrix4().makeRotationY(rotY)
        frontM.setPosition(fx, 0, fz)
        const fw = faceIdx < 2 ? d : w
        const coverW = Math.max(2.4, fw - 1.0)
        const sfD = []
        const sfG = []
        const signMat = signMats[Math.floor(rand() * signMats.length)]
        const neonCol = rand() < 0.55 ? accent : accent2
        const frontV = Math.max(1.7, Math.min(GF - 0.45, 3.1))

        if (kind === 'factory') {
          // loading dock: roll-up shutter, canopy, bollards, office window/door
          const shutterW = Math.max(2.2, Math.min(3.9, coverW * 0.6))
          const shutterH = Math.min(frontV, 2.4)
          const shutterX = -coverW * 0.12
          addBox(sfD, coverW + 0.1, frontV, 0.08, 0, 0.08 + frontV / 2, 0.04, COL.nearBlack)
          addBox(sfD, shutterW + 0.28, shutterH + 0.18, 0.16, shutterX, 0.14 + shutterH / 2, 0.1, COL.metal)
          addBox(sfD, shutterW, shutterH, 0.08, shutterX, 0.14 + shutterH / 2, 0.15, [0.21, 0.25, 0.29])
          const slats = Math.max(5, Math.floor(shutterH / 0.24))
          for (let s = 0; s < slats; s++) {
            const sy = 0.24 + s * (shutterH / slats)
            addBox(sfD, shutterW - 0.05, 0.035, 0.03, shutterX, sy, 0.2, s % 2 ? [0.12, 0.14, 0.17] : [0.32, 0.36, 0.4])
          }
          addBox(sfD, shutterW + 0.9, 0.14, 1.35, shutterX, frontV - 0.1, 0.68, COL.metal)
          addBox(sfD, shutterW + 0.96, 0.08, 0.1, shutterX, frontV - 0.18, 1.34, COL.steel)
          addBox(sfG, shutterW * 0.72, 0.045, 0.05, shutterX, frontV - 0.22, 0.5, [1.8, 0.8, 0.3])
          for (const ox of [-0.42, 0.42]) {
            addBeam(sfD, [shutterX + (shutterW + 0.6) * ox, frontV - 0.05, 0.1], [shutterX + (shutterW + 0.6) * ox, frontV - 0.2, 1.16], 0.06, COL.metal)
          }
          for (const ox of [-shutterW / 2 - 0.25, shutterW / 2 + 0.25]) {
            addCyl(sfD, 0.07, 0.09, 0.86, shutterX + ox, 0.43, 0.72, [0.7, 0.46, 0.08], 'y', 8)
            addBox(glowP, 0.12, 0.08, 0.12, shutterX + ox, 0.9, 0.72, accent)
          }
          // dock edge hazard strip
          for (let s = 0; s < 6; s++) {
            addBox(sfD, shutterW / 6 - 0.05, 0.09, 0.12, shutterX - shutterW / 2 + (s + 0.5) * (shutterW / 6), 0.14, 0.3, s % 2 ? [0.72, 0.58, 0.08] : [0.08, 0.08, 0.09])
          }
          // small office window + door on the right
          const officeX = coverW / 2 - 0.75
          addBox(sfD, 0.95, 1.55, 0.07, officeX, 1.25, 0.05, COL.dark)
          const win = new THREE.PlaneGeometry(0.72, 1.1)
          win.translate(officeX, 1.38, 0.1)
          win.applyMatrix4(frontM)
          shopGeos.push(win)
          addBox(sfD, 0.9, 2.05, 0.1, officeX, 1.06, 0.14, COL.metal)
          addBox(sfD, 0.66, 1.85, 0.05, officeX, 1.04, 0.2, COL.dark)
          addBox(sfD, 0.5, 1.1, 0.03, officeX, 1.35, 0.23, COL.glassDark)
          addBox(sfD, 0.04, 0.34, 0.05, officeX - 0.2, 1.05, 0.25, COL.chrome)
          addBox(sfG, 0.2, 0.07, 0.08, officeX, 2.18, 0.2, warmGlow)
          // factory sign on the canopy fascia
          const fSignW = Math.min(coverW * 0.72, 6.4)
          addBox(sfD, fSignW + 0.2, 0.72, 0.12, shutterX, GF - 0.05, 0.35, COL.dark)
          const fSignGeo = new THREE.BoxGeometry(fSignW, 0.56, 0.12)
          fSignGeo.translate(shutterX, GF - 0.05, 0.43)
          fSignGeo.applyMatrix4(frontM)
          signGeos.push(fSignGeo)
        } else {
          const doorW = Math.min(0.95, Math.max(0.72, coverW * 0.22))
          const shopW = Math.max(1.1, coverW - doorW - 0.42)
          const displayX = -coverW / 2 + shopW / 2 + 0.05
          const doorX = coverW / 2 - doorW / 2 - 0.04
          const winH = Math.min(2.15, GF - 0.85)
          const winY = 0.5 + winH / 2
          const closed = rand() < 0.13
          addBox(sfD, coverW + 0.12, GF - 0.45, 0.09, 0, 0.1 + (GF - 0.45) / 2, 0.045, COL.nearBlack)
          // header/fascia + pilasters + kick plate
          addBox(sfD, coverW + 0.26, 0.24, 0.2, 0, GF - 0.2, 0.12, style.trim)
          addBox(sfD, 0.2, GF - 0.36, 0.17, -(coverW / 2 + 0.04), 0.1 + (GF - 0.36) / 2, 0.1, style.trim)
          addBox(sfD, 0.2, GF - 0.36, 0.17, coverW / 2 + 0.04, 0.1 + (GF - 0.36) / 2, 0.1, style.trim)
          addBox(sfD, coverW + 0.16, 0.15, 0.15, 0, 0.1, 0.12, style.trim)
          // shop window display plane
          if (!closed) {
            const sGeo = new THREE.PlaneGeometry(shopW - 0.16, winH)
            sGeo.translate(displayX, winY, 0.1)
            sGeo.applyMatrix4(frontM)
            shopGeos.push(sGeo)
          } else {
            addBox(sfD, shopW - 0.1, winH, 0.06, displayX, winY, 0.1, COL.metal)
            for (let s = 0; s < Math.floor(winH / 0.23); s++) {
              addBox(sfD, shopW - 0.14, 0.035, 0.03, displayX, winY - winH / 2 + 0.14 + s * 0.23, 0.14, s % 2 ? [0.14, 0.16, 0.19] : [0.34, 0.38, 0.43])
            }
          }
          // window frame + mullions
          addBox(sfD, shopW, 0.12, 0.13, displayX, winY + winH / 2 + 0.04, 0.13, style.metal)
          addBox(sfD, shopW, 0.12, 0.13, displayX, winY - winH / 2 - 0.04, 0.13, style.metal)
          addBox(sfD, 0.09, winH, 0.12, displayX - shopW / 2 + 0.04, winY, 0.13, style.metal)
          addBox(sfD, 0.09, winH, 0.12, displayX + shopW / 2 - 0.04, winY, 0.13, style.metal)
          if (shopW > 2.4) {
            for (let m = 1; m <= 2; m++) {
              addBox(sfD, 0.055, winH, 0.1, displayX - shopW / 2 + (shopW * m) / 3, winY, 0.155, style.metal)
            }
          }
          // neon strips framing the display + warm door lamp
          addBox(sfG, shopW - 0.08, 0.045, 0.045, displayX, winY + winH / 2 + 0.13, 0.17, neonCol)
          addBox(sfG, 0.045, winH - 0.1, 0.045, displayX - shopW / 2 + 0.01, winY, 0.17, neonCol)
          addBox(sfG, 0.045, winH - 0.1, 0.045, displayX + shopW / 2 - 0.01, winY, 0.17, neonCol)
          // door: recess, frame, glass panel, handle, transom light
          const doorH = Math.min(2.25, GF - 0.55)
          addBox(sfD, doorW + 0.12, doorH + 0.1, 0.1, doorX, 0.12 + doorH / 2, 0.08, style.metal)
          addBox(sfD, doorW - 0.12, doorH - 0.1, 0.06, doorX, 0.12 + (doorH - 0.1) / 2 + 0.02, 0.14, COL.dark)
          const dGlass = new THREE.PlaneGeometry((doorW - 0.22) * 0.8, doorH * 0.58)
          const uvD = dGlass.attributes.uv
          for (let i = 0; i < uvD.count; i++) uvD.setXY(i, 0.15 + uvD.getX(i) * 0.7, 0.2 + uvD.getY(i) * 0.65)
          dGlass.translate(doorX, 0.35 + doorH * 0.52, 0.175)
          dGlass.applyMatrix4(frontM)
          shopGeos.push(dGlass)
          addBox(sfD, 0.045, 0.42, 0.05, doorX - doorW * 0.31, 1.0, 0.2, COL.chrome)
          addBox(sfD, 0.1, 0.1, 0.06, doorX + doorW * 0.3, 1.1, 0.2, COL.chrome)
          addBox(sfG, 0.24, 0.08, 0.07, doorX, doorH + 0.36, 0.16, warmGlow)
          // awning (striped canvas) with support struts
          const hasAwning = kind === 'warm' || kind === 'brick' || kind === 'deco' || rand() < 0.35
          if (hasAwning) {
            const awW = Math.min(shopW + doorW * 0.55, 7.4)
            const awDepth = 1.05
            const awGeo = new THREE.BoxGeometry(awW, 0.055, awDepth)
            awGeo.rotateX(0.3)
            awGeo.translate(0, GF - 0.53, 0.5 + awDepth / 2)
            awGeo.applyMatrix4(frontM)
            awningGeo = awGeo
            awningMat = awningMats[Math.floor(rand() * awningMats.length)]
            for (const sx of [-1, 1]) {
              addBeam(sfD, [sx * awW * 0.43, GF - 0.3, 0.08], [sx * awW * 0.43, GF - 0.8, 0.5 + awDepth - 0.12], 0.045, COL.metal)
            }
            addBox(sfG, awW * 0.82, 0.04, 0.04, 0, GF - 0.86, 0.5 + awDepth - 0.12, accent2)
          }
          // shop sign on the fascia + optional projecting blade sign
          const signW = Math.min(coverW * 0.84, 7.2)
          addBox(sfD, signW + 0.2, 0.7, 0.13, 0, GF + 0.12, 0.2, COL.dark)
          const sGeo = new THREE.BoxGeometry(signW, 0.56, 0.13)
          sGeo.translate(0, GF + 0.12, 0.28)
          sGeo.applyMatrix4(frontM)
          signGeos.push(sGeo)
          if (rand() < 0.5) {
            const side = rand() < 0.5 ? 1 : -1
            const bx = side * (coverW / 2 + 0.48)
            const by = GF + 1.7 + rand() * 0.9
            addBox(sfD, 0.58, 0.07, 0.09, side * (coverW / 2 + 0.18), by + 0.75, 0.35, COL.metal)
            addBox(sfD, 0.58, 0.07, 0.09, side * (coverW / 2 + 0.18), by - 0.75, 0.35, COL.metal)
            const bGeo = new THREE.BoxGeometry(0.14, 1.9, 0.58)
            bGeo.translate(bx, by, 0.48)
            bGeo.applyMatrix4(frontM)
            signGeos.push(bGeo)
            addBox(sfG, 0.05, 1.7, 0.05, side * (coverW / 2 + 0.42), by, 0.8, neonCol)
          }
        }

        // transform storefront details into building-local space and merge with the main shells
        for (const geo of sfD) {
          geo.applyMatrix4(frontM)
          detail.push(geo)
        }
        for (const geo of sfG) {
          geo.applyMatrix4(frontM)
          glowP.push(geo)
        }
        // storefront sign geometry is merged with the shared per-building sign material
        if (signGeos.length) {
          const mergedSign = BufferGeometryUtils.mergeGeometries(signGeos, false)
          const signMesh = new THREE.Mesh(mergedSign, signMat)
          g.add(signMesh)
        }
        if (shopGeos.length) {
          const shopMat = shopMats[Math.floor(rand() * shopMats.length)]
          const shopMesh = new THREE.Mesh(BufferGeometryUtils.mergeGeometries(shopGeos, false), shopMat)
          g.add(shopMesh)
        }
      }
      if (awningGeo && awningMat) {
        const am = new THREE.Mesh(awningGeo, awningMat)
        am.castShadow = true
        g.add(am)
      }

      // ---------- rooftop programme ----------
      {
        const tw = topTier.w, td = topTier.d, yTop = topTier.top
        const topDetail = []
        const trim = style.trim
        // parapet
        addBox(detail, tw + 0.14, 0.58, 0.16, 0, yTop + 0.3, td / 2 + 0.04, trim)
        addBox(detail, tw + 0.14, 0.58, 0.16, 0, yTop + 0.3, -(td / 2 + 0.04), trim)
        addBox(detail, 0.16, 0.58, td, tw / 2 + 0.04, yTop + 0.3, 0, trim)
        addBox(detail, 0.16, 0.58, td, -(tw / 2 + 0.04), yTop + 0.3, 0, trim)
        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) {
            addBox(detail, 0.3, 0.82, 0.3, sx * (tw / 2), yTop + 0.42, sz * (td / 2), style.metal)
            addBox(detail, 0.44, 0.1, 0.44, sx * (tw / 2), yTop + 0.86, sz * (td / 2), trim)
          }
        }
        // glowing crown trim around the parapet
        addBox(glowP, tw * 0.86, 0.06, 0.06, 0, yTop + 0.6, td / 2 + 0.14, accent)
        addBox(glowP, tw * 0.86, 0.06, 0.06, 0, yTop + 0.6, -(td / 2 + 0.14), accent)
        addBox(glowP, 0.06, 0.06, td * 0.86, tw / 2 + 0.14, yTop + 0.6, 0, accent)
        addBox(glowP, 0.06, 0.06, td * 0.86, -(tw / 2 + 0.14), yTop + 0.6, 0, accent)

        const roofCx = tw / 2 - 1.15
        const roofCz = td / 2 - 1.0

        // stair bulkhead + door + vent louvers
        const bhX = -tw * 0.17
        const bhZ = td * 0.08
        addBox(detail, 1.85, 2.0, 1.55, bhX, yTop + 1.0, bhZ, COL.concrete)
        addBox(detail, 2.05, 0.14, 1.75, bhX, yTop + 2.07, bhZ, trim)
        addBox(detail, 0.72, 1.28, 0.07, bhX, yTop + 0.64, bhZ + 0.8, COL.dark)
        addBox(detail, 0.16, 0.05, 0.06, bhX + 0.22, yTop + 0.68, bhZ + 0.85, COL.chrome)
        addBox(glowP, 0.24, 0.07, 0.08, bhX, yTop + 1.48, bhZ + 0.82, warmGlow)
        for (let l = 0; l < 5; l++) {
          addBox(detail, 0.06, 0.05, 0.86, bhX + 0.955, yTop + 0.55 + l * 0.28, bhZ, COL.dark)
        }

        // HVAC package units
        const hvacCount = h > 22 ? 3 : 2
        const hvacSpots = [
          [roofCx * 0.7, -roofCz * 0.45], [roofCx * 0.55, roofCz * 0.05], [roofCx * 0.2, -roofCz * 0.25]
        ]
        for (let i = 0; i < hvacCount; i++) {
          const [hx, hz] = hvacSpots[i]
          if (Math.abs(hx - bhX) < 1.5 && Math.abs(hz - bhZ) < 1.3) continue
          addBox(detail, 1.35, 0.7, 0.95, hx, yTop + 0.55, hz, COL.steel)
          addBox(detail, 1.5, 0.1, 1.08, hx, yTop + 0.22, hz, COL.metal)
          addBox(detail, 1.1, 0.08, 0.72, hx, yTop + 0.94, hz, COL.metal)
          addCyl(detail, 0.3, 0.3, 0.05, hx - 0.24, yTop + 1.0, hz, COL.dark, 'y', 12)
          addCyl(detail, 0.3, 0.3, 0.05, hx + 0.24, yTop + 1.0, hz, COL.dark, 'y', 12)
          addBox(detail, 0.05, 0.45, 0.6, hx + 0.69, yTop + 0.58, hz, COL.dark)
        }
        // pipes + ducts along the roof
        addCyl(detail, 0.08, 0.08, Math.min(tw * 0.55, 4.5), roofCx * 0.5, yTop + 0.32, roofCz * 0.85, COL.metal, 'x', 8)
        addCyl(detail, 0.06, 0.06, Math.min(td * 0.45, 3.6), -(roofCx * 0.65), yTop + 0.3, 0, COL.rust, 'z', 8)
        addBox(detail, 0.4, 0.3, 0.4, -tw * 0.28, yTop + 0.35, -td * 0.22, COL.metal)

        // satellite dishes
        if (h > 10 && tw > 4) {
          const dx = tw * 0.27, dz = -td * 0.28
          addCyl(detail, 0.045, 0.055, 1.15, dx, yTop + 0.82, dz, COL.metal, 'y', 7)
          const dish = new THREE.CylinderGeometry(0.46, 0.14, 0.16, 14)
          dish.rotateX(1.05)
          dish.rotateY(0.5)
          dish.translate(dx + 0.1, yTop + 1.52, dz - 0.05)
          detail.push(tintGeo(dish, 0.42, 0.46, 0.5))
          addCyl(detail, 0.024, 0.024, 0.44, dx + 0.2, yTop + 1.66, dz - 0.16, COL.steel, 'y', 6)
        }

        // water tower for residential / brick buildings
        if ((kind === 'warm' || kind === 'brick') && tw >= 4.0) {
          const wx = tw * 0.22, wz = td * 0.1
          const legH = 1.25
          for (const [ox, oz] of [[-0.62, -0.62], [0.62, -0.62], [-0.62, 0.62], [0.62, 0.62]]) {
            addBeam(detail, [wx + ox, yTop, wz + oz], [wx + ox * 0.78, yTop + legH, wz + oz * 0.78], 0.11, COL.woodDark)
          }
          for (const [ox, oz] of [[-0.62, -0.62], [0.62, -0.62]]) {
            addBeam(detail, [wx + ox, yTop + 0.2, wz + oz], [wx - ox * 0.78, yTop + legH - 0.15, wz + oz * 0.78], 0.055, COL.wood)
          }
          addBox(detail, 1.75, 0.12, 1.75, wx, yTop + legH + 0.05, wz, COL.woodDark)
          addCyl(detail, 0.8, 0.9, 1.55, wx, yTop + legH + 0.93, wz, COL.wood, 'y', 14)
          for (const by of [0.35, 1.05, 1.55]) {
            addCyl(detail, 0.86, 0.86, 0.07, wx, yTop + legH + by, wz, COL.metal, 'y', 14)
          }
          addCone(detail, 1.06, 0.52, wx, yTop + legH + 1.97, wz, COL.woodDark, 14)
          addCyl(detail, 0.035, 0.035, 0.36, wx, yTop + legH + 2.35, wz, COL.metal, 'y', 6)
          addCyl(detail, 0.05, 0.05, 1.45, wx + 0.02, yTop + legH + 0.93, wz + 0.9, COL.metal, 'y', 6)
        }

        // rooftop advertising billboard (faces +Z or -Z, above the parapet)
        if (kind !== 'factory' && h >= 12 && rand() < 0.58 && tw >= 4.2) {
          const bw = Math.min(tw * 0.86, 5.6)
          const bh = bw * (192 / 512)
          const side = rand() < 0.5 ? 1 : -1
          const baseY = yTop + 0.2
          const bbY = yTop + 1.55 + bh / 2
          const bz = side * (td / 2 - 0.1)
          for (const ox of [-bw * 0.36, bw * 0.36]) {
            addBox(detail, 0.12, 1.55 + bh, 0.12, ox, baseY + (1.55 + bh) / 2, bz - side * 0.05, COL.metal)
          }
          for (let row = 0; row < 3; row++) {
            addBox(detail, bw * 0.95, 0.09, 0.09, 0, bbY - bh / 2 + row * bh / 2, bz - side * 0.05, COL.metal)
          }
          for (const ox of [-bw * 0.36, bw * 0.36]) {
            addBeam(detail, [ox, baseY + 0.05, bz - side * 0.75], [ox, baseY + 1.3, bz - side * 0.05], 0.07, COL.metal)
          }
          addBox(detail, bw + 0.22, bh + 0.2, 0.13, 0, bbY, bz, COL.dark)
          const bGeo = new THREE.PlaneGeometry(bw, bh)
          if (side < 0) bGeo.rotateY(Math.PI)
          bGeo.translate(0, bbY, bz + side * 0.085)
          const bMat = billboardMats[Math.floor(rand() * billboardMats.length)]
          const bm = new THREE.Mesh(bGeo, bMat)
          g.add(bm)
          addBox(glowP, bw * 0.82, 0.055, 0.05, 0, bbY - bh / 2 - 0.14, bz + side * 0.12, accent2)
        }

        // helipad on taller towers with enough roof area
        if ((kind === 'glass' || kind === 'teal' || kind === 'deco') && h >= 22 && tw >= 5.4 && td >= 5.4 && rand() < 0.7) {
          const hx = tw * 0.05
          const hz = -td * 0.02
          const hr = Math.min(tw, td) * 0.29
          addCyl(detail, hr, hr, 0.12, hx, yTop + 0.23, hz, COL.dark, 'y', 28)
          addRing(detail, hr * 0.8, hr * 0.92, hx, yTop + 0.3, hz, COL.lightConc)
          addBox(detail, hr * 0.22, 0.04, hr * 0.95, hx - hr * 0.27, yTop + 0.3, hz, COL.lightConc)
          addBox(detail, hr * 0.58, 0.04, hr * 0.22, hx, yTop + 0.3, hz, COL.lightConc)
          addBox(detail, hr * 0.22, 0.04, hr * 0.95, hx + hr * 0.27, yTop + 0.3, hz, COL.lightConc)
          for (let k = 0; k < 8; k++) {
            const a = (k / 8) * Math.PI * 2
            addBox(glowP, 0.13, 0.07, 0.13, hx + Math.cos(a) * (hr + 0.16), yTop + 0.3, hz + Math.sin(a) * (hr + 0.16), k % 2 ? [1.8, 0.75, 0.25] : [0.3, 0.9, 1.4])
          }
        }

        // roof garden planters for warm residential buildings
        if (kind === 'warm' && tw >= 3.8) {
          for (const [px, pz] of [[-tw * 0.24, -td / 2 + 0.55], [tw * 0.1, -td / 2 + 0.55]]) {
            addBox(detail, 1.0, 0.36, 0.46, px, yTop + 0.2, pz, COL.planter)
            addSphere(detail, 0.3, px - 0.16, yTop + 0.48, pz, COL.greenL, 1.2, 0.85, 1.0)
            addSphere(detail, 0.25, px + 0.2, yTop + 0.47, pz, COL.green, 1.05, 0.9, 1.0)
          }
        }

        // antenna mast + beacon for tall buildings
        if (h >= 14 && kind !== 'brick' && kind !== 'factory') {
          const ax = bhX + (rand() < 0.5 ? 0.5 : -0.5)
          const az = bhZ
          const mh = 2.4 + rand() * 1.8
          addCyl(detail, 0.045, 0.07, mh, ax, yTop + 2.14 + mh / 2, az, COL.metal, 'y', 7)
          addBox(detail, 0.75, 0.04, 0.04, ax, yTop + 2.14 + mh * 0.62, az, COL.metal)
          addBox(detail, 0.04, 0.04, 0.6, ax, yTop + 2.14 + mh * 0.8, az, COL.metal)
          addSphere(glowP, 0.1, ax, yTop + 2.14 + mh + 0.06, az, [2.0, 0.25, 0.2])
        }
      }

      // ---------- merge building detail shells ----------
      if (detail.length) {
        const dm = new THREE.Mesh(BufferGeometryUtils.mergeGeometries(detail, false), detailMat)
        dm.castShadow = true
        dm.receiveShadow = true
        g.add(dm)
      }
      if (glowP.length) {
        g.add(new THREE.Mesh(BufferGeometryUtils.mergeGeometries(glowP, false), glowDetailMat))
      }
      return g
    }

    const blocks = []
    for (const bx of [10, 30, 50, 70]) {
      for (const bz of [10, 30, 50, 70]) {
        for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
          blocks.push([bx * sx, bz * sz])
        }
      }
    }
    const parks = [[-10, -50], [10, 50], [50, 10], [-50, 10], [-30, -10]]
    const isPark = (x, z) => parks.some(([px, pz]) => px === x && pz === z)
    const isPlaza = (x, z) => Math.max(Math.abs(x), Math.abs(z)) <= 10
    const isLandmark = (x, z) =>
      (x === 30 && z === 30) || (x === 50 && z === 30) ||
      (x === 30 && z === 50) || (x === 50 && z === 50) ||
      (x === 30 && z === -30) || (x === 50 && z === -30) ||
      (x === -30 && z === -30) || (x === -50 && z === -30) ||
      (x === -30 && z === -50) || (x === -50 && z === -50) ||
      (x === -30 && z === 50)

    for (const [bx, bz] of blocks) {
      if (isPark(bx, bz) || isPlaza(bx, bz) || isLandmark(bx, bz)) continue
      const ring = Math.max(Math.abs(bx), Math.abs(bz)) / 20
      const n = Math.random() < 0.35 ? 2 : 1
      const spots = n === 1 ? [[0, 0]] : [
        [-3.6 + Math.random() * 1.6, (Math.random() - 0.5) * 3],
        [3.6 - Math.random() * 1.6, (Math.random() - 0.5) * 3]
      ]
      for (const [ox, oz] of spots) {
        const isFactory = ring >= 2.5 && Math.random() < 0.25
        const w = isFactory ? 9 + Math.random() * 4 : n === 2 ? 4 + Math.random() * 2.5 : 5 + Math.random() * 5
        const d = isFactory ? 8 + Math.random() * 4 : n === 2 ? 4 + Math.random() * 2.5 : 5 + Math.random() * 5
        let h
        if (isFactory) h = 4 + Math.random() * 3
        else if (ring <= 1.5) h = 14 + Math.random() * 14
        else if (ring <= 2.5) h = 10 + Math.random() * 8
        else h = 6 + Math.random() * 6
        if ((Math.abs(bx) === 10 && Math.abs(bz) === 30) || (Math.abs(bx) === 30 && Math.abs(bz) === 10)) {
          if (Math.random() < 0.6) h = 24 + Math.random() * 12
        }
        const styleIdx = ring <= 1.5 ? Math.floor(Math.random() * 3)
          : ring <= 2.5 ? 1 + Math.floor(Math.random() * 2)
            : 2 + Math.floor(Math.random() * 3)
        const glow = 0.74 + Math.random() * 0.52 + (ring <= 1 ? 0.2 : 0)
        const b = makeBuilding(w, h, d, styleIdx, isFactory, Math.random, glow)
        b.position.set(bx + ox + (Math.random() - 0.5) * 2, 0, bz + oz + (Math.random() - 0.5) * 2)
        scene.add(b)
      }
    }
  }


  // ---------- landmarks ----------

  function createSpire() {
    const g = new THREE.Group()
    const panelTex = toTex(makePanelCanvas())
    const roofRibTex = toTex(makeRoofRibCanvas())
    const steelTex = toTex(makeSteelCanvas())
    const stoneTex = toTex(makeStoneCanvas())
    texAssets.push(panelTex, roofRibTex, steelTex, stoneTex)
    const panelMat = new THREE.MeshStandardMaterial({
      map: panelTex, bumpMap: panelTex, bumpScale: 0.06,
      emissiveMap: panelTex, emissive: 0xffffff, emissiveIntensity: 0.32,
      color: 0xffffff, roughness: 0.45, metalness: 0.55, vertexColors: true
    })
    const steelMat = new THREE.MeshStandardMaterial({
      map: steelTex, bumpMap: steelTex, bumpScale: 0.04,
      emissiveMap: steelTex, emissive: 0xffffff, emissiveIntensity: 0.3,
      color: 0xffffff, roughness: 0.5, metalness: 0.6, vertexColors: true
    })
    const stoneMat = new THREE.MeshStandardMaterial({
      map: stoneTex, bumpMap: stoneTex, bumpScale: 0.1,
      emissiveMap: stoneTex, emissive: 0xffffff, emissiveIntensity: 0.25,
      color: 0xffffff, roughness: 0.8, metalness: 0.1, vertexColors: true
    })
    const roofMat = new THREE.MeshStandardMaterial({
      map: roofRibTex, bumpMap: roofRibTex, bumpScale: 0.08,
      emissiveMap: roofRibTex, emissive: 0xffffff, emissiveIntensity: 0.4,
      color: 0xffffff, roughness: 0.5, metalness: 0.45
    })
    const panel = []
    const steel = []
    const steps = []
    const P = (geo, v = 1) => panel.push(tintGeo(geo, v * 0.96, v * 0.97, v))
    const T = (geo, v = 1) => steel.push(tintGeo(geo, v, v, v * 0.98))
    const K = (geo, v = 1) => steps.push(tintGeo(geo, v, v, v))
    const strut = (a, b, r, v) => {
      const mid = a.clone().add(b).multiplyScalar(0.5)
      const len = a.distanceTo(b)
      const cyl = new THREE.CylinderGeometry(r, r, len, 4)
      cyl.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()))
      cyl.translate(mid.x, mid.y, mid.z)
      return tintGeo(cyl, v, v, v)
    }

    // stepped plaza platform (deeper setback on the road side so traffic clears it)
    K(new THREE.BoxGeometry(9, 0.35, 8).translate(0, 0.175, 0), 1)
    K(new THREE.BoxGeometry(7.9, 0.35, 7.1).translate(0, 0.525, 0), 0.94)
    K(new THREE.BoxGeometry(6.8, 0.35, 6.2).translate(0, 0.875, 0), 0.88)

    // base drum + flared podium collar (first silhouette break)
    P(new THREE.CylinderGeometry(2.6, 3.4, 3.2, 10).translate(0, 2.65, 0), 0.92)
    P(new THREE.CylinderGeometry(3.0, 2.7, 0.6, 10).translate(0, 4.55, 0), 1.08)

    // segmented shaft with ring collars at every joint
    P(new THREE.CylinderGeometry(2.2, 2.6, 5, 8).translate(0, 7.35, 0))
    P(new THREE.CylinderGeometry(2.32, 2.32, 0.35, 8).translate(0, 10.02, 0), 1.15)
    P(new THREE.CylinderGeometry(1.95, 2.2, 5, 8).translate(0, 12.7, 0), 0.95)
    P(new THREE.CylinderGeometry(2.08, 2.08, 0.35, 8).translate(0, 15.37, 0), 1.15)
    P(new THREE.CylinderGeometry(1.7, 1.95, 5, 8).translate(0, 17.95, 0))
    P(new THREE.CylinderGeometry(1.83, 1.83, 0.35, 8).translate(0, 20.72, 0), 1.15)
    P(new THREE.CylinderGeometry(1.35, 1.7, 6, 8).translate(0, 23.9, 0), 0.97)
    // flared observation transition + deck slab
    P(new THREE.CylinderGeometry(3.7, 1.35, 1.3, 10).translate(0, 27.55, 0), 1.05)
    T(new THREE.CylinderGeometry(4.3, 3.7, 0.5, 12).translate(0, 28.45, 0), 0.85)

    // glass observation band
    const glass = new THREE.Mesh(
      new THREE.CylinderGeometry(3.85, 3.85, 0.95, 16),
      new THREE.MeshStandardMaterial({ color: 0x0e2434, emissive: 0x55ddff, emissiveIntensity: 1.6, roughness: 0.3 })
    )
    glass.position.y = 29.25
    g.add(glass)

    // deck railing: 20 posts + double rails
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2
      T(new THREE.CylinderGeometry(0.03, 0.035, 0.7, 4).translate(Math.cos(a) * 4.1, 29.1, Math.sin(a) * 4.1), 0.9)
    }
    T(new THREE.TorusGeometry(4.1, 0.045, 6, 28).rotateX(Math.PI / 2).translate(0, 29.5, 0), 1.05)
    T(new THREE.TorusGeometry(4.1, 0.035, 6, 28).rotateX(Math.PI / 2).translate(0, 28.85, 0), 0.8)

    // leaning corner pylons under the roof
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4
      const py = new THREE.CylinderGeometry(0.11, 0.16, 1.15, 6)
      py.translate(0, 0.575, 0)
      py.applyQuaternion(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(-Math.sin(a), 0, Math.cos(a)), -0.14))
      py.translate(Math.cos(a) * 3.35, 30.15, Math.sin(a) * 3.35)
      T(py, 0.88)
    }

    // roof drum + ribbed cone + finial
    T(new THREE.CylinderGeometry(3.3, 3.3, 0.55, 12).translate(0, 30.05, 0), 0.8)
    const roof = new THREE.Mesh(new THREE.ConeGeometry(2.9, 2.7, 10), roofMat)
    roof.position.y = 31.65
    roof.castShadow = true
    g.add(roof)
    T(new THREE.SphereGeometry(0.18, 8, 6).translate(0, 33.15, 0), 1.0)

    // segmented antenna mast: three sections, two collars, X brace
    T(new THREE.CylinderGeometry(0.2, 0.24, 0.25, 8).translate(0, 33.5, 0), 0.9)
    T(new THREE.CylinderGeometry(0.09, 0.11, 3.6, 6).translate(0, 35.4, 0), 1.05)
    steel.push(strut(new THREE.Vector3(0.13, 33.9, 0), new THREE.Vector3(-0.13, 36.7, 0), 0.02, 0.8))
    steel.push(strut(new THREE.Vector3(-0.13, 33.9, 0), new THREE.Vector3(0.13, 36.7, 0), 0.02, 0.8))
    T(new THREE.CylinderGeometry(0.15, 0.15, 0.18, 8).translate(0, 37.29, 0), 1.1)
    T(new THREE.CylinderGeometry(0.065, 0.085, 2.6, 6).translate(0, 38.68, 0), 1.05)
    T(new THREE.CylinderGeometry(0.11, 0.11, 0.15, 8).translate(0, 40.05, 0), 1.1)
    T(new THREE.CylinderGeometry(0.04, 0.06, 1.6, 6).translate(0, 40.92, 0), 1.0)
    // guy wires pinning the mast to the deck railing
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2
      steel.push(strut(
        new THREE.Vector3(Math.cos(a) * 0.1, 34.5, Math.sin(a) * 0.1),
        new THREE.Vector3(Math.cos(a) * 4.0, 29.45, Math.sin(a) * 4.0),
        0.018, 0.55
      ))
    }

    const panelMesh = new THREE.Mesh(BufferGeometryUtils.mergeGeometries(panel, false), panelMat)
    panelMesh.castShadow = true
    const steelMesh = new THREE.Mesh(BufferGeometryUtils.mergeGeometries(steel, false), steelMat)
    steelMesh.castShadow = true
    const stepMesh = new THREE.Mesh(BufferGeometryUtils.mergeGeometries(steps, false), stoneMat)
    stepMesh.castShadow = true
    stepMesh.receiveShadow = true
    g.add(stepMesh, panelMesh, steelMesh)

    // blinking beacon at the mast tip
    blinkMat = new THREE.MeshStandardMaterial({ color: 0x3a0a0a, emissive: 0xff2211, emissiveIntensity: 1 })
    const blink = new THREE.Mesh(new THREE.SphereGeometry(0.16, 6, 6), blinkMat)
    blink.position.y = 41.9
    g.add(blink)
    // rotating beacon beams at the observation deck
    beaconGroup = new THREE.Group()
    beaconGroup.position.y = 29.25
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0x9fe8ff, transparent: true, opacity: 0.16,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    })
    const beamGeo = new THREE.CylinderGeometry(1.3, 0.04, 16, 10, 1, true)
    for (const side of [1, -1]) {
      const beam = new THREE.Mesh(beamGeo, beamMat)
      beam.rotation.x = side * Math.PI / 2
      beam.position.z = side * 8
      beaconGroup.add(beam)
    }
    g.add(beaconGroup)
    g.position.set(0, 0, 13.5)
    scene.add(g)
  }

  function createDome() {
    const tex = makeCanvas(128, (ctx) => {
      ctx.fillStyle = '#0e1c2e'
      ctx.fillRect(0, 0, 128, 128)
      ctx.strokeStyle = '#3a6ea8'
      ctx.lineWidth = 3
      for (let i = 0; i <= 8; i++) {
        ctx.beginPath()
        ctx.moveTo(64 + Math.cos(i / 8 * Math.PI * 2) * 60, 64 + Math.sin(i / 8 * Math.PI * 2) * 60)
        ctx.lineTo(64, 64)
        ctx.stroke()
      }
      ctx.beginPath()
      ctx.arc(64, 64, 60, 0, Math.PI * 2)
      ctx.stroke()
      ctx.fillStyle = '#7ab8e8'
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2
        ctx.beginPath()
        ctx.arc(64 + Math.cos(a) * 30, 64 + Math.sin(a) * 30, 3, 0, Math.PI * 2)
        ctx.fill()
      }
    })
    texAssets.push(tex)
    const g = new THREE.Group()
    const domeMat = new THREE.MeshStandardMaterial({
      map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.9,
      color: 0xffffff, roughness: 0.5, metalness: 0.2
    })
    const dome = new THREE.Mesh(new THREE.SphereGeometry(15, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), domeMat)
    dome.scale.y = 0.42
    dome.position.y = 6.3
    dome.castShadow = true
    g.add(dome)
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(15, 0.5, 8, 32),
      new THREE.MeshStandardMaterial({ color: 0x556070, roughness: 0.5, metalness: 0.5, emissive: 0x28303e, emissiveIntensity: 0.3 })
    )
    ring.rotation.x = Math.PI / 2
    ring.position.y = 0.4
    g.add(ring)
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x5a6474, roughness: 0.4, metalness: 0.5, emissive: 0x2a3344, emissiveIntensity: 0.35 })
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.5, 5, 6), pillarMat)
      p.position.set(Math.cos(a) * 14.5, 2.5, Math.sin(a) * 14.5)
      g.add(p)
    }
    const glow = new THREE.Mesh(
      new THREE.CylinderGeometry(15.3, 15.3, 0.3, 24),
      new THREE.MeshBasicMaterial({ color: 0xffb06a, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending })
    )
    glow.position.y = 0.5
    g.add(glow)
    g.position.set(40, 0, 40)
    scene.add(g)
  }

  function createTwins() {
    const tex = makeWindowTexture('#181822', '#ff9a5a', '#ffc88a', 0.5, true)
    texAssets.push(tex)
    const mat = new THREE.MeshStandardMaterial({
      map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 1.2,
      color: 0xffffff, roughness: 0.55, metalness: 0.25
    })
    const t1 = new THREE.Mesh(new THREE.BoxGeometry(10, 24, 10), mat)
    t1.position.set(30, 12, -30)
    t1.castShadow = true
    scene.add(t1)
    const t2 = new THREE.Mesh(new THREE.BoxGeometry(10, 20, 10), mat)
    t2.position.set(50, 10, -30)
    t2.castShadow = true
    scene.add(t2)
    const bridgeMat = new THREE.MeshStandardMaterial({
      color: 0x2e3440, roughness: 0.4, metalness: 0.4,
      emissive: 0x55ddff, emissiveIntensity: 0.85
    })
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(21, 2.6, 5), bridgeMat)
    bridge.position.set(40, 19, -30)
    scene.add(bridge)
    const billTex = makeCanvas(64, (ctx) => {
      ctx.fillStyle = '#120a20'
      ctx.fillRect(0, 0, 64, 48)
      ctx.fillStyle = '#ff2d95'
      ctx.fillRect(0, 8, 64, 10)
      ctx.fillStyle = '#2dffd5'
      ctx.fillRect(0, 26, 40, 10)
      ctx.fillStyle = '#ffe14a'
      ctx.fillRect(50, 26, 14, 10)
    })
    texAssets.push(billTex)
    const bill = new THREE.Mesh(new THREE.PlaneGeometry(10, 7.5), new THREE.MeshBasicMaterial({
      map: billTex
    }))
    bill.position.set(35, 26, -24.6)
    scene.add(bill)
    const bill2 = new THREE.Mesh(new THREE.PlaneGeometry(10, 7.5), new THREE.MeshBasicMaterial({
      map: billTex
    }))
    bill2.position.set(55, 22, -24.6)
    scene.add(bill2)
    const signMat = new THREE.MeshStandardMaterial({ color: 0x0a0a14, emissive: 0x2dffd5, emissiveIntensity: 1.7 })
    const sign = new THREE.Mesh(new THREE.BoxGeometry(21.5, 0.4, 0.4), signMat)
    sign.position.set(40, 19.9, -30)
    scene.add(sign)
  }

  function createPyramid() {
    const tex = makeCanvas(64, (ctx) => {
      ctx.fillStyle = '#0c1c26'
      ctx.fillRect(0, 0, 64, 64)
      // full-surface checkerboard: teal glass + glowing yellow cells
      ctx.fillStyle = '#2f9e9e'
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          if ((r + c) % 2 === 0) ctx.fillRect(c * 8 + 1, r * 8 + 1, 6, 6)
        }
      }
      ctx.fillStyle = '#ffe14a'
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          if ((r + c) % 2 === 1) ctx.fillRect(c * 8 + 1, r * 8 + 1, 6, 6)
        }
      }
    })
    texAssets.push(tex)
    const g = new THREE.Group()
    const py = new THREE.Mesh(
      new THREE.ConeGeometry(15, 13, 4),
      new THREE.MeshStandardMaterial({
        map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 1.0,
        color: 0xffffff, roughness: 0.4, metalness: 0.3
      })
    )
    py.rotation.y = Math.PI / 4
    py.position.y = 6.5
    py.castShadow = true
    g.add(py)
    const cap = new THREE.Mesh(
      new THREE.TetrahedronGeometry(0.8),
      new THREE.MeshBasicMaterial({ color: 0xffe8a8 })
    )
    cap.position.y = 13.4
    g.add(cap)
    const base = new THREE.Mesh(new THREE.BoxGeometry(21, 0.8, 21), new THREE.MeshStandardMaterial({
      color: 0x4a5262, roughness: 0.5, metalness: 0.5, emissive: 0x222a38, emissiveIntensity: 0.35
    }))
    base.position.y = 0.4
    g.add(base)
    g.position.set(-40, 0, -40)
    scene.add(g)
  }

  function createRadioTower() {
    const g = new THREE.Group()
    const steelTex = toTex(makeSteelCanvas())
    texAssets.push(steelTex)
    const metal = new THREE.MeshStandardMaterial({
      map: steelTex, bumpMap: steelTex, bumpScale: 0.05,
      emissiveMap: steelTex, emissive: 0xffffff, emissiveIntensity: 0.35,
      color: 0xffffff, roughness: 0.45, metalness: 0.5, vertexColors: true
    })
    const shackMat = new THREE.MeshStandardMaterial({ color: 0x4a5262, roughness: 0.5, metalness: 0.5, emissive: 0x222a38, emissiveIntensity: 0.3 })
    const parts = []
    const tintSteel = (geo, v) => {
      const n = geo.attributes.position.count
      const col = new Float32Array(n * 3)
      for (let i = 0; i < n; i++) {
        col[i * 3] = v
        col[i * 3 + 1] = v
        col[i * 3 + 2] = v
      }
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
      return geo
    }
    const strut = (a, b, r, v = 0.85 + Math.random() * 0.2) => {
      const mid = a.clone().add(b).multiplyScalar(0.5)
      const len = a.distanceTo(b)
      const cyl = new THREE.CylinderGeometry(r, r, len, 4)
      cyl.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()))
      cyl.translate(mid.x, mid.y, mid.z)
      return tintSteel(cyl, v)
    }
    const H = 20
    const baseHalf = 1.8
    const topHalf = 0.3
    const corners = [[1, 1], [1, -1], [-1, 1], [-1, -1]]
    // tapered lattice legs
    for (const [sx, sz] of corners) {
      const a = new THREE.Vector3(sx * baseHalf, 0, sz * baseHalf)
      const b = new THREE.Vector3(sx * topHalf, H, sz * topHalf)
      const mid = a.clone().add(b).multiplyScalar(0.5)
      const len = a.distanceTo(b)
      const leg = new THREE.CylinderGeometry(0.045, 0.095, len, 5)
      leg.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()))
      leg.translate(mid.x, mid.y, mid.z)
      parts.push(tintSteel(leg, 1.0))
    }
    // lattice levels: horizontal rings + X diagonals
    const LEVELS = 8
    const halfAt = (t) => baseHalf + (topHalf - baseHalf) * t
    for (let l = 1; l <= LEVELS; l++) {
      const t = l / LEVELS
      const tp = (l - 1) / LEVELS
      const h = t * H
      const hp = tp * H
      const hh = halfAt(t)
      const hhp = halfAt(tp)
      const pts = corners.map(([sx, sz]) => new THREE.Vector3(sx * hh, h, sz * hh))
      const ptsP = corners.map(([sx, sz]) => new THREE.Vector3(sx * hhp, hp, sz * hhp))
      for (let i = 0; i < 4; i++) parts.push(strut(pts[i], pts[(i + 1) % 4], 0.045))
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4
        parts.push(strut(ptsP[i], pts[j], 0.035))
        parts.push(strut(ptsP[j], pts[i], 0.035))
      }
    }
    // cross platforms
    for (const y of [6, 12, 17]) {
      const hh = halfAt(y / H)
      const c1 = new THREE.BoxGeometry(hh * 2.4, 0.14, 0.14)
      c1.translate(0, y, 0)
      const c2 = new THREE.BoxGeometry(0.14, 0.14, hh * 2.4)
      c2.translate(0, y, 0)
      parts.push(tintSteel(c1, 0.95), tintSteel(c2, 0.95))
    }
    // antenna mast
    const ant = new THREE.CylinderGeometry(0.05, 0.06, 6, 5)
    ant.translate(0, H + 3, 0)
    parts.push(tintSteel(ant, 1.0))
    // guy wires from 2/3 height to ground anchors
    for (const [sx, sz] of corners) {
      parts.push(strut(
        new THREE.Vector3(sx * topHalf, H * 0.72, sz * topHalf),
        new THREE.Vector3(sx * 6.5, 0, sz * 6.5),
        0.02,
        0.6
      ))
    }
    const lattice = new THREE.Mesh(BufferGeometryUtils.mergeGeometries(parts, false), metal)
    lattice.castShadow = true
    g.add(lattice)
    // concrete pad + equipment shack
    const pad = new THREE.Mesh(new THREE.BoxGeometry(5, 0.7, 5), shackMat)
    pad.position.y = 0.35
    g.add(pad)
    const shack = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.5, 1.3), shackMat)
    shack.position.set(2.6, 0.75, 1.2)
    g.add(shack)
    // red beacons (top + mid)
    const blinkMat = new THREE.MeshStandardMaterial({ color: 0x3a0a0a, emissive: 0xff2211, emissiveIntensity: 1 })
    const blink = new THREE.Mesh(new THREE.SphereGeometry(0.14, 6, 6), blinkMat)
    blink.position.y = H + 6
    g.add(blink)
    const blink2 = new THREE.Mesh(new THREE.SphereGeometry(0.1, 6, 6), blinkMat)
    blink2.position.y = H * 0.55
    g.add(blink2)
    g.position.set(-30, 0, 50)
    scene.add(g)
  }

  function createFountain() {
    const g = new THREE.Group()
    const stoneTex = toTex(makeStoneCanvas())
    const rippleTex = toTex(makeRippleCanvas())
    texAssets.push(stoneTex, rippleTex)
    const stoneMat = new THREE.MeshStandardMaterial({
      map: stoneTex, bumpMap: stoneTex, bumpScale: 0.12,
      emissiveMap: stoneTex, emissive: 0xffffff, emissiveIntensity: 0.28,
      color: 0xffffff, roughness: 0.75, metalness: 0.1, vertexColors: true,
      side: THREE.DoubleSide // open inner rim wall is visible from inside the pool
    })
    const waterMat = new THREE.MeshStandardMaterial({
      map: rippleTex, emissiveMap: rippleTex, emissive: 0x66d8ff, emissiveIntensity: 0.7,
      color: 0xffffff, roughness: 0.25, metalness: 0.3, transparent: true, opacity: 0.42, depthWrite: false
    })
    const stoneParts = []
    const S = (geo, v = 1) => stoneParts.push(tintGeo(geo, v, v, v))

    // stepped stone terrace
    S(new THREE.CylinderGeometry(8.4, 8.8, 0.4, 28).translate(0, 0.2, 0), 1)
    S(new THREE.CylinderGeometry(7.9, 8.3, 0.4, 28).translate(0, 0.6, 0), 0.94)
    // pool wall + hollow overhanging rim band (open outer/inner walls + flat lip ring)
    S(new THREE.CylinderGeometry(7.0, 7.4, 0.95, 28).translate(0, 1.275, 0), 0.95)
    S(new THREE.CylinderGeometry(7.35, 7.15, 0.55, 28, 1, true).translate(0, 2.025, 0), 1.06)
    S(new THREE.CylinderGeometry(7.0, 7.0, 0.55, 28, 1, true).translate(0, 2.025, 0), 0.94)
    S(new THREE.RingGeometry(7.0, 7.35, 28).rotateX(-Math.PI / 2).translate(0, 2.3, 0), 1.06)
    // corbel brackets under the rim (alternating heights, tilted outward)
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2
      const h = i % 2 === 0 ? 0.45 : 0.34
      const cor = new THREE.BoxGeometry(0.55, h, 0.3)
      cor.translate(0, h / 2, 0)
      cor.rotateX(0.3)
      cor.rotateY(a)
      cor.translate(Math.cos(a) * 7.2, 1.5, Math.sin(a) * 7.2)
      S(cor, 1.1)
    }

    // planar mirror just under the pool surface: reflects the spire, neon facades, monorail & sky
    const poolMirror = new Reflector(new THREE.CircleGeometry(6.98, 40), {
      clipBias: 0.003,
      textureWidth: 512,
      textureHeight: 512,
      color: 0x86d8ea
    })
    poolMirror.rotation.x = -Math.PI / 2
    poolMirror.position.y = 2.16
    g.add(poolMirror)
    fountainReflector = poolMirror
    camera.layers.enable(1)
    poolMirror.getReflectionCamera(camera).layers.set(0)

    // pool water + under-glow + rim light
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(7.12, 7.12, 0.08, 40), waterMat)
    disc.position.y = 2.14
    disc.layers.set(1) // ripple overlay only on the main camera, never in the mirror pass
    g.add(disc)
    const glow = new THREE.Mesh(
      new THREE.CylinderGeometry(6.9, 6.9, 0.2, 28),
      new THREE.MeshBasicMaterial({ color: 0x2fb8e0, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending })
    )
    glow.position.y = 1.95
    g.add(glow)
    const rimLight = new THREE.Mesh(
      new THREE.TorusGeometry(7.05, 0.07, 8, 40),
      new THREE.MeshStandardMaterial({ color: 0x0a2a38, emissive: 0x33ddff, emissiveIntensity: 1.6 })
    )
    rimLight.rotation.x = Math.PI / 2
    rimLight.position.y = 2.26
    g.add(rimLight)

    // central pedestal: plinth, column, collar, upper cup
    S(new THREE.CylinderGeometry(1.4, 1.7, 0.5, 10).translate(0, 2.4, 0), 0.98)
    S(new THREE.CylinderGeometry(0.55, 0.85, 1.4, 8).translate(0, 3.35, 0), 1.0)
    S(new THREE.CylinderGeometry(0.8, 0.8, 0.2, 10).translate(0, 4.15, 0), 1.1)
    S(new THREE.CylinderGeometry(1.15, 0.5, 0.5, 10).translate(0, 4.5, 0), 0.95)
    const disc2 = new THREE.Mesh(new THREE.CylinderGeometry(1.02, 1.02, 0.07, 16), waterMat)
    disc2.position.y = 4.82
    disc2.layers.set(1)
    g.add(disc2)

    // four supply pipes with elbow joints feeding the upper cup
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2
      const rx = Math.cos(a), rz = Math.sin(a)
      S(new THREE.CylinderGeometry(0.07, 0.07, 1.3, 6).translate(rx * 1.3, 2.85, rz * 1.3), 1.05)
      S(new THREE.SphereGeometry(0.09, 6, 5).translate(rx * 1.3, 3.5, rz * 1.3), 1.05)
      const p1 = new THREE.Vector3(rx * 1.3, 3.5, rz * 1.3)
      const p2 = new THREE.Vector3(rx * 1.02, 4.5, rz * 1.02)
      const dir = p2.clone().sub(p1)
      const len = dir.length()
      const seg = new THREE.CylinderGeometry(0.06, 0.07, len, 6)
      seg.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()))
      seg.translate((p1.x + p2.x) / 2, (p1.y + p2.y) / 2, (p1.z + p2.z) / 2)
      S(seg, 1.05)
      S(new THREE.SphereGeometry(0.08, 6, 5).translate(p2.x, p2.y, p2.z), 1.05)
    }

    // nozzles for the outer rim jets
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4
      S(new THREE.CylinderGeometry(0.12, 0.2, 0.4, 6).translate(Math.cos(a) * 4.8, 2.25, Math.sin(a) * 4.8), 1.05)
    }
    const stoneMesh = new THREE.Mesh(BufferGeometryUtils.mergeGeometries(stoneParts, false), stoneMat)
    stoneMesh.castShadow = true
    stoneMesh.receiveShadow = true
    g.add(stoneMesh)

    // jets: central + inner ring + outer rim with nozzles
    const jetMat = new THREE.MeshStandardMaterial({
      color: 0x9fe8ff, emissive: 0x66ccff, emissiveIntensity: 1.5,
      transparent: true, opacity: 0.85
    })
    const jets = []
    const center = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.5, 3, 8), jetMat)
    center.position.y = 4.85 + 1.5
    g.add(center)
    jets.push({ mesh: center, phase: 0.3, baseY: 4.85, height: 3 })
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2
      const jet = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 1.2, 6), jetMat)
      jet.position.set(Math.cos(a) * 0.95, 4.85 + 0.6, Math.sin(a) * 0.95)
      g.add(jet)
      jets.push({ mesh: jet, phase: i * 0.55, baseY: 4.85, height: 1.2 })
    }
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4
      const jet = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 1.5, 6), jetMat)
      jet.position.set(Math.cos(a) * 4.8, 2.15 + 0.75, Math.sin(a) * 4.8)
      g.add(jet)
      jets.push({ mesh: jet, phase: i * 0.8 + 0.2, baseY: 2.15, height: 1.5 })
    }

    // rising mist sprites
    const mistTex = makeRadialTexture(64, [
      [0, 'rgba(190,240,255,0.6)'],
      [0.5, 'rgba(150,220,255,0.22)'],
      [1, 'rgba(120,200,255,0)']
    ])
    texAssets.push(mistTex)
    const mist = []
    const addMist = (a, r, baseY, size, rise, speed, phase) => {
      const m = new THREE.SpriteMaterial({
        map: mistTex, transparent: true, opacity: 0.35,
        blending: THREE.AdditiveBlending, depthWrite: false
      })
      const s = new THREE.Sprite(m)
      s.position.set(Math.cos(a) * r, baseY, Math.sin(a) * r)
      g.add(s)
      mist.push({ sprite: s, a, r, baseY, size, rise, speed, phase })
    }
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2
      addMist(a, 0.7, 5.6, 1.6, 2.2, 0.14, Math.random())
    }
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4
      addMist(a, 5.1, 3.3, 1.2, 1.4, 0.18, Math.random())
    }

    fountain = { group: g, jets, disc, disc2, mist }
    g.position.set(0, 0, 0)
    scene.add(g)
  }

  // ---------- cars ----------

  // ---------- monorail guideway (rounded-square loop at ±20 around the plaza) ----------

  function createMonorailGuideway() {
    const N = 240
    const HALF_W = 0.85
    const TOP_Y = 7.95
    const BOT_Y = 7.5
    const beamMat = new THREE.MeshStandardMaterial({
      color: 0x2c3444, roughness: 0.42, metalness: 0.58, emissive: 0x101a27, emissiveIntensity: 0.45
    })
    const neonMat = new THREE.MeshStandardMaterial({
      color: 0x0a2733, emissive: 0x2ddcff, emissiveIntensity: 2.8, roughness: 0.3, metalness: 0.35
    })
    const pylonMat = new THREE.MeshStandardMaterial({
      color: 0x394355, roughness: 0.48, metalness: 0.55, emissive: 0x121c29, emissiveIntensity: 0.35
    })

    const p1 = new THREE.Vector3()
    const p2 = new THREE.Vector3()
    const sample = (s) => {
      monorailPointAt(s, p1)
      monorailPointAt(s + 0.25, p2)
      const tx = p2.x - p1.x
      const tz = p2.z - p1.z
      const len = Math.hypot(tx, tz) || 1
      return { x: p1.x, z: p1.z, tx: tx / len, tz: tz / len, nx: tz / len, nz: -tx / len }
    }

    // box girder: top, inner/outer sides and bottom in one mesh
    {
      const pos = []
      const idx = []
      for (let i = 0; i <= N; i++) {
        const s = (i / N) * TRACK_PERIM
        const q = sample(s)
        const lx = q.x + q.nx * HALF_W, lz = q.z + q.nz * HALF_W
        const rx = q.x - q.nx * HALF_W, rz = q.z - q.nz * HALF_W
        pos.push(lx, TOP_Y, lz, rx, TOP_Y, rz, rx, BOT_Y, rz, lx, BOT_Y, lz)
      }
      for (let i = 0; i < N; i++) {
        const a = i * 4
        const b = (i + 1) * 4
        // top (LT, RT, RT', LT')
        idx.push(a, a + 1, b + 1, a, b + 1, b)
        // right side (RT, RB, RB', RT')
        idx.push(a + 1, a + 2, b + 2, a + 1, b + 2, b + 1)
        // bottom (RB, LB, LB', RB')
        idx.push(a + 2, a + 3, b + 3, a + 2, b + 3, b + 2)
        // left side (LB, LT, LT', LB')
        idx.push(a + 3, a, b, a + 3, b, b + 3)
      }
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
      geo.setIndex(idx)
      geo.computeVertexNormals()
      const beam = new THREE.Mesh(geo, beamMat)
      beam.castShadow = true
      beam.receiveShadow = true
      scene.add(beam)
    }

    // two thin neon guide strips along the top edges
    const makeStrip = (offA, offB, y) => {
      const pos = []
      const uv = []
      const idx = []
      for (let i = 0; i <= N; i++) {
        const q = sample((i / N) * TRACK_PERIM)
        const ax = q.x + q.nx * offA, az = q.z + q.nz * offA
        const bx = q.x + q.nx * offB, bz = q.z + q.nz * offB
        pos.push(bx, y, bz, ax, y, az)
        uv.push(0, i / N, 1, i / N)
        if (i < N) {
          const a = i * 2
          const b = (i + 1) * 2
          idx.push(a, a + 1, b + 1, a, b + 1, b)
        }
      }
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
      geo.setIndex(idx)
      geo.computeVertexNormals()
      const mesh = new THREE.Mesh(geo, neonMat)
      scene.add(mesh)
    }
    makeStrip(0.66, 0.78, 7.972)
    makeStrip(-0.78, -0.66, 7.972)

    // hammerhead piers spaced evenly around the loop
    const PYLONS = 12
    const colGeo = new THREE.BoxGeometry(0.34, 7.14, 0.34)
    colGeo.translate(0, 3.57, 0)
    const capGeo = new THREE.BoxGeometry(1.62, 0.36, 0.36)
    capGeo.translate(0, 7.32, 0)
    const baseGeo = new THREE.BoxGeometry(0.66, 0.3, 0.66)
    baseGeo.translate(0, 0.15, 0)
    const bandGeo = new THREE.BoxGeometry(0.46, 0.1, 0.46)
    bandGeo.translate(0, 5.9, 0)
    const cols = new THREE.InstancedMesh(colGeo, pylonMat, PYLONS)
    const caps = new THREE.InstancedMesh(capGeo, pylonMat, PYLONS)
    const bases = new THREE.InstancedMesh(baseGeo, beamMat, PYLONS)
    const bands = new THREE.InstancedMesh(bandGeo, neonMat, PYLONS)
    const dummy = new THREE.Object3D()
    for (let i = 0; i < PYLONS; i++) {
      const s = (i + 0.5) * (TRACK_PERIM / PYLONS)
      const q = sample(s)
      dummy.position.set(q.x, 0, q.z)
      dummy.rotation.set(0, Math.atan2(q.tx, q.tz), 0)
      dummy.scale.set(1, 1, 1)
      dummy.updateMatrix()
      cols.setMatrixAt(i, dummy.matrix)
      caps.setMatrixAt(i, dummy.matrix)
      bases.setMatrixAt(i, dummy.matrix)
      bands.setMatrixAt(i, dummy.matrix)
    }
    for (const im of [cols, caps, bases, bands]) {
      im.instanceMatrix.needsUpdate = true
      im.castShadow = true
      scene.add(im)
    }
  }

  // ---------- traffic ----------

  const LANE_DEFS = []
  for (const rx of [20, -20, 60, -60]) {
    LANE_DEFS.push({ axis: 'z', road: rx, sign: 1, dir: 1 })
    LANE_DEFS.push({ axis: 'z', road: rx, sign: -1, dir: -1 })
  }
  for (const rz of [20, -20]) {
    LANE_DEFS.push({ axis: 'x', road: rz, sign: 1, dir: 1 })
    LANE_DEFS.push({ axis: 'x', road: rz, sign: -1, dir: -1 })
  }

  function addTrafficVehicle(model, opts = {}) {
    const li = laneCursor % LANE_DEFS.length
    laneCursor++
    const lane = LANE_DEFS[li]
    const occ = laneUse[li] || 0
    laneUse[li] = occ + 1
    const fixed = lane.road + lane.sign * CAR_LANE
    const along = ((li * 23 + occ * 72) % 140) - 70
    const speed = opts.speed ?? (6 + Math.random() * 4)
    if (lane.axis === 'z') {
      model.group.position.set(fixed, 0, along)
      model.group.rotation.y = lane.dir > 0 ? 0 : Math.PI
    } else {
      model.group.position.set(along, 0, fixed)
      model.group.rotation.y = lane.dir > 0 ? Math.PI / 2 : -Math.PI / 2
    }
    scene.add(model.group)
    cars.push({
      ...model,
      roadAxis: lane.axis,
      pos: fixed,
      dir: lane.dir,
      speed,
      curSpeed: speed,
      waiting: false,
      follow: null,
      id: cars.length,
      spinX: !!model.spinX,
      wheelRadius: model.wheelRadius || 0.22
    })
  }

  function createCars() {
    laneCursor = 0
    laneUse.length = 0
    // heavy procedural traffic is available immediately (and acts as a fallback)
    const wheelGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.16, 10)
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x111114, roughness: 0.9 })
    const busColors = [0x2a7fdd, 0xd97b29, 0x8a3ab0, 0x2a9d8f]
    for (let i = 0; i < 6; i++) {
      const m = makeBus(busColors[i % busColors.length], wheelGeo, wheelMat)
      m.group.scale.setScalar(1.15)
      addTrafficVehicle({ ...m, spinX: false, wheelRadius: 0.253 }, { speed: 5.6 + Math.random() * 2.2 })
    }
    for (let i = 0; i < 4; i++) {
      const m = makeTruck(wheelGeo, wheelMat)
      m.group.scale.setScalar(1.15)
      addTrafficVehicle({ ...m, spinX: false, wheelRadius: 0.253 }, { speed: 6.0 + Math.random() * 2.4 })
    }
  }

  function cloneVehicleModel(gltfScene, color) {
    const root = gltfScene.clone(true)
    const wheels = []
    root.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true
        o.receiveShadow = false
        const mats = Array.isArray(o.material) ? o.material : [o.material]
        if (mats.length === 1 && mats[0] && typeof mats[0].name === 'string' && mats[0].name.toLowerCase().includes('bodypaint')) {
          const m = mats[0].clone()
          m.color.setHex(color)
          o.material = m
        }
      }
      if (o.name && o.name.startsWith('wheel_')) wheels.push(o)
    })
    return { group: root, wheels }
  }

  function addProceduralCarFallback() {
    const wheelGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.16, 10)
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x111114, roughness: 0.9 })
    const colors = [0xff445f, 0x3f9eff, 0xe9eef5, 0x39d98a, 0xffb13a, 0x8d6bff, 0x5be7e0, 0xff7a3a]
    for (let i = 0; i < 8; i++) {
      const m = makeSedan(colors[i], wheelGeo, wheelMat)
      m.group.scale.setScalar(1.15)
      addTrafficVehicle({ ...m, spinX: false, wheelRadius: 0.253 }, { speed: 7.2 + Math.random() * 3.4 })
      if (i === 0) heroCar = cars[cars.length - 1]
    }
    for (let i = 0; i < 6; i++) {
      const m = makeTaxi(wheelGeo, wheelMat)
      m.group.scale.setScalar(1.15)
      addTrafficVehicle({ ...m, spinX: false, wheelRadius: 0.253 }, { speed: 6.4 + Math.random() * 3.2 })
    }
  }

  // ---------- Blender GLB assets: monorail, airship, coupe/taxi fleet ----------

  function loadCityBlenderAssets() {
    const loader = new GLTFLoader()
    const load = (url) => loader.loadAsync(url)

    load(CITY_MODELS.monorail).then((gltf) => {
      if (disposed) return
      monorailReady = true
      monorailTrain = { spacing: 6.55, speed: 6.4, count: 5 }
      const base = gltf.scene
      base.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = true
          o.receiveShadow = false
        }
      })
      monorailCars = []
      for (let i = 0; i < monorailTrain.count; i++) {
        const group = i === 0 ? base : base.clone(true)
        scene.add(group)
        monorailCars.push({ group, offset: i * monorailTrain.spacing })
      }
      updateMonorail(performance.now() / 1000)
      if (pendingFocus === 'monorail') {
        pendingFocus = null
        startFocusRef?.('monorail')
      }
    }).catch((err) => {
      console.warn('[city] monorail GLB failed to load', err)
    })

    load(CITY_MODELS.airship).then((gltf) => {
      if (disposed) return
      airshipReady = true
      const model = gltf.scene
      model.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = false
          o.receiveShadow = false
        }
      })
      const group = new THREE.Group()
      group.add(model)

      // neon side billboards (canvas art over the Blender frames)
      const adTex = toTex(makeAirshipAdCanvas())
      texAssets.push(adTex)
      const adMat = new THREE.MeshBasicMaterial({
        map: adTex, color: new THREE.Color().setRGB(1.28, 1.22, 1.38)
      })
      const adGeo = new THREE.PlaneGeometry(5.15, 1.40)
      for (const side of [1, -1]) {
        const ad = new THREE.Mesh(adGeo, adMat)
        ad.position.set(side * 2.735, 0.22, 0.2)
        ad.rotation.y = side * Math.PI / 2
        group.add(ad)
      }

      // additive exhaust plumes on the four thruster nozzles
      const plumeGeo = new THREE.ConeGeometry(0.42, 2.6, 12, 1, true)
      plumeGeo.rotateX(-Math.PI / 2)
      plumeGeo.translate(0, 0, -1.3)
      const plumes = []
      const plumeDefs = [
        [-2.35, -0.55, -4.76, 1.0], [2.35, -0.55, -4.76, 1.0],
        [-2.72, -0.58, 1.26, 0.62], [2.72, -0.58, 1.26, 0.62]
      ]
      for (let i = 0; i < plumeDefs.length; i++) {
        const [x, y, z, sc] = plumeDefs[i]
        const mat = new THREE.MeshBasicMaterial({
          color: new THREE.Color().setRGB(0.38, 1.55, 1.95), transparent: true, opacity: 0.7,
          blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
        })
        const plume = new THREE.Mesh(plumeGeo, mat)
        plume.position.set(x, y, z)
        plume.scale.set(sc, sc, sc)
        group.add(plume)
        plumes.push({ mesh: plume, base: sc, phase: i * 1.7 })
      }

      // sweeping searchlight cones under the gondola
      const beamGeo = new THREE.ConeGeometry(4.8, 26, 18, 1, true)
      beamGeo.translate(0, -13, 0)
      const beams = []
      for (const sx of [-1, 1]) {
        const pivot = new THREE.Group()
        pivot.position.set(sx * 0.65, -3.48, 1.6)
        const mat = new THREE.MeshBasicMaterial({
          color: new THREE.Color().setRGB(0.34, 0.95, 1.22), transparent: true, opacity: 0.022,
          blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
        })
        const beam = new THREE.Mesh(beamGeo, mat)
        pivot.add(beam)
        group.add(pivot)
        beams.push({ pivot, beam, mat, phase: sx > 0 ? 0.4 : Math.PI + 0.4 })
      }

      scene.add(group)
      airship = { group, model, plumes, beams }
      updateAirship(performance.now() / 1000)
      if (pendingFocus === 'airship') {
        pendingFocus = null
        startFocusRef?.('airship')
      }
    }).catch((err) => {
      console.warn('[city] airship GLB failed to load', err)
    })

    Promise.all([load(CITY_MODELS.coupe), load(CITY_MODELS.taxi)]).then(([coupeGltf, taxiGltf]) => {
      if (disposed) return
      const coupeColors = [0xff445f, 0x3f9eff, 0xe8eef5, 0x39d98a, 0xffb13a, 0x8d6bff, 0x5be7e0, 0xff7a3a]
      const taxiColors = [0xffb52a, 0x35c9b0, 0xff6a8a, 0xf0e4c6, 0xffc23a, 0x3fa8ff]
      for (let i = 0; i < 8; i++) {
        const model = cloneVehicleModel(coupeGltf.scene, coupeColors[i])
        model.spinX = true
        model.wheelRadius = 0.36
        addTrafficVehicle(model, { speed: 7.2 + Math.random() * 3.6 })
        if (i === 0) heroCar = cars[cars.length - 1]
      }
      for (let i = 0; i < 6; i++) {
        const model = cloneVehicleModel(taxiGltf.scene, taxiColors[i])
        model.spinX = true
        model.wheelRadius = 0.35
        addTrafficVehicle(model, { speed: 6.4 + Math.random() * 3.2 })
      }
      if (pendingFocus === 'street' && heroCar) {
        pendingFocus = null
        startFocusRef?.('street')
      }
    }).catch((err) => {
      console.warn('[city] vehicle GLB failed to load, using procedural fallback', err)
      if (!disposed) {
        addProceduralCarFallback()
        if (pendingFocus === 'street' && heroCar) {
          pendingFocus = null
          startFocusRef?.('street')
        }
      }
    })
  }

  const _mrP1 = new THREE.Vector3()
  const _mrP2 = new THREE.Vector3()
  function updateMonorail(elapsed) {
    if (!monorailTrain || !monorailCars.length) return
    const base = elapsed * monorailTrain.speed + 18
    for (const car of monorailCars) {
      const s = base - car.offset
      monorailPointAt(s, _mrP1)
      monorailPointAt(s + 0.4, _mrP2)
      car.group.position.set(_mrP1.x, MONORAIL_Y, _mrP1.z)
      car.group.rotation.y = Math.atan2(_mrP2.x - _mrP1.x, _mrP2.z - _mrP1.z)
    }
  }

  function updateAirship(elapsed) {
    if (!airship) return
    const a = elapsed * 0.045 + 0.6
    const a2 = a + 0.03
    const y = 36.5 + Math.sin(elapsed * 0.27) * 1.0
    const x = Math.cos(a) * 48
    const z = Math.sin(a) * 42
    airship.group.position.set(x, y, z)
    airship.group.lookAt(Math.cos(a2) * 48, y, Math.sin(a2) * 42)
    airship.group.rotateZ(Math.sin(elapsed * 0.22) * 0.045)
    for (const p of airship.plumes) {
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 11 + p.phase)
      p.mesh.scale.set(p.base, p.base, p.base * (0.82 + 0.32 * pulse))
      p.mesh.material.opacity = 0.52 + 0.26 * pulse
    }
    for (const b of airship.beams) {
      b.pivot.rotation.z = Math.sin(elapsed * 0.32 + b.phase) * 0.44
      b.pivot.rotation.x = Math.cos(elapsed * 0.26 + b.phase) * 0.22
      b.mat.opacity = 0.018 + 0.01 * (0.5 + 0.5 * Math.sin(elapsed * 1.4 + b.phase))
    }
  }

  function carState(car) {
    const myVar = car.group.position[car.roadAxis === 'z' ? 'z' : 'x']
    for (const other of cars) {
      if (other === car) continue
      const otherVar = other.group.position[other.roadAxis === 'z' ? 'z' : 'x']
      if (other.roadAxis === car.roadAxis) {
        // same lane, same direction: car following
        if (other.pos !== car.pos || other.dir !== car.dir) continue
        if ((otherVar - myVar) * car.dir <= 0) continue
        const gap = Math.abs(otherVar - myVar)
        if (gap < 6.4) return { waiting: true, follow: 0 }
        if (gap < 10.5) return { waiting: false, follow: other.curSpeed }
        continue
      }
      // perpendicular: crossing point P = (fixed of other, fixed of car)
      const otherDist = Math.abs(otherVar - car.pos)
      if (otherDist > 3.0) continue
      if ((otherVar - car.pos) * other.dir > 0) continue // other already past P
      const myDist = Math.abs(myVar - other.pos)
      if (myDist > 4.5) continue
      if ((myVar - other.pos) * car.dir > 0) continue // car already past P
      if (otherDist < myDist - 0.3 || (Math.abs(otherDist - myDist) < 0.3 && other.id > car.id)) {
        return { waiting: true, follow: 0 }
      }
    }
    return { waiting: false, follow: null }
  }

  function updateCars(delta) {
    for (const car of cars) {
      const st = carState(car)
      car.waiting = st.waiting
      car.follow = st.follow
    }
    for (const car of cars) {
      let target
      if (car.waiting) target = 0
      else if (car.follow !== null) target = car.follow
      else target = car.speed
      car.curSpeed += (target - car.curSpeed) * 0.15
      const move = car.dir * car.curSpeed * delta
      if (car.roadAxis === 'z') {
        car.group.position.z += move
        if (car.group.position.z > 80) car.group.position.z = -80
        if (car.group.position.z < -80) car.group.position.z = 80
      } else {
        car.group.position.x += move
        if (car.group.position.x > 80) car.group.position.x = -80
        if (car.group.position.x < -80) car.group.position.x = 80
      }
      car.group.position.y = Math.sin(performance.now() * 0.012 + car.id * 1.7) * 0.018
      const spin = (car.curSpeed / car.wheelRadius) * delta * car.dir
      for (const w of car.wheels) {
        if (car.spinX) w.rotation.x += spin
        else w.rotation.z += spin
      }
    }
  }

  function dispose() {
    disposed = true
    cancelAnimationFrame(frame)
    dispose.onCleanup?.()
    dispose.onCleanup = null
    focusController = null
    startFocusRef = null
    pendingFocus = null
    if (!scene) return
    stopCameraMove?.()
    orbit?.dispose()
    fountainReflector?.dispose()
    fountainReflector = null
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
