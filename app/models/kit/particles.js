import * as THREE from 'three'

// Small weather and water effects: splashes, breath and chimney smoke, falling snow, rain, fountains.

const v3 = (a) => a.map((v) => v.toFixed(4)).join(', ')

// smoke left behind by something that moves: emit(x, y, z) sets the source, puffs stay where they were born
export function createTrail({ count = 60, life = 9, size = [0.25, 2.4], rise = 0.5, wind = [0.3, 0, 0.1], color = [0.5, 0.5, 0.52], opacity = 0.3, order = 9 }) {
  const g = new THREE.BufferGeometry(), puff = puffTexture(), born = new Float32Array(count * 4).fill(-99), seed = new Float32Array(count)
  for (let i = 0; i < count; i++) seed[i] = Math.random()
  const attr = new THREE.BufferAttribute(born, 4).setUsage(THREE.DynamicDrawUsage)
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3)); g.setAttribute('aBorn', attr); g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1))
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uT: { value: 0 }, uH: { value: 720 }, tPuff: { value: puff } },
    vertexShader: /* glsl */ `attribute vec4 aBorn; attribute float aSeed; uniform float uT, uH; varying float vA; varying vec2 vR;
      void main() { float f = clamp((uT - aBorn.w) / ${life.toFixed(2)}, 0.0, 1.0), a = aSeed * 6.2832, e = 1.0 - (1.0 - f) * (1.0 - f);
        vec3 p = aBorn.xyz + vec3(${v3(wind)}) * f * ${life.toFixed(2)} + vec3(cos(a) * 0.35 * e, ${(rise * life).toFixed(3)} * e * (0.7 + 0.5 * aSeed), sin(a) * 0.35 * e);
        vA = f < 1.0 ? smoothstep(0.0, 0.06, f) * pow(1.0 - f, 1.5) * ${opacity.toFixed(3)} : 0.0; vR = vec2(cos(a + f * 2.0), sin(a + f * 2.0));
        vec4 mv = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = vA > 0.0 ? min(mix(${size[0].toFixed(3)}, ${size[1].toFixed(3)}, e) * uH * 0.7 / max(-mv.z, 0.1), 420.0) : 0.0; }`,
    fragmentShader: `uniform sampler2D tPuff; varying float vA; varying vec2 vR; void main() { vec2 q = (gl_PointCoord - 0.5) * 2.0; q = mat2(vR.x, -vR.y, vR.y, vR.x) * q; gl_FragColor = vec4(${v3(color)}, texture2D(tPuff, q * 0.5 + 0.5).r * vA); }`
  })
  const points = new THREE.Points(g, m)
  points.frustumCulled = false
  points.renderOrder = order
  points.layers.set(1)
  let next = 0, slot = 0
  return {
    points, setHeight(h) { m.uniforms.uH.value = h },
    emit(x, y, z, t) { if (t < next) return; next = t + life / count; born.set([x, y, z, t], slot * 4); slot = (slot + 1) % count; attr.needsUpdate = true },
    update(t) { m.uniforms.uT.value = t }, dispose() { puff.dispose() }
  }
}

// drops thrown up where something breaks the surface; fire(x, y, z, t, strength)
export function createSplash({ color = [1.25, 0.98, 0.88] } = {}) {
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
    fragmentShader: `varying float vA; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(${v3(color)}, smoothstep(1.0, 0.1, d) * vA); }`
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

// a ragged ball of vapour
function puffTexture(n = 64) {
  const d = new Uint8Array(n * n), h = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s) }
  const vn = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const u = (x + 0.5) / n * 2 - 1, v = (y + 0.5) / n * 2 - 1, r = Math.hypot(u, v), q = r + (vn(u * 2.4 + 5, v * 2.4 + 5) - 0.5) * 0.75 + (vn(u * 6 + 9, v * 6) - 0.5) * 0.25, a = Math.min(1, Math.max(0, (0.92 - q) / 0.85)) * Math.min(1, Math.max(0, (1 - r) * 6)); d[y * n + x] = 255 * a * a * (3 - 2 * a) }
  const t = new THREE.DataTexture(d, n, n, THREE.RedFormat)
  return Object.assign(t, { magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, needsUpdate: true })
}

// soft puffs that rise, swell and thin out. sources: [{ at: Vector3, rate }]; with burst = true a
// source only smokes after fire(i, t) (a whale's blow, a dog's breath)
export function createPuffs({ sources, per = 22, life = 9, size = [0.22, 1.5], rise = 0.62, wind = [0.35, 0, 0.22], spread = 0.12, color = [0.10, 0.13, 0.17], opacity = 0.34, burst = false, order = 9 }) {
  const n = sources.length, N = n * per, seed = new Float32Array(N * 4), at = sources.map((s) => s.clone()), born = new Float32Array(n).fill(-99)
  for (let i = 0; i < N; i++) seed.set([Math.random(), Math.random(), (i % per) / per, Math.floor(i / per)], i * 4)
  const g = new THREE.BufferGeometry(), puff = puffTexture()
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4))
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uT: { value: 0 }, uH: { value: 720 }, uAt: { value: at }, uBorn: { value: born }, tPuff: { value: puff } },
    vertexShader: /* glsl */ `attribute vec4 aSeed; uniform float uT, uH, uBorn[${n}]; uniform vec3 uAt[${n}]; varying float vA; varying vec2 vR;
      void main() { int s = int(aSeed.w + 0.5); float age = ${burst ? `(uT - uBorn[s]) / ${life.toFixed(2)} * (0.75 + aSeed.x * 0.5)` : `fract(uT / ${life.toFixed(2)} + aSeed.z)`}, f = clamp(age, 0.0, 1.0), a = aSeed.y * 6.2832, e = ${burst ? '1.0 - (1.0 - f) * (1.0 - f)' : 'f'};
        vec3 p = uAt[s] + vec3(${v3(wind)}) * f * f * ${life.toFixed(2)} + vec3(cos(a), 0.0, sin(a)) * ${spread.toFixed(3)} * (0.3 + e * 5.0) + vec3(sin(uT * 0.7 + a) * 0.10 * f, ${(rise * life).toFixed(3)} * e * (0.55 + 0.45 * aSeed.x), 0.0);
        vA = (age > 0.0 && age < 1.0 ? 1.0 : 0.0) * smoothstep(0.0, 0.10, f) * pow(1.0 - f, 1.4) * ${opacity.toFixed(3)}; vR = vec2(cos(a + f * 2.0), sin(a + f * 2.0));
        vec4 mv = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = vA > 0.0 ? min(mix(${size[0].toFixed(3)}, ${size[1].toFixed(3)}, e) * uH * 0.7 / max(-mv.z, 0.1), 420.0) : 0.0; }`,
    fragmentShader: `uniform sampler2D tPuff; varying float vA; varying vec2 vR; void main() { vec2 q = (gl_PointCoord - 0.5) * 2.0; q = mat2(vR.x, -vR.y, vR.y, vR.x) * q; gl_FragColor = vec4(${v3(color)}, texture2D(tPuff, q * 0.5 + 0.5).r * vA); }`
  })
  const points = new THREE.Points(g, m)
  points.frustumCulled = false
  points.renderOrder = order
  points.layers.set(1)
  return { points, at, setHeight(h) { m.uniforms.uH.value = h }, fire(i, t) { born[i] = t }, update(t) { m.uniforms.uT.value = t }, dispose() { puff.dispose() } }
}

// snow falling around the viewer; light: colour of a flake in open moonlight
export function createSnowfall(uTime, { count = 900, color = [0.30, 0.38, 0.47], box = [24, 11, 24], fall = 0.55, wind = [0.32, 0.18], size = 0.016 } = {}) {
  const seed = new Float32Array(count * 4)
  for (let i = 0; i < count * 4; i++) seed[i] = Math.random()
  const g = new THREE.BufferGeometry(), uH = { value: 720 }, uAmount = { value: 1 }
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4))
  const points = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uTime, uH, uAmount },
    vertexShader: /* glsl */ `attribute vec4 aSeed; uniform float uTime, uH, uAmount; varying float vA;
      void main() { vec3 box = vec3(${v3(box)}), v = vec3(${wind[0].toFixed(3)}, -${fall.toFixed(3)} * (0.6 + aSeed.w * 0.8), ${wind[1].toFixed(3)});
        vec3 drift = v * uTime + vec3(sin(uTime * 0.7 + aSeed.x * 40.0), 0.0, cos(uTime * 0.6 + aSeed.z * 40.0)) * 0.35;
        vec3 p = cameraPosition + (fract(aSeed.xyz + (drift - cameraPosition) / box) - 0.5) * box; vec4 mv = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; float d = max(-mv.z, 0.05);
        float s = ${size.toFixed(4)} * (0.6 + aSeed.w) * uH * 0.7 / d; gl_PointSize = clamp(s, 1.6, 9.0); vA = smoothstep(0.5, 1.6, d) * smoothstep(${(box[0] / 2).toFixed(1)}, ${(box[0] / 3).toFixed(1)}, d) * min(1.0, s / 1.6) * uAmount * 0.85; }`,
    fragmentShader: `varying float vA; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(${v3(color)}, smoothstep(1.0, 0.25, d) * vA); }`
  }))
  points.frustumCulled = false
  points.renderOrder = 10
  points.layers.set(1)
  return { points, amount: uAmount, setHeight(h) { uH.value = h } }
}

// rain around the viewer as thin streaks; roofs: boxes [x1, x2, y1, y2, z1, z2] that keep it out
export function createRain(uTime, { count = 5000, color = [0.15, 0.15, 0.19], box = [22, 12, 22], fall = 9, wind = [0.7, 0.3], length = 0.42, width = 0.0016, roofs = [] } = {}) {
  const seed = new Float32Array(count * 4), n = Math.max(1, roofs.length), lo = [], hi = []
  for (let i = 0; i < count * 4; i++) seed[i] = Math.random()
  for (let i = 0; i < n; i++) { const r = roofs[i] || [0, 0, 0, 0, 0, 0]; lo.push(new THREE.Vector3(r[0], r[2], r[4])); hi.push(new THREE.Vector3(r[1], r[3], r[5])) }
  const g = new THREE.InstancedBufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3))
  g.setIndex([0, 1, 2, 0, 2, 3])
  g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4))
  g.instanceCount = count
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uTime, uLo: { value: lo }, uHi: { value: hi } },
    vertexShader: /* glsl */ `attribute vec4 aSeed; uniform float uTime; uniform vec3 uLo[${n}], uHi[${n}]; varying float vA; varying vec2 vQ;
      void main() { vec3 box = vec3(${v3(box)}), v = vec3(${wind[0].toFixed(3)}, -${fall.toFixed(3)}, ${wind[1].toFixed(3)}) * (0.8 + aSeed.w * 0.45), c = cameraPosition + vec3(0.0, 1.5, 0.0);
        vec3 p = c + (fract(aSeed.xyz + (v * uTime - c) / box) - 0.5) * box, dir = normalize(v), toEye = cameraPosition - p; float d = length(toEye); vec3 side = normalize(cross(dir, toEye) + 1e-5);
        vA = smoothstep(0.9, 3.0, d) * smoothstep(${(box[0] / 2).toFixed(1)}, ${(box[0] / 3.4).toFixed(1)}, d) * step(0.02, p.y);
        for (int i = 0; i < ${n}; i++) { vec3 a = step(uLo[i], p) * step(p, uHi[i]); vA *= 1.0 - a.x * a.y * a.z; }
        vQ = position.xy; p += side * position.x * max(${width.toFixed(4)}, d * 0.0007) - dir * position.y * ${length.toFixed(3)} * (0.6 + aSeed.w * 0.7); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); if (vA <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`,
    fragmentShader: `varying float vA; varying vec2 vQ; void main() { gl_FragColor = vec4(vec3(${v3(color)}) * vA * max(1.0 - abs(vQ.x), 0.0) * max(vQ.y * (1.0 - vQ.y), 0.0) * 4.0, 1.0); }`
  }))
  mesh.frustumCulled = false
  mesh.renderOrder = 10
  mesh.layers.set(1)
  return { mesh }
}

// fountain jets. list: [{ from: [x, y, z], to: [x, z], top (rise in metres), n (drops), spread }]
export function createJets(uTime, list, { color = [0.55, 0.95, 1.1], size = 0.075, floor = 0 } = {}) {
  const N = list.reduce((a, j) => a + (j.n || 90), 0), from = new Float32Array(N * 3), vel = new Float32Array(N * 3), seed = new Float32Array(N * 2), G = 9.8
  let k = 0
  for (const j of list) for (let i = 0; i < (j.n || 90); i++, k++) {
    const up = Math.sqrt(2 * G * j.top) * (0.97 + Math.random() * 0.06), life = (up + Math.sqrt(Math.max(0, up * up + 2 * G * (j.from[1] - floor)))) / G, s = j.spread ?? 0.05
    from.set(j.from, k * 3)
    vel.set([(j.to[0] - j.from[0]) / life + (Math.random() - 0.5) * s, up, (j.to[1] - j.from[2]) / life + (Math.random() - 0.5) * s], k * 3)
    seed.set([Math.random(), life], k * 2)
  }
  const g = new THREE.BufferGeometry(), uH = { value: 720 }
  g.setAttribute('position', new THREE.BufferAttribute(from, 3)); g.setAttribute('aVel', new THREE.BufferAttribute(vel, 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 2))
  g.computeBoundingSphere()
  g.boundingSphere.radius += 6
  const points = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uTime, uH },
    vertexShader: `attribute vec3 aVel; attribute vec2 aSeed; uniform float uTime, uH; varying float vA; void main() { float f = fract(uTime / aSeed.y + aSeed.x), t = f * aSeed.y; vec3 p = position + aVel * t + vec3(0.0, -4.9 * t * t, 0.0); vec4 mv = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = clamp(${size.toFixed(4)} * (0.6 + f * 0.9) * uH * 0.7 / max(-mv.z, 0.1), 1.2, 40.0); vA = smoothstep(0.0, 0.03, f) * (0.75 - 0.45 * f); }`,
    fragmentShader: `varying float vA; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(${v3(color)}, smoothstep(1.0, 0.2, d) * vA); }`
  }))
  points.renderOrder = 7
  return { points, setHeight(h) { uH.value = h } }
}
