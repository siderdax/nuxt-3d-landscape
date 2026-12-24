import * as THREE from 'three'

// Procedural PBR surfaces and the baked-light material shared by every scene. Textures are
// generated on the GPU at start-up from small GLSL recipes (no image assets): each recipe returns
// albedo, height and roughness for a tileable uv, rendered to an albedo and a normal+roughness map.

export const NOISE = /* glsl */ `
float h1(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 h2(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
// tileable value noise / fbm: uv in 0..1, per = integer frequency
float pn(vec2 uv, vec2 per) {
  vec2 p = uv * per, i = floor(p), f = fract(p);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec2 a = mod(i, per), b = mod(i + 1.0, per);
  return mix(mix(h1(a + SEED), h1(vec2(b.x, a.y) + SEED), f.x), mix(h1(vec2(a.x, b.y) + SEED), h1(b + SEED), f.x), f.y);
}
float pf(vec2 uv, vec2 per) {
  float s = 0.0, a = 0.5, n = 0.0;
  for (int i = 0; i < 6; i++) { s += a * pn(uv + float(i) * 0.137, per); n += a; a *= 0.5; per *= 2.0; }
  return s / n;
}
float ridge(vec2 uv, vec2 per) {
  float s = 0.0, a = 0.5, n = 0.0;
  for (int i = 0; i < 5; i++) { s += a * (1.0 - abs(pn(uv + float(i) * 0.217, per) * 2.0 - 1.0)); n += a; a *= 0.5; per *= 2.0; }
  return s / n;
}
// tileable voronoi: x = distance to the cell border, y = cell id, z = distance to the seed
vec3 pv(vec2 uv, vec2 per, float jitter) {
  vec2 p = uv * per, n = floor(p), f = fract(p), mg, mr; float md = 8.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j)), o = 0.5 + (h2(mod(n + g, per) + SEED) - 0.5) * jitter, r = g + o - f;
    float d = dot(r, r); if (d < md) { md = d; mr = r; mg = g; }
  }
  float id = h1(mod(n + mg, per) + SEED + 7.0), b = 8.0;
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
    vec2 g = mg + vec2(float(i), float(j)), o = 0.5 + (h2(mod(n + g, per) + SEED) - 0.5) * jitter, r = g + o - f;
    if (dot(mr - r, mr - r) > 0.00001) b = min(b, dot(0.5 * (mr + r), normalize(r - mr)));
  }
  return vec3(b, id, sqrt(md));
}
`


const QUAD_VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }'

// recipes: { name: { size, seed, relief, glsl: 'void surf(vec2 uv, out vec3 col, out float h, out float rough)' } }
export function bakeSurfaces(renderer, recipes) {
  const scene = new THREE.Scene(), cam = new THREE.Camera(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2))
  quad.frustumCulled = false
  scene.add(quad)
  const draw = (material, target) => { quad.material = material; renderer.setRenderTarget(target); renderer.render(scene, cam) }
  const prev = renderer.getRenderTarget()
  const float = renderer.extensions.has('EXT_color_buffer_float') ? THREE.FloatType : THREE.HalfFloatType
  // slopes come from a height texture, so each (heavy) recipe is compiled and evaluated only once per texel
  const slope = new THREE.ShaderMaterial({
    toneMapped: false, depthTest: false, depthWrite: false,
    uniforms: { t: { value: null }, uSize: { value: 1 }, uRelief: { value: 1 } },
    vertexShader: QUAD_VERT,
    fragmentShader: `uniform highp sampler2D t; uniform float uSize, uRelief;
      float at(ivec2 p) { int n = int(uSize); return texelFetch(t, (p + n) % n, 0).r; }
      void main() {
        ivec2 p = ivec2(gl_FragCoord.xy);
        vec2 g = vec2(at(p - ivec2(1, 0)) - at(p + ivec2(1, 0)), at(p - ivec2(0, 1)) - at(p + ivec2(0, 1))) * 0.5 * uSize;
        gl_FragColor = vec4(normalize(vec3(g * uRelief, 1.0)) * 0.5 + 0.5, texelFetch(t, p, 0).g); // w = roughness
      }`
  })
  const out = {}
  for (const [name, { size, seed, relief, glsl }] of Object.entries(recipes)) {
    const target = (colorSpace) => {
      const rt = new THREE.WebGLRenderTarget(size, size, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter })
      Object.assign(rt.texture, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 8, colorSpace })
      return rt
    }
    const albedo = target(THREE.SRGBColorSpace), normal = target(THREE.NoColorSpace)
    const height = new THREE.WebGLRenderTarget(size, size, { depthBuffer: false, type: float, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter })
    const recipe = new THREE.ShaderMaterial({
      toneMapped: false, depthTest: false, depthWrite: false, uniforms: { uShape: { value: 0 } }, vertexShader: QUAD_VERT,
      fragmentShader: `precision highp float;\n#define SEED ${seed}.0\nvarying vec2 vUv; uniform float uShape;\n${NOISE}\n${glsl}
        void main() { vec3 c; float h, r; surf(vUv, c, h, r); gl_FragColor = uShape > 0.5 ? vec4(h, r, 0.0, 1.0) : vec4(c, 1.0); }`
    })
    draw(recipe, albedo)
    recipe.uniforms.uShape.value = 1
    draw(recipe, height)
    Object.assign(slope.uniforms, { t: { value: height.texture }, uSize: { value: size }, uRelief: { value: relief } })
    draw(slope, normal)
    recipe.dispose()
    height.dispose()
    out[name] = { map: albedo.texture, normalMap: normal.texture, dispose() { albedo.dispose(); normal.dispose() } }
  }
  renderer.setRenderTarget(prev)
  slope.dispose()
  quad.geometry.dispose()
  return out
}

// smooth value noise, one cell per metre, read from a texture: a fraction of the cost of hashing
const WORLD_NOISE = /* glsl */ `
uniform sampler2D tNoise;
float wn(vec3 p) { return texture2D(tNoise, vec2(p.x + 0.71 * p.z, p.y + 0.53 * p.z) / 64.0).r; }
`
export function createNoiseTexture() {
  const n = 256, cells = 64, data = new Uint8Array(n * n), lattice = new Float32Array(cells * cells)
  let a = 20241
  for (let i = 0; i < lattice.length; i++) { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; lattice[i] = a / 4294967296 }
  const at = (x, y) => lattice[(y % cells) * cells + (x % cells)], k = cells / n
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const u = x * k, v = y * k, i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, s = f * f * (3 - 2 * f), t = g * g * (3 - 2 * g)
      data[y * n + x] = 255 * ((at(i, j) * (1 - s) + at(i + 1, j) * s) * (1 - t) + (at(i, j + 1) * (1 - s) + at(i + 1, j + 1) * s) * t)
    }
  }
  const tex = new THREE.DataTexture(data, n, n, THREE.RedFormat)
  Object.assign(tex, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, needsUpdate: true })
  return tex
}

// ---------- baked light ----------
// Replaces three's ambient term: diffuse light comes from the Blender bake (lightmap or the
// per-vertex _LIGHT attribute), the environment map only contributes reflections, and those are
// occluded by how much baked light reaches the surface.
const f3 = (v) => v.toFixed(3)
// varyings can overshoot along the edge of a triangle seen side-on, hence the clamps
const LIGHT_CHUNK = (vertexLit, scale, glossy, from, gain) => /* glsl */ `
#if defined( RE_IndirectDiffuse )
  vec3 bakedLight = ${vertexLit ? `pow2( clamp( vBaked, 0.0, 1.0 ) ) * ${f3(scale * gain)}` : `texture2D( lightMap, vLightMapUv ).rgb * ${f3(scale * gain)}`};
  vec3 skyV = normalize( ( viewMatrix * vec4( ${from.map(f3).join(', ')}, 0.0 ) ).xyz );
  float relief = 1.0 + 0.95 * ( dot( normal, skyV ) - dot( nonPerturbedNormal, skyV ) );
  irradiance += bakedLight * clamp( relief, 0.35, 1.7 ) * PI;
#endif
#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
  float specOcc = clamp( dot( bakedLight, vec3( 0.7 ) ), 0.0, 1.0 );
  ${typeof glossy === 'string' ? `if ( ${glossy} )` : ''} ${glossy ? 'radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness ) * specOcc;' : ''} ${typeof glossy === 'string' ? 'else' : ''} ${glossy === true ? '' : 'radiance += bakedLight; // too rough to tell a reflection from diffuse light'}
#endif
`

// mat: a MeshStandardMaterial. Options:
//   glossy     reflects the environment map; a string is a GLSL condition for where it does
//   vertexLit  light from the _LIGHT attribute instead of the lightmap; baked: false = no baked light
//   scale      brightest light the bake can store; gain multiplies it; from = where the sky light comes from
//   tile       metres per texture repeat; packed = roughness is in the normal map's alpha
//   weather / weatherRough  GLSL run after the albedo / roughness lookup; may use vWp and wn(p)
//   mirror     { texture, matrix, y, f0, strength, bend, blur, stretch } planar reflection on horizontal
//              faces; stretch draws it out toward the viewer with roughness, as on wet asphalt
//   uniforms, head  extra uniforms and their declarations
export function litMaterial(mat, { name, vertexLit = false, baked = true, scale = 2, gain = 1, from = [0.15, 0.80, -0.58], tile, packed = !!mat.normalMap, noise, glossy = false, weather = '', weatherRough = '', mirror, uniforms, head = '', finish = '' }) {
  mat.onBeforeCompile = (s) => {
    if (noise) s.uniforms.tNoise = { value: noise }
    if (uniforms) Object.assign(s.uniforms, uniforms)
    if (mirror) Object.assign(s.uniforms, { tMirror: { value: mirror.texture }, uMirrorM: { value: mirror.matrix } })
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWp;\n${vertexLit && baked ? 'attribute vec4 _light; varying vec3 vBaked;' : ''}`)
      .replace('#include <fog_vertex>', `#include <fog_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.0)).xyz;\n${vertexLit && baked ? 'vBaked = _light.rgb;' : ''}`)
    if (tile) {
      s.vertexShader = s.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
        #ifdef USE_MAP\n vMapUv = uv * ${(1 / tile).toFixed(5)};\n #endif
        #ifdef USE_NORMALMAP\n vNormalMapUv = uv * ${(1 / tile).toFixed(5)};\n #endif`)
    }
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWp;\n${noise ? WORLD_NOISE : ''}\n${vertexLit && baked ? 'varying vec3 vBaked;' : ''}\n${mirror ? 'uniform sampler2D tMirror; uniform mat4 uMirrorM;' : ''}\n${head}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\ndiffuseColor.rgb = clamp(diffuseColor.rgb, 0.0, 4.0);\n${weather}`)
    if (packed) {
      s.fragmentShader = s.fragmentShader.replace('#include <roughnessmap_fragment>', `
        float roughnessFactor = roughness;
        #ifdef USE_NORMALMAP\n roughnessFactor *= texture2D(normalMap, vNormalMapUv).a;\n #endif
        ${weatherRough}`)
    }
    if (baked) s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_maps>', LIGHT_CHUNK(vertexLit, scale, glossy, from, gain))
    if (mirror) {
      s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', /* glsl */ `
        { vec3 nW = inverseTransformDirection(normal, viewMatrix), gW = inverseTransformDirection(nonPerturbedNormal, viewMatrix);
          float flat_ = smoothstep(0.90, 0.995, gW.y) * smoothstep(0.06, 0.02, abs(vWp.y - ${f3(mirror.y)}));
          vec4 mp = uMirrorM * vec4(vWp, 1.0); vec2 muv = mp.xy / max(mp.w, 1e-4) + nW.xz * ${f3(mirror.bend ?? 0.06)};
          float rq = clamp(roughnessFactor, 0.02, 1.0);
          vec3 refl = ${mirror.stretch ? `(min(textureLod(tMirror, muv, rq * ${f3(mirror.blur ?? 7)}).rgb, vec3(12.0)) * 0.4 + min(textureLod(tMirror, muv - vec2(0.0, rq * ${f3(mirror.stretch)}), 1.0 + rq * ${f3(mirror.blur ?? 7)}).rgb, vec3(12.0)) * 0.35 + min(textureLod(tMirror, muv - vec2(0.0, rq * ${f3(mirror.stretch * 2.4)}), 2.0 + rq * ${f3(mirror.blur ?? 7)}).rgb, vec3(12.0)) * 0.25)` : `min(textureLod(tMirror, muv, rq * ${f3(mirror.blur ?? 7)}).rgb, vec3(12.0))`};
          float nv = clamp(dot(normal, geometryViewDir), 0.0, 1.0), F = ${f3(mirror.f0 ?? 0.04)} + (1.0 - ${f3(mirror.f0 ?? 0.04)}) * pow(1.0 - nv, 5.0);
          outgoingLight += refl * F * flat_ * (1.0 - rq * 0.75) * ${f3(mirror.strength ?? 1)}; }
        #include <opaque_fragment>`)
    }
    if (finish) s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `${finish}\n#include <opaque_fragment>`)
  }
  mat.customProgramCacheKey = () => `lit-${name}-${vertexLit}-${baked}-${tile}-${glossy}-${gain}`
  return mat
}
