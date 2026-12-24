import * as THREE from 'three'
import { SKY_NOISE } from './sky'

// Night sky pieces drawn over a baked sky: sharp twinkling stars, a moon disc, moving aurora.
// All sit at the far plane, follow the camera, and appear in mirrors (layer 0).

const FAR = 'vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(dir, 1.0); gl_Position = p.xyww;'

function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 } }

// pole: axis of a denser band (the Milky Way); avoid: direction that stays empty (the moon)
export function createStars({ count = 5200, uTime, pole = [0.72, 0.42, -0.55], band = 0.35, avoid, minY = 0, brightness = 1, twinkle = 0.35, seed = 7 }) {
  const r = rng(seed), axis = new THREE.Vector3(...pole).normalize(), d = new THREE.Vector3(), pos = [], look = [], col = new THREE.Color()
  for (let i = 0; pos.length < count * 3 && i < count * 12; i++) {
    const y = r() * 2 - 1, a = r() * Math.PI * 2, q = Math.sqrt(1 - y * y)
    d.set(Math.cos(a) * q, y, Math.sin(a) * q)
    if (d.y < minY || (avoid && d.dot(avoid) > 0.9975)) continue
    const b = d.dot(axis)
    if (r() > 1 - band + band * Math.exp(-b * b * 18) * 2.2) continue
    pos.push(d.x, d.y, d.z)
    const m = Math.pow(r(), 7), t = r()
    col.setRGB(1, 0.80, 0.60).lerp(new THREE.Color(0.66, 0.80, 1), t < 0.2 ? t : 0.45 + t * 0.55)
    look.push(col.r, col.g, col.b, 0.07 + m)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('aLook', new THREE.Float32BufferAttribute(look, 4))
  const uH = { value: 720 }
  const points = new THREE.Points(g, new THREE.ShaderMaterial({
    name: 'Stars', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime, uH },
    vertexShader: `attribute vec4 aLook; uniform float uTime, uH; varying vec3 vC;
      void main() { vec3 dir = position; ${FAR} float h = clamp(position.y, 0.0, 1.0), m = aLook.a, s = sin(uTime * (1.3 + fract(position.x * 91.7) * 3.2) + position.z * 400.0);
        gl_PointSize = max((1.15 + m * 3.2) * uH / 900.0, 1.2);
        vC = aLook.rgb * m * ${brightness.toFixed(3)} * 2.4 * (1.0 + s * ${twinkle.toFixed(3)} * (1.4 - h)) * ${minY < -0.5 ? '1.0' : 'smoothstep(0.015, 0.20, position.y)'}; }`,
    fragmentShader: 'varying vec3 vC; void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; float d = dot(q, q); gl_FragColor = vec4(vC * exp(-d * 2.8) * step(d, 1.0), 1.0); }'
  }))
  points.frustumCulled = false
  points.renderOrder = -4
  return { points, setHeight(h) { uH.value = h } }
}

// a cratered moon; radius in radians
export function createMoon({ dir, radius = 0.036, brightness = 1.35 }) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    name: 'Moon', transparent: true, depthWrite: false, uniforms: { uDir: { value: dir } },
    vertexShader: `uniform vec3 uDir; varying vec2 vQ; void main() { vQ = position.xy * 1.04; vec3 r = normalize(cross(vec3(0.0, 1.0, 0.0), -uDir)), u = cross(-uDir, r); u = cross(r, -uDir) * sign(cross(r, -uDir).y); vec3 dir = uDir + (r * vQ.x + u * vQ.y) * ${radius.toFixed(5)}; ${FAR} }`,
    fragmentShader: `${SKY_NOISE}varying vec2 vQ;
      float crater(vec2 q, vec2 c, float r) { float d = length(q - c) / r; return smoothstep(1.25, 1.0, d) * (smoothstep(0.55, 0.95, d) * 0.55 - (1.0 - smoothstep(0.4, 0.9, d)) * 0.16); }
      void main() { float a = length(vQ); if (a > 1.02) discard; float z = sqrt(max(1.0 - a * a, 0.0)); vec2 q = vQ / (0.62 + 0.38 * z);
        float maria = smoothstep(0.46, 0.60, fbm(q * 1.25 + 3.7) + 0.10 * (q.y - q.x)), g = fbm(q * 6.0 + 2.0), g2 = fbm(q * 19.0); vec3 m = mix(vec3(1.0, 0.965, 0.90), vec3(0.47, 0.50, 0.57), maria * 0.78) * (0.66 + g * 0.42 + g2 * 0.26);
        for (int i = 0; i < 16; i++) { float f = float(i); vec2 c = vec2(h21(vec2(f, 1.0)), h21(vec2(f, 7.0))) * 1.8 - 0.9; m *= 1.0 + crater(q, c, 0.03 + 0.09 * pow(h21(vec2(f, 3.0)), 2.0)) * 0.6; }
        vec2 t = q - vec2(0.14, -0.62); float r = length(t); m += (exp(-r * r * 160.0) * 0.4 + 0.22 * smoothstep(0.62, 0.95, vn(vec2(atan(t.y, t.x) * 4.0 + 9.0, 1.0))) * exp(-r * 2.4)) * vec3(1.0, 0.98, 0.94);
        gl_FragColor = vec4(m * (0.62 + 0.38 * z) * ${brightness.toFixed(3)}, smoothstep(1.02, 0.985, a)); }`
  }))
  mesh.frustumCulled = false
  mesh.renderOrder = -3
  return mesh
}

// Aurora curtains hang on wavy lines across a plane overhead; light climbs from their lower edge.
// aurora(d, t) needs SKY_NOISE and is shared with baked skies.
export const auroraGLSL = (steps, gain) => /* glsl */ `
float auroraEdge(vec2 p, float k, float t) { return p.y - (k * 1.35 - 1.25 + vn(vec2(p.x * 0.50 + k * 9.0, t * 0.018 + k)) * 2.3 + vn(vec2(p.x * 1.6 + t * 0.022, k * 5.0)) * 0.62 + (vn(vec2(p.x * 4.4 - t * 0.05, k * 3.0 + t * 0.02)) - 0.5) * 0.13); }
vec3 aurora(vec3 d, float t) {
  if (d.y < 0.012) return vec3(0.0);
  vec3 sum = vec3(0.0); vec2 base = mat2(0.94, 0.34, -0.34, 0.94) * vec2(d.x, -d.z) / (d.y + 0.055) * 0.60; float dither = h21(d.xz * 917.0);
  for (int i = 0; i < ${steps}; i++) {
    float h = (float(i) + dither) / float(${steps}), z = 1.0 + h * (0.55 + h * 1.25); vec2 p = base * z; float glow = 0.0;
    for (int k = 0; k < 3; k++) {
      float fk = float(k), q = auroraEdge(p, fk, t), w = 0.034 + 0.060 * h;
      if (abs(q) > w * 3.2) continue;
      float a = vn(vec2(p.x * 13.0 + fk * 13.0 + t * 0.10, t * 0.11)), b = vn(vec2(p.x * 47.0 - t * 0.2, fk + t * 0.2)), rays = 0.22 + 1.35 * a * a + 0.85 * b * b * b;
      float patchy = smoothstep(0.24, 0.62, vn(vec2(p.x * 0.42 + fk * 4.0 - t * 0.012, fk * 3.0 + t * 0.01)));
      glow += exp(-q * q / (w * w)) * mix(0.55, rays, smoothstep(0.0, 0.08, h)) * patchy * (1.0 - fk * 0.24) * exp(-h * (3.5 - 1.9 * a));
    }
    vec3 c = mix(vec3(0.05, 1.0, 0.40), vec3(0.08, 0.66, 0.74), smoothstep(0.16, 0.52, h)); c = mix(c, vec3(0.62, 0.14, 0.62), smoothstep(0.40, 0.90, h)); c = mix(vec3(0.42, 0.62, 0.40), c, smoothstep(0.0, 0.05, h));
    sum += c * glow * smoothstep(0.0, 0.05, h);
  }
  return sum * smoothstep(0.012, 0.13, d.y) * ${(gain / steps).toFixed(5)};
}
`

// The curtains are drawn into a sky-dome texture, one strip per frame; the picture on screen glides
// from one finished texture to the next, so the cost stays small and constant.
export function createAurora(renderer, { size = 896, strips = 14, steps = 40, gain = 9, strength = 1, speed = 1, start = 40 } = {}) {
  const make = () => new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, depthBuffer: false })
  const rts = [make(), make(), make()], uT = { value: start }, uniforms = { tA: { value: rts[0].texture }, tB: { value: rts[1].texture }, uMix: { value: 0 }, uGain: { value: strength } }
  const paint = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, toneMapped: false, uniforms: { uT }, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `${SKY_NOISE}${auroraGLSL(steps, gain)}uniform float uT; varying vec2 vUv; void main() { vec2 q = (vUv * 2.0 - 1.0) * 1.02; float r = dot(q, q); gl_FragColor = vec4(r < 1.0 ? max(aurora(normalize(vec3(2.0 * q.x, 1.0 - r, 2.0 * q.y)), uT), vec3(0.0)) : vec3(0.0), 1.0); }`
  })
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), paint), qs = new THREE.Scene(), qc = new THREE.Camera()
  quad.frustumCulled = false
  qs.add(quad)
  const draw = (rt, a, b) => {
    const prev = renderer.getRenderTarget(), auto = renderer.autoClear
    renderer.autoClear = false
    rt.scissorTest = true
    rt.scissor.set(0, a, size, b - a)
    renderer.setRenderTarget(rt)
    renderer.render(qs, qc)
    renderer.setRenderTarget(prev)
    renderer.autoClear = auto
  }
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 24, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.ShaderMaterial({
    name: 'Aurora', side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms,
    vertexShader: `varying vec3 vDir; void main() { vDir = position; vec3 dir = position; ${FAR} }`,
    fragmentShader: 'uniform sampler2D tA, tB; uniform float uMix, uGain; varying vec3 vDir; void main() { vec3 d = normalize(vDir); vec2 uv = d.xz / (1.0 + max(d.y, 0.0)) / 1.02 * 0.5 + 0.5; gl_FragColor = vec4(mix(texture2D(tA, uv).rgb, texture2D(tB, uv).rgb, uMix) * uGain, 1.0); }'
  }))
  mesh.frustumCulled = false
  mesh.renderOrder = -2
  const STEP = 1.1 // seconds of sky time between two pictures
  let strip = 0, shown = 0, time = start
  draw(rts[0], 0, size)
  uT.value = time += STEP * speed
  draw(rts[1], 0, size)
  uT.value = time += STEP * speed
  return {
    mesh,
    update(t, dt) {
      const h = size / strips
      if (strip < strips) { draw(rts[2], Math.floor(strip * h), Math.floor((strip + 1) * h)); strip++ }
      shown += dt / STEP
      if (shown >= 1 && strip >= strips) {
        rts.push(rts.shift())
        uniforms.tA.value = rts[0].texture
        uniforms.tB.value = rts[1].texture
        shown = 0
        strip = 0
        uT.value = time += STEP * speed
      }
      uniforms.uMix.value = Math.min(shown, 1)
    },
    dispose() { rts.forEach((r) => r.dispose()); paint.dispose(); quad.geometry.dispose(); mesh.geometry.dispose(); mesh.material.dispose() }
  }
}
