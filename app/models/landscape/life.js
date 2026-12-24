import * as THREE from 'three'
import { glance, spawnCreature } from '../kit/creature'
import { createTrail } from '../kit/particles'

// What moves around the lake: deer in the meadow, rabbits, squirrels, a duck family, two swans, a
// heron, butterflies, dragonflies, geese on their way south, and the steam launch on its round.

const f = (v) => v.toFixed(3)
const swing = (hip, z, amp, freq, lift) => `
  { float s = p.x > 0.0 ? 1.0 : -1.0, fr = p.z > 0.0 ? 1.0 : -1.0, leg = smoothstep(${f(hip)}, ${f(hip * 0.45)}, p.y) * smoothstep(${f(z * 0.35)}, ${f(z * 0.7)}, abs(p.z)) * step(abs(p.z), ${f(z * 2.0)});
    float ph = t * ${f(freq)} + (s * fr > 0.0 ? 0.0 : 3.14159); p = swingX(p, vec3(p.x, ${f(hip)}, fr * ${f(z)}), sin(ph) * ${f(amp)} * leg * uGait); p.y += leg * max(cos(ph), 0.0) * ${f(lift)} * uGait; }`
// long necks bend at the shoulder and again halfway up; uExtra.x lowers the head to the grass
const graze = (k) => /* glsl */ `
  { float s = dot(p.yz - vec2(${f(1.05 * k)}, ${f(0.38 * k)}), vec2(0.81, 0.586)) / ${f(0.58 * k)} * step(${f(0.10 * k)}, p.z), n1 = smoothstep(-0.05, 0.60, s), n2 = smoothstep(0.42, 0.98, s);
    p = mix(p, turnAbout(p, vec3(0.0, ${f(1.29 * k)}, ${f(0.55 * k)}), uLook.x * 0.65, uLook.y + uExtra.x * 0.72), n2); p = mix(p, turnAbout(p, vec3(0.0, ${f(1.05 * k)}, ${f(0.38 * k)}), uLook.x * 0.35, uExtra.x * 1.42), n1); }`
const breathe = (y0, y1) => `{ float b = smoothstep(${f(y0)}, ${f((y0 + y1) / 2)}, p.y) * smoothstep(${f(y1 * 1.1)}, ${f((y0 + y1) / 2)}, p.y); p.x *= 1.0 + 0.02 * sin(t * 1.9) * b; }`
const turn = (w, c, extra = '') => `{ float n = ${w}; p = mix(p, turnAbout(p, vec3(0.0, ${f(c[0])}, ${f(c[1])}), uLook.x, uLook.y${extra}), n); }`
const deerBend = (k) => swing(0.86 * k, 0.40 * k, 0.42, 4.6, 0.08 * k) + breathe(0.7 * k, 1.25 * k) + graze(k) + `p.x += smoothstep(${f(-0.58 * k)}, ${f(-0.68 * k)}, p.z) * sin(t * 9.0) * ${f(0.03 * k)} * step(0.86, sin(t * 0.8));`
const SPECIES = {
  Stag: { hair: [170, 52, 70], hairDepth: 0.005, hairFar: 13, rim: 0.9, eps: 0.006, bend: deerBend(1) },
  Doe: { hair: [190, 58, 80], hairDepth: 0.004, hairFar: 12, rim: 0.9, eps: 0.006, bend: deerBend(1) },
  Fawn: { hair: [260, 90, 130], hairDepth: 0.003, hairFar: 9, rim: 1.0, eps: 0.004, bend: deerBend(0.475) },
  Rabbit: { hair: [420, 200, 300], hairDepth: 0.002, hairFar: 6, rim: 1.1, eps: 0.002, bend: 'p.y *= 1.0 + uExtra.y * 0.16; p.z *= 1.0 + uExtra.y * 0.22;' + turn('smoothstep(0.05, 0.12, p.z) * smoothstep(0.13, 0.19, p.y)', [0.16, 0.08], ' + uExtra.x') + '{ float e = smoothstep(0.24, 0.34, p.y); p.x += (p.x > 0.0 ? 1.0 : -1.0) * e * 0.03 * max(sin(t * 1.3), 0.0); p.z -= e * 0.05 * uExtra.y; } p.z += smoothstep(0.17, 0.19, p.z) * sin(t * 16.0) * 0.0015;' },
  Squirrel: { hair: [520, 260, 420], hairDepth: 0.0018, hairFar: 5, rim: 1.4, eps: 0.0016, bend: turn('smoothstep(0.125, 0.150, p.y) * step(-0.05, p.z)', [0.13, 0.02]) + '{ float k = smoothstep(-0.05, -0.10, p.z) * smoothstep(0.03, 0.2, p.y); p.x += sin(t * 2.2) * 0.012 * k; p.z += (sin(t * 3.1) * 0.006 - 0.03 * max(sin(t * 0.9) * sin(t * 7.0), 0.0)) * k; } p.y += smoothstep(0.02, 0.0, abs(p.y - 0.108)) * step(0.045, p.z) * sin(t * 13.0) * 0.002;' },
  Drake: { hair: [240, 60, 70], hairDepth: 0.0010, hairFar: 5, roughness: 0.55, rim: 0.7, eps: 0.003, bend: turn('smoothstep(0.10, 0.19, p.y) * step(0.04, p.z)', [0.13, 0.13]) + 'p.x += smoothstep(-0.2, -0.3, p.z) * sin(t * 11.0) * 0.012 * step(0.9, sin(t * 0.6));' },
  Duckling: { hair: [500, 260, 300], hairDepth: 0.0014, hairFar: 3, rim: 1.4, eps: 0.0016, bend: turn('smoothstep(0.045, 0.075, p.y) * step(0.0, p.z)', [0.05, 0.035]) },
  Swan: { hair: [200, 60, 60], hairDepth: 0.0014, hairFar: 7, roughness: 0.6, rim: 1.0, eps: 0.004, bend: '{ float k = smoothstep(0.25, 0.85, p.y) * step(0.15, p.z); p.z += (sin(t * 0.5) * 0.05 + uExtra.x * 0.10) * k; p.y -= uExtra.x * 0.08 * k; }' + turn('smoothstep(0.62, 0.82, p.y)', [0.72, 0.33]) + 'p.x *= 1.0 + 0.03 * sin(t * 0.7) * smoothstep(0.15, 0.35, p.y) * step(p.z, 0.1);' },
  Heron: { hair: [220, 70, 70], hairDepth: 0.0010, hairFar: 6, rim: 0.7, eps: 0.003, bend: '{ float k = smoothstep(0.62, 0.94, p.y); p.z += uExtra.x * 0.16 * k; p.y -= uExtra.x * 0.10 * k; }' + turn('smoothstep(0.86, 0.94, p.y)', [0.91, 0.08], ' + uExtra.x * 0.4') }
}
SPECIES.Duck = SPECIES.Drake
const _p = new THREE.Vector3(), _q = new THREE.Vector3()
const closed = (pts) => { const c = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'centripetal'); return { at: (s, o) => c.getPointAt(((s % 1) + 1) % 1, o), length: c.getLength() } }

export function createLife(gltf, { sampleLight, uTime, camera, ground, layout, node, anchors, sow, wakes }) {
  const group = new THREE.Group(), pets = [], steps = [], solids = [], sized = [], owned = [], clear = [] // clear: no tall plants there
  const h1 = (i, k = 1) => { const s = Math.sin(i * 127.1 * k + k * 311.7) * 43758.5453; return s - Math.floor(s) }, ease = THREE.MathUtils.smoothstep
  const spawn = (name, opt, still = true) => { const a = spawnCreature(gltf, name, SPECIES[name], { uTime, ...opt }); if (!still) a.node.traverse((o) => { o.castShadow = false }); group.add(a.node); return a }
  const blobGeo = new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2), blobMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, vertexShader: 'varying vec2 vQ; void main() { vQ = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec2 vQ; void main() { float a = 1.0 - length(vQ); gl_FragColor = vec4(0.012, 0.014, 0.004, a * a * 0.6); }' })
  owned.push(blobGeo, blobMat)
  const blob = (w, l) => { const m = new THREE.Mesh(blobGeo, blobMat); m.scale.set(w, 1, l); m.layers.set(1); m.renderOrder = 1; group.add(m); return m }
  const slope = (x, z, ry, e = 0.35) => Math.atan2(ground.height(x - Math.sin(ry) * e, z - Math.cos(ry) * e) - ground.height(x + Math.sin(ry) * e, z + Math.cos(ry) * e), 2 * e) * 0.8
  const seat = (a, x, z, ry, dy = 0) => { a.node.position.set(x, ground.height(x, z) + dy, z); a.node.rotation.set(slope(x, z, ry), ry, 0, 'YXZ'); return a }
  const open = (x, z, r) => { for (let i = 0; i < 90; i++) { const a = i * 2.4, d = Math.sqrt(i) * 0.42, u = x + Math.cos(a) * d, v = z + Math.sin(a) * d; if (ground.height(u, v) > 0.25 && [...layout.solid, ...layout.rocks, ...solids].every((k) => Math.hypot(k[0] - u, k[1] - v) > r + k[2])) return [u, v] } return [x, z] }
  const facing = (d, want, k) => d + Math.atan2(Math.sin(want - d), Math.cos(want - d)) * k

  // ---------- deer at the edge of the trees: heads down until somebody comes close ----------
  const deer = (name, x, z, ry, i, scale = 1) => {
    const [u, v] = open(x, z, 0.7), k = name === 'Fawn' ? 0.475 : 1, a = seat(spawn(name, { light: sampleLight(u, ground.height(u, v) + 1, v, 2.5), phase: i * 2.3 + 0.4, scale }), u, v, ry, -0.02)
    let down = h1(i) < 0.6 ? 1 : 0, until = 3 + h1(i, 2) * 9
    pets.push([a, { headY: 1.6 * k * scale, yawMax: 0.9, near: [4, 10], pitch: [-0.25, 0.35] }]); solids.push([u, v, 0.55 * (k < 1 ? 0.6 : 1)])
    steps.push((t, dt) => {
      const close = Math.hypot(camera.position.x - u, camera.position.z - v) < 5.5
      if ((until -= dt * (close && down ? 5 : 1)) < 0) { down = down || close ? 0 : 1; until = down ? 7 + Math.random() * 12 : 4 + Math.random() * 7 }
      const e = a.state.extra.value; e.x += ((down ? 1 + Math.sin(t * 2.6 + i) * 0.03 : 0) - e.x) * Math.min(1, dt * 1.5)
    })
  }
  deer('Stag', -9.6, 9.8, 2.2, 0, 1.04); deer('Doe', -12.8, 13.2, 0.7, 1); deer('Doe', -7.2, 15.0, -2.4, 2, 0.95); deer('Fawn', -10.6, 14.4, 1.5, 3)
  deer('Doe', 18.4, 12.2, -1.0, 4, 0.97); deer('Fawn', 17.0, 13.0, -2.2, 5, 1.05)

  const wander = (a, path, speed, w, l, o = {}) => {
    if (o.lane) for (let i = 0; i < 40; i++) { path.at(i / 40, _p); clear.push([_p.x, _p.z, o.lane]) }
    const shade = blob(w, l); let s = o.start || 0, heading = null
    steps.push((t, dt) => {
      const rest = o.rests ? o.rests(t) : 0, go = 1 - rest; s = (s + speed * go * dt / path.length) % 1
      path.at(s, _p); path.at(s + 0.004, _q); const y = ground.height(_p.x, _p.z), dir = Math.atan2(_q.x - _p.x, _q.z - _p.z)
      heading = heading === null ? dir : facing(heading, dir, Math.min(1, dt * 5))
      a.node.position.set(_p.x, y - 0.01, _p.z); a.node.rotation.set(slope(_p.x, _p.z, heading, l), heading, 0, 'YXZ'); shade.position.set(_p.x, y + 0.02, _p.z); shade.rotation.copy(a.node.rotation)
      a.state.gait.value += (go - a.state.gait.value) * Math.min(1, dt * 6); if (o.pose) o.pose(a, t, rest, dt)
    })
  }
  const pause = (rate, from, off = 0) => (t) => { const c = (t * rate + off) % 1; return ease(c, from, from + 0.03) * (1 - ease(c, 0.96, 0.99)) }
  wander(spawn('Doe', { light: sampleLight(-24, ground.height(-24, 14) + 1.2, 14, 6), phase: 7, scale: 0.98 }, false), closed([[-20, 6], [-26, 9.6], [-29, 16], [-24, 21], [-18.6, 22.6], [-14.6, 19.8], [-17.6, 14.6], [-16.4, 8.6]].map(([x, z]) => open(x, z, 0.8))), 0.85, 0.45, 0.95, { rests: pause(0.03, 0.62), pose(a, t, rest, dt) { const e = a.state.extra.value; e.x += (rest * (0.9 + 0.05 * Math.sin(t * 2)) - e.x) * Math.min(1, dt * 1.5) } })

  // ---------- rabbits: some nibble, two hop from tuft to tuft ----------
  const rabbit = (x, z, ry, i) => { const [u, v] = open(x, z, 0.25); clear.push([u, v, 0.9]); const a = seat(spawn('Rabbit', { light: sampleLight(u, ground.height(u, v) + 0.3, v, 1.6), phase: i * 1.7, scale: 1.05 + h1(i) * 0.15 }), u, v, ry); pets.push([a, { headY: 0.25, yawMax: 0.8, near: [2.5, 6], pitch: [-0.4, 0.25] }]); steps.push((t, dt) => { const e = a.state.extra.value; e.x += ((Math.sin(t * 0.33 + i * 2) > 0.1 ? 0.42 + Math.sin(t * 9) * 0.03 : -0.05) - e.x) * Math.min(1, dt * 3) }) }
  rabbit(5.6, 8.8, 2.4, 0); rabbit(6.4, 9.6, -1.2, 1); rabbit(-3.4, 8.2, 0.9, 2); rabbit(20.6, 6.4, -2.3, 3)
  const hopper = (pts, i) => wander(spawn('Rabbit', { light: sampleLight(pts[0][0], ground.height(...pts[0]) + 0.3, pts[0][1], 4), phase: i * 2.1, scale: 1.12 }, false), closed(pts.map(([x, z]) => open(x, z, 0.3))), 1.5, 0.12, 0.22, { lane: 0.45, start: h1(i), rests: pause(0.085, 0.42, h1(i, 3)), pose(a, t, rest) { const h = Math.abs(Math.sin(t * 5.6 + i)) * (1 - rest); a.node.position.y += h * 0.15; a.node.rotation.x += Math.cos(t * 11.2 + i * 2) * 0.16 * (1 - rest); a.state.extra.value.set(rest * 0.3, h, 0, 0) } })
  hopper([[7.4, 6.6], [10.6, 6.2], [12.4, 5.2], [11.8, 9.2], [8.4, 12.6], [5.8, 12.4]], 0); hopper([[-3.2, 3.6], [-7.6, 3.6], [-9.6, 2.2], [-9.4, 6.0], [-4.6, 7.6]], 1)

  // ---------- squirrels on the fallen logs and on the picnic side ----------
  const squirrel = (x, y, z, ry, i) => { const a = spawn('Squirrel', { light: sampleLight(x, y + 0.15, z, 1.2), phase: i * 2.6, scale: 1.25 }); a.node.position.set(x, y, z); a.node.rotation.y = ry; pets.push([a, { headY: 0.18, yawMax: 1.0, near: [2, 5], pitch: [-0.4, 0.2] }]) }
  const mossAt = anchors.filter((k) => k[0] === 'moss'), m0 = mossAt[4], m1 = mossAt[13]
  if (m0) squirrel(m0[1][0], m0[1][1] + 0.015, m0[1][2], 0.6, 0)
  if (m1) squirrel(m1[1][0], m1[1][1] + 0.015, m1[1][2], -1.4, 1)
  clear.push([layout.swing[0] - 2.2, layout.swing[1] + 1.7, 0.7])
  squirrel(layout.swing[0] - 2.2, ground.height(layout.swing[0] - 2.2, layout.swing[1] + 1.7) - 0.005, layout.swing[1] + 1.7, 0.9, 2)

  // ---------- water birds: light and reflections come with them ----------
  const lakeLight = sampleLight(3, 0.9, -14, 3), float = (name, scale, phase, light = lakeLight) => { const a = spawnCreature(gltf, name, SPECIES[name], { uTime, light: light.clone(), phase, scale, layer: 0 }); a.node.traverse((o) => { o.castShadow = false }); group.add(a.node); return a }
  const swim = (a, path, speed, start, wake, size, o = {}) => {
    let heading = null
    const me = { s: start }; steps.push((t, dt) => {
      const go = o.rests ? 1 - o.rests(t) * 0.85 : 1; me.s = (me.s + speed * go * dt / path.length) % 1; path.at(me.s, _p); path.at(me.s + 0.004, _q)
      const dir = Math.atan2(_q.x - _p.x, _q.z - _p.z); heading = heading === null ? dir : facing(heading, dir, Math.min(1, dt * 3))
      const side = o.side || 0, x = _p.x + Math.cos(heading) * side, z = _p.z - Math.sin(heading) * side
      a.node.position.set(x, Math.sin(t * 1.5 + start * 40) * 0.008, z); a.node.rotation.set(Math.sin(t * 1.2 + start * 31) * 0.02, heading, Math.sin(t * 1.7 + start * 20) * 0.03, 'YXZ')
      if (o.pose) o.pose(a, t, dt); if (wake >= 0) wakes[wake].set(x, z, heading, size * (0.4 + 0.6 * go))
    }); return me
  }
  const pond = closed([[8.6, -11.2], [13.2, -12.4], [16.4, -16.2], [13.6, -20.6], [8.8, -19.4], [6.8, -15.0]])
  swim(float('Duck', 1.08, 0.3), pond, 0.36, 0.02, 1, 0.16); for (let i = 0; i < 6; i++) swim(float('Duckling', 1.15 + h1(i) * 0.15, i * 1.3), pond, 0.36, 0.02 - (0.62 + i * 0.27) / pond.length + 1, -1, 0, { side: Math.sin(i * 2.4) * 0.09, pose(a, t) { a.node.rotation.z += Math.sin(t * 7 + i) * 0.05 } })
  // the drake keeps his own round and now and then stands on his head
  const drake = closed([[-1.4, -11.6], [-5.2, -13.8], [-6.6, -18.6], [-3.4, -22.0], [0.6, -19.6], [0.4, -14.2]])
  const dabble = (t) => { const c = (t * 0.055 + 0.3) % 1; return ease(c, 0.70, 0.735) * (1 - ease(c, 0.90, 0.935)) }
  swim(float('Drake', 1.12, 2.2), drake, 0.30, 0.4, 2, 0.16, { rests: dabble, pose(a, t) { const k = dabble(t); a.node.rotation.x += k * (1.45 + Math.sin(t * 5) * 0.06); a.node.position.y -= k * 0.02 } }); swim(float('Drake', 1.1, 4.0), pond, 0.36, 0.55, -1, 0)
  const swans = closed([[21.6, -19.4], [27.6, -19.0], [31.6, -23.6], [28.0, -30.0], [20.6, -30.4], [15.8, -25.6]])
  swim(float('Swan', 1.0, 0), swans, 0.30, 0.02, 3, 0.36, { pose(a, t) { a.state.extra.value.x = 0.4 + 0.4 * Math.sin(t * 0.21); a.state.look.value.set(Math.sin(t * 0.37) * 0.5, Math.sin(t * 0.29) * 0.14) } })
  swim(float('Swan', 0.92, 2.4), swans, 0.30, 0.98, 4, 0.34, { side: 0.7, pose(a, t) { a.state.extra.value.x = 0.4 + 0.4 * Math.sin(t * 0.24 + 2); a.state.look.value.set(Math.sin(t * 0.31 + 1) * 0.6, Math.sin(t * 0.27) * 0.14) } })
  // the heron stands knee-deep and waits
  const wade = (x, z, dx, dz) => { for (let i = 0; i < 80; i++) { const h = ground.height(x, z); if (h < -0.14) return [x, z, h]; x += dx * 0.1; z += dz * 0.1 } return [x, z, -0.14] }
  const [hx, hz, hy] = wade(-13.0, -7.6, 0.1, -1), heron = float('Heron', 1.06, 1.2, sampleLight(hx, 0.6, hz, 2)); heron.node.position.set(hx, hy - 0.02, hz); heron.node.rotation.y = 1.9
  pets.push([heron, { headY: 0.9, yawMax: 1.1, near: [5, 11], pitch: [-0.2, 0.3] }]); steps.push((t) => { const c = (t * 0.05) % 1; heron.state.extra.value.x = ease(c, 0.5, 0.62) * (1 - ease(c, 0.90, 0.93)) * 1.0 }); solids.push([hx, hz, 0.4])

  // ---------- steam launch: waits at the pier, then a round of the lake ----------
  const boat = node('Launch'), flag = node('Flag'), [dx, dz] = layout.dock, route = closed([[dx, dz], [dx + 9, dz - 0.6], [dx + 18, dz - 5.5], [dx + 20, dz - 14], [dx + 11, dz - 20.5], [dx - 4, dz - 21.5], [dx - 15, dz - 19.5], [dx - 15.5, dz - 11.5], [dx - 9.5, dz - 3.4]]), flagOff = _p.copy(flag.position).sub(boat.position).applyAxisAngle(new THREE.Vector3(0, 1, 0), -boat.rotation.y).clone()
  boat.traverse((o) => { o.castShadow = false; o.layers.set(0) }); flag.traverse((o) => { o.castShadow = false; o.layers.set(0) }); boat.rotation.order = 'YXZ'
  const smoke = createTrail({ count: 64, life: 8, size: [0.28, 2.3], rise: 0.40, wind: [-0.34, 0, 0.16], color: [0.60, 0.52, 0.48], opacity: 0.30 }); sized.push(smoke); owned.push(smoke); group.add(smoke.points)
  const STAY = 15, TOP = 2.3, RAMP = 9, L = route.length, cruise = (L - TOP * RAMP) / TOP, ROUND = STAY + cruise + 2 * RAMP
  const along = (u) => { if (u < 0) return 0; if (u < RAMP) return TOP * u * u / (2 * RAMP); if (u < RAMP + cruise) return TOP * (u - RAMP / 2); const v = ROUND - STAY - u; return L - TOP * v * v / (2 * RAMP) }
  let yaw = null
  steps.push((t, dt) => {
    const u = (t + 6) % ROUND - STAY, s = along(u) / L, v = u < 0 ? 0 : Math.min(1, u / RAMP, (ROUND - STAY - u) / RAMP); route.at(s, _p); route.at(s + 0.006, _q)
    const dir = Math.atan2(_q.x - _p.x, _q.z - _p.z); yaw = yaw === null ? dir : facing(yaw, dir, Math.min(1, dt * 1.6)); const lean = Math.atan2(Math.sin(dir - yaw), Math.cos(dir - yaw))
    boat.position.set(_p.x, Math.sin(t * 0.9) * 0.018, _p.z); boat.rotation.set(-0.012 * v + Math.sin(t * 0.8) * 0.006, yaw, Math.sin(t * 0.67) * 0.012 - lean * 0.25)
    flag.position.copy(flagOff).applyEuler(boat.rotation).add(boat.position); flag.rotation.set(0, yaw, 0)
    wakes[0].set(_p.x, _p.z, yaw, 1 * v); const c = Math.cos(yaw), k = Math.sin(yaw); smoke.emit(_p.x + k * 0.95, 3.15, _p.z + c * 0.95, t); smoke.update(t)
  })

  // ---------- butterflies over the flowers, dragonflies over the reeds: wings beat in the shader ----------
  const fly = createFliers(uTime, sow, ground); group.add(...fly.meshes); owned.push(fly)
  const geese = createGeese(uTime); group.add(geese); owned.push(geese.geometry, geese.material)

  // weathervane and the swing under the oak
  const vane = node('Vane'), seatRope = node('Swing')
  steps.push((t) => { vane.rotation.y = 0.7 + Math.sin(t * 0.31) * 0.35 + Math.sin(t * 0.83) * 0.12; seatRope.rotation.x = Math.sin(t * 1.05) * 0.06; seatRope.rotation.z = Math.sin(t * 0.8) * 0.025 })
  seatRope.traverse((o) => { o.castShadow = false })

  return {
    group, solids, sized, clear,
    dispose() { for (const o of owned) o.dispose() },
    update(t, dt) { for (const s of steps) s(t, dt); for (const [a, o] of pets) glance(a, camera, t, dt, o) }
  }
}

function wingTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d')
  // left half: a butterfly wing pair (white, tinted per insect); right half: dragonfly wings
  g.fillStyle = '#17110c'; g.beginPath(); g.moveTo(4, 66); g.bezierCurveTo(30, 2, 108, -6, 122, 22); g.bezierCurveTo(118, 60, 70, 74, 4, 66); g.fill(); g.beginPath(); g.moveTo(4, 66); g.bezierCurveTo(50, 62, 104, 84, 88, 114); g.bezierCurveTo(60, 132, 20, 108, 4, 66); g.fill()
  g.fillStyle = '#fff'; g.beginPath(); g.moveTo(10, 62); g.bezierCurveTo(34, 12, 94, 4, 108, 24); g.bezierCurveTo(102, 52, 64, 66, 10, 62); g.fill(); g.beginPath(); g.moveTo(10, 70); g.bezierCurveTo(48, 68, 92, 86, 78, 108); g.bezierCurveTo(56, 120, 26, 102, 10, 70); g.fill()
  g.strokeStyle = 'rgba(20,14,8,.7)'; g.lineWidth = 2; for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(8, 65); g.lineTo(60 + i * 10, 12 + i * 10); g.stroke(); g.beginPath(); g.moveTo(8, 67); g.lineTo(86 - i * 12, 84 + i * 6); g.stroke() }
  g.fillStyle = '#fff'; for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(112 - (i % 5) * 2, 18 + i * 4, 1.6, 0, 7); g.fill() }
  g.fillStyle = 'rgba(214,232,236,.42)'; for (const [y, a] of [[44, -0.10], [82, 0.12]]) { g.save(); g.translate(132, y); g.rotate(a); g.beginPath(); g.ellipse(58, 0, 58, 12, 0, 0, 7); g.fill(); g.strokeStyle = 'rgba(40,46,44,.55)'; g.lineWidth = 1; for (let k = 0; k < 13; k++) { g.beginPath(); g.moveTo(8 + k * 8, -9); g.lineTo(12 + k * 8, 9); g.stroke() } g.fillStyle = '#2a1c12'; g.fillRect(100, -11, 9, 4); g.fillStyle = 'rgba(214,232,236,.42)'; g.restore() }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t
}
function createFliers(uTime, sow, ground) {
  const map = wingTexture(), flowers = sow.filter((k) => k[2] >= 2 && k[2] <= 4), reeds = sow.filter((k) => k[2] === 6 || k[2] === 7 || k[2] === 8), meshes = [], r = (i, k) => { const s = Math.sin(i * 91.7 + k * 37.3) * 43758.5453; return s - Math.floor(s) }
  const make = (n, spots, size, u0, colours, speed, high, flap) => {
    if (!spots.length) return
    // two wing quads and a thin body; x = side, so the vertex shader can fold them
    const g = new THREE.BufferGeometry(), P = [], U = [], I = []
    for (const s of [-1, 1]) { const b = P.length / 3; P.push(0, 0, 0.5, s, 0, 0.5, 0, 0, -0.5, s, 0, -0.5); U.push(u0, 1, u0 + 0.5, 1, u0, 0, u0 + 0.5, 0); I.push(b, b + 1, b + 2, b + 1, b + 3, b + 2) }
    { const b = P.length / 3, l = u0 ? 1.5 : 0.62; for (const [x, z] of [[-0.035, l * 0.42], [0.035, l * 0.42], [-0.02, -l * 0.58], [0.02, -l * 0.58]]) { P.push(x, 0.02, z); U.push(-1, 0) } I.push(b, b + 1, b + 2, b + 1, b + 3, b + 2) }
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I)
    const m = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({
      transparent: true, side: THREE.DoubleSide, uniforms: { uTime, tMap: { value: map } },
      vertexShader: /* glsl */ `attribute vec4 aBase; attribute vec3 aTint; uniform float uTime; varying vec2 vUv; varying vec3 vC; varying float vL;
        vec3 way(float t) { float a = aBase.w * 6.2832; return vec3(sin(t * 0.71 + a) * 1.3 + sin(t * 1.93 + a * 3.0) * 0.35, ${high.toFixed(2)} * (0.62 + 0.30 * sin(t * 1.13 + a * 2.0)) + 0.06 * sin(t * 6.0 + a), cos(t * 0.57 + a * 2.0) * 1.3 + cos(t * 1.61 + a) * 0.35); }
        void main() { vUv = uv; vC = aTint; float t = uTime * ${speed.toFixed(2)} * (0.8 + 0.4 * aBase.w) + aBase.w * 40.0; vec3 c = way(t), n = way(t + 0.05) - c; float yaw = atan(n.x, n.z), beat = ${flap};
          vec3 p = position; float w = step(0.06, abs(p.x)); p = vec3(p.x * cos(beat * w), p.y + abs(p.x) * sin(beat) * w, p.z) * ${size.toFixed(3)}; float s = sin(yaw), k = cos(yaw); p = vec3(p.x * k + p.z * s, p.y, -p.x * s + p.z * k);
          vL = 0.75 + 0.35 * sin(beat); gl_Position = projectionMatrix * viewMatrix * vec4(aBase.xyz + c + p, 1.0); }`,
      fragmentShader: 'uniform sampler2D tMap; varying vec2 vUv; varying vec3 vC; varying float vL; void main() { vec4 c = vUv.x < -0.5 ? vec4(0.03, 0.025, 0.02, 1.0) : texture2D(tMap, vUv); if (c.a < 0.12) discard; gl_FragColor = vec4(c.rgb * vC * vL, c.a); }'
    }), n)
    const B = new Float32Array(n * 4), T = new Float32Array(n * 3), col = new THREE.Color()
    for (let i = 0; i < n; i++) { const k = spots[Math.floor(r(i, 1) * spots.length)]; B.set([k[0], Math.max(0, ground.height(k[0], k[1])) + 0.12, k[1], r(i, 2)], i * 4); col.set(colours[i % colours.length]).multiplyScalar(1.5); T.set([col.r, col.g, col.b], i * 3) }
    g.setAttribute('aBase', new THREE.InstancedBufferAttribute(B, 4)); g.setAttribute('aTint', new THREE.InstancedBufferAttribute(T, 3)); m.frustumCulled = false; m.layers.set(1); m.renderOrder = 6; meshes.push(m)
  }
  make(26, flowers, 0.055, 0, ['#ffb347', '#fff4d0', '#ff7a3c', '#9fc4ff', '#ffe066'], 1.0, 0.95, '0.35 + 0.95 * sin(uTime * (17.0 + aBase.w * 8.0) + aBase.w * 30.0) * smoothstep(-0.7, 0.1, sin(uTime * 0.9 + aBase.w * 50.0))')
  make(14, reeds, 0.062, 0.5, ['#8fe3ff', '#b8ffb0', '#ffb3a0'], 1.8, 1.15, '0.22 * sin(uTime * 95.0 + aBase.w * 30.0)')
  return { meshes, dispose() { map.dispose() } }
}

// a wedge of geese crossing the sky every few minutes
function createGeese(uTime) {
  const N = 13, g = new THREE.BufferGeometry(), P = [], W = [], K = []
  for (let i = 0; i < N; i++) {
    const side = i % 2 ? 1 : -1, rank = Math.ceil(i / 2), x = side * rank * 2.1, z = -rank * 2.4 + Math.sin(i * 3.7) * 0.4
    const tri = (a, b, c) => { for (const v of [a, b, c]) { P.push(x, 0, z); W.push(...v); K.push(i * 0.37) } }
    tri([0.07, 0, -0.3], [-0.07, 0, -0.3], [0, 0, 0.95]); tri([0.10, 0.02, 0.1], [-0.10, 0.02, 0.1], [0, 0, -0.55])
    for (const s of [-1, 1]) { tri([s * 0.06, 0, 0.18], [s * 0.06, 0, -0.16], [s * 0.72, 0, 0.10]); tri([s * 0.72, 0, 0.10], [s * 0.06, 0, -0.16], [s * 0.70, 0, -0.14]); tri([s * 0.72, 0, 0.10], [s * 0.70, 0, -0.14], [s * 1.25, 0, -0.16]) }
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aWing', new THREE.Float32BufferAttribute(W, 3)); g.setAttribute('aKey', new THREE.Float32BufferAttribute(K, 1))
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { uTime },
    vertexShader: /* glsl */ `attribute vec3 aWing; attribute float aKey; uniform float uTime; varying float vY;
      void main() { float s = fract(uTime / 130.0 + 0.35), a = 0.42; vec3 o = position + vec3(sin(uTime * 0.5 + aKey * 9.0) * 0.3, sin(uTime * 0.4 + aKey * 5.0) * 0.3, 0.0), w = aWing; float out_ = abs(w.x), beat = sin(uTime * 7.0 + aKey * 6.0);
        w.y += out_ * beat * 0.42 + max(out_ - 0.7, 0.0) * sin(uTime * 7.0 + aKey * 6.0 - 0.9) * 0.5; vec3 p = (o + w) * 1.3; p = vec3(p.x * cos(a) + p.z * sin(a), p.y, -p.x * sin(a) + p.z * cos(a));
        p += vec3(-70.0, 34.0, -210.0) + vec3(sin(a), 0.02, cos(a)) * (s * 520.0 - 200.0); vY = w.y; vec4 q = projectionMatrix * viewMatrix * vec4(p, 1.0); gl_Position = q; }`,
    fragmentShader: 'varying float vY; void main() { gl_FragColor = vec4(mix(vec3(0.05, 0.045, 0.05), vec3(0.30, 0.20, 0.14), clamp(vY * 1.5 + 0.3, 0.0, 1.0)), 1.0); }'
  }))
  m.frustumCulled = false; m.layers.set(0)
  return m
}
