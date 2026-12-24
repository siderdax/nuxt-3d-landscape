import * as THREE from 'three'
import { bakeSurfaces, createNoiseTexture, litMaterial } from '../kit/surfaces'
import { pick } from '../kit/recipes'

// Procedural PBR surfaces for the Cyclades village.

// each recipe: void surf(vec2 uv, out vec3 col, out float h, out float rough)
const RECIPES = {
  // hand-trowelled limewash: broad undulation, brush drag, pinholes, hairline cracks
  plaster: { size: 1024, seed: 3, relief: 0.034, glsl: `
    void surf(vec2 uv, out vec3 col, out float h, out float rough) {
      vec2 w = vec2(pf(uv, vec2(3.0)), pf(uv + 0.31, vec2(3.0))) - 0.5;
      float broad = pf(uv + w * 0.06, vec2(4.0));
      float drag = pf(uv + w * 0.10, vec2(9.0, 38.0)) * 0.6 + pf(uv.yx + w * 0.12, vec2(34.0, 11.0)) * 0.4;
      float grit = pn(uv, vec2(300.0)) * 0.6 + pn(uv, vec2(620.0)) * 0.4;
      vec3 c = pv(uv + w * 0.16 + (vec2(pn(uv, vec2(40.0)), pn(uv + 0.5, vec2(40.0))) - 0.5) * 0.012, vec2(3.0), 1.0);
      float crack = (1.0 - smoothstep(0.0, 0.005, c.x)) * smoothstep(0.58, 0.74, pf(uv + 0.5, vec2(4.0)));
      vec3 pv1 = pv(uv + w * 0.05, vec2(70.0), 1.0);
      float pits = (1.0 - smoothstep(0.08 + pv1.y * 0.14, 0.16 + pv1.y * 0.18, pv1.z)) * step(0.62, pv1.y) * smoothstep(0.50, 0.68, pf(uv + 0.77, vec2(5.0)));
      h = broad * 0.62 + drag * 0.30 + grit * 0.045 - crack * 0.12 - pits * 0.05;
      float dirt = smoothstep(0.35, 0.75, pf(uv + 0.13, vec2(5.0)));
      col = mix(vec3(0.93, 0.925, 0.91), vec3(1.0), smoothstep(0.3, 0.7, broad * 0.5 + drag * 0.5));
      col = mix(col, col * vec3(0.95, 0.94, 0.915), dirt * 0.5);
      col *= 1.0 - crack * 0.28 - pits * 0.12;
      rough = 0.90 - drag * 0.10;
    }` },
  // irregular schist flagstones with the joints painted white, as every spring in the islands
  paving: { size: 2048, seed: 11, relief: 0.050, glsl: `
    void surf(vec2 uv, out vec3 col, out float h, out float rough) {
      vec2 w = vec2(pf(uv, vec2(7.0)), pf(uv + 0.41, vec2(7.0))) - 0.5;
      vec3 v = pv(uv + w * 0.040, vec2(9.0), 0.86);
      float edge = pf(uv, vec2(64.0)) * 0.05 + pf(uv + 0.2, vec2(20.0)) * 0.04;
      float d = v.x - edge;
      float stone = smoothstep(0.035, 0.075, d);
      float dome = smoothstep(0.03, 0.22, d);
      float grain = pf(uv + v.y * 3.1, vec2(26.0, 60.0));
      float cleave = ridge(uv + v.y * 5.7, vec2(11.0));
      h = stone * (0.45 + dome * 0.25 + (v.y - 0.5) * 0.14) + stone * (grain * 0.09 + cleave * 0.05) + (1.0 - stone) * pf(uv, vec2(90.0)) * 0.12;
      float t = v.y, t2 = fract(v.y * 17.3), t3 = fract(v.y * 41.7);
      vec3 s = mix(vec3(0.225, 0.215, 0.205), vec3(0.43, 0.385, 0.325), t2);
      s = mix(s, vec3(0.30, 0.335, 0.34), step(0.72, t3) * 0.75);
      s = mix(s, vec3(0.47, 0.35, 0.26), step(t3, 0.14) * 0.7);
      s *= 0.72 + grain * 0.36 + cleave * 0.22;
      vec3 lime = vec3(0.80, 0.785, 0.745) * (0.82 + 0.28 * pf(uv + 0.6, vec2(40.0)));
      float worn = smoothstep(0.50, 0.78, pf(uv + 0.27, vec2(6.0)));
      lime = mix(lime, vec3(0.44, 0.405, 0.35), worn * 0.62);
      s = mix(s, lime, (1.0 - smoothstep(0.04, 0.16, d)) * 0.28 * (1.0 - worn));
      col = mix(lime, s, stone);
      rough = mix(0.92, 0.50 + grain * 0.22 + (1.0 - dome) * 0.18, stone);
    }` }
}

export const bakeVillageSurfaces = (renderer) => bakeSurfaces(renderer, { ...RECIPES, ...pick('rock', 'sand', 'wood', 'fibre', 'weave', 'clay') })

// metres covered by one repeat of each texture
const TILE = { plaster: 2.6, paving: 4.4, rock: 5.5, sand: 3.0, wood: 0.7, fibre: 0.6, weave: 0.5, clay: 0.6 }

// world-space weathering so tiles never read as tiles
const WEATHER = {
  Plaster: /* glsl */ `
    float wb = wn(vWp * 0.42) * 0.6 + wn(vWp * 1.35) * 0.4;
    float foot = (1.0 - smoothstep(0.05, 0.85 + wb * 0.7, vWp.y)) * step(-0.4, vWp.y);
    float streak = smoothstep(0.55, 0.95, wn(vec3(vWp.x * 3.1, vWp.y * 0.32, vWp.z * 3.1))) * 0.6;
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.80, 0.74, 0.66), foot * (0.35 + wb * 0.45));
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.90, 0.87, 0.82), streak * smoothstep(0.35, 0.75, wb));
    diffuseColor.rgb *= 0.95 + wb * 0.10;`,
  Paving: /* glsl */ `
    float wb = wn(vWp * 0.55) * 0.6 + wn(vWp * 1.9) * 0.4;
    diffuseColor.rgb *= mix(vec3(0.74, 0.71, 0.67), vec3(1.12), smoothstep(0.2, 0.8, wb));`,
  Rock: /* glsl */ `
    float wb = wn(vWp * 0.30) * 0.6 + wn(vWp * 1.1) * 0.4;
    diffuseColor.rgb *= 0.72 + wb * 0.62;
    float tide = 1.0 - smoothstep(-8.0, -7.0 + wb * 0.8, vWp.y);
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.30, 0.31, 0.28), tide);`,
  Sand: /* glsl */ `
    float wb = wn(vWp * 0.35);
    diffuseColor.rgb *= 0.88 + wb * 0.22;
    float wet = 1.0 - smoothstep(-7.93, -7.80 + 0.02 * wb, vWp.y);
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.42, 0.39, 0.36), wet);`
}
const WEATHER_ROUGH = {
  Rock: 'roughnessFactor = mix(roughnessFactor, 0.34, tide);',
  Sand: 'roughnessFactor = mix(roughnessFactor, 0.22, wet);'
}

const patch = (mat, o) => litMaterial(mat, { ...o, weather: WEATHER[o.name], weatherRough: WEATHER_ROUGH[o.name] })
const std = (o) => new THREE.MeshStandardMaterial(o)

// name -> material, for the meshes of cyclades-village.glb
export function createVillageMaterials(S, { lightMap, lightScale, signTaverna, signMenu, checkTex }) {
  const surf = (k, o = {}) => std({ map: S[k].map, normalMap: S[k].normalMap, ...o })
  const lm = { lightMap, lightMapIntensity: 1 }, noise = createNoiseTexture()
  const M = {
    Plaster: patch(surf('plaster', { ...lm, vertexColors: true, roughness: 1, normalScale: new THREE.Vector2(0.55, 0.55) }), { name: 'Plaster', scale: lightScale, tile: TILE.plaster, noise }),
    Paving: patch(surf('paving', { ...lm, roughness: 1, normalScale: new THREE.Vector2(0.6, 0.6) }), { name: 'Paving', scale: lightScale, tile: TILE.paving, noise, glossy: true }),
    Rock: patch(surf('rock', { ...lm, roughness: 1, normalScale: new THREE.Vector2(1.1, 1.1) }), { name: 'Rock', scale: lightScale, tile: TILE.rock, noise }),
    Sand: patch(surf('sand', { ...lm, roughness: 1, normalScale: new THREE.Vector2(0.9, 0.9) }), { name: 'Sand', scale: lightScale, tile: TILE.sand, noise })
  }
  const v = (name, mat, tile) => { M[name] = patch(mat, { name, vertexLit: true, scale: lightScale, tile, packed: !!mat.normalMap, glossy: ['Wood', 'Metal', 'Ceramic'].includes(name) }) }
  v('Wood', surf('wood', { vertexColors: true, roughness: 1 }), TILE.wood)
  v('Metal', std({ vertexColors: true, roughness: 0.42, metalness: 0.85 }))
  v('Stone', surf('clay', { vertexColors: true, roughness: 0.8 }), TILE.clay)
  v('Ceramic', surf('clay', { vertexColors: true, roughness: 0.82, normalScale: new THREE.Vector2(0.6, 0.6) }), TILE.clay)
  v('Cloth', surf('weave', { vertexColors: true, roughness: 1, side: THREE.DoubleSide }), TILE.weave)
  v('Thatch', surf('fibre', { vertexColors: true, roughness: 1, side: THREE.DoubleSide }), TILE.fibre)
  v('Check', std({ map: checkTex, roughness: 0.92, side: THREE.DoubleSide }))
  v('SignTaverna', std({ map: signTaverna, roughness: 0.75 }))
  v('SignMenu', std({ map: signMenu, roughness: 0.9 }))
  M.Glass = std({ color: 0x0b1218, roughness: 0.06, metalness: 0.0, envMapIntensity: 1.5, side: THREE.DoubleSide })
  M.Glow = new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(3.1, 2.5, 1.9), side: THREE.DoubleSide })
  // moving parts are lit by the environment instead of the bake
  M.SailWood = patch(surf('wood', { vertexColors: true, roughness: 1 }), { name: 'SailWood', baked: false, tile: TILE.wood })
  M.SailCloth = patch(surf('weave', { vertexColors: true, roughness: 1, side: THREE.DoubleSide }), { name: 'SailCloth', baked: false, tile: TILE.weave })
  return { materials: M, noise }
}
