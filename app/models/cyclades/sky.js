import * as THREE from 'three'

// Golden-hour Aegean sky. One GLSL function drives everything: the visible background,
// the image-based lighting, the sea reflections, the haze on the far islands and (exported
// as an equirect) the world light used by the Blender lightmap bake.

// low sun just east of north so it rakes down the street and lights the terrace
const AZ = 11 * Math.PI / 180
const EL = 10.5 * Math.PI / 180
export const SUN_DIR = new THREE.Vector3(
  Math.sin(AZ) * Math.cos(EL), Math.sin(EL), -Math.cos(AZ) * Math.cos(EL)
).normalize()

const v3 = (v) => `vec3(${v.x.toFixed(6)}, ${v.y.toFixed(6)}, ${v.z.toFixed(6)})`

export const SKY_BASE_GLSL = /* glsl */ `
const vec3 SUN_D = ${v3(SUN_DIR)};
// clear-air gradient (no clouds): also used as the haze colour
vec3 skyAir(vec3 d) {
  float h = max(d.y, 0.0);
  float mu = max(dot(d, SUN_D), 0.0);
  // clamped: rounding can push this below zero opposite the sun, and pow() of a negative is NaN on Direct3D,
  // which the reflection map and the bloom then spread over the whole picture
  float side = clamp(dot(normalize(d.xz + 1e-5), normalize(SUN_D.xz)) * 0.5 + 0.5, 0.0, 1.0);
  vec3 horizon = mix(vec3(0.50, 0.40, 0.50), vec3(1.28, 0.64, 0.26), pow(side, 2.2));
  vec3 middle  = mix(vec3(0.30, 0.34, 0.54), vec3(0.50, 0.46, 0.50), side * side);
  vec3 zenith  = vec3(0.075, 0.17, 0.40);
  vec3 c = mix(horizon, middle, 1.0 - exp(-h * 7.5));
  c = mix(c, zenith, 1.0 - exp(-pow(h, 1.15) * 2.7));
  c += vec3(1.0, 0.52, 0.20) * pow(mu, 7.0) * 0.30;
  c += vec3(1.0, 0.68, 0.36) * pow(mu, 60.0) * 0.9;
  c += vec3(1.0, 0.80, 0.55) * pow(mu, 700.0) * 2.4;
  return c;
}
`

const SKY_CLOUD_GLSL = /* glsl */ `
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float a = 0.5, s = 0.0;
  mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 7; i++) { s += a * vn(p); p = m * p + 7.3; a *= 0.5; }
  return s;
}
float altoDensity(vec2 p) {
  vec2 w = vec2(fbm(p * 0.7 + 3.1), fbm(p * 0.7 + 11.7)) - 0.5;
  float big = fbm(p * 0.42 + w * 1.4 + 20.0);
  float puff = fbm(p * vec2(1.5, 2.1) + w * 2.6);
  return smoothstep(0.47, 0.86, big * 0.62 + puff * 0.48);
}
vec3 skyFull(vec3 d) {
  vec3 air = skyAir(d);
  if (d.y <= 0.0) {
    // below the horizon: sea-coloured bounce for the image-based light
    float k = 1.0 - smoothstep(-0.35, 0.0, d.y);
    return mix(skyAir(normalize(vec3(d.x, 0.0, d.z))) * 0.55, vec3(0.055, 0.10, 0.15), k);
  }
  float mu = max(dot(d, SUN_D), 0.0);
  vec3 c = air;
  // high cirrus: long wind-combed streaks
  vec2 q = d.xz / (d.y + 0.16);
  mat2 r = mat2(0.86, -0.51, 0.51, 0.86);
  vec2 qc = r * q;
  float ci = fbm(vec2(qc.x * 0.55, qc.y * 2.6) + fbm(qc * 0.8) * 1.3);
  ci = smoothstep(0.46, 0.92, ci) * smoothstep(0.02, 0.22, d.y);
  vec3 cirrus = mix(vec3(0.72, 0.50, 0.56), vec3(1.75, 1.02, 0.60), pow(mu, 2.0));
  c = mix(c, cirrus, ci * 0.55);
  // mid-level banks, lit from the low sun: compare density toward the light for a bright rim
  vec2 p = d.xz / (d.y + 0.10) * 0.62 + vec2(2.7, 1.3);
  float a = altoDensity(p);
  vec2 toSun = normalize(SUN_D.xz) * 0.16;
  float lit = clamp((a - altoDensity(p + toSun)) * 1.7 + 0.42, 0.0, 1.0);
  vec3 shade = mix(vec3(0.27, 0.27, 0.40), vec3(0.62, 0.40, 0.36), pow(mu, 3.0));
  vec3 glow = mix(vec3(1.02, 0.58, 0.52), vec3(2.5, 1.32, 0.58), pow(mu, 3.0));
  float ab = a * smoothstep(0.03, 0.15, d.y) * (1.0 - smoothstep(0.55, 0.95, d.y) * 0.7);
  c = mix(c, mix(shade, glow, lit), ab * 0.82);
  // thin stratus bars hugging the horizon
  float bars = fbm(vec2(atan(d.x, -d.z) * 3.2, d.y * 46.0) + 5.0);
  bars = smoothstep(0.52, 0.80, bars) * smoothstep(0.012, 0.05, d.y) * (1.0 - smoothstep(0.09, 0.20, d.y));
  c = mix(c, mix(vec3(0.46, 0.33, 0.42), vec3(1.25, 0.62, 0.30), pow(mu, 4.0)), bars * 0.6);
  // haze reclaims everything right at the waterline
  c = mix(c, air, exp(-d.y * 30.0));
  return c;
}
`

const VERT = /* glsl */ `
varying vec3 vDir;
void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`

function skyMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    toneMapped: false,
    vertexShader: VERT,
    fragmentShader: SKY_BASE_GLSL + SKY_CLOUD_GLSL + /* glsl */ `
      varying vec3 vDir;
      void main() { gl_FragColor = vec4(skyFull(normalize(vDir)), 1.0); }`
  })
}

// Bake the sky once into a cube map (background) and a PMREM (lighting).
export function bakeSky(renderer, size = 1024) {
  const cube = new THREE.WebGLCubeRenderTarget(size, {
    type: THREE.HalfFloatType, generateMipmaps: false, minFilter: THREE.LinearFilter
  })
  const bakeScene = new THREE.Scene()
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(10, 10, 10), skyMaterial())
  bakeScene.add(mesh)
  const cam = new THREE.CubeCamera(0.1, 50, cube)
  const prevTone = renderer.toneMapping
  renderer.toneMapping = THREE.NoToneMapping
  cam.update(renderer, bakeScene)
  const pmrem = new THREE.PMREMGenerator(renderer)
  const env = pmrem.fromCubemap(cube.texture)
  pmrem.dispose()
  renderer.toneMapping = prevTone
  mesh.geometry.dispose()
  mesh.material.dispose()
  return { background: cube.texture, environment: env.texture, dispose() { cube.dispose(); env.dispose() } }
}

// Equirect float export, used only by scripts/blender/export_cyclades_sky.mjs.
export function readSkyEquirect(renderer, w = 512, h = 256) {
  const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType })
  const mat = new THREE.ShaderMaterial({
    toneMapped: false,
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: SKY_BASE_GLSL + SKY_CLOUD_GLSL + /* glsl */ `
      varying vec2 vUv;
      void main() {
        // Blender equirect: u = 0.5 looks down +X, u = 0.25 down +Y
        float lon = (0.5 - vUv.x) * 6.2831853, lat = (vUv.y - 0.5) * 3.14159265;
        vec3 b = vec3(cos(lon) * cos(lat), sin(lon) * cos(lat), sin(lat));
        gl_FragColor = vec4(skyFull(normalize(vec3(b.x, b.z, -b.y))), 1.0);
      }`
  })
  const s = new THREE.Scene()
  s.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat))
  const prev = renderer.getRenderTarget()
  renderer.setRenderTarget(rt)
  renderer.render(s, new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1))
  const out = new Float32Array(w * h * 4)
  renderer.readRenderTargetPixels(rt, 0, 0, w, h, out)
  renderer.setRenderTarget(prev)
  rt.dispose(); mat.dispose()
  return out
}
