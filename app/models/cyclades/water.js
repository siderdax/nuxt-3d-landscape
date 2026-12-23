import * as THREE from 'three'
import { Reflector } from 'three/addons/objects/Reflector.js'
import { SKY_BASE_GLSL, SUN_DIR } from './sky'

// Aegean water: planar reflection bent by waves, Fresnel, sun glitter that widens with distance,
// depth-tinted shallows over the real sand, and foam where a shoreline mask says land is near.

// must match beach_h() in scripts/blender/build_cyclades_village.py
export function beachHeight(x, z, seaY) {
  const d = -37.6 + 1.2 * Math.sin(x * 0.21 + 1) - z
  let y = d < 0 ? seaY + 0.8 * (1 - Math.exp(d * 0.16)) : seaY - (0.12 * d + 0.01 * d * d)
  y = Math.max(y, -14)
  const st = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t) }
  const e = Math.max(st(3, 9, x), st(-28, -34, x))
  return y * (1 - e) - 13 * e
}

const COAST = { x0: -60, x1: 60, z0: -70, z1: 50 }

// top-down render of everything standing in the water -> R: surface height, G: soft distance to land
function bakeCoast(renderer, meshes, seaY) {
  const size = 768
  const opts = { type: THREE.HalfFloatType, depthBuffer: true, minFilter: THREE.LinearFilter }
  const a = new THREE.WebGLRenderTarget(size, size, opts), b = new THREE.WebGLRenderTarget(size, size, opts)
  const w = COAST.x1 - COAST.x0, d = COAST.z1 - COAST.z0
  const cam = new THREE.OrthographicCamera(-w / 2, w / 2, d / 2, -d / 2, 1, 80)
  cam.position.set((COAST.x0 + COAST.x1) / 2, 40, (COAST.z0 + COAST.z1) / 2)
  cam.up.set(0, 0, -1)
  cam.lookAt(cam.position.x, 0, cam.position.z)
  const heightMat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, toneMapped: false,
    vertexShader: 'varying float vY; void main() { vec4 p = modelMatrix * vec4(position, 1.0); vY = p.y; gl_Position = projectionMatrix * viewMatrix * p; }',
    fragmentShader: `varying float vY; void main() { gl_FragColor = vec4(vY, step(${(seaY - 0.02).toFixed(3)}, vY), 0.0, 1.0); }`
  })
  const scene = new THREE.Scene()
  for (const m of meshes) {
    const c = new THREE.Mesh(m.geometry, heightMat)
    m.updateWorldMatrix(true, false)
    c.matrixAutoUpdate = false
    c.matrix.copy(m.matrixWorld)
    c.matrixWorld.copy(m.matrixWorld)
    c.frustumCulled = false
    scene.add(c)
  }
  const prev = renderer.getRenderTarget(), clear = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha()
  renderer.setClearColor(new THREE.Color(-14, 0, 0), 1)
  renderer.setRenderTarget(a)
  renderer.clear()
  renderer.render(scene, cam)
  renderer.setClearColor(clear, alpha)
  const blur = new THREE.ShaderMaterial({
    toneMapped: false, depthTest: false, depthWrite: false,
    uniforms: { t: { value: null }, dir: { value: new THREE.Vector2() } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `varying vec2 vUv; uniform sampler2D t; uniform vec2 dir;
      void main() { vec4 c = texture2D(t, vUv); float s = 0.0, n = 0.0;
        for (int i = -9; i <= 9; i++) { float w = exp(-float(i * i) / 34.0); s += texture2D(t, vUv + dir * float(i)).g * w; n += w; }
        gl_FragColor = vec4(c.r, s / n, 0.0, 1.0); }`
  })
  const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blur), qs = new THREE.Scene(), qc = new THREE.Camera()
  q.frustumCulled = false
  qs.add(q)
  blur.uniforms.t.value = a.texture; blur.uniforms.dir.value.set(1 / size, 0); renderer.setRenderTarget(b); renderer.render(qs, qc)
  blur.uniforms.t.value = b.texture; blur.uniforms.dir.value.set(0, 1 / size); renderer.setRenderTarget(a); renderer.render(qs, qc)
  renderer.setRenderTarget(prev)
  b.dispose(); heightMat.dispose(); blur.dispose(); q.geometry.dispose()
  return a
}

// tileable wave normals (xy) + foam pattern (z)
function bakeWaves(renderer) {
  const size = 512
  const rt = new THREE.WebGLRenderTarget(size, size, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, type: THREE.HalfFloatType })
  Object.assign(rt.texture, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 8 })
  const m = new THREE.ShaderMaterial({
    toneMapped: false, depthTest: false,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      float h1(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      vec2 h2(vec2 p) { return vec2(h1(p), h1(p + 57.3)); }
      float height(vec2 uv) {  // sum of sharpened sines on integer wave vectors: seamless, directional
        float h = 0.0;
        for (int i = 0; i < 26; i++) {
          float f = float(i), k = 2.0 + floor(f * 0.62), a = 1.15 + (h1(vec2(f, 3.0)) - 0.5) * 2.5;
          vec2 w = floor(vec2(cos(a), sin(a)) * k + 0.5);
          float s = sin(6.2831853 * dot(w, uv) + h1(vec2(f, 9.0)) * 6.2831853) * 0.5 + 0.5;
          h += pow(max(s, 0.0), 1.7) / (length(w) + 1.2);
        }
        return h;
      }
      float cell(vec2 uv, float per) {
        vec2 p = uv * per, n = floor(p), f = fract(p); float a = 9.0, b = 9.0;
        for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 g = vec2(float(i), float(j)); float d = length(g + h2(mod(n + g, per)) - f); if (d < a) { b = a; a = d; } else if (d < b) b = d; }
        return b - a;
      }
      void main() {
        float e = 1.0 / ${size}.0, h = height(vUv);
        vec2 g = vec2(height(vUv + vec2(e, 0.0)) - h, height(vUv + vec2(0.0, e)) - h) / e;
        float foam = (1.0 - smoothstep(0.0, 0.22, cell(vUv, 9.0))) * 0.6 + (1.0 - smoothstep(0.0, 0.25, cell(vUv + 0.3, 21.0))) * 0.5;
        gl_FragColor = vec4(-g * 0.020, foam, 1.0);
      }`
  })
  const s = new THREE.Scene(), q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m)
  q.frustumCulled = false
  s.add(q)
  const prev = renderer.getRenderTarget()
  renderer.setRenderTarget(rt); renderer.render(s, new THREE.Camera()); renderer.setRenderTarget(prev)
  q.geometry.dispose(); m.dispose()
  return rt
}

const WaterShader = {
  name: 'AegeanWater',
  uniforms: {
    tDiffuse: { value: null }, color: { value: null }, textureMatrix: { value: null },
    tWave: { value: null }, tCoast: { value: null }, tSky: { value: null },
    uTime: { value: 0 }, uMirror: { value: 1 }, uSun: { value: new THREE.Color(1, 0.62, 0.31) },
    uFire: { value: new THREE.Vector4(0, -100, 0, 0) }
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix; varying vec4 vProj; varying vec3 vW;
    void main() {
      vProj = textureMatrix * vec4(position, 1.0);
      vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
      gl_Position = projectionMatrix * viewMatrix * w;
    }`,
  fragmentShader: SKY_BASE_GLSL + /* glsl */ `
    uniform sampler2D tDiffuse, tWave, tCoast; uniform samplerCube tSky;
    uniform float uTime, uMirror; uniform vec3 uSun, color; uniform vec4 uFire;
    varying vec4 vProj; varying vec3 vW;
    void main() {
      vec2 p = vW.xz; vec3 V = cameraPosition - vW; float dist = length(V); V /= dist;
      float t = uTime;
      // long swell, chop and ripples drifting on slightly different headings
      vec2 pr = mat2(0.819, 0.574, -0.574, 0.819) * p, pq = mat2(0.292, -0.956, 0.956, 0.292) * p;
      vec2 n0 = texture2D(tWave, pq / 139.0 + t * vec2(0.0016, 0.0031)).xy;
      vec2 n1 = texture2D(tWave, pr / 53.0 + t * vec2(0.0042, 0.0075)).xy;
      float wind = 0.62 + 0.75 * smoothstep(-0.35, 0.35, texture2D(tWave, pr / 611.0 + t * 0.0006).x);   // cat's paws
      vec2 n2 = texture2D(tWave, vec2(p.y, -p.x) / 17.0 + t * vec2(-0.011, 0.014)).xy;
      vec2 n3 = texture2D(tWave, p / 6.3 + t * vec2(0.028, 0.035)).xy;
      vec2 n4 = texture2D(tWave, vec2(-p.y, p.x) / 2.1 + t * vec2(0.055, -0.048)).xy;
      vec2 coastUv = (p - vec2(${COAST.x0}.0, ${COAST.z0}.0)) / vec2(${COAST.x1 - COAST.x0}.0, ${COAST.z1 - COAST.z0}.0); coastUv.y = 1.0 - coastUv.y;
      vec2 inside = step(vec2(0.0), coastUv) * step(coastUv, vec2(1.0));
      vec2 coast = inside.x * inside.y > 0.5 ? texture2D(tCoast, coastUv).rg : vec2(-14.0, 0.0);
      float depth = max(vW.y - coast.r, 0.0);
      float calm = smoothstep(0.0, 1.6, depth);
      vec2 g = (n0 * 0.16 + n1 * 0.20 + n2 * 0.34 + n3 * 0.36 + n4 * 0.28) * mix(0.35, 1.0, calm) * wind / (1.0 + dist * 0.0035);
      vec3 N = normalize(vec3(g.x, 1.0, g.y));
      float nv = clamp(dot(N, V), 0.0, 1.0);
      float fres = 0.02 + 0.98 * pow(1.0 - nv, 5.0);
      fres = min(fres, 0.82) ;

      // reflections: mirror pass near the village, sky cube for steep wave faces and far water
      vec2 uv = vProj.xy / vProj.w;
      vec2 bend = N.xz * vec2(0.42, 0.30) / (1.0 + dist * 0.012);
      vec3 mirror = texture2D(tDiffuse, uv + bend).rgb;
      vec3 R = reflect(-V, N); R.y = abs(R.y) + 0.02;
      vec3 sky = textureCube(tSky, R).rgb;
      vec3 refl = mix(sky, mirror, uMirror * mix(0.78, 0.35, smoothstep(30.0, 260.0, dist)));
      refl = min(refl, vec3(3.0));

      // body colour: turquoise over sand, wine-dark offshore, a little light through the crests
      vec3 deep = vec3(0.010, 0.050, 0.085), shallow = vec3(0.060, 0.235, 0.235);
      vec3 body = mix(shallow, deep, 1.0 - exp(-depth * 0.42));
      float back = pow(max(dot(-V, SUN_D), 0.0), 3.0) * clamp(0.4 + (n2.x + n3.y) * 1.2, 0.0, 1.0);
      body += vec3(0.10, 0.17, 0.12) * back * 0.55;
      vec3 c = mix(body, refl, fres);

      // sun glitter: rougher with distance so the path stretches to the horizon
      vec3 Ng = normalize(vec3(g.x * 0.75, 1.0, g.y * 0.75));
      float rs = max(dot(reflect(-V, Ng), SUN_D), 0.0);
      float gl = pow(rs, mix(900.0, 160.0, smoothstep(10.0, 400.0, dist))) * mix(26.0, 7.0, smoothstep(10.0, 400.0, dist));
      c += uSun * (gl + pow(rs, 24.0) * 0.22);
      // campfire glints
      vec3 F = uFire.xyz - vW; float fd = length(F);
      c += vec3(1.0, 0.45, 0.14) * uFire.w * pow(max(dot(reflect(-V, N), F / fd), 0.0), 60.0) / (1.0 + fd * fd * 0.05);

      // foam: sheets of surf running up the sand, broken lace around rocks and cliff feet
      float lace = texture2D(tWave, p / 5.0 + n2 * 0.10 + t * 0.012).z, lace2 = texture2D(tWave, p.yx / 2.3 - n2 * 0.12 - t * 0.02).z;
      float wob = texture2D(tWave, p / 31.0).x * 5.0;
      float beach = step(-13.5, coast.r);
      float surge = 0.5 + 0.5 * sin(t * 0.62 + wob * 2.2 + p.x * 0.10);
      float edge = 0.03 + surge * 0.10;
      float sheet = (1.0 - smoothstep(edge * 0.35, edge, depth)) * beach;
      float roll = 0.0;
      for (int i = 0; i < 2; i++) { float ph = fract(t * 0.085 + float(i) * 0.5 + wob * 0.16), at = mix(1.05, 0.06, ph); roll += (1.0 - smoothstep(0.0, 0.10 + 0.12 * ph, abs(depth - at))) * sin(ph * 3.14159); }
      float rocks = smoothstep(0.10, 0.62, coast.g + (surge - 0.5) * 0.10) * step(0.45, depth);
      float foam = max(sheet * (0.45 + lace * 0.7), max(roll * beach * smoothstep(0.25, 0.8, lace + lace2 * 0.5) * 0.85, rocks * smoothstep(0.30, 0.95, lace + lace2 * 0.45 + rocks * 0.3)));
      float cap = smoothstep(0.75, 1.25, n1.x + n2.y + n0.x) * smoothstep(0.45, 0.9, lace + lace2 * 0.4) * calm * 0.45 / (1.0 + dist * 0.004);
      foam = clamp(foam + cap, 0.0, 1.0);
      vec3 foamCol = vec3(0.60, 0.56, 0.58) + uSun * 0.42;
      c = mix(c, foamCol, foam * 0.85);

      // aerial haze toward the horizon
      vec3 air = skyAir(normalize(vec3(-V.x, 0.012, -V.z)));
      c = mix(c, air, (1.0 - exp(-dist * 0.00115)) * 0.93);
      // transparent only where the bottom would show
      float a = clamp(max(1.0 - exp(-depth * 1.15), fres * 0.9) + foam, 0.0, 1.0);
      a *= smoothstep(0.0, 0.025, depth) ;
      gl_FragColor = vec4(c, a);
    }`
}

export function createSea(renderer, { seaY, skyCube, coastMeshes, camera, mirrorSize = [800, 450] }) {
  const coast = bakeCoast(renderer, coastMeshes, seaY)
  const waves = bakeWaves(renderer)
  const sea = new Reflector(new THREE.PlaneGeometry(7000, 7000), { textureWidth: mirrorSize[0], textureHeight: mirrorSize[1], clipBias: 0.02, multisample: 0, shader: WaterShader, color: 0xffffff })
  const u = sea.material.uniforms
  u.tWave.value = waves.texture
  u.tCoast.value = coast.texture
  u.tSky.value = skyCube
  sea.material.transparent = true
  sea.rotation.x = -Math.PI / 2
  sea.position.set(0, seaY, 0)
  sea.renderOrder = 5
  // only layer 0 (big shapes) is mirrored; joinery, props and foliage live on layer 1
  camera.layers.enable(1)
  sea.getReflectionCamera(camera).layers.set(0)
  const renderMirror = sea.onBeforeRender
  const state = { frame: 0, active: true }
  sea.onBeforeRender = function (r, s, c) {
    if (c !== camera || !state.active) return
    if (state.frame++ % 2 === 0) renderMirror.call(sea, r, s, c)
  }
  return {
    mesh: sea,
    sunDir: SUN_DIR,
    update(t, near) {
      u.uTime.value = t
      state.active = near
      u.uMirror.value += ((near ? 1 : 0) - u.uMirror.value) * 0.08
    },
    fire: u.uFire.value,
    dispose() { coast.dispose(); waves.dispose(); sea.dispose() }
  }
}
