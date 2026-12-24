import * as THREE from 'three'
import { litMaterial } from './surfaces'

// Lightmapped ground that blends up to four surfaces. The weights come from the Blender build:
// COLOR_0.rgb = share of layers 1, 2 and 3; layer 0 takes the rest. Layers are laid out in metres,
// seen from above ('top') or along the dominant axis ('box', for cliffs), and blended in world space.
//
// layers: [{ surface: { map, normalMap }, tile, box, strength, tint }]
// weather: GLSL that may edit terrCol, terrR (roughness) and terrN; w = layer weights
export function terrainMaterial({ name, layers, lightMap, lightScale, gain = 1, noise, weather = '', head = '', uniforms = {}, finish = '', from, glossy = true, envMapIntensity = 1 }) {
  const mat = litMaterial(new THREE.MeshStandardMaterial({ lightMap, vertexColors: true, roughness: 1, envMapIntensity }), { name: 'ground-' + name, scale: lightScale, gain, noise, glossy, packed: false, from, finish, uniforms, head })
  const inner = mat.onBeforeCompile, f = (v) => v.toFixed(5), chan = ['w.x', 'w.y', 'w.z', 'w.w']
  mat.onBeforeCompile = (s) => {
    inner(s)
    layers.forEach((l, i) => { s.uniforms[`tCol${i}`] = { value: l.surface.map }; s.uniforms[`tNrm${i}`] = { value: l.surface.normalMap } })
    s.fragmentShader = s.fragmentShader
      .replace('void main() {', /* glsl */ `
        ${layers.map((_, i) => `uniform sampler2D tCol${i}, tNrm${i};`).join(' ')}
        vec3 terrCol, terrN; float terrR;
        void lay(sampler2D m, sampler2D n, vec2 uv, vec2 dx, vec2 dy, vec3 T, vec3 B, float w, vec3 tint, float s) {
          vec4 q = textureGrad(n, uv, dx, dy); vec3 k = q.xyz * 2.0 - 1.0;
          terrCol += textureGrad(m, uv, dx, dy).rgb * tint * w; terrN += (T * k.x + B * k.y) * s * w; terrR += q.a * w;
        }
        void main() {`)
      .replace('#include <color_fragment>', /* glsl */ `
        terrCol = vec3(0.0); terrN = vec3(0.0); terrR = 0.0;
        vec3 flatN = normalize(cross(dFdx(vWp), dFdy(vWp))); vec3 px = dFdx(vWp), py = dFdy(vWp);
        vec3 aN = abs(flatN); int axis = aN.y > 0.62 ? 1 : (aN.x > aN.z ? 0 : 2);
        vec3 bT = axis == 0 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0), bB = axis == 1 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
        vec4 w = vec4(max(1.0 - vColor.r - vColor.g - vColor.b, 0.0), vColor.rgb);
        { float a = wn(vWp * 1.7), b = wn(vWp * 5.3 + 9.0); vec4 j = vec4(a, 1.0 - a, b, 1.0 - b) * 0.7 + 0.3 * vec4(b, a, 1.0 - a, b); w = pow(max(w, vec4(0.0)), vec4(1.4)) * (0.15 + j * j * 2.4); w /= max(w.x + w.y + w.z + w.w, 1e-4); }
        ${layers.map((l, i) => {
    const k = f(1 / l.tile), T = l.box ? 'bT' : 'vec3(1.0, 0.0, 0.0)', B = l.box ? 'bB' : 'vec3(0.0, 0.0, 1.0)', uv = (p) => l.box ? `vec2(dot(${p}, bT), dot(${p}, bB))` : `${p}.xz`
    return `if (${chan[i]} > 0.004) lay(tCol${i}, tNrm${i}, ${uv('vWp')} * ${k}, ${uv('px')} * ${k}, ${uv('py')} * ${k}, ${T}, ${B}, ${chan[i]}, vec3(${(l.tint || [1, 1, 1]).map(f).join(', ')}), ${f(l.strength ?? 1)});`
  }).join('\n        ')}
        ${weather}
        diffuseColor.rgb *= terrCol;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(terrR, 0.03, 1.0);')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(normalize(inverseTransformDirection(nonPerturbedNormal, viewMatrix) + terrN), 0.0)).xyz);')
  }
  mat.customProgramCacheKey = () => 'terrain-' + name
  return mat
}
