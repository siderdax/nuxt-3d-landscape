import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { Reflector } from 'three/addons/objects/Reflector.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { makeLoft } from '../models/loft'

// ---------- constants ----------

const WATER_Y = 0
const EYE = 1.68
const MOVE_SPEED = 6.4 // always-on run speed (no walk/sprint toggle)
const RADIUS = 0.4
const WALK_MIN_X = -40
const WALK_MAX_X = 43
const WALK_MIN_Z = -14
const WALK_MAX_Z = 45

const MOON_DIR = new THREE.Vector3(-0.28, 0.3, -0.91).normalize()
const MOON_POS = MOON_DIR.clone().multiplyScalar(230)

const CAMP_PADS = [
  { name: 'cabin', x: 29.0, z: 14.0, r: 4.4, blend: 5.5, h: 1.72, or: 3.7 },
  { name: 'dome', x: 36.4, z: 19.6, r: 4.7, blend: 5.5, h: 1.78, or: 4.4 },
  { name: 'igloo', x: 25.2, z: 25.8, r: 2.9, blend: 4.5, h: 1.70, or: 2.7 },
  { name: 'tent', x: 31.6, z: 23.6, r: 2.1, blend: 3.2, h: 1.70, or: 2.2 },
  { name: 'fire', x: 27.4, z: 20.2, r: 1.8, blend: 3.2, h: 1.68, or: 1.7 },
  { name: 'snowmobile', x: 22.4, z: 9.4, r: 2.1, blend: 3.2, h: 1.68, or: 2.0 },
  { name: 'mast', x: 39.4, z: 9.0, r: 1.3, blend: 3.0, h: 1.74, or: 1.1 }
]
const PADS = Object.fromEntries(CAMP_PADS.map((p) => [p.name, p]))

// ---------- terrain ----------

function sstep(a, b, x) {
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

function fjordCenterX(z) {
  return Math.sin(z * 0.055) * 3.0 + Math.sin(z * 0.021 + 1.2) * 1.6
}

function fjordHalfWidth(z) {
  return 5.2 + Math.sin(z * 0.08 + 0.5) * 1.05 + sstep(18, 58, z) * 2.3
}

function fjordMask(x, z) {
  const cx = fjordCenterX(z)
  const dx = x - cx
  const hw = fjordHalfWidth(z)
  const edge = hw + 0.45 + Math.sin(z * 0.31 + dx * 0.4) * 0.16
  const t = sstep(edge, edge + 2.4, Math.abs(dx))
  return { dx, t, cx, hw }
}

function getHeight(x, z) {
  const { dx, t } = fjordMask(x, z)
  let land
  if (dx >= 0) {
    land = 1.66 + 0.32 * Math.sin(x * 0.17 + 0.4) * Math.cos(z * 0.13 - 0.5)
    land += sstep(31, 58, x) * (5.2 + 2.2 * Math.sin(z * 0.09 + 1.0))
    land += (1 - sstep(-44, -30, z)) * 1.4 * sstep(10, 30, dx)
  } else {
    land = 1.78 + 0.45 * Math.sin(x * 0.14 + z * 0.11) * Math.cos(z * 0.08)
    land += sstep(18, 52, -x) * (7.5 + 2.4 * Math.sin(z * 0.07 + 0.5))
  }
  land += 0.1 * Math.sin(x * 0.6 + z * 0.45) * Math.cos(z * 0.33)
  land += sstep(-52, -78, z) * 4.0 + sstep(64, 92, z) * 3.5
  for (const p of CAMP_PADS) {
    const w = 1 - sstep(p.r, p.r + p.blend, Math.hypot(x - p.x, z - p.z))
    land += (p.h - land) * w
  }
  const bed = -2.8 + 0.45 * Math.sin(z * 0.19 + x * 0.28)
  return bed + (land - bed) * t
}

function eastBankX(z, margin) {
  return fjordCenterX(z) + fjordHalfWidth(z) + margin
}

function yawToward(x, z, tx, tz) {
  return Math.atan2(-(tx - x), -(tz - z)) * 180 / Math.PI
}

function defineSpot(x, z, tx, tz, pitch) {
  return { x, z, yaw: yawToward(x, z, tx, tz), pitch }
}

const SEAL_FLOE = { x: fjordCenterX(17.2) + 1.9, z: 17.2 }

// photo spots (teleport + fade veil; WASD walking still works from any spot)
const SPOTS = {
  overlook: defineSpot(eastBankX(27, 3.6), 27, fjordCenterX(-43) - 0.8, -45, 0.05),
  camp: defineSpot(21.8, 23.6, 31.6, 17.4, 0.1),
  fjord: defineSpot(eastBankX(21, 3.2), 21, fjordCenterX(-43) - 0.8, -45, 0.03),
  glacier: defineSpot(eastBankX(-8, 3.0), -8, fjordCenterX(-43), -45, 0.16),
  seals: defineSpot(eastBankX(17.2, 3.5), 17.2, SEAL_FLOE.x, SEAL_FLOE.z, -0.16),
  orca: defineSpot(eastBankX(36, 3.8), 36, fjordCenterX(28) - 1.5, 28, -0.08)
}

const GLACIER_CX = fjordCenterX(-43)

// ---------- helpers ----------

function makeRng(seed) {
  let s = seed % 2147483647
  if (s <= 0) s += 2147483646
  return () => (s = (s * 16807) % 2147483647) / 2147483647
}

function makeRadialTexture(size, stops) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  for (const [offset, color] of stops) g.addColorStop(offset, color)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

function makeSnowTexture() {
  const S = 256
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#e6f1fb'
  ctx.fillRect(0, 0, S, S)
  const rng = makeRng(8123)
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = rng() < 0.5 ? 'rgba(255,255,255,0.18)' : 'rgba(150,180,210,0.12)'
    ctx.fillRect(rng() * S, rng() * S, 1 + rng() * 2, 1 + rng() * 1.5)
  }
  for (let i = 0; i < 28; i++) {
    const y = rng() * S
    ctx.strokeStyle = `rgba(255,255,255,${0.06 + rng() * 0.08})`
    ctx.lineWidth = 1 + rng() * 1.5
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.bezierCurveTo(S * 0.3, y + 8, S * 0.65, y - 7, S, y + 2)
    ctx.stroke()
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(24, 24)
  tex.anisotropy = 8
  return tex
}

function makePackIceTexture() {
  const S = 256
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#d3e6f3'
  ctx.fillRect(0, 0, S, S)
  const rng = makeRng(3317)
  for (let i = 0; i < 70; i++) {
    ctx.fillStyle = rng() < 0.5 ? 'rgba(255,255,255,0.25)' : 'rgba(120,160,196,0.16)'
    const r = 6 + rng() * 24
    ctx.beginPath()
    ctx.ellipse(rng() * S, rng() * S, r, r * (0.4 + rng() * 0.5), rng() * 3, 0, Math.PI * 2)
    ctx.fill()
  }
  // cracks / fissures
  ctx.lineWidth = 1.2
  for (let i = 0; i < 16; i++) {
    ctx.strokeStyle = `rgba(72,116,156,${0.18 + rng() * 0.2})`
    let x = rng() * S
    let y = rng() * S
    ctx.beginPath()
    ctx.moveTo(x, y)
    for (let j = 0; j < 4; j++) {
      x += (rng() - 0.5) * 42
      y += (rng() - 0.3) * 34
      ctx.lineTo(x, y)
    }
    ctx.stroke()
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.anisotropy = 8
  return tex
}

function makePlankTexture() {
  const W = 128, H = 128
  const c = document.createElement('canvas')
  c.width = W; c.height = H
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#6b3f28'
  ctx.fillRect(0, 0, W, H)
  const rng = makeRng(7712)
  for (let y = 0; y < H; y += 21) {
    ctx.fillStyle = `rgba(40,20,10,${0.35 + rng() * 0.15})`
    ctx.fillRect(0, y, W, 2)
    ctx.fillStyle = `rgba(150,92,54,${0.12 + rng() * 0.1})`
    ctx.fillRect(0, y + 3, W, 2)
  }
  for (let i = 0; i < 120; i++) {
    ctx.fillStyle = `rgba(32,16,8,${0.06 + rng() * 0.1})`
    ctx.fillRect(rng() * W, rng() * H, 2 + rng() * 14, 1)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(2, 2)
  tex.anisotropy = 4
  return tex
}

function makePortalTexture() {
  return makeRadialTexture(128, [
    [0, 'rgba(220,250,255,1)'],
    [0.28, 'rgba(110,222,255,0.85)'],
    [0.62, 'rgba(40,130,230,0.4)'],
    [1, 'rgba(10,60,150,0)']
  ])
}

function makeMoonTexture() {
  const S = 128
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')
  ctx.clearRect(0, 0, S, S)
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S * 0.46)
  g.addColorStop(0, 'rgba(248,252,255,1)')
  g.addColorStop(0.72, 'rgba(224,238,255,0.94)')
  g.addColorStop(0.9, 'rgba(188,214,244,0.7)')
  g.addColorStop(1, 'rgba(170,196,236,0)')
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(S / 2, S / 2, S * 0.46, 0, Math.PI * 2)
  ctx.fill()
  const rng = makeRng(191)
  for (let i = 0; i < 7; i++) {
    const a = rng() * Math.PI * 2
    const r = rng() * S * 0.25
    const cr = 3 + rng() * 8
    ctx.fillStyle = `rgba(156,180,212,${0.18 + rng() * 0.16})`
    ctx.beginPath()
    ctx.arc(S / 2 + Math.cos(a) * r, S / 2 + Math.sin(a) * r, cr, 0, Math.PI * 2)
    ctx.fill()
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

function makeFlakeTexture() {
  return makeRadialTexture(32, [
    [0, 'rgba(235,246,255,1)'],
    [0.4, 'rgba(210,232,255,0.55)'],
    [1, 'rgba(190,220,255,0)']
  ])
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
    vec2 d = vec2(0.9, 0.3); float f = 0.17; float sp = 1.0; float amp = 0.13;
    float p = dot(pos.xz, d) * f + uTime * sp;
    h += amp * sin(p); dhx += amp * f * d.x * cos(p); dhz += amp * f * d.y * cos(p);
  }
  {
    vec2 d = vec2(0.35, 0.94); float f = 0.3; float sp = 1.45; float amp = 0.075;
    float p = dot(pos.xz, d) * f - uTime * sp;
    h += amp * sin(p); dhx += amp * f * d.x * cos(p); dhz += amp * f * d.y * cos(p);
  }
  {
    vec2 d = vec2(0.75, -0.66); float f = 0.56; float sp = 2.0; float amp = 0.038;
    float p = dot(pos.xz, d) * f + uTime * sp;
    h += amp * sin(p); dhx += amp * f * d.x * cos(p); dhz += amp * f * d.y * cos(p);
  }
  {
    vec2 d = vec2(-0.42, 0.91); float f = 1.02; float sp = 2.8; float amp = 0.016;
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
uniform float uTime;
uniform vec3 uDeep;
uniform vec3 uMoonDir;
uniform vec3 uAuroraColor;
varying vec3 vWorldPos;
varying vec3 vNormalW;
void main() {
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 N = normalize(vNormalW);
  float facing = clamp(abs(dot(N, V)), 0.0, 1.0);
  float fres = pow(1.0 - facing, 2.8);
  vec3 col = mix(uDeep, vec3(0.03, 0.09, 0.12), fres * 0.8);
  // moon glitter
  vec3 R = reflect(-normalize(uMoonDir), N);
  float rv = max(dot(R, V), 0.0);
  col += vec3(0.72, 0.86, 1.0) * (pow(rv, 220.0) * 0.55 + pow(rv, 28.0) * 0.045);
  // faint aurora sheen on wave crests
  float crest = smoothstep(0.55, 1.0, N.y) * smoothstep(0.4, 1.0, fres);
  col += uAuroraColor * crest * 0.12;
  // thin overlay at grazing angles so the planar Reflector beneath reads as sky/ice reflection
  float alpha = mix(0.64, 0.36, fres);
  gl_FragColor = vec4(col, alpha);
}
`

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const SKY_FRAG = /* glsl */ `
uniform float uTime;
uniform vec3 uMoonDir;
varying vec3 vDir;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

void main() {
  vec3 d = normalize(vDir);
  float elev = d.y;
  // polar night gradient
  vec3 horizon = vec3(0.02, 0.064, 0.084);
  vec3 zenith = vec3(0.004, 0.012, 0.03);
  vec3 col = mix(horizon, zenith, smoothstep(-0.02, 0.62, elev));
  // faint teal glow near the horizon
  col += vec3(0.008, 0.042, 0.038) * pow(1.0 - clamp(elev, 0.0, 1.0), 4.0);
  // moon haze
  float md = max(dot(d, normalize(uMoonDir)), 0.0);
  col += vec3(0.13, 0.18, 0.25) * pow(md, 26.0) * 0.38;

  // stars (azimuth / elevation grid)
  vec2 sph = vec2(atan(d.z, d.x), asin(clamp(d.y, -1.0, 1.0)));
  vec2 sg = sph * vec2(42.0, 52.0);
  vec2 sid = floor(sg);
  vec2 sf = fract(sg) - 0.5;
  float rnd = hash21(sid);
  float rnd2 = hash21(sid + 17.1);
  vec2 off = (vec2(rnd2, hash21(sid + 5.3)) - 0.5) * 0.55;
  float tw = 0.62 + 0.38 * sin(uTime * (0.5 + rnd2 * 1.6) + rnd * 43.0);
  float star = smoothstep(0.085 + rnd2 * 0.06, 0.0, length(sf - off)) * step(0.7, rnd);
  col += vec3(0.72, 0.86, 1.0) * star * tw * (0.55 + (rnd - 0.7) * 3.4) * smoothstep(0.0, 0.14, elev);

  // aurora curtains (analytic ribbons, cheap and smooth)
  if (d.y > 0.005) {
    float az = atan(d.x, -d.z); // 0 = due north (-z)
    float curve1 = 0.22 + 0.32 * sin(az * 2.1 + uTime * 0.07) + 0.08 * sin(az * 4.7 - uTime * 0.05);
    float band1 = exp(-pow((az - curve1) / 0.3, 2.0));
    float band2 = exp(-pow((az + 0.78 + 0.22 * sin(az * 3.1 + 1.7 - uTime * 0.06)) / 0.24, 2.0));
    float band3 = exp(-pow((az - 1.02 + 0.2 * sin(az * 2.5 + 0.4 + uTime * 0.05)) / 0.2, 2.0));
    float heightMask = smoothstep(0.05, 0.25, elev) * (1.0 - smoothstep(0.55, 0.92, elev));
    float rays = 0.56 + 0.3 * sin(az * 42.0 + uTime * 0.26 + elev * 4.0) + 0.14 * sin(az * 86.0 - uTime * 0.34 + elev * 6.0);
    rays = pow(max(rays, 0.0), 1.8);
    float shimmer = 0.82 + 0.18 * sin(uTime * 0.3 + az * 8.0 + elev * 4.0);
    float curtain = (band1 * 0.95 + band2 * 0.6 + band3 * 0.42) * heightMask * shimmer;
    vec3 acol = mix(vec3(0.06, 0.95, 0.58), vec3(0.22, 0.55, 0.95), smoothstep(0.1, 0.42, elev));
    acol = mix(acol, vec3(0.72, 0.3, 0.92), smoothstep(0.42, 0.82, elev) * 0.5);
    col += acol * curtain * (0.5 + 0.5 * rays) * 1.05;
  }
  gl_FragColor = vec4(col, 1.0);
}
`

// ---------- animals ----------

function makeSealMesh() {
  const group = new THREE.Group()
  const fur = new THREE.MeshStandardMaterial({ color: 0x5c646b, roughness: 0.58, metalness: 0.03 })
  const dark = new THREE.MeshStandardMaterial({ color: 0x15181b, roughness: 0.3 })
  const body = new THREE.Mesh(makeLoft([
    { x: -0.95, cy: 0.02, ry: 0.07, rz: 0.1 },
    { x: -0.62, cy: 0.08, ry: 0.26, rz: 0.32 },
    { x: -0.18, cy: 0.12, ry: 0.36, rz: 0.4 },
    { x: 0.28, cy: 0.17, ry: 0.3, rz: 0.32 },
    { x: 0.58, cy: 0.27, ry: 0.2, rz: 0.2 },
    { x: 0.78, cy: 0.44, ry: 0.21, rz: 0.2 },
    { x: 0.96, cy: 0.46, ry: 0.15, rz: 0.15 },
    { x: 1.12, cy: 0.42, ry: 0.07, rz: 0.09 }
  ], 14), fur)
  body.castShadow = true
  group.add(body)
  for (const side of [1, -1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), dark)
    eye.position.set(0.92, 0.53, side * 0.14)
    group.add(eye)
    const flipper = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.55, 5), fur)
    flipper.scale.set(1, 0.35, 1)
    flipper.rotation.z = 1.25
    flipper.rotation.y = side * 0.5
    flipper.position.set(0.42, 0.05, side * 0.34)
    group.add(flipper)
    const rear = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.5, 5), fur)
    rear.scale.set(1, 0.28, 1)
    rear.rotation.z = -0.4
    rear.rotation.y = side * 0.55
    rear.position.set(-0.95, 0.03, side * 0.22)
    group.add(rear)
  }
  return { group }
}

function makeOrcaMesh() {
  const group = new THREE.Group()
  const black = new THREE.MeshStandardMaterial({ color: 0x0d1117, roughness: 0.28, metalness: 0.08 })
  const white = new THREE.MeshStandardMaterial({ color: 0xe9f0f4, roughness: 0.45 })
  const body = new THREE.Mesh(makeLoft([
    { x: -3.5, cy: 0.0, ry: 0.05, rz: 0.06 },
    { x: -3.0, cy: 0.0, ry: 0.16, rz: 0.12 },
    { x: -2.2, cy: 0.02, ry: 0.42, rz: 0.34 },
    { x: -1.2, cy: 0.04, ry: 0.7, rz: 0.52 },
    { x: 0.0, cy: 0.06, ry: 0.82, rz: 0.6 },
    { x: 1.2, cy: 0.05, ry: 0.74, rz: 0.56 },
    { x: 2.2, cy: 0.02, ry: 0.58, rz: 0.5 },
    { x: 3.0, cy: -0.02, ry: 0.34, rz: 0.38 },
    { x: 3.55, cy: -0.05, ry: 0.16, rz: 0.24 }
  ], 16), black)
  body.castShadow = true
  group.add(body)
  // white belly patch + eye patches (small accents)
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 8), white)
  belly.scale.set(3.4, 0.22, 0.55)
  belly.position.set(1.0, -0.44, 0)
  group.add(belly)
  for (const side of [1, -1]) {
    const patch = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), white)
    patch.scale.set(1.5, 0.55, 0.18)
    patch.position.set(2.25, 0.22, side * 0.44)
    patch.rotation.y = side * 0.25
    group.add(patch)
  }
  // tall dorsal fin
  const finShape = new THREE.Shape()
  finShape.moveTo(-0.55, 0)
  finShape.quadraticCurveTo(-0.1, 1.7, 0.42, 1.5)
  finShape.quadraticCurveTo(0.25, 0.55, 0.5, 0)
  finShape.closePath()
  const finGeo = new THREE.ExtrudeGeometry(finShape, { depth: 0.12, bevelEnabled: false })
  finGeo.translate(0, 0, -0.06)
  const dorsal = new THREE.Mesh(finGeo, black)
  dorsal.position.set(-0.35, 0.68, 0)
  group.add(dorsal)
  // pectoral fins + fluke
  for (const side of [1, -1]) {
    const pec = new THREE.Mesh(new THREE.ConeGeometry(0.22, 1.05, 5), black)
    pec.scale.set(0.45, 1, 1)
    pec.rotation.x = side * 1.25
    pec.rotation.z = 0.5
    pec.position.set(1.45, -0.3, side * 0.72)
    group.add(pec)
    const fluke = new THREE.Mesh(new THREE.ConeGeometry(0.36, 1.1, 4), black)
    fluke.scale.set(0.22, 1, 1)
    fluke.rotation.z = Math.PI / 2
    fluke.rotation.y = 0.5 * side
    fluke.position.set(-3.35, 0.02, side * 0.35)
    group.add(fluke)
  }
  return { group, dorsal }
}

function makeReindeerMesh() {
  const group = new THREE.Group()
  const fur = new THREE.MeshStandardMaterial({ color: 0x8d8174, roughness: 0.86 })
  const dark = new THREE.MeshStandardMaterial({ color: 0x5c5045, roughness: 0.8 })
  const body = new THREE.Mesh(makeLoft([
    { x: -1.1, cy: 0.1, ry: 0.1, rz: 0.1 },
    { x: -0.82, cy: 0.12, ry: 0.38, rz: 0.34 },
    { x: -0.3, cy: 0.14, ry: 0.44, rz: 0.4 },
    { x: 0.25, cy: 0.15, ry: 0.4, rz: 0.36 },
    { x: 0.65, cy: 0.3, ry: 0.26, rz: 0.24 },
    { x: 0.95, cy: 0.62, ry: 0.2, rz: 0.18 },
    { x: 1.2, cy: 0.82, ry: 0.17, rz: 0.15 },
    { x: 1.42, cy: 0.78, ry: 0.1, rz: 0.09 }
  ], 12), fur)
  body.castShadow = true
  group.add(body)
  // legs
  const legGeo = new THREE.CylinderGeometry(0.055, 0.04, 0.9, 5)
  for (const [lx, lz] of [[-0.6, 0.22], [-0.6, -0.22], [0.45, 0.22], [0.45, -0.22]]) {
    const leg = new THREE.Mesh(legGeo, dark)
    leg.position.set(lx, -0.28, lz)
    leg.castShadow = true
    group.add(leg)
  }
  // antlers
  for (const side of [1, -1]) {
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.85, 4), dark)
    beam.position.set(1.2, 1.3, side * 0.14)
    beam.rotation.z = -0.5
    beam.rotation.x = side * 0.45
    group.add(beam)
    for (let i = 0; i < 2; i++) {
      const tine = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.42, 4), dark)
      tine.position.set(1.05 + i * 0.18, 1.36 + i * 0.22, side * (0.3 + i * 0.04))
      tine.rotation.z = 0.6 - i * 0.2
      tine.rotation.x = side * 0.3
      group.add(tine)
    }
  }
  return { group }
}

function makeFoxMesh() {
  const group = new THREE.Group()
  const orange = new THREE.MeshStandardMaterial({ color: 0xc2692f, roughness: 0.8 })
  const cream = new THREE.MeshStandardMaterial({ color: 0xf1e3cf, roughness: 0.85 })
  const dark = new THREE.MeshStandardMaterial({ color: 0x2a211b, roughness: 0.7 })
  const body = new THREE.Mesh(makeLoft([
    { x: -0.55, cy: 0.06, ry: 0.1, rz: 0.12 },
    { x: -0.3, cy: 0.1, ry: 0.22, rz: 0.2 },
    { x: 0.05, cy: 0.13, ry: 0.26, rz: 0.22 },
    { x: 0.36, cy: 0.16, ry: 0.2, rz: 0.18 },
    { x: 0.55, cy: 0.28, ry: 0.16, rz: 0.15 },
    { x: 0.74, cy: 0.34, ry: 0.16, rz: 0.14 },
    { x: 0.92, cy: 0.3, ry: 0.08, rz: 0.08 }
  ], 12), orange)
  body.castShadow = true
  group.add(body)
  const chest = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 7), cream)
  chest.scale.set(1.2, 0.8, 0.8)
  chest.position.set(0.42, 0.03, 0)
  group.add(chest)
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.82, 6), orange)
  tail.rotation.z = Math.PI / 2 + 0.2
  tail.position.set(-0.95, 0.1, 0)
  group.add(tail)
  const tailTip = new THREE.Mesh(new THREE.SphereGeometry(0.1, 6, 5), cream)
  tailTip.position.set(-1.32, 0.02, 0)
  group.add(tailTip)
  for (const side of [1, -1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.22, 4), orange)
    ear.position.set(0.74, 0.5, side * 0.09)
    ear.rotation.x = side * 0.25
    group.add(ear)
    for (const lx of [-0.25, 0.38]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.035, 0.42, 5), dark)
      leg.position.set(lx, -0.13, side * 0.14)
      group.add(leg)
    }
  }
  return { group }
}

// ---------- scene ----------

export function useArcticScene(containerRef) {
  let renderer, scene, camera, frame, disposed = false, composer, bloomPass
  let waterMat = null
  let waterReflector = null
  let skyMat = null
  let moonLight = null
  let portalLight = null
  let portalMat = null
  let fire = null
  let mastBeacon = null
  let cabinSmoke = []
  let campfireSmoke = []
  let flakes = null
  let sealFloe = null
  let sealFloeBaseY = WATER_Y + 0.08
  const seals = []
  const orcas = []
  const reindeer = []
  let fox = null
  const flames = []
  const texAssets = []
  let cleanupInput = null
  let flickerLights = []
  let lanternHalos = []

  const spotKey = ref('overlook')
  const spotFade = ref(false)
  let spotTimers = []
  let spotOnRef = null

  const ctrl = {
    yaw: 0, pitch: 0.04,
    pos: new THREE.Vector3(),
    vel: new THREE.Vector3(),
    keys: new Set(),
    drag: false, lx: 0, ly: 0,
    bob: 0, bobAmp: 0
  }

  const obstacles = CAMP_PADS.map((p) => ({ x: p.x, z: p.z, r: p.or }))

  function walkable(x, z) {
    if (x < WALK_MIN_X || x > WALK_MAX_X || z < WALK_MIN_Z || z > WALK_MAX_Z) return false
    if (getHeight(x, z) < 0.85) return false // stays out of the fjord water / steep bank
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
      ctrl.pos.set(s.x, getHeight(s.x, s.z), s.z)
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
    const MOVE_CODES = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'])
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

    const gy = getHeight(ctrl.pos.x, ctrl.pos.z)
    ctrl.pos.y += (gy - ctrl.pos.y) * Math.min(1, 12 * dt)
    camera.position.set(ctrl.pos.x, ctrl.pos.y + EYE, ctrl.pos.z)
    camera.rotation.set(ctrl.pitch, ctrl.yaw, 0)
  }

  // ---------- world builders ----------

  let glowTex = null
  let smokeTex = null
  let portalTex = null
  let flakeTex = null
  let starFlake = null
  let cabin = null
  let dome = null
  let igloo = null
  let tent = null
  let snowmobile = null
  let mast = null

  function M(geo, mat, cast = true, recv = true) {
    const m = new THREE.Mesh(geo, mat)
    m.castShadow = cast
    m.receiveShadow = recv
    return m
  }

  function buildSkyAndLights() {
    skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      uniforms: { uTime: { value: 0 }, uMoonDir: { value: MOON_DIR } },
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      fog: false
    })
    const sky = new THREE.Mesh(new THREE.SphereGeometry(260, 36, 22), skyMat)
    sky.renderOrder = -999
    sky.frustumCulled = false
    scene.add(sky)

    const moonDiscTex = makeMoonTexture()
    texAssets.push(moonDiscTex)
    const moonHalo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: 0xb9d2f2, transparent: true, opacity: 0.24,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false
    }))
    moonHalo.position.copy(MOON_POS)
    moonHalo.scale.setScalar(46)
    moonHalo.renderOrder = 2
    scene.add(moonHalo)
    const moonDisc = new THREE.Sprite(new THREE.SpriteMaterial({
      map: moonDiscTex, color: 0xe8f4ff, transparent: true, depthWrite: false, fog: false
    }))
    moonDisc.position.copy(MOON_POS)
    moonDisc.scale.setScalar(26)
    moonDisc.renderOrder = 3
    scene.add(moonDisc)

    scene.add(new THREE.AmbientLight(0x263c54, 0.55))
    scene.add(new THREE.HemisphereLight(0x3b7a80, 0x0a1420, 0.85))
    moonLight = new THREE.DirectionalLight(0xa9c8ff, 1.25)
    moonLight.position.copy(MOON_DIR).multiplyScalar(75)
    moonLight.castShadow = true
    moonLight.shadow.mapSize.set(1024, 1024)
    moonLight.shadow.camera.left = -38
    moonLight.shadow.camera.right = 38
    moonLight.shadow.camera.top = 38
    moonLight.shadow.camera.bottom = -38
    moonLight.shadow.camera.near = 5
    moonLight.shadow.camera.far = 150
    moonLight.shadow.bias = -0.0005
    moonLight.shadow.normalBias = 0.04
    scene.add(moonLight)
    scene.add(moonLight.target)
    const auroraLight = new THREE.DirectionalLight(0x4dffb0, 0.5)
    auroraLight.position.set(-18, 32, -35)
    scene.add(auroraLight)
    const southFill = new THREE.DirectionalLight(0x6f9ecb, 0.32)
    southFill.position.set(24, 20, 42)
    scene.add(southFill)
  }

  function buildWater() {
    const mirror = new Reflector(new THREE.PlaneGeometry(120, 150), {
      clipBias: 0.003,
      textureWidth: 1024,
      textureHeight: 1024,
      color: 0x84a2c0
    })
    mirror.rotation.x = -Math.PI / 2
    mirror.position.set(0, WATER_Y - 0.06, 15)
    scene.add(mirror)
    waterReflector = mirror
    camera.layers.enable(1)
    mirror.getReflectionCamera(camera).layers.set(0)

    waterMat = new THREE.ShaderMaterial({
      vertexShader: WATER_VERT,
      fragmentShader: WATER_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uDeep: { value: new THREE.Color(0x04121c) },
        uMoonDir: { value: MOON_DIR },
        uAuroraColor: { value: new THREE.Color(0x1ad490) }
      },
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false
    })
    const geo = new THREE.PlaneGeometry(120, 150, 70, 84)
    geo.rotateX(-Math.PI / 2)
    const water = new THREE.Mesh(geo, waterMat)
    water.position.set(0, WATER_Y, 15)
    water.layers.set(1) // ripple overlay only on main camera, never in the mirror pass
    water.frustumCulled = false
    scene.add(water)
  }

  function buildTerrain() {
    const snowTex = makeSnowTexture()
    texAssets.push(snowTex)
    const geo = new THREE.PlaneGeometry(220, 220, 132, 132)
    geo.rotateX(-Math.PI / 2)
    const pos = geo.attributes.position
    const colors = new Float32Array(pos.count * 3)
    const c = new THREE.Color()
    const snowLow = new THREE.Color(0x8fb0c8)
    const snowHigh = new THREE.Color(0xd7e7f6)
    const bedIce = new THREE.Color(0x173a54)
    const shoreIce = new THREE.Color(0x6f9fbd)
    const rock = new THREE.Color(0x2e3a48)
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i)
      const z = pos.getZ(i)
      const h = getHeight(x, z)
      pos.setY(i, h)
      if (h < -0.4) {
        c.copy(bedIce)
      } else if (h < 0.55) {
        c.copy(shoreIce).lerp(snowLow, sstep(-0.4, 0.55, h))
      } else {
        c.copy(snowLow).lerp(snowHigh, THREE.MathUtils.clamp((h + 0.5) / 13, 0, 1))
        const n = Math.sin(x * 0.31 + 1.6) * Math.cos(z * 0.27 - 0.7) + Math.sin(x * 0.12 - z * 0.16) * 0.5
        if (n > 0.72 && h > 4.2) c.lerp(rock, THREE.MathUtils.clamp((n - 0.72) * 2.8, 0, 0.72))
        c.offsetHSL(0, 0, (Math.sin(x * 1.1 + z * 0.9) * 0.5 + 0.5) * 0.025 - 0.012)
      }
      colors[i * 3] = c.r
      colors[i * 3 + 1] = c.g
      colors[i * 3 + 2] = c.b
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    geo.computeVertexNormals()
    const terrain = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.93, metalness: 0.02,
      map: snowTex, bumpMap: snowTex, bumpScale: 0.05,
      emissive: 0x07131f, emissiveIntensity: 0.35
    }))
    terrain.receiveShadow = true
    scene.add(terrain)
  }

  function buildIce() {
    const rng = makeRng(6121)
    const packTex = makePackIceTexture()
    texAssets.push(packTex)
    const packMat = new THREE.MeshStandardMaterial({
      map: packTex, bumpMap: packTex, bumpScale: 0.05,
      color: 0xcfe2f0, roughness: 0.52, metalness: 0.04,
      emissive: 0x0a1a2a, emissiveIntensity: 0.28, side: THREE.DoubleSide
    })
    // pack-ice shelves hugging both banks, leaving the central lead open
    for (const side of [1, -1]) {
      const steps = 76
      const pos = []
      const uv = []
      const idx = []
      const zMin = -47, zMax = 88
      for (let i = 0; i <= steps; i++) {
        const z = zMin + (i / steps) * (zMax - zMin)
        const cx = fjordCenterX(z)
        const hw = fjordHalfWidth(z)
        const edgeX = cx + side * (hw * 0.48 + Math.sin(z * 0.62 + side) * 0.25 + Math.sin(z * 0.21) * 0.35)
        const shoreX = cx + side * (hw + 2.7)
        pos.push(edgeX, WATER_Y + 0.045 + Math.sin(z * 0.7 + side) * 0.022, z, shoreX, WATER_Y + 0.05, z)
        const w = Math.max(0.3, Math.abs(shoreX - edgeX))
        uv.push(0, z * 0.06, w * 0.11, z * 0.06)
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

    // drifting brash ice chunks along the lead edges
    {
      const mat = new THREE.MeshStandardMaterial({
        map: packTex, color: 0xe3eff9, roughness: 0.45, metalness: 0.03,
        emissive: 0x0a1a26, emissiveIntensity: 0.24, flatShading: true
      })
      const geo = new THREE.CylinderGeometry(1, 1.05, 0.28, 7)
      const N = 46
      const mesh = new THREE.InstancedMesh(geo, mat, N)
      const dummy = new THREE.Object3D()
      let placed = 0
      for (let i = 0; i < N; i++) {
        const z = -44 + rng() * 118
        const side = rng() < 0.5 ? 1 : -1
        const cx = fjordCenterX(z)
        const off = fjordHalfWidth(z) * 0.46 + (rng() - 0.5) * 1.1
        const x = cx + side * Math.max(0.8, off)
        const s = 0.35 + Math.pow(rng(), 1.5) * 0.95
        dummy.position.set(x, WATER_Y + 0.06, z)
        dummy.rotation.set(0, rng() * 6.28, 0)
        dummy.scale.set(s * (0.8 + rng() * 0.5), 0.7 + rng() * 0.45, s * (0.8 + rng() * 0.45))
        dummy.updateMatrix()
        mesh.setMatrixAt(placed++, dummy.matrix)
      }
      mesh.count = placed
      mesh.instanceMatrix.needsUpdate = true
      mesh.castShadow = false
      mesh.receiveShadow = true
      scene.add(mesh)
    }
  }

  function buildGlacier() {
    const group = new THREE.Group()
    group.position.set(GLACIER_CX, 0, -50)

    // glacier face: an extruded wall with an arched tunnel cut straight through
    const shape = new THREE.Shape()
    shape.moveTo(-13, -1.6)
    shape.lineTo(13, -1.6)
    shape.lineTo(13, 8.2)
    shape.lineTo(8.4, 11.0)
    shape.lineTo(-6.2, 11.4)
    shape.lineTo(-13, 8.6)
    shape.closePath()
    const hole = new THREE.Path()
    hole.moveTo(-2.2, -1.0)
    hole.lineTo(-2.2, 3.4)
    hole.quadraticCurveTo(-2.2, 5.8, 0, 5.8)
    hole.quadraticCurveTo(2.2, 5.8, 2.2, 3.4)
    hole.lineTo(2.2, -1.0)
    hole.closePath()
    shape.holes.push(hole)
    const wallGeo = new THREE.ExtrudeGeometry(shape, {
      depth: 5.0, bevelEnabled: true, bevelThickness: 0.55, bevelSize: 0.5, bevelSegments: 2, curveSegments: 10
    })
    const iceMat = new THREE.MeshStandardMaterial({
      color: 0xb2dcf2, emissive: 0x247aa4, emissiveIntensity: 0.52,
      roughness: 0.34, metalness: 0.05, flatShading: true
    })
    const wall = M(wallGeo, iceMat)
    group.add(wall)

    // snow-capped ice buttresses flanking the arch
    const chunkMat = new THREE.MeshStandardMaterial({
      color: 0x9ccbe6, emissive: 0x1e6c94, emissiveIntensity: 0.46,
      roughness: 0.42, metalness: 0.03, flatShading: true
    })
    const snowCapMat = new THREE.MeshStandardMaterial({
      color: 0xe3f2fc, emissive: 0x16364a, emissiveIntensity: 0.3, roughness: 0.8, flatShading: true
    })
    const chunks = [
      [-12.8, 4.2, 2.6, 4.6, 6.6, 4.2, chunkMat],
      [-10.4, 8.0, 1.4, 4.0, 3.8, 3.6, chunkMat],
      [11.8, 4.6, 2.4, 4.4, 6.2, 4.0, chunkMat],
      [9.2, 8.8, 1.0, 3.8, 3.4, 3.2, chunkMat],
      [-4.4, 10.2, 0.6, 4.0, 3.2, 3.5, chunkMat],
      [2.6, 10.8, 0.4, 4.2, 3.0, 3.4, chunkMat],
      [-8.6, 1.2, 4.2, 3.2, 2.6, 3.0, chunkMat],
      [8.2, 1.0, 4.2, 3.0, 2.4, 3.0, chunkMat]
    ]
    for (const [x, y, z, sx, sy, sz, mat] of chunks) {
      const m = M(new THREE.DodecahedronGeometry(1, 0), mat)
      m.position.set(x, y, z)
      m.scale.set(sx, sy, sz)
      m.rotation.set(rngGlacierX(x), rngGlacierY(y, z), rngGlacierZ(x, z))
      group.add(m)
    }
    // snow caps
    for (const [x, y, z] of [[-12.4, 11.0, 2.0], [11.4, 11.1, 1.8], [-4.2, 11.6, 0.5], [2.8, 11.4, 0.6]]) {
      const cap = M(new THREE.SphereGeometry(1, 9, 6, 0, Math.PI * 2, 0, Math.PI / 2), snowCapMat)
      cap.position.set(x, y - 1.6, z)
      cap.scale.set(4.2, 1.9, 3.2)
      group.add(cap)
    }
    // icicles hanging inside the arch
    const icicleMat = new THREE.MeshStandardMaterial({
      color: 0xc9efff, emissive: 0x4fc8ff, emissiveIntensity: 0.9, roughness: 0.2, metalness: 0.1
    })
    for (let i = 0; i < 12; i++) {
      const icicle = new THREE.Mesh(new THREE.ConeGeometry(0.1 + (i % 3) * 0.03, 0.8 + (i % 4) * 0.35, 5), icicleMat)
      icicle.rotation.z = Math.PI
      icicle.position.set(-1.8 + (i % 6) * 0.72, 3.9 + Math.sin(i * 1.3) * 0.8, 0.35 + (i % 2) * 0.5)
      group.add(icicle)
    }

    // glowing portal deep inside the tunnel
    portalMat = new THREE.MeshBasicMaterial({
      map: portalTex, color: 0x9be8ff, transparent: true, opacity: 0.92,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false
    })
    const portal = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 6.2), portalMat)
    portal.position.set(0, 2.3, 2.6)
    portal.renderOrder = 2
    group.add(portal)
    const portalHalo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: 0x78d8ff, transparent: true, opacity: 0.65,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false
    }))
    portalHalo.position.set(0, 2.5, 3.2)
    portalHalo.scale.setScalar(7.5)
    group.add(portalHalo)

    scene.add(group)
    portalLight = new THREE.PointLight(0x6fd6ff, 34, 30, 2)
    portalLight.position.set(GLACIER_CX, 3.2, -44.2)
    scene.add(portalLight)
    flickerLights.push({ light: portalLight, base: 34, phase: 1.2 })
    // rubble / ice floes at the foot of the wall
    const rubbleMat = new THREE.MeshStandardMaterial({ color: 0x9cc4dd, roughness: 0.5, flatShading: true })
    for (let i = 0; i < 8; i++) {
      const a = i < 4 ? -1 : 1
      const m = M(new THREE.DodecahedronGeometry(0.7 + (i % 3) * 0.35, 0), rubbleMat, false, true)
      m.position.set(GLACIER_CX + a * (5.2 + (i % 4) * 2.2), 0.2 + (i % 2) * 0.25, -43.4 + (i % 3) * 0.8)
      m.scale.y = 0.6
      m.rotation.y = i * 1.7
      scene.add(m)
    }
  }

  function rngGlacierX(x) { return Math.sin(x * 1.7 + 0.5) * 0.5 }
  function rngGlacierY(y, z) { return Math.sin(y * 1.3 + z) * 1.4 }
  function rngGlacierZ(x, z) { return Math.cos(x + z * 1.9) * 0.5 }

  function buildCabin() {
    const pad = PADS.cabin
    const g = new THREE.Group()
    g.position.set(pad.x, pad.h - 0.02, pad.z)
    // front faces the campfire
    g.rotation.y = Math.atan2(PADS.fire.x - pad.x, PADS.fire.z - pad.z)
    const plankTex = makePlankTexture()
    texAssets.push(plankTex)
    const wallMat = new THREE.MeshStandardMaterial({
      map: plankTex, color: 0x9a6a48, emissive: 0x2a1508, emissiveIntensity: 0.35, roughness: 0.82
    })
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x3d2618, roughness: 0.75 })
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x222b36, roughness: 0.62, metalness: 0.25 })
    const snowMat = new THREE.MeshStandardMaterial({ color: 0xdcecf8, emissive: 0x162838, emissiveIntensity: 0.4, roughness: 0.86 })
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x5c6672, roughness: 0.9, flatShading: true })
    const winMat = new THREE.MeshStandardMaterial({
      color: 0xffd79a, emissive: 0xffa94c, emissiveIntensity: 1.55, roughness: 0.3
    })
    const doorMat = new THREE.MeshStandardMaterial({ color: 0x4a2c1a, roughness: 0.72 })

    // walls
    g.add(M(new THREE.BoxGeometry(6.4, 2.9, 4.8).translate(0, 1.45, 0), wallMat))
    // corner beams
    for (const [x, z] of [[-3.2, 2.4], [3.2, 2.4], [-3.2, -2.4], [3.2, -2.4]]) {
      g.add(M(new THREE.BoxGeometry(0.22, 3.0, 0.22).translate(x, 1.5, z), trimMat))
    }
    // gable triangles front & back
    const gable = new THREE.Shape()
    gable.moveTo(-3.2, 0)
    gable.lineTo(3.2, 0)
    gable.lineTo(0, 1.35)
    gable.closePath()
    const gableGeo = new THREE.ExtrudeGeometry(gable, { depth: 0.16, bevelEnabled: false })
    const gf = M(gableGeo, wallMat)
    gf.position.set(0, 2.9, 2.3)
    g.add(gf)
    const gb = M(gableGeo, wallMat)
    gb.position.set(0, 2.9, -2.46)
    g.add(gb)

    // roof slopes + snow blanket
    const slope = Math.atan2(1.3, 2.9)
    for (const side of [1, -1]) {
      const panel = M(new THREE.BoxGeometry(7.0, 0.16, 3.3), roofMat)
      panel.position.set(0, 3.64, side * 1.45)
      panel.rotation.x = side * slope
      g.add(panel)
      const snow = M(new THREE.BoxGeometry(7.04, 0.12, 3.1), snowMat, false, true)
      snow.position.set(0, 3.79, side * 1.45)
      snow.rotation.x = side * slope
      g.add(snow)
    }
    g.add(M(new THREE.CylinderGeometry(0.12, 0.12, 7.0, 6).rotateZ(Math.PI / 2).translate(0, 4.3, 0), snowMat))

    // front windows + door + frames
    const addWindow = (x, y, z, w, h, ry) => {
      const frame = M(new THREE.BoxGeometry(w + 0.22, h + 0.22, 0.1), trimMat)
      frame.position.set(x, y, z)
      frame.rotation.y = ry
      g.add(frame)
      const pane = M(new THREE.BoxGeometry(w, h, 0.06), winMat, false, false)
      pane.position.set(x, y, z + (ry === 0 ? 0.07 : 0))
      if (ry !== 0) pane.position.x += ry > 0 ? 0.07 : -0.07
      g.add(pane)
      // cross mullions
      const mv = M(new THREE.BoxGeometry(0.05, h, 0.05), trimMat, false)
      mv.position.copy(pane.position)
      g.add(mv)
      const mh = M(new THREE.BoxGeometry(w, 0.05, 0.05), trimMat, false)
      mh.position.copy(pane.position)
      g.add(mh)
    }
    addWindow(-1.85, 1.72, 2.42, 1.05, 1.05, 0)
    addWindow(1.85, 1.72, 2.42, 1.05, 1.05, 0)
    addWindow(3.22, 1.72, 0.4, 0.95, 0.95, Math.PI / 2)

    // door + porch
    const door = M(new THREE.BoxGeometry(0.95, 1.85, 0.1), doorMat)
    door.position.set(0, 0.94, 2.43)
    g.add(door)
    const doorWin = M(new THREE.BoxGeometry(0.5, 0.42, 0.05), winMat, false, false)
    doorWin.position.set(0, 1.42, 2.49)
    g.add(doorWin)
    const porch = M(new THREE.BoxGeometry(2.9, 0.14, 1.35), trimMat)
    porch.position.set(0, 2.62, 3.1)
    porch.rotation.x = 0.14
    g.add(porch)
    for (const side of [-1, 1]) {
      g.add(M(new THREE.CylinderGeometry(0.07, 0.08, 2.55, 6).translate(side * 1.25, 1.28, 3.62), trimMat))
    }
    g.add(M(new THREE.BoxGeometry(2.4, 0.16, 0.9).translate(0, 0.08, 2.85), stoneMat))
    // warm door lantern
    const lampMat = new THREE.MeshStandardMaterial({ color: 0xffdfae, emissive: 0xffb45a, emissiveIntensity: 2.4, roughness: 0.3 })
    const lamp = M(new THREE.SphereGeometry(0.12, 10, 8), lampMat, false, false)
    lamp.position.set(0.78, 2.28, 2.58)
    g.add(lamp)
    const lampHalo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: 0xffc47a, transparent: true, opacity: 0.6,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false
    }))
    lampHalo.position.set(0.78, 2.28, 2.62)
    lampHalo.scale.setScalar(1.2)
    g.add(lampHalo)

    // stone chimney + smoke anchor + snow cap
    const chimney = M(new THREE.BoxGeometry(0.75, 2.1, 0.75), stoneMat)
    chimney.position.set(-1.85, 4.75, -0.85)
    g.add(chimney)
    g.add(M(new THREE.BoxGeometry(0.95, 0.18, 0.95).translate(-1.85, 5.84, -0.85), snowMat))
    for (let i = 0; i < 7; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({
        map: smokeTex, color: 0xdde7f0, transparent: true, opacity: 0.2, depthWrite: false
      }))
      sp.position.set(-1.85, 6.1, -0.85)
      sp.scale.setScalar(0.6)
      g.add(sp)
      cabinSmoke.push({ sprite: sp, baseX: -1.85, baseY: 6.1, baseZ: -0.85, phase: i / 7 })
    }

    const light = new THREE.PointLight(0xffb56a, 18, 13, 2)
    light.position.set(0, 2.3, 3.4)
    g.add(light)
    flickerLights.push({ light, base: 18, phase: 0.4 })
    scene.add(g)
    cabin = { group: g }
  }

  function buildDome() {
    const pad = PADS.dome
    const g = new THREE.Group()
    g.position.set(pad.x, pad.h - 0.02, pad.z)
    g.rotation.y = 0.45
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x123442, emissive: 0x164a5a, emissiveIntensity: 0.55,
      transparent: true, opacity: 0.42, roughness: 0.15, metalness: 0.35, side: THREE.DoubleSide, depthWrite: false
    })
    const frameMat = new THREE.MeshBasicMaterial({ color: 0x8fd8ea, transparent: true, opacity: 0.24, wireframe: true, depthWrite: false })
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x39424e, roughness: 0.6, metalness: 0.4 })
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x5a3924, roughness: 0.8 })
    const snowMat = new THREE.MeshStandardMaterial({ color: 0xdfeef9, emissive: 0x13273a, emissiveIntensity: 0.35, roughness: 0.86 })
    const R = 4.25
    g.add(M(new THREE.CylinderGeometry(R + 0.35, R + 0.55, 0.42, 24).translate(0, 0.21, 0), baseMat))
    const glass = new THREE.Mesh(new THREE.SphereGeometry(R, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), glassMat)
    glass.position.y = 0.42
    g.add(glass)
    const frame = new THREE.Mesh(new THREE.SphereGeometry(R + 0.025, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), frameMat)
    frame.position.y = 0.42
    frame.renderOrder = 3
    g.add(frame)
    // snow ring around the base
    const ring = M(new THREE.TorusGeometry(R + 0.2, 0.34, 6, 30), snowMat)
    ring.rotation.x = Math.PI / 2
    ring.position.y = 0.42
    g.add(ring)
    // warm interior glow + desk silhouette
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0xffd9a0, emissive: 0xff9f45, emissiveIntensity: 2.4, roughness: 0.3
    })
    const core = M(new THREE.CylinderGeometry(0.38, 0.5, 0.5, 12), coreMat, false, false)
    core.position.set(0, 0.85, 0)
    g.add(core)
    const bench = M(new THREE.BoxGeometry(2.4, 0.7, 0.8), woodMat)
    bench.position.set(-1.2, 0.75, -1.4)
    bench.rotation.y = 0.6
    g.add(bench)
    // entrance airlock
    const doorFrame = M(new THREE.BoxGeometry(1.6, 2.0, 0.3), baseMat)
    doorFrame.position.set(0, 1.35, R - 0.2)
    g.add(doorFrame)
    const doorGlow = M(new THREE.BoxGeometry(1.15, 1.62, 0.08), coreMat, false, false)
    doorGlow.position.set(0, 1.3, R + 0.02)
    g.add(doorGlow)
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: 0xffb76a, transparent: true, opacity: 0.48,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false
    }))
    halo.position.set(0, 1.6, R + 0.35)
    halo.scale.setScalar(3.2)
    g.add(halo)
    const light = new THREE.PointLight(0xffad5e, 18, 15, 2)
    light.position.set(0, 2.2, 1.2)
    g.add(light)
    flickerLights.push({ light, base: 18, phase: 1.8 })
    scene.add(g)
    dome = { group: g, halo }
  }

  function buildIgloo() {
    const pad = PADS.igloo
    const g = new THREE.Group()
    g.position.set(pad.x, pad.h - 0.02, pad.z)
    g.rotation.y = -0.6
    const snowMat = new THREE.MeshStandardMaterial({
      color: 0xd2e4f2, emissive: 0x12283a, emissiveIntensity: 0.36, roughness: 0.88, flatShading: false
    })
    const seamMat = new THREE.MeshStandardMaterial({ color: 0x8fb1cb, roughness: 0.9 })
    const domeMesh = M(new THREE.SphereGeometry(2.65, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), snowMat)
    domeMesh.scale.y = 0.82
    g.add(domeMesh)
    // block seams: rings + vertical meridian strips (subtle geometry lines)
    for (let i = 1; i <= 3; i++) {
      const lat = (i / 4) * (Math.PI / 2)
      const r = Math.cos(lat) * 2.67
      const y = Math.sin(lat) * 2.67 * 0.82
      const ring = M(new THREE.TorusGeometry(r, 0.028, 4, 28), seamMat, false, false)
      ring.rotation.x = Math.PI / 2
      ring.position.y = y
      g.add(ring)
    }
    // entrance tunnel
    const tunnel = M(new THREE.CylinderGeometry(0.95, 1.05, 2.1, 12, 1, false, 0, Math.PI), snowMat)
    tunnel.rotation.z = Math.PI / 2
    tunnel.rotation.y = Math.PI / 2
    tunnel.position.set(0, 0.35, 2.45)
    g.add(tunnel)
    const opening = M(new THREE.CircleGeometry(0.68, 16), new THREE.MeshStandardMaterial({
      color: 0x1a0e08, emissive: 0x2a1204, emissiveIntensity: 0.5, roughness: 0.9
    }), false, false)
    opening.position.set(0, 0.42, 3.5)
    g.add(opening)
    const glowDisc = M(new THREE.CircleGeometry(0.5, 16), new THREE.MeshBasicMaterial({
      color: 0xffa552, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false
    }), false, false)
    glowDisc.position.set(0, 0.4, 3.52)
    g.add(glowDisc)
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: 0xffb06a, transparent: true, opacity: 0.35,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false
    }))
    halo.position.set(0, 0.7, 3.7)
    halo.scale.setScalar(2.6)
    g.add(halo)
    scene.add(g)
    igloo = { group: g }
  }

  function buildTent() {
    const pad = PADS.tent
    const g = new THREE.Group()
    g.position.set(pad.x, pad.h - 0.02, pad.z)
    g.rotation.y = 0.95
    const fabric = new THREE.MeshStandardMaterial({
      color: 0xd45c32, emissive: 0x3a1206, emissiveIntensity: 0.4, roughness: 0.78, side: THREE.DoubleSide
    })
    const dark = new THREE.MeshStandardMaterial({ color: 0x1d2830, roughness: 0.6, metalness: 0.3 })
    const snowMat = new THREE.MeshStandardMaterial({ color: 0xd9ebf8, emissive: 0x14293c, emissiveIntensity: 0.35, roughness: 0.86 })
    // A-frame panels (ridge along Z)
    const tentW = 2.5, tentH = 2.0, tentL = 3.3
    const slope = Math.atan2(tentH, tentW / 2)
    const panelLen = Math.hypot(tentH, tentW / 2)
    for (const side of [1, -1]) {
      const panel = M(new THREE.BoxGeometry(panelLen, 0.06, tentL), fabric)
      panel.position.set(side * (tentW / 4), tentH / 2, 0)
      panel.rotation.z = side * -slope
      g.add(panel)
      const snow = M(new THREE.BoxGeometry(panelLen * 0.92, 0.05, tentL * 0.96), snowMat, false, true)
      snow.position.set(side * (tentW / 4) - side * 0.03, tentH / 2 + 0.07, 0)
      snow.rotation.z = side * -slope
      g.add(snow)
    }
    // ridge pole + end poles
    g.add(M(new THREE.CylinderGeometry(0.045, 0.05, tentL + 0.5, 6).rotateX(Math.PI / 2).translate(0, tentH, 0), dark))
    for (const z of [tentL / 2 + 0.2, -tentL / 2 - 0.2]) {
      for (const side of [1, -1]) {
        const a = new THREE.Vector3(side * (tentW / 2 + 0.1), 0, z)
        const b = new THREE.Vector3(0, tentH, z)
        const dir = new THREE.Vector3().subVectors(b, a)
        const pole = M(new THREE.CylinderGeometry(0.03, 0.035, dir.length(), 5), dark)
        pole.position.copy(a).addScaledVector(dir, 0.5)
        pole.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize())
        g.add(pole)
      }
    }
    // front glow opening (triangle/door)
    const doorGlow = M(new THREE.CircleGeometry(0.55, 3), new THREE.MeshBasicMaterial({
      color: 0xffb05a, transparent: true, opacity: 0.62, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    }), false, false)
    doorGlow.position.set(0, 0.55, tentL / 2 + 0.02)
    doorGlow.rotation.z = Math.PI / 2
    g.add(doorGlow)
    // guy lines
    for (const side of [1, -1]) {
      for (const z of [-1.2, 1.2]) {
        const lineGeo = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(0, tentH, z), new THREE.Vector3(side * 2.3, 0.05, z + 0.3)
        ])
        g.add(new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0x91a4b2, transparent: true, opacity: 0.55 })))
      }
    }
    scene.add(g)
    tent = { group: g }
  }

  function buildSnowmobile() {
    const pad = PADS.snowmobile
    const g = new THREE.Group()
    g.position.set(pad.x, pad.h - 0.02, pad.z)
    g.rotation.y = -0.5
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x8f2e24, roughness: 0.45, metalness: 0.25, emissive: 0x220805, emissiveIntensity: 0.4 })
    const dark = new THREE.MeshStandardMaterial({ color: 0x141a21, roughness: 0.6, metalness: 0.35 })
    const metal = new THREE.MeshStandardMaterial({ color: 0x8a96a4, roughness: 0.35, metalness: 0.7 })
    const glass = new THREE.MeshStandardMaterial({ color: 0x9bd4e8, transparent: true, opacity: 0.35, roughness: 0.1, metalness: 0.2, side: THREE.DoubleSide })
    const lampMat = new THREE.MeshStandardMaterial({ color: 0xfff2cf, emissive: 0xffd27a, emissiveIntensity: 2.4, roughness: 0.25 })
    // track + tunnel
    g.add(M(new THREE.BoxGeometry(1.15, 0.32, 2.3).translate(0, 0.24, -0.2), dark))
    g.add(M(new THREE.BoxGeometry(1.0, 0.12, 2.0).translate(0, 0.12, -0.2), metal))
    // hull + seat
    const hood = M(new THREE.BoxGeometry(1.05, 0.55, 1.5), bodyMat)
    hood.position.set(0, 0.62, 0.85)
    hood.rotation.x = 0.28
    g.add(hood)
    g.add(M(new THREE.BoxGeometry(0.95, 0.24, 1.25).translate(0, 0.82, -0.45), dark))
    // windshield
    const wind = M(new THREE.BoxGeometry(0.95, 0.62, 0.05), glass, false, false)
    wind.position.set(0, 1.18, 0.75)
    wind.rotation.x = -0.55
    g.add(wind)
    // skis
    for (const side of [1, -1]) {
      const ski = M(new THREE.BoxGeometry(0.16, 0.06, 1.65), metal)
      ski.position.set(side * 0.62, 0.12, 1.4)
      g.add(ski)
      const strut = M(new THREE.CylinderGeometry(0.035, 0.035, 0.55, 5), metal)
      strut.position.set(side * 0.55, 0.42, 1.15)
      strut.rotation.x = 0.25
      g.add(strut)
    }
    // handlebars + headlight
    g.add(M(new THREE.CylinderGeometry(0.03, 0.03, 1.0, 5).rotateZ(Math.PI / 2).translate(0, 1.2, 0.45), dark))
    const headlight = M(new THREE.SphereGeometry(0.13, 10, 8), lampMat, false, false)
    headlight.position.set(0, 0.9, 1.62)
    g.add(headlight)
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: 0xffd58c, transparent: true, opacity: 0.55,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false
    }))
    halo.position.set(0, 0.92, 1.72)
    halo.scale.setScalar(1.6)
    g.add(halo)
    // snow drift on tunnel
    const snow = M(new THREE.SphereGeometry(0.4, 8, 6), new THREE.MeshStandardMaterial({
      color: 0xdcecf9, emissive: 0x142838, emissiveIntensity: 0.35, roughness: 0.88
    }))
    snow.scale.set(0.9, 0.3, 1.6)
    snow.position.set(0, 0.45, -1.1)
    g.add(snow)
    scene.add(g)
    snowmobile = { group: g }
  }

  function buildMast() {
    const pad = PADS.mast
    const g = new THREE.Group()
    g.position.set(pad.x, pad.h - 0.02, pad.z)
    const steel = new THREE.MeshStandardMaterial({ color: 0x435261, roughness: 0.45, metalness: 0.65 })
    const H = 13
    for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
      const a = new THREE.Vector3(sx * 0.55, 0, sz * 0.55)
      const b = new THREE.Vector3(sx * 0.18, H, sz * 0.18)
      const dir = new THREE.Vector3().subVectors(b, a)
      const leg = M(new THREE.CylinderGeometry(0.05, 0.075, dir.length(), 6), steel)
      leg.position.copy(a).addScaledVector(dir, 0.5)
      leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize())
      g.add(leg)
    }
    for (let i = 1; i <= 5; i++) {
      const y = (i / 6) * H
      const w = 0.55 - (i / 6) * 0.37
      const bar = M(new THREE.BoxGeometry(w * 2, 0.05, 0.05), steel)
      bar.position.y = y
      g.add(bar)
      const bar2 = M(new THREE.BoxGeometry(0.05, 0.05, w * 2), steel)
      bar2.position.y = y
      g.add(bar2)
    }
    const dish = M(new THREE.SphereGeometry(0.55, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), steel)
    dish.scale.y = 0.5
    dish.position.set(0, 9.3, 0)
    dish.rotation.x = 1.1
    g.add(dish)
    const beaconMat = new THREE.MeshStandardMaterial({ color: 0xff4a3a, emissive: 0xff2a18, emissiveIntensity: 3.0, roughness: 0.3 })
    const beacon = M(new THREE.SphereGeometry(0.2, 10, 8), beaconMat, false, false)
    beacon.position.y = H + 0.3
    g.add(beacon)
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: 0xff4a34, transparent: true, opacity: 0.6,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false
    }))
    halo.position.y = H + 0.3
    halo.scale.setScalar(2.6)
    g.add(halo)
    // guy wires
    for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
      const lineGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(sx * 0.2, H * 0.85, sz * 0.2), new THREE.Vector3(sx * 4.4, 0, sz * 4.4)
      ])
      g.add(new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0x6a7f90, transparent: true, opacity: 0.5 })))
    }
    scene.add(g)
    mast = { group: g }
    mastBeacon = { mat: beaconMat, halo }
  }

  function buildCampfire() {
    const pad = PADS.fire
    const g = new THREE.Group()
    g.position.set(pad.x, pad.h - 0.02, pad.z)
    const stone = new THREE.MeshStandardMaterial({ color: 0x5d646d, roughness: 0.95, flatShading: true })
    const logMat = new THREE.MeshStandardMaterial({ color: 0x4e311e, roughness: 0.88 })
    const emberMat = new THREE.MeshStandardMaterial({ color: 0xff7a2a, emissive: 0xff5a14, emissiveIntensity: 2.4, roughness: 0.6 })
    // stone ring
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2
      const s = M(new THREE.DodecahedronGeometry(0.22 + (i % 3) * 0.04, 0), stone)
      s.position.set(Math.cos(a) * 0.92, 0.15, Math.sin(a) * 0.92)
      s.scale.y = 0.7
      s.rotation.y = i * 1.4
      g.add(s)
    }
    // crossed logs + embers
    for (let i = 0; i < 5; i++) {
      const log = M(new THREE.CylinderGeometry(0.1, 0.13, 1.25, 6), logMat)
      log.position.set(Math.cos(i * 1.26) * 0.18, 0.42, Math.sin(i * 1.26) * 0.18)
      log.rotation.z = Math.PI / 2 + 0.2
      log.rotation.y = i * 1.26
      g.add(log)
    }
    const embers = M(new THREE.CylinderGeometry(0.42, 0.5, 0.12, 10), emberMat, false, false)
    embers.position.y = 0.18
    g.add(embers)
    // log seats
    for (const [a, r] of [[0.6, 2.25], [2.5, 2.2], [4.4, 2.3]]) {
      const seat = M(new THREE.CylinderGeometry(0.24, 0.28, 1.7, 8), logMat)
      seat.rotation.z = Math.PI / 2
      seat.rotation.y = a + Math.PI / 2
      seat.position.set(Math.cos(a) * r, 0.25, Math.sin(a) * r)
      g.add(seat)
    }
    // flames: layered additive cones/tongues
    const flameDefs = [
      { r: 0.34, h: 1.15, color: 0xff5a1c, opacity: 0.62, x: 0, z: 0 },
      { r: 0.24, h: 0.9, color: 0xff9130, opacity: 0.7, x: 0.1, z: 0.05 },
      { r: 0.15, h: 0.62, color: 0xffd27a, opacity: 0.8, x: -0.06, z: 0.03 },
      { r: 0.12, h: 0.55, color: 0xff7a2e, opacity: 0.6, x: 0.24, z: -0.2 }
    ]
    for (const d of flameDefs) {
      const mat = new THREE.MeshBasicMaterial({
        color: d.color, transparent: true, opacity: d.opacity,
        blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide
      })
      const flame = new THREE.Mesh(new THREE.ConeGeometry(d.r, d.h, 7, 1, true), mat)
      flame.position.set(d.x, 0.22 + d.h / 2, d.z)
      flame.renderOrder = 3
      g.add(flame)
      flames.push({ mesh: flame, phase: Math.random() * 6 })
    }
    const light = new THREE.PointLight(0xff8a3c, 22, 17, 2)
    light.position.set(0, 1.15, 0)
    g.add(light)
    flickerLights.push({ light, base: 22, phase: 0.2 })
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: 0xff9242, transparent: true, opacity: 0.5,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false
    }))
    halo.position.set(0, 0.8, 0)
    halo.scale.setScalar(3.6)
    g.add(halo)
    for (let i = 0; i < 7; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({
        map: smokeTex, color: 0xb9c2cc, transparent: true, opacity: 0.18, depthWrite: false
      }))
      sp.position.set(0, 1.4, 0)
      sp.scale.setScalar(0.5)
      g.add(sp)
      campfireSmoke.push({ sprite: sp, phase: i / 7 })
    }
    scene.add(g)
    fire = { group: g, light, halo }
  }

  function buildLanternPost(x, z, yaw, phase) {
    const g = new THREE.Group()
    g.position.set(x, getHeight(x, z) - 0.04, z)
    g.rotation.y = yaw
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x3d2b1e, roughness: 0.85 })
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x222b34, roughness: 0.5, metalness: 0.5 })
    const lampMat = new THREE.MeshStandardMaterial({ color: 0xffe2b0, emissive: 0xffb85a, emissiveIntensity: 2.6, roughness: 0.3 })
    g.add(M(new THREE.CylinderGeometry(0.06, 0.085, 2.45, 6).translate(0, 1.22, 0), woodMat))
    g.add(M(new THREE.BoxGeometry(0.05, 0.05, 0.55).translate(0, 2.38, 0.25), woodMat))
    const cage = M(new THREE.BoxGeometry(0.26, 0.34, 0.26), metalMat)
    cage.position.set(0, 2.1, 0.5)
    g.add(cage)
    const bulb = M(new THREE.SphereGeometry(0.11, 8, 6), lampMat, false, false)
    bulb.position.set(0, 2.1, 0.5)
    g.add(bulb)
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: 0xffbe72, transparent: true, opacity: 0.52,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false
    }))
    halo.position.set(0, 2.1, 0.5)
    halo.scale.setScalar(1.5)
    g.add(halo)
    scene.add(g)
    lanternHalos.push({ halo, phase })
  }

  function buildProps() {
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x5c3d24, roughness: 0.85 })
    const snowMat = new THREE.MeshStandardMaterial({ color: 0xdcecf8, emissive: 0x13283c, emissiveIntensity: 0.35, roughness: 0.86 })
    const crates = [
      [24.9, 12.7, 0.9, 0.25], [26.0, 13.2, 0.8, -0.2], [25.2, 13.9, 0.75, 0.7],
      [33.2, 16.4, 0.85, 0.4], [34.1, 15.8, 0.7, 1.1], [22.0, 14.8, 0.8, -0.5]
    ]
    for (const [x, z, s, ry] of crates) {
      const g = new THREE.Group()
      g.position.set(x, getHeight(x, z) + s / 2, z)
      g.rotation.y = ry
      g.add(M(new THREE.BoxGeometry(s, s, s), woodMat))
      g.add(M(new THREE.BoxGeometry(s * 1.02, 0.06, s * 1.02).translate(0, s / 2 + 0.01, 0), snowMat))
      scene.add(g)
    }
    // scattered snow rocks around the plateau
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x4c5a68, roughness: 0.92, flatShading: true })
    const rng = makeRng(4409)
    for (let i = 0; i < 18; i++) {
      const x = 10 + rng() * 34
      const z = -6 + rng() * 46
      if (Math.hypot(x - PADS.cabin.x, z - PADS.cabin.z) < 8) continue
      if (Math.hypot(x - PADS.dome.x, z - PADS.dome.z) < 8.5) continue
      if (Math.hypot(x - PADS.fire.x, z - PADS.fire.z) < 7) continue
      if (getHeight(x, z) < 0.9) continue
      const s = 0.3 + rng() * 0.7
      const r = M(new THREE.DodecahedronGeometry(s, 0), rockMat)
      r.position.set(x, getHeight(x, z) + s * 0.25, z)
      r.rotation.set(rng(), rng() * 6, rng())
      const cap = M(new THREE.SphereGeometry(s * 0.92, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), snowMat, false, true)
      cap.position.set(x, getHeight(x, z) + s * 0.55, z)
      cap.scale.y = 0.35
      scene.add(r, cap)
    }
  }

  function buildPines() {
    const rng = makeRng(9021)
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x2a2119, roughness: 0.92 })
    const folMat = new THREE.MeshStandardMaterial({ color: 0x143732, roughness: 0.9, flatShading: true })
    const snowMat = new THREE.MeshStandardMaterial({ color: 0xd7e9f8, emissive: 0x102436, emissiveIntensity: 0.36, roughness: 0.88, flatShading: true })
    const trunkGeo = new THREE.CylinderGeometry(0.13, 0.24, 3.2, 5).translate(0, 1.6, 0)
    const foliageGeo = mergeGeometries([
      new THREE.ConeGeometry(1.3, 2.3, 6).translate(0, 2.3, 0),
      new THREE.ConeGeometry(0.98, 1.95, 6).translate(0, 3.45, 0),
      new THREE.ConeGeometry(0.64, 1.55, 6).translate(0, 4.45, 0)
    ])
    const snowGeo = mergeGeometries([
      new THREE.ConeGeometry(0.8, 0.62, 6).translate(0, 3.35, 0),
      new THREE.ConeGeometry(0.52, 0.5, 6).translate(0, 4.42, 0),
      new THREE.ConeGeometry(0.4, 0.78, 6).translate(0, 5.18, 0)
    ])
    const N = 76
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, N)
    const foliage = new THREE.InstancedMesh(foliageGeo, folMat, N)
    const snows = new THREE.InstancedMesh(snowGeo, snowMat, N)
    const dummy = new THREE.Object3D()
    const cObj = new THREE.Color()
    let placed = 0
    for (let tries = 0; tries < 900 && placed < N; tries++) {
      const x = -58 + rng() * 112
      const z = -42 + rng() * 124
      const mask = fjordMask(x, z)
      if (mask.t < 0.45) continue
      const h = getHeight(x, z)
      if (h < 0.8) continue
      // keep the east camp / walk area free of trees
      if (x > mask.cx - 1 && x < 47 && z > -18 && z < 49) continue
      // avoid clusters too close to the glacier wall
      if (z < -39 && Math.abs(x - GLACIER_CX) < 16) continue
      const s = 0.78 + rng() * 0.72
      dummy.position.set(x, h - 0.12, z)
      dummy.rotation.set(0, rng() * 6.28, 0)
      dummy.scale.set(s, s * (0.86 + rng() * 0.3), s)
      dummy.updateMatrix()
      trunks.setMatrixAt(placed, dummy.matrix)
      foliage.setMatrixAt(placed, dummy.matrix)
      snows.setMatrixAt(placed, dummy.matrix)
      cObj.setHSL(0.45 + rng() * 0.05, 0.25 + rng() * 0.15, 0.13 + rng() * 0.07)
      foliage.setColorAt(placed, cObj)
      placed++
    }
    trunks.count = foliage.count = snows.count = placed
    trunks.instanceMatrix.needsUpdate = true
    foliage.instanceMatrix.needsUpdate = true
    snows.instanceMatrix.needsUpdate = true
    if (foliage.instanceColor) foliage.instanceColor.needsUpdate = true
    for (const m of [trunks, foliage, snows]) {
      m.frustumCulled = false
      m.castShadow = true
      m.receiveShadow = true
      scene.add(m)
    }
  }

  function buildSealFloe() {
    const g = new THREE.Group()
    g.position.set(SEAL_FLOE.x, sealFloeBaseY, SEAL_FLOE.z)
    const iceMat = new THREE.MeshStandardMaterial({
      map: packIceTex(), color: 0xd6e8f6, roughness: 0.5, metalness: 0.04,
      emissive: 0x0c2234, emissiveIntensity: 0.4, flatShading: true
    })
    const base = new THREE.Mesh(new THREE.CylinderGeometry(2.75, 2.95, 0.34, 14), iceMat)
    base.scale.set(1.05, 1, 0.78)
    base.receiveShadow = true
    g.add(base)
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(2.25, 2.55, 0.14, 12), new THREE.MeshStandardMaterial({
      color: 0xe8f4fc, roughness: 0.62, emissive: 0x102838, emissiveIntensity: 0.35, flatShading: true
    }))
    cap.position.y = 0.2
    cap.scale.set(1.05, 1, 0.78)
    cap.receiveShadow = true
    g.add(cap)
    // hummocks of snow on the floe
    for (const [x, z, s] of [[-1.4, 0.4, 0.5], [1.5, -0.4, 0.4], [0.4, 0.9, 0.35]]) {
      const h = new THREE.Mesh(new THREE.SphereGeometry(s, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), cap.material)
      h.position.set(x, 0.25, z)
      h.scale.y = 0.35
      g.add(h)
    }
    const defs = [
      { x: -0.9, z: 0.0, ry: 0.5, scale: 0.95, phase: 0.2 },
      { x: 0.5, z: -0.45, ry: 2.6, scale: 0.8, phase: 1.8 },
      { x: 1.35, z: 0.55, ry: 1.2, scale: 0.7, phase: 3.1 }
    ]
    for (const d of defs) {
      const s = makeSealMesh()
      s.group.position.set(d.x, 0.32, d.z)
      s.group.rotation.y = d.ry
      s.group.scale.setScalar(d.scale)
      s.group.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true } })
      g.add(s.group)
      seals.push({ group: s.group, baseY: 0.32, phase: d.phase, scale: d.scale })
    }
    scene.add(g)
    sealFloe = { group: g }
  }

  let packIceTexCache = null
  function packIceTex() {
    if (!packIceTexCache) {
      packIceTexCache = makePackIceTexture()
      texAssets.push(packIceTexCache)
    }
    return packIceTexCache
  }

  function buildOrcas() {
    const defs = [
      { z0: 8, z1: 55, speed: 0.034, offset: 0.2, dir: 1, scale: 0.78, phase: 0.0 },
      { z0: 3, z1: 50, speed: 0.028, offset: -0.35, dir: -1, scale: 0.64, phase: 2.1 }
    ]
    for (const cfg of defs) {
      const o = makeOrcaMesh()
      o.group.scale.setScalar(cfg.scale)
      scene.add(o.group)
      orcas.push({ ...o, ...cfg })
    }
  }

  function buildLandFauna() {
    // reindeer on the distant snow ridge
    for (const [x, z, yaw, scale] of [[49, 33, 2.4, 1.0], [53, 39, 1.6, 0.9], [45.5, 44, 2.9, 0.84]]) {
      const r = makeReindeerMesh()
      r.group.position.set(x, getHeight(x, z) - 0.04, z)
      r.group.rotation.y = yaw
      r.group.scale.setScalar(scale)
      scene.add(r.group)
      reindeer.push({ group: r.group, baseY: r.group.position.y, phase: x * 0.3 })
    }
    // arctic fox trotting a small loop on the snow south of camp
    const f = makeFoxMesh()
    f.group.scale.setScalar(1.15)
    scene.add(f.group)
    fox = { group: f.group, cx: 22.5, cz: 31.5, rx: 5.2, rz: 2.8, speed: 0.16, phase: 1.2 }
  }

  function buildSnowfall() {
    const N = 850
    const pos = new Float32Array(N * 3)
    const meta = []
    const rng = makeRng(7331)
    for (let i = 0; i < N; i++) {
      pos[i * 3] = -42 + rng() * 94
      pos[i * 3 + 1] = rng() * 28
      pos[i * 3 + 2] = -28 + rng() * 82
      meta.push({ speed: 0.7 + rng() * 0.8, drift: 0.3 + rng() * 0.5, phase: rng() * 6.28 })
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    const mat = new THREE.PointsMaterial({
      map: flakeTex, color: 0xd9ecff, size: 0.22, transparent: true, opacity: 0.82,
      depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true, fog: false
    })
    const pts = new THREE.Points(geo, mat)
    pts.frustumCulled = false
    scene.add(pts)
    flakes = { pts, meta, arr: pos }
  }

  function loadCamp() {
    buildCabin()
    buildDome()
    buildIgloo()
    buildTent()
    buildSnowmobile()
    buildMast()
    buildCampfire()
    buildLanternPost(23.0, 15.2, 0.7, 0.2)
    buildLanternPost(31.6, 10.4, 2.1, 1.3)
    buildLanternPost(24.2, 29.4, -0.4, 2.4)
    buildProps()
    buildPines()
    buildSealFloe()
    buildOrcas()
    buildLandFauna()
    buildSnowfall()
  }

  // ---------- animation ----------

  function updateArcticLife(elapsed, dt) {
    if (waterMat) waterMat.uniforms.uTime.value = elapsed
    if (skyMat) skyMat.uniforms.uTime.value = elapsed
    for (const f of flickerLights) {
      f.light.intensity = f.base * (0.93 + 0.07 * Math.sin(elapsed * 6.4 + f.phase) + 0.045 * Math.sin(elapsed * 12.9 + f.phase * 1.7))
    }
    if (mastBeacon) {
      const pulse = Math.max(0, Math.sin(elapsed * 2.1))
      mastBeacon.mat.emissiveIntensity = 0.8 + pulse * 3.0
      mastBeacon.halo.material.opacity = 0.15 + pulse * 0.55
    }
    for (const l of lanternHalos) {
      l.halo.material.opacity = 0.46 + 0.08 * Math.sin(elapsed * 4.2 + l.phase)
    }
    if (portalMat) portalMat.opacity = 0.82 + 0.1 * Math.sin(elapsed * 1.4)
    if (dome) dome.halo.material.opacity = 0.42 + 0.08 * Math.sin(elapsed * 2.3)
    if (fire) {
      fire.halo.material.opacity = 0.44 + 0.1 * Math.sin(elapsed * 8.5) + 0.04 * Math.sin(elapsed * 14)
    }
    for (const f of flames) {
      const k = 0.84 + 0.25 * Math.sin(elapsed * 9 + f.phase) + 0.1 * Math.sin(elapsed * 17.3 + f.phase * 2)
      f.mesh.scale.set(0.9 + 0.12 * Math.sin(elapsed * 7 + f.phase), k, 0.9 + 0.12 * Math.cos(elapsed * 6 + f.phase))
    }
    for (const s of cabinSmoke) {
      const f = (elapsed * 0.14 + s.phase) % 1
      s.sprite.position.set(s.baseX + f * 1.3 + Math.sin(elapsed * 0.5 + f * 5.5 + s.phase * 9) * 0.25, s.baseY + f * 3.0, s.baseZ + f * 0.8 + Math.cos(elapsed * 0.45 + f * 4.5) * 0.2)
      const sc = 0.55 + f * 2.4
      s.sprite.scale.set(sc, sc, 1)
      s.sprite.material.opacity = 0.22 * Math.sin(Math.PI * f) * (1 - f * 0.35)
    }
    for (const s of campfireSmoke) {
      const f = (elapsed * 0.22 + s.phase) % 1
      s.sprite.position.set(Math.sin(elapsed * 0.8 + f * 4 + s.phase * 7) * 0.35 * f, 1.3 + f * 3.4, Math.cos(elapsed * 0.6 + f * 3.4) * 0.3 * f)
      const sc = 0.5 + f * 2.0
      s.sprite.scale.set(sc, sc, 1)
      s.sprite.material.opacity = 0.2 * Math.sin(Math.PI * f) * (1 - f * 0.4)
    }
    if (sealFloe) {
      sealFloe.group.position.y = sealFloeBaseY + Math.sin(elapsed * 0.42) * 0.035
      sealFloe.group.rotation.z = Math.sin(elapsed * 0.3) * 0.012
    }
    for (const s of seals) {
      const lift = Math.max(0, Math.sin(elapsed * 0.55 + s.phase))
      s.group.position.y = s.baseY + lift * 0.045 + Math.sin(elapsed * 0.8 + s.phase) * 0.012
      s.group.rotation.z = Math.sin(elapsed * 0.5 + s.phase) * 0.06
      s.group.rotation.x = -0.05 + lift * 0.05
    }
    for (const o of orcas) {
      const span = o.z1 - o.z0
      const cyc = ((elapsed * o.speed * 1.4 + o.phase) % 1 + 1) % 1
      const z = o.dir > 0 ? o.z0 + cyc * span : o.z1 - cyc * span
      const cx = fjordCenterX(z) + o.offset * fjordHalfWidth(z) * 0.45
      const x = cx + Math.sin(z * 0.22 + o.phase) * 0.7
      const surface = Math.sin(elapsed * 0.9 + o.phase * 3) * 0.5 + 0.5
      const y = -0.62 + surface * 0.65
      o.group.position.set(x, y, z)
      const eps = 0.6
      const z2 = z + o.dir * eps
      const x2 = fjordCenterX(z2) + o.offset * fjordHalfWidth(z2) * 0.45 + Math.sin(z2 * 0.22 + o.phase) * 0.7
      o.group.rotation.y = Math.atan2(-(z2 - z) * 1, x2 - x) // faces +X along swim direction
      o.group.rotation.z = Math.sin(elapsed * 1.4 + o.phase) * 0.05
      o.group.rotation.x = Math.sin(elapsed * 0.8 + o.phase) * 0.07
    }
    for (const r of reindeer) {
      r.group.position.y = r.baseY + Math.sin(elapsed * 0.7 + r.phase) * 0.015
      r.group.rotation.x = Math.sin(elapsed * 0.6 + r.phase) * 0.03
      r.group.rotation.y += Math.sin(elapsed * 0.22 + r.phase) * 0.0008
    }
    if (fox) {
      const a = fox.phase + elapsed * fox.speed
      const x = fox.cx + Math.cos(a) * fox.rx
      const z = fox.cz + Math.sin(a) * fox.rz
      const dx = -Math.sin(a) * fox.rx
      const dz = Math.cos(a) * fox.rz
      fox.group.position.set(x, getHeight(x, z) + 0.22 + Math.abs(Math.sin(elapsed * 7)) * 0.05, z)
      fox.group.rotation.y = Math.atan2(-dz, dx)
    }
    if (flakes) {
      const { arr, meta, pts } = flakes
      for (let i = 0; i < meta.length; i++) {
        const m = meta[i]
        let y = arr[i * 3 + 1] - m.speed * dt * 1.35
        arr[i * 3] += Math.sin(elapsed * 0.7 + m.phase) * dt * m.drift * 0.5
        if (y < 0.1) y += 28
        arr[i * 3 + 1] = y
      }
      pts.geometry.attributes.position.needsUpdate = true
    }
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
    scene.background = new THREE.Color(0x050a12)
    scene.fog = new THREE.FogExp2(0x0a1722, 0.011)
    camera = new THREE.PerspectiveCamera(width / height < 1 ? 68 : 58, width / height, 0.1, 520)
    camera.rotation.order = 'YXZ'

    composer = new EffectComposer(renderer)
    composer.setPixelRatio(dpr)
    composer.setSize(width, height)
    composer.addPass(new RenderPass(scene, camera))
    bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.29, 0.58, 0.86)
    composer.addPass(bloomPass)
    composer.addPass(new OutputPass())

    // shared textures
    glowTex = makeRadialTexture(64, [
      [0, 'rgba(255,244,214,1)'],
      [0.32, 'rgba(255,196,110,0.6)'],
      [1, 'rgba(255,150,60,0)']
    ])
    smokeTex = makeRadialTexture(64, [
      [0, 'rgba(235,240,246,0.6)'],
      [0.55, 'rgba(190,200,214,0.25)'],
      [1, 'rgba(160,174,190,0)']
    ])
    portalTex = makePortalTexture()
    flakeTex = makeFlakeTexture()
    texAssets.push(glowTex, smokeTex, portalTex, flakeTex)

    // spawn / debug ?pos=x,z,yawDeg
    let spawnKey = 'overlook'
    let spawnX = SPOTS.overlook.x
    let spawnZ = SPOTS.overlook.z
    let spawnYaw = SPOTS.overlook.yaw
    let spawnPitch = SPOTS.overlook.pitch
    if (typeof window !== 'undefined') {
      const m = new URLSearchParams(window.location.search).get('pos')
      if (m) {
        const p = m.split(',').map(Number)
        if (p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1])) {
          spawnX = p[0]
          spawnZ = p[1]
          if (p.length >= 3 && Number.isFinite(p[2])) spawnYaw = p[2]
          spawnPitch = p.length >= 4 && Number.isFinite(p[3]) ? p[3] : 0.04
          spawnKey = 'free'
        }
      }
    }
    spotKey.value = spawnKey
    ctrl.pos.set(spawnX, getHeight(spawnX, spawnZ), spawnZ)
    ctrl.yaw = spawnYaw * Math.PI / 180
    ctrl.pitch = spawnPitch
    camera.position.set(ctrl.pos.x, ctrl.pos.y + EYE, ctrl.pos.z)
    camera.rotation.set(ctrl.pitch, ctrl.yaw, 0)

    setupInput(renderer.domElement)
    buildSkyAndLights()
    buildWater()
    buildTerrain()
    buildIce()
    buildGlacier()
    loadCamp()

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
      updateArcticLife(elapsed, CLOCK_DELTA)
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
    texAssets.length = 0
    packIceTexCache = null
    cabinSmoke = []
    campfireSmoke = []
    lanternHalos = []
    flickerLights = []
    seals.length = 0
    orcas.length = 0
    reindeer.length = 0
    flames.length = 0
    sealFloe = fox = cabin = dome = igloo = tent = snowmobile = mast = null
    fire = mastBeacon = flakes = null
    portalLight = null
    portalMat = null
    moonLight = null
    waterMat = null
    skyMat = null
    renderer?.dispose()
    renderer = scene = camera = null
  }

  function spotOn(key) {
    spotOnRef?.(key)
  }

  return { init, dispose, spotOn, spotKey, spotFade }
}
