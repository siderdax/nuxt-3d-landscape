import * as THREE from 'three'

// A scene's sky is two GLSL functions: skyAir(d), the clear gradient that is also the haze colour,
// and skyFull(d) with clouds and discs. Everything is derived from them: the background, the
// image-based light, water reflections, distance haze and the world light of the Blender bake.

const n = (v) => v.toFixed(6)
export const SKY_NOISE = /* glsl */ `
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
`

// azimuth: degrees clockwise from -z (north) toward +x (east)
export function sunDirection(azimuth, elevation) {
  const a = azimuth * Math.PI / 180, e = elevation * Math.PI / 180
  return new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)).normalize()
}

// air / full: GLSL source; SUN_D is available to both
export function defineSky({ sunDir, air, full }) {
  const base = `const vec3 SUN_D = vec3(${n(sunDir.x)}, ${n(sunDir.y)}, ${n(sunDir.z)});\n${air}`, all = base + SKY_NOISE + full
  return {
    sunDir, glsl: base,
    // once into a cube map (background) and a PMREM (reflections)
    bake(renderer, size = 1024) {
      const cube = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: false, minFilter: THREE.LinearFilter })
      const scene = new THREE.Scene(), mesh = new THREE.Mesh(new THREE.BoxGeometry(10, 10, 10), new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, depthTest: false, toneMapped: false,
        vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `${all}\nvarying vec3 vDir; void main() { gl_FragColor = vec4(max(skyFull(normalize(vDir)), vec3(0.0)), 1.0); }`
      }))
      scene.add(mesh)
      const tone = renderer.toneMapping
      renderer.toneMapping = THREE.NoToneMapping
      new THREE.CubeCamera(0.1, 50, cube).update(renderer, scene)
      const pmrem = new THREE.PMREMGenerator(renderer), env = pmrem.fromCubemap(cube.texture)
      pmrem.dispose()
      renderer.toneMapping = tone
      mesh.geometry.dispose()
      mesh.material.dispose()
      return { background: cube.texture, environment: env.texture, dispose() { cube.dispose(); env.dispose() } }
    },
    // equirect float export, used only by scripts/blender/export_sky.mjs
    equirect(renderer, w = 512, h = 256) {
      const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType })
      const mat = new THREE.ShaderMaterial({
        toneMapped: false,
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: `${all}\nvarying vec2 vUv; void main() {
          // Blender equirect: u = 0.5 looks down +X, u = 0.25 down +Y
          float lon = (0.5 - vUv.x) * 6.2831853, lat = (vUv.y - 0.5) * 3.14159265;
          vec3 b = vec3(cos(lon) * cos(lat), sin(lon) * cos(lat), sin(lat));
          gl_FragColor = vec4(skyFull(normalize(vec3(b.x, b.z, -b.y))), 1.0); }`
      })
      const s = new THREE.Scene()
      s.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat))
      renderer.setRenderTarget(rt)
      renderer.render(s, new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1))
      const out = new Float32Array(w * h * 4)
      renderer.readRenderTargetPixels(rt, 0, 0, w, h, out)
      renderer.setRenderTarget(null)
      rt.dispose()
      mat.dispose()
      return out
    }
  }
}
