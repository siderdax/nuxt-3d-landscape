import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { Reflector } from 'three/addons/objects/Reflector.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { createGull, createGullMaterials, createPerchedGull, updateGull, updatePerchedGull } from '../models/gull'
import { makeLoft } from '../models/loft'

// ---------- constants ----------

const WATER_Y = 0
const EYE = 1.66
const MOVE_SPEED = 6.4 // always-on run speed (no walk/sprint toggle)
const RADIUS = 0.38
const ISLAND_R = 14.4
const WALK_R = 12.4

const DOCK_ANGLE = 0.85
const DOCK_POS = { x: Math.cos(DOCK_ANGLE) * 14.0, z: Math.sin(DOCK_ANGLE) * 14.0 }
const HUT_POS = { x: Math.cos(0.4) * 9.9, y: 0.48, z: Math.sin(0.4) * 9.9, yaw: 0.4 }
const SLOOP_POS = { x: 11.7, y: 0.05, z: 17.4, yaw: 0.72 }
const LH_POS = { x: -4.2, z: -3.4 }
const ARCH_POS = { x: -36, y: -0.25, z: -30, yaw: 0.55, scale: 1.12 }

const SUN_DIR = new THREE.Vector3(0.55, 0.2, -0.81).normalize()
const SUN_POS = SUN_DIR.clone().multiplyScalar(235)
const MOON_DIR = SUN_DIR

const OCEAN_MODELS = {
  dock: '/models/ocean/ocean-dock.glb',
  sloop: '/models/ocean/ocean-sloop.glb',
  hut: '/models/ocean/ocean-hut.glb',
  buoy: '/models/ocean/ocean-buoy.glb',
  arch: '/models/ocean/ocean-arch.glb'
}

// palm locations: [x, z, scale, yaw]
const PALMS = [
  [-1.2, 1.0, 1.05, 0.4],
  [2.6, -2.4, 0.95, 2.1],
  [-4.8, 3.8, 0.9, 1.2],
  [5.2, 4.6, 0.92, 4.3],
  [1.6, 7.8, 0.95, 3.1],
  [5.6, -4.8, 0.9, 5.4],
  [-5.6, 0.8, 0.86, 2.6],
  [-3.6, -7.8, 0.95, 0.9]
]

function yawToward(x, z, tx, tz) {
  return Math.atan2(-(tx - x), -(tz - z)) * 180 / Math.PI
}

function defineSpot(x, z, tx, tz, pitch) {
  return { x, z, yaw: yawToward(x, z, tx, tz), pitch }
}

// photo spots (teleport + fade veil; WASD walking still works from any spot)
const SPOTS = {
  arrival: defineSpot(-7.4, 9.0, 7.0, 2.2, 0.02),
  harbor: defineSpot(3.8, 8.0, 11.2, 16.4, 0.03),
  lighthouse: defineSpot(4.4, -10.6, -4.2, -3.4, 0.22),
  lagoon: defineSpot(-10.2, 1.6, -25, -19, -0.03),
  sunset: defineSpot(7.6, -8.4, 20, -25, 0.03),
  cove: defineSpot(-8.0, -7.8, -17, 12, 0.0)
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

function islandTopY(d) {
  return -0.52 + 2.15 * Math.pow(Math.max(0, 1 - (d / ISLAND_R) * (d / ISLAND_R)), 0.62)
}

function islandGroundY(x, z) {
  const d = Math.hypot(x, z)
  if (d >= ISLAND_R) return -0.52
  return islandTopY(d) + 0.045 * Math.sin(x * 0.85) * Math.sin(z * 0.75)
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

function makeSandTexture() {
  const S = 256
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#d8c08d'
  ctx.fillRect(0, 0, S, S)
  const rng = makeRng(4411)
  for (let i = 0; i < 2600; i++) {
    const x = rng() * S
    const y = rng() * S
    const light = rng() < 0.5
    ctx.fillStyle = light
      ? `rgba(255,246,224,${0.06 + rng() * 0.12})`
      : `rgba(118,92,58,${0.05 + rng() * 0.12})`
    const s = rng() < 0.85 ? 1 : 1.8
    ctx.fillRect(x, y, s, s)
  }
  // subtle ripples
  for (let i = 0; i < 22; i++) {
    const y = rng() * S
    ctx.strokeStyle = `rgba(255,244,220,${0.035 + rng() * 0.045})`
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.bezierCurveTo(S * 0.3, y + 4, S * 0.6, y - 4, S, y + 1)
    ctx.stroke()
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(14, 14)
  tex.anisotropy = 8
  return tex
}

function makeFrondTexture() {
  const W = 128, H = 256
  const c = document.createElement('canvas')
  c.width = W; c.height = H
  const ctx = c.getContext('2d')
  ctx.clearRect(0, 0, W, H)
  // central rib (v runs from base to tip)
  const rib = ctx.createLinearGradient(0, 0, 0, H)
  rib.addColorStop(0, 'rgba(70,116,56,0.9)')
  rib.addColorStop(1, 'rgba(96,150,70,0.95)')
  ctx.strokeStyle = rib
  ctx.lineWidth = 5
  ctx.beginPath()
  ctx.moveTo(W / 2, 0)
  ctx.lineTo(W / 2, H)
  ctx.stroke()
  // leaflets along both sides
  for (let i = 0; i < 24; i++) {
    const y = 16 + (i / 24) * (H - 28)
    const span = Math.sin(Math.PI * (0.1 + 0.9 * (y / H))) * 56 + 6
    for (const side of [-1, 1]) {
      const g = ctx.createLinearGradient(W / 2, y, W / 2 + side * span, y - 22)
      g.addColorStop(0, 'rgba(66,118,58,0.96)')
      g.addColorStop(0.65, 'rgba(90,148,66,0.92)')
      g.addColorStop(1, 'rgba(140,176,86,0.78)')
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.moveTo(W / 2, y + 5)
      ctx.quadraticCurveTo(W / 2 + side * span * 0.55, y - 13, W / 2 + side * span, y - 24)
      ctx.quadraticCurveTo(W / 2 + side * span * 0.55, y - 1, W / 2, y - 7)
      ctx.closePath()
      ctx.fill()
    }
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

// curved tapering frond ribbon in local XZ with drooping tip (+Z outward)
function makeFrondGeometry(len, width, droop, segs = 6) {
  const pos = []
  const uv = []
  const idx = []
  for (let i = 0; i <= segs; i++) {
    const t = i / segs
    const z = len * t
    const y = 0.28 * Math.sin(t * Math.PI) - droop * t * t
    const wFactor = Math.max(0.1, Math.sin(Math.PI * (0.12 + 0.88 * t)))
    const half = width * 0.5 * wFactor
    pos.push(-half, y, z, half, y, z)
    uv.push(0, t, 1, t)
    if (i < segs) {
      const a = i * 2
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  return geo
}

const FROND_GEOS = [
  makeFrondGeometry(2.9, 0.95, 0.85),
  makeFrondGeometry(2.5, 0.86, 0.68),
  makeFrondGeometry(3.25, 1.0, 1.02)
]

function cylinderBetween(a, b, rTop, rBot, mat) {
  const dir = new THREE.Vector3().subVectors(b, a)
  const len = dir.length()
  const geo = new THREE.CylinderGeometry(rTop, rBot, len, 6)
  const mesh = new THREE.Mesh(geo, mat)
  mesh.position.copy(a).addScaledVector(dir, 0.5)
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize())
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

function buildPalm(x, z, scale, yaw, frondMat, rng) {
  const g = new THREE.Group()
  g.position.set(x, islandGroundY(x, z) - 0.06, z)
  g.rotation.y = yaw
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x8a6a48, roughness: 0.92 })
  const h = 4.5 * scale
  const leanAngle = rng() * Math.PI * 2
  const lean = (0.75 + rng() * 0.55) * scale
  const P = (t) => new THREE.Vector3(
    Math.cos(leanAngle) * lean * t * t * 1.45,
    h * t,
    Math.sin(leanAngle) * lean * t * t * 1.45
  )
  const SEGS = 6
  for (let i = 0; i < SEGS; i++) {
    const t0 = i / SEGS, t1 = (i + 1) / SEGS
    const a = P(t0), b = P(t1)
    const r0 = (0.2 - 0.11 * t0) * scale
    const r1 = (0.2 - 0.11 * t1) * scale
    g.add(cylinderBetween(a, b, r1, r0, trunkMat))
  }
  const top = P(1)
  const crown = new THREE.Group()
  crown.position.copy(top)
  const frondCount = 8 + Math.floor(rng() * 3)
  for (let i = 0; i < frondCount; i++) {
    const geo = FROND_GEOS[i % FROND_GEOS.length]
    const f = new THREE.Mesh(geo, frondMat)
    f.rotation.y = (i / frondCount) * Math.PI * 2 + rng() * 0.4
    f.rotation.x = -0.18 + rng() * 0.32
    f.scale.setScalar(scale * (0.88 + rng() * 0.18))
    f.castShadow = true
    crown.add(f)
  }
  const bud = new THREE.Mesh(new THREE.SphereGeometry(0.2 * scale, 8, 6), trunkMat)
  bud.position.y = 0.05
  crown.add(bud)
  const coconutMat = new THREE.MeshStandardMaterial({ color: 0x5a4029, roughness: 0.85 })
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.4
    const nut = new THREE.Mesh(new THREE.SphereGeometry(0.13 * scale, 8, 6), coconutMat)
    nut.position.set(Math.cos(a) * 0.26 * scale, -0.13 * scale, Math.sin(a) * 0.26 * scale)
    nut.castShadow = true
    crown.add(nut)
  }
  g.add(crown)
  return { group: g, crown, phase: rng() * Math.PI * 2 }
}

function buildLighthouse(texAssets) {
  const g = new THREE.Group()
  const grp = new THREE.Group()
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x8d8578, roughness: 0.95, flatShading: true })
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf1eadc, roughness: 0.8 })
  const redMat = new THREE.MeshStandardMaterial({ color: 0xc4553c, roughness: 0.78 })
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x2c3540, roughness: 0.5, metalness: 0.45 })
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xfff1c8, emissive: 0xffb852, emissiveIntensity: 2.8, roughness: 0.25 })
  const add = (mesh, cast = true) => {
    mesh.castShadow = cast
    mesh.receiveShadow = true
    g.add(mesh)
    return mesh
  }
  const base = add(new THREE.Mesh(new THREE.CylinderGeometry(2.35, 2.8, 0.9, 12), stoneMat))
  base.position.y = 0.45
  const step2 = add(new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.9, 0.45, 12), stoneMat))
  step2.position.y = 1.05
  const tower = add(new THREE.Mesh(new THREE.CylinderGeometry(0.72, 1.28, 5.1, 20), whiteMat))
  tower.position.y = 1.25 + 2.55
  const band1 = add(new THREE.Mesh(new THREE.CylinderGeometry(0.99, 1.06, 0.85, 20), redMat))
  band1.position.y = 3.15
  const band2 = add(new THREE.Mesh(new THREE.CylinderGeometry(0.79, 0.85, 0.8, 20), redMat))
  band2.position.y = 5.25
  const cornice = add(new THREE.Mesh(new THREE.CylinderGeometry(0.74, 0.9, 0.22, 20), whiteMat))
  cornice.position.y = 6.45
  const deck = add(new THREE.Mesh(new THREE.CylinderGeometry(1.32, 1.38, 0.2, 24), darkMat))
  deck.position.y = 6.66
  // gallery railing
  for (let i = 0; i < 12; i++) {
    const th = (i / 12) * Math.PI * 2
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.62, 5), darkMat)
    post.position.set(Math.cos(th) * 1.26, 7.08, Math.sin(th) * 1.26)
    post.castShadow = true
    g.add(post)
  }
  const rail = add(new THREE.Mesh(new THREE.TorusGeometry(1.26, 0.035, 5, 28), darkMat))
  rail.rotation.x = Math.PI / 2
  rail.position.y = 7.38
  // lantern room
  const glass = add(new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.95, 12), lampMat), false)
  glass.position.y = 6.84
  for (let i = 0; i < 8; i++) {
    const th = (i / 8) * Math.PI * 2
    const mull = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.98, 0.06), darkMat)
    mull.position.set(Math.cos(th) * 0.63, 6.84, Math.sin(th) * 0.63)
    mull.rotation.y = -th + Math.PI / 2
    mull.castShadow = true
    g.add(mull)
  }
  const roof = add(new THREE.Mesh(new THREE.ConeGeometry(0.98, 0.8, 16), redMat))
  roof.position.y = 7.68
  const finial = add(new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), darkMat))
  finial.position.y = 8.15
  const rod = add(new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.65, 5), darkMat))
  rod.position.y = 8.55

  const lampLight = new THREE.PointLight(0xffc477, 30, 24, 2)
  lampLight.position.set(0, 6.85, 0)
  g.add(lampLight)

  const glowTex = makeRadialTexture(64, [
    [0, 'rgba(255,244,210,1)'],
    [0.35, 'rgba(255,196,110,0.55)'],
    [1, 'rgba(255,150,60,0)']
  ])
  texAssets.push(glowTex)
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, color: 0xffcf88, transparent: true, opacity: 0.75,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false
  }))
  halo.position.set(0, 6.85, 0)
  halo.scale.setScalar(4.6)
  g.add(halo)

  g.position.set(LH_POS.x, islandGroundY(LH_POS.x, LH_POS.z) - 0.04, LH_POS.z)
  return { group: g, lampLight, halo }
}

// ---------- water shaders ----------

const WATER_VERT = /* glsl */ `
uniform float uTime;
uniform mat4 uReflectionMatrix;
varying vec3 vWorldPos;
varying vec3 vNormalW;
varying vec4 vReflUv;
void main() {
  vec3 pos = position;
  // mirror mesh is a plane rotated -90deg about X; water geometry is baked horizontal.
  // map local (x, 0, z) -> mirror local (x, -z, 0) before projecting through textureMatrix.
  vReflUv = uReflectionMatrix * vec4(position.x, -position.z, 0.0, 1.0);
  float h = 0.0;
  float dhx = 0.0;
  float dhz = 0.0;
  {
    vec2 d = vec2(0.98, 0.20); float f = 0.18; float s = 0.9; float a = 0.2;
    float p = dot(pos.xz, d) * f + uTime * s;
    h += a * sin(p); dhx += a * f * d.x * cos(p); dhz += a * f * d.y * cos(p);
  }
  {
    vec2 d = vec2(0.30, 0.95); float f = 0.27; float s = 1.3; float a = 0.13;
    float p = dot(pos.xz, d) * f + uTime * s;
    h += a * sin(p); dhx += a * f * d.x * cos(p); dhz += a * f * d.y * cos(p);
  }
  {
    vec2 d = vec2(0.85, -0.52); float f = 0.42; float s = 1.7; float a = 0.075;
    float p = dot(pos.xz, d) * f + uTime * s;
    h += a * sin(p); dhx += a * f * d.x * cos(p); dhz += a * f * d.y * cos(p);
  }
  {
    vec2 d = vec2(-0.6, 0.8); float f = 1.05; float s = 2.6; float a = 0.03;
    float p = dot(pos.xz, d) * f + uTime * s;
    h += a * sin(p); dhx += a * f * d.x * cos(p); dhz += a * f * d.y * cos(p);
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
uniform vec3 uShallow;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform sampler2D tReflection;
varying vec3 vWorldPos;
varying vec3 vNormalW;
varying vec4 vReflUv;
void main() {
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 N = normalize(vNormalW);
  float fres = pow(1.0 - abs(dot(N, V)), 3.0);
  float wx = vWorldPos.x;
  float wz = vWorldPos.z;
  float d = length(vWorldPos.xz);
  float pattern = sin(wx * 0.35 + wz * 0.28) * sin(wz * 0.4 + wx * 0.15);
  vec3 col = mix(uDeep, uShallow, 0.35 + 0.2 * pattern);
  // turquoise shallows around the island
  float shallow = smoothstep(27.0, 14.0, d);
  col = mix(col, vec3(0.15, 0.6, 0.56), shallow * 0.4);
  col = mix(col, uSunColor * 0.55, fres * 0.55);
  vec3 R = reflect(-normalize(uSunDir), N);
  float rv = max(dot(R, V), 0.0);
  float spec = pow(rv, 220.0) * 2.4;
  float glint = pow(rv, 24.0) * 0.2;
  float sparkle = pow(rv, 520.0) * 4.0 * (0.55 + 0.45 * sin(wx * 2.7 + wz * 1.9 + uTime * 1.6));
  col += uSunColor * (spec + glint + sparkle);
  // shoreline foam ring
  float ang = atan(wz, wx);
  float wob = 0.16 * sin(wx * 0.9 + uTime * 0.8) + 0.12 * sin(wz * 1.1 - uTime * 0.6) + 0.06 * sin(ang * 9.0 + uTime * 0.7);
  float foamEdge = d - 13.72 - wob;
  float foam = smoothstep(0.52, 0.0, abs(foamEdge));
  foam *= 0.55 + 0.45 * sin(ang * 26.0 + uTime * 0.6);
  col = mix(col, vec3(1.0, 0.95, 0.88), foam * 0.58);
  float edge = 1.0 - smoothstep(76.0, 104.0, d);
  // planar reflection sample, perturbed by the wave normal so silhouettes ripple
  vec2 ruv = vReflUv.xy / max(vReflUv.w, 1e-4) + N.xz * 0.03;
  vec3 refl = texture2D(tReflection, clamp(ruv, 0.002, 0.998)).rgb;
  float inView = step(0.002, ruv.x) * step(ruv.x, 0.998) * step(0.002, ruv.y) * step(ruv.y, 0.998);
  float reflWeight = clamp(fres * 0.78 + 0.1, 0.0, 0.52);
  reflWeight *= edge * inView * (1.0 - shallow * 0.58) * (1.0 - foam * 0.75);
  col = mix(col, refl * vec3(0.88, 0.83, 0.75), reflWeight);
  float alpha = clamp((0.56 + fres * 0.2 + foam * 0.3) * edge, 0.0, 0.94);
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
uniform vec3 uSunDir;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  float h = clamp(d.y, 0.0, 1.0);
  vec3 horizon = vec3(1.05, 0.5, 0.28);
  vec3 mid = vec3(0.36, 0.17, 0.34);
  vec3 zenith = vec3(0.045, 0.05, 0.16);
  vec3 col = mix(horizon, mid, smoothstep(0.0, 0.32, h));
  col = mix(col, zenith, smoothstep(0.28, 0.95, h));
  vec3 sd = normalize(uSunDir);
  float s = max(dot(d, sd), 0.0);
  col += vec3(1.7, 0.88, 0.42) * (pow(s, 90.0) * 0.55 + pow(s, 12.0) * 0.2);
  // layered sunset cloud streaks near the horizon
  if (d.y > 0.0) {
    vec2 sp = d.xz / (d.y + 0.24);
    float n = sin(sp.x * 1.1 + sin(sp.y * 0.85 + 0.6) * 1.7) * 0.5 + 0.5;
    n *= sin(sp.y * 1.9 - sp.x * 0.5 + 1.9) * 0.5 + 0.5;
    n += 0.35 * (sin(sp.x * 3.3 + sp.y * 2.2 + 0.4) * 0.5 + 0.5);
    float cloud = smoothstep(0.52, 0.92, n) * smoothstep(0.015, 0.08, d.y) * (1.0 - smoothstep(0.42, 0.8, d.y));
    vec3 cloudCol = mix(vec3(0.36, 0.14, 0.25), vec3(1.18, 0.56, 0.34), pow(1.0 - clamp(d.y * 2.0, 0.0, 1.0), 1.5));
    cloudCol = mix(cloudCol, vec3(1.55, 0.86, 0.48), pow(s, 5.0) * 0.7);
    col = mix(col, cloudCol, cloud * 0.62);
  }
  // below horizon: dim sea haze
  col = mix(vec3(0.08, 0.15, 0.19), col, smoothstep(-0.12, 0.015, d.y));
  gl_FragColor = vec4(col, 1.0);
}
`

// ---------- animal meshes ----------

function makeFishGeometry() {
  const body = new THREE.ConeGeometry(0.15, 0.62, 6)
  body.rotateZ(-Math.PI / 2)
  const tail = new THREE.ConeGeometry(0.17, 0.3, 4)
  tail.rotateZ(Math.PI / 2)
  tail.translate(-0.42, 0, 0)
  return mergeGeometries([body, tail])
}

function makeTurtleMesh() {
  const group = new THREE.Group()
  const skinMat = new THREE.MeshStandardMaterial({ color: 0x6f8f5c, roughness: 0.72 })
  const shellMat = new THREE.MeshStandardMaterial({ color: 0x6b5638, roughness: 0.62 })
  const shellRimMat = new THREE.MeshStandardMaterial({ color: 0xc7b089, roughness: 0.75 })
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1a1c1a, roughness: 0.35 })

  // body + neck + head as one loft (points +X)
  const body = new THREE.Mesh(makeLoft([
    { x: -0.78, cy: 0.0, ry: 0.1, rz: 0.16 },
    { x: -0.55, cy: 0.02, ry: 0.28, rz: 0.42 },
    { x: -0.1, cy: 0.05, ry: 0.4, rz: 0.56 },
    { x: 0.36, cy: 0.06, ry: 0.34, rz: 0.48 },
    { x: 0.62, cy: 0.12, ry: 0.19, rz: 0.23 },
    { x: 0.82, cy: 0.18, ry: 0.14, rz: 0.16 },
    { x: 0.98, cy: 0.21, ry: 0.17, rz: 0.19 },
    { x: 1.15, cy: 0.2, ry: 0.12, rz: 0.13 },
    { x: 1.25, cy: 0.19, ry: 0.035, rz: 0.05 }
  ], 14), skinMat)
  body.castShadow = true
  group.add(body)

  // carapace accent
  const shell = new THREE.Mesh(new THREE.SphereGeometry(0.62, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), shellMat)
  shell.scale.set(1.25, 0.56, 1.02)
  shell.position.set(-0.08, 0.2, 0)
  shell.castShadow = true
  group.add(shell)
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.63, 0.045, 6, 20), shellRimMat)
  rim.rotation.x = Math.PI / 2
  rim.scale.set(1.22, 1.0, 1)
  rim.position.set(-0.08, 0.2, 0)
  group.add(rim)

  // eyes (small accents)
  for (const side of [1, -1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 6), darkMat)
    eye.position.set(1.12, 0.26, side * 0.14)
    group.add(eye)
  }

  // flippers: flattened cones on pivots
  const flippers = []
  const finGeo = new THREE.ConeGeometry(0.2, 0.8, 5)
  finGeo.rotateX(Math.PI / 2) // point along +Z?
  const addFlipper = (x, side, scale) => {
    const pivot = new THREE.Group()
    pivot.position.set(x, 0.02, side * 0.36)
    const fin = new THREE.Mesh(finGeo, skinMat)
    // geometry currently points -Z for base? rotateX(PI/2) maps +Y tip -> +Z
    fin.rotation.x = side > 0 ? -Math.PI / 2 : Math.PI / 2
    fin.scale.set(1.2 * scale, 1, 0.5 * scale)
    fin.position.z = side * 0.36 * scale
    fin.castShadow = true
    pivot.add(fin)
    group.add(pivot)
    flippers.push({ pivot, side, front: x > 0.2, phase: x })
  }
  addFlipper(0.3, 1, 1.0)
  addFlipper(0.3, -1, 1.0)
  addFlipper(-0.42, 1, 0.62)
  addFlipper(-0.42, -1, 0.62)
  return { group, flippers }
}

function makeMantaMesh() {
  const group = new THREE.Group()
  const mat = new THREE.MeshStandardMaterial({ color: 0x293d4e, roughness: 0.55, metalness: 0.05 })
  const bellyMat = new THREE.MeshStandardMaterial({ color: 0x93a6b2, roughness: 0.7 })
  const body = new THREE.Mesh(makeLoft([
    { x: -0.95, cy: 0.0, ry: 0.04, rz: 0.05 },
    { x: -0.7, cy: 0.02, ry: 0.12, rz: 0.16 },
    { x: -0.25, cy: 0.06, ry: 0.24, rz: 0.42 },
    { x: 0.2, cy: 0.09, ry: 0.26, rz: 0.62 },
    { x: 0.55, cy: 0.08, ry: 0.18, rz: 0.5 },
    { x: 0.8, cy: 0.05, ry: 0.08, rz: 0.24 }
  ], 14), mat)
  group.add(body)
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 6), bellyMat)
  belly.scale.set(1.5, 0.22, 1.2)
  belly.position.set(0.05, 0.28, 0)
  group.add(belly)

  // wing sheets on pivots (extend along ±Z)
  const wingShape = (side) => {
    const s = new THREE.Shape()
    s.moveTo(0.65, 0)
    s.quadraticCurveTo(0.55, 1.3, 0.05, 2.35)
    s.quadraticCurveTo(-0.25, 2.55, -0.55, 2.2)
    s.quadraticCurveTo(-0.85, 1.5, -0.95, 0.6)
    s.quadraticCurveTo(-0.9, 0.15, -0.7, 0)
    s.closePath()
    const g = new THREE.ShapeGeometry(s, 10)
    g.rotateX(-Math.PI / 2) // XY -> XZ plane (shape +Y -> -Z)
    if (side < 0) g.scale(1, 1, -1)
    return g
  }
  const wings = []
  for (const side of [1, -1]) {
    const pivot = new THREE.Group()
    const mesh = new THREE.Mesh(wingShape(side), mat)
    mesh.material.side = THREE.DoubleSide
    pivot.add(mesh)
    group.add(pivot)
    wings.push({ pivot, side })
  }
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.05, 1.2, 4), mat)
  tail.rotation.z = Math.PI / 2
  tail.position.set(-1.55, 0.02, 0)
  group.add(tail)
  return { group, wings }
}

function makeDolphinMesh() {
  const group = new THREE.Group()
  const mat = new THREE.MeshStandardMaterial({ color: 0x4c6f8f, roughness: 0.42, metalness: 0.06 })
  const bellyMat = new THREE.MeshStandardMaterial({ color: 0xb9c8d2, roughness: 0.6 })
  const body = new THREE.Mesh(makeLoft([
    { x: -1.05, cy: 0.0, ry: 0.05, rz: 0.07 },
    { x: -0.85, cy: 0.0, ry: 0.12, rz: 0.16 },
    { x: -0.5, cy: 0.02, ry: 0.24, rz: 0.3 },
    { x: -0.1, cy: 0.03, ry: 0.34, rz: 0.36 },
    { x: 0.28, cy: 0.02, ry: 0.3, rz: 0.3 },
    { x: 0.62, cy: -0.02, ry: 0.17, rz: 0.18 },
    { x: 0.88, cy: -0.05, ry: 0.09, rz: 0.11 },
    { x: 1.05, cy: -0.07, ry: 0.035, rz: 0.05 }
  ], 14), mat)
  group.add(body)
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 6), bellyMat)
  belly.scale.set(1.6, 0.32, 0.85)
  belly.position.set(0.12, -0.22, 0)
  group.add(belly)
  // dorsal fin
  const dorsal = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.62, 5), mat)
  dorsal.scale.set(1, 1, 0.35)
  dorsal.rotation.x = 0.28
  dorsal.position.set(-0.08, 0.52, 0)
  group.add(dorsal)
  // flippers + fluke
  for (const side of [1, -1]) {
    const fin = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.55, 5), mat)
    fin.scale.set(0.45, 1, 1)
    fin.rotation.x = side * 1.15
    fin.position.set(0.36, -0.22, side * 0.42)
    group.add(fin)
  }
  const fluke = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.5, 4), mat)
  fluke.scale.set(0.25, 1, 1)
  fluke.rotation.z = Math.PI / 2
  fluke.rotation.y = Math.PI / 4
  fluke.position.set(-1.16, 0, 0)
  group.add(fluke)
  return { group }
}

// ---------- scene ----------

export function useOceanScene(containerRef) {
  let renderer, scene, camera, frame, disposed = false, composer, bloomPass
  let waterMat = null
  let waterReflector = null
  let skyMat = null
  let gullMaterials = null
  let lighthouse = null
  let dock = null
  let hut = null
  let sloop = null
  let arch = null
  const buoys = []
  const dockLights = []
  const hutSmoke = []
  const fishSchools = []
  const turtles = []
  const mantas = []
  const dolphins = []
  const gulls = []
  const perchedGulls = []
  const palms = []
  const texAssets = []
  let cleanupInput = null
  let lampFlicker = []

  const spotKey = ref('arrival')
  const spotFade = ref(false)
  let spotTimers = []
  let spotOnRef = null

  const ctrl = {
    yaw: 0, pitch: 0.02,
    pos: new THREE.Vector3(),
    vel: new THREE.Vector3(),
    keys: new Set(),
    drag: false, lx: 0, ly: 0,
    bob: 0, bobAmp: 0
  }

  // obstacle circles for walking collision (lighthouse, hut, palm trunks)
  const obstacles = [
    { x: LH_POS.x, z: LH_POS.z, r: 2.65 },
    { x: HUT_POS.x, z: HUT_POS.z, r: 2.45 }
  ]
  for (const [x, z] of PALMS) obstacles.push({ x, z, r: 0.32 })

  function walkable(x, z) {
    if (x * x + z * z > WALK_R * WALK_R) return false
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
      ctrl.pos.set(s.x, islandGroundY(s.x, s.z), s.z)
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

    const gy = islandGroundY(ctrl.pos.x, ctrl.pos.z)
    ctrl.pos.y += (gy - ctrl.pos.y) * Math.min(1, 12 * dt)
    camera.position.set(ctrl.pos.x, ctrl.pos.y + EYE, ctrl.pos.z)
    camera.rotation.set(ctrl.pitch, ctrl.yaw, 0)
  }

  // ---------- world ----------

  function buildSkyAndLights() {
    skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      uniforms: { uSunDir: { value: SUN_DIR } },
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      fog: false
    })
    const sky = new THREE.Mesh(new THREE.SphereGeometry(260, 32, 20), skyMat)
    sky.renderOrder = -999
    sky.frustumCulled = false
    scene.add(sky)

    const glowTex = makeRadialTexture(128, [
      [0, 'rgba(255,250,235,1)'],
      [0.18, 'rgba(255,220,160,0.55)'],
      [0.5, 'rgba(255,170,90,0.16)'],
      [1, 'rgba(255,160,90,0)']
    ])
    texAssets.push(glowTex)
    const sunHalo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: new THREE.Color().setRGB(0.95, 0.55, 0.3),
      transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false, fog: false
    }))
    sunHalo.position.copy(SUN_POS)
    sunHalo.scale.setScalar(44)
    sunHalo.renderOrder = 2
    scene.add(sunHalo)
    const sunCore = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: new THREE.Color().setRGB(1.45, 1.05, 0.62),
      transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false, fog: false
    }))
    sunCore.position.copy(SUN_POS)
    sunCore.scale.setScalar(13)
    sunCore.renderOrder = 3
    scene.add(sunCore)

    scene.add(new THREE.AmbientLight(0x45406b, 0.62))
    scene.add(new THREE.HemisphereLight(0xbfe8ff, 0x0a3444, 0.6))
    const sunLight = new THREE.DirectionalLight(0xffc890, 2.35)
    sunLight.position.copy(SUN_DIR).multiplyScalar(80)
    sunLight.castShadow = true
    sunLight.shadow.mapSize.set(1024, 1024)
    sunLight.shadow.camera.left = -24
    sunLight.shadow.camera.right = 24
    sunLight.shadow.camera.top = 24
    sunLight.shadow.camera.bottom = -24
    sunLight.shadow.camera.near = 10
    sunLight.shadow.camera.far = 190
    sunLight.shadow.bias = -0.0005
    sunLight.shadow.normalBias = 0.03
    scene.add(sunLight)
    scene.add(sunLight.target)
    const fill = new THREE.DirectionalLight(0x8fa6d8, 0.35)
    fill.position.set(-30, 22, 26)
    scene.add(fill)
  }

  function buildWater() {
    // hidden Reflector renders the mirrored scene; the visible water shader samples it
    // so the underwater reef/floor stays visible through the transparent water
    const mirror = new Reflector(new THREE.PlaneGeometry(220, 220), {
      clipBias: 0.003,
      textureWidth: 1024,
      textureHeight: 1024,
      color: 0xffffff
    })
    mirror.rotation.x = -Math.PI / 2
    mirror.position.set(0, WATER_Y, 0)
    mirror.material.colorWrite = false
    mirror.material.depthWrite = false
    mirror.frustumCulled = false
    scene.add(mirror)
    waterReflector = mirror
    camera.layers.enable(1)
    mirror.getReflectionCamera(camera).layers.set(0)

    waterMat = new THREE.ShaderMaterial({
      vertexShader: WATER_VERT,
      fragmentShader: WATER_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uDeep: { value: new THREE.Color(0x0b4258) },
        uShallow: { value: new THREE.Color(0x1c8b8d) },
        uSunDir: { value: SUN_DIR },
        uSunColor: { value: new THREE.Color(0xffc890) },
        uReflectionMatrix: mirror.material.uniforms.textureMatrix,
        tReflection: { value: mirror.getRenderTarget().texture }
      },
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false
    })

    const geo = new THREE.PlaneGeometry(220, 220, 84, 84)
    geo.rotateX(-Math.PI / 2)
    const water = new THREE.Mesh(geo, waterMat)
    water.position.y = WATER_Y
    water.layers.set(1) // never rendered inside its own mirror pass
    water.frustumCulled = false
    scene.add(water)
  }

  function buildIslandAndReef() {
    const rng = makeRng(9271)
    const sandTex = makeSandTexture()
    texAssets.push(sandTex)
    const col = new THREE.Color()
    const drySand = new THREE.Color(0xd9c18d)
    const wetSand = new THREE.Color(0xa98d60)
    const seaBed = new THREE.Color(0x33565a)

    // island terrain (radial dome, sloping into the bay past the shoreline)
    {
      const geo = new THREE.PlaneGeometry(40, 40, 96, 96)
      geo.rotateX(-Math.PI / 2)
      const pos = geo.attributes.position
      const colors = new Float32Array(pos.count * 3)
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i)
        const z = pos.getZ(i)
        const d = Math.hypot(x, z)
        let y
        if (d <= ISLAND_R) {
          y = islandGroundY(x, z)
        } else {
          y = -0.56 - sstep(ISLAND_R, 25, d) * 2.3
        }
        pos.setY(i, y)
        if (y < -0.15) col.copy(seaBed).lerp(wetSand, 0.25 * Math.max(0, 1 + y))
        else if (y < 0.45) col.copy(wetSand).lerp(drySand, sstep(-0.05, 0.45, y))
        else col.copy(drySand).lerp(wetSand, 0.12 * Math.sin(x * 0.7) * Math.sin(z * 0.6))
        colors[i * 3] = col.r
        colors[i * 3 + 1] = col.g
        colors[i * 3 + 2] = col.b
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
      geo.computeVertexNormals()
      const island = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
        map: sandTex, bumpMap: sandTex, bumpScale: 0.14, vertexColors: true, roughness: 0.94, metalness: 0
      }))
      island.receiveShadow = true
      scene.add(island)
    }

    // sea floor plate for the reef ring
    {
      const geo = new THREE.PlaneGeometry(170, 170)
      geo.rotateX(-Math.PI / 2)
      const floorTex = makeSandTexture()
      floorTex.repeat.set(30, 30)
      texAssets.push(floorTex)
      const floor = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
        map: floorTex, color: 0x7a8c7e, roughness: 0.96, metalness: 0
      }))
      floor.position.y = -3.2
      floor.receiveShadow = true
      scene.add(floor)
    }

    // shoreline rocks
    {
      const N = 32
      const rockMat = new THREE.MeshStandardMaterial({ color: 0x6f6a5e, roughness: 0.95, flatShading: true })
      const rockGeo = new THREE.DodecahedronGeometry(1, 0)
      const rocks = new THREE.InstancedMesh(rockGeo, rockMat, N)
      const dummy = new THREE.Object3D()
      let placed = 0
      for (let i = 0; i < N && placed < N; i++) {
        const a = (i / N) * Math.PI * 2 + (rng() - 0.5) * 0.12
        if (Math.abs(Math.atan2(Math.sin(a - DOCK_ANGLE), Math.cos(a - DOCK_ANGLE))) < 0.24) continue
        const r = 13.8 + rng() * 1.8
        const s = 0.45 + rng() * 0.85
        dummy.position.set(Math.cos(a) * r, -0.16 + rng() * 0.34, Math.sin(a) * r)
        dummy.rotation.set(rng() * 0.6, rng() * Math.PI * 2, rng() * 0.6)
        dummy.scale.set(s * (0.8 + rng() * 0.5), s * (0.55 + rng() * 0.4), s * (0.8 + rng() * 0.5))
        dummy.updateMatrix()
        rocks.setMatrixAt(placed++, dummy.matrix)
      }
      rocks.count = placed
      rocks.instanceMatrix.needsUpdate = true
      rocks.castShadow = true
      rocks.receiveShadow = true
      scene.add(rocks)
    }

    // coral branches
    {
      const coralGeo = new THREE.CylinderGeometry(0.06, 0.2, 1.0, 5)
      coralGeo.translate(0, 0.5, 0)
      const coralMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.68, metalness: 0.04 })
      const palette = [0xff7f9a, 0xffa45c, 0x8ad8c0, 0xc48cff, 0xffd46a, 0xff6a6a]
      const N = 112
      const corals = new THREE.InstancedMesh(coralGeo, coralMat, N)
      const dummy = new THREE.Object3D()
      const cObj = new THREE.Color()
      let placed = 0
      for (let c = 0; c < 26; c++) {
        const baseAngle = (c / 26) * Math.PI * 2 + rng() * 0.2
        const baseRadius = 15.6 + rng() * 12.8
        const cx = Math.cos(baseAngle) * baseRadius
        const cz = Math.sin(baseAngle) * baseRadius
        const baseY = -2.45 + rng() * 0.45
        const color = new THREE.Color(palette[Math.floor(rng() * palette.length)])
        const branches = 3 + Math.floor(rng() * 3)
        for (let b = 0; b < branches && placed < N; b++) {
          const off = 0.85
          dummy.position.set(cx + (rng() - 0.5) * off * 1.7, baseY, cz + (rng() - 0.5) * off * 1.7)
          dummy.rotation.set((rng() - 0.5) * 1.1, rng() * Math.PI * 2, (rng() - 0.5) * 1.1)
          const sc = 0.7 + rng() * 0.95
          dummy.scale.set(sc * 0.9, sc, sc * 0.9)
          dummy.updateMatrix()
          corals.setMatrixAt(placed, dummy.matrix)
          cObj.copy(color).offsetHSL((rng() - 0.5) * 0.04, 0, (rng() - 0.5) * 0.08)
          corals.setColorAt(placed, cObj)
          placed++
        }
      }
      corals.count = placed
      corals.instanceMatrix.needsUpdate = true
      if (corals.instanceColor) corals.instanceColor.needsUpdate = true
      corals.frustumCulled = false
      scene.add(corals)
    }

    // round brain corals
    {
      const geo = new THREE.IcosahedronGeometry(0.42, 1)
      const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75, flatShading: true })
      const palette = [0xf6c8a8, 0xe79aa8, 0x9fd8c2, 0xf2dd95, 0xbc9fe0]
      const N = 42
      const mesh = new THREE.InstancedMesh(geo, mat, N)
      const dummy = new THREE.Object3D()
      for (let i = 0; i < N; i++) {
        const a = (i / N) * Math.PI * 2 + rng() * 0.3
        const r = 15.2 + rng() * 13.5
        dummy.position.set(Math.cos(a) * r, -2.35 + rng() * 0.35, Math.sin(a) * r)
        dummy.rotation.set(rng() * 0.5, rng() * 6.28, rng() * 0.5)
        const sc = 0.65 + rng() * 0.85
        dummy.scale.set(sc * 1.35, sc * 0.7, sc * 1.35)
        dummy.updateMatrix()
        mesh.setMatrixAt(i, dummy.matrix)
        mesh.setColorAt(i, new THREE.Color(palette[Math.floor(rng() * palette.length)]))
      }
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
      mesh.frustumCulled = false
      scene.add(mesh)
    }

    // kelp strands
    {
      const geo = new THREE.ConeGeometry(0.075, 2.9, 4)
      geo.translate(0, 1.45, 0)
      const mat = new THREE.MeshStandardMaterial({ color: 0x2c5a3d, roughness: 0.85 })
      const N = 74
      const mesh = new THREE.InstancedMesh(geo, mat, N)
      const dummy = new THREE.Object3D()
      for (let i = 0; i < N; i++) {
        const a = (i / N) * Math.PI * 2 + (rng() - 0.5) * 0.2
        const r = 14.8 + rng() * 14
        dummy.position.set(Math.cos(a) * r, -2.75, Math.sin(a) * r)
        dummy.rotation.set((rng() - 0.5) * 0.3, rng() * 6.28, (rng() - 0.5) * 0.3)
        const sc = 0.75 + rng() * 0.55
        dummy.scale.set(sc, sc * (0.75 + rng() * 0.45), sc)
        dummy.updateMatrix()
        mesh.setMatrixAt(i, dummy.matrix)
      }
      mesh.instanceMatrix.needsUpdate = true
      mesh.frustumCulled = false
      scene.add(mesh)
    }

    // fish schools (three instanced schools orbiting reef centers)
    {
      const fishGeo = makeFishGeometry()
      const fishMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45, metalness: 0.15 })
      const defs = [
        { cx: 22.5, cz: 9.5, radius: 5.6, squash: 0.8, y: -1.05, speed: 0.3, count: 26, colors: [0xff9a4a, 0xffcf5a, 0xff7a5a] },
        { cx: -21.5, cz: 5.5, radius: 6.4, squash: 0.78, y: -1.2, speed: -0.24, count: 24, colors: [0x52d0e0, 0x7fe0c0, 0xffb86a] },
        { cx: 1.5, cz: -22.5, radius: 6.2, squash: 0.82, y: -1.0, speed: 0.26, count: 24, colors: [0xf3d36b, 0xff8a5a, 0x9adcf5] }
      ]
      for (const cfg of defs) {
        const mesh = new THREE.InstancedMesh(fishGeo, fishMat, cfg.count)
        mesh.frustumCulled = false
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
        for (let i = 0; i < cfg.count; i++) {
          mesh.setColorAt(i, new THREE.Color(cfg.colors[i % cfg.colors.length]))
        }
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
        scene.add(mesh)
        fishSchools.push({ mesh, cfg, dummy: new THREE.Object3D() })
      }
    }

    // sea turtles
    for (const [i, cfg] of [
      { cx: 0, cz: 0, radius: 20.5, speed: 0.12, dir: 1, y: -0.32, phase: 0.4, scale: 1.25 },
      { cx: 1, cz: -3, radius: 25.0, speed: 0.096, dir: -1, y: -0.4, phase: 2.6, scale: 1.1 }
    ].entries()) {
      const t = makeTurtleMesh()
      t.group.scale.setScalar(cfg.scale)
      scene.add(t.group)
      turtles.push({ ...t, ...cfg, phase: cfg.phase + i * 0.4 })
    }

    // manta rays
    for (const cfg of [
      { cx: -8, cz: 0, radius: 25.5, speed: 0.1, dir: 1, y: -0.95, phase: 1.1, scale: 1.45 },
      { cx: 2, cz: -5, radius: 31.0, speed: 0.075, dir: -1, y: -1.15, phase: 4.2, scale: 1.25 }
    ]) {
      const m = makeMantaMesh()
      m.group.scale.setScalar(cfg.scale)
      scene.add(m.group)
      mantas.push({ ...m, ...cfg, phase: cfg.phase })
    }

    // leaping dolphins
    for (const cfg of [
      { cx: 3, cz: 2, radius: 31.0, speed: 0.11, dir: 1, phase: 0.2, scale: 1.35 },
      { cx: -4, cz: -2, radius: 35.0, speed: 0.085, dir: -1, phase: 2.4, scale: 1.2 }
    ]) {
      const d = makeDolphinMesh()
      d.group.scale.setScalar(cfg.scale)
      scene.add(d.group)
      dolphins.push({ ...d, ...cfg })
    }
  }

  function buildPalmsAndLighthouse() {
    const frondTex = makeFrondTexture()
    texAssets.push(frondTex)
    const frondMat = new THREE.MeshStandardMaterial({
      map: frondTex, alphaTest: 0.32, side: THREE.DoubleSide, roughness: 0.82, metalness: 0
    })
    const rng = makeRng(5521)
    for (const [x, z, scale, yaw] of PALMS) {
      const palm = buildPalm(x, z, scale, yaw, frondMat, rng)
      scene.add(palm.group)
      palms.push(palm)
    }
    lighthouse = buildLighthouse(texAssets)
    scene.add(lighthouse.group)
    lampFlicker.push({ light: lighthouse.lampLight, base: lighthouse.lampLight.intensity, phase: 0.6 })
  }

  function loadOceanAssets() {
    const loader = new GLTFLoader()
    const load = (url) => loader.loadAsync(url)
    const UP = new THREE.Vector3(0, 1, 0)
    const smokeTex = makeRadialTexture(64, [
      [0, 'rgba(238,233,224,0.65)'],
      [0.55, 'rgba(198,192,184,0.28)'],
      [1, 'rgba(170,166,160,0)']
    ])
    texAssets.push(smokeTex)

    const addWarmLight = (parent, x, y, z, intensity, distance, color = 0xffbe7c) => {
      const light = new THREE.PointLight(color, intensity, distance, 2)
      light.position.set(x, y, z)
      parent.add(light)
      lampFlicker.push({ light, base: intensity, phase: Math.random() * 6 })
      return light
    }

    const plantPerched = (parent, x, y, z, yaw, scale, phase) => {
      if (!gullMaterials) return
      const pg = createPerchedGull(gullMaterials)
      pg.group.position.set(x, y, z)
      pg.group.rotation.y = yaw
      pg.group.scale.setScalar(scale)
      parent.add(pg.group)
      perchedGulls.push({ ...pg, phase })
    }

    // weathered sea arch on the horizon
    load(OCEAN_MODELS.arch).then((gltf) => {
      if (disposed) return
      const group = gltf.scene
      group.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true } })
      group.position.set(ARCH_POS.x, ARCH_POS.y, ARCH_POS.z)
      group.rotation.y = ARCH_POS.yaw
      group.scale.setScalar(ARCH_POS.scale)
      scene.add(group)
      arch = { group }
    }).catch((err) => console.warn('[ocean] arch GLB failed to load', err))

    // timber pier reaching out from the harbor beach
    load(OCEAN_MODELS.dock).then((gltf) => {
      if (disposed) return
      const group = gltf.scene
      group.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true } })
      const dirX = Math.cos(DOCK_ANGLE)
      const dirZ = Math.sin(DOCK_ANGLE)
      const yaw = Math.atan2(dirX, dirZ)
      group.position.set(DOCK_POS.x, 0, DOCK_POS.z)
      group.rotation.y = yaw
      scene.add(group)
      dock = { group, x: DOCK_POS.x, z: DOCK_POS.z, dirX, dirZ, yaw }
      addWarmLight(group, -0.55, 1.84, 2.0, 12, 10, 0xffb970)
      addWarmLight(group, 0.55, 1.84, 8.4, 13, 11, 0xffb970)
      plantPerched(group, -0.99, 1.8, 9.55, 0.5, 1.2, 0.3)
      plantPerched(group, 0.99, 1.8, 9.55, 2.4, 1.1, 2.2)
    }).catch((err) => console.warn('[ocean] dock GLB failed to load', err))

    // beach harbor hut
    load(OCEAN_MODELS.hut).then((gltf) => {
      if (disposed) return
      const group = gltf.scene
      group.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true } })
      group.position.set(HUT_POS.x, HUT_POS.y, HUT_POS.z)
      group.rotation.y = HUT_POS.yaw
      scene.add(group)
      hut = { group, ...HUT_POS }
      addWarmLight(group, 0.55, 2.0, 1.55, 14, 10, 0xffb46c)
      const smokeBase = new THREE.Vector3(1.15, 4.95, -0.78).applyAxisAngle(UP, HUT_POS.yaw).add(group.position)
      for (let i = 0; i < 6; i++) {
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({
          map: smokeTex, color: 0xe0d2bc, transparent: true, opacity: 0.2, depthWrite: false
        }))
        sp.position.copy(smokeBase)
        sp.scale.setScalar(0.75)
        scene.add(sp)
        hutSmoke.push({ sprite: sp, base: smokeBase.clone(), phase: i / 6 })
      }
      plantPerched(group, 0.85, 4.13, 0.05, 0.35, 1.2, 1.1)
    }).catch((err) => console.warn('[ocean] hut GLB failed to load', err))

    // cedar sailing sloop moored alongside the pier end
    load(OCEAN_MODELS.sloop).then((gltf) => {
      if (disposed) return
      const group = gltf.scene
      group.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true } })
      group.position.set(SLOOP_POS.x, SLOOP_POS.y, SLOOP_POS.z)
      group.rotation.y = SLOOP_POS.yaw
      scene.add(group)
      sloop = { group, baseX: SLOOP_POS.x, baseY: SLOOP_POS.y, baseZ: SLOOP_POS.z, baseYaw: SLOOP_POS.yaw, phase: 0.8 }
      addWarmLight(group, 0, 1.55, -3.0, 7.5, 8, 0xffb970)
      plantPerched(group, 0.5, 1.53, -3.12, 2.6, 1.08, 3.3)
    }).catch((err) => console.warn('[ocean] sloop GLB failed to load', err))

    // bobbing harbor buoys marking the channel approach
    load(OCEAN_MODELS.buoy).then((gltf) => {
      if (disposed) return
      const template = gltf.scene
      template.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true } })
      const defs = [
        { x: -17.5, z: 15.5, yaw: 0.4, phase: 0.2 },
        { x: 26.0, z: 5.5, yaw: 2.1, phase: 2.0 }
      ]
      const glowTex = makeRadialTexture(64, [
        [0, 'rgba(255,244,214,1)'],
        [0.32, 'rgba(255,196,110,0.62)'],
        [1, 'rgba(255,150,60,0)']
      ])
      texAssets.push(glowTex)
      defs.forEach((def, i) => {
        const group = i === 0 ? template : template.clone(true)
        group.position.set(def.x, 0.04, def.z)
        group.rotation.y = def.yaw
        scene.add(group)
        const light = addWarmLight(group, 0, 2.35, 0, 18, 13, 0xffc070)
        const halo = new THREE.Sprite(new THREE.SpriteMaterial({
          map: glowTex, color: 0xffb860, transparent: true, opacity: 0.55,
          blending: THREE.AdditiveBlending, depthWrite: false
        }))
        halo.position.set(0, 2.36, 0)
        halo.scale.setScalar(2.6)
        group.add(halo)
        buoys.push({ group, baseX: def.x, baseZ: def.z, baseY: 0.04, baseYaw: def.yaw, phase: def.phase, light, halo })
      })
    }).catch((err) => console.warn('[ocean] buoy GLB failed to load', err))
  }

  function createFauna() {
    if (!gullMaterials) return
    const cfgs = [
      { cx: 0, cy: 12.5, cz: -5, r: 10.5, speed: 0.32, phase: 0, scale: 1.15 },
      { cx: 22, cy: 10, cz: 6, r: 14, speed: 0.24, phase: 2.2, scale: 1.25 },
      { cx: -8, cy: 9.5, cz: 8, r: 12, speed: 0.28, phase: 4.1, scale: 1.05 },
      { cx: 4, cy: 16, cz: 12, r: 16, speed: 0.2, phase: 5.4, scale: 1.35 },
      { cx: 12, cy: 13, cz: -10, r: 13, speed: 0.26, phase: 1.3, scale: 1.1 }
    ]
    for (const cfg of cfgs) {
      const g = createGull(gullMaterials)
      g.group.scale.setScalar(cfg.scale)
      scene.add(g.group)
      gulls.push({ ...g, cfg })
    }
  }

  // ---------- animation ----------

  function updateOceanLife(elapsed, dt) {
    if (waterMat) waterMat.uniforms.uTime.value = elapsed
    if (lighthouse) {
      lighthouse.halo.material.opacity = 0.62 + 0.12 * Math.sin(elapsed * 2.1)
    }
    for (const f of lampFlicker) {
      f.light.intensity = f.base * (0.94 + 0.06 * Math.sin(elapsed * 6.3 + f.phase) + 0.04 * Math.sin(elapsed * 13.1 + f.phase * 1.7))
    }
    for (const p of palms) {
      p.crown.rotation.z = Math.sin(elapsed * 0.8 + p.phase) * 0.032
      p.crown.rotation.x = Math.sin(elapsed * 0.62 + p.phase * 1.3) * 0.022
    }
    if (sloop) {
      const s = sloop
      s.group.position.y = s.baseY + Math.sin(elapsed * 0.95 + s.phase) * 0.055
      s.group.rotation.y = s.baseYaw + Math.sin(elapsed * 0.28 + s.phase) * 0.025
      s.group.rotation.x = Math.sin(elapsed * 0.78 + s.phase) * 0.028
      s.group.rotation.z = Math.sin(elapsed * 0.66 + s.phase * 1.2) * 0.022
    }
    for (const b of buoys) {
      b.group.position.y = b.baseY + Math.sin(elapsed * 1.05 + b.phase) * 0.06
      b.group.rotation.y = b.baseYaw + Math.sin(elapsed * 0.4 + b.phase) * 0.07
      b.group.rotation.x = Math.sin(elapsed * 0.9 + b.phase) * 0.05
      b.halo.material.opacity = 0.48 + 0.14 * Math.sin(elapsed * 3.2 + b.phase)
    }
    for (const s of hutSmoke) {
      const f = (elapsed * 0.15 + s.phase) % 1
      s.sprite.position.set(
        s.base.x + f * 1.3 + Math.sin(elapsed * 0.6 + f * 6 + s.phase * 9) * 0.25,
        s.base.y + f * 2.7,
        s.base.z + f * 0.75 + Math.cos(elapsed * 0.5 + f * 5) * 0.22
      )
      const sc = 0.5 + f * 2.1
      s.sprite.scale.set(sc, sc, 1)
      s.sprite.material.opacity = 0.24 * Math.sin(Math.PI * f) * (1 - f * 0.4)
    }
    for (const g of gulls) {
      const c = g.cfg
      const a = elapsed * c.speed + c.phase
      g.group.position.set(c.cx + Math.cos(a) * c.r, c.cy + Math.sin(elapsed * 0.9 + c.phase) * 0.6, c.cz + Math.sin(a) * c.r)
      g.group.rotation.y = Math.atan2(-Math.cos(a), -Math.sin(a))
      g.group.rotation.z = 0.18 * Math.sin(elapsed * 0.5 + c.phase)
      updateGull(g, elapsed, 'auto', c.phase)
    }
    for (const pg of perchedGulls) updatePerchedGull(pg, elapsed)

    for (const school of fishSchools) {
      const { mesh, cfg, dummy } = school
      for (let i = 0; i < cfg.count; i++) {
        const a = elapsed * cfg.speed + (i / cfg.count) * Math.PI * 2 + Math.sin(elapsed * 0.3 + i) * 0.16
        const rr = cfg.radius + Math.sin(i * 1.7 + elapsed * 0.7) * 1.1
        const x = cfg.cx + Math.cos(a) * rr
        const z = cfg.cz + Math.sin(a) * rr * cfg.squash
        const y = cfg.y + Math.sin(elapsed * 1.3 + i * 1.1) * 0.16
        const dx = -Math.sin(a) * rr * cfg.speed
        const dz = Math.cos(a) * rr * cfg.squash * cfg.speed
        dummy.position.set(x, y, z)
        dummy.rotation.set(0, Math.atan2(-dz, dx), 0)
        dummy.scale.setScalar(0.88 + (i % 3) * 0.1)
        dummy.updateMatrix()
        mesh.setMatrixAt(i, dummy.matrix)
      }
      mesh.instanceMatrix.needsUpdate = true
    }

    for (const t of turtles) {
      const a = t.phase + t.dir * elapsed * t.speed
      const x = t.cx + Math.cos(a) * t.radius
      const z = t.cz + Math.sin(a) * t.radius
      t.group.position.set(x, t.y + Math.sin(elapsed * 0.8 + t.phase) * 0.05, z)
      const dx = -Math.sin(a) * t.dir
      const dz = Math.cos(a) * t.dir
      t.group.rotation.set(Math.sin(elapsed * 0.6 + t.phase) * 0.06, Math.atan2(-dz, dx), Math.sin(elapsed * 1.1 + t.phase) * 0.08)
      for (const f of t.flippers) {
        const amp = f.front ? 0.42 : 0.18
        f.pivot.rotation.x = f.side * Math.sin(elapsed * (f.front ? 1.7 : 1.1) + t.phase + f.phase) * amp
      }
    }

    for (const m of mantas) {
      const a = m.phase + m.dir * elapsed * m.speed
      const x = m.cx + Math.cos(a) * m.radius
      const z = m.cz + Math.sin(a) * m.radius
      m.group.position.set(x, m.y + Math.sin(elapsed * 0.55 + m.phase) * 0.12, z)
      const dx = -Math.sin(a) * m.dir
      const dz = Math.cos(a) * m.dir
      m.group.rotation.set(Math.sin(elapsed * 0.5 + m.phase) * 0.09, Math.atan2(-dz, dx), Math.sin(elapsed * 0.7 + m.phase) * 0.12)
      const flap = Math.sin(elapsed * 1.5 + m.phase) * 0.42
      for (const w of m.wings) w.pivot.rotation.x = -w.side * flap
    }

    for (const d of dolphins) {
      const a = d.phase + d.dir * elapsed * d.speed * 0.55
      const x = d.cx + Math.cos(a) * d.radius
      const z = d.cz + Math.sin(a) * d.radius
      const arc = Math.max(0, Math.sin(elapsed * 1.18 + d.phase * 2.1))
      const y = -0.85 + Math.pow(arc, 1.35) * 2.25
      const dx = -Math.sin(a) * d.dir
      const dz = Math.cos(a) * d.dir
      d.group.position.set(x, y, z)
      const heading = Math.atan2(-dz, dx)
      d.group.rotation.set(0, heading, 0)
      d.group.rotateZ((arc > 0.04 ? Math.cos(elapsed * 1.18 + d.phase * 2.1) : 0.1) * 0.55)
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
    renderer.toneMappingExposure = 1.06
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFShadowMap
    container.appendChild(renderer.domElement)

    scene = new THREE.Scene()
    scene.fog = new THREE.Fog(0xf0a176, 42, 138)
    camera = new THREE.PerspectiveCamera(width / height < 1 ? 68 : 58, width / height, 0.1, 520)
    camera.rotation.order = 'YXZ'

    composer = new EffectComposer(renderer)
    composer.setPixelRatio(dpr)
    composer.setSize(width, height)
    composer.addPass(new RenderPass(scene, camera))
    bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.3, 0.5, 0.86)
    composer.addPass(bloomPass)
    composer.addPass(new OutputPass())

    // gull materials shared by flying + perched gulls
    gullMaterials = createGullMaterials()
    texAssets.push(gullMaterials.wingTex, gullMaterials.tailTex)

    // initial spawn / debug ?pos=x,z,yawDeg
    let spawnKey = 'arrival'
    let spawnX = SPOTS.arrival.x
    let spawnZ = SPOTS.arrival.z
    let spawnYaw = SPOTS.arrival.yaw
    let spawnPitch = SPOTS.arrival.pitch
    if (typeof window !== 'undefined') {
      const m = new URLSearchParams(window.location.search).get('pos')
      if (m) {
        const p = m.split(',').map(Number)
        if (p.length >= 2 && p.every((n, i) => i < 3 ? Number.isFinite(n) : true)) {
          spawnX = p[0]
          spawnZ = p[1]
          if (p.length >= 3) spawnYaw = p[2]
          spawnPitch = 0.02
          spawnKey = 'free'
        }
      }
    }
    spotKey.value = spawnKey
    ctrl.pos.set(spawnX, islandGroundY(spawnX, spawnZ), spawnZ)
    ctrl.yaw = spawnYaw * Math.PI / 180
    ctrl.pitch = spawnPitch
    camera.position.set(ctrl.pos.x, ctrl.pos.y + EYE, ctrl.pos.z)
    camera.rotation.set(ctrl.pitch, ctrl.yaw, 0)

    setupInput(renderer.domElement)
    buildSkyAndLights()
    buildWater()
    buildIslandAndReef()
    buildPalmsAndLighthouse()
    loadOceanAssets()
    createFauna()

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
      updateOceanLife(elapsed, CLOCK_DELTA)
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
    fishSchools.length = 0
    turtles.length = 0
    mantas.length = 0
    dolphins.length = 0
    gulls.length = 0
    perchedGulls.length = 0
    palms.length = 0
    buoys.length = 0
    hutSmoke.length = 0
    dockLights.length = 0
    lampFlicker = []
    lighthouse = dock = hut = sloop = arch = null
    waterMat = null
    skyMat = null
    gullMaterials = null
    renderer?.dispose()
    renderer = scene = camera = null
  }

  function spotOn(key) {
    spotOnRef?.(key)
  }

  return { init, dispose, spotOn, spotKey, spotFade }
}
