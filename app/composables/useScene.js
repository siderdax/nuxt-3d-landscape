import * as THREE from 'three'
import { useWalkScene } from '../models/kit/useWalkScene'
import { createDrift } from '../models/kit/atmosphere'
import { createGround } from '../models/kit/ground'
import { createGulls } from '../models/kit/gulls'
import { bakeWaves, createWater } from '../models/kit/water'
import { addSun, loadWorld } from '../models/kit/world'
import { createFoliage, readSow } from '../models/landscape/foliage'
import { createLife } from '../models/landscape/life'
import { SKY } from '../models/landscape/sky'
import { CUSTOM, RECIPES, lakeMaterials, paintSigns } from '../models/landscape/surfaces'

// First-person walk around a mountain lake in the golden hour: flower meadow, boathouse, pier with
// a steam launch, rose pavilion, creek and waterfall, lookout hill.
//
// The world is authored and lit by scripts/blender/build_landscape_world.py; the sun is the only
// real-time light. The lake lies north (-z) of the meadow.

const WATER_Y = 0
const SUN_COLOR = [1, 0.66, 0.36]

const SPOTS = {
  overview: { x: -5.6, z: 28.8, yaw: -12, pitch: -0.08 },
  lake: { x: -6.2, z: -4.2, yaw: -16, pitch: 0.03 },
  pier: { x: 3.0, z: -6.0, yaw: 0, pitch: 0.03 },
  boathouse: { x: -14.6, z: -1.0, yaw: 32, pitch: 0.06 },
  gazebo: { x: 31.0, z: -3.4, yaw: -26, pitch: 0.08 },
  launch: { x: 1.2, z: -27.6, yaw: -24, pitch: 0.0 }
}
const GULLS = [{ cx: 6, cy: 9, cz: -34, r: 15, speed: 0.16, phase: 0 }, { cx: -6, cy: 12, cz: -40, r: 20, speed: -0.12, phase: 2.2 }, { cx: 16, cy: 7, cz: -28, r: 11, speed: 0.19, phase: 4.1 }]

const ground = createGround()
let place = null // decks and floors, from the build

// floor under (x, z) where it is not the terrain; null = plain ground, false = nothing to stand on
function floor(x, z) {
  if (!place) return null
  const [px, pz0, pz1, pw, py, pt] = place.pier
  if (z < pz0 + 0.1 && z > pz1 - 3 && Math.abs(x - px) < (z < pz1 + 0.25 ? pt : pw) + 0.05) return THREE.MathUtils.lerp(py, ground.height(px, pz0), THREE.MathUtils.smoothstep(z, -6.3, pz0))
  const [bx, bz, bw, bd, by] = place.boathouse, a = x - bx, b = z - bz
  if (b > 4.45 && Math.abs(a) < 2.2 && b < 7.6) return b < 7.02 ? by : by - (b < 7.3 ? 0.14 : 0.29)
  if (Math.abs(a) < bw - 0.02 && b > -bd - 0.25 && b < 4.5) return Math.abs(a) < 1.42 && b < 1.52 ? false : by
  if (a > -5.32 && a < -bw + 0.02 && b > -3.7 && b < 3.8) return by
  const [gx, gz, gy, gr] = place.gazebo, d = Math.hypot(x - gx, z - gz)
  if (d < gr + 1.3) {
    const e = (x - gx) * place.entry[0] + (z - gz) * place.entry[1], s = Math.abs((z - gz) * place.entry[0] - (x - gx) * place.entry[1])
    if (s < 0.92 && e > 0) return e < 3.28 ? gy : (e < 3.66 ? gy - 0.13 : (e < 4.04 ? gy - 0.32 : null))
    return d < gr ? gy : false
  }
  const [rx, rz, rl, rw, ry, rise] = place.bridge
  if (Math.abs(x - rx) < rl + 0.1 && Math.abs(z - rz) < rw - 0.02) return ry + rise * Math.max(0, 1 - ((x - rx) / rl) ** 2)
  return null
}
const groundY = (x, z) => floor(x, z) || ground.height(x, z)
function allowed(x, z) {
  if (!ground.ready) return true
  const f = floor(x, z)
  if (f !== null) return f !== false
  const h = ground.height(x, z)
  if (h < 0.07 || x < -36 || x > 46 || z > 41) return false
  return Math.hypot(ground.height(x + 0.3, z) - ground.height(x - 0.3, z), ground.height(x, z + 0.3) - ground.height(x, z - 0.3)) < 0.72
}

export function useScene(containerRef) {
  return useWalkScene(containerRef, {
    name: 'landscape',
    walk: { spots: SPOTS, first: 'overview', groundY, allowed },
    stage: { exposure: 1.12, bloom: [0.14, 0.55, 1.8], grade: { saturation: 1.18, shadows: [0.97, 0.99, 1.05], lights: [1.03, 1.0, 0.96], contrast: 0.32, vignette: 0.42 } },
    build
  })
}

// ripples of everything that swims: arms of a wake behind each hull, drawn into the wave slopes
const WAKES = /* glsl */ `
  for (int i = 0; i < 5; i++) { vec4 w = uWake[i]; if (w.w < 0.01) continue;
    vec2 q = (p - w.xy) / w.w, fw = vec2(sin(w.z), cos(w.z)); float b = -dot(q, fw), l = dot(q, vec2(fw.y, -fw.x)); if (b < -5.0 || b > 24.0 || abs(l) > 12.0) continue;
    float arm = abs(l) - 0.34 * (b + 4.4), a = exp(-arm * arm * 1.3) * exp(-max(b, 0.0) * 0.10) * smoothstep(-5.0, -3.6, b); g += vec2(fw.y, -fw.x) * sign(l) * sin(arm * 4.2) * a * 0.42;
    g += fw * sin(b * 3.4 + abs(l) * 0.9) * smoothstep(0.4, -1.2, arm) * smoothstep(3.0, 5.5, b) * exp(-b * 0.13) * 0.15; }`

async function build(stage, walk) {
  const { scene, renderer, camera, life, sized, owned, uTime, loader } = stage
  const sky = SKY.bake(renderer), waves = bakeWaves(renderer), signs = paintSigns()
  scene.background = sky.background
  scene.environment = sky.environment
  owned.push(sky, waves, signs)
  addSun(stage, { dir: SKY.sunDir, color: SUN_COLOR, intensity: 5.0, centre: [4, 5, 6], half: [46, 19], distance: 110, depth: [10, 225], normalBias: 0.035 })
  const drift = createDrift(uTime, SKY.sunDir, { petal: [0.62, 0.27, 0.05], petals: 34, count: 280 })
  scene.add(drift.points)
  sized.push(drift)

  const [world, animals] = await Promise.all([
    loadWorld(stage, {
      scene: 'landscape', recipes: RECIPES, custom: CUSTOM, ground, materials: (c) => lakeMaterials(c, { sky: SKY.glsl, skyCube: sky.background, uTime, signs }),
      noShadow: ['Ground', 'Peaks', 'Pane', 'Window', 'Fall', 'Flag', ...Object.keys(signs)], mirrored: ['Ground', 'Peaks', 'Rock', 'Wood', 'Paint', 'Stone', 'Birch', 'Window', 'Glow']
    }),
    loader.loadAsync('/models/landscape/landscape-animals.glb')
  ])
  if (!world || stage.disposed) return
  const { layout } = world.extras, { sampleLight, anchors, byName, materials } = world
  place = layout
  walk.circles.push(...layout.solid, ...layout.rocks)
  // boathouse walls (front and side doors stay open) and the lake edge of its floor
  const [bx, bz, bw, bd] = layout.boathouse, wall = (a0, a1, b0, b1) => walk.rects.push([bx + a0, bx + a1, bz + b0, bz + b1])
  wall(-bw - 0.05, -0.95, bd - 0.05, bd + 0.08); wall(0.95, bw + 0.05, bd - 0.05, bd + 0.08); wall(bw - 0.05, bw + 0.05, -bd, bd)
  wall(-bw - 0.05, -bw + 0.05, -bd, 0.80); wall(-bw - 0.05, -bw + 0.05, 1.70, bd); wall(-bw, bw, -bd - 0.2, -bd); wall(-5.4, -5.24, -3.7, 3.8); wall(-5.4, -bw, 3.70, 3.86); wall(-5.4, -bw, -3.8, -3.6); wall(-2.25, -2.08, 4.6, 6.95); wall(2.08, 2.25, 4.6, 6.95)

  const wakes = Array.from({ length: 5 }, () => new THREE.Vector4())
  const water = createWater(renderer, {
    y: WATER_Y, sky: SKY, skyCube: sky.background, camera, coastMeshes: [byName.Ground, byName.Rock], coast: [-52, 56, -72, 24], size: 260, floor: -5, top: 24, coastSize: 1024, mirrorSize: [896, 504],
    sunColor: SUN_COLOR, waveTarget: waves, waves: 0.30, shallow: [0.050, 0.060, 0.022], deep: [0.006, 0.016, 0.012], murk: 0.75, crest: [0.03, 0.03, 0.012], absorb: 1.0, maxReflect: 0.90, mirror: [0.96, 0.9], glitter: 0.8, foam: 0.30, foamColor: [0.42, 0.36, 0.26], haze: 0.0009, breakDepth: 0.2, fires: 4, fireColor: [0.9, 0.42, 0.13],
    uniforms: { uWake: { value: wakes } }, head: 'uniform vec4 uWake[5];', ripples: WAKES
  })
  owned.push(water)
  scene.add(water.mesh)
  life.push((t) => water.update(t, camera.position.z < 34, scene))
  ;[[2.0, 2.4, -9.6, 0.5], [6.6, 2.4, -26.9, 0.5], [-0.6, 2.4, -26.9, 0.4], [-20, 2.7, -12.5, 0.6]].forEach((f, i) => water.fires[i].set(...f))

  const sow = readSow(layout.sow)
  const fauna = createLife(animals, { sampleLight, uTime, camera, ground, layout, node: world.node, anchors, sow, wakes })
  scene.add(fauna.group)
  sized.push(...fauna.sized)
  owned.push(fauna)
  walk.circles.push(...fauna.solids)

  const foliage = createFoliage({ anchors, sow: sow.filter(([x, z]) => fauna.clear.every(([u, v, q]) => Math.hypot(x - u, z - v) > q)), ground, sampleLight, uTime, lightScale: world.lightScale, woodMaterial: materials.Bark })
  scene.add(foliage.group)
  owned.push(foliage)
  let drawn = 0 // the first frames draw every plant into the shadow map
  life.push(() => { if (++drawn > 3) foliage.thin(camera, 10, 42, 0.32) })

  const [px, , pz1] = layout.pier
  life.push(fauna.update, createGulls(stage, GULLS, [[px - 3.95, 1.17, pz1 - 2.75, 0.6]], 0.72))
}
