import * as THREE from 'three'

// A clock face whose hands show the visitor's own time. uClock: angles of the hour, minute and second hand.
export function clockMaterial(uClock) {
  return new THREE.ShaderMaterial({
    uniforms: { uClock }, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 uClock; varying vec2 vUv; float hand(vec2 q, float a, float l, float w) { vec2 d = vec2(sin(a), cos(a)); float t = dot(q, d), s = abs(q.x * d.y - q.y * d.x), f = fwidth(s) + 1e-5; return smoothstep(w + f, w - f, s) * step(-0.12, t) * step(t, l); }
      void main() { vec2 q = (vUv - 0.5) * 2.0; float r = length(q), a = atan(q.x, q.y), f = fwidth(r) + 1e-4; if (r > 1.0) discard; vec3 c = vec3(0.98, 0.93, 0.82) * (1.0 - 0.18 * r * r); float h = abs(fract(a / 0.5235988 + 0.5) - 0.5) * 0.5235988 * r, m = abs(fract(a / 0.1047198 + 0.5) - 0.5) * 0.1047198 * r;
        float ink = smoothstep(0.026, 0.018, h) * step(0.74, r) * step(r, 0.92) + smoothstep(0.012, 0.006, m) * step(0.86, r) * step(r, 0.92) + smoothstep(f, 0.0, abs(r - 0.955) - 0.008); ink = max(ink, max(hand(q, uClock.x, 0.52, 0.042), hand(q, uClock.y, 0.80, 0.026))); c = mix(c, vec3(0.05, 0.055, 0.075), clamp(ink, 0.0, 1.0)); c = mix(c, vec3(0.70, 0.14, 0.05), max(hand(q, uClock.z, 0.86, 0.011), smoothstep(0.06, 0.05, r))); gl_FragColor = vec4(c * 1.15, 1.0); }`
  })
}

export function tellTime(uClock) {
  const d = new Date(), s = d.getSeconds(), k = d.getMilliseconds() / 1000, tick = s + 1 - Math.exp(-k * 18), m = d.getMinutes() + s / 60
  uClock.value.set((d.getHours() % 12 + m / 60) / 12 * Math.PI * 2, m / 60 * Math.PI * 2, tick / 60 * Math.PI * 2)
}
