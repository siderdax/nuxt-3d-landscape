import * as THREE from 'three'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { SKY_BASE_GLSL } from './sky'

// Far islands, campfire, drifting dust and petals, smoke, and the final colour grade.

function hash(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s) }
function noise(x, y) {
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g)
  return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v
}
function ridged(x, y) { let s = 0, a = 0.5, n = 0; for (let i = 0; i < 5; i++) { s += a * (1 - Math.abs(noise(x, y) * 2 - 1)); n += a; a *= 0.5; x = x * 2.03 + 7.1; y = y * 2.03 + 3.3 } return s / n }

// cx, cz, half length, half depth, height, heading, white villages along the crest
const ISLANDS = [
  { x: -330, z: -560, rx: 210, rz: 80, h: 62, ry: 0.18, seed: 3, towns: [[-0.3, 0.05], [0.28, -0.05]] },
  { x: 60, z: -1150, rx: 330, rz: 120, h: 96, ry: -0.08, seed: 9, towns: [[0.1, 0.1]] },
  { x: 470, z: -640, rx: 190, rz: 85, h: 74, ry: -0.42, seed: 17, towns: [[-0.25, 0.0]] },
  { x: -760, z: -260, rx: 260, rz: 110, h: 104, ry: 0.9, seed: 23, towns: [[0.1, -0.1]] },
  { x: 720, z: 120, rx: 290, rz: 110, h: 92, ry: 1.2, seed: 31, towns: [[0.0, 0.0]] },
  { x: 172, z: -330, rx: 38, rz: 18, h: 15, ry: 0.3, seed: 41, towns: [] }
]

export function createIslands({ seaY, sunDir }) {
  const pos = [], nor = [], col = [], idx = [], boxes = []
  for (const s of ISLANDS) {
    const nx = 150, nz = 46, b = pos.length / 3, c = Math.cos(s.ry), q = Math.sin(s.ry)
    const H = (u, v) => {
      const d = Math.sqrt(u * u + v * v), wob = (noise(u * 3 + s.seed, v * 3 + s.seed) - 0.5) * 0.5
      const mask = Math.max(0, 1 - (d + wob) ** 2)
      const r = ridged(u * 1.6 * s.rx / 180 + s.seed, v * 1.6 * s.rz / 180 + s.seed)
      return s.h * (mask ** 0.75 * (0.18 + 1.05 * r * r) - 0.05)
    }
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const u = (i / nx * 2 - 1) * 1.32, v = (j / nz * 2 - 1) * 1.32, y = H(u, v), e = 0.012 // past the shore, so the rim is always under water
      const lx = u * s.rx, lz = v * s.rz
      pos.push(s.x + lx * c + lz * q, seaY + y, s.z - lx * q + lz * c)
      const gx = (H(u + e, v) - H(u - e, v)) / (2 * e * s.rx), gz = (H(u, v + e) - H(u, v - e)) / (2 * e * s.rz)
      const n = new THREE.Vector3(-gx * c - gz * q, 1, gx * q - gz * c).normalize()
      nor.push(n.x, n.y, n.z)
      const cliff = Math.min(1, Math.max(0, (0.86 - n.y) * 4)), t = noise(u * 24 + s.seed, v * 24)
      col.push(0.23 + cliff * 0.10 + t * 0.06, 0.19 + cliff * 0.06 + t * 0.055, 0.125 + cliff * 0.045 + t * 0.03)
      if (i < nx && j < nz) { const a = b + j * (nx + 1) + i; idx.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2) }
    }
    for (const [tu, tv] of s.towns) {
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
    uniforms: { uSun: { value: sunDir } },
    vertexShader: 'varying vec3 vW, vN, vC; void main() { vC = color; vN = normal; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: SKY_BASE_GLSL + /* glsl */ `
      uniform vec3 uSun; varying vec3 vW, vN, vC;
      void main() {
        vec3 V = vW - cameraPosition; float d = length(V); V /= d; vec3 N = normalize(vN);
        vec3 c = vC * (vec3(0.42, 0.44, 0.58) * (0.6 + 0.4 * N.y) + vec3(1.0, 0.62, 0.31) * 2.2 * max(dot(N, uSun), 0.0));
        // denser haze low over the water, so ridgelines stack like paper cut-outs
        float h = max(vW.y - ${seaY.toFixed(1)}, 0.0), haze = 1.0 - exp(-d * 0.00118);
        gl_FragColor = vec4(mix(c, skyAir(normalize(vec3(V.x, 0.015, V.z))), clamp(haze, 0.0, 0.97)), 1.0);
      }`
  })
  const mesh = new THREE.Mesh(g, mat)
  mesh.frustumCulled = false
  return mesh
}

// ---------- campfire: three crossed volumes of scrolling flame plus embers ----------
export function createCampfire(pos, uTime) {
  const group = new THREE.Group()
  group.position.copy(pos)
  const geo = new THREE.PlaneGeometry(1.3, 1.75, 1, 1).translate(0, 0.86, 0)
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uTime },
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, // glows, yet still reads against a bright sea
    vertexShader: /* glsl */ `varying vec2 vUv; varying float vK;
      void main() { vUv = uv; vK = instanceMatrix[3][1] * 40.0;
        vec4 c = modelMatrix * instanceMatrix * vec4(0.0, position.y, 0.0, 1.0); vec3 r = normalize(cross(vec3(0.0, 1.0, 0.0), cameraPosition - c.xyz));
        c.xyz += r * position.x; gl_Position = projectionMatrix * viewMatrix * c; }`,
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
        gl_FragColor = vec4(c * a * 1.25, min(a * 0.8, 0.9));
      }`
  })
  const flames = new THREE.InstancedMesh(geo, mat, 3), m = new THREE.Matrix4()
  for (let i = 0; i < 3; i++) flames.setMatrixAt(i, m.makeScale(0.8 + i * 0.12, 0.75 + (i % 2) * 0.2, 1).setPosition((i - 1) * 0.11, 0.05 + i * 0.012, (i % 2) * 0.1 - 0.05))
  flames.frustumCulled = false
  flames.renderOrder = 8
  group.add(flames)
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
    fragmentShader: `varying float vA, vKind; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; float a = smoothstep(1.0, mix(0.2, 0.0, vKind), d) * vA; gl_FragColor = vec4(mix(vec3(4.0, 1.3, 0.25), vec3(0.62, 0.52, 0.50), vKind), a); }`
  })
  const points = new THREE.Points(pg, pm)
  points.frustumCulled = false
  points.renderOrder = 9
  group.add(points)
  return { group, setHeight(h) { pm.uniforms.uH.value = h } }
}

// ---------- dust in the sunbeams and the odd bougainvillea petal, wrapped around the viewer ----------
export function createDrift(uTime, sunDir) {
  const N = 260, seed = new Float32Array(N * 4)
  for (let i = 0; i < N; i++) seed.set([Math.random(), Math.random(), Math.random(), i < 215 ? 0 : 1], i * 4)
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
      gl_FragColor = vec4(mix(vec3(1.5, 1.05, 0.62), vec3(0.72, 0.07, 0.30) * (0.8 + 0.4 * sin(vR)), vKind), a * vA); }`
  })
  const points = new THREE.Points(g, m)
  points.frustumCulled = false
  points.renderOrder = 10
  return { points, setHeight(h) { m.uniforms.uH.value = h } }
}

// tone mapping + grade + vignette + dither in the one pass that already touches every pixel
export function createGradePass() {
  const pass = new OutputPass()
  pass.material.fragmentShader = pass.material.fragmentShader
    .replace('// color space', /* glsl */ `
      vec3 col = gl_FragColor.rgb; float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(lum), col, 1.22);                                              // AgX is shy, golden hour is not
      col = mix(col * vec3(0.95, 0.99, 1.08), col * vec3(1.02, 1.0, 0.975), smoothstep(0.05, 0.75, lum));
      col = mix(col, col * col * (3.0 - 2.0 * col), 0.30);
      vec2 q = vUv - 0.5; col *= 1.0 - dot(q, q) * 0.42;
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0); // opaque: the page must never show through`)
    .replace(/}\s*$/, `
      float dn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
      gl_FragColor.rgb += (dn - 0.5) / 255.0; }`)
  return pass
}

// ---------- painted signs and cloth ----------
export function paintSigns() {
  const make = (w, h, fn) => { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t }
  const wear = (g, w, h, n, a) => { for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '60,50,40' : '255,250,235'},${Math.random() * a})`; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 26, 1 + Math.random() * 1.6) } }
  const taverna = make(1024, 200, (g, w, h) => {
    g.fillStyle = '#1d4f8c'; g.fillRect(0, 0, w, h); g.strokeStyle = '#f3ead2'; g.lineWidth = 5; g.strokeRect(14, 14, w - 28, h - 28); g.lineWidth = 1.5; g.strokeRect(24, 24, w - 48, h - 48)
    g.fillStyle = '#f6eed8'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '600 92px Georgia, "Times New Roman", serif'; g.fillText('ΤΑΒΕΡΝΑ', w / 2, h * 0.43); g.font = 'italic 34px Georgia, serif'; g.fillText('το κύμα', w / 2, h * 0.79)
    for (const s of [-1, 1]) { g.save(); g.translate(w / 2 + s * 385, h / 2); g.scale(s, 1); g.beginPath(); g.ellipse(0, 0, 54, 20, 0, 0, 7); g.fill(); g.beginPath(); g.moveTo(44, 0); g.lineTo(82, -22); g.lineTo(82, 22); g.fill(); g.fillStyle = '#1d4f8c'; g.beginPath(); g.arc(-34, -4, 4, 0, 7); g.fill(); g.restore(); g.fillStyle = '#f6eed8' }
    wear(g, w, h, 900, 0.16)
  })
  const menu = make(512, 820, (g, w, h) => {
    g.fillStyle = '#23302b'; g.fillRect(0, 0, w, h); for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(220,230,220,${Math.random() * 0.05})`; g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, 90, 24, Math.random() * 3, 0, 7); g.fill() }
    g.textAlign = 'center'; g.fillStyle = '#f2ecd9'; g.font = '700 62px "Segoe Print", "Comic Sans MS", cursive'; g.fillText('Σήμερα', w / 2, 96); g.strokeStyle = '#e9b44c'; g.lineWidth = 4; g.beginPath(); g.moveTo(130, 122); g.quadraticCurveTo(w / 2, 140, w - 130, 120); g.stroke()
    g.font = '36px "Segoe Print", "Comic Sans MS", cursive'
    ;[['Χταπόδι', '12'], ['Σαρδέλες', '9'], ['Χωριάτικη', '7'], ['Φάβα', '6'], ['Σαγανάκι', '7'], ['Μουσακάς', '10'], ['Ούζο', '3']].forEach(([a, b], i) => { const y = 208 + i * 74; g.fillStyle = i === 6 ? '#8fc7e8' : '#efe9d8'; g.textAlign = 'left'; g.fillText(a, 56, y); g.textAlign = 'right'; g.fillText(b + ' €', w - 54, y); g.strokeStyle = 'rgba(239,233,216,.3)'; g.lineWidth = 2; g.setLineDash([3, 9]); g.beginPath(); g.moveTo(290, y - 6); g.lineTo(w - 150, y - 6); g.stroke(); g.setLineDash([]) })
    wear(g, w, h, 500, 0.08)
  })
  const check = make(512, 512, (g, w) => {
    g.fillStyle = '#f7f3ea'; g.fillRect(0, 0, w, w); g.fillStyle = 'rgba(38,98,168,.5)'; const n = 16, c = w / n
    for (let i = 0; i < n; i += 2) { g.fillRect(i * c, 0, c, w); g.fillRect(0, i * c, w, c) }
    g.globalAlpha = 0.08; g.fillStyle = '#000'; for (let i = 0; i < w; i += 3) { g.fillRect(i, 0, 1, w); g.fillRect(0, i, w, 1) }
  })
  return { taverna, menu, check, dispose() { taverna.dispose(); menu.dispose(); check.dispose() } }
}
