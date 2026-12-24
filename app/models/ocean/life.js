import * as THREE from 'three'
import { glance, spawnCreature } from '../kit/creature'
import { createSwarm } from '../kit/school'

// Sea life and birds (scripts/blender/build_ocean_animals.py). Fine markings are drawn here, per
// pixel, from the model's own coordinates (vObj).

const swim = (amp, freq, wave, from, len) => `float id = 0.0;
  #ifdef USE_INSTANCING
  id = float(gl_InstanceID) * 1.7;
  #endif
  float k = smoothstep(${from.toFixed(3)}, ${(-len).toFixed(3)}, p.z); p.x += sin(t * ${freq.toFixed(1)} + id + p.z * ${wave.toFixed(1)}) * ${amp.toFixed(4)} * k * (0.4 + k);`
const wet = { hair: null, roughness: 0.32, wet: true, rim: 0.25 }

const SPECIES = {
  Turtle: {
    ...wet, roughness: 0.5,
    bend: `float ax = abs(p.x), f = smoothstep(0.26, 0.60, ax) * step(-0.1, p.z), b = smoothstep(0.20, 0.40, ax) * step(p.z, -0.35); float s = sin(t * 1.5), c = cos(t * 1.5);
      p.y += (f * (ax - 0.24) * (s * 0.85 + 0.12) + b * 0.10 * sin(t * 1.5 + 1.0)) * uGait; p.z += f * (ax - 0.24) * c * 0.28 * uGait;
      float h = smoothstep(0.40, 0.56, p.z) * (1.0 - f); p = mix(p, turnAbout(p, vec3(0.0, 0.03, 0.44), uLook.x * 0.6, uLook.y), h);`,
    shade: /* glsl */ `
      { vec3 o = vObj; float shell = smoothstep(-0.055, -0.03, o.y) * (1.0 - smoothstep(1.0, 1.05, length(vec2(o.x / 0.385, (o.z + 0.04) / 0.485))));
        if (shell > 0.0) {
          float ax = abs(o.x), k = (o.z + 0.47) / 0.18, row = abs(k - floor(k + 0.5)) * 0.18, sp = abs(ax - (0.115 + 0.032 * cos(k * 6.2832))), k2 = (o.z + 0.56) / 0.18, cost = abs(k2 - floor(k2 + 0.5)) * 0.18;
          float q = length(vec2(o.x / 0.385, (o.z + 0.04) / 0.485)), rim = abs(q - 0.86) * 0.4, an = atan(o.x, o.z + 0.04), mar = abs(fract(an * 3.82) - 0.5) * 0.10;
          float seam = min(sp, rim); if (ax < 0.115 + 0.032 * cos(k * 6.2832)) seam = min(seam, row); else if (q < 0.86) seam = min(seam, cost); else seam = min(seam, 0.05 - mar);
          vec2 cell = vec2(floor(k) + 0.5, floor(k2) * 3.0) ; float ray = fn(vec3(an * 9.0, q * 5.0, cell.x)) * 0.6 + fn(vObj * 34.0) * 0.4;
          vec3 s = mix(vec3(0.050, 0.038, 0.014), vec3(0.42, 0.29, 0.09), smoothstep(0.35, 0.70, ray)); s = mix(s, vec3(0.62, 0.50, 0.24), smoothstep(0.016, 0.009, seam) * 0.7); s = mix(s, vec3(0.018, 0.014, 0.008), smoothstep(0.006, 0.002, seam));
          diffuseColor.rgb = mix(diffuseColor.rgb, s, shell); } }`
  },
  Dolphin: { ...wet, roughness: 0.18, bend: 'float k = smoothstep(0.5, -1.3, p.z); p.y += sin(t * 7.0 + p.z * 2.2) * 0.13 * k * k * uGait; p.y -= uExtra.x * (p.z * p.z) * 0.22;', eps: 0.006 },
  Manta: { ...wet, roughness: 0.4, bend: 'float ax = abs(p.x); p.y += sin(t * 1.25 - ax * 1.1) * pow(ax, 1.5) * 0.30; p.z -= cos(t * 1.25 - ax) * ax * 0.05; p.x *= 1.0 - 0.03 * pow(ax, 2.0) * (0.5 + 0.5 * sin(t * 1.25 - 1.0)); float k = smoothstep(-0.5, -1.2, p.z); p.x += sin(t * 0.9) * 0.10 * k;', eps: 0.006 },
  Tang: { ...wet, bend: swim(0.022, 9, 14, 0.06, 0.13), eps: 0.002 },
  Angel: { ...wet, bend: swim(0.022, 6, 11, 0.06, 0.16), eps: 0.002, shade: `{ vec3 o = vObj; float w = sin((o.y * 3.2 + o.z) * 118.0 + fn(o * 30.0)); vec3 c = mix(vec3(0.035, 0.085, 0.42), vec3(0.86, 0.52, 0.05), smoothstep(-0.05, 0.35, w)); c = mix(c, vec3(0.012, 0.02, 0.07), smoothstep(0.030, 0.022, abs(o.z - 0.098 - o.y * 0.2)) * step(-0.05, o.y)); c = mix(c, vec3(0.86, 0.84, 0.72), step(0.124, o.z)); diffuseColor.rgb = mix(c, diffuseColor.rgb, smoothstep(-0.128, -0.142, o.z)); }` },
  Parrotfish: { ...wet, bend: swim(0.034, 5, 8, 0.08, 0.24), eps: 0.003, shade: `{ vec2 q = vec2(vObj.z * 46.0, vObj.y * 52.0); q.x += mod(floor(q.y), 2.0) * 0.5; vec2 f = fract(q) - vec2(0.5, 0.5); float e = smoothstep(0.42, 0.56, length(f)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.16, 0.30), e * 0.55 * smoothstep(0.17, 0.12, vObj.z)); }` },
  Silver: { ...wet, roughness: 0.16, bend: swim(0.012, 13, 26, 0.03, 0.08), eps: 0.0015 },
  Clown: { ...wet, bend: swim(0.016, 10, 24, 0.03, 0.07), eps: 0.0015, shade: `{ vec3 o = vObj; float w = min(min(abs(o.z - 0.034 - 0.006 * cos(o.y * 60.0)), abs(o.z + 0.004 - 0.010 * cos(o.y * 60.0))), abs(o.z + 0.046)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012, 0.009, 0.008), smoothstep(0.0115, 0.0100, w)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.88, 0.80), smoothstep(0.0085, 0.0070, w)); }` },
  Crab: { ...wet, roughness: 0.42, bend: 'float s = p.x > 0.0 ? 1.0 : 0.0, leg = smoothstep(0.055, 0.10, abs(p.x)) * step(p.z, 0.062); float a = t * 19.0 + floor(p.z * 34.0) * 2.4 + s * 1.6; p.y += leg * max(sin(a), 0.0) * 0.016 * uGait; p.z += leg * cos(a) * 0.010 * uGait; float claw = smoothstep(0.075, 0.10, p.z); p.y += claw * (0.012 * sin(t * 1.3 + s * 2.0) + 0.02 * uExtra.x);', eps: 0.0012 },
  Pelican: { hair: [90, 46, 60], hairDepth: 0.004, hairFar: 7, roughness: 0.85, rim: 0.6, bend: 'float h = smoothstep(0.50, 0.66, p.y); p = mix(p, turnAbout(p, vec3(0.0, 0.56, 0.13), uLook.x, uLook.y), h); p.xz *= 1.0 + 0.012 * sin(t * 1.5) * smoothstep(0.2, 0.3, p.y) * (1.0 - h);', eps: 0.004 },
  Macaw: { hair: [230, 90, 200], hairDepth: 0.0018, hairFar: 5, roughness: 0.7, rim: 0.6, bend: 'float h = smoothstep(0.20, 0.255, p.y); p = mix(p, turnAbout(p, vec3(0.0, 0.225, 0.02), uLook.x, uLook.y), h); float k = smoothstep(0.0, -0.3, p.y); p.z += k * sin(t * 0.9) * 0.02; p.y += 0.004 * sin(t * 1.7) * step(0.02, p.y);', eps: 0.003 }
}

const TAU = Math.PI * 2, sub = new THREE.Color(0.55, 0.86, 0.92) // daylight after a metre of sea

export function createLife(gltf, { sampleLight, uTime, camera, ground, layout, waterY = 0 }) {
  const group = new THREE.Group(), pets = [], swarms = [], steps = []
  const h1 = (i, k = 1) => { const s = Math.sin(i * 127.1 * k + k * 311.7) * 43758.5453; return s - Math.floor(s) }
  const lagoon = sampleLight(3, -1.2, -17, 3).multiply(sub)
  const spawn = (name, opt) => { const a = spawnCreature(gltf, name, SPECIES[name], { uTime, ...opt }); group.add(a.node); return a }
  const deep = (x, z, y, gap = 0.3) => Math.min(waterY - 0.16, Math.max(y, ground.height(x, z) + gap)) // stay between sand and surface

  // ---------- turtles, rays: closed curves through the lagoon ----------
  const cruise = (a, path, speed, y, gap, bank = 0.25) => {
    const p = new THREE.Vector3(), q = new THREE.Vector3()
    a.state.gait.value = 1
    steps.push((t) => {
      const s = t * speed + a.phase
      path(s, p); path(s + 0.02, q)
      p.y = deep(p.x, p.z, y + Math.sin(t * 0.5 + a.phase) * 0.12, gap); q.y = p.y + Math.cos(t * 0.5 + a.phase) * 0.004
      a.node.position.copy(p)
      a.node.up.set(0, 1, 0)
      a.node.lookAt(q)
      a.node.rotateZ(Math.sin(s * 2) * bank)
    })
  }
  const loop = (cx, cz, rx, rz, ry = 0) => (s, o) => { const u = Math.cos(s) * rx, v = Math.sin(s) * rz + Math.sin(s * 2) * rz * 0.25; o.set(cx + u * Math.cos(ry) - v * Math.sin(ry), 0, cz + u * Math.sin(ry) + v * Math.cos(ry)) }
  cruise(spawn('Turtle', { light: lagoon, phase: 0.6 }), loop(5.2, -18.2, 3.4, 2.6), 0.13, -0.5, 0.42)
  cruise(spawn('Turtle', { light: lagoon, phase: 3.4, scale: 0.8 }), loop(-1.2, -16.4, 4.4, 2.4, 0.4), 0.11, -0.45, 0.4)
  cruise(spawn('Turtle', { light: lagoon, phase: 5.2, scale: 1.1 }), loop(17.8, -18.5, 2.8, 3.4), -0.10, -0.6, 0.45)
  cruise(spawn('Manta', { light: lagoon, phase: 1.0, scale: 0.8 }), loop(-3, -24, 7.5, 4.2, 0.2), 0.10, -1.1, 0.4, 0.2)
  cruise(spawn('Manta', { light: lagoon, phase: 4.0, scale: 0.62 }), loop(4, -26, 6, 3.4, -0.3), -0.12, -1.0, 0.4, 0.2)

  // a turtle resting above the tide line, and a hatch on its way to the water
  const beached = (x, z, ry, s, scale) => { const L = sampleLight(x, ground.height(x, z) + 0.3, z, 1.5), a = spawn('Turtle', { light: L, phase: s, scale }); a.node.position.set(x, ground.height(x, z) + 0.13 * scale, z); a.node.rotation.set(0.04, ry, 0); return a }
  pets.push([beached(26.3, -3.4, 1.25, 2, 1.0), { headY: 0.1, yawMax: 0.35 }])
  for (let i = 0; i < 7; i++) {
    const a = beached(24.6, 0.4, 1.5, i * 2.1, 0.12), dz = (h1(i) - 0.5) * 1.6, off = i / 7
    a.state.gait.value = 2.2
    steps.push((t) => {
      const f = (t * 0.011 + off) % 1, x = 23.6 + f * 5.6, z = -1.2 + dz + Math.sin(f * 14 + i) * 0.18, y = ground.height(x, z)
      a.node.visible = y > -0.12
      a.node.position.set(x, y + 0.02, z)
      a.node.rotation.set((ground.height(x + 0.2, z) - y) * -2, Math.PI / 2 + Math.cos(f * 14 + i) * 0.35, Math.sin(t * 9 + i) * 0.09)
    })
  }

  // ---------- fish ----------
  const swarm = (name, n, place, size, shine = 1) => { const s = createSwarm(gltf, name, SPECIES[name], { uTime, light: lagoon.clone().multiplyScalar(shine), count: n, place, size, roll: 0.1 }); group.add(s.group); swarms.push(s) }
  // a loose group: everyone follows the same curve with an own offset, delay and wobble
  const shoal = (path, speed, spread, y, gap, tall = 0.3) => (i, t, o) => {
    path(t * speed + h1(i, 2) * 0.5, o)
    o.x += (h1(i, 3) - 0.5) * spread * 2 + Math.sin(t * 0.8 + i) * 0.12
    o.z += (h1(i, 4) - 0.5) * spread * 2 + Math.cos(t * 0.7 + i * 1.9) * 0.12
    o.y = deep(o.x, o.z, y + (h1(i, 5) - 0.5) * tall + Math.sin(t * 0.9 + i * 0.7) * 0.05, gap)
  }
  swarm('Silver', 84, shoal(loop(3.0, -19.0, 5.2, 3.4, 0.3), 0.16, 0.75, -0.55, 0.2, 0.55), (i) => 0.85 + h1(i) * 0.5, 1.5)
  swarm('Tang', 20, shoal(loop(5.6, -19.8, 2.4, 2.0), 0.17, 0.75, -0.75, 0.25), (i) => 0.8 + h1(i) * 0.4)
  swarm('Angel', 7, shoal(loop(4.4, -17.4, 1.8, 1.5), -0.14, 0.8, -0.8, 0.25), (i) => 0.75 + h1(i) * 0.35)
  swarm('Parrotfish', 8, shoal(loop(1.4, -20.5, 4.0, 2.2), 0.12, 1.0, -0.9, 0.3), (i) => 0.8 + h1(i) * 0.4)
  swarm('Clown', 9, (i, t, o) => { const c = [[4.6, -18.0], [6.2, -20.4], [3.2, -19.6]][i % 3], a = t * 0.7 + i * 2.1; o.set(c[0] + Math.cos(a) * 0.32 + Math.sin(t * 1.7 + i) * 0.08, 0, c[1] + Math.sin(a * 1.3) * 0.28); o.y = deep(o.x, o.z, -9, 0.34 + 0.12 * Math.sin(a * 1.7)) }, (i) => 0.9 + h1(i) * 0.3)

  // ---------- dolphins: a pair arcs over the reef gap every few seconds ----------
  const splash = createSplash()
  group.add(splash.points)
  for (const [i, lag] of [[0, 0], [1, 0.9]]) {
    const a = spawn('Dolphin', { light: sampleLight(12, 1, -28, 3).multiplyScalar(1.1), phase: i * 2.4 }), period = 11
    let wasUp = false
    steps.push((t) => {
      const T = (t + lag + 4) / period, f = (T - Math.floor(T)) * period, side = Math.floor(T) % 2 ? 1 : -1, u = f / 1.55 // the leap takes 1.55 s
      const from = side * -3.6, x = 19 + i * 1.8 + (Math.floor(T) * 7.3 % 5) - 2, z = -46 - i * 2.2
      a.node.visible = u < 1.25
      if (!a.node.visible) { wasUp = false; return }
      const y = waterY - 0.9 + 3.3 * 4 * u * (1 - u) * 0.82, slope = 3.3 * 4 * (1 - 2 * u) * 0.82 / 7.2
      a.node.position.set(x + from + side * 7.2 * u, y, z + u * 1.2)
      a.node.rotation.set(-Math.atan(slope), side > 0 ? Math.PI / 2 : -Math.PI / 2, 0, 'YXZ')
      a.state.extra.value.x = 1.4 * Math.sin(Math.PI * Math.min(1, u))
      a.state.gait.value = 0.6
      const up = y > waterY + 0.05
      if (up !== wasUp) { splash.fire(a.node.position.x, waterY, a.node.position.z, t, up ? 0.7 : 1.15); wasUp = up }
    })
  }

  // ---------- crabs: sideways, in short dashes, faster when somebody comes near ----------
  for (const [i, [x0, z0, r]] of [[25.2, 2.2, 1.1], [27.0, 6.9, 0.8], [30.4, 4.0, 0.7], [-9.4, -10.2, 1.3], [1.8, -8.6, 1.4], [20.2, -7.6, 1.2], [28.6, 2.6, 0.6]].entries()) {
    const a = spawn('Crab', { light: sampleLight(x0, 0.4, z0, 1.6), phase: i * 1.3, scale: 1.1 + h1(i) * 0.5 }), pos = new THREE.Vector2(x0, z0), dir = new THREE.Vector2(1, 0)
    let wait = h1(i) * 4, run = 0, heading = h1(i, 2) * TAU
    a.node.position.set(x0, ground.height(x0, z0), z0)
    steps.push((t, dt) => {
      const dx = pos.x - camera.position.x, dz = pos.y - camera.position.z, near = Math.hypot(dx, dz) < 2.6
      if (run <= 0 && (wait -= dt * (near ? 8 : 1)) < 0) { const home = Math.atan2(z0 - pos.y, x0 - pos.x), away = Math.atan2(dz, dx), aim = near ? away + (Math.random() - 0.5) : Math.hypot(x0 - pos.x, z0 - pos.y) > r * 0.7 ? home : Math.random() * TAU; dir.set(Math.cos(aim), Math.sin(aim)); run = 0.35 + Math.random() * 0.8; wait = 1.2 + Math.random() * 4; heading = Math.atan2(dir.y, -dir.x) + Math.PI + (Math.random() < 0.5 ? Math.PI : 0) }
      const go = run > 0 ? 1 : 0
      run -= dt
      if (go) { const v = (near ? 0.95 : 0.42) * dt, nx = pos.x + dir.x * v, nz = pos.y + dir.y * v; if (Math.hypot(nx - x0, nz - z0) < r * (near ? 2 : 1.2) && ground.height(nx, nz) > -0.1) pos.set(nx, nz); else run = 0 }
      const y = ground.height(pos.x, pos.y)
      a.state.gait.value += (go - a.state.gait.value) * Math.min(1, dt * 14)
      a.state.extra.value.x += ((near && !go ? 1 : 0) - a.state.extra.value.x) * Math.min(1, dt * 5)
      a.node.position.set(pos.x, y, pos.y)
      let turn = heading - a.node.rotation.y; turn = Math.atan2(Math.sin(turn), Math.cos(turn)); a.node.rotation.y += turn * Math.min(1, dt * 8)
    })
  }

  // ---------- birds that sit and watch ----------
  const perch = (name, x, y, z, ry, scale = 1) => { const a = spawn(name, { light: sampleLight(x, y + 0.3, z, 1.4), phase: x * 3.1 + z, scale }); a.node.position.set(x, y, z); a.node.rotation.y = ry; pets.push([a, name === 'Pelican' ? { headY: 0.86, yawMax: 0.9, near: [3, 7] } : { headY: 0.27, yawMax: 1.1, near: [2.5, 6], pitch: [-0.5, 0.3] }]) }
  const [px, , , , pw, py] = layout.pier, [ex0, , ez0] = layout.end
  perch('Pelican', px + pw + 0.08, py + 0.96, -12.5, -2.0, 0.95)
  perch('Pelican', ex0 + 0.15, py + 0.96, -28.9, 0.6)
  void ez0
  const [hx, hz, hr] = layout.hut, at = (a, b) => [hx + a * Math.cos(hr) + b * Math.sin(hr), hz - a * Math.sin(hr) + b * Math.cos(hr)]
  const m1 = at(2.55, 0.95), m2 = at(-2.98, 2.1)
  perch('Macaw', m1[0], layout.hut[5] - 0.15 + 1.14, m1[1], hr + 0.5)
  perch('Macaw', m2[0], layout.hut[5] - 0.15 + 2.70, m2[1], hr - 0.3, 0.95)

  return {
    group, splash,
    update(t, dt) {
      for (const f of steps) f(t, dt)
      for (const s of swarms) s.update(t)
      for (const [a, o] of pets) glance(a, camera, t, dt, o)
      splash.update(t)
    }
  }
}

// drops thrown up where a dolphin breaks the surface
function createSplash() {
  const N = 90, G = 4, seed = new Float32Array(N * G * 3), slot = new Float32Array(N * G)
  for (let i = 0; i < N * G; i++) { seed.set([Math.random(), Math.random(), Math.random()], i * 3); slot[i] = Math.floor(i / N) }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * G * 3), 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3)); g.setAttribute('aSlot', new THREE.BufferAttribute(slot, 1))
  const at = Array.from({ length: G }, () => new THREE.Vector4(0, -50, 0, 0)), born = new THREE.Vector4(-99, -99, -99, -99)
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uT: { value: 0 }, uH: { value: 720 }, uAt: { value: at }, uBorn: { value: born } },
    vertexShader: /* glsl */ `attribute vec3 aSeed; attribute float aSlot; uniform float uT, uH; uniform vec4 uAt[4], uBorn; varying float vA;
      void main() { int s = int(aSlot + 0.5); float age = uT - uBorn[s], life = 0.7 + aSeed.x * 0.8, f = age / life, a = aSeed.y * 6.2832, k = uAt[s].w;
        vec3 v = vec3(cos(a) * (0.5 + aSeed.z * 1.5), 2.2 + aSeed.x * 3.6, sin(a) * (0.5 + aSeed.z * 1.5)) * k; vec3 p = uAt[s].xyz + vec3(cos(a), 0.0, sin(a)) * 0.35 + v * age + vec3(0.0, -4.9 * age * age, 0.0);
        vA = (f > 0.0 && f < 1.0 && p.y > uAt[s].y - 0.1) ? (1.0 - f) * 0.85 : 0.0; vec4 mv = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = vA > 0.0 ? (0.05 + aSeed.z * 0.16 + f * 0.2) * uH * 0.7 / -mv.z : 0.0; }`,
    fragmentShader: 'varying float vA; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(1.25, 0.98, 0.88, smoothstep(1.0, 0.1, d) * vA); }'
  })
  const points = new THREE.Points(g, m)
  points.frustumCulled = false
  points.renderOrder = 7
  points.layers.set(1)
  let n = 0
  return {
    points, setHeight(h) { m.uniforms.uH.value = h },
    fire(x, y, z, t, k) { at[n].set(x, y, z, k); born.setComponent(n, t); n = (n + 1) % G },
    update(t) { m.uniforms.uT.value = t }
  }
}
