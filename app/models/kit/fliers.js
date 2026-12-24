import * as THREE from 'three'

// Butterflies and dragonflies: instanced wing quads that flap and wander in the vertex shader.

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
// sets: [{ spots: [[x, y, z]...], n, size, colours, speed, high, dragonfly }]
export function createFliers(uTime, sets) {
  const map = wingTexture(), meshes = [], r = (i, k) => { const s = Math.sin(i * 91.7 + k * 37.3) * 43758.5453; return s - Math.floor(s) }
  for (const { spots, n, size = 0.055, colours, speed = 1, high = 0.95, dragonfly = false } of sets) {
    if (!spots.length) continue
    const u0 = dragonfly ? 0.5 : 0, flap = dragonfly ? '0.22 * sin(uTime * 95.0 + aBase.w * 30.0)' : '0.35 + 0.95 * sin(uTime * (17.0 + aBase.w * 8.0) + aBase.w * 30.0) * smoothstep(-0.7, 0.1, sin(uTime * 0.9 + aBase.w * 50.0))'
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
    for (let i = 0; i < n; i++) { const k = spots[Math.floor(r(i, 1) * spots.length)]; B.set([k[0], k[1] + 0.12, k[2], r(i, 2)], i * 4); col.set(colours[i % colours.length]).multiplyScalar(1.5); T.set([col.r, col.g, col.b], i * 3) }
    g.setAttribute('aBase', new THREE.InstancedBufferAttribute(B, 4)); g.setAttribute('aTint', new THREE.InstancedBufferAttribute(T, 3)); m.frustumCulled = false; m.layers.set(1); m.renderOrder = 6; meshes.push(m)
  }
  return { meshes, dispose() { map.dispose() } }
}
