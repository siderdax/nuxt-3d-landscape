import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { makeLoft } from '../models/loft'

// ---------- layout constants ----------

const EYE = 1.66
const MOVE_SPEED = 6.4 // always-on run speed (no walk/sprint toggle)
const RADIUS = 0.34
const R_IN = 4.6
const R_OUT = 12.0
const DECK_Y = 0

const SUN_DIR = new THREE.Vector3(0.55, 0.42, 0.72).normalize()
const SUN_POS = SUN_DIR.clone().multiplyScalar(560)

const GAS_POS = new THREE.Vector3(-118, 62, -225)
const GAS_R = 52
const MOON_POS = new THREE.Vector3(82, 96, -238)
const MOON_R = 21
const GATE_POS = new THREE.Vector3(38, 9, -55)
const GALAXY_POS = new THREE.Vector3(-220, 150, 220)

const DOCK_ANGLE_DEG = 20
const TELESCOPE_ANGLE_DEG = 172

function polar(angleDeg, r) {
  const a = angleDeg * Math.PI / 180
  return { x: Math.cos(a) * r, z: Math.sin(a) * r }
}

function yawToward(x, z, tx, tz) {
  return Math.atan2(-(tx - x), -(tz - z)) * 180 / Math.PI
}

function defineSpot(x, z, tx, tz, pitch) {
  return { x, z, yaw: yawToward(x, z, tx, tz), pitch }
}

// photo spots (teleport + fade veil; WASD walking works from any spot)
const SPOTS = {
  arrival: defineSpot(0, 9.3, 0, -25, 0.1),
  observatory: defineSpot(-8.34, -3.89, -38, -45, 0.22),
  gate: defineSpot(5.79, 6.89, 36, -50, 0.07),
  docking: defineSpot(8.08, 2.94, 16.5, 6.0, 0.02),
  core: defineSpot(4.1, -7.1, 0, 0, 0.03),
  deepfield: defineSpot(-6.36, 6.36, -30, 32, 0.28)
}

// ---------- helpers ----------

function sstep(a, b, x) {
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

function makeRng(seed) {
  let s = seed % 2147483647
  if (s <= 0) s += 2147483646
  return () => (s = (s * 16807) % 2147483647) / 2147483647
}

function makeCanvasTexture(w, h, draw) {
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  draw(c.getContext('2d'), w, h)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  return tex
}

function makeRadialTexture(size, stops) {
  return makeCanvasTexture(size, size, (ctx) => {
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
    for (const [offset, color] of stops) g.addColorStop(offset, color)
    ctx.fillStyle = g
    ctx.fillRect(0, 0, size, size)
  })
}

// ---------- canvas textures ----------

function makeDeckTexture() {
  const S = 512
  return makeCanvasTexture(S, S, (ctx) => {
    const rng = makeRng(4417)
    ctx.fillStyle = '#18222f'
    ctx.fillRect(0, 0, S, S)
    const cells = 8
    const cs = S / cells
    for (let y = 0; y < cells; y++) {
      for (let x = 0; x < cells; x++) {
        const shade = 22 + Math.floor(rng() * 18)
        ctx.fillStyle = `rgb(${shade + 8},${shade + 14},${shade + 24})`
        ctx.fillRect(x * cs + 1, y * cs + 1, cs - 2, cs - 2)
        // panel bevel highlight / shadow
        ctx.fillStyle = 'rgba(120,170,205,0.14)'
        ctx.fillRect(x * cs + 1, y * cs + 1, cs - 2, 2)
        ctx.fillRect(x * cs + 1, y * cs + 1, 2, cs - 2)
        ctx.fillStyle = 'rgba(0,0,0,0.35)'
        ctx.fillRect(x * cs + 1, (y + 1) * cs - 3, cs - 2, 2)
        ctx.fillRect((x + 1) * cs - 3, y * cs + 1, 2, cs - 2)
        // rivets
        ctx.fillStyle = 'rgba(180,205,225,0.25)'
        for (const [rx, ry] of [[8, 8], [cs - 10, 8], [8, cs - 10], [cs - 10, cs - 10]]) {
          ctx.beginPath()
          ctx.arc(x * cs + rx, y * cs + ry, 1.6, 0, Math.PI * 2)
          ctx.fill()
        }
      }
    }
    // fine scratches & hazard hint bands
    for (let i = 0; i < 90; i++) {
      ctx.strokeStyle = `rgba(160,200,230,${0.03 + rng() * 0.06})`
      ctx.lineWidth = 1
      const x = rng() * S, y = rng() * S
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x + (rng() - 0.5) * 60, y + (rng() - 0.5) * 20)
      ctx.stroke()
    }
    // circular guide arcs painted into the tile
    ctx.strokeStyle = 'rgba(110,200,235,0.10)'
    ctx.lineWidth = 3
    for (let r = 70; r < 360; r += 95) {
      ctx.beginPath()
      ctx.arc(S / 2, S / 2, r, 0, Math.PI * 2)
      ctx.stroke()
    }
  })
}

function makeConsoleTexture() {
  return makeCanvasTexture(256, 256, (ctx) => {
    ctx.fillStyle = '#04121e'
    ctx.fillRect(0, 0, 256, 256)
    ctx.strokeStyle = 'rgba(90,225,255,0.8)'
    ctx.lineWidth = 4
    ctx.strokeRect(8, 8, 240, 240)
    ctx.fillStyle = 'rgba(90,225,255,0.22)'
    ctx.fillRect(16, 16, 224, 34)
    ctx.fillStyle = '#9fefff'
    ctx.font = 'bold 20px "Courier New", monospace'
    ctx.fillText('ORBITAL RING', 24, 40)
    ctx.fillStyle = '#ffd28a'
    ctx.font = '14px "Courier New", monospace'
    ctx.fillText('SECTOR 07 // DOCK TRAFFIC', 24, 70)
    // star map rings
    ctx.strokeStyle = 'rgba(120,235,255,0.65)'
    ctx.lineWidth = 2
    for (const r of [26, 42, 58]) {
      ctx.beginPath()
      ctx.arc(150, 158, r, 0, Math.PI * 2)
      ctx.stroke()
    }
    ctx.fillStyle = '#ffd28a'
    ctx.beginPath()
    ctx.arc(150, 158, 9, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#ff8fd0'
    ctx.beginPath()
    ctx.arc(186, 130, 5, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = 'rgba(255,180,110,0.75)'
    ctx.beginPath()
    ctx.ellipse(150, 158, 66, 26, -0.5, 0, Math.PI * 2)
    ctx.stroke()
    // telemetry bars
    const rng = makeRng(117)
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(255,180,110,0.75)' : 'rgba(95,230,255,0.75)'
      ctx.fillRect(26, 194 + i * 8, 24 + rng() * 68, 4)
    }
    ctx.fillStyle = 'rgba(160,230,255,0.65)'
    ctx.font = '12px "Courier New", monospace'
    ctx.fillText('HULL OK  ·  O2 98%  ·  GATE SYNC', 24, 238)
  })
}

function makeGasGiantTexture() {
  const W = 768, H = 384
  const c = document.createElement('canvas')
  c.width = W; c.height = H
  const ctx = c.getContext('2d')
  const img = ctx.createImageData(W, H)
  const d = img.data
  const clamp01 = (v) => Math.max(0, Math.min(1, v))
  for (let y = 0; y < H; y++) {
    const lat = (y / H - 0.5) * Math.PI
    const yv = Math.sin(lat)
    for (let x = 0; x < W; x++) {
      const lon = (x / W) * Math.PI * 2
      const turb = Math.sin(lon * 2.0 + lat * 5.0 + 0.7) * 0.055 +
        Math.sin(lon * 3.0 - lat * 8.0 + 1.9) * 0.04 +
        Math.sin(lon * 5.0 + lat * 3.0) * 0.025
      const t = yv * 3.1 + turb * 2.4
      let r = 0.52 + 0.34 * Math.sin(t * 1.55 + 0.4) + 0.13 * Math.sin(t * 3.4 + 1.8)
      let g = 0.38 + 0.26 * Math.sin(t * 1.55 + 1.3) + 0.1 * Math.sin(t * 4.1 + 0.2)
      let b = 0.52 + 0.3 * Math.cos(t * 1.4 + 0.7) + 0.12 * Math.sin(t * 2.9 + 2.2)
      const cream = Math.max(0, Math.sin(t * 1.2 + 1.1 + 0.3 * Math.sin(lon * 2 + lat)))
      r += 0.14 * cream; g += 0.12 * cream; b += 0.02 * cream
      const teal = Math.max(0, Math.sin(t * 1.9 - 0.8))
      b += 0.1 * teal; g += 0.06 * teal; r -= 0.06 * teal
      // big rose storm oval
      let dlon = lon - 0.7
      dlon = Math.atan2(Math.sin(dlon), Math.cos(dlon))
      const dlat = lat - 0.3
      const storm = Math.exp(-(dlon * dlon / 0.085 + dlat * dlat / 0.014))
      r = r * (1 - storm) + storm * (0.88 + 0.07 * Math.sin(dlon * 24))
      g = g * (1 - storm) + storm * (0.48 + 0.05 * Math.sin(dlon * 24 + 1))
      b = b * (1 - storm) + storm * (0.52 + 0.04 * Math.sin(dlon * 24 + 2))
      const polar = 1 - 0.6 * sstep(0.78, 1.0, Math.abs(yv))
      r *= polar; g *= polar; b *= polar
      const i = (y * W + x) * 4
      d[i] = clamp01(r) * 255
      d[i + 1] = clamp01(g) * 255
      d[i + 2] = clamp01(b) * 255
      d[i + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  // soft haze highlights
  const grad = ctx.createLinearGradient(0, 0, 0, H)
  grad.addColorStop(0, 'rgba(18,14,40,0.55)')
  grad.addColorStop(0.22, 'rgba(0,0,0,0)')
  grad.addColorStop(0.78, 'rgba(0,0,0,0)')
  grad.addColorStop(1, 'rgba(12,14,38,0.6)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, W, H)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.anisotropy = 8
  return tex
}

function makeIceMoonTexture() {
  const W = 512, H = 256
  const c = document.createElement('canvas')
  c.width = W; c.height = H
  const ctx = c.getContext('2d')
  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#cfe8f5')
  bg.addColorStop(0.5, '#9cc7df')
  bg.addColorStop(1, '#5c8eb0')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)
  const rng = makeRng(8311)
  // mottled frost plains
  for (let i = 0; i < 55; i++) {
    const x = rng() * W, y = rng() * H, r = 14 + rng() * 44
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    const light = rng() < 0.55
    g.addColorStop(0, light ? 'rgba(238,250,255,0.24)' : 'rgba(70,120,155,0.22)')
    g.addColorStop(1, 'rgba(120,170,200,0)')
    ctx.fillStyle = g
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill()
  }
  // ice cracks
  for (let i = 0; i < 18; i++) {
    let x = rng() * W, y = rng() * H
    ctx.strokeStyle = `rgba(230,250,255,${0.2 + rng() * 0.28})`
    ctx.lineWidth = 1 + rng() * 1.4
    ctx.beginPath(); ctx.moveTo(x, y)
    for (let j = 0; j < 5; j++) {
      x += (rng() - 0.5) * 70
      y += (rng() - 0.5) * 26
      ctx.lineTo(x, y)
    }
    ctx.stroke()
  }
  // craters
  for (let i = 0; i < 34; i++) {
    const x = rng() * W, y = 20 + rng() * (H - 40), r = 3 + rng() * 12
    ctx.fillStyle = 'rgba(56,98,134,0.34)'
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill()
    ctx.strokeStyle = 'rgba(235,250,255,0.35)'
    ctx.lineWidth = 1.2
    ctx.beginPath(); ctx.arc(x - r * 0.15, y - r * 0.15, r * 0.86, 0, Math.PI * 2); ctx.stroke()
  }
  // polar frost
  const cap = ctx.createLinearGradient(0, 0, 0, 46)
  cap.addColorStop(0, 'rgba(240,252,255,0.9)')
  cap.addColorStop(1, 'rgba(240,252,255,0)')
  ctx.fillStyle = cap
  ctx.fillRect(0, 0, W, 46)
  const cap2 = ctx.createLinearGradient(0, H - 40, 0, H)
  cap2.addColorStop(0, 'rgba(230,247,255,0)')
  cap2.addColorStop(1, 'rgba(230,247,255,0.75)')
  ctx.fillStyle = cap2
  ctx.fillRect(0, H - 40, W, 40)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.anisotropy = 8
  return tex
}

function makeRingTexture() {
  const W = 512, H = 16
  const c = document.createElement('canvas')
  c.width = W; c.height = H
  const ctx = c.getContext('2d')
  const img = ctx.createImageData(W, H)
  const d = img.data
  for (let x = 0; x < W; x++) {
    const t = x / W
    const n1 = Math.sin(t * 42 + 0.4) * 0.5 + 0.5
    const n2 = Math.sin(t * 118 + 1.7) * 0.5 + 0.5
    const n3 = Math.sin(t * 21 - 0.6) * 0.5 + 0.5
    let alpha = 0.16 + 0.44 * n1 * 0.7 + 0.28 * n2 * 0.5 + 0.36 * n3
    // gaps
    if (t < 0.07) alpha *= t / 0.07
    if (t > 0.94) alpha *= (1 - t) / 0.06
    if (Math.abs(t - 0.44) < 0.028) alpha *= 0.15
    if (Math.abs(t - 0.7) < 0.02) alpha *= 0.25
    alpha = Math.max(0, Math.min(0.95, alpha))
    const mixv = n1 * 0.6 + n3 * 0.4
    const r = Math.round(190 + 54 * mixv)
    const g = Math.round(152 + 66 * mixv + 18 * (t < 0.45 ? 1 : 0))
    const b = Math.round(174 + 40 * n2 + 38 * (t > 0.55 ? 1 : 0))
    for (let y = 0; y < H; y++) {
      const i = (y * W + x) * 4
      d[i] = Math.min(255, r)
      d[i + 1] = Math.min(255, g)
      d[i + 2] = Math.min(255, b)
      d[i + 3] = alpha * 255
    }
  }
  ctx.putImageData(img, 0, 0)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  return tex
}

function makeGalaxyTexture() {
  return makeCanvasTexture(256, 256, (ctx, W, H) => {
    ctx.clearRect(0, 0, W, H)
    ctx.translate(W / 2, H / 2)
    // outer glow
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 118)
    glow.addColorStop(0, 'rgba(190,170,255,0.42)')
    glow.addColorStop(0.45, 'rgba(120,90,220,0.16)')
    glow.addColorStop(1, 'rgba(40,20,90,0)')
    ctx.fillStyle = glow
    ctx.beginPath(); ctx.arc(0, 0, 118, 0, Math.PI * 2); ctx.fill()
    // spiral arms
    const rng = makeRng(612)
    for (let arm = 0; arm < 2; arm++) {
      for (let i = 0; i < 70; i++) {
        const t = i / 70
        const ang = arm * Math.PI + t * 5.2
        const r = 6 + t * 98
        const x = Math.cos(ang) * r
        const y = Math.sin(ang) * r * 0.62
        const rad = 5 + t * 20
        const g = ctx.createRadialGradient(x, y, 0, x, y, rad)
        const c = arm === 0 ? '150,220,255' : '255,130,220'
        g.addColorStop(0, `rgba(${c},${0.28 * (1 - t * 0.55)})`)
        g.addColorStop(1, 'rgba(80,60,180,0)')
        ctx.fillStyle = g
        ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2); ctx.fill()
        if (rng() < 0.55) {
          ctx.fillStyle = 'rgba(235,240,255,0.55)'
          ctx.fillRect(x + (rng() - 0.5) * 8, y + (rng() - 0.5) * 8, 1.4, 1.4)
        }
      }
    }
    // bright core
    const core = ctx.createRadialGradient(0, 0, 0, 0, 0, 32)
    core.addColorStop(0, 'rgba(255,248,230,0.98)')
    core.addColorStop(0.35, 'rgba(255,208,170,0.6)')
    core.addColorStop(1, 'rgba(200,120,240,0)')
    ctx.fillStyle = core
    ctx.beginPath(); ctx.arc(0, 0, 32, 0, Math.PI * 2); ctx.fill()
  })
}

function makeSkyTexture() {
  return makeCanvasTexture(1024, 512, (ctx, W, H) => {
    const bg = ctx.createLinearGradient(0, 0, 0, H)
    bg.addColorStop(0, '#02030c')
    bg.addColorStop(0.45, '#060822')
    bg.addColorStop(0.72, '#0b0a26')
    bg.addColorStop(1, '#04040f')
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, W, H)
    const rng = makeRng(9241)
    // soft nebula wash clouds
    const palette = ['120,70,230', '36,170,190', '210,70,170', '70,95,230', '230,150,90']
    for (let i = 0; i < 46; i++) {
      const x = rng() * W
      const y = H * (0.18 + rng() * 0.58)
      const r = 50 + rng() * 130
      const col = palette[Math.floor(rng() * palette.length)]
      const g = ctx.createRadialGradient(x, y, 0, x, y, r)
      g.addColorStop(0, `rgba(${col},${0.05 + rng() * 0.08})`)
      g.addColorStop(1, `rgba(${col},0)`)
      ctx.fillStyle = g
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill()
    }
    // distant dust stars painted into backplate
    for (let i = 0; i < 900; i++) {
      const x = rng() * W
      const y = rng() * H
      ctx.fillStyle = `rgba(${200 + Math.floor(rng() * 55)},${210 + Math.floor(rng() * 45)},255,${0.1 + rng() * 0.32})`
      ctx.fillRect(x, y, 1, 1)
    }
    // diagonal galaxy band
    ctx.save()
    ctx.translate(W * 0.55, H * 0.55)
    ctx.rotate(-0.42)
    const band = ctx.createLinearGradient(0, -90, 0, 90)
    band.addColorStop(0, 'rgba(90,70,180,0)')
    band.addColorStop(0.45, 'rgba(110,95,210,0.12)')
    band.addColorStop(0.55, 'rgba(160,140,235,0.14)')
    band.addColorStop(1, 'rgba(70,60,160,0)')
    ctx.fillStyle = band
    ctx.fillRect(-W, -110, W * 2, 200)
    for (let i = 0; i < 380; i++) {
      const x = (rng() - 0.5) * W * 1.7
      const y = (rng() - 0.5) * 130
      ctx.fillStyle = `rgba(220,228,255,${0.12 + rng() * 0.35})`
      ctx.fillRect(x, y, 1, 1)
    }
    ctx.restore()
  })
}

// ---------- shaders ----------

const STARFIELD_VERT = /* glsl */ `
uniform float uTime;
uniform float uPixelRatio;
attribute float aSize;
attribute vec3 aColor;
attribute float aPhase;
varying vec3 vColor;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float tw = 0.68 + 0.32 * sin(uTime * (0.45 + fract(aPhase) * 1.3) + aPhase * 31.0);
  vColor = aColor * tw;
  float dist = max(1.0, -mv.z);
  gl_PointSize = clamp(aSize * uPixelRatio * (520.0 / dist), 0.9 * uPixelRatio, 6.5 * uPixelRatio);
}
`

const STARFIELD_FRAG = /* glsl */ `
varying vec3 vColor;
void main() {
  vec2 p = gl_PointCoord - 0.5;
  float d = length(p);
  if (d > 0.5) discard;
  float core = smoothstep(0.5, 0.0, d);
  gl_FragColor = vec4(vColor * (core * core + pow(core, 4.0) * 1.4), 1.0);
}
`

const ATMO_VERT = /* glsl */ `
varying vec3 vN;
varying vec3 vW;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vW = wp.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`

const ATMO_FRAG = /* glsl */ `
uniform vec3 uColor;
varying vec3 vN;
varying vec3 vW;
void main() {
  vec3 V = normalize(cameraPosition - vW);
  float f = pow(1.0 - clamp(dot(normalize(vN), V), 0.0, 1.0), 3.2);
  gl_FragColor = vec4(uColor * f * 0.95, 1.0);
}
`

const GATE_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const GATE_FRAG = /* glsl */ `
uniform float uTime;
varying vec2 vUv;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;
  float a = atan(p.y, p.x);
  float twist = a + r * 3.6 - uTime * 0.8;
  float arms = 0.5 + 0.5 * sin(twist * 3.0);
  float fine = 0.5 + 0.5 * sin(twist * 7.0 - uTime * 1.3);
  float swirl = pow(arms, 1.6) * 0.75 + pow(fine, 2.0) * 0.3;
  float rim = smoothstep(0.82, 1.0, r);
  float coreGlow = pow(max(0.0, 1.0 - r * 1.4), 2.2);
  vec3 deep = vec3(0.02, 0.04, 0.14);
  vec3 cyan = vec3(0.12, 0.78, 1.0);
  vec3 violet = vec3(0.62, 0.28, 1.0);
  vec3 col = mix(deep, mix(violet, cyan, arms), swirl * (0.35 + 0.65 * r));
  col += cyan * coreGlow * 0.9;
  col += vec3(0.8, 0.95, 1.0) * rim * 0.85;
  col *= smoothstep(1.0, 0.94, r);
  gl_FragColor = vec4(col * 1.35, 1.0);
}
`

// ---------- ship builders ----------

function makeSkiffKit() {
  const kit = {}
  kit.hull = new THREE.MeshStandardMaterial({ color: 0xd9e2ec, roughness: 0.34, metalness: 0.6 })
  kit.accent = new THREE.MeshStandardMaterial({ color: 0xff7a3d, roughness: 0.4, metalness: 0.4, emissive: 0x3a1404, emissiveIntensity: 0.4 })
  kit.dark = new THREE.MeshStandardMaterial({ color: 0x18222e, roughness: 0.4, metalness: 0.65 })
  kit.glass = new THREE.MeshStandardMaterial({
    color: 0x4fd8ff, emissive: 0x0f5c7c, emissiveIntensity: 1.2, roughness: 0.08, metalness: 0.4,
    transparent: true, opacity: 0.86
  })
  kit.engine = new THREE.MeshBasicMaterial({ color: 0x53e6ff, fog: false })
  kit.flame = new THREE.MeshBasicMaterial({
    color: 0x4bdcff, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide
  })
  kit.red = new THREE.MeshBasicMaterial({ color: 0xff5a4a, fog: false })
  kit.green = new THREE.MeshBasicMaterial({ color: 0x6bff9a, fog: false })
  return kit
}

function makeWingShapeGeo() {
  const s = new THREE.Shape()
  s.moveTo(0.85, 0)
  s.lineTo(-0.95, 0)
  s.lineTo(-1.72, -1.95)
  s.lineTo(-0.55, -1.78)
  s.closePath()
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.075, bevelEnabled: false })
  geo.rotateX(-Math.PI / 2) // thickness up, span -> +Z (shape -Y -> +Z)
  geo.translate(0, -0.04, 0)
  return geo
}

const SKIFF_WING_GEO = makeWingShapeGeo()
const SKIFF_FLAME_GEO = (() => {
  const g = new THREE.CylinderGeometry(0.02, 0.18, 1.25, 8, 1, true)
  g.rotateZ(Math.PI / 2)
  g.translate(-2.62, 0, 0)
  return g
})()

function makeSkiff(scale = 1, kit = null) {
  kit = kit || makeSkiffKit()
  const g = new THREE.Group()
  const add = (mesh, cast = true) => {
    mesh.castShadow = cast
    mesh.receiveShadow = false
    g.add(mesh)
    return mesh
  }
  const body = add(new THREE.Mesh(makeLoft([
    { x: -2.0, cy: 0.02, ry: 0.08, rz: 0.1 },
    { x: -1.4, cy: 0.05, ry: 0.22, rz: 0.3 },
    { x: -0.3, cy: 0.08, ry: 0.3, rz: 0.42 },
    { x: 0.7, cy: 0.06, ry: 0.26, rz: 0.34 },
    { x: 1.5, cy: 0.02, ry: 0.16, rz: 0.19 },
    { x: 2.15, cy: -0.02, ry: 0.04, rz: 0.05 }
  ], 12), kit.hull))
  // spine / accent
  const spine = add(new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.07, 0.28), kit.accent))
  spine.position.set(-0.55, 0.34, 0)
  // canopy
  const canopy = add(new THREE.Mesh(new THREE.SphereGeometry(0.32, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), kit.glass), false)
  canopy.scale.set(1.75, 0.72, 0.86)
  canopy.position.set(0.68, 0.28, 0)
  // swept wings
  for (const side of [1, -1]) {
    const wing = add(new THREE.Mesh(SKIFF_WING_GEO, kit.hull))
    wing.scale.z = side
    // orange wingtip block
    const tip = add(new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.08, 0.3), kit.accent))
    tip.position.set(-1.35, 0.0, side * 1.75)
    tip.rotation.y = side * 0.25
    // twin vertical tail fins
    const fin = add(new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.52, 0.06), kit.accent))
    fin.position.set(-1.25, 0.3, side * 0.55)
    fin.rotation.z = 0.35
    fin.rotation.x = side * 0.12
    // nav light
    const nav = add(new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 5), side > 0 ? kit.green : kit.red), false)
    nav.position.set(-1.45, 0.02, side * 1.9)
    // engine nacelle
    const nac = add(new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 1.55, 10), kit.dark))
    nac.rotation.z = Math.PI / 2
    nac.position.set(-1.35, 0.03, side * 0.55)
    const ring = add(new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.08, 10), kit.engine), false)
    ring.rotation.z = Math.PI / 2
    ring.position.set(-2.13, 0.03, side * 0.55)
    const flame = new THREE.Mesh(SKIFF_FLAME_GEO, kit.flame)
    flame.position.set(0, 0.03, side * 0.55)
    flame.renderOrder = 2
    g.add(flame)
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexShared, color: 0x59e2ff, transparent: true, opacity: 0.7,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false
    }))
    glow.position.set(-2.16, 0.03, side * 0.55)
    glow.scale.setScalar(1.25)
    g.add(glow)
  }
  g.scale.setScalar(scale)
  return { group: g }
}

let glowTexShared = null

function makeFreighter(kit) {
  const g = new THREE.Group()
  const hullMat = new THREE.MeshStandardMaterial({ color: 0x8d99a8, roughness: 0.5, metalness: 0.55 })
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1d2836, roughness: 0.45, metalness: 0.6 })
  const orangeMat = new THREE.MeshStandardMaterial({ color: 0xc9713a, roughness: 0.55, metalness: 0.35, emissive: 0x2a1306, emissiveIntensity: 0.35 })
  const tealMat = new THREE.MeshStandardMaterial({ color: 0x2d7f86, roughness: 0.55, metalness: 0.35, emissive: 0x06262a, emissiveIntensity: 0.35 })
  const creamMat = new THREE.MeshStandardMaterial({ color: 0xc8c2ae, roughness: 0.6, metalness: 0.25 })
  const add = (mesh) => { mesh.castShadow = true; g.add(mesh); return mesh }
  // spine girder
  add(new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.9, 1.3), darkMat))
  // bow block + cockpit
  const bow = add(new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.1, 1.5), hullMat))
  bow.position.set(3.9, 0.1, 0)
  const cab = add(new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.5, 1.0), kit.glass))
  cab.position.set(4.25, 0.72, 0)
  // containers
  const cols = [orangeMat, tealMat, creamMat, hullMat, orangeMat, tealMat]
  const spots = [
    [-2.5, 1.05, 1.15], [-0.9, 1.05, 1.25], [0.75, 1.0, 1.1],
    [-2.45, -1.0, 1.05], [-0.75, -1.05, 1.2], [0.85, -0.95, 1.15],
    [-2.45, 0.05, 2.05], [0.85, 0.05, 2.0]
  ]
  spots.forEach(([x, y, z], i) => {
    const cont = add(new THREE.Mesh(new THREE.BoxGeometry(1.35, 1.15, 1.15), cols[i % cols.length]))
    cont.position.set(x, y, z)
  })
  // rear engine block with 3 thrusters
  add(new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.7, 2.6), darkMat)).position.set(-3.75, 0, 0)
  for (const z of [-0.8, 0, 0.8]) {
    const nac = add(new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, 0.9, 10), hullMat))
    nac.rotation.z = Math.PI / 2
    nac.position.set(-4.4, 0, z)
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.1, 10), kit.engine)
    ring.rotation.z = Math.PI / 2
    ring.position.set(-4.86, 0, z)
    g.add(ring)
    const flame = new THREE.Mesh(SKIFF_FLAME_GEO, kit.flame)
    flame.position.set(-2.55, 0, z)
    flame.scale.set(1.6, 1.4, 1.6)
    flame.renderOrder = 2
    g.add(flame)
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexShared, color: 0x59e2ff, transparent: true, opacity: 0.7,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false
    }))
    glow.position.set(-4.9, 0, z)
    glow.scale.setScalar(2.2)
    g.add(glow)
  }
  // antenna & blinking light
  const mast = add(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.4, 5), darkMat))
  mast.position.set(1.2, 1.85, 0)
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), kit.red)
  beacon.position.set(1.2, 2.6, 0)
  g.add(beacon)
  return { group: g, beacon }
}

// ---------- scene ----------

export function useSpaceScene(containerRef) {
  let renderer, scene, camera, frame, disposed = false, composer, bloomPass
  let skyStarsMat = null
  let gatePortalMat = null
  let gateInner = null
  let gateRingA = null
  let gateRingB = null
  let holoCore = null
  let holoTiltRings = []
  let gasRings = null
  let dockedSkiff = null
  let dockedGlowMats = []
  let freighter = null
  const flyers = []
  const drones = []
  const gateBeacons = []
  let planetAtmoMats = []
  let commBeacon = null
  let starPoints = null
  let skySphere = null
  const texAssets = []
  let cleanupInput = null

  const spotKey = ref('arrival')
  const spotFade = ref(false)
  let spotTimers = []
  let spotOnRef = null

  const ctrl = {
    yaw: 0, pitch: 0.1,
    pos: new THREE.Vector3(),
    vel: new THREE.Vector3(),
    keys: new Set(),
    drag: false, lx: 0, ly: 0
  }

  // obstacle circles on the ring deck (consoles, telescope, benches, cargo crates)
  const obstacles = []
  const consoleAngles = [170, 250, 350]
  for (const a of consoleAngles) {
    const p = polar(a, 5.45)
    obstacles.push({ x: p.x, z: p.z, r: 0.62 })
  }
  {
    const t = polar(TELESCOPE_ANGLE_DEG, 10.2)
    obstacles.push({ x: t.x, z: t.z, r: 0.85 })
    const c = polar(38, 10.35)
    obstacles.push({ x: c.x, z: c.z, r: 0.95 })
    const b1 = polar(115, 11.05), b2 = polar(245, 11.05)
    obstacles.push({ x: b1.x, z: b1.z, r: 0.85 }, { x: b2.x, z: b2.z, r: 0.85 })
  }

  function walkable(x, z) {
    const r = Math.hypot(x, z)
    if (r < R_IN + RADIUS + 0.05 || r > R_OUT - RADIUS - 0.03) return false
    for (const o of obstacles) {
      const dx = x - o.x
      const dz = z - o.z
      const rr = o.r + RADIUS
      if (dx * dx + dz * dz < rr * rr) return false
    }
    return true
  }

  // ---------- FPS controller ----------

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
      ctrl.pos.set(s.x, DECK_Y, s.z)
      ctrl.yaw = s.yaw * Math.PI / 180
      ctrl.pitch = s.pitch
      ctrl.vel.set(0, 0, 0)
      camera.position.set(ctrl.pos.x, DECK_Y + EYE, ctrl.pos.z)
      camera.rotation.set(ctrl.pitch, ctrl.yaw, 0)
    }, 170))
    spotTimers.push(setTimeout(() => {
      if (disposed) return
      spotFade.value = false
    }, 290))
  }
  spotOnRef = teleportToSpot

  function setupInput(dom) {
    const MOVE_CODES = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'])
    const isEditable = (t) => t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)
    const onKeyDown = (e) => {
      if (isEditable(e.target)) return
      if (!MOVE_CODES.has(e.code)) return
      e.preventDefault()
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
      ctrl.pitch = Math.max(-1.35, Math.min(1.35, ctrl.pitch - dy * 0.0038))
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
    if (!camera) return
    if (ctrl.keys.has('ArrowLeft')) ctrl.yaw += 1.9 * dt
    if (ctrl.keys.has('ArrowRight')) ctrl.yaw -= 1.9 * dt
    if (ctrl.keys.has('ArrowUp')) ctrl.pitch = Math.min(1.35, ctrl.pitch + 1.35 * dt)
    if (ctrl.keys.has('ArrowDown')) ctrl.pitch = Math.max(-1.35, ctrl.pitch - 1.35 * dt)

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

    ctrl.pos.y = DECK_Y
    camera.position.set(ctrl.pos.x, DECK_Y + EYE, ctrl.pos.z)
    camera.rotation.set(ctrl.pitch, ctrl.yaw, 0)
  }

  // ---------- world builders ----------

  function M(geo, mat, cast = true, recv = true) {
    const m = new THREE.Mesh(geo, mat)
    m.castShadow = cast
    m.receiveShadow = recv
    return m
  }

  function buildSky() {
    const skyTex = makeSkyTexture()
    texAssets.push(skyTex)
    skyTex.wrapS = THREE.RepeatWrapping
    const skyMat = new THREE.MeshBasicMaterial({
      map: skyTex, side: THREE.BackSide, depthTest: false, depthWrite: false, fog: false
    })
    skySphere = new THREE.Mesh(new THREE.SphereGeometry(600, 48, 32), skyMat)
    skySphere.rotation.y = 2.1
    skySphere.renderOrder = -999
    skySphere.frustumCulled = false
    scene.add(skySphere)

    // crisp twinkling star layer
    const N = 900
    const rng = makeRng(5512)
    const pos = new Float32Array(N * 3)
    const colors = new Float32Array(N * 3)
    const sizes = new Float32Array(N)
    const phases = new Float32Array(N)
    const palette = [[0.82, 0.9, 1.0], [1.0, 0.94, 0.82], [0.72, 0.86, 1.0], [1.0, 0.82, 0.9], [0.8, 1.0, 0.96]]
    for (let i = 0; i < N; i++) {
      const u = rng() * 2 - 1
      const th = rng() * Math.PI * 2
      const r = 545
      const sq = Math.sqrt(1 - u * u)
      pos[i * 3] = Math.cos(th) * sq * r
      pos[i * 3 + 1] = u * r
      pos[i * 3 + 2] = Math.sin(th) * sq * r
      const c = palette[Math.floor(rng() * palette.length)]
      const bright = 0.55 + Math.pow(rng(), 2.2) * 0.65
      colors[i * 3] = c[0] * bright
      colors[i * 3 + 1] = c[1] * bright
      colors[i * 3 + 2] = c[2] * bright
      sizes[i] = 1.6 + Math.pow(rng(), 2.5) * 4.8
      phases[i] = rng() * Math.PI * 2
    }
    const sgeo = new THREE.BufferGeometry()
    sgeo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    sgeo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3))
    sgeo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1))
    sgeo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1))
    skyStarsMat = new THREE.ShaderMaterial({
      vertexShader: STARFIELD_VERT,
      fragmentShader: STARFIELD_FRAG,
      uniforms: { uTime: { value: 0 }, uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    })
    starPoints = new THREE.Points(sgeo, skyStarsMat)
    starPoints.frustumCulled = false
    starPoints.renderOrder = -10
    scene.add(starPoints)

    // big soft nebula clouds behind the planets / around the northern sky
    const nebTex = makeRadialTexture(128, [
      [0, 'rgba(255,255,255,0.9)'],
      [0.32, 'rgba(255,255,255,0.42)'],
      [0.68, 'rgba(255,255,255,0.12)'],
      [1, 'rgba(255,255,255,0)']
    ])
    texAssets.push(nebTex)
    const nebDefs = [
      { pos: [-120, 115, -420], scale: 260, color: 0x7c4dff, opacity: 0.2 },
      { pos: [-290, 65, -270], scale: 230, color: 0xe052b8, opacity: 0.16 },
      { pos: [40, 150, -430], scale: 240, color: 0x3a6dff, opacity: 0.14 },
      { pos: [195, 55, -380], scale: 210, color: 0x30d8cc, opacity: 0.15 },
      { pos: [-30, -25, -460], scale: 300, color: 0xc973ff, opacity: 0.12 },
      { pos: [-330, 175, 150], scale: 240, color: 0x43c9c0, opacity: 0.1 },
      { pos: [260, 135, 300], scale: 230, color: 0xd9539c, opacity: 0.09 }
    ]
    for (const d of nebDefs) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({
        map: nebTex, color: d.color, transparent: true, opacity: d.opacity,
        blending: THREE.AdditiveBlending, depthWrite: false, fog: false
      }))
      sp.position.set(...d.pos)
      sp.scale.setScalar(d.scale)
      sp.renderOrder = -8
      scene.add(sp)
    }

    // distant spiral galaxy billboard
    const galaxyTex = makeGalaxyTexture()
    texAssets.push(galaxyTex)
    const galaxy = new THREE.Mesh(
      new THREE.PlaneGeometry(112, 112),
      new THREE.MeshBasicMaterial({
        map: galaxyTex, transparent: true, blending: THREE.AdditiveBlending,
        depthWrite: false, fog: false, side: THREE.DoubleSide, opacity: 0.9
      })
    )
    galaxy.position.copy(GALAXY_POS)
    galaxy.lookAt(0, 0, 0)
    galaxy.rotateZ(0.65)
    galaxy.renderOrder = -7
    scene.add(galaxy)

    // sun glow
    const sunTex = makeRadialTexture(128, [
      [0, 'rgba(255,250,235,1)'],
      [0.25, 'rgba(255,224,170,0.6)'],
      [0.6, 'rgba(255,180,110,0.18)'],
      [1, 'rgba(255,160,90,0)']
    ])
    texAssets.push(sunTex)
    const sunHalo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: sunTex, color: 0xffdba8, transparent: true, opacity: 0.42,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false
    }))
    sunHalo.position.copy(SUN_POS)
    sunHalo.scale.setScalar(120)
    sunHalo.renderOrder = 2
    scene.add(sunHalo)
    const sunCore = new THREE.Sprite(new THREE.SpriteMaterial({
      map: sunTex, color: new THREE.Color().setRGB(2.0, 1.65, 1.15), transparent: true, opacity: 0.95,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false
    }))
    sunCore.position.copy(SUN_POS)
    sunCore.scale.setScalar(34)
    sunCore.renderOrder = 3
    scene.add(sunCore)
  }

  function radialRingGeometry(inner, outer, segs = 128) {
    const geo = new THREE.RingGeometry(inner, outer, segs, 1)
    const pos = geo.attributes.position
    const uv = geo.attributes.uv
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i)
      const r = Math.hypot(x, y)
      const t = (r - inner) / (outer - inner)
      const a = Math.atan2(y, x) / (Math.PI * 2) + 0.5
      uv.setXY(i, t, a)
    }
    return geo
  }

  function buildPlanets() {
    // ringed gas giant
    const gasTex = makeGasGiantTexture()
    texAssets.push(gasTex)
    const gasMat = new THREE.MeshStandardMaterial({
      map: gasTex, roughness: 0.96, metalness: 0, emissive: 0x140a26, emissiveIntensity: 0.55
    })
    const gas = new THREE.Mesh(new THREE.SphereGeometry(GAS_R, 64, 40), gasMat)
    gas.position.copy(GAS_POS)
    gas.rotation.z = 0.3
    gas.rotation.y = 1.1
    scene.add(gas)

    const atmoMat = new THREE.ShaderMaterial({
      vertexShader: ATMO_VERT,
      fragmentShader: ATMO_FRAG,
      uniforms: { uColor: { value: new THREE.Color(0x9a6cff) } },
      side: THREE.BackSide,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false
    })
    planetAtmoMats.push(atmoMat)
    const gasAtmo = new THREE.Mesh(new THREE.SphereGeometry(GAS_R * 1.045, 48, 30), atmoMat)
    gasAtmo.position.copy(GAS_POS)
    gasAtmo.renderOrder = 2
    scene.add(gasAtmo)

    // planetary rings
    const ringTex = makeRingTexture()
    texAssets.push(ringTex)
    const ringGeo = radialRingGeometry(GAS_R * 1.35, GAS_R * 2.45, 160)
    const ringMat = new THREE.MeshBasicMaterial({
      map: ringTex, transparent: true, side: THREE.DoubleSide, depthWrite: false, fog: false, opacity: 0.82
    })
    const rings = new THREE.Mesh(ringGeo, ringMat)
    rings.rotation.x = -Math.PI / 2
    gasRings = new THREE.Group()
    gasRings.position.copy(GAS_POS)
    gasRings.rotation.set(0.52, 0.15, -0.28)
    gasRings.add(rings)
    scene.add(gasRings)

    // icy companion world
    const iceTex = makeIceMoonTexture()
    texAssets.push(iceTex)
    const moonMat = new THREE.MeshStandardMaterial({
      map: iceTex, roughness: 0.85, metalness: 0.02, emissive: 0x16465c, emissiveIntensity: 0.85
    })
    const moon = new THREE.Mesh(new THREE.SphereGeometry(MOON_R, 48, 30), moonMat)
    moon.position.copy(MOON_POS)
    moon.rotation.y = 0.8
    scene.add(moon)
    const moonAtmoMat = new THREE.ShaderMaterial({
      vertexShader: ATMO_VERT,
      fragmentShader: ATMO_FRAG,
      uniforms: { uColor: { value: new THREE.Color(0x63d8ff) } },
      side: THREE.BackSide,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false
    })
    planetAtmoMats.push(moonAtmoMat)
    const moonAtmo = new THREE.Mesh(new THREE.SphereGeometry(MOON_R * 1.085, 36, 24), moonAtmoMat)
    moonAtmo.position.copy(MOON_POS)
    moonAtmo.renderOrder = 2
    scene.add(moonAtmo)
    const moonGlowTex = makeRadialTexture(64, [
      [0, 'rgba(150,225,255,0.55)'],
      [0.45, 'rgba(90,175,240,0.16)'],
      [1, 'rgba(60,120,220,0)']
    ])
    texAssets.push(moonGlowTex)
    const moonHalo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: moonGlowTex, transparent: true, opacity: 0.55,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false
    }))
    moonHalo.position.copy(MOON_POS)
    moonHalo.scale.setScalar(MOON_R * 4.3)
    moonHalo.renderOrder = 1
    scene.add(moonHalo)
  }

  function buildRailing(radius, isInner) {
    const g = new THREE.Group()
    const railMat = new THREE.MeshStandardMaterial({ color: 0x293548, roughness: 0.34, metalness: 0.78 })
    const glowMat = new THREE.MeshBasicMaterial({ color: isInner ? 0x5fe8ff : 0xffb35a, fog: false })
    for (const y of [0.52, 1.02]) {
      const rail = new THREE.Mesh(new THREE.TorusGeometry(radius, isInner ? 0.042 : 0.055, 6, 128), railMat)
      rail.rotation.x = Math.PI / 2
      rail.position.y = y
      rail.castShadow = true
      g.add(rail)
    }
    const strip = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.016, 4, 128), glowMat)
    strip.rotation.x = Math.PI / 2
    strip.position.y = 1.055
    g.add(strip)

    const posts = isInner ? 24 : 36
    for (let i = 0; i < posts; i++) {
      const a = (i / posts) * Math.PI * 2
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.04, 0.07), railMat)
      post.position.set(Math.cos(a) * radius, 0.52, Math.sin(a) * radius)
      post.rotation.y = -a
      post.castShadow = true
      g.add(post)
      if (!isInner && i % 3 === 1) {
        const bead = new THREE.Mesh(new THREE.SphereGeometry(0.048, 6, 5), glowMat)
        bead.position.set(Math.cos(a) * radius, 1.14, Math.sin(a) * radius)
        g.add(bead)
      }
    }
    if (!isInner) {
      const glass = new THREE.Mesh(
        new THREE.CylinderGeometry(radius - 0.015, radius - 0.015, 0.78, 128, 1, true),
        new THREE.MeshStandardMaterial({
          color: 0x8adfff, transparent: true, opacity: 0.075, roughness: 0.06, metalness: 0.35,
          side: THREE.DoubleSide, depthWrite: false, emissive: 0x0b3340, emissiveIntensity: 0.4
        })
      )
      glass.position.y = 0.56
      glass.renderOrder = 2
      g.add(glass)
    }
    scene.add(g)
  }

  function buildStation() {
    const deckTex = makeDeckTexture()
    texAssets.push(deckTex)
    deckTex.wrapS = deckTex.wrapT = THREE.RepeatWrapping
    deckTex.repeat.set(6, 6)
    const deckMat = new THREE.MeshStandardMaterial({
      map: deckTex, bumpMap: deckTex, bumpScale: 0.05,
      color: 0x9db3ca, roughness: 0.5, metalness: 0.55, emissive: 0x050b16, emissiveIntensity: 0.45
    })
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x182230, roughness: 0.45, metalness: 0.68 })
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x3e5068, roughness: 0.32, metalness: 0.78 })
    const hazardMat = new THREE.MeshStandardMaterial({ color: 0xc9852f, roughness: 0.55, metalness: 0.35, emissive: 0x2c1604, emissiveIntensity: 0.45 })
    const cyanMat = new THREE.MeshBasicMaterial({ color: 0x63e6ff, fog: false })
    const amberMat = new THREE.MeshBasicMaterial({ color: 0xffb35a, fog: false })

    // main deck ring
    const deckGeo = new THREE.RingGeometry(R_IN, R_OUT, 128, 8)
    deckGeo.rotateX(-Math.PI / 2)
    const deck = new THREE.Mesh(deckGeo, deckMat)
    deck.receiveShadow = true
    deck.position.y = DECK_Y
    scene.add(deck)

    // outer and inner fascias
    const outerWall = M(new THREE.CylinderGeometry(R_OUT, R_OUT - 0.12, 0.62, 128, 1, true), darkMat)
    outerWall.position.y = -0.31
    scene.add(outerWall)
    const innerWall = M(new THREE.CylinderGeometry(R_IN, R_IN, 0.62, 96, 1, true), darkMat)
    innerWall.position.y = -0.31
    innerWall.material.side = THREE.DoubleSide
    scene.add(innerWall)
    const bottomGeo = new THREE.RingGeometry(R_IN, R_OUT, 96, 1).rotateX(Math.PI / 2)
    const bottom = new THREE.Mesh(bottomGeo, darkMat)
    bottom.position.y = -0.6
    scene.add(bottom)

    // rim trims (torus rings)
    const rimOuter = M(new THREE.TorusGeometry(R_OUT - 0.02, 0.15, 8, 128), trimMat)
    rimOuter.rotation.x = Math.PI / 2
    rimOuter.position.y = 0.0
    scene.add(rimOuter)
    const rimInner = M(new THREE.TorusGeometry(R_IN + 0.02, 0.12, 8, 96), trimMat)
    rimInner.rotation.x = Math.PI / 2
    rimInner.position.y = 0.0
    scene.add(rimInner)
    const rimLow = M(new THREE.TorusGeometry(R_OUT - 0.05, 0.19, 6, 128), trimMat)
    rimLow.rotation.x = Math.PI / 2
    rimLow.position.y = -0.66
    scene.add(rimLow)

    // deck guide lines and inlay glass ring
    const lineA = new THREE.Mesh(new THREE.TorusGeometry(6.25, 0.026, 4, 128), cyanMat)
    lineA.rotation.x = Math.PI / 2
    lineA.position.y = 0.022
    scene.add(lineA)
    const lineB = new THREE.Mesh(new THREE.TorusGeometry(10.55, 0.026, 4, 128), cyanMat)
    lineB.rotation.x = Math.PI / 2
    lineB.position.y = 0.022
    scene.add(lineB)
    const glassRing = new THREE.Mesh(
      new THREE.RingGeometry(6.65, 7.35, 112, 1).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({
        color: 0x0d3444, emissive: 0x18a6c4, emissiveIntensity: 0.5,
        transparent: true, opacity: 0.34, roughness: 0.15, metalness: 0.45, depthWrite: false
      })
    )
    glassRing.position.y = 0.012
    glassRing.renderOrder = 1
    scene.add(glassRing)

    // amber floor markers around outer edge
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2
      const marker = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.022, 0.11), amberMat)
      marker.position.set(Math.cos(a) * 11.25, 0.025, Math.sin(a) * 11.25)
      marker.rotation.y = -(Math.PI / 2 + a)
      scene.add(marker)
    }

    // radial under-deck girders + thrusters
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2
      const girder = M(new THREE.BoxGeometry(7.2, 0.3, 0.22), darkMat)
      girder.position.set(Math.cos(a) * 8.4, -0.8, Math.sin(a) * 8.4)
      girder.rotation.y = -a
      scene.add(girder)
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8
      const pod = M(new THREE.CylinderGeometry(0.32, 0.46, 0.85, 10), trimMat)
      pod.position.set(Math.cos(a) * 10.6, -0.92, Math.sin(a) * 10.6)
      scene.add(pod)
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.055, 5, 16), cyanMat)
      ring.rotation.x = Math.PI / 2
      ring.position.set(Math.cos(a) * 10.6, -1.36, Math.sin(a) * 10.6)
      scene.add(ring)
    }

    // railings
    buildRailing(R_IN + 0.07, true)
    buildRailing(R_OUT - 0.05, false)

    // glowing docking collars at the cardinal edges
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4
      const collar = M(new THREE.BoxGeometry(0.75, 0.95, 0.36), trimMat)
      collar.position.set(Math.cos(a) * (R_OUT - 0.3), 0.3, Math.sin(a) * (R_OUT - 0.3))
      collar.rotation.y = -a + Math.PI / 2
      scene.add(collar)
      const light = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.14, 0.06), amberMat)
      light.position.set(Math.cos(a) * (R_OUT - 0.52), 0.62, Math.sin(a) * (R_OUT - 0.52))
      light.rotation.y = -a + Math.PI / 2
      scene.add(light)
    }

    // painted hazard band texture on a separate thin strip? (use inner well top ring as industrial accent)
    const innerAccent = new THREE.Mesh(
      new THREE.CylinderGeometry(R_IN - 0.01, R_IN - 0.01, 0.12, 96, 1, true),
      hazardMat
    )
    innerAccent.position.y = -0.12
    scene.add(innerAccent)
  }

  function buildCore() {
    // inner well bottom + core
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x121b28, roughness: 0.45, metalness: 0.65 })
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x33465e, roughness: 0.35, metalness: 0.75 })
    const cyanMat = new THREE.MeshBasicMaterial({ color: 0x63e8ff, fog: false })
    const magMat = new THREE.MeshBasicMaterial({ color: 0xff6ad5, fog: false })
    const amberMat = new THREE.MeshBasicMaterial({ color: 0xffc06a, fog: false })

    const wellBottom = new THREE.Mesh(new THREE.CircleGeometry(R_IN, 64).rotateX(-Math.PI / 2), darkMat)
    wellBottom.position.y = -2.4
    scene.add(wellBottom)
    const emitter = new THREE.Mesh(new THREE.CylinderGeometry(2.9, 3.6, 0.5, 32), darkMat)
    emitter.position.y = -2.15
    scene.add(emitter)
    const emitterRing = new THREE.Mesh(new THREE.TorusGeometry(2.95, 0.09, 6, 48), cyanMat)
    emitterRing.rotation.x = Math.PI / 2
    emitterRing.position.y = -1.86
    scene.add(emitterRing)
    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.8, 0.6, 16), trimMat)
    pedestal.position.y = -1.75
    scene.add(pedestal)
    // light beam column
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0x4fd8ff, transparent: true, opacity: 0.085, blending: THREE.AdditiveBlending,
      depthWrite: false, side: THREE.DoubleSide, fog: false
    })
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.8, 4.4, 20, 1, true), beamMat)
    beam.position.y = 0.2
    scene.add(beam)
    const beamCore = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.35, 4.2, 10), new THREE.MeshBasicMaterial({
      color: 0xbff4ff, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, fog: false
    }))
    beamCore.position.y = 0.2
    scene.add(beamCore)
    const beamGlow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexShared, color: 0x58d8ff, transparent: true, opacity: 0.16,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false
    }))
    beamGlow.position.set(0, 1.4, 0)
    beamGlow.scale.setScalar(4.6)
    scene.add(beamGlow)

    // holographic twin-planet orrery floating over the open atrium
    holoCore = new THREE.Group()
    holoCore.position.set(0, 1.95, 0)
    scene.add(holoCore)
    const addHolo = (mesh, parent = holoCore) => { parent.add(mesh); return mesh }

    const wireMat = (color, opacity = 0.8) => new THREE.MeshBasicMaterial({
      color, wireframe: true, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: false
    })
    const cWire = wireMat(0x2fc8f5, 0.5)
    const mWire = wireMat(0xf24cc0, 0.5)
    const aWire = wireMat(0xf0a038, 0.55)

    const bigSphere = addHolo(new THREE.Mesh(new THREE.SphereGeometry(0.72, 12, 8), cWire))
    bigSphere.castShadow = false
    const bigRing1 = addHolo(new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.012, 4, 48), mWire))
    bigRing1.rotation.x = 1.05
    const bigRing2 = addHolo(new THREE.Mesh(new THREE.TorusGeometry(1.42, 0.01, 4, 48), cWire))
    bigRing2.rotation.x = 0.55
    bigRing2.rotation.y = 0.8
    const moonSphere = addHolo(new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 6), aWire))
    moonSphere.position.set(1.55, 0.5, 0.25)
    const moonOrbit = addHolo(new THREE.Mesh(new THREE.TorusGeometry(1.68, 0.01, 4, 48), aWire))
    moonOrbit.rotation.x = 0.42
    moonOrbit.rotation.y = -0.4
    holoTiltRings.push(bigRing1, bigRing2, moonOrbit)
    // tiny station ring icon
    const ringIcon = addHolo(new THREE.Mesh(new THREE.TorusGeometry(2.3, 0.014, 4, 56), mWire))
    ringIcon.rotation.x = Math.PI / 2 + 0.12
    const ringIconCyan = addHolo(new THREE.Mesh(new THREE.TorusGeometry(2.55, 0.01, 4, 56), cWire))
    ringIconCyan.rotation.x = Math.PI / 2 - 0.2
    // scatter a few star points around the hologram
    const holoPts = []
    const rng = makeRng(4481)
    for (let i = 0; i < 26; i++) {
      const a = rng() * Math.PI * 2, r = 1.9 + rng() * 1.5, y = (rng() - 0.5) * 2.2
      holoPts.push(Math.cos(a) * r, y, Math.sin(a) * r)
    }
    const holoPtsGeo = new THREE.BufferGeometry()
    holoPtsGeo.setAttribute('position', new THREE.Float32BufferAttribute(holoPts, 3))
    const holoPointMat = new THREE.PointsMaterial({
      color: 0xbdf4ff, size: 0.055, transparent: true, opacity: 0.65,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false
    })
    addHolo(new THREE.Points(holoPtsGeo, holoPointMat))
    const holoGlow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexShared, color: 0x3fcfff, transparent: true, opacity: 0.08,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false
    }))
    holoGlow.scale.setScalar(4.0)
    addHolo(holoGlow)

    const holoLight = new THREE.PointLight(0x59d8ff, 13, 12, 2)
    holoLight.position.set(0, 1.7, 0)
    scene.add(holoLight)
    void cyanMat; void magMat; void amberMat
  }

  function buildConsoles() {
    const consoleTex = makeConsoleTexture()
    texAssets.push(consoleTex)
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x151f2c, roughness: 0.45, metalness: 0.6 })
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x29384c, roughness: 0.35, metalness: 0.72 })
    const tints = [0xaef4ff, 0xffd6a8, 0xd9b8ff]
    consoleAngles.forEach((angleDeg, idx) => {
      const p = polar(angleDeg, 5.45)
      const g = new THREE.Group()
      g.position.set(p.x, 0, p.z)
      g.rotation.y = Math.PI / 2 - angleDeg * Math.PI / 180
      const base = M(new THREE.BoxGeometry(0.78, 0.92, 0.46), darkMat)
      base.position.y = 0.46
      g.add(base)
      const foot = M(new THREE.BoxGeometry(0.95, 0.12, 0.58), trimMat)
      foot.position.y = 0.06
      g.add(foot)
      const screenFrame = M(new THREE.BoxGeometry(0.88, 0.66, 0.09), trimMat)
      screenFrame.position.set(0, 1.15, 0.16)
      screenFrame.rotation.x = -0.42
      g.add(screenFrame)
      const screen = new THREE.Mesh(
        new THREE.PlaneGeometry(0.76, 0.54),
        new THREE.MeshBasicMaterial({ map: consoleTex, color: tints[idx % tints.length], fog: false })
      )
      screen.position.set(0, 1.135, 0.212)
      screen.rotation.x = -0.42
      g.add(screen)
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.035, 0.03), new THREE.MeshBasicMaterial({
        color: idx === 0 ? 0x5fe8ff : idx === 1 ? 0xffb45a : 0xd08cff, fog: false
      }))
      strip.position.set(0, 0.78, 0.24)
      g.add(strip)
      scene.add(g)
    })
  }

  function buildTelescope() {
    const p = polar(TELESCOPE_ANGLE_DEG, 10.2)
    const g = new THREE.Group()
    g.position.set(p.x, 0, p.z)
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1c2636, roughness: 0.4, metalness: 0.65 })
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xd9e2ea, roughness: 0.35, metalness: 0.45 })
    const orangeMat = new THREE.MeshStandardMaterial({ color: 0xe07a3a, roughness: 0.45, metalness: 0.35, emissive: 0x341506, emissiveIntensity: 0.4 })
    const lensMat = new THREE.MeshStandardMaterial({ color: 0x7fe6ff, emissive: 0x2fb8e0, emissiveIntensity: 1.5, roughness: 0.15 })
    // tripod
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.4
      const leg = M(new THREE.CylinderGeometry(0.035, 0.05, 1.45, 6), darkMat)
      leg.position.set(Math.cos(a) * 0.38, 0.66, Math.sin(a) * 0.38)
      leg.rotation.z = Math.cos(a) * 0.22
      leg.rotation.x = -Math.sin(a) * 0.22
      g.add(leg)
    }
    const head = M(new THREE.CylinderGeometry(0.24, 0.3, 0.35, 12), darkMat)
    head.position.y = 1.38
    g.add(head)
    const yoke = M(new THREE.BoxGeometry(0.55, 0.22, 0.35), whiteMat)
    yoke.position.y = 1.62
    g.add(yoke)
    // tube aimed at the gas giant
    const aim = new THREE.Vector3().subVectors(GAS_POS, new THREE.Vector3(p.x, 1.9, p.z)).normalize()
    const tubeGroup = new THREE.Group()
    tubeGroup.position.set(0, 1.9, 0)
    tubeGroup.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), aim)
    const tube = M(new THREE.CylinderGeometry(0.26, 0.2, 1.85, 16), whiteMat)
    tubeGroup.add(tube)
    const band1 = M(new THREE.CylinderGeometry(0.275, 0.265, 0.24, 16), orangeMat)
    band1.position.y = 0.55
    tubeGroup.add(band1)
    const band2 = M(new THREE.CylinderGeometry(0.235, 0.225, 0.16, 16), darkMat)
    band2.position.y = -0.55
    tubeGroup.add(band2)
    const lens = M(new THREE.CylinderGeometry(0.21, 0.21, 0.04, 16), lensMat, false, false)
    lens.position.y = -0.93
    tubeGroup.add(lens)
    const hood = M(new THREE.CylinderGeometry(0.3, 0.27, 0.3, 16), darkMat)
    hood.position.y = 0.95
    tubeGroup.add(hood)
    g.add(tubeGroup)
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexShared, color: 0x7fe6ff, transparent: true, opacity: 0.35,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false
    }))
    glow.position.set(0, 1.9, 0)
    glow.scale.setScalar(1.6)
    g.add(glow)
    scene.add(g)
  }

  function buildBenches() {
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1d2a3a, roughness: 0.5, metalness: 0.45 })
    const cushionMat = new THREE.MeshStandardMaterial({ color: 0x2f4a66, roughness: 0.8, metalness: 0.1 })
    for (const [angleDeg, color] of [[115, 0x5fe8ff], [245, 0xffb35a]]) {
      const p = polar(angleDeg, 11.05)
      const g = new THREE.Group()
      g.position.set(p.x, 0, p.z)
      const a = angleDeg * Math.PI / 180
      // seat faces the center: local +Z faces inward
      g.rotation.y = -a + Math.PI / 2
      const seat = M(new THREE.BoxGeometry(2.0, 0.13, 0.52), cushionMat)
      seat.position.y = 0.55
      g.add(seat)
      const back = M(new THREE.BoxGeometry(2.0, 0.55, 0.09), darkMat)
      back.position.set(0, 0.86, 0.28)
      back.rotation.x = -0.16
      g.add(back)
      for (const x of [-0.78, 0.78]) {
        const leg = M(new THREE.BoxGeometry(0.12, 0.55, 0.5), darkMat)
        leg.position.set(x, 0.28, 0)
        g.add(leg)
      }
      const strip = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.035, 0.045), new THREE.MeshBasicMaterial({ color, fog: false }))
      strip.position.set(0, 0.46, -0.27)
      g.add(strip)
      scene.add(g)
    }
  }

  function buildCrates() {
    const p = polar(38, 10.35)
    const g = new THREE.Group()
    g.position.set(p.x, 0, p.z)
    g.rotation.y = 0.5
    const mats = [
      new THREE.MeshStandardMaterial({ color: 0x2a394e, roughness: 0.55, metalness: 0.45 }),
      new THREE.MeshStandardMaterial({ color: 0x8d6a3a, roughness: 0.6, metalness: 0.3 }),
      new THREE.MeshStandardMaterial({ color: 0x2d5a66, roughness: 0.58, metalness: 0.35 }),
      new THREE.MeshStandardMaterial({ color: 0x6c7480, roughness: 0.52, metalness: 0.5 })
    ]
    const defs = [
      { x: -0.35, z: 0.05, s: 1.0, y: 0.5, m: 0 },
      { x: 0.62, z: -0.22, s: 0.78, y: 0.39, m: 1 },
      { x: -0.05, z: -0.62, s: 0.75, y: 0.375, m: 2 },
      { x: -0.28, z: 0.08, s: 0.7, y: 1.35, m: 3 }
    ]
    for (const d of defs) {
      const box = M(new THREE.BoxGeometry(d.s, d.s, d.s), mats[d.m])
      box.position.set(d.x, d.y, d.z)
      box.rotation.y = d.m * 0.14
      g.add(box)
      const edge = new THREE.Mesh(new THREE.BoxGeometry(d.s * 0.8, 0.035, d.s * 0.82), new THREE.MeshBasicMaterial({
        color: d.m % 2 ? 0xffb35a : 0x5fe8ff, fog: false
      }))
      edge.position.set(d.x, d.y + d.s * 0.33, d.z)
      g.add(edge)
    }
    scene.add(g)
  }

  function buildDocking() {
    const aRad = DOCK_ANGLE_DEG * Math.PI / 180
    const dx = Math.cos(aRad), dz = Math.sin(aRad)
    const arm = new THREE.Group()
    arm.position.set(dx * 16.1, 0, dz * 16.1)
    arm.rotation.y = -aRad // local +X = radial outward, local +Z = tangent
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1a2433, roughness: 0.42, metalness: 0.68 })
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x3d5068, roughness: 0.35, metalness: 0.75 })
    const plateMat = new THREE.MeshStandardMaterial({ color: 0x263447, roughness: 0.55, metalness: 0.5 })
    const amberMat = new THREE.MeshBasicMaterial({ color: 0xffb35a, fog: false })
    const cyanMat = new THREE.MeshBasicMaterial({ color: 0x5fe8ff, fog: false })

    // beam & walkway plate
    const beam = M(new THREE.BoxGeometry(8.6, 0.42, 2.1), darkMat)
    beam.position.y = -0.55
    arm.add(beam)
    const plate = M(new THREE.BoxGeometry(8.1, 0.08, 1.5), plateMat)
    plate.position.y = -0.3
    arm.add(plate)
    for (const side of [-1, 1]) {
      const rail = M(new THREE.BoxGeometry(8.0, 0.06, 0.08), trimMat)
      rail.position.set(0, 0.22, side * 0.72)
      arm.add(rail)
      for (let i = -3; i <= 3; i++) {
        const post = M(new THREE.BoxGeometry(0.06, 0.58, 0.06), trimMat)
        post.position.set(i * 1.15, -0.02, side * 0.72)
        arm.add(post)
      }
      const strip = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.04, 0.045), cyanMat)
      strip.position.set(0, -0.25, side * 0.78)
      arm.add(strip)
    }
    // hazard edge strips
    for (const x of [-3.6, -1.2, 3.6]) {
      const haz = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.03, 1.46), amberMat)
      haz.position.set(x, -0.255, 0)
      arm.add(haz)
    }
    // truss diagonals underneath
    for (const x of [-3.2, -1.1, 1.1, 3.2]) {
      const strut = M(new THREE.BoxGeometry(0.14, 1.2, 0.14), trimMat)
      strut.position.set(x, -1.15, 0)
      strut.rotation.z = 0.55
      arm.add(strut)
    }
    // mooring clamps + guide lights
    for (const z of [-1.35, 1.35]) {
      const clamp = M(new THREE.BoxGeometry(0.42, 0.95, 0.36), trimMat)
      clamp.position.set(1.35, -0.1, z)
      arm.add(clamp)
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), amberMat)
      tip.position.set(1.35, 0.42, z)
      arm.add(tip)
    }
    for (const x of [-3.8, 3.9]) {
      const usual = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 6), amberMat)
      usual.position.set(x, -0.3, 0.78)
      arm.add(usual)
    }

    // docked star-skiff in side profile (tangent = local +Z)
    const kit = makeSkiffKit()
    dockedSkiff = makeSkiff(1.06, kit)
    dockedSkiff.group.position.set(1.3, 0.74, 0)
    dockedSkiff.group.rotation.y = -Math.PI / 2
    arm.add(dockedSkiff.group)
    const dockLight = new THREE.PointLight(0xffb069, 16, 12, 2)
    dockLight.position.set(1.6, 1.0, 1.8)
    arm.add(dockLight)
    scene.add(arm)
  }

  function buildGate() {
    const g = new THREE.Group()
    g.position.copy(GATE_POS)
    g.lookAt(0, 2, 0)
    scene.add(g)

    const dark = new THREE.MeshStandardMaterial({ color: 0x172231, roughness: 0.4, metalness: 0.72 })
    const mid = new THREE.MeshStandardMaterial({ color: 0x3b4d66, roughness: 0.34, metalness: 0.78 })
    const cyanE = new THREE.MeshStandardMaterial({ color: 0x0c2a38, emissive: 0x3fdfff, emissiveIntensity: 2.3, roughness: 0.3, metalness: 0.3 })
    const magE = new THREE.MeshStandardMaterial({ color: 0x2a0c38, emissive: 0xc45cff, emissiveIntensity: 1.9, roughness: 0.3, metalness: 0.3 })
    const amberE = new THREE.MeshStandardMaterial({ color: 0x2e1a06, emissive: 0xffb347, emissiveIntensity: 2.2, roughness: 0.3, metalness: 0.3 })

    // main outer ring
    const outer = new THREE.Mesh(new THREE.TorusGeometry(15, 1.1, 10, 76), dark)
    g.add(outer)
    const outerBand = new THREE.Mesh(new THREE.TorusGeometry(15, 1.28, 6, 76), mid)
    outerBand.scale.z = 0.55
    g.add(outerBand)

    // armor segments around the rim
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2
      const r = 15.7
      const seg = new THREE.Mesh(new THREE.BoxGeometry(2.75, 1.95, 1.45), i % 2 ? mid : dark)
      seg.position.set(Math.cos(a) * r, Math.sin(a) * r, 0)
      seg.rotation.z = a - Math.PI / 2
      g.add(seg)
      if (i % 4 === 0) {
        const strip = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.28, 1.55), i === 0 || i === 8 ? cyanE : amberE)
        strip.position.set(Math.cos(a) * (r - 1.05), Math.sin(a) * (r - 1.05), 0)
        strip.rotation.z = a - Math.PI / 2
        g.add(strip)
      }
    }
    // four stabilizer pylons
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i / 4) * Math.PI * 2
      const arm = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.85, 1.1), mid)
      arm.position.set(Math.cos(a) * 17.7, Math.sin(a) * 17.7, 0)
      arm.rotation.z = a - Math.PI / 2
      g.add(arm)
      const tipMat = i % 2 ? amberE : cyanE
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 8), tipMat)
      tip.position.set(Math.cos(a) * 20.4, Math.sin(a) * 20.4, 0)
      g.add(tip)
      gateBeacons.push({ mesh: tip, mat: tipMat, phase: i * 1.3 })
      const spike = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.14, 2.6, 6), dark)
      spike.position.set(Math.cos(a) * 21.4, Math.sin(a) * 21.4, 0)
      spike.rotation.z = a - Math.PI / 2
      g.add(spike)
    }

    // rotating inner accelerator rings
    gateInner = new THREE.Group()
    g.add(gateInner)
    const ringA = new THREE.Mesh(new THREE.TorusGeometry(10.3, 0.34, 8, 64), cyanE)
    gateInner.add(ringA)
    gateRingA = ringA
    const ringB = new THREE.Mesh(new THREE.TorusGeometry(8.15, 0.2, 8, 56), magE)
    gateInner.add(ringB)
    gateRingB = ringB
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2
      const vane = new THREE.Mesh(new THREE.BoxGeometry(0.42, 3.25, 0.55), i % 2 ? cyanE : mid)
      vane.position.set(Math.cos(a) * 12.0, Math.sin(a) * 12.0, 0)
      vane.rotation.z = a - Math.PI / 2
      gateInner.add(vane)
      const tip = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.6, 0.62), i % 2 ? amberE : cyanE)
      tip.position.set(Math.cos(a) * 13.55, Math.sin(a) * 13.55, 0)
      tip.rotation.z = a - Math.PI / 2
      gateInner.add(tip)
    }

    // portal event horizon disc
    gatePortalMat = new THREE.ShaderMaterial({
      vertexShader: GATE_VERT,
      fragmentShader: GATE_FRAG,
      uniforms: { uTime: { value: 0 } },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false
    })
    const portal = new THREE.Mesh(new THREE.CircleGeometry(9.0, 72), gatePortalMat)
    portal.position.z = -0.2
    portal.renderOrder = 3
    g.add(portal)

    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexShared, color: 0x5fdcff, transparent: true, opacity: 0.26,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false
    }))
    halo.position.z = -0.6
    halo.scale.setScalar(46)
    halo.renderOrder = 1
    g.add(halo)

    // a few outer marker lights
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 6), i % 3 === 0 ? amberE : (i % 3 === 1 ? cyanE : magE))
      dot.position.set(Math.cos(a) * 15.3, Math.sin(a) * 15.3, 1.05)
      g.add(dot)
    }
  }

  function buildShips() {
    const kit = makeSkiffKit()
    // 3 station patrol skiffs looping the deck at various altitudes
    const defs = [
      { radius: 34, height: 9.0, speed: 0.07, phase: 0.4, scale: 1.0, bank: 0.35 },
      { radius: 31, height: 7.6, speed: 0.085, phase: 2.6, scale: 0.82, bank: 0.32 },
      { radius: 40, height: 12.5, speed: -0.05, phase: 4.2, scale: 1.15, bank: -0.3 }
    ]
    for (const cfg of defs) {
      const sk = makeSkiff(cfg.scale, kit)
      sk.group.rotation.order = 'YXZ'
      scene.add(sk.group)
      flyers.push({ ...sk, ...cfg })
    }

    // freighter looping around the jump gate
    freighter = makeFreighter(kit)
    freighter.group.rotation.order = 'YXZ'
    scene.add(freighter.group)

    // small hovering service drones around the concourse
    const droneMat = new THREE.MeshStandardMaterial({ color: 0x8b9aa8, roughness: 0.35, metalness: 0.7 })
    const droneDefs = [
      { radius: 14.2, height: 2.7, speed: 0.3, phase: 0.6, color: 0x5fe8ff },
      { radius: 15.8, height: 3.4, speed: -0.22, phase: 2.4, color: 0xffb35a },
      { radius: 13.4, height: 2.1, speed: 0.36, phase: 4.5, color: 0xff7ad8 }
    ]
    for (const cfg of droneDefs) {
      const g = new THREE.Group()
      const body = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), droneMat)
      body.scale.set(1.4, 0.7, 1.4)
      g.add(body)
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.022, 4, 16), droneMat)
      ring.rotation.x = Math.PI / 2
      g.add(ring)
      const eyeMat = new THREE.MeshBasicMaterial({ color: cfg.color, fog: false })
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), eyeMat)
      eye.position.set(0.16, 0, 0)
      g.add(eye)
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTexShared, color: cfg.color, transparent: true, opacity: 0.55,
        blending: THREE.AdditiveBlending, depthWrite: false, fog: false
      }))
      halo.scale.setScalar(0.85)
      g.add(halo)
      scene.add(g)
      drones.push({ group: g, ...cfg })
    }
  }

  function buildAsteroidBelt() {
    const rng = makeRng(7127)
    const N = 118
    const geo = new THREE.IcosahedronGeometry(1, 0)
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff, roughness: 0.94, metalness: 0.05, flatShading: true, emissive: 0x080810, emissiveIntensity: 0.35
    })
    const mesh = new THREE.InstancedMesh(geo, mat, N)
    const dummy = new THREE.Object3D()
    const cObj = new THREE.Color()
    const palette = [0x8b7767, 0x6d6e7c, 0x7d6a74, 0x8a7b5c, 0x5f6878, 0x9a8d80]
    for (let i = 0; i < N; i++) {
      const a = rng() * Math.PI * 2
      const r = 23 + Math.pow(rng(), 1.4) * 36
      const y = (rng() - 0.5) * 6.2 * (r / 50)
      dummy.position.set(Math.cos(a) * r, y, Math.sin(a) * r)
      dummy.rotation.set(rng() * 6.28, rng() * 6.28, rng() * 6.28)
      const sc = 0.16 + Math.pow(rng(), 2.2) * 1.05
      dummy.scale.set(sc * (0.75 + rng() * 0.5), sc * (0.55 + rng() * 0.5), sc * (0.75 + rng() * 0.5))
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)
      cObj.setHex(palette[Math.floor(rng() * palette.length)])
      cObj.offsetHSL(0, 0, (rng() - 0.5) * 0.12)
      mesh.setColorAt(i, cObj)
    }
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    mesh.frustumCulled = false
    const beltGroup = new THREE.Group()
    beltGroup.rotation.set(0.1, 0, -0.06)
    beltGroup.add(mesh)
    scene.add(beltGroup)
    beltGroup.userData.mesh = mesh
    scene.userData.beltGroup = beltGroup
  }

  function buildCommsTower() {
    const angle = 250
    const aRad = angle * Math.PI / 180
    const p = polar(angle, 13.7)
    const dark = new THREE.MeshStandardMaterial({ color: 0x1b2636, roughness: 0.4, metalness: 0.7 })
    const trim = new THREE.MeshStandardMaterial({ color: 0x41546c, roughness: 0.35, metalness: 0.75 })
    const white = new THREE.MeshStandardMaterial({ color: 0xd7e1ea, roughness: 0.4, metalness: 0.45, side: THREE.DoubleSide })
    const redMat = new THREE.MeshStandardMaterial({ color: 0xff5040, emissive: 0xff2a18, emissiveIntensity: 2.6, roughness: 0.3 })

    // outrigger beam + brace from the rim
    const mid = polar(angle, 12.75)
    const beam = M(new THREE.BoxGeometry(2.5, 0.24, 0.34), dark)
    beam.position.set(mid.x, -0.55, mid.z)
    beam.rotation.y = -aRad
    scene.add(beam)
    const bp = polar(angle, 12.55)
    const brace = M(new THREE.BoxGeometry(0.16, 1.25, 0.16), trim)
    brace.position.set(bp.x, -0.15, bp.z)
    brace.rotation.y = -aRad
    brace.rotation.z = 0.55
    scene.add(brace)

    const g = new THREE.Group()
    g.position.set(p.x, -0.62, p.z)
    g.rotation.y = -aRad
    const mast = M(new THREE.CylinderGeometry(0.07, 0.16, 5.2, 6), dark)
    mast.position.y = 2.6
    g.add(mast)
    for (const [y, w] of [[1.2, 0.9], [2.4, 0.7], [3.6, 0.5]]) {
      const cross = M(new THREE.BoxGeometry(0.06, 0.06, w), trim)
      cross.position.y = y
      g.add(cross)
    }
    const dish = M(new THREE.SphereGeometry(1.15, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), white)
    dish.scale.y = 0.42
    dish.position.set(0, 4.25, 0.1)
    dish.rotation.x = -1.05
    dish.rotation.z = 0.25
    g.add(dish)
    const feed = M(new THREE.CylinderGeometry(0.04, 0.04, 1.05, 5), trim)
    feed.position.set(0, 4.62, 0.55)
    feed.rotation.x = -0.95
    g.add(feed)
    const tip = M(new THREE.CylinderGeometry(0.05, 0.11, 2.1, 6), dark)
    tip.position.y = 5.85
    g.add(tip)
    const beacon = M(new THREE.SphereGeometry(0.14, 10, 8), redMat, false, false)
    beacon.position.y = 6.95
    g.add(beacon)
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexShared, color: 0xff4a34, transparent: true, opacity: 0.5,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false
    }))
    halo.position.y = 6.95
    halo.scale.setScalar(2.2)
    g.add(halo)
    scene.add(g)
    commBeacon = { mat: redMat, halo }
  }

  function buildLighting() {
    scene.add(new THREE.AmbientLight(0x282440, 0.6))
    scene.add(new THREE.HemisphereLight(0x809fe0, 0x231432, 0.7))
    const sunLight = new THREE.DirectionalLight(0xfff0dc, 2.2)
    sunLight.position.copy(SUN_DIR).multiplyScalar(95)
    sunLight.castShadow = true
    sunLight.shadow.mapSize.set(1024, 1024)
    sunLight.shadow.camera.left = -16
    sunLight.shadow.camera.right = 16
    sunLight.shadow.camera.top = 16
    sunLight.shadow.camera.bottom = -16
    sunLight.shadow.camera.near = 10
    sunLight.shadow.camera.far = 180
    sunLight.shadow.bias = -0.0005
    sunLight.shadow.normalBias = 0.035
    scene.add(sunLight)
    scene.add(sunLight.target)
    const fill = new THREE.DirectionalLight(0x6b78ff, 0.45)
    fill.position.set(-40, 28, -55)
    scene.add(fill)
  }

  // ---------- animation ----------

  function updateSpaceLife(elapsed) {
    if (skyStarsMat) skyStarsMat.uniforms.uTime.value = elapsed
    if (gatePortalMat) gatePortalMat.uniforms.uTime.value = elapsed
    if (gateInner) gateInner.rotation.z = elapsed * 0.24
    if (gateRingA) gateRingA.rotation.z = -elapsed * 0.15
    if (gateRingB) gateRingB.rotation.z = elapsed * 0.4
    for (const b of gateBeacons) {
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 2.2 + b.phase)
      b.mat.emissiveIntensity = 0.6 + pulse * 2.4
    }
    if (commBeacon) {
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 1.9 + 0.6)
      commBeacon.mat.emissiveIntensity = 0.8 + pulse * 2.6
      commBeacon.halo.material.opacity = 0.16 + pulse * 0.5
    }
    if (holoCore) {
      holoCore.rotation.y = elapsed * 0.28
      holoCore.position.y = 1.95 + Math.sin(elapsed * 0.8) * 0.06
    }
    for (let i = 0; i < holoTiltRings.length; i++) {
      const r = holoTiltRings[i]
      r.rotation.z = Math.sin(elapsed * (0.35 + i * 0.1) + i) * 0.15
    }
    if (gasRings) {
      gasRings.rotation.y += 0.0003
    }
    if (dockedSkiff) {
      dockedSkiff.group.position.y = 0.74 + Math.sin(elapsed * 0.9) * 0.015
    }
    // flyers
    for (const f of flyers) {
      const a = f.phase + elapsed * f.speed
      const dirSign = f.speed >= 0 ? 1 : -1
      const x = Math.cos(a) * f.radius
      const z = Math.sin(a) * f.radius
      const y = f.height + Math.sin(elapsed * 0.55 + f.phase) * 1.1
      const vx = -Math.sin(a) * dirSign
      const vz = Math.cos(a) * dirSign
      f.group.position.set(x, y, z)
      f.group.rotation.y = Math.atan2(-vz, vx)
      f.group.rotation.x = f.bank
      f.group.rotation.z = Math.sin(elapsed * 0.8 + f.phase) * 0.08
    }
    // freighter loops around the gate
    if (freighter) {
      const a = 1.4 + elapsed * 0.06
      const rx = 25, rz = 21
      const x = GATE_POS.x + Math.cos(a) * rx
      const z = GATE_POS.z + Math.sin(a) * rz
      const y = GATE_POS.y + 1.5 + Math.sin(a * 2 + 0.5) * 2.6
      const vx = -Math.sin(a) * rx
      const vz = Math.cos(a) * rz
      freighter.group.position.set(x, y, z)
      freighter.group.rotation.y = Math.atan2(-vz, vx)
      freighter.group.rotation.x = 0.18
      freighter.group.rotation.z = Math.sin(a + 0.4) * 0.12
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 3.6)
      freighter.beacon.scale.setScalar(0.8 + pulse * 0.6)
    }
    // service drones
    for (const d of drones) {
      const a = d.phase + elapsed * d.speed
      const x = Math.cos(a) * d.radius
      const z = Math.sin(a) * d.radius
      const y = d.height + Math.sin(elapsed * 1.4 + d.phase) * 0.22
      d.group.position.set(x, y, z)
      d.group.rotation.y = -a
      d.group.rotation.z = Math.sin(elapsed * 2.1 + d.phase) * 0.15
    }
    const belt = scene.userData.beltGroup
    if (belt) belt.rotation.y = elapsed * 0.008
  }

  // ---------- init / dispose ----------

  function init() {
    if (!containerRef.value) return
    disposed = false
    const container = containerRef.value
    const width = container.clientWidth
    const height = container.clientHeight
    const dpr = Math.min(window.devicePixelRatio, 2)

    renderer = new THREE.WebGLRenderer({ antialias: true })
    renderer.setSize(width, height)
    renderer.setPixelRatio(dpr)
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.05
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFShadowMap
    container.appendChild(renderer.domElement)

    scene = new THREE.Scene()
    scene.background = new THREE.Color(0x02030c)
    camera = new THREE.PerspectiveCamera(width / height < 1 ? 68 : 58, width / height, 0.1, 1300)
    camera.rotation.order = 'YXZ'

    composer = new EffectComposer(renderer)
    composer.setPixelRatio(dpr)
    composer.setSize(width, height)
    composer.addPass(new RenderPass(scene, camera))
    bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.36, 0.55, 0.86)
    composer.addPass(bloomPass)
    composer.addPass(new OutputPass())

    glowTexShared = makeRadialTexture(64, [
      [0, 'rgba(255,255,255,1)'],
      [0.3, 'rgba(255,255,255,0.55)'],
      [0.65, 'rgba(255,255,255,0.16)'],
      [1, 'rgba(255,255,255,0)']
    ])
    texAssets.push(glowTexShared)

    // spawn / debug ?pos=x,z,yawDeg
    let spawnKey = 'arrival'
    let spawnX = SPOTS.arrival.x
    let spawnZ = SPOTS.arrival.z
    let spawnYaw = SPOTS.arrival.yaw
    let spawnPitch = SPOTS.arrival.pitch
    if (typeof window !== 'undefined') {
      const m = new URLSearchParams(window.location.search).get('pos')
      if (m) {
        const p = m.split(',').map(Number)
        if (p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1])) {
          spawnX = p[0]; spawnZ = p[1]
          if (p.length >= 3 && Number.isFinite(p[2])) spawnYaw = p[2]
          spawnPitch = p.length >= 4 && Number.isFinite(p[3]) ? p[3] : 0.08
          spawnKey = 'free'
        }
      }
    }
    spotKey.value = spawnKey
    ctrl.pos.set(spawnX, DECK_Y, spawnZ)
    ctrl.yaw = spawnYaw * Math.PI / 180
    ctrl.pitch = spawnPitch
    camera.position.set(ctrl.pos.x, DECK_Y + EYE, ctrl.pos.z)
    camera.rotation.set(ctrl.pitch, ctrl.yaw, 0)

    setupInput(renderer.domElement)
    buildLighting()
    buildSky()
    buildPlanets()
    buildStation()
    buildCore()
    buildConsoles()
    buildTelescope()
    buildBenches()
    buildCrates()
    buildDocking()
    buildGate()
    buildCommsTower()
    buildShips()
    buildAsteroidBelt()

    let CLOCK_DELTA = 0.016
    const clock = { last: performance.now() }

    function animate() {
      if (disposed) return
      frame = requestAnimationFrame(animate)
      const now = performance.now()
      CLOCK_DELTA = Math.min((now - clock.last) / 1000, 0.05)
      clock.last = now
      const elapsed = clock.last / 1000
      updateController(CLOCK_DELTA)
      updateSpaceLife(elapsed)
      composer.render()
    }
    animate()

    const onResize = () => {
      const w = container.clientWidth
      const h = container.clientHeight
      const curDpr = Math.min(window.devicePixelRatio, 2)
      camera.aspect = w / h
      camera.fov = camera.aspect < 1 ? 68 : 58
      camera.updateProjectionMatrix()
      renderer.setPixelRatio(curDpr)
      renderer.setSize(w, h)
      composer.setPixelRatio(curDpr)
      composer.setSize(w, h)
      if (skyStarsMat) skyStarsMat.uniforms.uPixelRatio.value = curDpr
    }
    window.addEventListener('resize', onResize)

    dispose.onCleanup = () => {
      window.removeEventListener('resize', onResize)
      cleanupInput?.()
      cleanupInput = null
      for (const t of spotTimers) clearTimeout(t)
      spotTimers = []
    }
  }

  function dispose() {
    disposed = true
    cancelAnimationFrame(frame)
    dispose.onCleanup?.()
    dispose.onCleanup = null
    spotOnRef = null
    if (!scene) return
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
    flyers.length = 0
    drones.length = 0
    gateBeacons.length = 0
    holoTiltRings = []
    planetAtmoMats = []
    skyStarsMat = gatePortalMat = gateInner = gateRingA = gateRingB = null
    holoCore = gasRings = dockedSkiff = freighter = starPoints = skySphere = null
    commBeacon = null
    delete scene.userData.beltGroup
    dockedGlowMats = []
    renderer?.dispose()
    renderer = scene = camera = null
  }

  function spotOn(key) {
    spotOnRef?.(key)
  }

  return { init, dispose, spotOn, spotKey, spotFade }
}
