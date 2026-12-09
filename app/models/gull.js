import * as THREE from 'three'
import { LoftGeometry } from 'three/addons/geometries/LoftGeometry.js'

// ---------- helpers ----------

// loft a chain of elliptical cross-sections along +X into one solid mesh.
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
  return new LoftGeometry(rings, { closed: true, capStart: true, capEnd: true })
}

function makeCanvasTexture(w, h, draw) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')
  draw(ctx, w, h)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  return tex
}

// wing planform: U runs along the span (white root -> black primaries),
// V runs along the chord (trailing edge at v=0).
function makeWingCanvas(W = 512, H = 256) {
  return makeCanvasTexture(W, H, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, W, 0)
    g.addColorStop(0, '#ecece7')
    g.addColorStop(0.35, '#dfe1dc')
    g.addColorStop(0.6, '#c4c9c8')
    g.addColorStop(0.78, '#8e969b')
    g.addColorStop(0.9, '#2f3437')
    g.addColorStop(1, '#1a1d1f')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, W, H)

    // white trailing edge along the bottom of the map (secondaries only)
    ctx.fillStyle = 'rgba(249,248,242,0.92)'
    ctx.fillRect(0, H * 0.86, W * 0.8, H * 0.14)

    // soft grey leading edge
    ctx.fillStyle = 'rgba(150,155,158,0.22)'
    ctx.fillRect(0, 0, W * 0.75, H * 0.07)

    // primary feather separations near the tip
    ctx.strokeStyle = 'rgba(255,255,255,0.5)'
    ctx.lineWidth = 1.6
    for (let i = 0; i < 9; i++) {
      const x = W * (0.62 + i * 0.04)
      ctx.beginPath()
      ctx.moveTo(x, H * 0.04)
      ctx.quadraticCurveTo(x + W * 0.02, H * 0.5, x - W * 0.01, H * 0.96)
      ctx.stroke()
    }

    // secondary feather lines through the mid wing
    ctx.strokeStyle = 'rgba(120,125,128,0.25)'
    ctx.lineWidth = 1
    for (let i = 0; i < 7; i++) {
      const x = W * (0.22 + i * 0.055)
      ctx.beginPath()
      ctx.moveTo(x, H * 0.1)
      ctx.quadraticCurveTo(x + W * 0.01, H * 0.5, x, H * 0.9)
      ctx.stroke()
    }

    // covert rows (subtle arcs)
    ctx.strokeStyle = 'rgba(90,95,98,0.18)'
    for (let i = 0; i < 5; i++) {
      const y = H * (0.18 + i * 0.16)
      ctx.beginPath()
      ctx.moveTo(W * 0.02, y)
      ctx.quadraticCurveTo(W * 0.45, y + 6, W * 0.88, y)
      ctx.stroke()
    }
  })
}

// tail: white root, dark subterminal band, white tip
function makeTailCanvas(W = 256, H = 128) {
  return makeCanvasTexture(W, H, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, W, 0)
    g.addColorStop(0, '#f5f4ef')
    g.addColorStop(0.55, '#ecebe4')
    g.addColorStop(0.72, '#c9cbc7')
    g.addColorStop(0.82, '#3a3e41')
    g.addColorStop(0.92, '#2a2d2f')
    g.addColorStop(1, '#f6f5f0')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, W, H)
    ctx.strokeStyle = 'rgba(255,255,255,0.18)'
    ctx.lineWidth = 1
    for (let i = 0; i < 6; i++) {
      const y = H * (0.1 + i * 0.16)
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(W, y)
      ctx.stroke()
    }
  })
}

// one wing panel in the XZ plane, with optional primary-feather fingers
// extending past the tip. side: +1 = right wing (+Z), -1 = left.
function makeWingGeometry({
  side,
  span,
  chordRoot,
  chordTip,
  xRoot,
  xTip,
  segments = 10,
  feathers = 0
}) {
  const positions = []
  const uvs = []
  const indices = []

  const rows = []
  for (let i = 0; i <= segments; i++) {
    const t = i / segments
    const ease = t * t * (3 - 2 * t)
    const chord = chordRoot + (chordTip - chordRoot) * ease
    const cx = xRoot + (xTip - xRoot) * t
    rows.push({ t, chord, cx, z: side * span * t })
  }

  for (const row of rows) {
    positions.push(row.cx + row.chord / 2, 0, row.z) // leading edge
    positions.push(row.cx - row.chord / 2, 0, row.z) // trailing edge
    uvs.push(row.t, 1, row.t, 0)
  }

  for (let i = 0; i < segments; i++) {
    const a = i * 2
    const b = a + 1
    const c = a + 2
    const d = a + 3
    if (side > 0) indices.push(a, b, c, b, d, c)
    else indices.push(a, c, b, b, c, d)
  }

  if (feathers > 0) {
    const tip = rows[rows.length - 1]
    const leading = tip.cx + tip.chord / 2
    const trailing = tip.cx - tip.chord / 2
    for (let j = 0; j < feathers; j++) {
      const f = feathers === 1 ? 0.5 : j / (feathers - 1)
      // longest primary at the leading edge, shorter toward the trailing edge
      const rootX = leading - (leading - trailing) * (0.12 + 0.76 * f)
      const len = 0.12 - 0.05 * f
      const sweep = -0.02 - 0.04 * f
      const rootW = (tip.chord / feathers) * 0.9
      const tipW = 0.004
      const tipX = rootX + sweep
      const tipZ = tip.z + side * len
      const base = positions.length / 3
      positions.push(rootX + rootW / 2, 0, tip.z)
      positions.push(rootX - rootW / 2, 0, tip.z)
      positions.push(tipX + tipW / 2, 0, tipZ)
      positions.push(tipX - tipW / 2, 0, tipZ)
      uvs.push(0.88, 1, 0.88, 0, 1, 1, 1, 0)
      if (side > 0) indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2)
      else indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

// forked tail fan in the XZ plane, root at the origin
function makeTailGeometry() {
  const verts = [
    { x: 0, z: -0.04, y: 0, u: 0, v: 0.37 },
    { x: 0, z: 0.04, y: 0, u: 0, v: 0.63 },
    { x: -0.14, z: -0.12, y: 0.005, u: 0.56, v: 0.1 },
    { x: -0.14, z: 0.12, y: 0.005, u: 0.56, v: 0.9 },
    { x: -0.25, z: -0.15, y: 0.01, u: 1, v: 0 },
    { x: -0.25, z: 0.15, y: 0.01, u: 1, v: 1 },
    { x: -0.19, z: 0, y: 0.01, u: 0.76, v: 0.5 }
  ]
  const tris = [
    [0, 1, 3], [0, 3, 2],
    [2, 3, 5], [2, 5, 6], [2, 6, 4]
  ]
  const positions = []
  const uvs = []
  for (const tri of tris) {
    for (const i of tri) {
      const v = verts[i]
      positions.push(v.x, v.y, v.z)
      uvs.push(v.u, v.v)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.computeVertexNormals()
  return geo
}

// folded wing for a perched gull: a tapered panel lying along the back
function makeFoldedWingGeometry(side) {
  const positions = []
  const uvs = []
  const indices = []
  const N = 6
  for (let i = 0; i <= N; i++) {
    const t = i / N
    const x = 0.12 - 0.5 * t
    const y = 0.11 - 0.04 * t
    const zc = side * (0.07 + 0.02 * t)
    const w = 0.09 * (1 - t) + 0.025
    positions.push(x, y, zc - w / 2)
    positions.push(x, y, zc + w / 2)
    uvs.push(t, 0, t, 1)
  }
  for (let i = 0; i < N; i++) {
    const a = i * 2
    const b = a + 1
    const c = a + 2
    const d = a + 3
    if (side > 0) indices.push(a, b, c, b, d, c)
    else indices.push(a, c, b, b, c, d)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

// ---------- materials ----------

export function createGullMaterials() {
  const wingTex = makeWingCanvas()
  const tailTex = makeTailCanvas()
  return {
    wingTex,
    tailTex,
    bodyMat: new THREE.MeshStandardMaterial({ color: 0xf4f2ea, roughness: 0.78 }),
    beakMat: new THREE.MeshStandardMaterial({ color: 0xe8a13c, roughness: 0.55 }),
    redSpotMat: new THREE.MeshStandardMaterial({ color: 0xc23a2e, roughness: 0.5 }),
    wingMat: new THREE.MeshStandardMaterial({ map: wingTex, side: THREE.DoubleSide, roughness: 0.8 }),
    tailMat: new THREE.MeshStandardMaterial({ map: tailTex, side: THREE.DoubleSide, roughness: 0.8 }),
    legMat: new THREE.MeshStandardMaterial({ color: 0xd8a86a, roughness: 0.6 }),
    eyeMat: new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.25 }),
    glintMat: new THREE.MeshBasicMaterial({ color: 0xffffff }),
    napeMat: new THREE.MeshStandardMaterial({ color: 0x8a8f92, roughness: 0.82 })
  }
}

// ---------- model ----------

export function createGull(materials) {
  const {
    bodyMat, beakMat, redSpotMat, wingMat, tailMat,
    legMat, eyeMat, glintMat, napeMat
  } = materials

  const group = new THREE.Group()

  // tail -> torso -> neck -> head in a single loft
  const body = new THREE.Mesh(makeLoft([
    { x: -0.32, cy: 0.01, cz: 0, ry: 0.03, rz: 0.045 },    // tail root
    { x: -0.2, cy: 0.012, cz: 0, ry: 0.07, rz: 0.09 },      // rump
    { x: 0, cy: 0.015, cz: 0, ry: 0.082, rz: 0.098 },       // torso
    { x: 0.18, cy: 0.03, cz: 0, ry: 0.065, rz: 0.075 },     // chest
    { x: 0.27, cy: 0.055, cz: 0, ry: 0.05, rz: 0.05 },      // neck base
    { x: 0.34, cy: 0.095, cz: 0, ry: 0.042, rz: 0.038 },    // neck
    { x: 0.4, cy: 0.13, cz: 0, ry: 0.046, rz: 0.04 },       // head
    { x: 0.46, cy: 0.135, cz: 0, ry: 0.036, rz: 0.03 },     // crown
    { x: 0.51, cy: 0.13, cz: 0, ry: 0.018, rz: 0.013 }      // face
  ], 14), bodyMat)
  body.castShadow = true
  group.add(body)

  // beak: base sits right against the face, tip slightly hooked
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.019, 0.105, 10), beakMat)
  beak.rotation.z = -Math.PI / 2
  beak.position.set(0.5675, 0.13, 0)
  beak.castShadow = true
  group.add(beak)

  // red spot on the lower mandible, near the tip
  const spot = new THREE.Mesh(new THREE.SphereGeometry(0.009, 8, 6), redSpotMat)
  spot.scale.set(1.1, 0.45, 1)
  spot.position.set(0.59, 0.123, 0)
  group.add(spot)

  // eyes + catchlights + a single grey nape shawl
  for (const side of [1, -1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.012, 10, 8), eyeMat)
    eye.position.set(0.43, 0.145, side * 0.029)
    group.add(eye)

    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.0035, 6, 5), glintMat)
    glint.position.set(0.437, 0.151, side * 0.038)
    group.add(glint)
  }
  const nape = new THREE.Mesh(new THREE.SphereGeometry(0.038, 12, 8), napeMat)
  nape.scale.set(0.9, 0.45, 1.05)
  nape.position.set(0.38, 0.14, 0)
  group.add(nape)

  // forked tail fan on a pivot at the tail root
  const tailPivot = new THREE.Group()
  tailPivot.position.set(-0.3, 0.012, 0)
  const tail = new THREE.Mesh(makeTailGeometry(), tailMat)
  tail.castShadow = true
  tailPivot.add(tail)
  group.add(tailPivot)

  // folded legs trailing under the belly, feet tucked
  const legs = []
  for (const side of [1, -1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.008, 0.18, 5), legMat)
    leg.rotation.z = Math.PI / 2 + 0.22
    leg.position.set(-0.25, -0.045, side * 0.028)
    group.add(leg)

    const foot = new THREE.Mesh(new THREE.SphereGeometry(0.012, 6, 4), legMat)
    foot.scale.set(1.7, 0.35, 1)
    foot.position.set(-0.345, -0.065, side * 0.028)
    group.add(foot)
    legs.push({ leg, foot, side })
  }

  // two-segment wings: arm (shoulder) + hand (wrist hinge)
  const wings = []
  for (const side of [1, -1]) {
    const shoulder = new THREE.Group()
    shoulder.position.set(0.03, 0.03, side * 0.09)

    const inner = new THREE.Mesh(makeWingGeometry({
      side,
      span: 0.36,
      chordRoot: 0.28,
      chordTip: 0.24,
      xRoot: 0.02,
      xTip: 0.01
    }), wingMat)
    inner.castShadow = true
    shoulder.add(inner)

    const elbow = new THREE.Group()
    elbow.position.z = side * 0.36

    const outer = new THREE.Mesh(makeWingGeometry({
      side,
      span: 0.44,
      chordRoot: 0.24,
      chordTip: 0.09,
      xRoot: 0.01,
      xTip: -0.06,
      feathers: 4
    }), wingMat)
    outer.castShadow = true
    elbow.add(outer)

    shoulder.add(elbow)
    group.add(shoulder)
    wings.push({ shoulder, elbow, side })
  }

  return { group, wings, tailPivot, legs }
}

// perched variant: flight wings hidden, folded wings on the back, legs down.
// The feet sit at local y = -0.215, so place the group that far above a perch.
export function createPerchedGull(materials) {
  const gull = createGull(materials)
  for (const w of gull.wings) w.shoulder.visible = false
  for (const l of gull.legs) {
    l.leg.rotation.set(0, 0, 0)
    l.leg.position.set(-0.04, -0.12, l.side * 0.035)
    l.foot.rotation.set(0, 0, 0)
    l.foot.position.set(-0.02, -0.215, l.side * 0.035)
    l.foot.scale.set(1.4, 0.25, 1.2)
  }
  for (const side of [1, -1]) {
    const folded = new THREE.Mesh(makeFoldedWingGeometry(side), materials.wingMat)
    folded.castShadow = true
    gull.group.add(folded)
  }
  gull.tailPivot.rotation.z = 0.08
  gull.tailPivot.scale.z = 1.0
  return gull
}

export function updatePerchedGull(gull, elapsed) {
  gull.tailPivot.rotation.z = 0.08 + Math.sin(elapsed * 0.9) * 0.03
}

// pose: 'auto' | 'flap' | 'glide' | 'still'
export function updateGull(gull, elapsed, pose = 'auto', phase = 0) {
  const { wings, tailPivot } = gull
  let mode = pose
  if (mode === 'auto') {
    const flapping = Math.sin(elapsed * 0.23 + phase * 1.7) > -0.15
    mode = flapping ? 'flap' : 'glide'
  }

  if (mode === 'flap') {
    const flap = Math.sin(elapsed * 6.5 + phase * 3)
    for (const w of wings) {
      w.shoulder.rotation.x = -w.side * flap * 0.55
      w.elbow.rotation.x = -w.side * Math.sin(elapsed * 6.5 + phase * 3 - 0.6) * 0.4
    }
    tailPivot.rotation.z = 0.06
    tailPivot.scale.z = 0.92
  } else if (mode === 'glide') {
    for (const w of wings) {
      w.shoulder.rotation.x = -w.side * 0.1
      w.elbow.rotation.x = -w.side * 0.04
    }
    tailPivot.rotation.z = 0.04
    tailPivot.scale.z = 1.12
  } else {
    for (const w of wings) {
      w.shoulder.rotation.x = -w.side * 0.02
      w.elbow.rotation.x = 0
    }
    tailPivot.rotation.z = 0
    tailPivot.scale.z = 1
  }
}
