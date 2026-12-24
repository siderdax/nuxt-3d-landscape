import * as THREE from 'three'

// The bodies outside the glass: a ringed gas giant (north), the home world with its night side
// lit by cities (south, below the hangar), an ice moon (east) and a spiral galaxy (west).
// Surfaces are painted once on the GPU into textures; lighting is analytic, so the giant throws
// its shadow over the rings and the rings throw theirs over the clouds.

const NOISE3 = /* glsl */ `
float h31(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
float vn3(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(mix(h31(i), h31(i + vec3(1, 0, 0)), f.x), mix(h31(i + vec3(0, 1, 0)), h31(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(h31(i + vec3(0, 0, 1)), h31(i + vec3(1, 0, 1)), f.x), mix(h31(i + vec3(0, 1, 1)), h31(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float fb3(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 6; i++) { s += a * vn3(p); p = p * 2.03 + vec3(7.1, 3.7, 5.3); a *= 0.5; } return s; }
float rdg(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 6; i++) { s += a * (1.0 - abs(vn3(p) * 2.0 - 1.0)); p = p * 2.07 + vec3(3.1, 9.7, 1.3); a *= 0.5; } return s; }
`
// paints vec4 surf(vec3 p) (p on the unit sphere) into an equirectangular texture
function paint(renderer, w, h, glsl, { flat = false, colorSpace = THREE.SRGBColorSpace } = {}) {
  const rt = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter })
  Object.assign(rt.texture, { colorSpace, wrapS: flat ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping, anisotropy: 4 })
  const m = new THREE.ShaderMaterial({
    toneMapped: false, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `${NOISE3}\n${glsl}\nvarying vec2 vUv; void main() { ${flat ? 'gl_FragColor = surf(vUv);' : 'float a = vUv.x * 6.2831853, b = (vUv.y - 0.5) * 3.14159265; gl_FragColor = surf(vec3(-cos(a) * cos(b), sin(b), sin(a) * cos(b)));'} }`
  })
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m), s = new THREE.Scene(), prev = renderer.getRenderTarget()
  s.add(quad)
  renderer.setRenderTarget(rt)
  renderer.render(s, new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1))
  renderer.setRenderTarget(prev)
  quad.geometry.dispose()
  m.dispose()
  return rt
}

const GIANT = /* glsl */ `
vec4 surf(vec3 p) {
  float lat = p.y; vec3 q = p * vec3(2.0, 5.0, 2.0);
  // jets shear the clouds: turbulence is strongest where neighbouring bands meet
  float shear = fb3(q * 1.6 + 3.0) - 0.5, curl = fb3(vec3(p.x * 6.0, p.y * 22.0, p.z * 6.0) + shear * 3.0) - 0.5, fine = fb3(vec3(p.x * 14.0, p.y * 60.0, p.z * 14.0) + curl * 5.0) - 0.5;
  float y = lat + shear * 0.045 + curl * 0.030 + fine * 0.010;
  float b1 = sin(y * 21.0 + 0.7) * 0.5 + 0.5, b2 = sin(y * 47.0 + 2.1) * 0.5 + 0.5, b3 = vn3(vec3(4.0, y * 34.0, 9.0));
  vec3 cream = vec3(0.88, 0.75, 0.58), rust = vec3(0.62, 0.32, 0.19), sand = vec3(0.80, 0.56, 0.37), slate = vec3(0.42, 0.40, 0.46), rose = vec3(0.72, 0.42, 0.38);
  vec3 c = mix(sand, cream, smoothstep(0.35, 0.75, b1)); c = mix(c, rust, smoothstep(0.58, 0.92, b2) * smoothstep(0.65, 0.25, b1) * 0.85); c = mix(c, rose, smoothstep(0.55, 0.85, b3) * 0.45);
  c = mix(c, slate, smoothstep(0.52, 0.86, abs(lat)) * 0.75); c *= 0.88 + fine * 0.55 + curl * 0.35;
  // the great oval and its wake, plus a string of white ovals
  vec3 o = normalize(vec3(0.62, -0.36, 0.70)); vec3 e = p - o; float d = length(vec3(e.x, e.y * 2.1, e.z)), sw = fb3(vec3(d * 34.0 - atan(e.y * 2.0, dot(e, normalize(cross(o, vec3(0.0, 1.0, 0.0))))) * 1.6, 2.0, 1.0));
  c = mix(c, mix(vec3(0.66, 0.24, 0.14), vec3(0.90, 0.60, 0.42), sw), smoothstep(0.30, 0.20, d)); c = mix(c, cream * 1.08, smoothstep(0.05, 0.0, abs(d - 0.305)) * 0.6);
  for (int i = 0; i < 6; i++) { float a = 1.0 + float(i) * 0.62; vec3 w = p - normalize(vec3(cos(a), 0.52, sin(a))); float r = length(vec3(w.x, w.y * 1.8, w.z)); c = mix(c, cream * 1.12, smoothstep(0.075, 0.045, r) * 0.8); }
  return vec4(clamp(c, 0.0, 1.0), 1.0);
}`
const HOME = /* glsl */ `
vec4 surf(vec3 p) {
  vec3 w = vec3(fb3(p * 1.7 + 3.0), fb3(p * 1.7 + 13.0), fb3(p * 1.7 + 23.0)) - 0.5; float h = fb3(p * 1.55 + w * 1.4 + 31.0) + (rdg(p * 5.0 + w) - 0.55) * 0.14, land = smoothstep(0.500, 0.512, h), lat = abs(p.y);
  float dry = fb3(p * 3.1 + 50.0); vec3 sea = mix(vec3(0.010, 0.045, 0.105), vec3(0.030, 0.16, 0.20), smoothstep(0.44, 0.505, h)), veg = mix(vec3(0.045, 0.095, 0.030), vec3(0.30, 0.22, 0.115), smoothstep(0.40, 0.60, dry + (0.35 - abs(lat - 0.36)) * 0.35));
  veg = mix(veg, vec3(0.24, 0.20, 0.17), smoothstep(0.58, 0.66, h)); vec3 c = mix(sea, veg, land); c = mix(c, vec3(0.80, 0.86, 0.92), smoothstep(0.80, 0.88, lat + (dry - 0.5) * 0.25));
  // city lights cluster along coasts, kept in alpha
  float coast = smoothstep(0.505, 0.530, h) * smoothstep(0.60, 0.52, h), town = pow(vn3(p * 60.0), 5.0) * 1.6 + pow(vn3(p * 150.0), 6.0) * 1.3, net = smoothstep(0.90, 0.985, rdg(p * 26.0 + 4.0) * 1.12);
  return vec4(c, clamp(land * smoothstep(0.80, 0.6, lat) * (0.25 + coast) * smoothstep(0.42, 0.62, fb3(p * 7.0 + 70.0)) * (town + net * 0.35) * 1.9, 0.0, 1.0));
}`
const CLOUDS = /* glsl */ `
vec4 surf(vec3 p) {
  vec3 w = vec3(fb3(p * 2.0 + 5.0), fb3(p * 2.0 + 15.0), fb3(p * 2.0 + 25.0)) - 0.5; float s = 0.0;
  for (int i = 0; i < 5; i++) { float a = float(i) * 1.7 + 0.6; vec3 c = normalize(vec3(cos(a), i == 2 ? 0.15 : (mod(float(i), 2.0) < 0.5 ? 0.55 : -0.5), sin(a))), e = p - c; float d = length(e), t = 2.6 * exp(-d * 5.0); vec3 q = e * cos(t) + cross(c, e) * sin(t); w += q * exp(-d * 4.0) * 1.6; s += exp(-d * d * 26.0) * 0.16; }
  float n = fb3(p * vec3(2.6, 4.2, 2.6) + w * 2.4 + 60.0), f = fb3(p * 11.0 + w * 4.0 + 90.0); return vec4(vec3(smoothstep(0.46, 0.74, n + (f - 0.5) * 0.35 + s)), 1.0);
}`
const MOON = /* glsl */ `
vec4 surf(vec3 p) {
  float n = fb3(p * 2.2 + 4.0), f = fb3(p * 9.0), cr = 0.0; vec3 c = mix(vec3(0.60, 0.68, 0.76), vec3(0.86, 0.88, 0.90), n); c = mix(c, vec3(0.38, 0.40, 0.44), smoothstep(0.50, 0.66, fb3(p * 1.7 + 20.0)) * 0.7);
  float k = rdg(p * 3.4 + (n - 0.5) * 1.2); c = mix(c, vec3(0.40, 0.26, 0.20), smoothstep(0.80, 0.90, k) * 0.55); // rusty fractures in the ice
  for (int i = 0; i < 46; i++) { float u = float(i); vec3 o = normalize(vec3(h31(vec3(u, 1.0, 2.0)), h31(vec3(u, 3.0, 4.0)), h31(vec3(u, 5.0, 6.0))) * 2.0 - 1.0); float r = 0.03 + 0.17 * pow(h31(vec3(u, 7.0, 8.0)), 3.0), d = length(p - o) / r; if (d > 3.0) continue; cr += smoothstep(1.20, 1.0, d) * (smoothstep(0.6, 0.98, d) * 0.40 - (1.0 - smoothstep(0.5, 0.92, d)) * 0.20) + exp(-d * 1.6) * smoothstep(1.0, 1.3, d) * (0.10 + 0.20 * vn3(normalize(p - o) * 9.0)); }
  return vec4(clamp(c * (0.80 + f * 0.36) + cr, 0.0, 1.0), 1.0);
}`
const RINGS = /* glsl */ `
vec4 surf(vec2 uv) {
  float r = uv.x, n = fb3(vec3(r * 40.0, 1.0, 2.0)), f = vn3(vec3(r * 420.0, 3.0, 4.0)), g = vn3(vec3(r * 150.0, 8.0, 4.0));
  float a = smoothstep(0.0, 0.05, r) * (0.18 + 0.30 * n); a = mix(a, 0.55 + 0.45 * g, smoothstep(0.16, 0.20, r)); a *= 0.62 + 0.38 * f; a *= 1.0 - 0.94 * smoothstep(0.012, 0.004, abs(r - 0.615)); a *= 1.0 - 0.985 * (smoothstep(0.640, 0.648, r) - smoothstep(0.688, 0.696, r));
  a *= mix(1.0, 0.62 + 0.3 * n, step(0.69, r)); a *= 1.0 - smoothstep(0.95, 0.972, r) * (1.0 - smoothstep(0.986, 0.990, r) * 0.3); a *= 1.0 - smoothstep(0.995, 1.0, r); a *= 1.0 - 0.9 * smoothstep(0.006, 0.002, abs(r - 0.885));
  vec3 c = mix(vec3(0.62, 0.50, 0.42), vec3(0.96, 0.88, 0.76), g * 0.6 + n * 0.5); return vec4(mix(c, vec3(0.80, 0.80, 0.86), smoothstep(0.7, 1.0, r) * 0.4), clamp(a, 0.0, 1.0));
}`
const SPIRAL = /* glsl */ `
vec4 surf(vec2 uv) {
  vec2 q = (uv - 0.5) * 2.0; float r = length(q), a = atan(q.y, q.x), lg = log(max(r, 0.02)); float n = fb3(vec3(q * 7.0, 2.0)), f = fb3(vec3(q * 24.0, 5.0)), s = a * 2.0 - lg * 5.2 + (n - 0.5) * 1.5;
  float arm = pow(0.5 + 0.5 * cos(s), 2.2), lane = pow(0.5 + 0.5 * cos(s + 1.05 + (f - 0.5) * 1.2), 5.0), disc = exp(-r * 3.1) * smoothstep(1.0, 0.62, r), core = exp(-r * r * 90.0) + exp(-r * 11.0) * 0.7;
  float knots = smoothstep(0.60, 0.82, f) * arm * smoothstep(0.08, 0.25, r), star = pow(vn3(vec3(q * 190.0, 1.0)), 14.0) * 3.0;
  vec3 c = vec3(1.0, 0.80, 0.55) * core * 1.5 + mix(vec3(0.90, 0.72, 0.60), vec3(0.42, 0.60, 1.0), smoothstep(0.05, 0.45, r)) * disc * (0.20 + arm * 1.5) * (0.55 + n * 0.9); c *= 1.0 - lane * 0.62 * smoothstep(0.04, 0.14, r) * smoothstep(0.9, 0.5, r); c += vec3(1.0, 0.28, 0.42) * knots * disc * 1.6 + vec3(0.8, 0.88, 1.0) * star * disc;
  return vec4(sqrt(clamp(c * 0.5, 0.0, 1.0)), 1.0);
}`

const VERT = 'varying vec3 vN, vP; varying vec2 vUv; void main() { vUv = uv; vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }'
const v3 = (v) => `vec3(${[v.x, v.y, v.z].map((n) => n.toFixed(6)).join(', ')})`

export function createPlanets(renderer, sun, uTime) {
  const group = new THREE.Group(), owned = [], S = v3(sun), spin = []
  const tex = (...a) => { const rt = paint(renderer, ...a); owned.push(rt); return rt.texture }
  const add = (geo, mat, pos, order, tilt) => { const m = new THREE.Mesh(geo, mat); m.position.copy(pos); if (tilt) m.quaternion.copy(tilt); m.renderOrder = order; m.matrixAutoUpdate = true; group.add(m); return m }
  const at = (az, el, d) => { const a = THREE.MathUtils.degToRad(az), e = THREE.MathUtils.degToRad(el); return new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)).multiplyScalar(d) }

  // ---------- the giant and its rings ----------
  const D = 2600, C = at(-21, 21, D), R = 560, up = new THREE.Vector3(0.40, 0.80, 0.36).normalize(), tilt = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), up), RI = 1.28 * R, RO = 2.32 * R
  const rings = tex(1024, 4, RINGS, { flat: true }), U = { uTime, tMap: { value: tex(2048, 1024, GIANT) }, tRing: { value: rings } }
  const ringAt = `float ringA(vec3 p) { float r = (length(p) - ${RI.toFixed(2)}) / ${(RO - RI).toFixed(2)}; return r > 0.0 && r < 1.0 ? texture2D(tRing, vec2(r, 0.5)).a : 0.0; }`
  const giant = add(new THREE.SphereGeometry(R, 96, 64), new THREE.ShaderMaterial({
    name: 'Giant', uniforms: U, vertexShader: VERT,
    fragmentShader: `uniform sampler2D tMap, tRing; varying vec3 vN, vP; varying vec2 vUv; const vec3 S = ${S}, UPV = ${v3(up)}, C = ${v3(C)}; ${ringAt}
      void main() { vec3 n = normalize(vN), V = normalize(cameraPosition - vP), c = texture2D(tMap, vUv).rgb; float nl = dot(n, S), nv = clamp(dot(n, V), 0.0, 1.0), day = smoothstep(-0.10, 0.30, nl) * (0.25 + 0.75 * clamp(nl, 0.0, 1.0));
        vec3 q = vP - C; float t = -dot(q, UPV) / dot(S, UPV); float sh = t > 0.0 ? 1.0 - 0.80 * ringA(q + S * t) : 1.0; vec3 col = c * c * vec3(1.35, 1.25, 1.18) * day * sh * (0.55 + 0.45 * pow(nv, 0.6)) * 1.25;
        col += vec3(1.0, 0.36, 0.14) * smoothstep(-0.16, 0.02, nl) * smoothstep(0.26, 0.02, nl) * 0.07 + vec3(0.95, 0.70, 0.48) * pow(1.0 - nv, 4.0) * day * 0.55 + c * 0.010 * (1.0 - day); gl_FragColor = vec4(col, 1.0); }`
  }), C, -3, tilt)
  spin.push([giant, up, 0.0035])
  const ringGeo = new THREE.RingGeometry(RI, RO, 220, 1).rotateX(-Math.PI / 2)
  add(ringGeo, new THREE.ShaderMaterial({
    name: 'Rings', transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { tRing: { value: rings } }, vertexShader: VERT,
    fragmentShader: `uniform sampler2D tRing; varying vec3 vN, vP; const vec3 S = ${S}, C = ${v3(C)}, UPV = ${v3(up)};
      void main() { vec3 q = vP - C, V = normalize(cameraPosition - vP); float r = (length(q) - ${RI.toFixed(2)}) / ${(RO - RI).toFixed(2)}; vec4 t = texture2D(tRing, vec2(r, 0.5)); float b = dot(q, S), d = length(q - S * b), sh = b < 0.0 ? smoothstep(${(R * 0.975).toFixed(2)}, ${(R * 1.02).toFixed(2)}, d) : 1.0;
        float lit = sign(dot(V, UPV)) == sign(dot(S, UPV)) ? 1.0 : 0.45, fwd = pow(clamp(dot(-V, S), 0.0, 1.0), 6.0); gl_FragColor = vec4(t.rgb * t.rgb * (0.62 * lit + fwd * 0.8) * (0.02 + 0.98 * sh) * 1.5, t.a * 0.94); }`
  }), C, -2, tilt)
  // shepherd moons travelling with the rings
  for (const [a, k, r] of [[0.7, 2.62, 11], [2.9, 3.0, 17], [4.6, 1.17, 6]]) { const p = new THREE.Vector3(Math.cos(a) * R * k, 0, Math.sin(a) * R * k).applyQuaternion(tilt).add(C); add(new THREE.SphereGeometry(r, 24, 16), new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: `varying vec3 vN; void main() { gl_FragColor = vec4(vec3(0.62, 0.56, 0.50) * max(dot(normalize(vN), ${S}), 0.0), 1.0); }` }), p, -3) }

  // ---------- home world ----------
  const HC = at(163, -30, 2900), HR = 1330, hUp = new THREE.Vector3(-0.32, 0.92, 0.22).normalize(), hTilt = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), hUp)
  const home = add(new THREE.SphereGeometry(HR, 160, 100), new THREE.ShaderMaterial({
    name: 'Home', uniforms: { uTime, tMap: { value: tex(2048, 1024, HOME) }, tCloud: { value: tex(2048, 1024, CLOUDS, { colorSpace: THREE.NoColorSpace }) } }, vertexShader: VERT,
    fragmentShader: `uniform sampler2D tMap, tCloud; uniform float uTime; varying vec3 vN, vP; varying vec2 vUv; const vec3 S = ${S};
      void main() { vec3 n = normalize(vN), V = normalize(cameraPosition - vP); vec4 t = texture2D(tMap, vUv); vec2 cu = vUv + vec2(uTime * 0.00012, 0.0); float cl = texture2D(tCloud, cu).r, cs = texture2D(tCloud, cu + vec2(0.0022, 0.0010)).r, nl = dot(n, S), nv = clamp(dot(n, V), 0.0, 1.0), day = smoothstep(-0.12, 0.22, nl) * (0.12 + 0.88 * clamp(nl, 0.0, 1.0));
        vec3 g = t.rgb * t.rgb * 1.3 + t.rgb * 0.12; float water = smoothstep(0.02, 0.0, t.r - 0.34) * (1.0 - cl); vec3 H = normalize(S + V); vec3 col = g * day * (1.0 - cs * 0.55) * 1.5 + vec3(1.0, 0.86, 0.66) * pow(clamp(dot(n, H), 0.0, 1.0), 90.0) * water * smoothstep(0.0, 0.2, nl) * 1.4;
        col = mix(col, mix(vec3(1.0, 0.50, 0.28), vec3(1.05, 1.03, 1.0), smoothstep(0.02, 0.32, nl)) * day * 1.15, cl * 0.92); float night = smoothstep(0.06, -0.12, nl); col += vec3(1.0, 0.62, 0.26) * t.a * t.a * night * (1.0 - cl * 0.8) * 2.6 + vec3(0.010, 0.016, 0.030) * night * (0.4 + cl);
        float rim = pow(1.0 - nv, 3.2); col += vec3(0.16, 0.42, 1.0) * rim * (smoothstep(-0.22, 0.45, nl) * 1.5 + 0.02) + vec3(1.0, 0.36, 0.12) * rim * smoothstep(-0.24, -0.04, nl) * smoothstep(0.16, -0.02, nl) * 0.7; gl_FragColor = vec4(col, 1.0); }`
  }), HC, -3, hTilt)
  spin.push([home, hUp, 0.0016])
  add(new THREE.SphereGeometry(HR * 1.028, 128, 80), new THREE.ShaderMaterial({
    name: 'Air', transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending, vertexShader: VERT,
    fragmentShader: `varying vec3 vN, vP; const vec3 S = ${S}; void main() { vec3 n = normalize(vN), V = normalize(cameraPosition - vP); float k = clamp(-dot(n, V) / 0.235, 0.0, 1.0), nl = dot(n, S); gl_FragColor = vec4((vec3(0.10, 0.34, 1.0) * smoothstep(-0.25, 0.35, nl) * 1.6 + vec3(1.0, 0.34, 0.10) * smoothstep(-0.26, -0.06, nl) * smoothstep(0.14, -0.04, nl) * 0.5) * k * k * k, 1.0); }`
  }), HC, -2)

  // ---------- ice moon ----------
  add(new THREE.SphereGeometry(150, 64, 48), new THREE.ShaderMaterial({
    name: 'IceMoon', uniforms: { tMap: { value: tex(1024, 512, MOON) } }, vertexShader: VERT,
    fragmentShader: `uniform sampler2D tMap; varying vec3 vN, vP; varying vec2 vUv; void main() { vec3 n = normalize(vN), c = texture2D(tMap, vUv).rgb; float h = texture2D(tMap, vUv + vec2(0.002, 0.001)).g - c.g, nl = dot(n, ${S}) + h * 1.2; gl_FragColor = vec4(c * c * (smoothstep(-0.04, 0.10, nl) * clamp(nl, 0.02, 1.0)) * vec3(1.25, 1.30, 1.40) + c * vec3(0.006, 0.010, 0.020), 1.0); }`
  }), at(66, 31, 2700), -3)

  // ---------- the neighbouring galaxy ----------
  const gal = add(new THREE.PlaneGeometry(1350, 1350), new THREE.ShaderMaterial({
    name: 'Galaxy', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { tMap: { value: tex(1024, 1024, SPIRAL, { flat: true, colorSpace: THREE.NoColorSpace }) } }, vertexShader: VERT,
    fragmentShader: 'uniform sampler2D tMap; varying vec2 vUv; void main() { vec3 c = texture2D(tMap, vUv).rgb; gl_FragColor = vec4(c * c * 2.1, 1.0); }'
  }), at(-91, 9, 2900), -4)
  gal.lookAt(0, 0, 0)
  gal.rotateX(-0.78)
  gal.rotateY(0.35)
  gal.rotateZ(0.6)

  // ---------- the star itself: a hard disc with a wide glare ----------
  const star = add(new THREE.PlaneGeometry(1500, 1500), new THREE.ShaderMaterial({
    name: 'Star', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: VERT,
    fragmentShader: `varying vec2 vUv; void main() { vec2 q = (vUv - 0.5) * 2.0; float r = length(q), a = atan(q.y, q.x), ray = pow(0.5 + 0.5 * cos(a * 6.0), 24.0) * exp(-r * 7.0) + pow(0.5 + 0.5 * cos(a * 6.0 + 3.14159), 40.0) * exp(-r * 13.0) * 0.6;
      vec3 c = vec3(1.0, 0.95, 0.86) * smoothstep(0.050, 0.044, r) * 16.0 + vec3(1.0, 0.82, 0.60) * (exp(-r * 30.0) * 4.0 + exp(-r * 9.0) * 0.14 + ray * 0.35); gl_FragColor = vec4(c * smoothstep(1.0, 0.6, r), 1.0); }`
  }), sun.clone().multiplyScalar(2800), -4)
  star.lookAt(0, 0, 0)

  const q = new THREE.Quaternion()
  return { group, update(t, dt) { for (const [m, ax, w] of spin) m.quaternion.premultiply(q.setFromAxisAngle(ax, w * dt)) }, dispose() { for (const o of owned) o.dispose() } }
}
