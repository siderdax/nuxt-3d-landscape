import * as THREE from 'three'
import { glance, spawnCreature } from '../kit/creature'
import { createPuffs, createSplash } from '../kit/particles'

// Animals of the fjord (scripts/blender/build_arctic_animals.py): a reindeer herd, sled dogs, an
// arctic fox, ringed seals, a snowy owl and three orcas that come up between the floes.

// legs swing from the hip in diagonal pairs; hip: height, z: where the pairs stand
const stride = (hip, z, amp, freq, lift) => `
  { float s = p.x > 0.0 ? 1.0 : -1.0, fr = p.z > 0.0 ? 1.0 : -1.0, leg = smoothstep(${hip.toFixed(3)}, ${(hip * 0.45).toFixed(3)}, p.y) * smoothstep(${(z * 0.35).toFixed(3)}, ${(z * 0.7).toFixed(3)}, abs(p.z)) * step(abs(p.z), ${(z * 2.0).toFixed(3)});
    float ph = t * ${freq.toFixed(2)} + (s * fr > 0.0 ? 0.0 : 3.14159); p = swingX(p, vec3(p.x, ${hip.toFixed(3)}, fr * ${z.toFixed(3)}), sin(ph) * ${amp.toFixed(3)} * leg * uGait); p.y += leg * max(cos(ph), 0.0) * ${lift.toFixed(3)} * uGait; }`
const breathe = (y0, y1) => `{ float b = smoothstep(${y0.toFixed(2)}, ${((y0 + y1) / 2).toFixed(2)}, p.y) * smoothstep(${(y1 * 1.1).toFixed(2)}, ${((y0 + y1) / 2).toFixed(2)}, p.y); p.x *= 1.0 + 0.022 * sin(t * 1.9) * b; }`
const headTurn = (w, c, extra = '') => `{ float n = ${w}; p = mix(p, turnAbout(p, vec3(0.0, ${c[0].toFixed(3)}, ${c[1].toFixed(3)}), uLook.x, uLook.y${extra}), n); }`

const SPECIES = {
  Reindeer: { hair: [150, 46, 60], hairDepth: 0.006, hairFar: 14, rim: 0.9, eps: 0.006, bend: stride(0.80, 0.42, 0.40, 4.2, 0.07) + breathe(0.6, 1.2) + headTurn('smoothstep(0.40, 0.72, p.z + max(p.y - 1.25, 0.0) * 1.2) * smoothstep(0.62, 0.90, p.y)', [0.98, 0.42], ' + uExtra.x * 1.12') + 'p.x += smoothstep(-0.60, -0.70, p.z) * sin(t * 5.0) * 0.02 * step(0.9, sin(t * 0.7));' },
  Fox: { hair: [340, 120, 220], hairDepth: 0.0035, hairFar: 8, rim: 1.1, eps: 0.003, bend: stride(0.21, 0.15, 0.62, 10.5, 0.035) + 'p.y += 0.012 * sin(t * 21.0) * uGait;' + headTurn('smoothstep(0.16, 0.25, p.z) * smoothstep(0.26, 0.34, p.y)', [0.33, 0.17], ' + uExtra.x') + '{ float k = smoothstep(-0.26, -0.62, p.z); p.x += sin(t * 2.3) * 0.05 * k; p.y += 0.07 * k * uGait + sin(t * 1.7) * 0.01 * k; }' },
  Husky: { hair: [280, 100, 190], hairDepth: 0.0038, hairFar: 9, rim: 0.9, eps: 0.004, bend: breathe(0.3, 0.6) + headTurn('smoothstep(0.20, 0.33, p.z) * smoothstep(0.52, 0.64, p.y)', [0.60, 0.24]) + '{ float k = smoothstep(-0.28, -0.42, p.z) * smoothstep(0.46, 0.62, p.y); p.x += sin(t * 9.0) * 0.07 * k * (0.35 + 0.65 * uExtra.x); }' },
  HuskySit: { hair: [280, 100, 190], hairDepth: 0.0038, hairFar: 9, rim: 0.9, eps: 0.004, bend: breathe(0.2, 0.6) + headTurn('smoothstep(0.56, 0.68, p.y)', [0.62, 0.10]) + '{ float k = smoothstep(-0.24, -0.52, p.z) * smoothstep(0.30, 0.18, p.y); p.x += sin(t * 8.0) * 0.09 * k * (0.25 + 0.75 * uExtra.x); }' },
  Seal: { hair: [240, 60, 90], hairDepth: 0.0015, hairFar: 6, roughness: 0.5, rim: 0.5, wet: true, eps: 0.005, bend: 'p.y += uExtra.x * p.z * p.z * 0.30; p.x *= 1.0 + 0.02 * sin(t * 1.3) * smoothstep(0.5, 0.0, abs(p.z));' + headTurn('smoothstep(0.34, 0.54, p.z) * smoothstep(0.18, 0.34, p.y)', [0.30, 0.36]) + 'p.x += sin(t * 1.1) * 0.05 * smoothstep(-0.62, -0.95, p.z);' },
  Pup: { hair: [300, 120, 200], hairDepth: 0.004, hairFar: 8, rim: 1.2, eps: 0.004, bend: 'p.x *= 1.0 + 0.025 * sin(t * 2.1) * smoothstep(0.4, 0.0, abs(p.z));' + headTurn('smoothstep(0.18, 0.32, p.z) * smoothstep(0.10, 0.22, p.y)', [0.20, 0.20]) + 'p.x += sin(t * 1.6) * 0.04 * smoothstep(-0.36, -0.54, p.z);' },
  Owl: { hair: [200, 90, 180], hairDepth: 0.002, hairFar: 5, rim: 0.9, eps: 0.004, bend: headTurn('smoothstep(0.40, 0.455, p.y)', [0.42, 0.0]) + 'p.xz *= 1.0 + 0.014 * sin(t * 1.4) * smoothstep(0.08, 0.2, p.y) * smoothstep(0.42, 0.3, p.y);' },
  Orca: { hair: null, roughness: 0.16, wet: true, rim: 0.35, eps: 0.012, bend: '{ float k = smoothstep(0.6, -2.8, p.z); p.y += sin(t * 2.6 + p.z * 0.9) * 0.34 * k * k * uGait; p.y -= uExtra.x * p.z * p.z * 0.07; }' }
}
const _p = new THREE.Vector3(), _q = new THREE.Vector3()

export function createLife(gltf, { sampleLight, uTime, camera, ground, layout, node, anchors, rings, waterY = 0 }) {
  const group = new THREE.Group(), pets = [], steps = [], solids = []
  const h1 = (i, k = 1) => { const s = Math.sin(i * 127.1 * k + k * 311.7) * 43758.5453; return s - Math.floor(s) }
  const spawn = (name, opt, still = true) => { const a = spawnCreature(gltf, name, SPECIES[name], { uTime, ...opt }); if (!still) a.node.traverse((o) => { o.castShadow = false }); group.add(a.node); return a } // the shadow map is drawn once: whatever walks gets a soft blob instead
  const blobGeo = new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2), blobMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, vertexShader: 'varying vec2 vQ; void main() { vQ = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec2 vQ; void main() { float a = 1.0 - length(vQ); gl_FragColor = vec4(0.004, 0.010, 0.018, a * a * 0.62); }' })
  const blob = (w, l) => { const m = new THREE.Mesh(blobGeo, blobMat); m.scale.set(w, 1, l); m.layers.set(1); m.renderOrder = 1; group.add(m); return m }
  const seat = (a, x, z, ry, dy = 0) => { const y = ground.height(x, z), e = 0.35, c = Math.cos(ry), s = Math.sin(ry); a.node.position.set(x, y + dy, z); a.node.rotation.set(Math.atan2(ground.height(x - s * e, z - c * e) - ground.height(x + s * e, z + c * e), 2 * e) * 0.8, ry, 0, 'YXZ'); return a }
  const trees = anchors.filter((a) => a[0] === 'spruce')
  // nearest open spot, so nobody stands inside a tree or a boulder
  const open = (x, z, r) => { for (let i = 0; i < 90; i++) { const a = i * 2.4, d = Math.sqrt(i) * 0.42, u = x + Math.cos(a) * d, v = z + Math.sin(a) * d; if (trees.every(([, p, h]) => Math.hypot(p[0] - u, p[2] - v) > r + 0.13 * h) && layout.rocks.every((k) => Math.hypot(k[0] - u, k[1] - v) > r + k[2]) && solids.every((k) => Math.hypot(k[0] - u, k[1] - v) > r + k[2] * 0.7)) return [u, v] } return [x, z] }

  // ---------- reindeer: most graze, two wander ----------
  const deer = (x, z, ry, i, scale = 1) => {
    const [u, v] = open(x, z, 0.8), a = seat(spawn('Reindeer', { light: sampleLight(u, ground.height(u, v) + 1, v, 2.5), phase: i * 2.3 + 0.4, scale }), u, v, ry, -0.03)
    let down = h1(i) < 0.6 ? 1 : 0, until = 3 + h1(i, 2) * 9
    pets.push([a, { headY: 1.2 * scale, yawMax: 0.7, near: [4, 9], pitch: [-0.25, 0.35] }])
    solids.push([u, v, 0.62])
    steps.push((t, dt) => {
      const close = Math.hypot(camera.position.x - u, camera.position.z - v) < 5
      if ((until -= dt * (close && down ? 5 : 1)) < 0) { down = down || close ? 0 : 1; until = down ? 7 + Math.random() * 12 : 4 + Math.random() * 7 }
      const e = a.state.extra.value; e.x += ((down ? 1 + Math.sin(t * 2.6 + i) * 0.05 : 0) - e.x) * Math.min(1, dt * 1.6)
    })
  }
  for (const [i, [x, z, ry, s]] of [[-9.4, 9.0, 1.9, 1], [-12.4, 5.4, 0.7, 0.94], [-8.6, 3.0, 2.6, 0.9], [-15.2, 10.8, 1.2, 1.04], [-11.2, 14.6, 2.9, 0.86], [-16.8, 3.2, -0.6, 0.95], [20.6, 34.6, -2.5, 1], [23.9, 36.4, 2.3, 0.9], [17.4, 37.4, 1.4, 0.8]].entries()) deer(x, z, ry, i, s)

  // something that follows a closed path over the snow; rests(s) returns 0..1 to slow down
  const wander = (a, path, speed, w, l, o = {}) => {
    const shade = blob(w, l); let s = o.start || 0, heading = null
    steps.push((t, dt) => {
      const rest = o.rests ? o.rests(t) : 0, go = 1 - rest
      path(s, _p); path(s + 0.004, _q); const metre = Math.hypot(_q.x - _p.x, _q.z - _p.z) / 0.004
      s = (s + speed * go * dt / Math.max(metre, 1)) % 1
      const y = ground.height(_p.x, _p.z), dir = Math.atan2(_q.x - _p.x, _q.z - _p.z), nose = ground.height(_p.x + Math.sin(dir) * l, _p.z + Math.cos(dir) * l)
      heading ??= dir; heading += Math.atan2(Math.sin(dir - heading), Math.cos(dir - heading)) * Math.min(1, dt * 5)
      a.node.position.set(_p.x, y - 0.02, _p.z); a.node.rotation.set(-Math.atan2(nose - y, l) * 0.8, heading, 0, 'YXZ')
      shade.position.set(_p.x, y + 0.02, _p.z); shade.rotation.set(a.node.rotation.x, heading, 0, 'YXZ')
      a.state.gait.value += (go - a.state.gait.value) * Math.min(1, dt * 6)
      if (o.pose) o.pose(a, t, rest, dt)
    })
  }
  const track = (pts) => { const c = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'centripetal'); return (s, o) => c.getPoint(((s % 1) + 1) % 1, o) }
  const walkers = track([[-8, 16], [-10.4, 10.6], [-10.8, 7], [-9.6, 0.4], [-14, -2], [-18, 5], [-17.6, 13], [-13, 17]].map(([x, z]) => open(x, z, 1)))
  for (const [i, off] of [[0, 0], [1, 0.09]]) wander(spawn('Reindeer', { light: sampleLight(-13, ground.height(-13, 8) + 1.4, 8, 6), phase: i * 1.9, scale: 1 - i * 0.12 }, false), walkers, 0.80 - i * 0.02, 0.5, 1.0, { start: off })

  // ---------- arctic fox: trots a round between the shore and the trail, stops to listen ----------
  const fox = spawn('Fox', { light: sampleLight(14, 1.6, 6, 5), phase: 0.7, scale: 1.12 }, false)
  wander(fox, track([[13.6, 12.6], [15.4, 8.0], [15.0, 2.6], [15.6, -3.2], [13.6, -8.6], [15.8, -13.4], [18.4, -8.0], [18.6, -1.0], [18.0, 5.2], [18.4, 10.4], [16.2, 14.4]].map(([x, z]) => open(x, z, 0.45))), 1.0, 0.17, 0.42, {
    start: 0.02, rests: (t) => { const f = (t * 0.075) % 1; return THREE.MathUtils.smoothstep(f, 0.68, 0.71) * (1 - THREE.MathUtils.smoothstep(f, 0.96, 0.99)) },
    pose(a, t, rest, dt) { const e = a.state.extra.value; e.x += (rest * (0.35 + 0.45 * Math.sin(t * 1.3)) - e.x) * Math.min(1, dt * 3); a.state.look.value.x += ((rest ? Math.sin(t * 0.9) * 0.7 : 0) - a.state.look.value.x) * Math.min(1, dt * 3) }
  })

  // ---------- sled dogs ----------
  const breath = []
  const dog = (name, x, z, ry, i) => {
    const a = seat(spawn(name, { light: sampleLight(x, ground.height(x, z) + 0.6, z, 1.4), phase: i * 1.7, scale: 1 + h1(i) * 0.08 }), x, z, ry)
    pets.push([a, { headY: 0.75, yawMax: 0.95, near: [3, 7], pitch: [-0.35, 0.25] }]); solids.push([x, z, 0.34]); breath.push([a, name === 'Husky' ? 0.45 : 0.27])
    steps.push((t, dt) => { const near = Math.hypot(camera.position.x - x, camera.position.z - z) < 4.5 ? 1 : 0, e = a.state.extra.value; e.x += (near - e.x) * Math.min(1, dt * 2) })
  }
  const [fx, fz] = layout.camp[0], [lx, lz] = layout.camp[3], ahead = (d, s) => [lx + Math.sin(-2.35) * -d + Math.cos(-2.35) * s, lz + Math.cos(-2.35) * -d - Math.sin(-2.35) * s]
  dog('HuskySit', fx - 2.5, fz - 1.1, -0.9, 0)
  dog('Husky', fx + 2.4, fz + 2.0, -2.5, 1)
  dog('HuskySit', ...ahead(-3.3, 1.5), 0.9, 2)
  dog('Husky', ...ahead(-1.2, 2.0), 1.6, 3)
  const vapour = createPuffs({ sources: breath.map(() => new THREE.Vector3()), per: 7, life: 1.5, size: [0.05, 0.36], rise: 0.10, wind: [0.06, 0, 0.04], spread: 0.015, color: [0.20, 0.25, 0.30], opacity: 0.20, burst: true })
  steps.push((t) => { vapour.update(t); breath.forEach(([a, z], i) => { const c = (t * 0.45 + i * 0.37) % 1; if (c < breath[i][2]) { const yaw = a.node.rotation.y + a.state.look.value.x; vapour.at[i].set(a.node.position.x + Math.sin(yaw) * z, a.node.position.y + (z > 0.4 ? 0.66 : 0.70), a.node.position.z + Math.cos(yaw) * z); vapour.fire(i, t) } breath[i][2] = c }) })

  // ---------- seals on the shelf and on the nearest floes ----------
  const seal = (name, x, z, ry, i, scale = 1) => { const a = seat(spawn(name, { light: sampleLight(x, 0.7, z, 1.6), phase: i * 2.1 + 1, scale }), x, z, ry, -0.02); pets.push([a, { headY: 0.45 * scale, yawMax: 0.75, near: [3, 8], pitch: [-0.3, 0.2] }]); solids.push([x, z, name === 'Pup' ? 0.35 : 0.6]); if (name === 'Seal') steps.push((t) => { a.state.extra.value.x = 0.25 + 0.5 * Math.max(0, Math.sin(t * 0.23 + i * 2)) ** 3 }); return a }
  seal('Seal', 3.0, 20.3, 2.2, 0)
  seal('Pup', 3.75, 19.75, 1.1, 1)
  seal('Seal', 0.9, 18.6, -2.4, 2, 0.94)
  seal('Seal', 4.6, 21.9, -0.9, 3, 1.04)
  const riders = (name, list) => { const n = node(name); for (const [dx, dz, ry, kind, i] of list) { const a = spawnCreature(gltf, kind, SPECIES[kind], { uTime, light: sampleLight(n.position.x + dx, 0.9, n.position.z + dz, 2), phase: i * 1.9 }); a.node.traverse((o) => { o.castShadow = false }); a.node.position.set(dx, 0.38, dz); a.node.rotation.y = ry; n.add(a.node); steps.push((t) => { a.state.look.value.set(Math.sin(t * 0.33 + i * 2) * 0.6, Math.sin(t * 0.21 + i) * 0.15); if (kind === 'Seal') a.state.extra.value.x = 0.2 + 0.7 * Math.max(0, Math.sin(t * 0.19 + i * 1.7)) ** 4 }) } }
  riders('Floe0', [[-0.6, 0.3, 0.7, 'Seal', 5], [0.75, -0.5, 1.9, 'Seal', 6], [0.55, 0.75, 2.6, 'Pup', 7]])
  riders('Floe3', [[0, 0, 1.2, 'Seal', 8]])
  riders('Floe1', [[0.1, 0.1, 2.0, 'Seal', 9]])

  // ---------- snowy owl on the signpost ----------
  const owl = spawn('Owl', { light: sampleLight(18, ground.height(18, 22.4) + 2.4, 22.4, 1.5), phase: 3 })
  owl.node.position.set(18.0, ground.height(18.0, 22.4) + 2.70, 22.4); owl.node.rotation.y = -0.7
  pets.push([owl, { headY: 0.5, yawMax: 1.5, near: [5, 10], pitch: [-0.2, 0.45] }])

  // ---------- orcas: rise where no floe is in the way, blow, roll back under ----------
  const splash = createSplash({ color: [0.34, 0.44, 0.50] }), blow = createPuffs({ sources: [0, 1, 2].map(() => new THREE.Vector3(0, -50, 0)), per: 26, life: 3.4, size: [0.16, 1.5], rise: 0.78, wind: [0.34, 0, 0.18], spread: 0.085, color: [0.17, 0.23, 0.28], opacity: 0.15, burst: true })
  const mid = (z) => Math.sin(z * 0.055) * 3 + Math.sin(z * 0.021 + 1.2) * 1.6, clear = (x, z, r) => layout.floes.every(([a, b, c]) => Math.hypot(a - x, b - z) > c + r) && ground.height(x, z) < -2.2
  const lanes = [] // stretches of open water long enough for one roll
  for (let z = -24; z < 44; z += 1.5) for (const o of [-2.4, -1.2, 0, 1.2, 2.4]) { let ok = true; for (let k = -4; k <= 4 && ok; k++) ok = clear(mid(z + k) + o, z + k, 1.0); if (ok) lanes.push([mid(z) + o, z, o]) }
  let ringAt = 0; const ring = (x, z, t, k) => { rings[ringAt].set(x, z, t, k); ringAt = (ringAt + 1) % rings.length }
  const pod = [0, 1, 2].map((i) => { const a = spawn('Orca', { light: sampleLight(mid(0), 0.8, 0, 3), phase: i * 2.2, scale: [1, 0.88, 0.62][i], layer: 0 }, false); a.node.visible = false; a.state.gait.value = 1; return a })
  const ROLL = 5.2, SPEED = 2.3, REACH = 9
  pod.forEach((a, i) => {
    let start = 3 + i * 1.5, lane = null, dir = 1, blown = false, k = a.node.scale.x
    steps.push((t) => {
      if (!lane && t > start && lanes.length) { const near = lanes.filter((l) => Math.abs(l[1] - THREE.MathUtils.clamp(camera.position.z, -20, 38)) < 15), list = near.length ? near : lanes; lane = list[Math.floor(Math.random() * list.length)]; dir = Math.random() < 0.5 ? 1 : -1; blown = false; start = t; a.node.visible = true }
      if (!lane) return
      const u = (t - start) / ROLL
      if (u >= 1) { lane = null; a.node.visible = false; start = t + 4 + Math.random() * 7; return }
      const z = lane[1] + dir * (u - 0.5) * ROLL * SPEED, x = mid(z) + lane[2], arc = Math.sin(Math.PI * u), y = waterY - 2.5 + (2.36 - 0.10 * k) * arc ** 0.7, slope = Math.cos(Math.PI * u) * 0.42
      a.node.position.set(x, y, z); a.node.rotation.set(-slope, dir > 0 ? (mid(z + 0.5) - x + lane[2]) * 2 : Math.PI + (mid(z + 0.5) - x + lane[2]) * 2, 0, 'YXZ'); a.state.extra.value.x = arc * 0.55
      if (!blown && u > 0.36) { blown = true; blow.at[i].set(x, waterY + 0.35, z + dir * 1.7 * k); blow.fire(i, t); splash.fire(x, waterY, z + dir * 1.9 * k, t, 0.45 * k); ring(x, z + dir * 1.4 * k, t, k) }
    })
  })
  // now and then one stands upright to look around
  const spy = spawn('Orca', { light: sampleLight(4, 1, 1, 3), phase: 5, scale: 0.94, layer: 0 }, false), hole = [[4.6, 1.2], [3.4, 2.4], [4.4, -3.0], [2.6, -13.5], [0.8, 0.6]].find(([x, z]) => clear(x, z, 0.8)) || (lanes[0] || [2, 0])
  let up = false
  spy.state.gait.value = 0.25
  steps.push((t) => {
    const f = (t + 14) % 25, rise = THREE.MathUtils.smoothstep(f, 0, 3.2) * (1 - THREE.MathUtils.smoothstep(f, 7.0, 10)); spy.node.visible = rise > 0.01
    if (!spy.node.visible) { up = false; return }
    if (!up && rise > 0.35) { up = true; splash.fire(hole[0], waterY, hole[1], t, 0.35); ring(hole[0], hole[1], t, 0.9) }
    spy.node.position.set(hole[0], waterY - 3.3 + rise * 2.35 + Math.sin(t * 1.2) * 0.05, hole[1])
    spy.node.rotation.set(-Math.PI / 2 + 0.10 * Math.sin(t * 0.7), Math.atan2(camera.position.x - hole[0], camera.position.z - hole[1]) + Math.sin(t * 0.5) * 0.35, 0, 'YXZ')
  })
  group.add(splash.points, blow.points, vapour.points)

  return {
    group, solids, sized: [splash, blow, vapour],
    dispose() { blow.dispose(); vapour.dispose(); blobGeo.dispose(); blobMat.dispose() },
    update(t, dt) {
      for (const f of steps) f(t, dt)
      for (const [a, o] of pets) glance(a, camera, t, dt, o)
      splash.update(t); blow.update(t)
    }
  }
}
