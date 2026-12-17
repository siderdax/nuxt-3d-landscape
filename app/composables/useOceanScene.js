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

const WATER_Y = 0
const SUN_DIR = new THREE.Vector3(0.55, 0.2, -0.81).normalize()
const SUN_POS = SUN_DIR.clone().multiplyScalar(340)
const OVERVIEW_POS = new THREE.Vector3(12, 6.5, 34)
const OVERVIEW_TARGET = new THREE.Vector3(0, 1, 0)

const OCEAN_MODELS = {
  dock: '/models/ocean/ocean-dock.glb',
  sloop: '/models/ocean/ocean-sloop.glb',
  hut: '/models/ocean/ocean-hut.glb',
  buoy: '/models/ocean/ocean-buoy.glb',
  arch: '/models/ocean/ocean-arch.glb'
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

function islandTopY(d) {
  return -0.5 + 14 * 0.12 * Math.sqrt(Math.max(0, 1 - (d / 14) * (d / 14)))
}

function floorHeight(x, z) {
  let h = -4.6
  h += Math.sin(x * 0.16 + 2.1) * Math.cos(z * 0.13 - 1.2) * 0.7
  h += Math.sin(x * 0.34 + z * 0.27) * 0.35
  h += Math.cos(x * 0.53 - z * 0.47) * 0.18
  const d = Math.hypot(x, z)
  h += Math.max(0, 1 - Math.abs(d - 27) / 9) * 1.4
  h += Math.max(0, 1 - d / 17) * 3.4
  return h
}

// ---------- water / sky shaders ----------

const WATER_VERT = /* glsl */ `
uniform float uTime;
uniform mat4 uReflectionMatrix;
varying vec3 vWorldPos;
varying vec3 vNormalW;
varying vec4 vReflUv;
void main() {
  vec3 pos = position;
  // mirror local plane is XY (mesh rotated -90° about X); water geometry is baked horizontal,
  // so map local (x, 0, z) -> mirror local (x, -z, 0) before projecting through textureMatrix
  vReflUv = uReflectionMatrix * vec4(position.x, -position.z, 0.0, 1.0);
  float h = 0.0;
  float dhx = 0.0;
  float dhz = 0.0;
  vec2 d1 = vec2(0.98, 0.20); float f1 = 0.18; float s1 = 0.9; float a1 = 0.22;
  vec2 d2 = vec2(0.30, 0.95); float f2 = 0.27; float s2 = 1.3; float a2 = 0.14;
  vec2 d3 = vec2(0.85, -0.52); float f3 = 0.42; float s3 = 1.7; float a3 = 0.08;
  vec2 d4 = vec2(-0.6, 0.8); float f4 = 1.05; float s4 = 2.6; float a4 = 0.03;
  {
    float p = dot(pos.xz, d1) * f1 + uTime * s1;
    h += a1 * sin(p); dhx += a1 * f1 * d1.x * cos(p); dhz += a1 * f1 * d1.y * cos(p);
  }
  {
    float p = dot(pos.xz, d2) * f2 + uTime * s2;
    h += a2 * sin(p); dhx += a2 * f2 * d2.x * cos(p); dhz += a2 * f2 * d2.y * cos(p);
  }
  {
    float p = dot(pos.xz, d3) * f3 + uTime * s3;
    h += a3 * sin(p); dhx += a3 * f3 * d3.x * cos(p); dhz += a3 * f3 * d3.y * cos(p);
  }
  {
    float p = dot(pos.xz, d4) * f4 + uTime * s4;
    h += a4 * sin(p); dhx += a4 * f4 * d4.x * cos(p); dhz += a4 * f4 * d4.y * cos(p);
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
  float shallow = smoothstep(25.0, 13.4, d);
  col = mix(col, vec3(0.15, 0.6, 0.56), shallow * 0.4);
  col = mix(col, uSunColor * 0.55, fres * 0.55);
  vec3 R = reflect(-normalize(uSunDir), N);
  float rv = max(dot(R, V), 0.0);
  float spec = pow(rv, 220.0) * 2.6;
  float glint = pow(rv, 24.0) * 0.25;
  float sparkle = pow(rv, 520.0) * 4.2 * (0.55 + 0.45 * sin(wx * 2.7 + wz * 1.9 + uTime * 1.6));
  col += uSunColor * (spec + glint + sparkle);
  // animated seafoam ring lapping the island shoreline
  float ang = atan(wz, wx);
  float wob = 0.16 * sin(wx * 0.9 + uTime * 0.8) + 0.12 * sin(wz * 1.1 - uTime * 0.6) + 0.06 * sin(ang * 9.0 + uTime * 0.7);
  float foamEdge = d - 13.32 - wob;
  float foam = smoothstep(0.5, 0.0, abs(foamEdge));
  float foamStreak = 0.55 + 0.45 * sin(ang * 26.0 + uTime * 0.6);
  foam *= foamStreak;
  col = mix(col, vec3(1.0, 0.95, 0.88), foam * 0.55);
  float edge = 1.0 - smoothstep(62.0, 88.0, d);
  // planar Reflector sample, perturbed by the wave normal so silhouettes ripple
  vec2 ruv = vReflUv.xy / max(vReflUv.w, 1e-4) + N.xz * 0.035;
  vec3 refl = texture2D(tReflection, clamp(ruv, 0.002, 0.998)).rgb;
  float inView = step(0.002, ruv.x) * step(ruv.x, 0.998) * step(0.002, ruv.y) * step(ruv.y, 0.998);
  float reflWeight = clamp(fres * 0.75 + 0.1, 0.0, 0.5);
  reflWeight *= edge * inView * (1.0 - shallow * 0.6) * (1.0 - foam * 0.75);
  col = mix(col, refl * vec3(0.86, 0.80, 0.72), reflWeight);
  float alpha = clamp((0.55 + fres * 0.2 + foam * 0.3) * edge, 0.0, 0.94);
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
uniform vec3 uHorizon;
uniform vec3 uZenith;
uniform vec3 uDeep;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  float t = smoothstep(-0.04, 0.55, d.y);
  vec3 col = mix(uHorizon, uZenith, t);
  vec3 under = mix(uDeep, uHorizon, 0.4);
  col = mix(under, col, smoothstep(-0.15, 0.02, d.y));
  float s = max(dot(d, normalize(uSunDir)), 0.0);
  // layered sunset cloud streaks near the horizon
  if (d.y > 0.0) {
    vec2 sp = d.xz / (d.y + 0.24);
    float n = sin(sp.x * 1.25 + sin(sp.y * 0.9 + 0.6) * 1.7) * 0.5 + 0.5;
    n *= sin(sp.y * 2.1 - sp.x * 0.55 + 1.9) * 0.5 + 0.5;
    n += 0.35 * (sin(sp.x * 3.7 + sp.y * 2.3 + 0.4) * 0.5 + 0.5);
    float cloud = smoothstep(0.52, 0.94, n) * smoothstep(0.015, 0.08, d.y) * (1.0 - smoothstep(0.4, 0.78, d.y));
    vec3 cloudCol = mix(vec3(0.36, 0.13, 0.24), vec3(1.22, 0.52, 0.3), pow(1.0 - clamp(d.y * 2.2, 0.0, 1.0), 1.6));
    cloudCol = mix(cloudCol, vec3(1.5, 0.82, 0.46), pow(s, 5.0) * 0.75);
    col = mix(col, cloudCol, cloud * 0.62);
  }
  col += vec3(1.0, 0.72, 0.42) * (pow(s, 64.0) * 1.4 + pow(s, 8.0) * 0.3);
  gl_FragColor = vec4(col, 1.0);
}
`

// ---------- geometry builders ----------

function makeTrunkCanvas() {
  const W = 128, H = 128
  const c = makeCanvas(W, H)
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#8a6a45'
  ctx.fillRect(0, 0, W, H)
  // ring bands (canvas x = along the trunk, so bands are vertical strips)
  for (let x = 0; x < W; x += 9) {
    ctx.fillStyle = 'rgba(74,56,36,0.35)'
    ctx.fillRect(x, 0, 2, H)
    ctx.fillStyle = 'rgba(220,196,150,0.18)'
    ctx.fillRect(x + 3, 0, 1.5, H)
  }
  const wrap = (x, fn) => {
    for (const ox of [-W, 0, W]) {
      ctx.save()
      ctx.translate(ox, 0)
      fn()
      ctx.restore()
    }
  }
  // mottled patches
  for (let i = 0; i < 40; i++) {
    const x = Math.random() * W, y = Math.random() * H
    const r = 6 + Math.random() * 16
    wrap(x, () => {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r)
      g.addColorStop(0, Math.random() < 0.5 ? 'rgba(60,46,30,0.2)' : 'rgba(200,178,132,0.15)')
      g.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = g
      ctx.fillRect(x - r, y - r, r * 2, r * 2)
    })
  }
  return c
}

// one palm frond: curved rachis + drooping leaflet pairs
function makePalmFrondGeometry(drop, random) {
  const parts = []
  const rachisCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.38, 0.16 + random() * 0.06, 0),
    new THREE.Vector3(0.8, 0.2 + drop * 0.05, 0),
    new THREE.Vector3(1.15, 0.02 - drop * 0.12, 0),
    new THREE.Vector3(1.42, -0.3 - drop * 0.25, 0)
  ])
  parts.push(new THREE.TubeGeometry(rachisCurve, 10, 0.014, 5))
  const leafletBase = new THREE.PlaneGeometry(0.085, 0.34)
  leafletBase.translate(0, 0.17, 0)
  for (let i = 0; i < 6; i++) {
    const t = 0.22 + (i / 5) * 0.76
    const p = rachisCurve.getPoint(t)
    const droop = 0.45 + t * 0.65
    for (const side of [1, -1]) {
      const lf = leafletBase.clone()
      lf.rotateX(side * (Math.PI / 2 + droop))
      lf.translate(p.x, p.y - 0.01, p.z)
      parts.push(lf)
    }
  }
  return BufferGeometryUtils.mergeGeometries(parts)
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

function makeFishGeometry() {
  // body of revolution: rounded head -> deep middle -> narrow peduncle
  const pts2d = [
    [0.003, 0.28], [0.045, 0.245], [0.08, 0.16], [0.095, 0.04],
    [0.08, -0.08], [0.05, -0.18], [0.02, -0.25], [0.003, -0.27]
  ]
  const curve = new THREE.CatmullRomCurve3(pts2d.map((p) => new THREE.Vector3(p[0], p[1], 0)))
  const pts = curve.getPoints(20).map((p) => new THREE.Vector2(Math.max(0.002, p.x), p.y))
  const body = new THREE.LatheGeometry(pts, 14)
  body.rotateX(Math.PI / 2)
  const bp = body.attributes.position
  for (let i = 0; i < bp.count; i++) {
    bp.setX(i, bp.getX(i) * 0.62)
    bp.setY(i, bp.getY(i) * 1.12)
  }
  body.computeVertexNormals()
  const parts = [tintGeo(body, 1, 1, 1)]
  // dorsal fin along the back
  const dorsalS = new THREE.Shape()
  dorsalS.moveTo(0.12, 0.085)
  dorsalS.quadraticCurveTo(0.06, 0.17, -0.02, 0.155)
  dorsalS.quadraticCurveTo(-0.10, 0.145, -0.17, 0.075)
  dorsalS.quadraticCurveTo(-0.06, 0.1, 0.12, 0.085)
  dorsalS.closePath()
  const dorsal = new THREE.ShapeGeometry(dorsalS, 6)
  dorsal.rotateY(-Math.PI / 2)
  parts.push(tintGeo(dorsal, 0.92, 0.9, 0.95))
  // forked caudal fin
  const tailS = new THREE.Shape()
  tailS.moveTo(0, 0.012)
  tailS.quadraticCurveTo(-0.06, 0.10, -0.18, 0.16)
  tailS.quadraticCurveTo(-0.11, 0.06, -0.055, 0.005)
  tailS.quadraticCurveTo(-0.11, -0.06, -0.18, -0.16)
  tailS.quadraticCurveTo(-0.06, -0.10, 0, -0.012)
  tailS.closePath()
  const caudal = new THREE.ShapeGeometry(tailS, 6)
  caudal.rotateY(-Math.PI / 2)
  caudal.translate(0, 0, -0.25)
  parts.push(tintGeo(caudal, 0.9, 0.88, 0.94))
  // pectoral fins (swept back)
  for (const sign of [1, -1]) {
    const pS = new THREE.Shape()
    pS.moveTo(0, 0.02)
    pS.quadraticCurveTo(sign * 0.05, 0.02, sign * 0.085, -0.01)
    pS.quadraticCurveTo(sign * 0.045, -0.05, 0, -0.04)
    pS.closePath()
    const pectoral = new THREE.ShapeGeometry(pS, 5)
    pectoral.rotateX(Math.PI / 2)
    pectoral.translate(sign * 0.045, -0.01, 0.10)
    parts.push(tintGeo(pectoral, 0.92, 0.9, 0.95))
  }
  // eyes
  for (const side of [1, -1]) {
    const eye = new THREE.SphereGeometry(0.018, 8, 6)
    eye.translate(side * 0.028, 0.04, 0.215)
    parts.push(tintGeo(eye, 0.07, 0.09, 0.11))
  }
  return BufferGeometryUtils.mergeGeometries(parts, false)
}

// ---------- extra marine life builders (manta ray, dolphins, crabs, perched gulls) ----------

function extrudePolyYZ(pts, thickness) {
  // polygon in (z, y) extruded along X (dorsal fins, keels)
  const contour = pts.map(([z, y]) => new THREE.Vector2(z, y))
  const faces = THREE.ShapeUtils.triangulateShape(contour, [])
  const pos = []
  const h = thickness / 2
  for (const sx of [-h, h]) for (const [z, y] of pts) pos.push(sx, y, z)
  const index = []
  const n = pts.length
  for (const [a, b, c] of faces) {
    index.push(a, c, b)
    index.push(n + a, n + b, n + c)
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    index.push(i, j, n + j, i, n + j, n + i)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setIndex(index)
  geo.computeVertexNormals()
  return geo
}

function extrudePolyXZ(pts, thickness) {
  // polygon in (x, z) extruded along Y (flukes, pectoral fins)
  const contour = pts.map(([x, z]) => new THREE.Vector2(x, z))
  const faces = THREE.ShapeUtils.triangulateShape(contour, [])
  const pos = []
  const h = thickness / 2
  for (const sy of [-h, h]) for (const [x, z] of pts) pos.push(x, sy, z)
  const index = []
  const n = pts.length
  for (const [a, b, c] of faces) {
    index.push(a, c, b)
    index.push(n + a, n + b, n + c)
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    index.push(i, j, n + j, i, n + j, n + i)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setIndex(index)
  geo.computeVertexNormals()
  return geo
}

function makeManta() {
  const HALF = 2.1
  const NU = 10, NV = 8
  const verts = []
  const cols = []
  const faces = []
  const cDark = new THREE.Color(0x1c3242)
  const cMid = new THREE.Color(0x30536a)
  const cLight = new THREE.Color(0x7a9ba7)
  const tmp = new THREE.Color()
  for (const sx of [-1, 1]) {
    const base = verts.length / 3
    for (let i = 0; i <= NU; i++) {
      const u = i / NU
      const x = sx * HALF * u
      const centerZ = 0.32 - 0.6 * Math.pow(u, 1.5)
      const chordHalf = 0.12 + 0.98 * Math.pow(1 - u, 0.62)
      for (let j = 0; j <= NV; j++) {
        const c = (j / NV) * 2 - 1
        const z = centerZ + c * chordHalf
        const bodyRidge = Math.pow(Math.max(0, 1 - u * 1.12), 1.6)
        const y = (0.24 * bodyRidge + 0.05) * (1 - c * c) + 0.05 * Math.sin(u * Math.PI) * (1 - c * c)
        verts.push(x, y, z)
        tmp.copy(cDark).lerp(cMid, THREE.MathUtils.smoothstep(u, 0.08, 0.72))
        tmp.lerp(cLight, THREE.MathUtils.smoothstep(u, 0.68, 1.0) * 0.72)
        tmp.multiplyScalar(0.82 + 0.24 * Math.abs(c))
        cols.push(tmp.r, tmp.g, tmp.b)
      }
    }
    for (let i = 0; i < NU; i++) {
      for (let j = 0; j < NV; j++) {
        const a = base + i * (NV + 1) + j
        const b = a + NV + 1
        const c2 = b + 1
        const d = a + 1
        if (sx > 0) faces.push(a, d, c2, a, c2, b)
        else faces.push(a, b, c2, a, c2, d)
      }
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3))
  geo.setIndex(faces)
  geo.computeVertexNormals()
  const wingMat = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.48, metalness: 0.15, side: THREE.DoubleSide
  })
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x253d4e, roughness: 0.5, metalness: 0.15, side: THREE.DoubleSide
  })
  const g = new THREE.Group()
  const wings = new THREE.Mesh(geo, wingMat)
  wings.frustumCulled = false
  g.add(wings)
  // tail whip
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.055, 2.1, 6), darkMat)
  tail.rotation.x = -Math.PI / 2
  tail.position.set(0, 0.045, -1.72)
  g.add(tail)
  // cephalic lobes + eyes
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x0c1114, roughness: 0.2 })
  for (const sx of [-1, 1]) {
    const lobe = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.52, 5), darkMat)
    lobe.rotation.x = Math.PI / 2
    lobe.rotation.z = sx * 0.12
    lobe.scale.set(1, 1, 0.45)
    lobe.position.set(sx * 0.25, 0.035, 1.32)
    g.add(lobe)
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), eyeMat)
    eye.position.set(sx * 0.34, 0.09, 1.02)
    g.add(eye)
  }
  return { group: g, wings, basePositions: new Float32Array(geo.attributes.position.array), halfSpan: HALF }
}

function makeDolphin() {
  const sections = [
    [1.68, 0.0, 0.02, 0.02, 2.0],
    [1.42, 0.0, 0.085, 0.08, 2.2],
    [1.02, 0.02, 0.17, 0.15, 2.3],
    [0.42, 0.03, 0.29, 0.27, 2.3],
    [-0.3, 0.02, 0.31, 0.29, 2.3],
    [-0.9, 0.01, 0.21, 0.2, 2.4],
    [-1.35, 0.0, 0.11, 0.105, 2.4],
    [-1.64, 0.0, 0.05, 0.05, 2.2]
  ]
  const seg = 14
  const verts = [], cols = [], faces = []
  const top = new THREE.Color(0x33566f)
  const mid = new THREE.Color(0x5b7f96)
  const belly = new THREE.Color(0xc9dbe1)
  const tmp = new THREE.Color()
  for (let i = 0; i < sections.length; i++) {
    const [z, cy, hw, hh, exp] = sections[i]
    for (let k = 0; k < seg; k++) {
      const a = (k / seg) * Math.PI * 2
      const ca = Math.cos(a)
      const sa = Math.sin(a)
      const x = hw * Math.sign(ca) * Math.pow(Math.abs(ca), 2 / exp)
      const y = cy + hh * Math.sign(sa) * Math.pow(Math.abs(sa), 2 / exp)
      verts.push(x, y, z)
      const ty = THREE.MathUtils.clamp((y - cy) / Math.max(0.001, hh), -1, 1)
      if (ty > 0) tmp.copy(mid).lerp(top, ty)
      else tmp.copy(mid).lerp(belly, -ty * 0.92)
      cols.push(tmp.r, tmp.g, tmp.b)
    }
  }
  for (let i = 0; i < sections.length - 1; i++) {
    for (let k = 0; k < seg; k++) {
      const a = i * seg + k
      const b = i * seg + (k + 1) % seg
      const c = (i + 1) * seg + k
      const d = (i + 1) * seg + (k + 1) % seg
      faces.push(a, c, d, a, d, b)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3))
  geo.setIndex(faces)
  geo.computeVertexNormals()
  const bodyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.34, metalness: 0.12 })
  const finMat = new THREE.MeshStandardMaterial({
    color: 0x35586f, roughness: 0.42, metalness: 0.1, side: THREE.DoubleSide
  })
  const g = new THREE.Group()
  const body = new THREE.Mesh(geo, bodyMat)
  body.castShadow = true
  g.add(body)
  // swept dorsal fin
  g.add(new THREE.Mesh(extrudePolyYZ([
    [-0.12, 0.25], [-0.5, 0.66], [-0.92, 0.8], [-0.78, 0.45], [-0.95, 0.16], [-0.45, 0.18]
  ], 0.07), finMat))
  // tail flukes
  g.add(new THREE.Mesh(extrudePolyXZ([
    [-0.62, -2.12], [-0.28, -1.72], [0, -1.58], [0.28, -1.72], [0.62, -2.12],
    [0.24, -1.98], [0, -1.88], [-0.24, -1.98]
  ], 0.05), finMat))
  // pectoral fins
  for (const sx of [-1, 1]) {
    const pts = sx > 0
      ? [[0.24, 0.65], [0.72, 0.25], [0.62, -0.12], [0.34, 0.18], [0.18, 0.45]]
      : [[-0.24, 0.65], [-0.72, 0.25], [-0.62, -0.12], [-0.34, 0.18], [-0.18, 0.45]]
    const pec = new THREE.Mesh(extrudePolyXZ(pts, 0.045), finMat)
    pec.position.y = -0.12
    pec.rotation.z = sx * -0.28
    g.add(pec)
  }
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x14181c, roughness: 0.2 })
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), eyeMat)
    eye.position.set(sx * 0.2, 0.05, 0.88)
    g.add(eye)
  }
  return { group: g }
}

function makeCrab() {
  const g = new THREE.Group()
  const shellMat = new THREE.MeshStandardMaterial({ color: 0xc9492c, roughness: 0.55 })
  const ridgeMat = new THREE.MeshStandardMaterial({ color: 0xe07a4f, roughness: 0.55 })
  const legMat = new THREE.MeshStandardMaterial({ color: 0xb03d24, roughness: 0.6 })
  const clawMat = new THREE.MeshStandardMaterial({ color: 0xd85a36, roughness: 0.5 })
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.3 })
  const shell = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8), shellMat)
  shell.scale.set(1.25, 0.55, 0.9)
  g.add(shell)
  const ridge = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 6), ridgeMat)
  ridge.scale.set(1.05, 0.42, 0.72)
  ridge.position.y = 0.07
  g.add(ridge)
  // eye stalks
  for (const sx of [-1, 1]) {
    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.11, 6), legMat)
    stalk.position.set(sx * 0.075, 0.13, 0.12)
    stalk.rotation.x = 0.25
    g.add(stalk)
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), eyeMat)
    eye.position.set(sx * 0.075, 0.19, 0.14)
    g.add(eye)
  }
  // claws
  const claws = []
  for (const sx of [-1, 1]) {
    const cg = new THREE.Group()
    cg.position.set(sx * 0.2, 0.0, 0.14)
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.034, 0.24, 6), legMat)
    arm.rotation.z = sx * -1.1
    arm.rotation.x = 0.4
    arm.position.set(sx * 0.09, 0.02, 0.08)
    cg.add(arm)
    const claw = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 6), clawMat)
    claw.scale.set(1.25, 0.62, 0.8)
    claw.position.set(sx * 0.19, 0.05, 0.22)
    cg.add(claw)
    const pincer = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.12, 5), clawMat)
    pincer.rotation.x = Math.PI / 2
    pincer.position.set(sx * 0.19, 0.03, 0.32)
    cg.add(pincer)
    g.add(cg)
    claws.push(cg)
  }
  // four two-segment walking legs per side
  const legs = []
  for (const sx of [-1, 1]) {
    for (let k = 0; k < 4; k++) {
      const lg = new THREE.Group()
      lg.position.set(sx * 0.2, 0.0, 0.1 - k * 0.075)
      lg.rotation.y = sx * (-0.35 + k * 0.22)
      const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.2, 5), legMat)
      upper.rotation.z = sx * -0.95
      upper.position.set(sx * 0.09, -0.02, 0)
      lg.add(upper)
      const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.014, 0.16, 5), legMat)
      lower.rotation.z = sx * 0.35
      lower.position.set(sx * 0.21, -0.12, 0)
      lg.add(lower)
      g.add(lg)
      legs.push({ group: lg, baseYaw: lg.rotation.y, side: sx, idx: k })
    }
  }
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true } })
  return { group: g, claws, legs }
}

function makePerchedGull() {
  const g = new THREE.Group()
  const white = new THREE.MeshStandardMaterial({ color: 0xf3f1ea, roughness: 0.72 })
  const wingMat = new THREE.MeshStandardMaterial({ color: 0x9aa6ad, roughness: 0.75 })
  const wingTip = new THREE.MeshStandardMaterial({ color: 0x3d454c, roughness: 0.75 })
  const beakMat = new THREE.MeshStandardMaterial({ color: 0xe09a1c, roughness: 0.5 })
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x17191c, roughness: 0.3 })
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 9), white)
  body.scale.set(0.82, 1.0, 1.45)
  body.position.set(0, 0.16, -0.02)
  g.add(body)
  const breast = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), white)
  breast.scale.set(0.78, 0.95, 0.9)
  breast.position.set(0, 0.2, 0.09)
  g.add(breast)
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.26, 5), wingTip)
  tail.rotation.x = -Math.PI / 2 - 0.35
  tail.scale.set(1.1, 1, 0.35)
  tail.position.set(0, 0.1, -0.25)
  g.add(tail)
  for (const sx of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 7), wingMat)
    wing.scale.set(0.38, 0.58, 1.75)
    wing.position.set(sx * 0.1, 0.19, -0.08)
    wing.rotation.x = -0.55
    wing.rotation.y = sx * -0.28
    g.add(wing)
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.06, 9, 6), wingTip)
    tip.scale.set(0.34, 0.5, 1.9)
    tip.position.set(sx * 0.125, 0.1, -0.24)
    tip.rotation.x = -0.75
    tip.rotation.y = sx * -0.3
    g.add(tip)
  }
  const neck = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), white)
  neck.position.set(0, 0.3, 0.05)
  g.add(neck)
  const headPivot = new THREE.Group()
  headPivot.position.set(0, 0.36, 0.08)
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 9), white)
  head.scale.set(0.92, 0.95, 1.08)
  headPivot.add(head)
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.013, 8, 6), eyeMat)
    eye.position.set(sx * 0.058, 0.018, 0.045)
    headPivot.add(eye)
  }
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.13, 7), beakMat)
  beak.rotation.x = Math.PI / 2 + 0.12
  beak.position.set(0, 0.0, 0.125)
  headPivot.add(beak)
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 5), beakMat)
  knob.position.set(0, 0.02, 0.1)
  headPivot.add(knob)
  g.add(headPivot)
  for (const sx of [-1, 1]) {
    const foot = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 5), beakMat)
    foot.scale.set(0.8, 0.35, 1.4)
    foot.position.set(sx * 0.045, 0.012, 0.02)
    g.add(foot)
  }
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true } })
  return { group: g, head: headPivot }
}

function makeKelpGeometry() {
  const parts = []
  // curved tapered stem
  const stemCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.02, 0.35, 0.01),
    new THREE.Vector3(-0.02, 0.7, -0.02),
    new THREE.Vector3(0.0, 1.0, 0)
  ])
  const stem = new THREE.TubeGeometry(stemCurve, 10, 0.035, 6)
  {
    const sv = stem.attributes.uv
    const sp = stem.attributes.position
    for (let i = 0; i < sp.count; i++) {
      const tt = sv.getX(i)
      const f = 1.7 - 1.15 * tt
      const c = stemCurve.getPoint(tt)
      sp.setX(i, c.x + (sp.getX(i) - c.x) * f)
      sp.setZ(i, c.z + (sp.getZ(i) - c.z) * f)
    }
    stem.computeVertexNormals()
  }
  parts.push(stem)
  // 5 tapered, undulating blades
  for (let i = 0; i < 5; i++) {
    const w = 0.22 + (4 - i) * 0.035
    const len = 0.45 + i * 0.06
    const frond = new THREE.PlaneGeometry(w, len, 3, 8)
    const fp = frond.attributes.position
    const halfW = w / 2
    for (let j = 0; j < fp.count; j++) {
      const x = fp.getX(j)
      const y = fp.getY(j)
      const tAlong = (y + len / 2) / len
      const nx = x * (1 - 0.55 * tAlong)
      const nz = Math.sin(tAlong * 2.6 + i) * 0.05 * tAlong + (1 - (nx / halfW) * (nx / halfW)) * 0.04
      fp.setX(j, nx)
      fp.setZ(j, nz)
    }
    frond.computeVertexNormals()
    const a = (i / 5) * Math.PI * 2 + 0.4
    frond.rotateY(a)
    frond.translate(Math.cos(a) * 0.02, 0.3 + i * 0.14, Math.sin(a) * 0.06)
    parts.push(frond)
  }
  return BufferGeometryUtils.mergeGeometries(parts)
}

function makeCoralGeometry(type, dummyRand) {
  const parts = []
  if (type === 0) {
    // staghorn: curved multi-segment branches with side shoots
    for (let b = 0; b < 6; b++) {
      const a = (b / 6) * Math.PI * 2 + dummyRand() * 0.5
      const lean = 0.3 + dummyRand() * 0.35
      const dir = new THREE.Vector3(Math.cos(a) * lean, 1, Math.sin(a) * lean).normalize()
      const segs = 2 + Math.floor(dummyRand() * 2)
      const segLen = (0.35 + dummyRand() * 0.45) / segs
      let posV = new THREE.Vector3(Math.cos(a) * 0.06, 0.05, Math.sin(a) * 0.06)
      let dirV = dir.clone()
      let radius = 0.055
      for (let sIdx = 0; sIdx < segs; sIdx++) {
        const seg = new THREE.CylinderGeometry(radius * 0.72, radius, segLen, 5)
        seg.translate(0, segLen / 2, 0)
        const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dirV)
        seg.applyQuaternion(q)
        seg.translate(posV.x, posV.y, posV.z)
        parts.push(seg)
        posV.addScaledVector(dirV, segLen)
        dirV.add(new THREE.Vector3((dummyRand() - 0.5) * 0.5, 0.35, (dummyRand() - 0.5) * 0.5)).normalize()
        radius *= 0.72
        if (sIdx === 0 && dummyRand() > 0.4) {
          const sideDir = dirV.clone().add(new THREE.Vector3(Math.cos(a + 1.6) * 0.9, 0.3, Math.sin(a + 1.6) * 0.9)).normalize()
          const side = new THREE.CylinderGeometry(0.02, 0.032, 0.16, 4)
          side.translate(0, 0.08, 0)
          side.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), sideDir))
          side.translate(posV.x, posV.y, posV.z)
          parts.push(side)
        }
      }
      const tip = new THREE.SphereGeometry(radius * 1.1, 6, 5)
      tip.translate(posV.x, posV.y, posV.z)
      parts.push(tip)
    }
  } else if (type === 1) {
    // boulder: rough two-octave displacement
    const blob = new THREE.IcosahedronGeometry(0.55, 2)
    const pos = blob.attributes.position
    for (let j = 0; j < pos.count; j++) {
      const x = pos.getX(j), y = pos.getY(j), z = pos.getZ(j)
      const s = 1
        + 0.16 * Math.sin(x * 5 + y * 3) * Math.cos(z * 4.3)
        + 0.07 * Math.sin(x * 11 - z * 9 + y * 7)
      pos.setXYZ(j, x * s, y * s * 0.8, z * s)
    }
    blob.translate(0, 0.4, 0)
    parts.push(blob)
  } else if (type === 2) {
    // tube cluster with open rims
    for (let t = 0; t < 7; t++) {
      const h = 0.4 + dummyRand() * 0.5
      const tx = (dummyRand() - 0.5) * 0.5
      const tz = (dummyRand() - 0.5) * 0.5
      const tube = new THREE.CylinderGeometry(0.07, 0.09, h, 7, 1, true)
      tube.translate(tx, h / 2, tz)
      parts.push(tube)
      const rim = new THREE.TorusGeometry(0.07, 0.018, 5, 8)
      rim.rotateX(Math.PI / 2)
      rim.translate(tx, h, tz)
      parts.push(rim)
    }
  } else if (type === 3) {
    // sea fans: annular sectors with wavy lattice, 3 layered planes
    for (let f = 0; f < 3; f++) {
      const s = new THREE.Shape()
      const r0 = 0.16, r1 = 0.78, arc = 0.95
      s.absarc(0, 0, r1, -arc / 2, arc / 2, false)
      s.absarc(0, 0, r0, arc / 2, -arc / 2, true)
      s.closePath()
      const fan = new THREE.ShapeGeometry(s, 10)
      const fp = fan.attributes.position
      for (let j = 0; j < fp.count; j++) {
        const x = fp.getX(j), y = fp.getY(j)
        const ridge = 0.035 * Math.sin(x * 16 + y * 9) * Math.sin(y * 12 - x * 7)
        fp.setZ(j, ridge)
      }
      fan.computeVertexNormals()
      fan.rotateX(-0.55 - f * 0.22)
      fan.rotateY(f * 0.55 - 0.55)
      fan.translate(0.22, 0.12, 0)
      parts.push(fan)
    }
  } else {
    // table coral: curved column + wavy plate
    const col = new THREE.CylinderGeometry(0.07, 0.16, 0.55, 8)
    col.translate(0.04, 0.28, 0)
    col.rotateZ(-0.12)
    parts.push(col)
    const plate = new THREE.CylinderGeometry(0.55, 0.42, 0.12, 14)
    const pp = plate.attributes.position
    for (let j = 0; j < pp.count; j++) {
      const x = pp.getX(j), y = pp.getY(j), z = pp.getZ(j)
      if (y > 0.02) pp.setY(j, y + 0.04 * Math.sin(x * 7 + 1.2) * Math.cos(z * 6 - 0.7))
    }
    plate.computeVertexNormals()
    plate.translate(0.09, 0.6, 0)
    parts.push(plate)
    const rim = new THREE.TorusGeometry(0.5, 0.03, 5, 14)
    rim.rotateX(Math.PI / 2)
    rim.translate(0.09, 0.56, 0)
    parts.push(rim)
  }
  return BufferGeometryUtils.mergeGeometries(parts, false)
}

// ---------- weathered lighthouse textures ----------

function makeCanvas(w, h) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}

function toTexture(canvas, sx = 1) {
  const t = new THREE.CanvasTexture(canvas)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = THREE.RepeatWrapping
  t.repeat.set(sx, 1)
  t.anisotropy = 4
  return t
}

function makeTowerCanvas() {
  const W = 512, H = 1024
  const c = makeCanvas(W, H)
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#ddd5c0'
  ctx.fillRect(0, 0, W, H)
  const wrap = (x, fn) => {
    for (const ox of [-W, 0, W]) {
      ctx.save()
      ctx.translate(ox, 0)
      fn()
      ctx.restore()
    }
  }
  // faded sun / grime patches
  for (let i = 0; i < 16; i++) {
    const x = Math.random() * W
    const y = Math.random() * H
    const r = 70 + Math.random() * 170
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, Math.random() > 0.5 ? 'rgba(255,252,238,0.12)' : 'rgba(115,112,92,0.12)')
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
  // horizontal formwork lines
  for (let y = 32; y < H; y += 64) {
    ctx.fillStyle = 'rgba(92,86,68,0.20)'
    ctx.fillRect(0, y, W, 2)
    ctx.fillStyle = 'rgba(255,252,240,0.12)'
    ctx.fillRect(0, y + 2, W, 1)
  }
  // rain / rust streaks
  for (let i = 0; i < 110; i++) {
    const x = Math.random() * W
    const y0 = Math.random() * 380
    const len = 140 + Math.random() * 700
    const w = 1 + Math.random() * 3
    const a = 0.04 + Math.random() * 0.10
    const rust = Math.random() < 0.24
    const top = rust ? `rgba(138,84,46,${Math.min(1, a * 1.8)})` : `rgba(90,94,80,${a})`
    wrap(x, () => {
      const g = ctx.createLinearGradient(0, y0, 0, y0 + len)
      g.addColorStop(0, top)
      g.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = g
      ctx.fillRect(x, y0, w, len)
    })
  }
  // grime build-up at the bottom
  const gB = ctx.createLinearGradient(0, H, 0, H - 260)
  gB.addColorStop(0, 'rgba(66,68,56,0.42)')
  gB.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = gB
  ctx.fillRect(0, H - 260, W, 260)
  // peeling paint patches
  for (let i = 0; i < 46; i++) {
    const x = Math.random() * W
    const y = 320 + Math.random() * 704
    const w = 3 + Math.random() * 15
    const h = 3 + Math.random() * 11
    const dark = Math.random() < 0.55
    const col = dark ? `rgba(110,94,72,${0.25 + Math.random() * 0.3})` : `rgba(240,234,216,${0.3 + Math.random() * 0.35})`
    wrap(x, () => {
      ctx.fillStyle = col
      ctx.fillRect(x, y, w, h)
    })
  }
  // grain
  for (let i = 0; i < 2200; i++) {
    const x = Math.random() * W
    const y = Math.random() * H
    ctx.fillStyle = `rgba(${Math.random() > 0.5 ? '58,58,48' : '255,255,245'},${0.02 + Math.random() * 0.05})`
    ctx.fillRect(x, y, 1, 1)
  }
  return c
}

function makeBandCanvas() {
  const W = 512, H = 128
  const c = makeCanvas(W, H)
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#9c3125'
  ctx.fillRect(0, 0, W, H)
  const wrap = (x, fn) => {
    for (const ox of [-W, 0, W]) {
      ctx.save()
      ctx.translate(ox, 0)
      fn()
      ctx.restore()
    }
  }
  for (let i = 0; i < 9; i++) {
    const x = Math.random() * W
    const y = Math.random() * H
    const r = 40 + Math.random() * 90
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, Math.random() > 0.5 ? 'rgba(150,52,38,0.25)' : 'rgba(70,22,14,0.25)')
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
  for (let i = 0; i < 70; i++) {
    const x = Math.random() * W
    const y0 = Math.random() * 40
    const len = 30 + Math.random() * 90
    const w = 1 + Math.random() * 2.5
    const dark = Math.random() < 0.6
    const a = 0.05 + Math.random() * 0.13
    wrap(x, () => {
      const g = ctx.createLinearGradient(0, y0, 0, y0 + len)
      g.addColorStop(0, dark ? `rgba(52,20,12,${a})` : `rgba(226,190,150,${a * 0.7})`)
      g.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = g
      ctx.fillRect(x, y0, w, len)
    })
  }
  // chips showing the undercoat
  for (let i = 0; i < 64; i++) {
    const x = Math.random() * W
    const y = Math.random() * H
    const w = 2 + Math.random() * 7
    const h = 2 + Math.random() * 6
    wrap(x, () => {
      ctx.fillStyle = `rgba(228,220,200,${0.35 + Math.random() * 0.5})`
      ctx.fillRect(x, y, w, h)
    })
  }
  // dark edges
  ctx.fillStyle = 'rgba(38,16,10,0.5)'
  ctx.fillRect(0, 0, W, 3)
  ctx.fillRect(0, H - 3, W, 3)
  for (let i = 0; i < 900; i++) {
    const x = Math.random() * W
    const y = Math.random() * H
    ctx.fillStyle = `rgba(${Math.random() > 0.5 ? '40,18,12' : '255,235,210'},${0.03 + Math.random() * 0.05})`
    ctx.fillRect(x, y, 1, 1)
  }
  return c
}

function makeStoneCanvas() {
  const S = 256
  const c = makeCanvas(S, S)
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#4e4c44'
  ctx.fillRect(0, 0, S, S)
  const rows = [
    { y: 0, h: 64, w: [58, 72, 44, 82] },
    { y: 64, h: 60, w: [90, 48, 62, 56] },
    { y: 124, h: 68, w: [40, 88, 60, 68] },
    { y: 192, h: 64, w: [76, 52, 70, 58] }
  ]
  rows.forEach((row, ri) => {
    let x = 0
    row.w.forEach((bw, bi) => {
      const l = 98 + ((ri * 37 + bi * 53) % 42)
      ctx.fillStyle = `rgb(${l},${l - 3},${l - 10})`
      ctx.fillRect(x + 2, row.y + 2, bw - 4, row.h - 4)
      for (let i = 0; i < 5; i++) {
        const mx = x + 4 + ((bi * 71 + ri * 13 + i * 29) % Math.max(1, bw - 12))
        const my = row.y + 4 + ((bi * 41 + ri * 17 + i * 53) % Math.max(1, row.h - 12))
        ctx.fillStyle = `rgba(30,30,26,${0.08 + (i % 3) * 0.04})`
        ctx.fillRect(mx, my, 5 + (i % 4) * 3, 4 + (i % 3) * 3)
      }
      ctx.fillStyle = 'rgba(255,255,240,0.08)'
      ctx.fillRect(x + 2, row.y + 2, bw - 4, 2)
      x += bw
    })
  })
  for (let i = 0; i < 700; i++) {
    const x = Math.random() * S
    const y = Math.random() * S
    ctx.fillStyle = `rgba(${Math.random() > 0.5 ? '25,25,20' : '255,255,240'},${0.02 + Math.random() * 0.04})`
    ctx.fillRect(x, y, 1, 1)
  }
  return c
}

function makeWoodCanvas(base = '#6d5c45') {
  const S = 256
  const c = makeCanvas(S, S)
  const ctx = c.getContext('2d')
  ctx.fillStyle = base
  ctx.fillRect(0, 0, S, S)
  for (let py = 0; py < S; py += 32) {
    const l = Math.round((Math.random() - 0.5) * 20)
    ctx.fillStyle = `rgba(${105 + l},${88 + l},${66 + l},0.35)`
    ctx.fillRect(0, py, S, 32)
    ctx.fillStyle = 'rgba(28,22,14,0.55)'
    ctx.fillRect(0, py, S, 2)
    ctx.fillRect((py * 73) % S, py, 2, 32)
  }
  for (let i = 0; i < 55; i++) {
    const x = Math.random() * S
    ctx.strokeStyle = `rgba(44,35,23,${0.05 + Math.random() * 0.09})`
    ctx.beginPath()
    ctx.moveTo(x, 0)
    for (let y = 16; y <= S; y += 16) ctx.lineTo(x + Math.sin(y * 0.09 + i) * 3, y)
    ctx.stroke()
  }
  for (let i = 0; i < 22; i++) {
    const x = Math.random() * S
    const y = Math.random() * S
    const r = 14 + Math.random() * 44
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, 'rgba(168,170,160,0.13)')
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
  for (let i = 0; i < 16; i++) {
    ctx.fillStyle = 'rgba(32,29,24,0.8)'
    ctx.beginPath()
    ctx.arc(Math.random() * S, Math.random() * S, 1.3, 0, Math.PI * 2)
    ctx.fill()
  }
  return c
}

function makeRoofCanvas() {
  const S = 256
  const c = makeCanvas(S, S)
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#6d281d'
  ctx.fillRect(0, 0, S, S)
  const wrap = (x, fn) => {
    for (const ox of [-S, 0, S]) {
      ctx.save()
      ctx.translate(ox, 0)
      fn()
      ctx.restore()
    }
  }
  for (let i = 0; i < 10; i++) {
    const x = Math.random() * S
    const y = Math.random() * S
    const r = 30 + Math.random() * 70
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, Math.random() > 0.5 ? 'rgba(120,44,30,0.3)' : 'rgba(40,14,8,0.3)')
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
  for (let i = 0; i < 40; i++) {
    const x = Math.random() * S
    const w = 1 + Math.random() * 3
    const a = 0.06 + Math.random() * 0.13
    wrap(x, () => {
      const g = ctx.createLinearGradient(0, 0, 0, S)
      g.addColorStop(0, `rgba(28,10,6,${a})`)
      g.addColorStop(0.75, `rgba(28,10,6,${a * 0.6})`)
      g.addColorStop(1, `rgba(70,95,58,${a * 0.9})`)
      ctx.fillStyle = g
      ctx.fillRect(x, 0, w, S)
    })
  }
  for (let i = 0; i < 800; i++) {
    const x = Math.random() * S
    const y = Math.random() * S
    ctx.fillStyle = `rgba(${Math.random() > 0.5 ? '26,10,6' : '255,225,200'},${0.02 + Math.random() * 0.04})`
    ctx.fillRect(x, y, 1, 1)
  }
  return c
}

function makeIslandCanvas() {
  const W = 1024, H = 512
  const c = makeCanvas(W, H)
  const ctx = c.getContext('2d')
  // sand base: lighter wet sand at the waterline (canvas bottom) -> rocky top
  const g = ctx.createLinearGradient(0, H, 0, 0)
  g.addColorStop(0, '#e2cd9c')
  g.addColorStop(0.35, '#d8c08a')
  g.addColorStop(0.75, '#c8b283')
  g.addColorStop(1, '#9a8f74')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)
  const wrap = (x, fn) => {
    for (const ox of [-W, 0, W]) {
      ctx.save()
      ctx.translate(ox, 0)
      fn()
      ctx.restore()
    }
  }
  // erosion streaks
  for (let i = 0; i < 90; i++) {
    const x = Math.random() * W
    const y0 = Math.random() * H * 0.7
    const len = 40 + Math.random() * 160
    const dark = Math.random() < 0.5
    wrap(x, () => {
      const lg = ctx.createLinearGradient(0, y0, 0, y0 + len)
      lg.addColorStop(0, 'rgba(0,0,0,0)')
      lg.addColorStop(0.5, dark ? 'rgba(90,78,54,0.14)' : 'rgba(255,248,220,0.12)')
      lg.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = lg
      ctx.fillRect(x - 2, y0, 4 + Math.random() * 6, len)
    })
  }
  // rock patches toward the top
  for (let i = 0; i < 26; i++) {
    const x = Math.random() * W
    const y = Math.random() * H * 0.4
    const r = 30 + Math.random() * 80
    wrap(x, () => {
      const rg = ctx.createRadialGradient(x, y, 0, x, y, r)
      rg.addColorStop(0, Math.random() < 0.5 ? 'rgba(122,116,98,0.4)' : 'rgba(146,138,116,0.35)')
      rg.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = rg
      ctx.fillRect(x - r, y - r, r * 2, r * 2)
    })
  }
  // shrub speckles
  for (let i = 0; i < 420; i++) {
    const x = Math.random() * W
    const y = Math.random() * H * 0.45
    const s = 2 + Math.random() * 5
    wrap(x, () => {
      ctx.fillStyle = `rgba(${(40 + Math.random() * 40) | 0},${(90 + Math.random() * 50) | 0},${(40 + Math.random() * 30) | 0},0.5)`
      ctx.fillRect(x, y, s, s * 0.7)
    })
  }
  // sand grain
  for (let i = 0; i < 9000; i++) {
    const x = Math.random() * W, y = Math.random() * H
    ctx.fillStyle = Math.random() < 0.5
      ? `rgba(96,84,58,${0.06 + Math.random() * 0.1})`
      : `rgba(255,250,230,${0.05 + Math.random() * 0.1})`
    ctx.fillRect(x, y, 1, 1)
  }
  // shell fragments at the waterline
  for (let i = 0; i < 130; i++) {
    const x = Math.random() * W
    const y = H * 0.88 + Math.random() * H * 0.1
    wrap(x, () => {
      ctx.fillStyle = `rgba(245,240,225,${0.3 + Math.random() * 0.4})`
      ctx.beginPath()
      ctx.arc(x, y, 1 + Math.random() * 2.5, 0, Math.PI * 2)
      ctx.fill()
    })
  }
  return c
}

function makeSandCanvas() {
  const W = 512, H = 512
  const c = makeCanvas(W, H)
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#96948f'
  ctx.fillRect(0, 0, W, H)
  const wrap = (x, fn) => {
    for (const ox of [-W, 0, W]) {
      ctx.save()
      ctx.translate(ox, 0)
      fn()
      ctx.restore()
    }
  }
  // soft mottling
  for (let i = 0; i < 70; i++) {
    const x = Math.random() * W, y = Math.random() * H
    const r = 20 + Math.random() * 60
    wrap(x, () => {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r)
      g.addColorStop(0, Math.random() < 0.5 ? 'rgba(210,208,200,0.10)' : 'rgba(110,108,100,0.10)')
      g.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = g
      ctx.fillRect(x - r, y - r, r * 2, r * 2)
    })
  }
  // ripple bands (periodic so tiles seamlessly)
  const f = (Math.PI * 2 * 4) / W
  for (let i = 0; i < 26; i++) {
    const y0 = (i / 26) * H + Math.random() * 10
    ctx.strokeStyle = Math.random() < 0.5 ? 'rgba(220,218,208,0.08)' : 'rgba(96,94,88,0.08)'
    ctx.lineWidth = 2 + Math.random() * 3
    ctx.beginPath()
    for (let x = 0; x <= W; x += 12) {
      const yy = y0 + 4 * Math.sin(x * f + i * 1.3)
      if (x === 0) ctx.moveTo(x, yy)
      else ctx.lineTo(x, yy)
    }
    ctx.stroke()
  }
  // grain
  for (let i = 0; i < 14000; i++) {
    ctx.fillStyle = Math.random() < 0.5
      ? `rgba(225,222,212,${0.05 + Math.random() * 0.12})`
      : `rgba(80,78,72,${0.05 + Math.random() * 0.12})`
    ctx.fillRect(Math.random() * W, Math.random() * H, 1, 1)
  }
  // pebbles
  for (let i = 0; i < 90; i++) {
    const x = Math.random() * W, y = Math.random() * H
    const r = 1.5 + Math.random() * 3
    const cr = (120 + Math.random() * 60) | 0
    const cg = (118 + Math.random() * 55) | 0
    const cb = (110 + Math.random() * 50) | 0
    wrap(x, () => {
      ctx.fillStyle = `rgba(${cr},${cg},${cb},0.5)`
      ctx.beginPath()
      ctx.ellipse(x, y, r, r * (0.6 + Math.random() * 0.4), Math.random() * Math.PI, 0, Math.PI * 2)
      ctx.fill()
    })
  }
  return c
}

// ---------- jellyfish builders ----------

function makeJellyBellGeometry() {
  // profile rolls inward+up at the bottom edge -> the bell's own lip (no separate rim)
  const pts2d = [
    [0.02, 0.52], [0.22, 0.47], [0.38, 0.38], [0.49, 0.25],
    [0.55, 0.10], [0.565, 0.0], [0.53, -0.045], [0.47, -0.075],
    [0.435, -0.05], [0.425, -0.01], [0.435, 0.03]
  ]
  const curve = new THREE.CatmullRomCurve3(pts2d.map((p) => new THREE.Vector3(p[0], p[1], 0)))
  const pts = curve.getPoints(40).map((p) => new THREE.Vector2(Math.max(0.001, p.x), p.y))
  const geo = new THREE.LatheGeometry(pts, 28)
  geo.computeVertexNormals()
  return geo
}

function makeTentacleGeometry(x0, z0, r, len, bulge) {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(x0, 0, z0),
    new THREE.Vector3(x0 * (1 + bulge), -len * 0.45, z0 * (1 + bulge)),
    new THREE.Vector3(x0 * (1 - bulge * 0.5), -len, z0 * (1 - bulge * 0.5))
  ])
  const geo = new THREE.TubeGeometry(curve, 14, r, 6)
  const uv = geo.attributes.uv
  const pos = geo.attributes.position
  const p0 = curve.getPoint(0)
  const p1 = curve.getPoint(1)
  for (let i = 0; i < pos.count; i++) {
    const tt = uv.getX(i)
    const f = 1 - 0.65 * tt
    const cx = p0.x + (p1.x - p0.x) * tt
    const cz = p0.z + (p1.z - p0.z) * tt
    pos.setX(i, cx + (pos.getX(i) - cx) * f)
    pos.setZ(i, cz + (pos.getZ(i) - cz) * f)
  }
  geo.computeVertexNormals()
  return geo
}

function makeJellyTentMat(hue) {
  const mat = new THREE.MeshStandardMaterial({
    color: hue, emissive: hue, emissiveIntensity: 0.3, transparent: true, opacity: 0.3
  })
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = { value: 0 }
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uTime;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vec4 jwp = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
         float jph = jwp.x * 0.35 + jwp.z * 0.31;
         float hang = clamp(-position.y / 1.5, 0.0, 1.0);
         transformed.x += sin(uTime * 1.3 + jph + position.y * 1.8) * 0.16 * hang;
         transformed.z += cos(uTime * 1.05 + jph + position.y * 1.4) * 0.14 * hang;`
      )
    mat.userData.shader = shader
  }
  return mat
}

// ---------- detailed lighthouse ----------

const LH_ANCHOR_X = 2
const LH_ANCHOR_Z = -2

function makeLighthouse(texAssets) {
  const g = new THREE.Group()
  const AX = LH_ANCHOR_X
  const AZ = LH_ANCHOR_Z
  g.position.set(AX, islandTopY(Math.hypot(AX, AZ)) - 0.04, AZ)
  const gy = (wx, wz) => islandTopY(Math.hypot(wx, wz)) - g.position.y

  // weathered procedural textures
  const towerTex = toTexture(makeTowerCanvas())
  const bandTex = toTexture(makeBandCanvas())
  const stoneTex = toTexture(makeStoneCanvas(), 3)
  const woodTex = toTexture(makeWoodCanvas())
  const fenceTex = toTexture(makeWoodCanvas('#8a8272'))
  const roofTex = toTexture(makeRoofCanvas())
  texAssets.push(towerTex, bandTex, stoneTex, woodTex, fenceTex, roofTex)

  const stoneMat = new THREE.MeshStandardMaterial({ map: stoneTex, bumpMap: stoneTex, bumpScale: 0.4, roughness: 0.95 })
  const paintMat = new THREE.MeshStandardMaterial({ map: towerTex, bumpMap: towerTex, bumpScale: 0.3, roughness: 0.72 })
  const bandMat = new THREE.MeshStandardMaterial({ map: bandTex, bumpMap: bandTex, bumpScale: 0.3, roughness: 0.7 })
  const roofMat = new THREE.MeshStandardMaterial({ map: roofTex, bumpMap: roofTex, bumpScale: 0.35, roughness: 0.78 })
  const woodMat = new THREE.MeshStandardMaterial({ map: woodTex, bumpMap: woodTex, bumpScale: 0.35, roughness: 0.85 })
  const fenceMat = new THREE.MeshStandardMaterial({ map: fenceTex, bumpMap: fenceTex, bumpScale: 0.35, roughness: 0.9 })
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x333a42, roughness: 0.55, metalness: 0.4 })
  const glassMat = new THREE.MeshStandardMaterial({ color: 0xa8c8d8, roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false })
  const winGlassMat = new THREE.MeshStandardMaterial({ color: 0x16242e, roughness: 0.2, metalness: 0.55 })

  const add = (mesh, cast = true) => {
    mesh.castShadow = cast
    mesh.receiveShadow = true
    g.add(mesh)
    return mesh
  }

  // stone terrace + rim
  const terrace = add(new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.55, 0.5, 26), stoneMat))
  terrace.position.y = 0.25
  const trim = add(new THREE.Mesh(new THREE.CylinderGeometry(2.36, 2.4, 0.14, 26), stoneMat))
  trim.position.y = 0.57
  const ring = add(new THREE.Mesh(new THREE.CylinderGeometry(0.92, 1.04, 0.34, 18), stoneMat))
  ring.position.y = 0.72

  // tower (jittered profile for a hand-built look)
  const TOWER_Y0 = 0.89
  const TOWER_H = 3.81
  const towerR = (y) => 0.78 - 0.26 * ((y - TOWER_Y0) / TOWER_H)
  const towerGeo = new THREE.CylinderGeometry(0.52, 0.78, TOWER_H, 30, 14)
  {
    const p = towerGeo.attributes.position
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i)
      const y = p.getY(i)
      const z = p.getZ(i)
      const a = Math.atan2(z, x)
      const s = 1 + 0.014 * Math.sin(a * 3 + 1.7) + 0.01 * Math.sin(a * 7 - 0.6) + 0.007 * Math.sin(y * 2.3 + a * 5 + 0.8)
      p.setX(i, x * s)
      p.setZ(i, z * s)
    }
    towerGeo.computeVertexNormals()
  }
  const tower = add(new THREE.Mesh(towerGeo, paintMat))
  tower.position.y = TOWER_Y0 + TOWER_H / 2

  const band = (y0, y1, off) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(towerR(y1) + off, towerR(y0) + off, y1 - y0, 30), bandMat)
    m.position.y = (y0 + y1) / 2
    add(m)
  }
  band(1.95, 2.55, 0.03)
  band(3.95, 4.45, 0.03)
  band(3.3, 3.42, 0.025)

  // cornice, gallery deck, corbels, railing
  const cornice = add(new THREE.Mesh(new THREE.CylinderGeometry(0.63, 0.74, 0.16, 20), paintMat))
  cornice.position.y = 4.78
  const deck = add(new THREE.Mesh(new THREE.CylinderGeometry(1.02, 1.1, 0.16, 24), darkMat))
  deck.position.y = 4.94
  for (let i = 0; i < 8; i++) {
    const th = (i / 8) * Math.PI * 2 + Math.PI / 8
    const cg = new THREE.Group()
    cg.position.set(Math.sin(th) * 0.5, 4.72, Math.cos(th) * 0.5)
    cg.rotation.y = th
    const cb = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.07, 0.52), darkMat)
    cb.position.z = 0.26
    cb.rotation.x = -0.5
    cb.castShadow = true
    cg.add(cb)
    g.add(cg)
  }
  for (let i = 0; i < 14; i++) {
    const th = (i / 14) * Math.PI * 2
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.02, 0.5, 6), darkMat)
    post.position.set(Math.sin(th) * 0.95, 5.27, Math.cos(th) * 0.95)
    add(post)
  }
  const railTop = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.018, 6, 28), darkMat)
  railTop.rotation.x = Math.PI / 2
  railTop.position.y = 5.5
  add(railTop)
  const railMid = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.013, 6, 28), darkMat)
  railMid.rotation.x = Math.PI / 2
  railMid.position.y = 5.26
  add(railMid)

  // lantern room
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.64, 12, 1, true), glassMat)
  glass.position.y = 5.34
  g.add(glass)
  for (let i = 0; i < 8; i++) {
    const th = (i / 8) * Math.PI * 2
    const mull = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.64, 0.06), darkMat)
    mull.position.set(Math.sin(th) * 0.45, 5.34, Math.cos(th) * 0.45)
    mull.rotation.y = th
    add(mull)
  }
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xfff2d0, emissive: 0xffc266, emissiveIntensity: 2.4, roughness: 0.3 })
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 10), lampMat)
  lamp.position.y = 5.34
  g.add(lamp)
  const topRing = add(new THREE.Mesh(new THREE.CylinderGeometry(0.53, 0.47, 0.1, 18), darkMat))
  topRing.position.y = 5.71

  // roof + finial
  const roof = add(new THREE.Mesh(new THREE.ConeGeometry(0.68, 0.6, 18), roofMat))
  roof.position.y = 6.06
  const finialBall = add(new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), darkMat), false)
  finialBall.position.y = 6.38
  const finialRing = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.013, 6, 12), darkMat)
  finialRing.rotation.x = Math.PI / 2
  finialRing.position.y = 6.3
  add(finialRing)
  const spire = add(new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.32, 6), darkMat), false)
  spire.position.y = 6.52

  // beam + lamp light
  const beamGroup = new THREE.Group()
  beamGroup.position.y = 5.34
  const beamMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(0xffe2a6) },
      uOpacity: { value: 0.26 }
    },
    vertexShader: /* glsl */ `
      varying vec3 vN;
      varying vec3 vV;
      varying float vT;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        vT = clamp((position.y + 7.5) / 15.0, 0.0, 1.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec3 vN;
      varying vec3 vV;
      varying float vT;
      void main() {
        // soft volumetric cone: brightest through the core, fading at silhouette edges and with distance
        float facing = abs(dot(normalize(vN), normalize(vV)));
        float fade = pow(1.0 - vT, 1.35) * smoothstep(0.0, 0.07, vT);
        float a = uOpacity * pow(facing, 1.7) * fade;
        gl_FragColor = vec4(uColor * 1.15, a);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  })
  const beamGeo = new THREE.CylinderGeometry(1.9, 0.04, 15, 10, 1, true)
  const beam1 = new THREE.Mesh(beamGeo, beamMat)
  beam1.rotation.x = Math.PI / 2
  beam1.position.z = 7.5
  beamGroup.add(beam1)
  const beam2 = new THREE.Mesh(beamGeo, beamMat)
  beam2.rotation.x = -Math.PI / 2
  beam2.position.z = -7.5
  beamGroup.add(beam2)
  g.add(beamGroup)
  const lampLight = new THREE.PointLight(0xffd9a0, 120, 70, 2)
  lampLight.position.y = 5.34
  g.add(lampLight)

  // door (facing +z) with arch, steps
  const dz = towerR(1.61) + 0.01
  const doorFrame = add(new THREE.Mesh(new THREE.BoxGeometry(0.62, 1.2, 0.1), paintMat))
  doorFrame.position.set(0, 1.61, dz)
  const arch = add(new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.05, 6, 14, Math.PI), paintMat), false)
  arch.position.set(0, 2.05, dz)
  const door = add(new THREE.Mesh(new THREE.BoxGeometry(0.46, 1.0, 0.06), woodMat))
  door.position.set(0, 1.55, dz + 0.045)
  const doorWin = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.03, 10), winGlassMat)
  doorWin.rotation.x = Math.PI / 2
  doorWin.position.set(0, 1.75, dz + 0.08)
  g.add(doorWin)
  const handle = new THREE.Mesh(new THREE.SphereGeometry(0.024, 6, 5), darkMat)
  handle.position.set(0.15, 1.45, dz + 0.08)
  g.add(handle)
  const step1 = add(new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.18, 0.52), stoneMat))
  step1.position.set(0, 0.59, 1.32)
  const step2 = add(new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.16, 0.4), stoneMat))
  step2.position.set(0, 0.76, 1.2)
  const step3 = add(new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.14, 0.3), stoneMat))
  step3.position.set(0, 0.93, 1.1)

  // windows
  const addWindow = (th, y, w = 0.24, h = 0.34) => {
    const r = towerR(y)
    const wg = new THREE.Group()
    wg.rotation.y = th
    const trimW = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, h + 0.08, 0.05), paintMat)
    trimW.position.set(0, y, r + 0.02)
    trimW.castShadow = true
    wg.add(trimW)
    const pane = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.055), winGlassMat)
    pane.position.set(0, y, r + 0.025)
    wg.add(pane)
    g.add(wg)
  }
  addWindow(Math.PI / 2, 2.7)
  addWindow(-Math.PI / 2, 2.2)
  addWindow(Math.PI * 0.8, 3.6, 0.2, 0.28)

  // keeper's shed
  const shed = new THREE.Group()
  {
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.85, 1.0), woodMat)
    body.position.y = 0.425
    body.castShadow = true
    body.receiveShadow = true
    shed.add(body)
    const shape = new THREE.Shape([
      new THREE.Vector2(-0.68, 0),
      new THREE.Vector2(0.68, 0),
      new THREE.Vector2(0, 0.46)
    ])
    const gableGeo = new THREE.ExtrudeGeometry(shape, { depth: 1.04, bevelEnabled: false })
    gableGeo.translate(0, 0, -0.52)
    const gable = new THREE.Mesh(gableGeo, woodMat)
    gable.position.y = 0.85
    gable.castShadow = true
    shed.add(gable)
    for (const s of [1, -1]) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.05, 1.14), roofMat)
      panel.position.set(s * 0.34, 1.08, 0)
      panel.rotation.z = s === 1 ? Math.PI - 0.592 : 0.592
      panel.castShadow = true
      shed.add(panel)
    }
    const sdoor = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.56, 0.05), woodMat)
    sdoor.position.set(0.32, 0.28, 0.51)
    shed.add(sdoor)
    const swin = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.26, 0.05), winGlassMat)
    swin.position.set(-0.3, 0.45, 0.51)
    shed.add(swin)
    const swinH = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.025, 0.06), paintMat)
    swinH.position.set(-0.3, 0.45, 0.515)
    shed.add(swinH)
    const swinV = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.26, 0.06), paintMat)
    swinV.position.set(-0.3, 0.45, 0.515)
    shed.add(swinV)
    const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.55, 0.18), stoneMat)
    chimney.position.set(0.38, 1.15, -0.25)
    chimney.castShadow = true
    shed.add(chimney)
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.14, 1.12), stoneMat)
    plinth.position.y = 0.07
    plinth.castShadow = true
    plinth.receiveShadow = true
    shed.add(plinth)
  }
  shed.position.set(3.4, gy(AX + 3.4, AZ + 2.9) - 0.05, 2.9)
  shed.rotation.y = -2.14
  g.add(shed)

  // barrel + crate
  const barrel = new THREE.Group()
  {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.19, 0.34, 10), woodMat)
    b.position.y = 0.17
    b.castShadow = true
    barrel.add(b)
    for (const yy of [0.08, 0.26]) {
      const ringB = new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.012, 5, 12), darkMat)
      ringB.rotation.x = Math.PI / 2
      ringB.position.y = yy
      barrel.add(ringB)
    }
  }
  barrel.position.set(3.9, gy(AX + 3.9, AZ + 1.6) - 0.02, 1.6)
  g.add(barrel)
  const crate = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.34, 0.34), woodMat)
  crate.position.set(2.4, gy(AX + 2.4, AZ + 3.4) + 0.15, 3.4)
  crate.rotation.y = 0.7
  crate.castShadow = true
  crate.receiveShadow = true
  g.add(crate)

  // fence leading away from the terrace
  {
    const dir = new THREE.Vector2(AX, AZ).normalize()
    const posts = []
    for (let i = 0; i < 4; i++) {
      const s = 3.1 + i * 0.95
      const wx = AX + dir.x * s
      const wz = AZ + dir.y * s
      const y = gy(wx, wz)
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.6, 6), fenceMat)
      post.position.set(wx - AX, y + 0.3, wz - AZ)
      post.castShadow = true
      g.add(post)
      posts.push(new THREE.Vector3(wx - AX, y, wz - AZ))
    }
    const up = new THREE.Vector3(0, 1, 0)
    for (let i = 0; i < posts.length - 1; i++) {
      for (const hh of [0.22, 0.44]) {
        const a = posts[i]
        const b = posts[i + 1]
        const len = a.distanceTo(b) + 0.06
        const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, len, 5), fenceMat)
        const mid = a.clone().add(b).multiplyScalar(0.5)
        rail.position.set(mid.x, mid.y + hh, mid.z)
        rail.quaternion.setFromUnitVectors(up, b.clone().sub(a).normalize())
        g.add(rail)
      }
    }
  }

  // rocks hugging the terrace
  {
    const rockGeo = new THREE.DodecahedronGeometry(0.5, 0)
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x8a8074, roughness: 0.9, flatShading: true })
    for (let i = 0; i < 7; i++) {
      const a = i * 0.9 + 0.4
      const s = 2.6 + (i % 3) * 0.15
      const wx = AX + Math.cos(a) * s
      const wz = AZ + Math.sin(a) * s
      const r = new THREE.Mesh(rockGeo, rockMat)
      r.position.set(wx - AX, gy(wx, wz) + 0.08, wz - AZ)
      r.rotation.set(Math.random(), Math.random() * Math.PI, Math.random())
      r.scale.set(0.5 + Math.random() * 0.5, 0.35 + Math.random() * 0.3, 0.5 + Math.random() * 0.5)
      r.castShadow = true
      r.receiveShadow = true
      g.add(r)
    }
  }

  return { group: g, beamGroup, lampLight }
}

// ---------- animals ----------

// ---------- polygon toolkit (turtle body parts) ----------

// Incremental indexed-mesh builder. Every turtle part is emitted as one or
// more parametric vertex grids (i = around, j = along) plus fan caps.
function surf() {
  const pos = []
  const uv = []
  const idx = []
  const B = {
    vertex(x, y, z, u, v) {
      pos.push(x, y, z)
      uv.push(u, v)
      return pos.length / 3 - 1
    },
    tri(a, b, c) {
      idx.push(a, b, c)
    },
    // fn(i, j) -> { x, y, z, u, v } over a (nu+1) x (nv+1) grid.
    // rev flips winding for parameterisations that wind the other way.
    grid(nu, nv, fn, rev) {
      const base = pos.length / 3
      for (let j = 0; j <= nv; j++) {
        for (let i = 0; i <= nu; i++) {
          const p = fn(i, j)
          B.vertex(p.x, p.y, p.z, p.u, p.v)
        }
      }
      const w = nu + 1
      for (let j = 0; j < nv; j++) {
        for (let i = 0; i < nu; i++) {
          const a = base + j * w + i
          const b = a + 1
          const c = a + w + 1
          const d = a + w
          if (rev) idx.push(a, b, c, a, c, d)
          else idx.push(a, d, c, a, c, b)
        }
      }
      return base
    },
    // closes a ring of the last grid with a triangle fan
    fan(ring, nu, cx, cy, cz, uu, vv, rev) {
      const c = B.vertex(cx, cy, cz, uu, vv)
      for (let i = 0; i < nu; i++) {
        if (rev) idx.push(c, ring + i + 1, ring + i)
        else idx.push(c, ring + i, ring + i + 1)
      }
    },
    geometry() {
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
      geo.setIndex(idx)
      geo.computeVertexNormals()
      return geo
    }
  }
  return B
}

// Catmull-Rom through control values, t in [0,1] over the whole list.
function crv(arr, t) {
  const n = arr.length
  if (n === 1) return arr[0]
  const x = Math.min(n - 1.0001, Math.max(0, t)) * (n - 1)
  const i = Math.floor(x)
  const f = x - i
  const p0 = arr[Math.max(0, i - 1)]
  const p1 = arr[i]
  const p2 = arr[Math.min(n - 1, i + 1)]
  const p3 = arr[Math.min(n - 1, i + 2)]
  return 0.5 * (2 * p1 + (p2 - p0) * f
    + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f
    + (3 * p1 - 3 * p2 + p3 - p0) * f * f * f)
}

// Lofts smoothly interpolated cross-sections along +z into a capped solid.
// keys: { z, cx, cy, rx, ry, rd (lower radius), n (superellipse exponent) }
// warp(section, angle, t) may perturb the ring radius (skin folds, scutes).
function makeLoftZ(keys, seg, steps, warp) {
  const f = (k) => keys.map((s) => (s[k] !== undefined ? s[k] : null))
  const kz = f('z'), kcx = f('cx'), kcy = f('cy')
  const krx = f('rx'), kry = f('ry'), krd = f('rd'), kn = f('n')
  const at = (t) => ({
    z: crv(kz, t),
    cx: kcx[0] === null ? 0 : crv(kcx, t),
    cy: kcy[0] === null ? 0 : crv(kcy, t),
    rx: crv(krx, t),
    ry: crv(kry, t),
    rd: krd[0] === null ? crv(kry, t) : crv(krd, t),
    n: kn[0] === null ? 2 : crv(kn, t)
  })
  const ring = (s, a, t) => {
    const cu = Math.cos(a), su = Math.sin(a)
    const p = 2 / s.n
    const fx = Math.sign(cu) * Math.pow(Math.abs(cu), p)
    const fy = Math.sign(su) * Math.pow(Math.abs(su), p)
    const k = warp ? warp(s, a, t) : 1
    return {
      x: s.cx + s.rx * fx * k,
      y: s.cy + (su >= 0 ? s.ry : s.rd) * fy * k
    }
  }
  const B = surf()
  const base = B.grid(seg, steps, (i, j) => {
    const t = j / steps
    const s = at(t)
    const a = (i / seg) * Math.PI * 2
    const q = ring(s, a, t)
    return { x: q.x, y: q.y, z: s.z, u: i / seg, v: t }
  }, true)
  const s0 = at(0), s1 = at(1)
  B.fan(base, seg, s0.cx, s0.cy, s0.z, 0.5, 0, true)
  B.fan(base + (seg + 1) * steps, seg, s1.cx, s1.cy, s1.z, 0.5, 1, false)
  return B.geometry()
}

// ---------- sea turtle ----------

function sstep(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

function hash2(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
  return s - Math.floor(s)
}

function valueNoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y)
  const xf = x - xi, yf = y - yi
  const u = xf * xf * (3 - 2 * xf)
  const v = yf * yf * (3 - 2 * yf)
  const a = hash2(xi, yi), b = hash2(xi + 1, yi)
  const c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1)
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}

// scute layout in top-down unit space (head at +z)
const CAR_CENTRAL = [
  [0.62, 0.17, 0.16],
  [0.34, 0.24, 0.17],
  [0.06, 0.31, 0.19],
  [-0.20, 0.30, 0.16],
  [-0.44, 0.27, 0.13],
  [-0.62, 0.24, 0.11],
  [-0.76, 0.21, 0.09],
  [-0.875, 0.15, 0.065]
]
const CAR_COSTAL = [
  [0.47, 0.47, 0.24, 0.24],
  [0.51, 0.15, 0.26, 0.28],
  [0.53, -0.17, 0.27, 0.31],
  [0.49, -0.48, 0.25, 0.29]
]

function carapaceAt(x, z, st) {
  let d2 = 2, id = 900, kind = 2
  for (let i = 0; i < CAR_CENTRAL.length; i++) {
    const [cz, rx, rz] = CAR_CENTRAL[i]
    const e = (x / rx) * (x / rx) + ((z - cz) / rz) * ((z - cz) / rz)
    if (e < d2) { d2 = e; id = i; kind = 0 }
  }
  const sgn = x >= 0 ? 1 : -1
  for (let i = 0; i < CAR_COSTAL.length; i++) {
    const [cx, cz, rx, rz] = CAR_COSTAL[i]
    const e = ((x - sgn * cx) / rx) * ((x - sgn * cx) / rx) + ((z - cz) / rz) * ((z - cz) / rz)
    if (e < d2) { d2 = e; id = 100 + i * 2 + (sgn > 0 ? 1 : 0); kind = 1 }
  }
  if (kind < 2) {
    return {
      plate: (1 - d2) * (1 - d2),
      groove: sstep(0.84, 0.995, d2),
      id, kind
    }
  }
  const ang = Math.atan2(z, x)
  const f = (((ang / (Math.PI * 2)) + 1) % 1) * 19
  const fe = Math.min(f - Math.floor(f), Math.ceil(f) - f) * 2
  const rimFade = 1 - sstep(0.84, 1.0, st)
  return {
    plate: fe * fe * 0.8 * rimFade,
    groove: (1 - sstep(0.08, 0.4, fe)) * 0.9 + sstep(0.9, 1.0, st) * 0.4,
    id: 500 + Math.floor(f), kind: 2
  }
}

function makeCarapaceCanvas(W, H, isBump) {
  const c = makeCanvas(W, H)
  const ctx = c.getContext('2d')
  const img = ctx.createImageData(W, H)
  const d = img.data
  for (let py = 0; py < H; py++) {
    const theta = (py / (H - 1)) * (Math.PI / 2)
    const st = Math.sin(theta), ct = Math.cos(theta)
    for (let px = 0; px < W; px++) {
      const a = (px / W) * Math.PI * 2
      const x = -Math.cos(a) * st
      const z = Math.sin(a) * st
      const sc = carapaceAt(x, z, st)
      const h = hash2(sc.id, 7.31)
      const o = (py * W + px) * 4
      if (isBump) {
        const brush = 0.06 * Math.sin(ct * 44 + h * 9)
        const lum = Math.max(0, Math.min(255, 96 + 130 * sc.plate - 115 * sc.groove + 12 * brush * 10))
        d[o] = d[o + 1] = d[o + 2] = lum
      } else {
        let r, g, b
        if (sc.kind === 0) { r = 98 + h * 30; g = 110 + h * 26; b = 70 + h * 20 }
        else if (sc.kind === 1) { r = 116 + h * 26; g = 114 + h * 24; b = 76 + h * 18 }
        else { r = 92 + h * 24; g = 88 + h * 20; b = 62 + h * 14 }
        const mottle = valueNoise(x * 3.4 + 11.7, z * 3.4 + 4.2)
        const brush = 0.05 * Math.sin(ct * 44 + h * 9)
        const speck = hash2(Math.floor(px / 2.3), Math.floor(py / 2.3) + sc.id * 31)
        let light = (0.86 + 0.26 * mottle) * (1 + 0.14 * sc.plate + brush - 0.5 * sc.groove)
        if (speck < 0.055) light *= 0.7
        else if (speck > 0.968) light *= 1.22
        d[o] = Math.min(255, r * light)
        d[o + 1] = Math.min(255, g * light)
        d[o + 2] = Math.min(255, b * light)
      }
      d[o + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  return c
}

function makeSkinCanvas() {
  const W = 512, H = 512
  const c = makeCanvas(W, H)
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#7c8c52'
  ctx.fillRect(0, 0, W, H)
  for (let i = 0; i < 90; i++) {
    const x = Math.random() * W, y = Math.random() * H
    const r = 14 + Math.random() * 46
    const dark = Math.random() < 0.6
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, dark ? 'rgba(58,72,38,0.16)' : 'rgba(196,190,120,0.13)')
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
  // polygonal skin scales: seeded cells with dark seams
  for (let i = 0; i < 260; i++) {
    const x = Math.random() * W, y = Math.random() * H
    const r = 7 + Math.random() * 13
    const n = 5 + Math.floor(Math.random() * 2)
    const rot = Math.random() * Math.PI
    ctx.beginPath()
    for (let k = 0; k <= n; k++) {
      const a = rot + (k / n) * Math.PI * 2
      const rr = r * (0.78 + Math.random() * 0.3)
      const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr
      if (k === 0) ctx.moveTo(px, py)
      else ctx.lineTo(px, py)
    }
    ctx.closePath()
    ctx.fillStyle = `rgba(${140 + Math.random() * 40 | 0},${146 + Math.random() * 34 | 0},${92 + Math.random() * 28 | 0},0.16)`
    ctx.fill()
    ctx.strokeStyle = `rgba(44,56,28,${0.16 + Math.random() * 0.16})`
    ctx.lineWidth = 1.2
    ctx.stroke()
  }
  for (let i = 0; i < 5200; i++) {
    const s = 0.6 + Math.random() * 1.6
    ctx.fillStyle = `rgba(40,52,26,${0.08 + Math.random() * 0.16})`
    ctx.fillRect(Math.random() * W, Math.random() * H, s, s)
  }
  for (let i = 0; i < 1400; i++) {
    ctx.fillStyle = `rgba(205,200,130,${0.06 + Math.random() * 0.12})`
    ctx.fillRect(Math.random() * W, Math.random() * H, 1, 1)
  }
  return c
}

function makePlastronCanvas() {
  const W = 512, H = 256
  const c = makeCanvas(W, H)
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#d3c69e'
  ctx.fillRect(0, 0, W, H)
  for (let i = 0; i < 60; i++) {
    const x = Math.random() * W, y = Math.random() * H
    const r = 12 + Math.random() * 38
    const dark = Math.random() < 0.55
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, dark ? 'rgba(122,104,66,0.18)' : 'rgba(240,232,198,0.2)')
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
  const wrap = (x, fn) => {
    for (const ox of [-W, 0, W]) {
      ctx.save()
      ctx.translate(ox, 0)
      fn()
      ctx.restore()
    }
  }
  // 8 sector seams
  ctx.strokeStyle = 'rgba(84,72,44,0.5)'
  ctx.lineWidth = 2.5
  for (let i = 0; i < 8; i++) {
    const bx = (i / 8) * W
    wrap(bx, () => {
      ctx.beginPath()
      for (let y = 0; y <= H; y += 8) {
        const xx = bx + 5 * Math.sin(y * 0.045 + i * 1.7)
        if (y === 0) ctx.moveTo(xx, y)
        else ctx.lineTo(xx, y)
      }
      ctx.stroke()
    })
  }
  // transverse seams
  ctx.strokeStyle = 'rgba(84,72,44,0.35)'
  ctx.lineWidth = 2
  for (const by of [64, 132]) {
    ctx.beginPath()
    for (let x = 0; x <= W; x += 10) {
      const yy = by + 4 * Math.sin(x * 0.02 + by)
      if (x === 0) ctx.moveTo(x, yy)
      else ctx.lineTo(x, yy)
    }
    ctx.stroke()
  }
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = `rgba(96,84,52,${0.05 + Math.random() * 0.1})`
    ctx.fillRect(Math.random() * W, Math.random() * H, 1.2, 1.2)
  }
  return c
}

const SHELL_X = 1.06
const SHELL_Z = 1.34
const SHELL_Y = 0.42
const SKIRT_DROP = 0.27

// Top-down carapace outline (a = 0 at the head): broad over the shoulders,
// tapering to a pointed posterior, notched where the neck emerges, and
// scalloped once per marginal scute.
function carapaceOutline(a) {
  const cz = Math.cos(a), sx = Math.sin(a)
  const rear = sstep(0.05, 1.0, -cz)
  const front = sstep(0.35, 1.0, cz)
  const w = 1 - 0.44 * rear * rear - 0.13 * front * front
  let d = 1 + 0.05 * rear
  const da = Math.min(a, Math.PI * 2 - a)
  d -= 0.17 * Math.exp(-(da * da) / 0.05)
  const scallop = 1 + 0.009 * Math.cos(a * 24)
  return { x: sx * w * scallop, z: cz * d * scallop }
}

// Dome cross-profile: flat-ish crown rolling over into a steep margin.
function carapaceDome(s) {
  return Math.pow(Math.max(0, 1 - s * s), 0.58)
}

// One sculpted carapace: the domed disc plus the marginal skirt that curls
// down past the plastron, with per-scute relief pushed along the normals.
function makeCarapace() {
  const NA = 132, JD = 26, NV = 34
  const point = (i, j) => {
    const a = (i / NA) * Math.PI * 2
    const o = carapaceOutline(a)
    const m = Math.hypot(o.x, o.z) || 1
    let s, r, y
    if (j <= JD) {
      s = j / JD
      r = 1
      y = SHELL_Y * carapaceDome(s)
      // vertebral keel along the spine
      y += 0.016 * Math.exp(-((o.x * s) * (o.x * s)) / 0.02) * (1 - s * s)
    } else {
      const f = (j - JD) / (NV - JD)
      s = 1
      r = 1 + 0.026 * Math.sin(f * Math.PI) - 0.05 * f * f * f
      y = -SKIRT_DROP * Math.sin(f * Math.PI * 0.62)
    }
    const tx = (o.x / m) * s
    const tz = (o.z / m) * s
    return {
      x: o.x * s * r * SHELL_X,
      y,
      z: o.z * s * r * SHELL_Z,
      u: 0.25 + i / NA,
      v: 1 - Math.asin(Math.min(1, s)) * (2 / Math.PI),
      tx,
      tz,
      s
    }
  }

  const B = surf()
  const relief = []
  B.grid(NA, NV, (i, j) => {
    const p = point(i, j)
    const sc = carapaceAt(p.tx, p.tz, p.s)
    // relief eases out at the dome apex, over the shoulder into the margin and
    // down the skirt, where a full-depth seam would cut the edge into teeth
    const fade = sstep(0, 0.12, p.s) * (1 - 0.72 * sstep(0.80, 1.0, p.s))
      * (j <= JD ? 1 : 1 - 0.6 * ((j - JD) / (NV - JD)))
    relief.push((0.026 * sc.plate - 0.030 * sc.groove) * fade)
    return p
  }, false)
  const outer = B.geometry()
  {
    const pos = outer.attributes.position
    const nrm = outer.attributes.normal
    for (let k = 0; k < relief.length; k++) {
      const d = relief[k]
      pos.setXYZ(k,
        pos.getX(k) + nrm.getX(k) * d,
        pos.getY(k) + nrm.getY(k) * d,
        pos.getZ(k) + nrm.getZ(k) * d)
    }
    outer.computeVertexNormals()
  }

  // shell interior: the same surface pulled inward, wound inside-out, with a
  // rim band closing the free edge of the marginals
  const Bi = surf()
  const inner = (i, j) => {
    const p = point(i, j)
    return { x: p.x * 0.972, y: p.y * 0.80 - 0.012, z: p.z * 0.972, u: p.u, v: p.v }
  }
  const ib = Bi.grid(NA, NV, inner, true)
  const rimBase = Bi.grid(NA, 1, (i, j) => (j === 0 ? point(i, NV) : inner(i, NV)), true)
  void ib
  void rimBase
  const liner = Bi.geometry()

  const at = (a, s) => {
    const o = carapaceOutline(a)
    return new THREE.Vector3(o.x * s * SHELL_X, SHELL_Y * carapaceDome(s), o.z * s * SHELL_Z)
  }
  return { outer, liner, at }
}

// Plastron outline: waisted at the bridge, notched front (neck) and rear (tail).
function plastronOutline(a) {
  const cz = Math.cos(a), sx = Math.sin(a)
  const waist = 1 - 0.26 * Math.exp(-(cz * cz) / 0.11)
  const rear = sstep(0.05, 1.0, -cz)
  const w = (1 - 0.32 * rear * rear) * waist
  let d = 1
  const df = Math.min(a, Math.PI * 2 - a)
  d -= 0.13 * Math.exp(-(df * df) / 0.04)
  const dr = Math.abs(a - Math.PI)
  d -= 0.15 * Math.exp(-(dr * dr) / 0.05)
  return { x: sx * w, z: cz * d }
}

const PLAS_X = 0.80
const PLAS_Z = 1.06
const PLAS_Y = -0.16
const PLAS_DEPTH = 0.13

function plastronPoint(a, s) {
  const o = plastronOutline(a)
  return {
    x: o.x * s * PLAS_X,
    y: PLAS_Y - PLAS_DEPTH * Math.pow(Math.max(0, 1 - s * s), 0.8),
    z: o.z * s * PLAS_Z
  }
}

// Plastron as a closed slab: convex underside + flat inner deck.
function makePlastron() {
  const NA = 96, NS = 16
  const B = surf()
  B.grid(NA, NS, (i, j) => {
    const a = (i / NA) * Math.PI * 2
    const s = j / NS
    const p = plastronPoint(a, s)
    return { ...p, u: i / NA, v: 1 - s }
  }, true)
  B.grid(NA, NS, (i, j) => {
    const a = (i / NA) * Math.PI * 2
    const s = j / NS
    const p = plastronPoint(a, s)
    return { x: p.x, y: PLAS_Y + 0.02 * (1 - s), z: p.z, u: i / NA, v: 1 - s }
  }, false)
  return B.geometry()
}

// Bridge: the wall of shell that joins plastron to carapace between the
// limb openings. Fades to nothing at both ends of the sector.
function makeBridge(a0, a1) {
  const NA = 40, NV = 8
  const B = surf()
  B.grid(NA, NV, (i, j) => {
    const t = i / NA
    const a = a0 + (a1 - a0) * t
    const fade = sstep(0, 0.22, t) * sstep(0, 0.22, 1 - t)
    const o = carapaceOutline(a)
    const top = {
      x: o.x * (1 - 0.024) * SHELL_X,
      y: -SKIRT_DROP * Math.sin(Math.PI * 0.62) + 0.01,
      z: o.z * (1 - 0.024) * SHELL_Z
    }
    const bot = plastronPoint(a, 1)
    const f = j / NV
    const w = f * fade
    // bow the wall outward so it reads as a rounded bridge, not a flat web
    const bulge = 0.045 * Math.sin(f * Math.PI) * fade
    const nx = Math.sin(a), nz = Math.cos(a)
    return {
      x: top.x + (bot.x - top.x) * w + nx * bulge,
      y: top.y + (bot.y - top.y) * w,
      z: top.z + (bot.z - top.z) * w + nz * bulge,
      u: 0.25 + a / (Math.PI * 2),
      v: 0.06 * (1 - f)
    }
  }, false)
  return B.geometry()
}

// Flipper: a swept, cambered airfoil skinned over spanwise stations, with
// digit ridges under the skin and a drooping, twisted tip.
function makeFlipperGeometry(cfg) {
  const { len, chord, thick, ch, le, th, droop, twist, digits } = cfg
  const NS = 24, NC = 30
  const shape = (cp) => 5 * (0.2969 * Math.sqrt(cp) - 0.126 * cp
    - 0.3516 * cp * cp + 0.2843 * cp * cp * cp - 0.1015 * cp * cp * cp * cp)
  const station = (r) => ({
    x: r * len,
    c: crv(ch, r) * chord,
    zle: crv(le, r) * chord,
    t: crv(th, r) * thick,
    y: crv(droop, r) * len,
    tw: crv(twist, r)
  })
  const point = (i, j) => {
    const r = j / NS
    const s = station(r)
    const phi = (i / NC) * Math.PI * 2
    const cp = (1 - Math.cos(phi)) / 2
    const side = phi <= Math.PI ? 1 : -1
    // digit ridges fan out across the chord over the mid-span
    const ridge = 0.16 * Math.cos(cp * Math.PI * 2 * digits)
      * sstep(0.12, 0.5, r) * (1 - sstep(0.78, 1, r)) * Math.sin(cp * Math.PI)
    const half = s.t * shape(cp) * (1 + ridge)
    const camber = 0.09 * s.c * cp * (1 - cp) * 4 * 0.25
    // trailing edge scalloped between the digits
    const te = 0.018 * s.c * Math.cos(cp * Math.PI * 2 * digits) * sstep(0.6, 1, cp)
    let zz = s.zle - cp * (s.c + te)
    let yy = camber + side * half
    const ct = Math.cos(s.tw), st = Math.sin(s.tw)
    const zr = zz * ct - yy * st
    const yr = zz * st + yy * ct
    return {
      x: s.x,
      y: s.y + yr,
      z: zr,
      u: i / NC,
      v: r * 1.6
    }
  }
  const B = surf()
  const base = B.grid(NC, NS, point, false)
  const s0 = station(0), s1 = station(1)
  B.fan(base, NC, 0, s0.y, s0.zle - s0.c * 0.5, 0.5, 0, false)
  B.fan(base + (NC + 1) * NS, NC, len, s1.y, s1.zle - s1.c * 0.5, 0.5, 1, true)
  return B.geometry()
}

// Mirrors a part across the sagittal plane, restoring winding after the flip.
function mirrorX(geo) {
  const m = geo.clone()
  m.scale(-1, 1, 1)
  const idx = m.index.array
  for (let i = 0; i < idx.length; i += 3) {
    const t = idx[i + 1]
    idx[i + 1] = idx[i + 2]
    idx[i + 2] = t
  }
  m.index.needsUpdate = true
  m.computeVertexNormals()
  return m
}

function makeTurtle(texAssets) {
  const g = new THREE.Group()

  const shellTex = toTexture(makeCarapaceCanvas(1024, 1024, false))
  const shellBump = toTexture(makeCarapaceCanvas(512, 512, true))
  const skinTex = toTexture(makeSkinCanvas())
  const plastronTex = toTexture(makePlastronCanvas())
  if (texAssets) texAssets.push(shellTex, shellBump, skinTex, plastronTex)

  const shellMat = new THREE.MeshStandardMaterial({ map: shellTex, bumpMap: shellBump, bumpScale: 0.16, roughness: 0.74 })
  const skinMat = new THREE.MeshStandardMaterial({ map: skinTex, bumpMap: skinTex, bumpScale: 0.05, roughness: 0.68 })
  const plastronMat = new THREE.MeshStandardMaterial({ map: plastronTex, bumpMap: plastronTex, bumpScale: 0.09, roughness: 0.72 })
  const hornMat = new THREE.MeshStandardMaterial({ color: 0x3b3524, roughness: 0.45 })
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x22291c, roughness: 0.6 })
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x2a1d0a, roughness: 0.28, metalness: 0.15 })
  const shineMat = new THREE.MeshBasicMaterial({ color: 0xfff6dd })
  const innerMat = new THREE.MeshStandardMaterial({ color: 0x2a2c1e, roughness: 0.9, side: THREE.DoubleSide })

  // ---- shell: carapace + interior liner + plastron + bridges ----
  const car = makeCarapace()
  g.add(new THREE.Mesh(car.outer, shellMat))
  g.add(new THREE.Mesh(car.liner, innerMat))
  g.add(new THREE.Mesh(makePlastron(), plastronMat))
  g.add(new THREE.Mesh(makeBridge(0.62, 2.30), shellMat))
  g.add(new THREE.Mesh(makeBridge(Math.PI + 0.62, Math.PI + 2.30), shellMat))

  // weathering: barnacles + algae patches riding the sculpted shell surface
  {
    const barnacleGeo = makeLoftZ([
      { z: 0, rx: 0.030, ry: 0.030 },
      { z: 0.012, rx: 0.034, ry: 0.034 },
      { z: 0.026, rx: 0.026, ry: 0.026 },
      { z: 0.030, rx: 0.014, ry: 0.014 },
      { z: 0.032, rx: 0.006, ry: 0.006 }
    ], 9, 6)
    barnacleGeo.rotateX(-Math.PI / 2)
    const barnacleMat = new THREE.MeshStandardMaterial({ color: 0xb5af9e, roughness: 0.95 })
    const algaeGeo = new THREE.CircleGeometry(0.1, 10)
    const algaeMat = new THREE.MeshStandardMaterial({ color: 0x39512e, roughness: 0.95 })
    const Y_AXIS = new THREE.Vector3(0, 1, 0)
    const Z_AXIS = new THREE.Vector3(0, 0, 1)
    const nrm = (a, s) => {
      const p = car.at(a, s)
      const da = car.at(a + 0.02, s).sub(p)
      const ds = car.at(a, Math.min(0.999, s + 0.02)).sub(p)
      return ds.cross(da).normalize()
    }
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * Math.PI * 2
      const s = 0.15 + Math.random() * 0.72
      const m = new THREE.Mesh(barnacleGeo, barnacleMat)
      m.position.copy(car.at(a, s))
      m.quaternion.setFromUnitVectors(Y_AXIS, nrm(a, s))
      m.scale.set(0.5 + Math.random() * 1.1, 0.5 + Math.random() * 0.9, 0.5 + Math.random() * 1.1)
      g.add(m)
    }
    for (let i = 0; i < 9; i++) {
      const a = Math.random() * Math.PI * 2
      const s = 0.2 + Math.random() * 0.65
      const m = new THREE.Mesh(algaeGeo, algaeMat)
      const n = nrm(a, s)
      m.position.copy(car.at(a, s)).addScaledVector(n, 0.012)
      m.quaternion.setFromUnitVectors(Z_AXIS, n)
      m.scale.set(0.5 + Math.random() * 0.8, 0.35 + Math.random() * 0.6, 1)
      g.add(m)
    }
  }

  // ---- head (pivot at the base of the neck) ----
  const headPivot = new THREE.Group()
  headPivot.position.set(0, 0.05, 1.22)

  // neck: tapered column with skin folds, curving up to the skull
  const neckGeo = makeLoftZ([
    { z: -0.44, cy: -0.11, rx: 0.225, ry: 0.190, rd: 0.180, n: 2.3 },
    { z: -0.32, cy: -0.09, rx: 0.208, ry: 0.178, rd: 0.168, n: 2.3 },
    { z: -0.20, cy: -0.06, rx: 0.190, ry: 0.164, rd: 0.152, n: 2.2 },
    { z: -0.08, cy: -0.025, rx: 0.175, ry: 0.154, rd: 0.142, n: 2.1 },
    { z: 0.03, cy: 0.0, rx: 0.168, ry: 0.150, rd: 0.138, n: 2.1 }
  ], 20, 26, (s, a, t) => 1 + 0.045 * Math.sin(t * 34) * (1 - t) - 0.02 * Math.cos(a * 7) * (1 - t))
  headPivot.add(new THREE.Mesh(neckGeo, skinMat))

  // skull: brow ridge, cheeks, and an upper beak hooking down at the tip
  const skullGeo = makeLoftZ([
    { z: 0.00, cy: 0.012, rx: 0.172, ry: 0.158, rd: 0.146, n: 2.1 },
    { z: 0.08, cy: 0.032, rx: 0.198, ry: 0.180, rd: 0.152, n: 2.2 },
    { z: 0.17, cy: 0.046, rx: 0.212, ry: 0.190, rd: 0.144, n: 2.4 },
    { z: 0.26, cy: 0.048, rx: 0.206, ry: 0.180, rd: 0.128, n: 2.5 },
    { z: 0.34, cy: 0.038, rx: 0.182, ry: 0.156, rd: 0.110, n: 2.5 },
    { z: 0.42, cy: 0.020, rx: 0.148, ry: 0.126, rd: 0.092, n: 2.4 },
    { z: 0.49, cy: -0.004, rx: 0.110, ry: 0.096, rd: 0.070, n: 2.3 },
    { z: 0.55, cy: -0.032, rx: 0.070, ry: 0.062, rd: 0.048, n: 2.2 },
    { z: 0.585, cy: -0.058, rx: 0.032, ry: 0.030, rd: 0.025, n: 2.2 }
  ], 22, 40, (s, a, t) => {
    // head scutes: seams across the crown, only on the upper half
    const up = Math.max(0, Math.sin(a))
    let seam = 0
    for (const sz of [0.110, 0.265, 0.395]) {
      const d = (s.z - sz) / 0.026
      seam = Math.max(seam, Math.exp(-d * d))
    }
    const mid = Math.exp(-Math.pow((Math.abs(a - Math.PI / 2)) / 0.12, 2)) * sstep(0.36, 0.16, s.z)
    return 1 - 0.028 * seam * up - 0.010 * mid
  })
  headPivot.add(new THREE.Mesh(skullGeo, skinMat))

  // horny upper beak edge (tomium) riding the front of the snout
  const beakGeo = makeLoftZ([
    { z: 0.37, cy: -0.060, rx: 0.112, ry: 0.022, rd: 0.018, n: 3.2 },
    { z: 0.44, cy: -0.064, rx: 0.100, ry: 0.022, rd: 0.018, n: 3.2 },
    { z: 0.50, cy: -0.074, rx: 0.076, ry: 0.021, rd: 0.017, n: 3.0 },
    { z: 0.556, cy: -0.090, rx: 0.046, ry: 0.019, rd: 0.015, n: 2.8 },
    { z: 0.588, cy: -0.106, rx: 0.021, ry: 0.014, rd: 0.012, n: 2.6 }
  ], 16, 16)
  headPivot.add(new THREE.Mesh(beakGeo, hornMat))

  // lower jaw: V-shaped ramus pair merged into one lofted piece
  const jawPivot = new THREE.Group()
  jawPivot.position.set(0, -0.062, 0.24)
  const jawGeo = makeLoftZ([
    { z: -0.11, cy: 0.010, rx: 0.152, ry: 0.058, rd: 0.056, n: 2.6 },
    { z: -0.02, cy: 0.006, rx: 0.148, ry: 0.056, rd: 0.054, n: 2.8 },
    { z: 0.07, cy: 0.002, rx: 0.130, ry: 0.052, rd: 0.049, n: 3.0 },
    { z: 0.15, cy: 0.000, rx: 0.104, ry: 0.047, rd: 0.044, n: 3.0 },
    { z: 0.23, cy: 0.002, rx: 0.072, ry: 0.042, rd: 0.038, n: 2.8 },
    { z: 0.28, cy: 0.008, rx: 0.044, ry: 0.035, rd: 0.031, n: 2.6 },
    { z: 0.305, cy: 0.014, rx: 0.020, ry: 0.022, rd: 0.020, n: 2.5 }
  ], 18, 20)
  jawPivot.add(new THREE.Mesh(jawGeo, skinMat))
  const jawEdgeGeo = makeLoftZ([
    { z: 0.02, cy: 0.052, rx: 0.126, ry: 0.013, rd: 0.013, n: 3.2 },
    { z: 0.12, cy: 0.048, rx: 0.100, ry: 0.013, rd: 0.013, n: 3.2 },
    { z: 0.22, cy: 0.046, rx: 0.066, ry: 0.012, rd: 0.012, n: 3.0 },
    { z: 0.30, cy: 0.050, rx: 0.027, ry: 0.011, rd: 0.011, n: 2.8 }
  ], 14, 12)
  jawPivot.add(new THREE.Mesh(jawEdgeGeo, hornMat))
  headPivot.add(jawPivot)

  // mouth line kept dark so the jaws read as separate
  const gapeGeo = makeLoftZ([
    { z: 0.18, cy: -0.054, rx: 0.116, ry: 0.009, rd: 0.009, n: 3.4 },
    { z: 0.33, cy: -0.060, rx: 0.096, ry: 0.009, rd: 0.009, n: 3.4 },
    { z: 0.47, cy: -0.072, rx: 0.058, ry: 0.008, rd: 0.008, n: 3.0 },
    { z: 0.565, cy: -0.094, rx: 0.023, ry: 0.007, rd: 0.007, n: 2.8 }
  ], 12, 10)
  headPivot.add(new THREE.Mesh(gapeGeo, darkMat))

  const irisMat = new THREE.MeshStandardMaterial({ color: 0xc8a020, roughness: 0.45, metalness: 0.2 })
  const lidGeo = makeLoftZ([
    { z: -0.030, rx: 0.032, ry: 0.032, n: 2 },
    { z: 0.000, rx: 0.068, ry: 0.062, n: 2.4 },
    { z: 0.022, rx: 0.062, ry: 0.056, n: 2.4 }
  ], 16, 8)
  for (const side of [1, -1]) {
    const nostril = new THREE.Mesh(new THREE.SphereGeometry(0.017, 8, 6), darkMat)
    nostril.position.set(side * 0.032, 0.012, 0.532)
    headPivot.add(nostril)
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.054, 18, 14), eyeMat)
    eye.position.set(side * 0.172, 0.086, 0.290)
    headPivot.add(eye)
    // scaly lid ring seating the eye into the skull
    const lid = new THREE.Mesh(lidGeo, skinMat)
    lid.position.copy(eye.position)
    lid.rotation.y = side * (Math.PI / 2 - 0.28)
    lid.rotation.z = -0.12
    headPivot.add(lid)
    const iris = new THREE.Mesh(new THREE.TorusGeometry(0.054, 0.010, 8, 24), irisMat)
    iris.position.copy(eye.position).addScaledVector(new THREE.Vector3(side * 0.94, 0.2, 0.28).normalize(), 0.004)
    iris.rotation.y = side * (Math.PI / 2 - 0.28)
    iris.rotation.x = -0.14
    headPivot.add(iris)
    const shine = new THREE.Mesh(new THREE.SphereGeometry(0.013, 8, 6), shineMat)
    shine.position.set(side * 0.190, 0.118, 0.330)
    headPivot.add(shine)
    // tympanic (ear) plate behind the eye
    const pit = new THREE.Mesh(makeLoftZ([
      { z: -0.012, rx: 0.020, ry: 0.038, n: 2.6 },
      { z: 0.004, rx: 0.026, ry: 0.046, n: 2.6 },
      { z: 0.014, rx: 0.020, ry: 0.038, n: 2.6 }
    ], 14, 8), hornMat)
    pit.position.set(side * 0.190, 0.036, 0.160)
    pit.rotation.y = side * (Math.PI / 2 - 0.22)
    headPivot.add(pit)
  }
  g.add(headPivot)

  // ---- limb sockets: lofted stubs bridging shell opening to flipper root ----
  const socketGeo = makeLoftZ([
    { z: 0, rx: 0.20, ry: 0.19, rd: 0.17, n: 2.4 },
    { z: 0.10, rx: 0.185, ry: 0.175, rd: 0.155, n: 2.4 },
    { z: 0.20, rx: 0.150, ry: 0.140, rd: 0.125, n: 2.3 },
    { z: 0.27, rx: 0.115, ry: 0.105, rd: 0.095, n: 2.2 }
  ], 16, 14)
  const hipGeo = makeLoftZ([
    { z: 0, rx: 0.17, ry: 0.16, rd: 0.145, n: 2.4 },
    { z: 0.09, rx: 0.150, ry: 0.140, rd: 0.125, n: 2.3 },
    { z: 0.17, rx: 0.115, ry: 0.105, rd: 0.095, n: 2.2 },
    { z: 0.22, rx: 0.085, ry: 0.078, rd: 0.070, n: 2.2 }
  ], 14, 12)
  for (const sx of [1, -1]) {
    const sh = new THREE.Mesh(socketGeo, skinMat)
    sh.position.set(sx * 0.40, -0.06, 0.34)
    sh.rotation.y = sx * (Math.PI / 2 - 0.35)
    g.add(sh)
    const hp = new THREE.Mesh(hipGeo, skinMat)
    hp.position.set(sx * 0.36, -0.07, -0.94)
    hp.rotation.y = sx * (Math.PI / 2 + 0.45)
    g.add(hp)
  }

  // ---- flippers ----
  const frontGeo = makeFlipperGeometry({
    len: 1.12,
    chord: 0.46,
    thick: 0.052,
    ch: [0.80, 1.00, 0.99, 0.90, 0.74, 0.52, 0.18],
    le: [0.44, 0.46, 0.38, 0.22, 0.00, -0.26, -0.54],
    th: [1.00, 0.96, 0.82, 0.64, 0.46, 0.28, 0.10],
    droop: [0.00, -0.01, -0.03, -0.07, -0.13, -0.21, -0.31],
    twist: [0.00, 0.04, 0.10, 0.18, 0.28, 0.38, 0.46],
    digits: 5
  })
  const rearGeo = makeFlipperGeometry({
    len: 0.60,
    chord: 0.40,
    thick: 0.046,
    ch: [0.86, 1.00, 1.02, 0.94, 0.72, 0.40],
    le: [0.44, 0.46, 0.40, 0.28, 0.10, -0.10],
    th: [1.00, 0.94, 0.80, 0.60, 0.38, 0.16],
    droop: [0.00, -0.01, -0.03, -0.06, -0.10, -0.15],
    twist: [0.00, 0.05, 0.12, 0.20, 0.28, 0.34],
    digits: 4
  })
  const clawGeo = makeLoftZ([
    { z: 0, rx: 0.026, ry: 0.022 },
    { z: 0.035, rx: 0.019, ry: 0.016 },
    { z: 0.065, rx: 0.010, ry: 0.009 },
    { z: 0.082, rx: 0.003, ry: 0.003 }
  ], 10, 8)
  const frontGeoL = mirrorX(frontGeo)
  const rearGeoL = mirrorX(rearGeo)
  const flippers = []
  for (const sx of [1, -1]) {
    const pivot = new THREE.Group()
    pivot.position.set(sx * 0.60, -0.09, 0.32)
    pivot.rotation.y = sx * 0.55
    pivot.add(new THREE.Mesh(sx > 0 ? frontGeo : frontGeoL, skinMat))
    // claw on the leading edge, as on a real fore-flipper
    const claw = new THREE.Mesh(clawGeo, hornMat)
    claw.position.set(sx * 0.52, -0.012, 0.20)
    claw.rotation.y = sx * -0.5
    claw.rotation.z = sx * -0.25
    pivot.add(claw)
    g.add(pivot)
    flippers.push({ pivot, front: true, side: sx })
  }
  for (const sx of [1, -1]) {
    const pivot = new THREE.Group()
    pivot.position.set(sx * 0.52, -0.10, -1.00)
    pivot.rotation.y = sx * 1.15
    pivot.add(new THREE.Mesh(sx > 0 ? rearGeo : rearGeoL, skinMat))
    g.add(pivot)
    flippers.push({ pivot, front: false, side: sx })
  }

  // ---- tail ----
  const tailPivot = new THREE.Group()
  tailPivot.position.set(0, -0.09, -1.24)
  const tailGeo = makeLoftZ([
    { z: 0, cy: 0, rx: 0.115, ry: 0.100, rd: 0.090, n: 2.4 },
    { z: 0.10, cy: -0.012, rx: 0.094, ry: 0.082, rd: 0.074, n: 2.4 },
    { z: 0.22, cy: -0.028, rx: 0.070, ry: 0.062, rd: 0.056, n: 2.3 },
    { z: 0.32, cy: -0.044, rx: 0.048, ry: 0.044, rd: 0.040, n: 2.2 },
    { z: 0.40, cy: -0.058, rx: 0.030, ry: 0.028, rd: 0.026, n: 2.2 },
    { z: 0.44, cy: -0.066, rx: 0.017, ry: 0.016, rd: 0.015, n: 2.2 }
  ], 14, 20, (s, a, t) => 1 + 0.05 * Math.sin(t * 26) * (1 - t))
  tailGeo.rotateY(Math.PI)
  tailPivot.add(new THREE.Mesh(tailGeo, skinMat))
  g.add(tailPivot)

  g.scale.setScalar(1.15)
  return { group: g, flippers, head: headPivot, jaw: jawPivot, tailPivot }
}

function makeGullBodyCanvas() {
  const W = 128, H = 128
  const c = makeCanvas(W, H)
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#f2f4f6'
  ctx.fillRect(0, 0, W, H)
  const back = ctx.createLinearGradient(0, 0, 0, H * 0.55)
  back.addColorStop(0, 'rgba(138,148,158,0.85)')
  back.addColorStop(1, 'rgba(138,148,158,0)')
  ctx.fillStyle = back
  ctx.fillRect(0, 0, W, H * 0.55)
  for (let i = 0; i < 220; i++) {
    const x = Math.random() * W, y = Math.random() * H * 0.5
    ctx.fillStyle = `rgba(110,122,134,${0.05 + Math.random() * 0.1})`
    ctx.fillRect(x, y, 1.5, 1)
  }
  return c
}

function makeGullWingCanvas() {
  const W = 256, H = 128
  const c = makeCanvas(W, H)
  const ctx = c.getContext('2d')
  const g = ctx.createLinearGradient(0, 0, W, 0)
  g.addColorStop(0, '#eef1f3')
  g.addColorStop(0.5, '#ccd3d9')
  g.addColorStop(0.75, '#98a1aa')
  g.addColorStop(0.82, '#4a525a')
  g.addColorStop(0.9, '#262c32')
  g.addColorStop(1, '#1c2126')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)
  // feather separations, denser and more splayed toward the tip
  for (let i = 0; i < 46; i++) {
    const x = 14 + (i / 46) * (W - 20) + Math.random() * 3
    const lean = 4 + (x / W) * 14
    ctx.strokeStyle = `rgba(45,54,64,${0.08 + Math.random() * 0.1})`
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(x, 2)
    ctx.lineTo(x - lean, H - 2)
    ctx.stroke()
  }
  for (let i = 0; i < 300; i++) {
    ctx.fillStyle = `rgba(255,255,255,${0.04 + Math.random() * 0.07})`
    ctx.fillRect(Math.random() * W * 0.8, Math.random() * H, 1, 1)
  }
  return c
}

function makeGullBodyGeometry() {
  // body of revolution: pointed breast -> plump middle -> narrow rear
  const pts2d = [
    [0.004, 0.34], [0.055, 0.30], [0.095, 0.22], [0.125, 0.10],
    [0.135, -0.02], [0.115, -0.12], [0.075, -0.22], [0.035, -0.30], [0.004, -0.33]
  ]
  const curve = new THREE.CatmullRomCurve3(pts2d.map((p) => new THREE.Vector3(p[0], p[1], 0)))
  const pts = curve.getPoints(24).map((p) => new THREE.Vector2(Math.max(0.002, p.x), p.y))
  const geo = new THREE.LatheGeometry(pts, 20)
  geo.rotateX(Math.PI / 2)
  const p = geo.attributes.position
  for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * 0.85)
  geo.computeVertexNormals()
  return geo
}

function makeGullWingSegment(points) {
  const s = new THREE.Shape()
  s.moveTo(points[0][0], points[0][1])
  for (let i = 1; i < points.length; i++) {
    if (i < points.length - 1) {
      const c = points[i]
      const nx = points[i + 1][0], ny = points[i + 1][1]
      s.quadraticCurveTo(c[0], c[1], (c[0] + nx) / 2, (c[1] + ny) / 2)
    } else {
      s.lineTo(points[i][0], points[i][1])
    }
  }
  s.closePath()
  const geo = new THREE.ShapeGeometry(s, 10)
  geo.rotateX(Math.PI / 2)
  const uv = geo.attributes.uv
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i), v = uv.getY(i)
    if (u < minU) minU = u
    if (u > maxU) maxU = u
    if (v < minV) minV = v
    if (v > maxV) maxV = v
  }
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, (uv.getX(i) - minU) / (maxU - minU), (uv.getY(i) - minV) / (maxV - minV))
  }
  return geo
}

// coverts / secondaries: body -> elbow
const GULL_WING_INNER = [
  [0, 0.03], [0.16, 0.13], [0.34, 0.17], [0.50, 0.17],
  [0.62, 0.10], [0.64, -0.02], [0.52, -0.13], [0.30, -0.15], [0.08, -0.10]
]
// primaries: elbow -> tip
const GULL_WING_OUTER = [
  [0, 0.03], [0.22, 0.085], [0.42, 0.07], [0.54, 0.02],
  [0.53, -0.05], [0.40, -0.10], [0.18, -0.11], [0.0, -0.06]
]

function makeGullCovertCanvas() {
  const W = 256, H = 128
  const c = makeCanvas(W, H)
  const ctx = c.getContext('2d')
  const g = ctx.createLinearGradient(0, 0, W, 0)
  g.addColorStop(0, '#f4f6f8')
  g.addColorStop(0.6, '#dde2e7')
  g.addColorStop(1, '#b8c0c8')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)
  // scalloped covert rows radiating from the shoulder
  for (let k = 0; k < 7; k++) {
    const r = 26 + k * 30
    ctx.strokeStyle = `rgba(110,122,134,${0.30 - k * 0.035})`
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.arc(0, H / 2, r, -1.15, 1.15)
    ctx.stroke()
  }
  for (let i = 0; i < 260; i++) {
    ctx.fillStyle = `rgba(255,255,255,${0.05 + Math.random() * 0.08})`
    ctx.fillRect(Math.random() * W, Math.random() * H, 1, 1)
  }
  return c
}

function makeGull(texAssets) {
  const g = new THREE.Group()
  const bodyTex = toTexture(makeGullBodyCanvas())
  const covertTex = toTexture(makeGullCovertCanvas())
  const primaryTex = toTexture(makeGullWingCanvas())
  if (texAssets) texAssets.push(bodyTex, covertTex, primaryTex)

  const whiteMat = new THREE.MeshStandardMaterial({ map: bodyTex, roughness: 0.75 })
  const covertMat = new THREE.MeshStandardMaterial({ map: covertTex, roughness: 0.7, side: THREE.DoubleSide })
  const primaryMat = new THREE.MeshStandardMaterial({ map: primaryTex, roughness: 0.7, side: THREE.DoubleSide })
  const beakMat = new THREE.MeshStandardMaterial({ color: 0xe09a1c, roughness: 0.5 })
  const beakLowerMat = new THREE.MeshStandardMaterial({ color: 0x6a5638, roughness: 0.55 })
  const beakTipMat = new THREE.MeshStandardMaterial({ color: 0x3a3f45, roughness: 0.5 })
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x1a1d20, roughness: 0.35 })
  const eyeRingMat = new THREE.MeshStandardMaterial({ color: 0x33383e, roughness: 0.6 })

  // body of revolution (plump breast, narrow rear)
  const body = new THREE.Mesh(makeGullBodyGeometry(), whiteMat)
  g.add(body)

  // tail fan: 5 slightly spread feathers, raised
  const featherGeo = new THREE.PlaneGeometry(0.05, 0.21)
  featherGeo.translate(0, -0.105, 0)
  const tailPivot = new THREE.Group()
  tailPivot.position.set(0, 0.02, -0.30)
  for (let i = 0; i < 5; i++) {
    const feather = new THREE.Mesh(featherGeo, whiteMat)
    feather.rotation.set(1.92, (i - 2) * 0.26, 0)
    tailPivot.add(feather)
  }
  g.add(tailPivot)

  // curved neck (tube along an S-curve)
  const neckCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.02, 0.24),
    new THREE.Vector3(0, 0.09, 0.33),
    new THREE.Vector3(0, 0.15, 0.42)
  ])
  g.add(new THREE.Mesh(new THREE.TubeGeometry(neckCurve, 12, 0.05, 10), whiteMat))

  // head + dark eye-ring + eyes
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.075, 14, 10), whiteMat)
  head.scale.set(0.9, 0.95, 1.15)
  head.position.set(0, 0.17, 0.47)
  g.add(head)
  for (const side of [1, -1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.014, 10, 8), eyeMat)
    eye.position.set(side * 0.058, 0.185, 0.515)
    g.add(eye)
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.019, 0.0045, 6, 20), eyeRingMat)
    ring.position.copy(eye.position)
    ring.rotation.y = side * Math.PI / 2
    g.add(ring)
  }
  // beak: orange upper mandible + corythaide knob + dark lower mandible + black tip
  const beakUpper = new THREE.Mesh(new THREE.ConeGeometry(0.021, 0.11, 8), beakMat)
  beakUpper.rotation.x = Math.PI / 2 + 0.18
  beakUpper.position.set(0, 0.165, 0.555)
  g.add(beakUpper)
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.013, 8, 6), beakMat)
  knob.position.set(0, 0.185, 0.535)
  g.add(knob)
  const beakTip = new THREE.Mesh(new THREE.ConeGeometry(0.010, 0.032, 8), beakTipMat)
  beakTip.rotation.x = Math.PI / 2 + 0.18
  beakTip.position.set(0, 0.149, 0.605)
  g.add(beakTip)
  const beakLower = new THREE.Mesh(new THREE.ConeGeometry(0.011, 0.075, 8), beakLowerMat)
  beakLower.rotation.x = Math.PI / 2 + 0.30
  beakLower.position.set(0, 0.152, 0.565)
  g.add(beakLower)
  // tucked legs
  for (const side of [1, -1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.08, 6), beakMat)
    leg.rotation.x = Math.PI / 2
    leg.position.set(side * 0.032, -0.11, -0.05)
    g.add(leg)
  }

  // two-segment wings: shoulder pivot -> coverts -> elbow -> primaries
  const innerGeo = makeGullWingSegment(GULL_WING_INNER)
  const outerGeo = makeGullWingSegment(GULL_WING_OUTER)
  const mkSide = (mirror) => {
    const pivot = new THREE.Group()
    pivot.position.set(mirror ? -0.05 : 0.05, 0.06, 0.06)
    if (mirror) pivot.rotation.y = Math.PI
    pivot.add(new THREE.Mesh(innerGeo, covertMat))
    const elbow = new THREE.Group()
    elbow.position.set(0.58, 0, 0.02)
    elbow.add(new THREE.Mesh(outerGeo, primaryMat))
    pivot.add(elbow)
    g.add(pivot)
    return { pivot, elbow }
  }
  const { pivot: pivotL, elbow: elbowL } = mkSide(false)
  const { pivot: pivotR, elbow: elbowR } = mkSide(true)
  return { group: g, pivotL, pivotR, elbowL, elbowR }
}

// ---------- scene ----------

export function useOceanScene(containerRef) {
  let renderer, scene, camera, orbit, frame, stopCameraMove, composer, bloomPass
  let disposed = false
  const autoRotate = ref(true)
  const focusKey = ref('overview')
  const texAssets = []

  // camera rig state
  let focusController = null
  let startFocusRef = null
  let updateCameraFocusRef = null
  let focusCleanup = null
  let pendingFocus = null

  // state
  let fishSchools = []
  let turtle, turtleAngle = 0
  let jellies = []
  let gulls = []
  let mantas = []
  let dolphins = []
  let crabs = []
  let perchedGulls = []
  let kelpWindShader = null
  let bubbleData = null
  let beamGroup = null
  let lampLight = null
  let waterMat = null
  let waterReflector = null
  let shoreFoamMat = null
  let dock = null
  let hut = null
  let sloop = null
  let arch = null
  let buoys = []
  let dockLights = []
  let hutLight = null
  let sloopLight = null
  const hutSmoke = []

  function toggleAutoRotate() {
    autoRotate.value = !autoRotate.value
  }

  function focusOn(key) {
    focusController?.(key)
  }

  function init() {
    if (!containerRef.value) return
    disposed = false
    fishSchools = []
    jellies = []
    gulls = []
    mantas = []
    dolphins = []
    crabs = []
    perchedGulls = []
    buoys = []
    dockLights = []
    hutSmoke.length = 0
    dock = hut = sloop = arch = null
    hutLight = sloopLight = null
    shoreFoamMat = null
    const container = containerRef.value
    const width = container.clientWidth
    const height = container.clientHeight
    const dpr = Math.min(window.devicePixelRatio, 2)

    renderer = new THREE.WebGLRenderer({ antialias: true })
    renderer.setSize(width, height)
    renderer.setPixelRatio(dpr)
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.08
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFShadowMap
    container.appendChild(renderer.domElement)

    scene = new THREE.Scene()
    scene.fog = new THREE.Fog(0xf0a176, 70, 265)
    const aspect0 = width / height
    camera = new THREE.PerspectiveCamera(aspect0 < 1 ? 60 : 55, aspect0, 0.3, 700)
    camera.position.copy(OVERVIEW_POS)

    composer = new EffectComposer(renderer)
    composer.setPixelRatio(dpr)
    composer.setSize(width, height)
    composer.addPass(new RenderPass(scene, camera))
    bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.3, 0.5, 0.82)
    composer.addPass(bloomPass)
    composer.addPass(new OutputPass())

    orbit = new OrbitControls(camera, renderer.domElement)
    orbit.target.copy(OVERVIEW_TARGET)
    orbit.enableDamping = true
    orbit.dampingFactor = 0.05
    orbit.minDistance = 6
    orbit.maxDistance = 130
    orbit.autoRotate = true
    orbit.autoRotateSpeed = 0.25
    stopCameraMove = useCameraMove(camera, orbit, 20)

    // ---- sky ----
    const sunTex = makeRadialTexture(128, [
      [0, 'rgba(255,250,235,1)'],
      [0.4, 'rgba(255,214,150,0.55)'],
      [1, 'rgba(255,190,120,0)']
    ])
    texAssets.push(sunTex)
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(380, 32, 20),
      new THREE.ShaderMaterial({
        vertexShader: SKY_VERT,
        fragmentShader: SKY_FRAG,
        uniforms: {
          uSunDir: { value: SUN_DIR },
          uHorizon: { value: new THREE.Color(0xffb37a) },
          uZenith: { value: new THREE.Color(0x2b4f8c) },
          uDeep: { value: new THREE.Color(0x0a2c3e) }
        },
        side: THREE.BackSide,
        depthWrite: false
      })
    )
    scene.add(sky)
    const sunSprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: sunTex, transparent: true, opacity: 0.85,
      blending: THREE.AdditiveBlending, depthWrite: false
    }))
    sunSprite.position.copy(SUN_POS)
    sunSprite.scale.setScalar(44)
    scene.add(sunSprite)
    const sunHalo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: sunTex, color: 0xffb070, transparent: true, opacity: 0.32,
      blending: THREE.AdditiveBlending, depthWrite: false
    }))
    sunHalo.position.copy(SUN_POS)
    sunHalo.scale.setScalar(126)
    sunHalo.material.opacity = 0.2
    scene.add(sunHalo)

    // ---- lights ----
    scene.add(new THREE.AmbientLight(0x4a7a9a, 0.72))
    scene.add(new THREE.HemisphereLight(0xbfe8ff, 0x0a3444, 0.52))
    const sunLight = new THREE.DirectionalLight(0xffd9a8, 2.35)
    sunLight.position.set(90, 34, -120)
    sunLight.castShadow = true
    sunLight.shadow.mapSize.set(2048, 2048)
    sunLight.shadow.camera.left = -52
    sunLight.shadow.camera.right = 52
    sunLight.shadow.camera.top = 52
    sunLight.shadow.camera.bottom = -52
    sunLight.shadow.camera.near = 1
    sunLight.shadow.camera.far = 320
    sunLight.shadow.bias = -0.0005
    sunLight.shadow.normalBias = 0.025
    scene.add(sunLight)

    // ---- sea floor ----
    {
      const geo = new THREE.PlaneGeometry(170, 170, 64, 64)
      geo.rotateX(-Math.PI / 2)
      const pos = geo.attributes.position
      const colors = new Float32Array(pos.count * 3)
      const sandA = new THREE.Color(0xd8c08a)
      const sandB = new THREE.Color(0xa8906a)
      const sandC = new THREE.Color(0x7a6a52)
      const c = new THREE.Color()
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i)
        const z = pos.getZ(i)
        const h = floorHeight(x, z)
        pos.setY(i, h)
        const t = THREE.MathUtils.clamp((h + 6) / 3, 0, 1)
        c.copy(sandC).lerp(sandA, t)
        c.lerp(sandB, 0.35 * Math.max(0, Math.sin(x * 0.9 + z * 0.7)))
        colors[i * 3] = c.r
        colors[i * 3 + 1] = c.g
        colors[i * 3 + 2] = c.b
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
      geo.computeVertexNormals()
      const sandTex = toTexture(makeSandCanvas())
      sandTex.repeat.set(10, 10)
      texAssets.push(sandTex)
      const floor = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
        map: sandTex, bumpMap: sandTex, bumpScale: 0.3, vertexColors: true, roughness: 0.95, metalness: 0
      }))
      floor.receiveShadow = true
      scene.add(floor)
    }

    // ---- water surface + planar reflection ----
    // Hidden Reflector mesh renders the mirrored scene into its render target; the visible
    // water shader samples that target, so the underwater reef/floor stays visible through it.
    {
      const mirror = new Reflector(new THREE.PlaneGeometry(170, 170), {
        clipBias: 0.003,
        textureWidth: 1024,
        textureHeight: 1024,
        color: 0xffffff
      })
      mirror.rotation.x = -Math.PI / 2 // Reflector derives its mirror normal from the mesh rotation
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
          uDeep: { value: new THREE.Color(0x0d4658) },
          uShallow: { value: new THREE.Color(0x1c838a) },
          uSunDir: { value: SUN_DIR },
          uSunColor: { value: new THREE.Color(0xffc890) },
          uReflectionMatrix: mirror.material.uniforms.textureMatrix,
          tReflection: { value: mirror.getRenderTarget().texture }
        },
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: false
      })

      const geo = new THREE.PlaneGeometry(170, 170, 72, 72)
      geo.rotateX(-Math.PI / 2)
      const water = new THREE.Mesh(geo, waterMat)
      water.position.y = WATER_Y
      water.layers.set(1) // never rendered inside its own mirror pass
      scene.add(water)
    }

    // ---- island ----
    {
      const geo = new THREE.SphereGeometry(14, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2)
      geo.scale(1, 0.12, 1)
      const islandTex = toTexture(makeIslandCanvas())
      texAssets.push(islandTex)
      const island = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
        map: islandTex, bumpMap: islandTex, bumpScale: 0.3, roughness: 0.95
      }))
      island.position.y = -0.5
      island.castShadow = true
      island.receiveShadow = true
      scene.add(island)

      // shoreline foam ring (pulses with the water shader foam)
      const foamMat = new THREE.MeshBasicMaterial({ color: 0xfff4e0, transparent: true, opacity: 0.3, depthWrite: false })
      const foam = new THREE.Mesh(
        new THREE.TorusGeometry(13.42, 0.065, 6, 72),
        foamMat
      )
      foam.rotation.x = Math.PI / 2
      foam.scale.set(1, 0.5, 1)
      foam.position.y = -0.02
      foam.layers.set(1) // flat water decal: main camera only, not mirrored
      scene.add(foam)
      shoreFoamMat = foamMat

      // waterline rocks break up the smooth island rim
      {
        const shoreRockGeo = new THREE.DodecahedronGeometry(0.58, 0)
        const shoreRockMat = new THREE.MeshStandardMaterial({ color: 0x8c8070, roughness: 0.92, flatShading: true })
        const capacity = 34
        const im = new THREE.InstancedMesh(shoreRockGeo, shoreRockMat, capacity)
        const dm = new THREE.Object3D()
        let placed = 0
        for (let i = 0; i < capacity; i++) {
          const a = (i / capacity) * Math.PI * 2 + (Math.random() - 0.5) * 0.1
          // keep the harbor landing clear of shoreline boulders
          const dA = Math.atan2(Math.sin(a - 0.7), Math.cos(a - 0.7))
          if (Math.abs(dA) < 0.56) continue
          const rr = 12.95 + Math.random() * 0.7
          const s = 0.42 + Math.random() * 0.52
          dm.position.set(Math.cos(a) * rr, islandTopY(rr) * 0.5 - 0.05, Math.sin(a) * rr)
          dm.rotation.set(Math.random(), Math.random() * Math.PI, Math.random())
          dm.scale.set(s * (0.85 + Math.random() * 0.45), s * (0.55 + Math.random() * 0.4), s * (0.85 + Math.random() * 0.45))
          dm.updateMatrix()
          im.setMatrixAt(placed++, dm.matrix)
        }
        im.count = placed
        im.instanceMatrix.needsUpdate = true
        im.castShadow = true
        im.receiveShadow = true
        scene.add(im)
      }

      // shrub clusters
      const shrubColors = [0x3f7a45, 0x4a8a4f, 0x35703d]
      const shrubSpots = [[2.5, 0.5], [-3, -2], [1, -4], [-2, 3.5], [4, 2.8], [-4.5, 1.5]]
      for (let i = 0; i < shrubSpots.length; i++) {
        const [dx, dz] = shrubSpots[i]
        const d = Math.hypot(dx, dz)
        const bush = new THREE.Group()
        const bmat = new THREE.MeshStandardMaterial({ color: shrubColors[i % 3], roughness: 0.9, flatShading: true })
        for (let b = 0; b < 3; b++) {
          const blob = new THREE.Mesh(new THREE.IcosahedronGeometry(0.4 + Math.random() * 0.25, 1), bmat)
          blob.scale.set(1 + Math.random() * 0.4, 0.55 + Math.random() * 0.2, 1 + Math.random() * 0.4)
          blob.position.set((Math.random() - 0.5) * 0.5, 0.22, (Math.random() - 0.5) * 0.5)
          blob.castShadow = true
          bush.add(blob)
        }
        bush.position.set(dx, islandTopY(d), dz)
        scene.add(bush)
      }

      // palm trees (curved ringed trunks + leaflet fronds + coconuts)
      {
        const trunkTex = toTexture(makeTrunkCanvas())
        texAssets.push(trunkTex)
        const trunkMat = new THREE.MeshStandardMaterial({ map: trunkTex, bumpMap: trunkTex, bumpScale: 0.15, roughness: 0.9 })
        const frondMat = new THREE.MeshStandardMaterial({ color: 0x2f8a4a, roughness: 0.8, side: THREE.DoubleSide })
        const cocoMat = new THREE.MeshStandardMaterial({ color: 0x4a3826, roughness: 0.9 })
        const cocoGeo = new THREE.SphereGeometry(0.09, 8, 6)
        const palms = [
          [4.5, 0], [6.5, 1.2], [8, -2.5], [5.5, -4], [-6, 3], [-4, -5.5]
        ]
        const m4 = new THREE.Matrix4()
        for (const [dx, dz] of palms) {
          const d = Math.hypot(dx, dz)
          const palm = new THREE.Group()
          const lean = 0.6 + Math.random() * 1.2
          const trunkCurve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(0, 0, 0),
            new THREE.Vector3(0.04 * lean, 1.0, 0.02 * lean),
            new THREE.Vector3(0.14 * lean, 2.0, 0.05 * lean),
            new THREE.Vector3(0.26 * lean, 2.85, 0.08 * lean)
          ])
          const trunkGeo = new THREE.TubeGeometry(trunkCurve, 12, 0.11, 8)
          {
            const tv = trunkGeo.attributes.uv
            const tp = trunkGeo.attributes.position
            for (let i = 0; i < tp.count; i++) {
              const tt = tv.getX(i)
              const f = 1.3 - 0.75 * tt
              const c = trunkCurve.getPoint(tt)
              tp.setX(i, c.x + (tp.getX(i) - c.x) * f)
              tp.setZ(i, c.z + (tp.getZ(i) - c.z) * f)
            }
            trunkGeo.computeVertexNormals()
          }
          const trunk = new THREE.Mesh(trunkGeo, trunkMat)
          trunk.castShadow = true
          palm.add(trunk)
          // crown: 8 fronds merged into one mesh
          const crownParts = []
          for (let i = 0; i < 8; i++) {
            const geo = makePalmFrondGeometry(Math.random() * 0.5, Math.random)
            const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(
              -0.08 + Math.random() * 0.18,
              (i / 8) * Math.PI * 2 + Math.random() * 0.3,
              0
            ))
            m4.compose(new THREE.Vector3(0, (i % 2) * 0.05, 0), q, new THREE.Vector3(1, 1, 1))
            geo.applyMatrix4(m4)
            crownParts.push(geo)
          }
          const crown = new THREE.Mesh(BufferGeometryUtils.mergeGeometries(crownParts), frondMat)
          const crownPos = trunkCurve.getPoint(1)
          crown.position.set(crownPos.x, crownPos.y + 0.02, crownPos.z)
          crown.castShadow = true
          palm.add(crown)
          // coconuts
          for (let k = 0; k < 3; k++) {
            const a = Math.random() * Math.PI * 2
            const coco = new THREE.Mesh(cocoGeo, cocoMat)
            coco.position.set(crownPos.x + Math.cos(a) * 0.1, crownPos.y - 0.08, crownPos.z + Math.sin(a) * 0.1)
            palm.add(coco)
          }
          palm.position.set(dx, islandTopY(d), dz)
          palm.rotation.y = Math.random() * Math.PI * 2
          scene.add(palm)
        }
      }
      // boulders
      const rockGeo = new THREE.DodecahedronGeometry(0.6, 0)
      const rockMat = new THREE.MeshStandardMaterial({ color: 0x8a8074, roughness: 0.9, flatShading: true })
      const rocks = new THREE.InstancedMesh(rockGeo, rockMat, 5)
      const dummy = new THREE.Object3D()
      for (let i = 0; i < 5; i++) {
        const a = i * 1.9 + 2.0
        const d = 2.5 + (i % 3) * 1.5
        const s = 0.4 + Math.random() * 0.5
        dummy.position.set(Math.cos(a) * d, islandTopY(d) + s * 0.2, Math.sin(a) * d)
        dummy.rotation.set(Math.random(), Math.random() * Math.PI, Math.random())
        dummy.scale.setScalar(s)
        dummy.updateMatrix()
        rocks.setMatrixAt(i, dummy.matrix)
      }
      rocks.instanceMatrix.needsUpdate = true
      rocks.castShadow = true
      scene.add(rocks)
    }

    // ---- lighthouse (detailed, weathered) ----
    {
      const lh = makeLighthouse(texAssets)
      beamGroup = lh.beamGroup
      lampLight = lh.lampLight
      scene.add(lh.group)
    }

    // ---- kelp (GPU wind, from forest pattern) ----
    {
      const count = 90
      const kelpGeo = makeKelpGeometry()
      const kelpMat = new THREE.MeshStandardMaterial({
        color: 0xffffff, roughness: 0.8, side: THREE.DoubleSide
      })
      kelpMat.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = { value: 0 }
        shader.vertexShader = shader.vertexShader
          .replace(
            '#include <common>',
            `#include <common>
             uniform float uTime;`
          )
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
             vec4 kelpPos = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
             float kelpPhase = kelpPos.x * 0.31 + kelpPos.z * 0.27;
             float kelpW = transformed.y * transformed.y;
             transformed.x += kelpW * sin(uTime * 1.1 + kelpPhase) * 0.16;
             transformed.z += kelpW * cos(uTime * 0.8 + kelpPhase * 1.4) * 0.13;`
          )
        kelpWindShader = shader
      }
      const kelp = new THREE.InstancedMesh(kelpGeo, kelpMat, count)
      const dummy = new THREE.Object3D()
      let placed = 0
      for (let attempt = 0; attempt < count * 4 && placed < count; attempt++) {
        const a = Math.random() * Math.PI * 2
        const d = 16 + Math.random() * 24
        const x = Math.cos(a) * d
        const z = Math.sin(a) * d
        const y = floorHeight(x, z)
        if (y > -1.6) continue
        const sY = 2 + Math.random() * 2.6
        dummy.position.set(x, y, z)
        dummy.rotation.set(0, Math.random() * Math.PI * 2, 0)
        dummy.scale.set(0.8 + Math.random() * 0.6, sY, 0.8 + Math.random() * 0.6)
        dummy.updateMatrix()
        kelp.setMatrixAt(placed, dummy.matrix)
        kelp.setColorAt(placed, new THREE.Color(0x2f8a4a).multiplyScalar(0.6 + Math.random() * 0.55))
        placed++
      }
      kelp.count = placed
      kelp.instanceMatrix.needsUpdate = true
      if (kelp.instanceColor) kelp.instanceColor.needsUpdate = true
      scene.add(kelp)
    }

    // ---- coral reef ----
    {
      const dummyRand = Math.random
      const types = [0, 1, 2, 3, 4].map((t) => ({
        geo: makeCoralGeometry(t, dummyRand),
        mat: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7, flatShading: true, side: THREE.DoubleSide })
      }))
      const palettes = [0xff6a4a, 0xffb03a, 0xff4a7a, 0x4ac0d9, 0xc86aff]
      const dummy = new THREE.Object3D()
      types.forEach((t, ti) => {
        const n = 35
        const im = new THREE.InstancedMesh(t.geo, t.mat, n)
        let placed = 0
        for (let attempt = 0; attempt < n * 5 && placed < n; attempt++) {
          const a = Math.random() * Math.PI * 2
          const d = 15 + Math.random() * 24
          const x = Math.cos(a) * d
          const z = Math.sin(a) * d
          const y = floorHeight(x, z)
          if (y > -1.7) continue
          const s = 0.7 + Math.random() * 1.0
          dummy.position.set(x, y, z)
          dummy.rotation.set(0, Math.random() * Math.PI * 2, 0)
          dummy.scale.setScalar(s)
          dummy.updateMatrix()
          im.setMatrixAt(placed, dummy.matrix)
          im.setColorAt(placed, new THREE.Color(palettes[Math.floor(Math.random() * palettes.length)]).multiplyScalar(0.75 + Math.random() * 0.4))
          placed++
        }
        im.count = placed
        im.instanceMatrix.needsUpdate = true
        if (im.instanceColor) im.instanceColor.needsUpdate = true
        scene.add(im)
      })
      // scattered rocks
      const rockGeo = new THREE.DodecahedronGeometry(1, 0)
      const rocks = new THREE.InstancedMesh(rockGeo, new THREE.MeshStandardMaterial({ color: 0x6a7a72, roughness: 0.9, flatShading: true }), 25)
      let placed = 0
      for (let attempt = 0; attempt < 120 && placed < 25; attempt++) {
        const a = Math.random() * Math.PI * 2
        const d = 14 + Math.random() * 30
        const x = Math.cos(a) * d
        const z = Math.sin(a) * d
        const y = floorHeight(x, z)
        dummy.position.set(x, y - 0.15, z)
        dummy.rotation.set(Math.random(), Math.random() * Math.PI, Math.random())
        dummy.scale.set(0.5 + Math.random() * 1.2, 0.4 + Math.random() * 0.9, 0.5 + Math.random() * 1.2)
        dummy.updateMatrix()
        rocks.setMatrixAt(placed, dummy.matrix)
        placed++
      }
      rocks.count = placed
      rocks.instanceMatrix.needsUpdate = true
      scene.add(rocks)
    }

    // ---- fish schools (instanced) ----
    {
      const fishGeo = makeFishGeometry()
      const fishMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.45, metalness: 0.25, side: THREE.DoubleSide })
      const schools = [
        { R: 20, y: -2.2, speed: 0.14, phase: 0, tint: 0xff8a3a, n: 60, scale: 1 },
        { R: 24, y: -3.2, speed: -0.1, phase: 2.4, tint: 0x4ab8ff, n: 60, scale: 1 },
        { R: 15, y: -2.7, speed: 0.2, phase: 4.2, tint: 0xffc23a, n: 40, scale: 0.55 },
        { R: 17.5, y: -1.75, speed: 0.24, phase: 1.3, tint: 0xff6a3c, n: 36, scale: 0.4 },
        { R: 30, y: -2.35, speed: -0.16, phase: 4.4, tint: 0x8fe2ff, n: 54, scale: 0.48 }
      ]
      for (const sc of schools) {
        const im = new THREE.InstancedMesh(fishGeo, fishMat.clone(), sc.n)
        const offsets = []
        for (let i = 0; i < sc.n; i++) {
          offsets.push(new THREE.Vector3(
            (Math.random() - 0.5) * 13,
            (Math.random() - 0.5) * 2.6,
            (Math.random() - 0.5) * 8
          ))
          const v = 0.7 + Math.random() * 0.6
          im.setColorAt(i, new THREE.Color(sc.tint).multiplyScalar(v))
        }
        im.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
        im.instanceColor.needsUpdate = true
        scene.add(im)
        fishSchools.push({ im, offsets, ...sc })
      }
    }

    // ---- manta rays gliding over the reef ----
    {
      const defs = [
        { R: 31, y: -2.0, speed: 0.06, phase: 0.4, scale: 1.0 },
        { R: 35.5, y: -2.6, speed: -0.052, phase: 2.6, scale: 0.72 }
      ]
      for (const d of defs) {
        const m = makeManta()
        m.group.scale.setScalar(d.scale)
        m.group.traverse((o) => { if (o.isMesh) o.frustumCulled = false })
        scene.add(m.group)
        mantas.push({ ...m, ...d })
      }
    }

    // ---- leaping dolphin pod in the outer lagoon ----
    {
      const splashTex = makeRadialTexture(64, [
        [0, 'rgba(255,252,244,0.85)'],
        [0.45, 'rgba(224,242,246,0.4)'],
        [1, 'rgba(210,235,240,0)']
      ])
      splashTex.colorSpace = THREE.SRGBColorSpace
      texAssets.push(splashTex)
      const defs = [
        { R: 35.5, speed: 0.088, phase: 0.05, period: 7.0, scale: 1.0, lift: 2.1 },
        { R: 41.0, speed: -0.072, phase: 0.55, period: 8.4, scale: 0.84, lift: 1.9 }
      ]
      for (const d of defs) {
        const dol = makeDolphin()
        dol.group.scale.setScalar(d.scale * 0.95)
        scene.add(dol.group)
        const splashMat = new THREE.SpriteMaterial({
          map: splashTex, color: 0xeaf7fb, transparent: true, opacity: 0, depthWrite: false
        })
        const splash = new THREE.Sprite(splashMat)
        splash.position.set(0, 0.06, 0)
        splash.scale.set(1.2, 0.7, 1)
        scene.add(splash)
        dolphins.push({ ...dol, ...d, a0: 0.6 + d.phase * 2.0, splash })
      }
    }

    // ---- beach crabs scuttling along the shoreline ----
    {
      const defs = [
        { angle: 0.58, radius: 12.25, speed: 0.42, phase: 0.3, scale: 0.86 },
        { angle: 2.18, radius: 12.4, speed: 0.5, phase: 2.4, scale: 0.78 }
      ]
      for (const d of defs) {
        const c = makeCrab()
        c.group.scale.setScalar(d.scale)
        scene.add(c.group)
        crabs.push({ ...c, ...d })
      }
    }

    // ---- sea turtle ----
    {
      const t = makeTurtle(texAssets)
      scene.add(t.group)
      // surfacing bubble trail (pool)
      const bubbleCount = 20
      const bubblePos = new Float32Array(bubbleCount * 3)
      const bubbleAge = new Float32Array(bubbleCount).fill(99)
      const bubbleVel = new Float32Array(bubbleCount)
      const bubbleGeo = new THREE.BufferGeometry()
      bubbleGeo.setAttribute('position', new THREE.BufferAttribute(bubblePos, 3))
      const bubbleMat = new THREE.PointsMaterial({
        color: 0x9adcff, size: 0.09, transparent: true, opacity: 0.45,
        blending: THREE.AdditiveBlending, depthWrite: false
      })
      const bubblePts = new THREE.Points(bubbleGeo, bubbleMat)
      scene.add(bubblePts)
      // tiny companion fish escorting the turtle
      const fryCount = 6
      const fryMat = new THREE.MeshStandardMaterial({
        color: 0xffffff, vertexColors: true, roughness: 0.4, metalness: 0.2, side: THREE.DoubleSide
      })
      const fry = new THREE.InstancedMesh(makeFishGeometry(), fryMat, fryCount)
      const fryOffsets = []
      const fryTints = [0xffd36a, 0x8fe0ff, 0xffb24a, 0xcfeeff, 0xffd36a, 0x9ee6d0]
      for (let i = 0; i < fryCount; i++) {
        const side = i % 2 === 0 ? 1 : -1
        fryOffsets.push(new THREE.Vector3(
          side * (0.75 + (i % 3) * 0.25),
          0.52 + (i % 2) * 0.16,
          -0.7 + i * 0.3
        ))
        fry.setColorAt(i, new THREE.Color(fryTints[i % fryTints.length]))
      }
      fry.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      fry.instanceColor.needsUpdate = true
      fry.frustumCulled = false
      scene.add(fry)
      turtle = {
        ...t,
        diveT: 0,
        fry,
        fryOffsets,
        bubbles: { pts: bubblePts, pos: bubblePos, age: bubbleAge, vel: bubbleVel, count: bubbleCount, timer: 0 }
      }
    }

    // ---- jellyfish (lathe bell + rim + core + GPU-swayed tentacles) ----
    {
      const hues = [0xff7ab8, 0xc88aff, 0x7ad8ff, 0xff9a6a, 0x9affc8, 0x8aff9a, 0xffa0e0, 0xa0c8ff]
      const bellGeo = makeJellyBellGeometry()
      for (let i = 0; i < 8; i++) {
        const hue = hues[i % 8]
        const bellMat = new THREE.MeshStandardMaterial({
          color: hue, emissive: hue, emissiveIntensity: 0.45,
          transparent: true, opacity: 0.42, roughness: 0.3, side: THREE.DoubleSide
        })
        const coreMat = new THREE.MeshStandardMaterial({
          color: hue, emissive: hue, emissiveIntensity: 0.9,
          transparent: true, opacity: 0.5, roughness: 0.3, side: THREE.DoubleSide
        })
        const tentMat = makeJellyTentMat(hue)
        const g = new THREE.Group()
        g.add(new THREE.Mesh(bellGeo, bellMat))
        const core = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), coreMat)
        core.scale.set(1, 0.85, 1)
        core.position.y = 0.16
        g.add(core)
        // 8 thin tentacles + 4 thick oral arms, merged into one sway-animated mesh
        const tentParts = []
        for (let tIdx = 0; tIdx < 8; tIdx++) {
          const a = (tIdx / 8) * Math.PI * 2
          tentParts.push(makeTentacleGeometry(Math.cos(a) * 0.45, Math.sin(a) * 0.45, 0.016, 1.5, 0.5))
        }
        for (let aIdx = 0; aIdx < 4; aIdx++) {
          const a = (aIdx / 4) * Math.PI * 2 + 0.4
          tentParts.push(makeTentacleGeometry(Math.cos(a) * 0.16, Math.sin(a) * 0.16, 0.045, 0.8, 1.2))
        }
        g.add(new THREE.Mesh(BufferGeometryUtils.mergeGeometries(tentParts, false), tentMat))
        scene.add(g)
        jellies.push({
          group: g,
          tentMat,
          bellMat,
          coreMat,
          base: new THREE.Vector3(
            Math.cos(i * 2.2) * (18 + (i % 3) * 7),
            -1.2 - (i % 3) * 0.8,
            Math.sin(i * 2.2) * (18 + (i % 3) * 7)
          ),
          phase: Math.random() * Math.PI * 2,
          drift: 0.15 + Math.random() * 0.15
        })
      }
    }

    // ---- gulls (high soarers + low gliders skimming the water) ----
    for (let i = 0; i < 9; i++) {
      const gull = makeGull(texAssets)
      scene.add(gull.group)
      const low = i >= 7
      gulls.push({
        ...gull,
        R: low ? 17 + (i - 7) * 6 : 11 + i * 2.2,
        y: low ? 2.6 + (i - 7) * 0.7 : 7.5 + i * 1.6,
        speed: low ? 0.34 + (i - 7) * 0.06 : 0.4 + i * 0.05,
        phase: i * 1.3,
        low
      })
    }

    // ---- bubbles (3 vents) ----
    {
      const count = 350
      const positions = new Float32Array(count * 3)
      const vels = new Float32Array(count)
      const vents = [
        new THREE.Vector3(22, floorHeight(22, -10), -10),
        new THREE.Vector3(-26, floorHeight(-26, 16), 16),
        new THREE.Vector3(8, floorHeight(8, 30), 30)
      ]
      const ventIdx = new Uint8Array(count)
      for (let i = 0; i < count; i++) {
        const v = ventIdx[i] = i % 3
        positions[i * 3] = vents[v].x + (Math.random() - 0.5) * 1.2
        positions[i * 3 + 1] = vents[v].y + Math.random() * Math.max(0.5, WATER_Y - 0.3 - vents[v].y)
        positions[i * 3 + 2] = vents[v].z + (Math.random() - 0.5) * 1.2
        vels[i] = 0.5 + Math.random() * 0.7
      }
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
      const mat = new THREE.PointsMaterial({
        color: 0x9adcff, size: 0.09, transparent: true, opacity: 0.4,
        blending: THREE.AdditiveBlending, depthWrite: false
      })
      const pts = new THREE.Points(geo, mat)
      scene.add(pts)
      bubbleData = { pts, vels, vents, ventIdx }
    }

    loadOceanAssets()
    setupCameraFocus()

    const onResize = () => {
      const w = container.clientWidth
      const h = container.clientHeight
      const curDpr = Math.min(window.devicePixelRatio, 2)
      camera.aspect = w / h
      camera.fov = camera.aspect < 1 ? 60 : 55
      camera.updateProjectionMatrix()
      renderer.setPixelRatio(curDpr)
      renderer.setSize(w, h)
      composer.setPixelRatio(curDpr)
      composer.setSize(w, h)
    }
    window.addEventListener('resize', onResize)
    dispose.onCleanup = () => {
      window.removeEventListener('resize', onResize)
    }

    // ---- animation ----
    let CLOCK_DELTA = 0.016
    const clock = { last: performance.now() }
    const _v = new THREE.Vector3()
    const _n = new THREE.Vector3()
    const _q = new THREE.Quaternion()
    const _qt = new THREE.Quaternion()
    const Z_AXIS = new THREE.Vector3(0, 0, 1)
    const dummy = new THREE.Object3D()

    function animate() {
      if (disposed) return
      frame = requestAnimationFrame(animate)
      const now = performance.now()
      CLOCK_DELTA = Math.min((now - clock.last) / 1000, 0.05)
      clock.last = now
      const t = clock.last / 1000

      if (waterMat) waterMat.uniforms.uTime.value = t
      if (kelpWindShader) kelpWindShader.uniforms.uTime.value = t
      for (const j of jellies) {
        const sh = j.tentMat?.userData.shader
        if (sh) sh.uniforms.uTime.value = t
      }
      if (beamGroup) {
        beamGroup.rotation.y = t * 0.9
        lampLight.intensity = 100 + 60 * Math.max(0, Math.sin(t * 0.9 * 2))
      }

      // fish schools (with swim undulation)
      for (const sc of fishSchools) {
        const a = t * sc.speed + sc.phase
        const cx = Math.cos(a) * sc.R
        const cz = Math.sin(a) * sc.R
        const cy = sc.y + Math.sin(t * 0.3 + sc.phase) * 0.5
        _n.set(-Math.sin(a), 0, Math.cos(a)).normalize()
        _q.setFromUnitVectors(Z_AXIS, _n)
        for (let i = 0; i < sc.n; i++) {
          const o = sc.offsets[i]
          const wobble = Math.sin(t * 1.6 + i * 0.9) * 0.3
          dummy.position.set(
            cx + o.x * Math.cos(a) - o.z * Math.sin(a) + wobble,
            cy + o.y,
            cz + o.x * Math.sin(a) + o.z * Math.cos(a)
          )
          dummy.quaternion.copy(_q)
          _qt.setFromAxisAngle(Z_AXIS, Math.sin(t * 7 + i * 0.9 + sc.phase) * 0.16)
          dummy.quaternion.multiply(_qt)
          dummy.scale.setScalar((0.8 + (i % 5) * 0.08) * sc.scale)
          dummy.updateMatrix()
          sc.im.setMatrixAt(i, dummy.matrix)
        }
        sc.im.instanceMatrix.needsUpdate = true
      }

      // turtle (cruise / dive / surface + bubble trail)
      if (turtle) {
        const diveT = (Math.sin(t * 0.28 + 5.5) + 1) / 2
        const rising = diveT < turtle.diveT
        turtle.diveT = diveT
        const radius = 20 + (1 - diveT) * 7
        const ta = t * 0.08
        const tx = Math.cos(ta) * radius
        const tz = Math.sin(ta) * radius
        let ty = -1.2 - diveT * 1.6 + Math.sin(t * 0.4) * 0.2
        ty = Math.max(ty, floorHeight(tx, tz) + 1.1)
        turtle.group.position.set(tx, ty, tz)
        _n.set(-Math.sin(ta), 0, Math.cos(ta))
        _q.setFromUnitVectors(Z_AXIS, _n)
        turtle.group.quaternion.copy(_q)
        turtle.group.rotateZ(0.12 + diveT * 0.18)
        // companion fry hovering around the shell
        if (turtle.fry) {
          const tq = turtle.group.quaternion
          for (let i = 0; i < turtle.fryOffsets.length; i++) {
            const o = turtle.fryOffsets[i]
            _v.copy(o).applyQuaternion(tq).add(turtle.group.position)
            _v.x += Math.sin(t * 1.9 + i * 1.7) * 0.22
            _v.y += Math.sin(t * 2.4 + i * 0.9) * 0.1
            _v.z += Math.cos(t * 1.6 + i * 1.3) * 0.24
            dummy.position.copy(_v)
            dummy.quaternion.copy(tq)
            _qt.setFromAxisAngle(Z_AXIS, Math.sin(t * 7.5 + i * 1.1) * 0.2 + Math.PI * 0.12)
            dummy.quaternion.multiply(_qt)
            dummy.scale.setScalar(0.36 + (i % 3) * 0.05)
            dummy.updateMatrix()
            turtle.fry.setMatrixAt(i, dummy.matrix)
          }
          turtle.fry.instanceMatrix.needsUpdate = true
        }
        // head: turn + dive/surface nod, slow jaw breathing
        turtle.head.rotation.y = Math.sin(t * 0.5) * 0.18
        turtle.head.rotation.x = (0.5 - diveT) * 0.6 + Math.sin(t * 0.3) * 0.08
        turtle.jaw.rotation.x = 0.045 + 0.05 * (0.5 + 0.5 * Math.sin(t * 0.55))
        // flippers: front flaps (rotation.z about its own fore-aft axis) with a
        // feathering pitch a quarter-cycle behind; rears trail as small rudders
        const p = t * 2.1
        const flap = Math.sin(p) * (0.62 - 0.22 * Math.sin(p))
        const feather = 0.34 * Math.sin(p - 1.0)
        for (const f of turtle.flippers) {
          if (f.front) {
            f.pivot.rotation.z = f.side * (0.10 + flap)
            f.pivot.rotation.x = feather
          } else {
            f.pivot.rotation.z = f.side * (0.06 + 0.20 * Math.sin(p + 1.7))
            f.pivot.rotation.x = 0.12 * Math.sin(p + 2.4)
          }
        }
        turtle.tailPivot.rotation.x = Math.sin(t * 1.3) * 0.25
        // bubbles while surfacing
        const bub = turtle.bubbles
        if (rising && diveT > 0.3 && diveT < 0.85) {
          bub.timer += CLOCK_DELTA
          if (bub.timer > 0.33) {
            bub.timer = 0
            for (let i = 0; i < bub.count; i++) {
              if (bub.age[i] >= 2) {
                const back = new THREE.Vector3(0, 0.2, -1.6).applyQuaternion(turtle.group.quaternion)
                bub.pos[i * 3] = turtle.group.position.x + back.x + (Math.random() - 0.5) * 0.5
                bub.pos[i * 3 + 1] = turtle.group.position.y + back.y + 0.3
                bub.pos[i * 3 + 2] = turtle.group.position.z + back.z + (Math.random() - 0.5) * 0.5
                bub.age[i] = 0
                bub.vel[i] = 0.4 + Math.random() * 0.5
                break
              }
            }
          }
        }
        for (let i = 0; i < bub.count; i++) {
          if (bub.age[i] < 2) {
            bub.age[i] += CLOCK_DELTA
            bub.pos[i * 3 + 1] += bub.vel[i] * CLOCK_DELTA
            bub.pos[i * 3] += Math.sin(performance.now() * 0.01 + i) * 0.002
          }
        }
        bub.pts.geometry.attributes.position.needsUpdate = true
      }

      // jellyfish
      for (const j of jellies) {
        const p = Math.sin(t * 1.4 + j.phase)
        j.group.position.set(
          j.base.x + Math.cos(t * j.drift + j.phase) * 2.5,
          j.base.y + Math.sin(t * 0.35 + j.phase) * 0.9,
          j.base.z + Math.sin(t * j.drift * 1.3 + j.phase) * 2.5
        )
        const s = 1 + p * 0.12
        const sy = 1 - p * 0.2
        j.group.scale.set(s, sy, s)
        j.group.rotation.y = t * 0.2 + j.phase
        const glow = 0.5 + 0.5 * Math.sin(t * 2.3 + j.phase * 1.7)
        if (j.bellMat) j.bellMat.emissiveIntensity = 0.3 + glow * 0.55
        if (j.coreMat) j.coreMat.emissiveIntensity = 0.7 + glow * 0.85
      }

      // gulls (shoulder + elbow wing kinematics, with intermittent glides)
      for (const g of gulls) {
        const a = t * g.speed + g.phase
        g.group.position.set(Math.cos(a) * g.R, g.y + Math.sin(t * 0.7 + g.phase) * 0.6, Math.sin(a) * g.R)
        g.group.rotation.y = -a
        const glideCycle = Math.sin(t * (g.low ? 0.6 : 0.42) + g.phase * 2.1)
        const gl = THREE.MathUtils.smoothstep(glideCycle, 0.1, 0.75) * (g.low ? 0.85 : 0.55)
        const flap = Math.sin(t * 7 + g.phase) * 0.5 * (1 - gl * 0.85)
        const dihedral = 0.15 + gl * 0.2
        g.pivotL.rotation.z = dihedral + flap
        g.pivotR.rotation.z = dihedral + flap
        g.elbowL.rotation.z = 0.30 + gl * 0.16 + flap * 0.7
        g.elbowR.rotation.z = 0.30 + gl * 0.16 + flap * 0.7
        g.group.rotation.z = Math.sin(t * 0.5 + g.phase * 1.4) * (g.low ? 0.2 : 0.12)
      }

      // manta rays: wing undulation + slow banking circuits over the reef
      for (const m of mantas) {
        const a = t * m.speed + m.phase
        const x = Math.cos(a) * m.R
        const z = Math.sin(a) * m.R
        m.group.position.set(x, m.y + Math.sin(t * 0.3 + m.phase) * 0.32, z)
        const sgn = m.speed < 0 ? -1 : 1
        _n.set(-Math.sin(a) * sgn, 0, Math.cos(a) * sgn)
        _q.setFromUnitVectors(Z_AXIS, _n)
        m.group.quaternion.copy(_q)
        m.group.rotateZ(Math.sin(t * 0.42 + m.phase) * 0.07)
        m.group.rotateX(Math.sin(t * 0.5 + m.phase * 1.3) * 0.045)
        const posAttr = m.wings.geometry.attributes.position
        const arr = posAttr.array
        const base = m.basePositions
        for (let i = 0; i < arr.length; i += 3) {
          const u = Math.abs(base[i]) / m.halfSpan
          const wave = Math.sin(t * 1.85 * sgn + m.phase - u * 2.2)
          arr[i + 1] = base[i + 1] + wave * 0.38 * Math.pow(u, 1.65)
        }
        posAttr.needsUpdate = true
        m.wings.geometry.computeVertexNormals()
      }

      // dolphins: arcing leaps along the outer lagoon
      for (const d of dolphins) {
        const sign = d.speed < 0 ? -1 : 1
        const a = d.a0 + t * d.speed
        const x = Math.cos(a) * d.R
        const z = Math.sin(a) * d.R
        const p = (((t / d.period + d.phase) % 1) + 1) % 1
        const leapPhase = 0.4
        let y, pitch
        if (p < leapPhase) {
          const u = p / leapPhase
          const env = Math.pow(Math.sin(Math.PI * u), 1.3)
          y = -1.05 + d.lift * env
          const dydu = d.lift * 1.3 * Math.pow(Math.max(1e-4, Math.sin(Math.PI * u)), 0.3) * Math.cos(Math.PI * u) * Math.PI
          const vy = dydu / (leapPhase * d.period)
          const vh = d.R * Math.abs(d.speed)
          pitch = -Math.atan2(vy, vh)
        } else {
          y = -1.05 + Math.sin((p - leapPhase) * Math.PI * 2) * 0.08
          pitch = 0
        }
        d.group.position.set(x, y, z)
        _n.set(-Math.sin(a) * sign, 0, Math.cos(a) * sign)
        _q.setFromUnitVectors(Z_AXIS, _n)
        d.group.quaternion.copy(_q)
        d.group.rotateX(pitch)
        d.group.rotateZ(Math.sin(t * 2.1 + d.phase * 9) * 0.09)
        const nearSurface = p < leapPhase ? Math.max(0, 1 - Math.sin(Math.PI * (p / leapPhase)) * 1.2) : 1
        d.splash.position.set(x, 0.06, z)
        d.splash.material.opacity = 0.05 + 0.36 * nearSurface
        d.splash.scale.set(1.0 + nearSurface * 1.7, 0.55 + nearSurface * 0.55, 1)
      }

      // bubbles
      if (bubbleData) {
        const arr = bubbleData.pts.geometry.attributes.position.array
        for (let i = 0; i < bubbleData.ventIdx.length; i++) {
          arr[i * 3 + 1] += bubbleData.vels[i] * CLOCK_DELTA
          arr[i * 3] += Math.sin(t * 2 + i * 1.7) * 0.002
          if (arr[i * 3 + 1] > WATER_Y - 0.1) {
            const v = bubbleData.vents[bubbleData.ventIdx[i]]
            arr[i * 3] = v.x + (Math.random() - 0.5) * 1.2
            arr[i * 3 + 1] = v.y
            arr[i * 3 + 2] = v.z + (Math.random() - 0.5) * 1.2
          }
        }
        bubbleData.pts.geometry.attributes.position.needsUpdate = true
      }

      updateOceanLife(t, CLOCK_DELTA)

      orbit.update()
      updateCameraFocusRef?.(CLOCK_DELTA)
      // keep the orbit camera above the waterline / island canopy so it can't dip under the world;
      // re-aim after lifting because OrbitControls' lookAt used the pre-clamp position
      const camFloor = Math.max(WATER_Y + 1.05, islandTopY(Math.hypot(camera.position.x, camera.position.z)) + 0.9)
      if (camera.position.y < camFloor) {
        camera.position.y = camFloor
        camera.lookAt(orbit.target)
      }
      composer.render()
    }
    animate()
  }

  // ---------- Blender harbor hero assets + golden-hour life ----------

  function refreshPendingFocus() {
    if (pendingFocus === 'harbor' && dock && hut && sloop) {
      pendingFocus = null
      startFocusRef?.('harbor')
    }
  }

  function failHarborAsset(name, err) {
    console.warn(`[ocean] ${name} GLB failed to load`, err)
    if (pendingFocus === 'harbor' && (!dock || !hut || !sloop)) {
      pendingFocus = null
      startFocusRef?.('lagoon')
    }
  }

  function loadOceanAssets() {
    const loader = new GLTFLoader()
    const load = (url) => loader.loadAsync(url)
    const UP = new THREE.Vector3(0, 1, 0)

    // shared soft sprites: lantern glow + chimney smoke
    const glowTex = makeRadialTexture(64, [
      [0, 'rgba(255,244,214,1)'],
      [0.32, 'rgba(255,196,110,0.62)'],
      [1, 'rgba(255,150,60,0)']
    ])
    glowTex.colorSpace = THREE.SRGBColorSpace
    texAssets.push(glowTex)
    const smokeTex = makeRadialTexture(64, [
      [0, 'rgba(238,233,224,0.62)'],
      [0.55, 'rgba(198,192,184,0.26)'],
      [1, 'rgba(170,166,160,0)']
    ])
    smokeTex.colorSpace = THREE.SRGBColorSpace
    texAssets.push(smokeTex)

    const addWarmLight = (parent, x, y, z, intensity, distance, color = 0xffbe7c) => {
      const light = new THREE.PointLight(color, intensity, distance, 2)
      light.position.set(x, y, z)
      parent.add(light)
      return light
    }

    const plantPerched = (parent, x, y, z, yaw, scale, phase) => {
      const g = makePerchedGull()
      g.group.position.set(x, y, z)
      g.group.rotation.y = yaw
      g.group.scale.setScalar(scale)
      parent.add(g.group)
      perchedGulls.push({ head: g.head, phase })
    }

    // ---- weathered sea arch on the horizon ----
    load(OCEAN_MODELS.arch).then((gltf) => {
      if (disposed) return
      const group = gltf.scene
      group.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true } })
      group.position.set(-36, -0.25, -30)
      group.rotation.y = 0.55
      group.scale.setScalar(1.12)
      scene.add(group)
      arch = { group }
    }).catch((err) => console.warn('[ocean] arch GLB failed to load', err))

    // ---- timber pier reaching out from the harbor beach ----
    load(OCEAN_MODELS.dock).then((gltf) => {
      if (disposed) return
      const group = gltf.scene
      group.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true } })
      const angle = 0.85
      const dirX = Math.cos(angle)
      const dirZ = Math.sin(angle)
      const yaw = Math.atan2(dirX, dirZ)
      group.position.set(dirX * 14.0, 0, dirZ * 14.0)
      group.rotation.y = yaw
      scene.add(group)
      dock = { group, x: group.position.x, z: group.position.z, dirX, dirZ, yaw }
      // lantern centers from the Blender model (Blender z-up/y -> Three y-up/-z)
      const lanterns = [
        [-0.55, 1.84, 2.0, 14, 11, 0.0],
        [-0.55, 1.84, 7.35, 12, 11, 1.4],
        [0.55, 1.84, 8.55, 14, 12, 2.6],
        [1.04, 1.82, -0.45, 11, 9, 3.4]
      ]
      for (const [lx, ly, lz, inten, dist, phase] of lanterns) {
        const light = addWarmLight(group, lx, ly, lz, inten, dist, 0xffb970)
        dockLights.push({ light, base: inten, phase })
      }
      plantPerched(group, -0.99, 1.8, 9.55, 0.5, 1.22, 0.3)
      plantPerched(group, 0.99, 1.8, 9.55, 2.4, 1.12, 2.2)
      refreshPendingFocus()
    }).catch((err) => failHarborAsset('dock', err))

    // ---- beach harbor hut with glowing hatch, side window and chimney ----
    load(OCEAN_MODELS.hut).then((gltf) => {
      if (disposed) return
      const group = gltf.scene
      group.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true } })
      const angle = 0.4
      const ax = Math.cos(angle)
      const az = Math.sin(angle)
      const x = ax * 9.9
      const z = az * 9.9
      const yaw = Math.atan2(ax, az)
      const baseY = 0.48
      group.position.set(x, baseY, z)
      group.rotation.y = yaw
      scene.add(group)
      hut = { group, x, y: baseY, z, yaw }
      hutLight = addWarmLight(group, 0.55, 2.0, 1.55, 15, 11, 0xffb46c)
      // chimney smoke rises from the stovepipe (Blender 1.15, 0.78, ~4.95)
      const smokeBase = new THREE.Vector3(1.15, 4.95, -0.78).applyAxisAngle(UP, yaw).add(group.position)
      for (let i = 0; i < 6; i++) {
        const mat = new THREE.SpriteMaterial({
          map: smokeTex, color: 0xe0d2bc, transparent: true, opacity: 0.22, depthWrite: false
        })
        const sp = new THREE.Sprite(mat)
        sp.position.copy(smokeBase)
        sp.scale.setScalar(0.8)
        scene.add(sp)
        hutSmoke.push({ sprite: sp, base: smokeBase.clone(), phase: i / 6 })
      }
      plantPerched(group, 0.85, 4.13, 0.05, 0.35, 1.25, 1.1)
      refreshPendingFocus()
    }).catch((err) => failHarborAsset('hut', err))

    // ---- cedar sailing sloop moored alongside the pier end ----
    load(OCEAN_MODELS.sloop).then((gltf) => {
      if (disposed) return
      const group = gltf.scene
      group.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true } })
      const baseX = 11.7
      const baseZ = 17.4
      const baseY = 0.05
      const baseYaw = 0.72
      group.position.set(baseX, baseY, baseZ)
      group.rotation.y = baseYaw
      scene.add(group)
      sloop = { group, baseX, baseY, baseZ, baseYaw, phase: 0.8 }
      sloopLight = addWarmLight(group, 0, 1.55, -3.0, 8, 8, 0xffb970)
      plantPerched(group, 0.5, 1.53, -3.12, 2.6, 1.1, 3.3)
      refreshPendingFocus()
    }).catch((err) => failHarborAsset('sloop', err))

    // ---- bobbing harbor buoys marking the channel approach ----
    load(OCEAN_MODELS.buoy).then((gltf) => {
      if (disposed) return
      const template = gltf.scene
      template.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true } })
      const defs = [
        { x: -17.5, z: 15.5, yaw: 0.4, phase: 0.2 },
        { x: 26.0, z: 5.5, yaw: 2.1, phase: 2.0 }
      ]
      defs.forEach((def, i) => {
        const group = i === 0 ? template : template.clone(true)
        group.position.set(def.x, 0.04, def.z)
        group.rotation.y = def.yaw
        scene.add(group)
        const light = addWarmLight(group, 0, 2.35, 0, 30, 16, 0xffc070)
        const halo = new THREE.Sprite(new THREE.SpriteMaterial({
          map: glowTex, color: 0xffb860, transparent: true, opacity: 0.55,
          blending: THREE.AdditiveBlending, depthWrite: false
        }))
        halo.position.set(0, 2.36, 0)
        halo.scale.setScalar(2.8)
        group.add(halo)
        buoys.push({ group, baseX: def.x, baseZ: def.z, baseY: 0.04, baseYaw: def.yaw, phase: def.phase, light, halo })
      })
    }).catch((err) => console.warn('[ocean] buoy GLB failed to load', err))
  }

  function updateOceanLife(elapsed, delta) {
    if (sloop) {
      const s = sloop
      s.group.position.y = s.baseY + Math.sin(elapsed * 0.95 + s.phase) * 0.055
      s.group.rotation.y = s.baseYaw + Math.sin(elapsed * 0.28 + s.phase) * 0.025
      s.group.rotation.x = Math.sin(elapsed * 0.78 + s.phase) * 0.028
      s.group.rotation.z = Math.sin(elapsed * 0.88 + s.phase * 1.3) * 0.05
      if (sloopLight) sloopLight.intensity = 8 + Math.sin(elapsed * 7.1 + 1.1) * 1.2 + Math.sin(elapsed * 12.7) * 0.6
    }
    for (const b of buoys) {
      b.group.position.y = b.baseY + Math.sin(elapsed * 0.95 + b.phase) * 0.055
      b.group.rotation.y = b.baseYaw + Math.sin(elapsed * 0.3 + b.phase) * 0.12
      b.group.rotation.x = Math.sin(elapsed * 0.8 + b.phase) * 0.06
      b.group.rotation.z = Math.sin(elapsed * 0.95 + b.phase * 1.4) * 0.07
      const blink = 0.3 + 0.7 * Math.pow(Math.max(0, Math.sin(elapsed * 1.8 + b.phase)), 2.2)
      b.light.intensity = 5 + 27 * blink
      b.halo.material.opacity = 0.16 + 0.62 * blink
      const hs = 2.0 + blink * 1.4
      b.halo.scale.set(hs, hs, 1)
    }
    for (const d of dockLights) {
      d.light.intensity = d.base * (0.9 + 0.08 * Math.sin(elapsed * 6.2 + d.phase) + 0.04 * Math.sin(elapsed * 13.4 + d.phase * 1.7))
    }
    if (hutLight) hutLight.intensity = 17 + Math.sin(elapsed * 6.1 + 0.6) * 1.6 + Math.sin(elapsed * 13.7) * 0.8
    for (const s of hutSmoke) {
      const f = (elapsed * 0.17 + s.phase) % 1
      s.sprite.position.set(
        s.base.x + f * 1.9 + Math.sin(elapsed * 0.7 + f * 6.5 + s.phase * 9) * 0.28,
        s.base.y + f * 3.4,
        s.base.z + f * 0.9 + Math.cos(elapsed * 0.55 + f * 5) * 0.24
      )
      const sc = 0.55 + f * 2.4
      s.sprite.scale.set(sc, sc, 1)
      s.sprite.material.opacity = 0.26 * Math.sin(Math.PI * f) * (1 - f * 0.5)
    }
    for (const c of crabs) {
      const a = c.angle + Math.sin(elapsed * c.speed + c.phase) * 0.085
      const x = Math.cos(a) * c.radius
      const z = Math.sin(a) * c.radius
      c.group.position.set(x, islandTopY(c.radius) + 0.19, z)
      c.group.rotation.y = a + Math.PI / 2 + Math.sin(elapsed * 2.1 + c.phase) * 0.24
      for (const l of c.legs) {
        const w = Math.sin(elapsed * 7.2 + l.idx * 1.6 + c.phase + l.side * 0.6)
        l.group.rotation.y = l.baseYaw + w * 0.24
        l.group.position.y = w > 0.25 ? 0.025 : -0.008
      }
      for (let i = 0; i < c.claws.length; i++) {
        const snap = Math.max(0, Math.sin(elapsed * 1.6 + c.phase + i * 1.9))
        c.claws[i].rotation.x = -0.12 + snap * 0.3
        c.claws[i].rotation.y = Math.sin(elapsed * 1.1 + c.phase + i) * 0.12
      }
    }
    for (const pg of perchedGulls) {
      const look = Math.sin(elapsed * 0.42 + pg.phase) + 0.45 * Math.sin(elapsed * 1.35 + pg.phase * 2.1)
      pg.head.rotation.y = look * 0.42
      pg.head.rotation.x = Math.sin(elapsed * 0.9 + pg.phase * 1.7) * 0.09 + Math.max(0, Math.sin(elapsed * 0.23 + pg.phase)) * 0.12
    }
    if (shoreFoamMat) shoreFoamMat.opacity = 0.23 + 0.1 * Math.sin(elapsed * 1.15)
  }

  function setupCameraFocus() {
    const VIEW_DEFS = {
      overview: { following: null },
      lagoon: { following: null },
      lighthouse: { following: null },
      harbor: { following: null },
      turtle: { following: 'turtle' },
      reef: { following: null }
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
      const portrait = aspect < 1
      if (key === 'overview') {
        outTarget.copy(OVERVIEW_TARGET)
        outPos.copy(OVERVIEW_POS)
        if (portrait) {
          const pull = Math.min(1.55, 1 / Math.max(0.64, Math.sqrt(aspect)))
          outPos.sub(outTarget).multiplyScalar(pull).add(outTarget)
          outPos.y += 2.2
        }
        return
      }
      if (key === 'lagoon') {
        outTarget.set(1.2, 2.3, -1)
        outPos.set(6.5, 2.9, 29.5)
        if (portrait) {
          outTarget.set(1.0, 2.4, -1)
          outPos.set(4.5, 5.6, 38)
        }
        return
      }
      if (key === 'lighthouse') {
        outTarget.set(LH_ANCHOR_X, 4.2, LH_ANCHOR_Z)
        outPos.set(8.4, 5.8, 10.2)
        if (portrait) outPos.set(11.5, 8.8, 15.5)
        return
      }
      if (key === 'harbor') {
        outTarget.set(9.8, 2.1, 12.2)
        outPos.set(25.0, 6.4, 30.5)
        if (portrait) {
          outTarget.set(10.0, 2.3, 12.5)
          outPos.set(29.0, 8.8, 36.0)
        }
        return
      }
      if (key === 'turtle' && turtle) {
        turtle.group.getWorldQuaternion(_viewQuat)
        const lift = portrait ? 1.18 : 1
        outTarget.copy(turtle.group.position).add(new THREE.Vector3(0, 0.35, 0.8).applyQuaternion(_viewQuat))
        outPos.copy(turtle.group.position).add(new THREE.Vector3(4.6 * lift, 3.8 * lift, -8.6 * lift).applyQuaternion(_viewQuat))
        return
      }
      if (key === 'reef') {
        // lower over the water near the island rim, looking outward across the coral / kelp ring with the horizon at the top
        if (portrait) {
          outPos.set(-17.1, 5.8, 11.4)
          outTarget.set(-31.4, -2.2, 13.0)
        } else {
          outPos.set(-15.7, 4.2, 10.5)
          outTarget.set(-29.8, -2.6, 14.1)
        }
        return
      }
      outTarget.copy(OVERVIEW_TARGET)
      outPos.copy(OVERVIEW_POS)
    }

    function getFollowAnchor(key, out) {
      if (key === 'turtle' && turtle) return out.copy(turtle.group.position)
      getViewPose(key, _viewPos, out)
      return out
    }

    function getFollowOrientation(key, out) {
      if (key === 'turtle' && turtle) return out.copy(turtle.group.quaternion)
      return out.identity()
    }

    function updateCameraFocus(delta) {
      orbit.autoRotate = autoRotate.value && !camAnim.tween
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
      orbit.autoRotate = false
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
      if (key === 'harbor' && !(dock && hut && sloop)) {
        pendingFocus = 'harbor'
        focusKey.value = 'harbor'
        autoRotate.value = false
        orbit.autoRotate = false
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
    updateCameraFocusRef = updateCameraFocus
    focusCleanup = () => {
      renderer?.domElement?.removeEventListener('pointerdown', onFocusPointer)
      renderer?.domElement?.removeEventListener('wheel', onFocusWheel)
      window.removeEventListener('keydown', onFocusKeyDown)
    }
  }

  function dispose() {
    disposed = true
    cancelAnimationFrame(frame)
    dispose.onCleanup?.()
    dispose.onCleanup = null
    focusCleanup?.()
    focusCleanup = null
    focusController = null
    startFocusRef = null
    updateCameraFocusRef = null
    pendingFocus = null
    dock = hut = sloop = arch = null
    buoys = []
    dockLights = []
    hutSmoke.length = 0
    hutLight = sloopLight = null
    fishSchools = []
    jellies = []
    gulls = []
    mantas = []
    dolphins = []
    crabs = []
    perchedGulls = []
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
    texAssets.length = 0
    renderer?.dispose()
    renderer = scene = camera = orbit = null
  }

  return { init, dispose, autoRotate, toggleAutoRotate, focusOn, focusKey }
}
