import * as THREE from 'three'
import { createAnimals } from '../cyclades/animals'
import { tellTime } from '../kit/clock'
import { glance, spawnCreature } from '../kit/creature'
import { createJets, createPuffs } from '../kit/particles'
import { paintNext } from './signs'
import { HAZED } from './surfaces'

// Everything that moves: traffic that obeys the lights and lets people cross, the monorail, the
// airship, searchlights, the fountain, passers-by under umbrellas, diners and the alley cats.

const TAU = Math.PI * 2, V = (x, y, z) => new THREE.Vector3(x, y, z)
const rnd = (i, k = 0) => { const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return s - Math.floor(s) }

// ---------- polylines with rounded corners ----------
// pts: [x, z, corner radius]; at(s, out) gives position and heading by distance
function route(pts, closed = false) {
  const P = [], n = pts.length, q = (i) => pts[(i + n) % n]
  for (let i = 0; i < n; i++) {
    const [x, z, r = 0] = q(i)
    if (!r || (!closed && (i === 0 || i === n - 1))) { P.push([x, z]); continue }
    const a = q(i - 1), b = q(i + 1), ua = [a[0] - x, a[1] - z], ub = [b[0] - x, b[1] - z], la = Math.hypot(...ua), lb = Math.hypot(...ub)
    const p0 = [x + ua[0] / la * r, z + ua[1] / la * r], p2 = [x + ub[0] / lb * r, z + ub[1] / lb * r], square = Math.abs(ua[0] * ub[0] + ua[1] * ub[1]) < 1e-3
    for (let k = 0; k <= 10; k++) {
      if (square) { const c = [p0[0] + p2[0] - x, p0[1] + p2[1] - z], t = k / 10 * Math.PI / 2; P.push([c[0] + (p0[0] - c[0]) * Math.cos(t) + (p2[0] - c[0]) * Math.sin(t), c[1] + (p0[1] - c[1]) * Math.cos(t) + (p2[1] - c[1]) * Math.sin(t)]) } // a true arc
      else { const t = k / 10, u = 1 - t; P.push([u * u * p0[0] + 2 * u * t * x + t * t * p2[0], u * u * p0[1] + 2 * u * t * z + t * t * p2[1]]) }
    }
  }
  if (closed) P.push(P[0])
  const L = [0]
  for (let i = 1; i < P.length; i++) L.push(L[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]))
  const length = L[L.length - 1]
  return {
    length,
    at(s, o) {
      s = closed ? ((s % length) + length) % length : Math.max(0, Math.min(length, s))
      let lo = 0, hi = L.length - 1
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (L[m] <= s) lo = m; else hi = m }
      const t = (s - L[lo]) / Math.max(1e-6, L[hi] - L[lo]), a = P[lo], b = P[hi]
      o.x = a[0] + (b[0] - a[0]) * t; o.z = a[1] + (b[1] - a[1]) * t; o.dx = (b[0] - a[0]) / Math.max(1e-6, L[hi] - L[lo]); o.dz = (b[1] - a[1]) / Math.max(1e-6, L[hi] - L[lo])
      return o
    },
    // distance along the route of the point closest to (x, z)
    near(x, z) { let best = 1e9, at = 0; const o = {}; for (let s = 0; s < length; s += 0.25) { this.at(s, o); const d = (o.x - x) ** 2 + (o.z - z) ** 2; if (d < best) { best = d; at = s } } return at }
  }
}

// ---------- traffic lights: 0 red, 1 amber, 2 green ----------
const CYCLE = 30, phase = (t) => t % CYCLE
const cross = (p) => (p < 13 ? 2 : p < 15 ? 1 : 0), avenue = (p) => (p < 16 ? 0 : p < 25 ? 2 : p < 27 ? 1 : 0)

function glowQuad(uTime, frag, o = {}) {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime }, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, vertexShader: 'varying vec2 vUv; varying vec3 vW; void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }', fragmentShader: `varying vec2 vUv; varying vec3 vW; uniform float uTime; void main() { ${frag} }`, ...o })
}
const flat = (w, h) => new THREE.PlaneGeometry(w, h).rotateX(-Math.PI / 2)

export function createLife(models, { world, layout, camera, uTime, uClock, uSignal, signs, spots }) {
  const { cats, people } = models, { sampleLight, node, extras } = world, group = new THREE.Group(), steps = [], sized = [], owned = []
  const own = (x) => { owned.push(x); return x }
  const take = (name, mirrored = true) => { const n = node(name); n.removeFromParent(); n.traverse((o) => { if (o.isMesh) { o.castShadow = false; if (mirrored) o.layers.enable(0) } }); return n }

  // ---------- cars ----------
  const wheelNode = take('Wheel', false), proto = Object.fromEntries(['Taxi', 'Sedan', 'Coupe', 'Van', 'Bus'].map((k) => [k, take(k)]))
  const shade = own(glowQuad(uTime, 'vec2 q = abs(vUv - 0.5) * 2.0; float d = length(max(q - vec2(0.55, 0.72), 0.0) / vec2(0.45, 0.28)); gl_FragColor = vec4(0.0, 0.0, 0.0, 0.72 * smoothstep(1.0, 0.0, d));', { blending: THREE.NormalBlending }))
  const beams = own(glowQuad(uTime, 'vec2 q = vec2((vUv.x - 0.5) * 2.0, 1.0 - vUv.y); float w = 0.30 + q.y * 0.75, a = exp(-pow((abs(q.x) - 0.24) / w * 1.9, 2.0)) * smoothstep(0.0, 0.05, q.y) * exp(-q.y * 3.0) * smoothstep(1.0, 0.7, q.y) * smoothstep(1.0, 0.8, abs(q.x)), red = 0.0; gl_FragColor = vec4(vec3(1.0, 0.86, 0.62) * a * 0.34, 1.0);'))
  const rear = own(glowQuad(uTime, 'vec2 q = vec2((vUv.x - 0.5) * 2.0, vUv.y); float a = exp(-q.x * q.x * 3.0) * exp(-q.y * 3.6) * smoothstep(1.0, 0.75, q.y) * smoothstep(1.0, 0.7, abs(q.x)); gl_FragColor = vec4(vec3(1.0, 0.05, 0.03) * a * 0.20, 1.0);'))
  const lanes = {
    west: route([[108, 20.25], [-108, 20.25]]), east: route([[-108, 24.75], [108, 24.75]]),
    north: route([[3.35, 132], [3.35, 24.75, 5.2], [108, 24.75]]), south: route([[-108, 24.75], [-3.35, 24.75, 5.2], [-3.35, 132]])
  }
  const stopAt = { west: [lanes.west.near(11.8, 20.25), cross], east: [lanes.east.near(-11.8, 24.75), cross], north: [lanes.north.near(3.35, 34.8), avenue], south: [lanes.south.near(-11.8, 24.75), cross] }
  const plan = [['Taxi', 'south'], ['Bus', 'west'], ['Coupe', 'east'], ['Taxi', 'north'], ['Van', 'west'], ['Sedan', 'south'], ['Coupe', 'north'], ['Taxi', 'west'], ['Van', 'east'], ['Sedan', 'north']]
  const loose = [] // everyone on foot, for the drivers to watch
  const cars = plan.map(([kind, lane], i) => {
    const g = new THREE.Group(), body = proto[kind].clone(), [ax, wx, wr] = extras.cars[kind], len = kind === 'Bus' ? 9.8 : 4.6, wid = kind === 'Bus' ? 2.5 : 1.85
    body.position.set(0, 0, 0)
    body.rotation.set(0, 0, 0)
    const wheels = [[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([sx, sz]) => { const w = wheelNode.clone(); w.position.set(sx * wx, wr, sz * ax); w.rotation.set(0, sx < 0 ? Math.PI : 0, 0); w.scale.set(1, wr / 0.335, wr / 0.335); return w })
    const under = new THREE.Mesh(flat(wid + 1.1, len + 1.1), shade), front = new THREE.Mesh(flat(5.4, 11), beams), back = new THREE.Mesh(flat(3.4, 3.6), rear)
    under.position.y = 0.012; under.renderOrder = 1
    front.position.set(0, 0.02, len / 2 + 5.4); front.renderOrder = 2
    back.position.set(0, 0.018, -len / 2 - 1.7); back.renderOrder = 2
    for (const m of [under, front, back]) { m.layers.set(1); g.add(m) }
    g.add(body, ...wheels)
    group.add(g)
    const L = lanes[lane].length
    return { g, wheels, wr, lane, len, s: L * ((i * 0.37 + 0.18) % 1), v: 7, top: kind === 'Bus' ? 7.5 : 8.5 + rnd(i) * 2, roll: 0, o: { x: 0, z: 0, dx: 0, dz: 1 }, p: { x: 0, z: 0, dx: 0, dz: 1 }, pitch: 0 }
  })
  const ahead = (c, x, z, side, reach) => { const dx = x - c.p.x, dz = z - c.p.z, f = dx * c.p.dx + dz * c.p.dz, l = Math.abs(dx * c.p.dz - dz * c.p.dx); return f > 0 && l < side ? Math.max(0, f - c.len / 2) : reach }
  steps.push((t, dt) => {
    const p = phase(t), eye = camera.position
    uSignal.value.set(avenue(p), cross(p))
    for (const c of cars) lanes[c.lane].at(c.s, c.p)
    for (const c of cars) {
      const lane = lanes[c.lane]; let gap = 60
      const [stop, light] = stopAt[c.lane], left = stop - (c.s + c.len / 2)
      if (left > -0.6 && light(p) !== 2 && left > (light(p) === 1 ? c.v * c.v / 9 - 0.5 : -0.6)) gap = Math.min(gap, left)
      for (const q of cars) { if (q === c) continue; const same = q.p.dx * c.p.dx + q.p.dz * c.p.dz > 0.2; if (same) gap = Math.min(gap, ahead(c, q.p.x, q.p.z, 1.9, 60) - q.len / 2 - 1.9) }
      if (eye.y < 4) gap = Math.min(gap, ahead(c, eye.x, eye.z, 1.7, 60) - 1.8)
      for (const w of loose) if (w.road) gap = Math.min(gap, ahead(c, w.x, w.z, 1.9, 60) - 1.8)
      lane.at(c.s + 5, c.o)
      const bend = 1 - Math.min(1, Math.max(0, c.o.dx * c.p.dx + c.o.dz * c.p.dz)), want = Math.min(c.top * (1 - 0.55 * Math.min(1, bend * 2.2)), Math.sqrt(Math.max(0, gap) * 2 * 2.6)), a = Math.max(-6.5, Math.min(2.2, (want - c.v) * 2.4))
      c.v = Math.max(0, c.v + a * dt)
      c.s += c.v * dt
      if (c.s >= lane.length - 1) { // back to the start once there is room
        const free = cars.every((q) => q === c || q.lane !== c.lane || q.s > 16)
        c.s = free ? 0 : lane.length - 1; if (free) c.v = c.top * 0.8
      }
      lane.at(c.s, c.p)
      lane.at(c.s + c.len * 0.3, c.o); const fx = c.o.x, fz = c.o.z; lane.at(c.s - c.len * 0.3, c.o)
      c.pitch += (a * -0.0045 - c.pitch) * Math.min(1, 6 * dt)
      c.g.position.set((fx + c.o.x) / 2, 0, (fz + c.o.z) / 2)
      if (Math.hypot(fx - c.o.x, fz - c.o.z) > 0.01) c.g.rotation.y = Math.atan2(fx - c.o.x, fz - c.o.z)
      c.g.children[3].rotation.x = -c.pitch
      c.roll += c.v * dt / c.wr
      for (const w of c.wheels) w.rotation.x = c.roll % TAU
      c.g.visible = Math.hypot(c.g.position.x - eye.x, c.g.position.z - eye.z) < 150
    }
  })

  // ---------- monorail: a loop of the district with one long stop ----------
  const T = extras.track, line = route([[T.x1, T.z0, T.r], [T.x1, T.z1, T.r], [T.x0, T.z1, T.r], [T.x0, T.z0, T.r]], true)
  const nose = take('TrainNose'), mid = take('TrainCar'), train = [nose, mid, nose.clone()], offs = [10.1, 0, -10.1], home = line.near(T.x1, -1.2), RUN = 46, STAY = 15, fr = {}, bk = {}
  train.forEach((c) => { c.traverse((o) => { o.frustumCulled = true }); group.add(c) })
  let shown = null
  steps.push((t) => {
    const k = (t + STAY * 0.6) % (RUN + STAY), u = k < STAY ? 0 : (k - STAY) / RUN, e = 0.17, vmax = 1 / (1 - e), f = u < e ? vmax * u * u / (2 * e) : u < 1 - e ? vmax * (u - e / 2) : 1 - vmax * (1 - u) ** 2 / (2 * e), s0 = home + f * line.length
    train.forEach((c, i) => {
      line.at(s0 + offs[i] + 3.1, fr); line.at(s0 + offs[i] - 3.1, bk)
      c.position.set((fr.x + bk.x) / 2, T.y + Math.sin(t * 9 + i) * 0.004 * (u > 0 && u < 1 ? 1 : 0), (fr.z + bk.z) / 2)
      c.rotation.y = Math.atan2(fr.x - bk.x, fr.z - bk.z) + (i === 2 ? Math.PI : 0)
      c.visible = c.position.distanceTo(camera.position) < 210
    })
    const left = k < STAY ? -1 : Math.ceil((RUN + STAY - k) / 5) * 5
    if (left !== shown) { shown = left; paintNext(signs.Next, left) }
  })

  // ---------- airship: circles the spire; the viewpoint on the deck follows it ----------
  const ship = take('Airship', false), [cx, cz] = layout.tower
  group.add(ship)
  steps.push((t) => {
    const a = 0.35 - t * TAU / 260, x = cx + Math.cos(a) * 43, z = cz + Math.sin(a) * 41
    ship.position.set(x, 84.5 + Math.sin(t * 0.21) * 0.9, z)
    ship.rotation.set(Math.sin(t * 0.17) * 0.012, Math.atan2(Math.sin(a) * 43, -Math.cos(a) * 41), Math.sin(t * 0.23) * 0.015)
    const m = 6.7 / Math.max(Math.abs(Math.cos(a - 0.35)), Math.abs(Math.sin(a - 0.35)))
    spots.airship.x = cx + Math.cos(a - 0.35) * m; spots.airship.z = cz + Math.sin(a - 0.35) * m
    spots.airship.yaw = Math.atan2(-(x - spots.airship.x), -(z - spots.airship.z)) * 180 / Math.PI
  })

  // ---------- searchlights on the crown ----------
  const crown = V(...extras.crown), coneG = own(new THREE.CylinderGeometry(4.6, 0.35, 190, 28, 1, true).translate(0, 95, 0))
  const coneM = own(new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: 'varying float vH; varying vec3 vN, vV; void main() { vH = uv.y; vec4 w = modelMatrix * vec4(position, 1.0); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: 'varying float vH; varying vec3 vN, vV; void main() { float e = abs(dot(normalize(vN), normalize(vV))); gl_FragColor = vec4(vec3(0.62, 0.78, 1.0) * pow(e, 1.6) * (0.012 + 0.16 * exp(-vH * 5.0)) * smoothstep(1.0, 0.5, vH), 1.0); }'
  }))
  const rays = [0, 1].map((i) => { const m = new THREE.Mesh(coneG, coneM); m.position.copy(crown).y += 1.6; m.layers.set(1); m.renderOrder = 6; m.rotation.order = 'YXZ'; group.add(m); return m })
  steps.push((t) => rays.forEach((m, i) => { m.rotation.set(0.62 + Math.sin(t * 0.09 + i * 2) * 0.16, t * 0.16 * (i ? -1 : 1) + i * 2.1, 0) }))

  // ---------- fountain ----------
  const [fx, fy, fz] = extras.fountain, ringed = Array.from({ length: 8 }, (_, i) => { const a = i * TAU / 8; return { from: [fx + Math.cos(a) * 1.70, 1.70, fz + Math.sin(a) * 1.70], to: [fx + Math.cos(a) * 3.1, fz + Math.sin(a) * 3.1], top: 1.15, n: 110, spread: 0.05 } })
  const spill = Array.from({ length: 24 }, (_, i) => { const a = i * TAU / 24; return { from: [fx + Math.cos(a) * 1.93, 1.62, fz + Math.sin(a) * 1.93], to: [fx + Math.cos(a) * 2.35, fz + Math.sin(a) * 2.35], top: 0.03, n: 22, spread: 0.05 } })
  const jets = createJets(uTime, [...ringed, ...spill], { color: [0.50, 0.86, 0.98], size: 0.060, floor: fy })
  jets.points.layers.set(1)
  group.add(jets.points)
  sized.push(jets)

  // ---------- steam ----------
  const steam = createPuffs({ sources: layout.steam.map((p) => V(...p)), per: 12, life: 4.2, size: [0.12, 1.25], rise: 0.52, wind: [0.22, 0, 0.10], spread: 0.09, color: [0.20, 0.16, 0.18], opacity: 0.22 })
  group.add(steam.points)
  sized.push(steam)
  owned.push(steam)
  steps.push((t) => steam.update(t))

  // ---------- people ----------
  const dye = 'float mg = clamp((min(vColor.r, vColor.b) - vColor.g) / max(max(vColor.r, vColor.b), 1e-3), 0.0, 1.0); diffuseColor.rgb = mix(diffuseColor.rgb, uExtra.rgb * vColor.r, mg);'
  const stride = /* glsl */ `
    float w = t * 1.0, sd = smoothstep(-0.045, 0.045, p.x) * 2.0 - 1.0, sw = sin(uExtra.w) * sd, leg = smoothstep(0.98, 0.58, p.y);
    float knee = smoothstep(0.56, 0.44, p.y) * max(0.0, cos(uExtra.w) * sd) * 0.75 * uGait; vec3 kc = vec3(p.x, 0.50, 0.01);
    p = swingX(p, kc, knee); p = swingX(p, vec3(p.x, 0.94, 0.0), -sw * 0.44 * leg * uGait);
    float arm = smoothstep(0.17, 0.225, -p.x) * step(0.75, p.y); p = swingX(p, vec3(p.x, 1.38, -0.005), sin(uExtra.w) * 0.42 * arm * uGait);
    p.y += (abs(cos(uExtra.w)) - 0.5) * 0.030 * uGait; p.x += sin(uExtra.w) * 0.010 * uGait * smoothstep(0.5, 1.2, p.y);
    p.y += sin(t * 1.5) * 0.003 * smoothstep(0.9, 1.3, p.y); p = mix(p, turnAbout(p, vec3(0.0, 1.50, 0.0), uLook.x, uLook.y), smoothstep(1.46, 1.55, p.y));`
  const sit = 'p.z += sin(t * 0.7) * 0.006 * smoothstep(0.6, 1.1, p.y); p = mix(p, turnAbout(p, vec3(0.0, 1.07, 0.09), uLook.x * 0.8, uLook.y + 0.10 + 0.08 * sin(t * 0.6)), smoothstep(1.03, 1.12, p.y));'
  const species = { bend: stride, hair: [90, 60, 90], hairDepth: 0.0012, hairFar: 6, roughness: 0.62, rim: 0.5, sky: [0.1, 0.95, 0.1], eps: 0.006, shade: dye, head: 'uniform vec4 uExtra;' }, seated = { ...species, bend: sit }
  const COLOURS = [[0.72, 0.52, 0.12], [0.30, 0.06, 0.07], [0.05, 0.10, 0.20], [0.42, 0.34, 0.25], [0.04, 0.20, 0.19], [0.55, 0.20, 0.26], [0.16, 0.16, 0.18], [0.62, 0.60, 0.56]]
  const brolly = own(umbrella()), brollyM = COLOURS.map((c, i) => own(brollyMaterial(['#c8342a', '#e8b83a', '#2a4a8a', '#e8e4da', '#2f7a74', '#8a3a6a', '#1c1f28', '#d86a3a'][i], uTime))), stick = own(new THREE.MeshBasicMaterial({ color: 0x14100c }))
  const folk = []
  function person(kind, i, sp) {
    const light = new THREE.Color(0.3, 0.3, 0.3), a = spawnCreature(people, kind, sp, { uTime, light, phase: i * 1.7, scale: 0.95 + rnd(i, 4) * 0.09 })
    a.node.traverse((o) => { o.castShadow = o.receiveShadow = false; if (o.isMesh) o.layers.enable(0) })
    a.light = light
    a.state.extra.value.set(...COLOURS[Math.floor(rnd(i, 7) * COLOURS.length)], 0)
    group.add(a.node)
    folk.push(a)
    return a
  }
  // walkways: closed loops; gates: [x, z before the kerb, x, z once across, light that must be red for the cars]
  const walkways = [
    { pts: [[9.4, 31.5, 1], [9.4, 84, 1.2], [8.7, 84, 0.3], [8.7, 31.5, 1]], n: 3 }, { pts: [[-9.3, 30.5, 1], [-9.3, 84, 1.2], [-8.7, 84, 0.3], [-8.7, 30.5, 1]], n: 3 },
    { pts: [[-9, 27.4], [-9, 17.4], [-9, 11.6, 2], [-11, -4, 3], [-7.2, -13.4, 3], [7.2, -13.4, 3], [9.9, -4, 3], [8.6, 7.0, 2], [9.1, 17.4], [9.1, 27.4], [9.1, 31.8, 0.5], [-9, 31.8, 0.5]], n: 4, gates: [[-9, 27.0, -9, 18.0, 'cross'], [9.1, 18.0, 9.1, 27.0, 'cross'], [7.0, 31.8, -7.0, 31.8, 'avenue']] },
    { pts: [[-16.6, 6, 1], [-16.6, -13, 1], [-15.4, -13, 0.6], [-15.4, 6, 0.6]], n: 1 }, { pts: [[-12, 42.6, 0.4], [-31.8, 42.9, 0.4], [-31.8, 43.6, 0.3], [-12, 43.9, 0.4]], n: 2, from: 0.42 }, { pts: [[-38, 17.9, 0.4], [-11.5, 17.9, 0.4], [-11.5, 17.2, 0.3], [-24, 18.2, 0.3], [-38, 17.2, 0.3]], n: 1 }
  ]
  let id = 0
  for (const way of walkways) {
    const path = route(way.pts, true), gates = (way.gates || []).map(([ax, az, bx, bz, l]) => ({ from: path.near(ax, az), to: path.near(bx, bz), l }))
    for (let k = 0; k < way.n; k++, id++) {
      const a = person(['Coat', 'Hood', 'Jacket'][id % 3], id + 1, species), u = new THREE.Group(), top = new THREE.Mesh(brolly, brollyM[Math.floor(rnd(id, 9) * brollyM.length)]), rod = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.98, 6), stick)
      top.position.y = 0.92; rod.position.y = 0.43
      for (const m of [top, rod]) m.layers.enable(1)
      u.position.set(0.152, 1.18, 0.245)
      u.rotation.set(-0.10, 0, -0.05)
      u.add(top, rod)
      a.node.add(u)
      const s0 = path.length * ((way.from || 0) + (k + rnd(id, 2) * 0.6) / way.n), w = { x: 0, z: 0, road: false }
      loose.push(w)
      Object.assign(a, { path, gates, s: s0, v: 1, top: 1.05 + rnd(id, 3) * 0.35, w, o: { x: 0, z: 0, dx: 0, dz: 1 }, gait: 1, side: 0, step: id * 1.3, yaw: null, lit: 0, brolly: top })
    }
  }
  const diners = [[-1.7, 0], [0.3, 1], [2.1, 2]].map(([k, i]) => { const x = -32.8 - (k < 0 ? -1.3 : k < 1 ? 0.3 : 2.4), a = person('Diner', 40 + i, seated); a.node.position.set(x, 0, 44.75); a.node.rotation.y = 0; return a })
  { const a = person('Diner', 45, seated); a.node.position.set(-34.0, 0, 43.35); a.node.rotation.y = Math.PI; diners.push(a) }
  for (const a of diners) { const p = a.node.position; a.light.copy(sampleLight(p.x, 1, p.z, 1.8)); a.state.look.value.set(0, 0) }
  steps.push((t, dt) => {
    const p = phase(t), eye = camera.position
    for (const a of folk) {
      if (!a.path) { glance(a, camera, t, dt, { headY: 1.2, near: [1.4, 3.2], yawMax: 0.8 }); a.node.visible = a.node.position.distanceTo(eye) < 60; continue }
      a.path.at(a.s, a.o)
      let want = a.top; a.w.road = false
      for (const g of a.gates) {
        const span = ((g.to - g.from) % a.path.length + a.path.length) % a.path.length, on = ((a.s - g.from) % a.path.length + a.path.length) % a.path.length, before = a.path.length - on
        const open = g.l === 'cross' ? p > 15 && p < 21 : p < 3.5
        if (on < span) { a.w.road = true; want = a.top * 1.25 } else if (before < 1.0 && !open) want = 0
      }
      const dx = eye.x - a.o.x, dz = eye.z - a.o.z, f = dx * a.o.dx + dz * a.o.dz, l = Math.abs(dx * a.o.dz - dz * a.o.dx)
      // steps around the visitor, and waits only when that is not enough
      const cross_ = dx * a.o.dz - dz * a.o.dx, close = eye.y < 4 && f > -0.6 && f < 2.6 && l < 1.0
      a.side += ((close ? (cross_ > 0 ? -1 : 1) * (1.0 - l) : 0) - a.side) * Math.min(1, 2.6 * dt)
      if (eye.y < 4 && f > 0 && f < 0.75 && Math.abs(cross_ - a.side) < 0.5) want = 0
      for (const b of folk) { if (b === a || !b.path) continue; const bx = b.o.x - a.o.x, bz = b.o.z - a.o.z, q = bx * a.o.dx + bz * a.o.dz; if (q > 0 && q < 1.2 && Math.abs(bx * a.o.dz - bz * a.o.dx) < 0.5 && b.o.dx * a.o.dx + b.o.dz * a.o.dz > 0) want = Math.min(want, b.v * 0.9) }
      a.v += (want - a.v) * Math.min(1, 5 * dt)
      a.s += a.v * dt
      a.path.at(a.s, a.o)
      a.w.x = a.o.x += a.side * a.o.dz; a.w.z = a.o.z -= a.side * a.o.dx
      a.step += a.v * dt * 4.1
      a.gait += ((a.v > 0.15 ? 1 : 0) - a.gait) * Math.min(1, 6 * dt)
      a.state.gait.value = a.gait
      a.state.extra.value.w = a.step
      const yaw = Math.atan2(a.o.dx, a.o.dz)
      a.yaw = a.yaw === null ? yaw : a.yaw + Math.atan2(Math.sin(yaw - a.yaw), Math.cos(yaw - a.yaw)) * Math.min(1, 6 * dt)
      a.node.position.set(a.o.x, 0, a.o.z)
      a.node.rotation.y = a.yaw
      a.node.visible = Math.hypot(dx, dz) < 70 && eye.y < 40
      if (a.node.visible && t > a.lit) { a.lit = t + 0.25 + rnd(a.phase) * 0.1; a.want = sampleLight(a.o.x, 1.1, a.o.z, 2.2) }
      if (a.want) a.light.lerp(a.want, Math.min(1, 3 * dt))
      glance(a, camera, t, dt, { headY: 1.6, near: [1.6, 3.4], yawMax: 0.7 })
    }
  })
  for (const a of folk) if (a.brolly) { a.brolly.onBeforeRender = (r, s, c, g, m) => { m.uniforms.uLit.value.copy(a.light); m.uniformsNeedUpdate = true } }

  // ---------- cats ----------
  const TY = layout.terrace, pets = createAnimals(cats, [
    { name: 'CatSit', x: -21.9, y: 0.54, z: 45.08, ry: 2.6 }, { name: 'CatLoaf', x: -27.0, y: 0.54, z: 41.5, ry: 0.4 }, { name: 'CatWalk', x: -15.4, y: 0, z: 42.1, ry: 1.9 }, { name: 'CatSit', x: -38.6, y: 0, z: 44.6, ry: 2.2 },
    { name: 'CatLoaf', x: -30.8, y: TY + 1.09, z: 9.2, ry: 1.5 }, { name: 'CatSit', x: -30.8, y: TY + 1.09, z: 5.7, ry: 1.3 }, { name: 'CatSit', x: -20.2, y: TY, z: 9.4, ry: -1.9 }, { name: 'CatWalk', x: -26.6, y: TY, z: 3.4, ry: 0.7 }
  ], { sampleLight, uTime, camera })
  pets.group.traverse((o) => { o.castShadow = o.receiveShadow = false })
  group.add(pets.group)
  steps.push((t, dt) => pets.update(t, dt), () => tellTime(uClock))

  return { group, sized, people: folk, update(t, dt) { for (const f of steps) f(t, dt) }, dispose() { for (const o of owned) o.dispose?.() } }
}

// eight panels, scalloped edge
function umbrella(R = 0.56) {
  const P = [], N = [], U = [], I = [], seg = 48, rows = 7
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= seg; i++) {
    const v = j / rows, a = i / seg * TAU, rib = Math.abs(((i / seg * 8) % 1) - 0.5) * 2, r = R * Math.sin(v * 1.18) / Math.sin(1.18) * (1 - 0.055 * v * v * (1 - rib) ** 1.5), y = -0.30 * (1 - Math.cos(v * 1.18)) / (1 - Math.cos(1.18)) + 0.018 * v * (1 - rib)
    P.push(Math.cos(a) * r, y, Math.sin(a) * r); N.push(Math.cos(a) * v * 0.8, 1 - v * 0.45, Math.sin(a) * v * 0.8); U.push(i / seg, v)
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) { const a = j * (seg + 1) + i, b = a + seg + 1; I.push(a, a + 1, b, b, a + 1, b + 1) }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I)
  return g
}
const brollyMaterial = (color, uTime) => new THREE.ShaderMaterial({
  side: THREE.DoubleSide, uniforms: { uTime, uLit: { value: new THREE.Color() }, uC: { value: new THREE.Color(color) } },
  vertexShader: 'varying vec2 vUv; varying vec3 vN, vW; void main() { vUv = uv; vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
  fragmentShader: `uniform float uTime; uniform vec3 uLit, uC; varying vec2 vUv; varying vec3 vN, vW; ${HAZED}
    void main() { vec3 N = normalize(vN), V = normalize(cameraPosition - vW); float up = dot(N, V) > 0.0 ? 1.0 : 0.0, rib = abs(fract(vUv.x * 8.0 + 0.5) - 0.5) * 2.0, w = fwidth(vUv.x * 8.0) * 2.0 + 0.04; float line = smoothstep(w + 0.03, 0.03, rib); vec3 R = reflect(-V, N); float F = 0.04 + 0.5 * pow(1.0 - abs(dot(N, V)), 4.0);
      vec3 c = uC * uLit * (up > 0.5 ? 1.25 + 0.4 * N.y : 0.70) * (1.0 - 0.35 * line) * (0.92 + 0.08 * sin(vUv.x * 50.26)); float a = fract(vUv.x * 40.0), run = fract(vUv.y * 1.2 - uTime * 0.35 - floor(vUv.x * 40.0) * 0.37); c += uLit * up * (F * (0.5 + 0.8 * smoothstep(0.0, 0.8, R.y)) + 0.45 * smoothstep(0.12, 0.0, abs(a - 0.5)) * smoothstep(0.10, 0.0, run)); gl_FragColor = vec4(hazed(c, length(vW - cameraPosition)), 1.0); }`
})
