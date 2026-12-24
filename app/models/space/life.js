import { tellTime } from '../kit/clock'
import * as THREE from 'three'
import { createAnimals } from '../cyclades/animals'
import { createFliers } from '../kit/fliers'

// Everything that moves: the holographic orrery over the reactor well, the jump gate and the ships
// that use it, porter robots, a cat riding the sweeper, koi, the crane and the hangar force field.

const TAU = Math.PI * 2
const HASH = 'float h11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }\nfloat h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }\nfloat vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }\nfloat fbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * vn(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }\n'
const VERT = 'varying vec2 vUv; varying vec3 vN, vW; void main() { vUv = uv; vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }'
const glow = (uTime, fragmentShader, o = {}) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uTime, ...o.uniforms }, vertexShader: o.vertex || VERT, fragmentShader: `${HASH}uniform float uTime; varying vec2 vUv; varying vec3 vN, vW; ${fragmentShader}` })
const rnd = (i, k = 0) => { const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return s - Math.floor(s) }
const closed = (pts) => { const c = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'centripetal'); return { at: (s, o) => c.getPointAt(((s % 1) + 1) % 1, o), length: c.getLength() } }

// ---------- orrery ----------
function createOrrery(uTime) {
  const g = new THREE.Group(), sys = new THREE.Group(), spin = [], C = 'vec3(0.16, 0.62, 0.95)'
  // energy column rising out of the reactor
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.44, 13, 28, 1, true), glow(uTime, `void main() { vec3 V = normalize(cameraPosition - vW); float e = pow(abs(dot(normalize(vN), V)), 1.6), y = vW.y, s = fbm(vec2(vUv.x * 9.0, y * 0.55 - uTime * 1.7)), k = smoothstep(2.9, 0.4, y); gl_FragColor = vec4(mix(${C}, vec3(0.75, 0.95, 1.0), s * e) * e * (0.35 + 1.5 * s * s) * (0.18 + 0.82 * k) * smoothstep(3.3, 2.4, y) * 0.95, 1.0); }`))
  beam.position.y = -3.6
  const cone = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 1.0, 3.2, 64, 1, true), glow(uTime, `void main() { float h = vUv.y, l = 0.75 + 0.25 * sin(vW.y * 46.0 - uTime * 3.0); gl_FragColor = vec4(${C} * 0.050 * (1.0 - h) * (1.0 - h) * l * (0.7 + 0.6 * vn(vec2(vUv.x * 40.0, uTime * 0.6))), 1.0); }`))
  cone.position.y = 1.9
  sys.position.y = 3.7
  sys.rotation.z = 0.16
  const holo = (tint, k = 1) => glow(uTime, `void main() { vec3 V = normalize(cameraPosition - vW); float f = pow(1.0 - abs(dot(normalize(vN), V)), 2.2), l = 0.72 + 0.28 * sin(vW.y * 150.0 - uTime * 5.0), b = 0.5 + 0.5 * sin(vUv.y * 34.0 + fbm(vUv * vec2(9.0, 26.0)) * 5.0); gl_FragColor = vec4(vec3(${tint}) * (f * 1.5 + 0.22 + 0.26 * b) * l * ${k.toFixed(2)}, 1.0); }`)
  const sun = new THREE.Mesh(new THREE.SphereGeometry(0.42, 40, 28), glow(uTime, 'void main() { vec3 V = normalize(cameraPosition - vW); float d = abs(dot(normalize(vN), V)), n = fbm(vUv * vec2(16.0, 8.0) + uTime * 0.25); gl_FragColor = vec4(mix(vec3(1.0, 0.42, 0.10), vec3(1.0, 0.86, 0.52), n * d) * (0.35 + 1.4 * d * n + 0.5 * (1.0 - d)) * 1.25, 1.0); }'))
  sys.add(sun)
  const halo = new THREE.Sprite(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; vec4 c = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); c.xy += position.xy * 2.6; gl_Position = projectionMatrix * c; }', fragmentShader: 'varying vec2 vUv; void main() { float r = length(vUv - 0.5) * 2.0; gl_FragColor = vec4(vec3(1.0, 0.62, 0.28) * exp(-r * 5.0) * smoothstep(1.0, 0.7, r) * 0.42, 1.0); }' }))
  sys.add(halo)
  const orbits = [[0.86, 0.060, 0.9, 1.0, '0.95, 0.62, 0.40'], [1.24, 0.095, 0.62, 2.4, '0.98, 0.82, 0.50'], [1.68, 0.115, 0.45, 4.0, '0.25, 0.72, 1.0'], [2.14, 0.075, 0.33, 0.4, '1.0, 0.45, 0.32'], [2.74, 0.26, 0.20, 5.2, '1.0, 0.72, 0.46'], [3.34, 0.15, 0.13, 3.0, '0.45, 0.90, 0.95']]
  orbits.forEach(([R, r, w, a0, tint], i) => {
    const line = new THREE.Mesh(new THREE.RingGeometry(R - 0.011, R + 0.011, 150, 1).rotateX(-Math.PI / 2), glow(uTime, `uniform float uA; void main() { vec3 p = vW; float a = atan(vN.x, 1.0); float u = vUv.x; gl_FragColor = vec4(vec3(${tint}) * 0.50, 1.0); }`, { uniforms: { uA: { value: a0 } } })), arm = new THREE.Group(), ball = new THREE.Mesh(new THREE.SphereGeometry(r, 26, 18), holo(tint, 1.25))
    // the trail a planet leaves behind on its orbit
    const trail = new THREE.Mesh(new THREE.RingGeometry(R - 0.034, R + 0.034, 60, 1, 0, 1.15).rotateX(-Math.PI / 2), glow(uTime, `void main() { float a = atan(-vL.z, vL.x) / 1.15; gl_FragColor = vec4(vec3(${tint}) * pow(clamp(1.0 - a, 0.0, 1.0), 2.0) * 1.1, 1.0); }`, { vertex: 'varying vec2 vUv; varying vec3 vN, vW, vL; void main() { vL = position; vUv = uv; vN = normal; vW = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }' }))
    trail.material.fragmentShader = trail.material.fragmentShader.replace('varying vec3 vN, vW;', 'varying vec3 vN, vW, vL;')
    ball.position.x = R
    arm.add(ball, trail)
    if (i === 4) { const ring = new THREE.Mesh(new THREE.RingGeometry(r * 1.32, r * 2.25, 64, 1).rotateX(-Math.PI / 2 + 0.42), glow(uTime, `void main() { float d = length(vUv - 0.5) * 2.0; gl_FragColor = vec4(vec3(${tint}) * (0.20 + 0.55 * step(0.5, fract(d * 9.0))) * 0.75, 1.0); }`)); ring.position.x = R; arm.add(ring) }
    if (i === 2) { const moon = new THREE.Group(), m = new THREE.Mesh(new THREE.SphereGeometry(0.030, 14, 10), holo('0.8, 0.9, 1.0', 1.4)); m.position.x = 0.22; moon.position.x = R; moon.add(m); arm.add(moon); spin.push([moon, 1.9, 0]) }
    sys.add(line, arm)
    spin.push([arm, w, a0])
  })
  // sparks lifted by the beam
  const N = 260, P = new Float32Array(N * 3), S = new Float32Array(N * 3)
  for (let i = 0; i < N; i++) S.set([rnd(i), rnd(i, 1), rnd(i, 2)], i * 3)
  const pg = new THREE.BufferGeometry()
  pg.setAttribute('position', new THREE.BufferAttribute(P, 3))
  pg.setAttribute('aS', new THREE.BufferAttribute(S, 3))
  const uH = { value: 720 }, sparks = new THREE.Points(pg, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime, uH },
    vertexShader: 'attribute vec3 aS; uniform float uTime, uH; varying float vA; void main() { float t = fract(aS.x + uTime * (0.03 + 0.05 * aS.y)), y = mix(-7.0, 6.2, t), r = mix(0.35, 3.9, smoothstep(-0.5, 5.0, y)) * sqrt(aS.z), a = aS.y * 40.0 + uTime * (0.25 + aS.z * 0.4); vec4 mv = viewMatrix * vec4(cos(a) * r, y, sin(a) * r, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = max((0.012 + 0.02 * aS.y) * uH * 0.7 / -mv.z, 1.0); vA = smoothstep(0.0, 0.15, t) * smoothstep(1.0, 0.75, t); }',
    fragmentShader: 'varying float vA; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vec3(0.35, 0.80, 1.0) * vA * smoothstep(1.0, 0.0, d) * 0.9, 1.0); }'
  }))
  sparks.frustumCulled = false
  g.add(beam, cone, sys, sparks)
  g.traverse((o) => { o.renderOrder = 5 })
  return { group: g, setHeight(h) { uH.value = h }, update(t) { sys.rotation.y = t * 0.03; for (const [o, w, a] of spin) o.rotation.y = a + t * w; sys.position.y = 3.7 + Math.sin(t * 0.5) * 0.04 } }
}

// ---------- jump gate ----------
function createPortal(uTime, [x, y, z, R, ry]) {
  const uPulse = { value: 0 }
  const m = new THREE.Mesh(new THREE.CircleGeometry(R - 0.7, 96), new THREE.ShaderMaterial({
    uniforms: { uTime, uPulse }, vertexShader: 'varying vec2 vQ; void main() { vQ = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `${HASH}uniform float uTime, uPulse; varying vec2 vQ;
      void main() { float r = length(vQ), a = atan(vQ.y, vQ.x), t = uTime * 0.22; vec2 d = vQ / max(r, 1e-3);
        // two layers of cloud pulled into the throat: log-polar noise, without a seam
        float lg = log(max(r, 0.03)), sw = a + lg * 1.35 + t * 0.6; vec2 e = vec2(cos(sw), sin(sw)); float n = fbm(e * 2.6 + vec2(lg * 2.2 + t * 2.0, 4.0)), n2 = fbm(e * 6.0 + vec2(lg * 5.0 + t * 4.4, n * 3.0));
        float arms = pow(0.5 + 0.5 * cos(a * 3.0 + lg * 7.0 + t * 5.0 + n * 3.5), 2.0), rip = sin((r - uPulse * 1.4) * 34.0) * exp(-pow((r - uPulse * 1.4) * 7.0, 2.0)) * step(0.001, uPulse);
        vec3 deep = vec3(0.010, 0.045, 0.13), mid = vec3(0.04, 0.34, 0.62), hot = vec3(0.55, 0.92, 1.0); vec3 c = mix(deep, mid, n * 0.6 + arms * 0.75 * n2 * 1.5); c += hot * pow(n2 * arms, 2.2) * 2.4; c += vec3(0.42, 0.14, 0.62) * smoothstep(0.35, 0.85, n) * (1.0 - arms) * 0.45;
        c += vec3(0.75, 0.93, 1.0) * (exp(-r * r * 26.0) * 1.9 + exp(-r * 5.0) * 0.8) * (0.85 + 0.15 * sin(uTime * 2.3)); c += hot * (pow(r, 14.0) * 1.1 + max(rip, 0.0) * 1.3); c *= 0.62 + uPulse * (1.0 - uPulse) * 3.0;
        // stars of the far side show through near the throat
        vec2 s = d * lg * 9.0 + 40.0; float st = step(0.982, h21(floor(s))) * smoothstep(0.45, 0.0, length(fract(s) - 0.5)); c += st * (1.0 - r) * 0.9; gl_FragColor = vec4(c, 1.0); }`
  }))
  m.position.set(x, y, z)
  m.rotation.y = ry
  m.name = 'Portal'
  return { mesh: m, uPulse }
}

// ---------- ships ----------
const FLAME = (uTime) => glow(uTime, 'void main() { float h = vUv.y, r = abs(dot(normalize(vN), normalize(cameraPosition - vW))), n = vn(vec2(vUv.x * 20.0, h * 6.0 + uTime * 26.0)); gl_FragColor = vec4(mix(vec3(0.10, 0.42, 1.0), vec3(0.75, 0.95, 1.0), h * h) * pow(h, 1.7) * r * r * (0.75 + 0.5 * n) * 1.7, 1.0); }')
function createTraffic(node, gate, uTime, uPulse) {
  const group = new THREE.Group(), flame = FLAME(uTime), G = new THREE.Vector3(gate[0], gate[1], gate[2]), n = new THREE.Vector3(Math.sin(gate[4]), 0, Math.cos(gate[4])), out = (k, y = 0) => G.clone().addScaledVector(n, k).setY(G.y + y)
  const V = (...a) => new THREE.Vector3(...a), curve = (pts) => new THREE.CatmullRomCurve3(pts, false, 'centripetal')
  const ships = [ // period, start, duration, the way there, engines [x, y, z, radius, length]
    { name: 'Freighter', every: 96, at: 6, take: 62, curve: curve([out(-46), out(10), out(48, 9), V(18, 34, -52), V(-70, 52, -90), V(-260, 90, -210), V(-900, 220, -700)]), fire: [[-1.4, 0, -17.2, 0.8, 9], [1.4, 0, -17.2, 0.8, 9], [0, 1.35, -17.2, 0.8, 9], [0, -1.35, -17.2, 0.8, 9]] },
    { name: 'Shuttle', every: 58, at: 2, take: 40, curve: curve([V(-190, 20, 250), V(-70, 13, 118), V(16, 10, 78), V(58, 12, 34), out(46, 2), out(8), out(-24)]), fire: [[-1.75, -0.55, -3.3, 0.24, 2.6], [1.75, -0.55, -3.3, 0.24, 2.6]], enter: true },
    { name: 'Skiff', every: 44, at: 26, take: 17, curve: curve([out(-30), out(6), out(40, 7), V(34, 24, 12), V(-24, 25, 14), V(-90, 40, -20), V(-420, 120, -160)]), fire: [[-2.35, 0.10, -4.6, 0.44, 5], [2.35, 0.10, -4.6, 0.44, 5]] }
  ]
  for (const s of ships) {
    s.node = node(s.name)
    s.node.visible = false
    s.node.traverse((o) => { o.castShadow = o.receiveShadow = false })
    for (const [x, y, z, r, l] of s.fire) { const c = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.12, l, 18, 1, true).rotateX(Math.PI / 2), flame); c.position.set(x, y, z - l / 2); c.renderOrder = 4; c.layers.set(1); s.node.add(c) }
    s.across = s.curve.getPoints(60).findIndex((p) => (p.x - G.x) * n.x + (p.z - G.z) * n.z > 0) / 60
  }
  // a lane of distant lights streaming to and from the gate
  const N = 90, S = new Float32Array(N * 3), g = new THREE.BufferGeometry()
  for (let i = 0; i < N; i++) S.set([rnd(i, 5), rnd(i, 6), rnd(i, 7)], i * 3)
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3))
  g.setAttribute('aS', new THREE.BufferAttribute(S, 3))
  const v3 = (p) => `vec3(${[p.x, p.y, p.z].map((k) => k.toFixed(2)).join(', ')})`, uH = { value: 720 }
  const lane = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime, uH },
    vertexShader: `attribute vec3 aS; uniform float uTime, uH; varying vec3 vC; void main() { float w = step(0.5, aS.y), t = fract(aS.x + uTime * 0.012 * (0.8 + 0.4 * aS.z)); t = mix(t, 1.0 - t, w); vec3 a = ${v3(out(20))}, b = mix(${v3(V(170, 60, -260))}, ${v3(V(260, 10, 200))}, w), c = mix(${v3(V(-700, 260, -1500))}, ${v3(V(500, -260, 1300))}, w); vec3 p = mix(mix(a, b, t), mix(b, c, t), t) + (aS.zxy - 0.5) * 16.0 * t; vec4 mv = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = clamp(uH * 0.5 / -mv.z, 1.6, 5.0); vC = mix(vec3(0.55, 0.85, 1.0), vec3(1.0, 0.55, 0.30), w) * smoothstep(0.0, 0.06, t) * smoothstep(1.0, 0.6, t) * 1.5; }`,
    fragmentShader: 'varying vec3 vC; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vC * exp(-d * d * 3.0) * step(d, 1.0), 1.0); }'
  }))
  lane.frustumCulled = false
  group.add(lane)
  const p = new THREE.Vector3(), q = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), m = new THREE.Matrix4(), side = new THREE.Vector3()
  let pulse = -1
  return {
    group, setHeight(h) { uH.value = h },
    update(t) {
      let last = 9
      for (const s of ships) {
        const k = ((t - s.at) % s.every + s.every) % s.every / s.take
        s.node.visible = k < 1
        if (k >= 1) continue
        const u = s.enter ? 1 - (1 - k) * (1 - k * 0.15) : k * (0.86 + 0.14 * k) // slow on the way out of the gate
        s.curve.getPoint(Math.min(u, 0.999), p)
        s.curve.getPoint(Math.min(u + 0.008, 1), q)
        q.sub(p).normalize()
        m.lookAt(q, side.set(0, 0, 0), up)
        s.node.position.copy(p)
        s.node.quaternion.setFromRotationMatrix(m)
        s.curve.getPoint(Math.min(u + 0.05, 1), side)
        side.sub(p).normalize()
        s.node.rotateZ(THREE.MathUtils.clamp((q.x * side.z - q.z * side.x) * -4, -0.55, 0.55))
        const d = (p.x - G.x) * n.x + (p.z - G.z) * n.z
        if (Math.abs(d) < 14) last = Math.min(last, Math.abs(d))
      }
      if (last < 14 && pulse < 0) pulse = t
      const e = pulse < 0 ? 0 : (t - pulse) / 2.6
      uPulse.value = e > 0 && e < 1 ? e : 0
      if (e > 2.4) pulse = -1
    }
  }
}

// ---------- koi ----------
function koiGeometry() {
  const P = [], I = [], U = [], ring = 12, S = [[0.50, 0.012, 0.012], [0.46, 0.045, 0.040], [0.38, 0.080, 0.075], [0.24, 0.102, 0.108], [0.08, 0.100, 0.112], [-0.10, 0.078, 0.090], [-0.24, 0.048, 0.062], [-0.34, 0.024, 0.042], [-0.40, 0.012, 0.036]]
  S.forEach(([z, w, h]) => { for (let j = 0; j < ring; j++) { const a = j / ring * TAU; P.push(Math.cos(a) * w, Math.sin(a) * h, z); U.push(0, 0) } })
  for (let i = 0; i < S.length - 1; i++) for (let j = 0; j < ring; j++) { const a = i * ring + j, b = i * ring + (j + 1) % ring; I.push(a, a + ring, b, b, a + ring, b + ring) }
  const fin = (pts) => { const b = P.length / 3; for (const q of pts) { P.push(...q); U.push(1, 0) } for (let i = 1; i < pts.length - 1; i++) I.push(b, b + i, b + i + 1) }
  fin([[0, 0, -0.38], [0, 0.10, -0.56], [0, 0.03, -0.50], [0, -0.03, -0.50], [0, -0.09, -0.55]])
  fin([[0, 0.10, 0.16], [0, 0.17, 0.10], [0, 0.13, -0.06], [0, 0.08, -0.12]])
  for (const s of [-1, 1]) { fin([[s * 0.07, -0.03, 0.27], [s * 0.21, -0.07, 0.20], [s * 0.19, -0.07, 0.12], [s * 0.08, -0.04, 0.20]]); fin([[s * 0.05, -0.05, -0.04], [s * 0.12, -0.08, -0.10], [s * 0.05, -0.06, -0.10]]) }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals()
  return g
}
function createKoi(uTime, [px, pz], light) {
  const N = 11, g = koiGeometry(), id = new Float32Array(N).map((_, i) => i)
  g.setAttribute('aId', new THREE.InstancedBufferAttribute(id, 1))
  const m = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { uTime, uL: { value: light } },
    vertexShader: 'attribute float aId; uniform float uTime; varying vec3 vP, vN; varying float vF, vI; void main() { vec3 p = position; vP = p; vF = uv.x; vI = aId; float k = clamp(0.35 - p.z, 0.0, 1.0); p.x += sin(uTime * 4.6 + aId * 2.0 + p.z * 6.5) * k * k * 0.16; vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal); gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0); }',
    fragmentShader: `${HASH}uniform vec3 uL; varying vec3 vP, vN; varying float vF, vI; void main() { float k = mod(vI, 4.0), n = fbm(vP.zx * vec2(7.0, 6.0) + vI * 13.7), b = fbm(vP.zx * vec2(13.0, 11.0) + vI * 5.1 + 30.0); vec3 white = vec3(0.92, 0.88, 0.82), red = vec3(0.90, 0.20, 0.045), c = mix(white, red, smoothstep(0.47, 0.51, n) * step(0.5, k + 1.0));
        if (k > 1.5 && k < 2.5) c = mix(c, vec3(0.03), smoothstep(0.55, 0.58, b)); if (k > 2.5) c = mix(vec3(0.95, 0.56, 0.12), vec3(1.0, 0.78, 0.30), n); if (k > 0.5 && k < 1.5) c = mix(c, white, smoothstep(0.30, 0.42, vP.z)); float sc = 0.90 + 0.10 * sin(vP.z * 150.0) * sin(atan(vP.x, vP.y) * 18.0); if (vF > 0.5) c = mix(c, white, 0.35) * 0.9;
        c *= 1.0 - smoothstep(0.022, 0.016, length(vec2(abs(vP.x) - 0.050, vP.z - 0.42) - vec2(0.0))) * 0.95; vec3 N = normalize(vN); gl_FragColor = vec4(c * sc * uL * (0.70 + 0.45 * abs(N.y)) * vec3(0.72, 0.92, 0.88), 1.0); }`
  }), N)
  m.frustumCulled = false
  m.layers.set(1)
  const o = new THREE.Object3D(), at = (i, t, v) => { const w = 0.10 + rnd(i) * 0.08, a = (i % 2 ? 1 : -1) * t * w * 1.6 + i * 1.9, r = 0.85 + 0.75 * rnd(i, 1) + 0.28 * Math.sin(t * 0.23 + i * 2.2); return v.set(px + Math.cos(a) * r * 1.1 + Math.sin(t * 0.31 + i) * 0.16, -0.17 - 0.10 * rnd(i, 2) + 0.025 * Math.sin(t * 0.7 + i), pz + Math.sin(a) * r * 0.96) }, p = new THREE.Vector3(), q = new THREE.Vector3()
  return { mesh: m, update(t) { for (let i = 0; i < N; i++) { at(i, t, p); at(i, t + 0.1, q); o.position.copy(p); o.lookAt(q); o.scale.setScalar(0.42 + 0.22 * rnd(i, 3)); o.updateMatrix(); m.setMatrixAt(i, o.matrix) } m.instanceMatrix.needsUpdate = true } }
}

function createPond(uTime, { pond: [px, pz], garden: [gx, gz] }, mirror, noise, sun) {
  const P = [0, 0, 0], I = [], n = 64
  for (let i = 0; i < n; i++) { const a = i / n * TAU, c = Math.cos(a), s = Math.sin(a); let r = 0.5; while (r < 4.2 && Math.hypot(px + c * r - gx, pz + s * r - gz) < 4.58 && Math.hypot(c * r / 1.12, s * r) + 0.28 * Math.sin(Math.atan2(s * r, c * r) * 3 + 1) < 3.15) r += 0.04; P.push(c * r, 0, s * r); I.push(0, 1 + (i + 1) % n, 1 + i) }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals()
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uTime, tNoise: { value: noise }, tMirror: { value: mirror.texture }, uM: { value: mirror.matrix } },
    vertexShader: 'varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `uniform float uTime; uniform sampler2D tNoise, tMirror; uniform mat4 uM; varying vec3 vW;
      float hgt(vec2 p) { float a = texture2D(tNoise, p * 0.050 + uTime * vec2(0.0045, 0.003)).r + texture2D(tNoise, p * 0.092 - uTime * vec2(0.005, 0.0062)).r; float d = length(p - vec2(-28.75, 3.25)); return a * 0.5 + sin(d * 17.0 - uTime * 7.0) * exp(-d * 1.5) * 0.30; }
      void main() { vec2 p = vW.xz; float e = 0.03, h = hgt(p); vec3 N = normalize(vec3((h - hgt(p + vec2(e, 0.0))) * 0.85, 1.0, (h - hgt(p + vec2(0.0, e))) * 0.85)), V = normalize(cameraPosition - vW); float nv = clamp(dot(N, V), 0.0, 1.0), F = 0.025 + 0.975 * pow(1.0 - nv, 5.0); vec4 q = uM * vec4(vW, 1.0); vec3 R = min(texture2D(tMirror, q.xy / max(q.w, 1e-4) + N.xz * 0.20).rgb, vec3(8.0)), H = normalize(V + vec3(${[sun.x, sun.y, sun.z].map((k) => k.toFixed(4)).join(', ')}));
        vec3 body = vec3(0.010, 0.040, 0.036); float a = clamp(0.20 + F, 0.0, 1.0); gl_FragColor = vec4(body * (1.0 - F) * 0.35 + R * F * 1.15 + vec3(1.0, 0.86, 0.66) * pow(clamp(dot(N, H), 0.0, 1.0), 420.0) * 2.2, a); }`,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor
  }))
  m.position.set(px, 0.012, pz)
  m.layers.set(1)
  m.renderOrder = 2
  return m
}

// ---------- hangar force field ----------
function createField(uTime, [hx, , z1]) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(23.2, 9.5), glow(uTime, `
    float hex(vec2 p) { p *= vec2(1.1547, 1.0); p.y += mod(floor(p.x), 2.0) * 0.5; p = abs(fract(p) - 0.5); return abs(max(p.x * 1.5 + p.y, p.y * 2.0) - 1.0); }
    void main() { vec2 q = (vUv - 0.5) * vec2(23.2, 9.5); float edge = smoothstep(0.55, 0.0, min(11.6 - abs(q.x), 4.75 - abs(q.y))), w = smoothstep(0.06, 0.0, hex(q * 1.5)), d = length(q - vec2(sin(uTime * 0.23) * 7.0, cos(uTime * 0.31) * 3.0)), pulse = exp(-pow(d - fract(uTime * 0.16) * 13.0, 2.0) * 0.9), n = fbm(q * 0.5 + uTime * 0.2);
      gl_FragColor = vec4(vec3(0.12, 0.55, 0.95) * (edge * 0.30 + w * (0.018 + pulse * 0.16 + edge * 0.35) + n * 0.012), 1.0); }`))
  m.position.set(0, 4.75, z1 - 0.12)
  m.renderOrder = 4
  return m
}

export function createLife(cats, { world, layout, walk, camera, uTime, uClock, mirror, noise, sun, board, paintBoard }) {
  const { node, sampleLight, anchors } = world, group = new THREE.Group(), steps = [], sized = [], owned = []
  const orrery = createOrrery(uTime); group.add(orrery.group); sized.push(orrery); steps.push(orrery.update)

  const portal = createPortal(uTime, layout.gate); group.add(portal.mesh)
  const traffic = createTraffic(node, layout.gate, uTime, portal.uPulse); group.add(traffic.group); sized.push(traffic); steps.push(traffic.update)
  const spin = ['GateSpinA', 'GateSpinB'].map((k) => { const o = node(k); return [o, o.quaternion.clone()] }), qz = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1)
  steps.push((t) => spin.forEach(([o, q], i) => o.quaternion.copy(q).multiply(qz.setFromAxisAngle(Z, t * (i ? -0.085 : 0.055)))))
  group.add(createField(uTime, [layout.hangar[0], layout.hangar[1], layout.hangar[2]]))

  // robots roll along loops, wait for whoever stands in their way, and look at them
  const robots = [], _a = new THREE.Vector3(), _b = new THREE.Vector3()
  const robot = (o, path, speed, r, { start = 0, y = 0, rests = [] } = {}) => { const c = [0, -999, r]; walk.circles.push(c); robots.push({ o, path, speed, r, y, c, s: start, v: 0, yaw: null, rests, wait: 0, r0: -1 }) }
  const porter = node('Porter'), P = [porter, porter.clone(), porter.clone()]
  P.slice(1).forEach((o) => world.root.add(o))
  P.forEach((o) => o.traverse((m) => { m.castShadow = false }))
  robot(P[0], closed([[0, 6.6], [4.7, 4.7], [6.6, 0], [5.1, -4.6], [0, -6.9], [-4.8, -4.8], [-6.7, 0], [-4.7, 4.7]]), 0.62, 0.42, { start: 0.10, rests: [0.42, 0.85] })
  robot(P[1], closed([[12.6, 1.4], [18.6, 1.8], [23, 2.5], [28.4, 2.5], [31.0, 1.4], [31.0, -1.4], [28.4, -2.5], [23, -2.5], [18.6, -1.8], [12.6, -1.4]]), 0.70, 0.42, { start: 0.35, rests: [0.45] })
  robot(P[2], closed([[-6.4, 28.4], [-1.8, 25.6], [4.8, 26.2], [6.4, 31.0], [7.4, 38.4], [9.2, 43.0], [2.0, 44.0], [-6.6, 41.2], [-8.2, 34.0]]), 0.66, 0.42, { start: 0.0, rests: [0.24, 0.72] })
  const sweeper = node('Sweeper')
  sweeper.traverse((m) => { m.castShadow = false })
  robot(sweeper, closed([[1.0, 9.2], [-3.0, 8.4], [-7.9, 3.0], [-10.6, -0.6], [-7.6, -2.6], [-4.4, -6.6], [-1.4, -10.6], [2.4, -9.8], [5.2, -5.6], [7.6, -1.6], [11.4, 2.0], [7.4, 3.4], [4.6, 7.8]]), 0.42, 0.34, { start: 0.96 })

  const seat = (r, deg, y, name, turn = 0) => { const a = deg * Math.PI / 180; return { name, x: Math.sin(a) * r, y, z: -Math.cos(a) * r, ry: -a + turn } }
  const spots = [{ name: 'CatLoaf', x: 1, y: 0.135, z: 9.2, ry: 0, scale: 1 }, { ...seat(15.62, 201, 0.46, 'CatSit', 0.3), scale: 1.02 }, { name: 'CatLoaf', x: -4.0, y: layout.obs[3] + 0.51, z: -24.14, ry: 2.2, scale: 1 }, { name: 'CatSit', x: -43.95, y: 0.555, z: -0.95, ry: 1.9, scale: 0.98 }]
  const pets = createAnimals(cats, spots, { sampleLight, uTime, camera })
  pets.group.traverse((m) => { m.castShadow = false })
  group.add(pets.group)
  const rider = pets.group.children[0]
  steps.push((t, dt) => {
    for (const b of robots) {
      b.path.at(b.s, _a)
      b.path.at(b.s + 0.4 / b.path.length, _b)
      const dx = camera.position.x - _a.x, dz = camera.position.z - _a.z, d = Math.hypot(dx, dz), hx = _b.x - _a.x, hz = _b.z - _a.z, ahead = (dx * hx + dz * hz) / (Math.hypot(hx, hz) * d + 1e-6)
      const zone = b.rests.findIndex((q) => Math.abs(q - ((b.s % 1) + 1) % 1) < 0.004)
      if (zone >= 0 && zone !== b.r0) b.wait = 5
      b.r0 = zone
      b.wait = Math.max(0, b.wait - dt)
      const stop = (d < 1.9 && ahead > 0.15) || d < 0.95 || b.wait > 0
      b.v += ((stop ? 0 : b.speed) - b.v) * Math.min(1, dt * 3)
      b.s += b.v * dt / b.path.length
      let yaw = Math.atan2(hx, hz)
      if (stop && d < 3.2) yaw = Math.atan2(dx, dz)
      b.yaw ??= yaw
      let e = yaw - b.yaw
      e = Math.atan2(Math.sin(e), Math.cos(e))
      b.yaw += e * Math.min(1, dt * 2.4)
      b.o.position.set(_a.x, b.y + (b.o === sweeper ? 0 : Math.abs(Math.sin(t * 2.1 + b.r * 9)) * 0.004), _a.z)
      b.o.rotation.set(0, b.yaw, 0)
      b.c[0] = _a.x
      b.c[1] = _a.z
    }
    rider.position.set(sweeper.position.x, 0.135, sweeper.position.z)
    rider.rotation.y = sweeper.rotation.y
    pets.update(t, dt)
  })

  // hovering lamp drones, the hangar crane
  const drone = node('Drone'), drones = [drone, drone.clone()]
  world.root.add(drones[1])
  drones.forEach((o) => o.traverse((m) => { m.castShadow = false }))
  const crane = node('Crane')
  crane.traverse((m) => { m.castShadow = false })
  steps.push((t) => {
    drones[0].position.set(Math.sin(t * 0.13) * 10.5, 3.5 + Math.sin(t * 0.9) * 0.12, Math.cos(t * 0.13) * 10.5)
    drones[0].rotation.set(0.10, t * 0.13 + Math.PI / 2, Math.sin(t * 0.7) * 0.05)
    drones[1].position.set(-29.6 + Math.cos(t * 0.17) * 6.6, 3.1 + Math.sin(t * 0.8 + 2) * 0.12, Math.sin(t * 0.17) * 6.6)
    drones[1].rotation.set(0.10, -t * 0.17 + Math.PI, 0)
    crane.position.z = 36.5 + Math.sin(t * 0.06) * 7.2
  })

  // garden: koi, water, butterflies
  const koi = createKoi(uTime, layout.pond, sampleLight(layout.pond[0], 0.4, layout.pond[1], 2.4)); group.add(koi.mesh)
  steps.push((t) => { if (camera.position.x < -17) koi.update(t) })
  group.add(createPond(uTime, layout, mirror, noise, sun))
  const beds = anchors.filter(([k]) => ['hydrangea', 'orchid', 'lavender'].includes(k)).map((a) => a[1]).filter(([x]) => x < -18), fly = createFliers(uTime, [{ spots: beds, n: 22, colours: ['#8fd0ff', '#ffd36b', '#ff9ad5', '#fff4e0'], high: 0.9 }])
  group.add(...fly.meshes)
  owned.push(fly)

  // the station clock shows the visitor's own time; the board turns a row over now and then
  let row = -1, begun = 0, next = 0, painted = 0
  paintBoard(board, Date.now())
  steps.push((t) => {
    tellTime(uClock)
    if (Math.hypot(camera.position.x - 15, camera.position.z) > 24 || camera.position.x > 16) return
    if (row < 0 && t > next) { row = Math.floor(Math.random() * 6); begun = t }
    if (row >= 0 && t - painted > 0.045) { const f = (t - begun) / 0.55; painted = t; if (f >= 1) { paintBoard(board, Date.now()); row = -1; next = t + 4 + Math.random() * 7 } else paintBoard(board, Date.now(), row, f * 3 % 1) }
  })
  return { group, sized, update(t, dt) { for (const s of steps) s(t, dt) }, dispose() { for (const o of owned) o.dispose() } }
}
