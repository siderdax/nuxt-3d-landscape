import * as THREE from 'three'

// Far islands, campfires, drifting dust and petals.

const v3 = (a) => `vec3(${a.map((v) => v.toFixed(4)).join(', ')})`
function hash(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s) }
function noise(x, y) {
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g)
  return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v
}
function ridged(x, y) { let s = 0, a = 0.5, n = 0; for (let i = 0; i < 5; i++) { s += a * (1 - Math.abs(noise(x, y) * 2 - 1)); n += a; a *= 0.5; x = x * 2.03 + 7.1; y = y * 2.03 + 3.3 } return s / n }

// list: { x, z, rx, rz, h (metres), ry, seed, towns: [[u, v]] }; low coloured hills that dissolve into the haze
export function createIslands({ list, y: seaY, sky, sunColor = [1, 0.62, 0.31], ambient = [0.42, 0.44, 0.58], haze = 0.00118, tint = [0.23, 0.19, 0.125], cliffTint = [0.10, 0.06, 0.045], sharp = 1 }) {
  const pos = [], nor = [], col = [], idx = [], boxes = []
  for (const s of list) {
    const nx = 150, nz = 46, b = pos.length / 3, c = Math.cos(s.ry), q = Math.sin(s.ry)
    const H = (u, v) => {
      const d = Math.sqrt(u * u + v * v), wob = (noise(u * 3 + s.seed, v * 3 + s.seed) - 0.5) * 0.5
      const mask = Math.max(0, 1 - (d + wob) ** 2)
      const r = ridged(u * 1.6 * s.rx / 180 + s.seed, v * 1.6 * s.rz / 180 + s.seed)
      return s.h * (mask ** (0.75 * sharp) * (0.18 + 1.05 * r * r) - 0.05)
    }
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const u = (i / nx * 2 - 1) * 1.32, v = (j / nz * 2 - 1) * 1.32, y = H(u, v), e = 0.012 // past the shore, so the rim is always under water
      const lx = u * s.rx, lz = v * s.rz
      pos.push(s.x + lx * c + lz * q, seaY + y, s.z - lx * q + lz * c)
      const gx = (H(u + e, v) - H(u - e, v)) / (2 * e * s.rx), gz = (H(u, v + e) - H(u, v - e)) / (2 * e * s.rz)
      const n = new THREE.Vector3(-gx * c - gz * q, 1, gx * q - gz * c).normalize()
      nor.push(n.x, n.y, n.z)
      const cliff = Math.min(1, Math.max(0, (0.86 - n.y) * 4)), t = noise(u * 24 + s.seed, v * 24)
      col.push(tint[0] + cliff * cliffTint[0] + t * 0.06, tint[1] + cliff * cliffTint[1] + t * 0.055, tint[2] + cliff * cliffTint[2] + t * 0.03)
      if (i < nx && j < nz) { const a = b + j * (nx + 1) + i; idx.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2) }
    }
    for (const [tu, tv] of s.towns || []) {
      for (let k = 0; k < 90; k++) {
        const a = hash(k, s.seed) * 6.28, r = Math.sqrt(hash(s.seed, k)) * 0.13, u = tu + Math.cos(a) * r * 1.6 , v = tv + Math.sin(a) * r * 2
        const lx = u * s.rx, lz = v * s.rz, w = 3 + hash(k, 5) * 4
        boxes.push([s.x + lx * c + lz * q, seaY + H(u, v) + 1, s.z - lx * q + lz * c, w, 2.6 + hash(k, 8) * 3, w * 0.8, hash(k, 11) * 3])
      }
    }
  }
  // little cube houses, merged into the same mesh
  const cube = new THREE.BoxGeometry(1, 1, 1).toNonIndexed(), m = new THREE.Matrix4(), p = new THREE.Vector3(), n = new THREE.Vector3(), eul = new THREE.Euler(), quat = new THREE.Quaternion()
  for (const [x, y, z, w, h, d, r] of boxes) {
    quat.setFromEuler(eul.set(0, r, 0)); m.compose(p.set(x, y, z), quat, new THREE.Vector3(w, h, d)); const b = pos.length / 3
    for (let i = 0; i < cube.attributes.position.count; i++) { p.fromBufferAttribute(cube.attributes.position, i).applyMatrix4(m); n.fromBufferAttribute(cube.attributes.normal, i).applyQuaternion(quat); pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); col.push(0.88, 0.86, 0.82); idx.push(b + i) }
  }
  cube.dispose()
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx)
  const mat = new THREE.ShaderMaterial({
    vertexColors: true,
    uniforms: { uSun: { value: sky.sunDir } },
    vertexShader: 'varying vec3 vW, vN, vC; void main() { vC = color; vN = normal; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: sky.glsl + /* glsl */ `
      uniform vec3 uSun; varying vec3 vW, vN, vC;
      void main() {
        vec3 V = vW - cameraPosition; float d = length(V); V /= d; vec3 N = normalize(vN);
        vec3 c = vC * (${v3(ambient)} * (0.6 + 0.4 * N.y) + ${v3(sunColor)} * 2.2 * max(dot(N, uSun), 0.0));
        // denser haze low over the water, so ridgelines stack like paper cut-outs
        float h = max(vW.y - ${seaY.toFixed(1)}, 0.0), haze = 1.0 - exp(-d * ${haze.toFixed(6)});
        gl_FragColor = vec4(mix(c, skyAir(normalize(vec3(V.x, 0.015, V.z))), clamp(haze, 0.0, 0.97)), 1.0);
      }`
  })
  const mesh = new THREE.Mesh(g, mat)
  mesh.frustumCulled = false
  return mesh
}

// ---------- campfire: three crossed volumes of scrolling flame plus embers ----------
// size scales the flames (torches: 0.3), embers: false leaves out sparks and smoke, gain: brightness
export function createCampfire(pos, uTime, { size = 1, embers = true, gain = 1 } = {}) {
  const group = new THREE.Group()
  group.position.copy(pos)
  group.scale.setScalar(size)
  const geo = new THREE.PlaneGeometry(1.3, 1.75, 1, 1).translate(0, 0.86, 0)
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uTime },
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, // glows, yet still reads against a bright sea
    vertexShader: /* glsl */ `varying vec2 vUv; varying float vK;
      void main() { vUv = uv; vK = instanceMatrix[3][1] * 40.0;
        vec4 c = modelMatrix * instanceMatrix * vec4(0.0, position.y, 0.0, 1.0); vec3 r = normalize(cross(vec3(0.0, 1.0, 0.0), cameraPosition - c.xyz));
        c.xyz += r * position.x * length(modelMatrix[1].xyz); gl_Position = projectionMatrix * viewMatrix * c; }`,
    fragmentShader: /* glsl */ `varying vec2 vUv; varying float vK; uniform float uTime;
      float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      float fbm(vec2 p) { return n(p) * 0.55 + n(p * 2.1 + 3.0) * 0.28 + n(p * 4.3 + 7.0) * 0.17; }
      void main() {
        vec2 p = vec2((vUv.x - 0.5) * 2.0, vUv.y); float t = uTime * 1.5 + vK * 3.0;
        p.x += (fbm(vec2(p.x * 1.5 + vK, p.y * 2.2 - t)) - 0.5) * 0.85 * p.y;
        float f = fbm(vec2(p.x * 3.0 + vK * 5.0, p.y * 3.0 - t * 1.7));
        float w = mix(0.62, 0.10, pow(max(p.y, 0.0), 0.8));
        float a = smoothstep(w, w * 0.1, abs(p.x)) * smoothstep(1.0, 0.25, p.y + (1.0 - f) * 0.75) * smoothstep(0.0, 0.10, p.y);
        a *= 0.55 + f * 0.9;
        vec3 c = mix(vec3(0.95, 0.13, 0.015), vec3(1.7, 0.62, 0.10), smoothstep(0.15, 0.75, a)); c = mix(c, vec3(2.0, 1.35, 0.55), smoothstep(0.75, 1.2, a));
        gl_FragColor = vec4(c * a * ${(1.25 * gain).toFixed(4)}, min(a * 0.8, 0.9));
      }`
  })
  const flames = new THREE.InstancedMesh(geo, mat, 3), m = new THREE.Matrix4()
  for (let i = 0; i < 3; i++) flames.setMatrixAt(i, m.makeScale(0.8 + i * 0.12, 0.75 + (i % 2) * 0.2, 1).setPosition((i - 1) * 0.11, 0.05 + i * 0.012, (i % 2) * 0.1 - 0.05))
  flames.frustumCulled = false
  flames.renderOrder = 8
  group.add(flames)
  if (!embers) return { group, setHeight() {} }
  // embers and thin smoke share one point cloud: x = seed, kind in w
  const N = 40, seed = new Float32Array(N * 3)
  for (let i = 0; i < N; i++) seed.set([Math.random(), Math.random(), i < 30 ? 0 : 1], i * 3)
  const pg = new THREE.BufferGeometry()
  pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3)); pg.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3))
  const pm = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uTime, uH: { value: 720 } },
    vertexShader: /* glsl */ `attribute vec3 aSeed; uniform float uTime, uH; varying float vA, vKind;
      void main() { vKind = aSeed.z; float life = mix(1.7, 6.0, vKind), f = fract(uTime / life + aSeed.x), a = aSeed.y * 6.28;
        vec3 p = vec3(cos(a) * 0.12, 0.25, sin(a) * 0.12) + vec3(0.25 + sin(uTime * 2.0 + a * 3.0) * 0.14, mix(1.7, 3.6, vKind), 0.30 + cos(uTime * 1.6 + a * 5.0) * 0.14) * f * (1.0 + aSeed.y * 0.5);
        vA = mix(1.0 - f, sin(f * 3.14159) * 0.15, vKind); vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
        gl_PointSize = mix(0.022, 0.3 + f * 0.8, vKind) * uH * 0.7 / -mv.z; }`,
    fragmentShader: `varying float vA, vKind; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; float a = smoothstep(1.0, mix(0.2, 0.0, vKind), d) * vA; gl_FragColor = vec4(mix(vec3(4.0, 1.3, 0.25), vec3(0.62, 0.52, 0.50), vKind) * ${gain.toFixed(4)}, a); }`
  })
  const points = new THREE.Points(pg, pm)
  points.frustumCulled = false
  points.renderOrder = 9
  group.add(points)
  return { group, setHeight(h) { pm.uniforms.uH.value = h } }
}

// ---------- dust in the sunbeams and the odd petal, wrapped around the viewer ----------
export function createDrift(uTime, sunDir, { count = 260, petals = 45, dust = [1.5, 1.05, 0.62], petal = [0.72, 0.07, 0.30], strength = 1 } = {}) {
  const N = count, seed = new Float32Array(N * 4)
  for (let i = 0; i < N; i++) seed.set([Math.random(), Math.random(), Math.random(), i < N - petals ? 0 : 1], i * 4)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4))
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uTime, uH: { value: 720 }, uSun: { value: sunDir } },
    vertexShader: /* glsl */ `attribute vec4 aSeed; uniform float uTime, uH; uniform vec3 uSun; varying float vA, vKind, vR;
      void main() { vKind = aSeed.w; vec3 box = vec3(14.0, 5.0, 14.0);
        vec3 drift = vec3(0.10, -0.012, 0.16) * uTime + vec3(sin(uTime * 0.4 + aSeed.x * 40.0), sin(uTime * 0.3 + aSeed.y * 40.0) * 0.4, cos(uTime * 0.35 + aSeed.z * 40.0)) * 0.35;
        if (vKind > 0.5) drift = vec3(0.35, -0.42, 0.5) * uTime + vec3(sin(uTime * 1.6 + aSeed.x * 40.0), 0.0, cos(uTime * 1.3 + aSeed.z * 40.0)) * 0.3;
        vec3 p = cameraPosition + (fract(aSeed.xyz + (drift - cameraPosition) / box) - 0.5) * box;
        vec4 mv = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; float d = -mv.z;
        float toward = pow(max(dot(normalize(p - cameraPosition), uSun), 0.0), 3.0);
        vA = smoothstep(0.4, 1.4, d) * smoothstep(7.0, 3.5, d) * mix(0.05 + toward * 0.75, 0.85, vKind);
        vR = uTime * (1.5 + aSeed.x * 3.0) + aSeed.y * 6.28; gl_PointSize = mix(0.009 + 0.008 * aSeed.x, 0.05, vKind) * uH * 0.7 / d; }`,
    fragmentShader: `varying float vA, vKind, vR; void main() { vec2 q = (gl_PointCoord - 0.5) * 2.0; float a = smoothstep(1.0, 0.2, length(q));
      if (vKind > 0.5) { float c = cos(vR), s = sin(vR); q = mat2(c, -s, s, c) * q; q.y *= 1.5 + abs(sin(vR * 1.3)) * 2.5; a = step(length(q), 0.95); }
      gl_FragColor = vec4(mix(${v3(dust)}, ${v3(petal)} * (0.8 + 0.4 * sin(vR)), vKind), a * vA * ${strength.toFixed(3)}); }`
  })
  const points = new THREE.Points(g, m)
  points.frustumCulled = false
  points.renderOrder = 10
  return { points, setHeight(h) { m.uniforms.uH.value = h } }
}
