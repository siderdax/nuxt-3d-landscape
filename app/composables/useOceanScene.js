import * as THREE from 'three'
import { useWalkScene } from '../models/kit/useWalkScene'
import { createCampfire, createDrift, createIslands } from '../models/kit/atmosphere'
import { createGround } from '../models/kit/ground'
import { createGulls } from '../models/kit/gulls'
import { bakeWaves, createWater } from '../models/kit/water'
import { addSun, loadWorld } from '../models/kit/world'
import { createFoliage } from '../models/ocean/foliage'
import { createLife } from '../models/ocean/life'
import { SKY } from '../models/ocean/sky'
import { CUSTOM, RECIPES, islandMaterials, paintSigns } from '../models/ocean/surfaces'

// First-person walk over a tropical island at sunset.
//
// The island (terrain, reef, rocks, lighthouse, pier, beach bar, sloop, palm trunks) is authored
// and lit by scripts/blender/build_ocean_world.py; the sun is the only real-time light. The
// crescent beach opens to the north-north-east (-z, +x), where the sun goes down.

const WATER_Y = 0
const SUN_COLOR = [1, 0.56, 0.27]

const SPOTS = {
  arrival: { x: -2.6, z: 0.2, yaw: -20, pitch: 0.03 },
  harbor: { x: 12.4, z: -15.0, yaw: 10, pitch: 0.03 },
  lighthouse: { x: -13.2, z: -2.4, yaw: 56, pitch: 0.24 },
  lagoon: { x: 9.0, z: -18.5, yaw: 62, pitch: -0.32 },
  sunset: { x: -9.6, z: -2.9, yaw: -28, pitch: 0.0 },
  cove: { x: 23.4, z: 0.4, yaw: -72, pitch: -0.06 }
}

const ISLANDS = [
  { x: -520, z: -820, rx: 230, rz: 90, h: 128, ry: 0.2, seed: 5 },
  { x: -170, z: -1180, rx: 190, rz: 90, h: 96, ry: -0.1, seed: 12 },
  { x: 760, z: -760, rx: 250, rz: 110, h: 150, ry: -0.5, seed: 27 },
  { x: -880, z: 60, rx: 300, rz: 120, h: 170, ry: 1.3, seed: 33 },
  { x: 700, z: 380, rx: 260, rz: 110, h: 140, ry: 0.9, seed: 44 },
  { x: -240, z: 760, rx: 260, rz: 100, h: 120, ry: 0.1, seed: 51 }
]

const GULLS = [
  { cx: -22, cy: 17, cz: -14, r: 12, speed: 0.31, phase: 0 },
  { cx: -12, cy: 11, cz: -48, r: 15, speed: 0.25, phase: 2.2 },
  { cx: 14, cy: 7.5, cz: -34, r: 10, speed: 0.34, phase: 5.4 },
  { cx: 30, cy: 12, cz: -12, r: 13, speed: 0.29, phase: 3.3 },
  { cx: 2, cy: 15, cz: -22, r: 17, speed: 0.22, phase: 1.1 }
]

const ground = createGround()
let deck = null // layout of the pier and the bar, from the build

function onDeck(x, z, pad = 0.36) {
  if (!deck) return null
  const [px, z0, ramp, , pw, py] = deck.pier, [sx0, sx1, sz0, sz1] = deck.swim, [ex0, ex1, ez0, ez1] = deck.end
  if (x > ex0 - pad && x < ex1 + pad && z > ez0 - pad && z < ez1 + 0.1) return py
  if (x > sx0 - pad && x < sx1 && z > sz0 - pad && z < sz1 + pad) return py - 0.22
  if (Math.abs(x - px) < pw + pad && z < z0 && z > ez0) { const foot = ground.height(px, z0) + 0.06; return z > ramp ? foot + (py - foot) * (z0 - z) / (z0 - ramp) : py }
  const [hx, hz, hr, w, d, hy] = deck.hut, dx = x - hx, dz = z - hz, a = dx * Math.cos(hr) - dz * Math.sin(hr), b = dx * Math.sin(hr) + dz * Math.cos(hr)
  return Math.abs(a) < w + 0.1 && Math.abs(b) < d + 0.1 ? hy : null
}
const groundY = (x, z) => onDeck(x, z) ?? ground.height(x, z)

function allowed(x, z) {
  if (!ground.ready || onDeck(x, z) !== null) return true
  const h = ground.height(x, z)
  if (h < -0.42 || Math.abs(x) > 35 || z < -33 || z > 19) return false // knee-deep is far enough
  return Math.hypot(ground.height(x + 0.3, z) - ground.height(x - 0.3, z), ground.height(x, z + 0.3) - ground.height(x, z - 0.3)) < 0.86
}

export function useOceanScene(containerRef) {
  return useWalkScene(containerRef, {
    name: 'ocean',
    walk: { spots: SPOTS, first: 'arrival', groundY, allowed },
    stage: { exposure: 1.05, bloom: [0.14, 0.55, 1.9], grade: { saturation: 1.38, shadows: [0.95, 0.98, 1.09], lights: [1.03, 1.0, 0.96], contrast: 0.34 } },
    build
  })
}

async function build(stage, walk) {
  const { scene, renderer, camera, life, sized, owned, uTime, loader } = stage
  const sky = SKY.bake(renderer), waves = bakeWaves(renderer), signs = paintSigns()
  scene.background = sky.background
  scene.environment = sky.environment
  owned.push(sky, waves, signs)
  addSun(stage, { dir: SKY.sunDir, color: SUN_COLOR, intensity: 5.6, centre: [1, 4.5, -7], half: [42, 15.5] })
  scene.add(createIslands({ list: ISLANDS, y: WATER_Y, sky: SKY, sunColor: SUN_COLOR, ambient: [0.40, 0.36, 0.56], tint: [0.075, 0.115, 0.045], cliffTint: [0.10, 0.03, 0.03], sharp: 1.7 }))
  const drift = createDrift(uTime, SKY.sunDir, { petal: [0.85, 0.30, 0.10], petals: 20 })
  scene.add(drift.points)
  sized.push(drift)

  const [world, animals] = await Promise.all([
    loadWorld(stage, {
      scene: 'ocean', recipes: RECIPES, custom: CUSTOM, ground, materials: (c) => islandMaterials(c, { waves: waves.texture, uTime, signs }),
      noShadow: ['Ground', 'Coral', 'Cloth', ...Object.keys(signs)], mirrored: ['Rock', 'Arch', 'Wood', 'Stone', 'Paint']
    }),
    loader.loadAsync('/models/ocean/ocean-animals.glb')
  ])
  if (!world || stage.disposed) return
  const { layout } = world.extras, { sampleLight, anchors, byName, materials } = world
  deck = layout
  const [px, , , , pw] = layout.pier, [sx0, , sz0, sz1] = layout.swim, end = layout.end
  walk.rects.push([px + pw, px + pw + 0.16, end[3], -7.2], [px - pw - 0.16, px - pw, end[3], sz0 - 0.1], [px - pw - 0.16, px - pw, sz1 + 0.1, -7.2], [sx0 - 0.1, sx0, sz0, sz1])
  walk.circles.push(...layout.solid, ...layout.rocks)

  const water = createWater(renderer, {
    y: WATER_Y, sky: SKY, skyCube: sky.background, camera, coastMeshes: [byName.Ground, byName.Rock, byName.Arch], coast: [-52, 52, -70, 40], floor: -8, top: 30, coastSize: 1024,
    sunColor: SUN_COLOR, waveTarget: waves, waves: 0.85, shallow: [0.030, 0.30, 0.29], deep: [0.006, 0.055, 0.115], murk: 0.30, crest: [0.05, 0.12, 0.09], absorb: 0.36, foamColor: [0.62, 0.55, 0.60], haze: 0.0010, breakDepth: 0.95, fires: 3
  })
  owned.push(water)
  scene.add(water.mesh)
  life.push((t) => water.update(t, true, scene))

  const planted = anchors.filter(([kind, p]) => kind !== 'seagrape' || Math.hypot(p[0] - 0.1, p[2] + 2.6) > 1.5) // keep the first view open
  const foliage = createFoliage({ anchors: planted, sampleLight, woodMaterial: materials.Bark, uTime, lightScale: world.lightScale })
  scene.add(foliage.group)
  owned.push(foliage)
  const bulk = { hibiscus: 0.5, seagrape: 0.52, banana: 0.3, monstera: 0.3, ginger: 0.25 }
  for (const [kind, p, s] of planted) if (bulk[kind]) walk.circles.push([p[0], p[2], bulk[kind] * s])

  // fires: the big one mirrors in the wet sand, torches only flicker
  let slot = 0
  for (const [kind, p] of anchors) {
    if (kind !== 'fire' && kind !== 'torch') continue
    const fire = createCampfire(new THREE.Vector3(...p), uTime, kind === 'fire' ? {} : { size: 0.36, embers: false })
    fire.group.traverse((o) => o.layers.set(1))
    scene.add(fire.group)
    sized.push(fire)
    if (kind === 'fire') { const f = water.fires[slot++].set(p[0], p[1] + 0.6, p[2], 1); life.push((t) => { f.w = 1 + Math.sin(t * 11) * 0.14 + Math.sin(t * 17.3) * 0.1 }) }
  }
  water.fires[slot++].set(end[0] + 0.4, 2.3, end[3], 0.35)
  water.fires[slot++].set(end[1] - 0.4, 2.3, end[2], 0.35)
  life.push(createBeam(scene, anchors.find((a) => a[0] === 'beam')[1]))

  // the sloop rides at its mooring
  const sloop = world.node('Sloop'), yaw = sloop.rotation.y, sy = sloop.position.y
  sloop.rotation.order = 'YXZ'
  life.push((t) => {
    sloop.position.y = sy + Math.sin(t * 0.8) * 0.045
    sloop.rotation.set(Math.sin(t * 0.72) * 0.022, yaw + Math.sin(t * 0.3) * 0.012, Math.sin(t * 0.9 + 0.8) * 0.014)
  })
  walk.circles.push([layout.sloop[0], layout.sloop[2], 1])

  const fauna = createLife(animals, { sampleLight, uTime, camera, ground, layout, waterY: WATER_Y })
  scene.add(fauna.group)
  sized.push(fauna.splash)
  life.push(fauna.update, createGulls(stage, GULLS, [[layout.pier[0] + pw + 0.08, layout.pier[5] + 0.95, -20.2, 0.4], [-17.9, 1.55, -17.9, 2.2]]))
}

// two faint shafts turning in the lighthouse lantern
function createBeam(scene, at) {
  const L = 46, geo = new THREE.CylinderGeometry(2.4, 0.18, L, 20, 1, true).rotateX(Math.PI / 2).translate(0, 0, L / 2)
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec3 vP, vV, vN; void main() { vP = position; vec4 w = modelMatrix * vec4(position, 1.0); vV = normalize(cameraPosition - w.xyz); vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `varying vec3 vP, vV, vN; void main() { float e = pow(abs(dot(normalize(vV), normalize(vN))), 2.0), f = 1.0 - clamp(vP.z / ${L}.0, 0.0, 1.0); gl_FragColor = vec4(vec3(1.0, 0.74, 0.42) * e * f * f * 0.20, 1.0); }`
  })
  const group = new THREE.Group()
  for (const a of [0, Math.PI]) { const m = new THREE.Mesh(geo, mat); m.rotation.y = a; m.renderOrder = 6; m.layers.set(1); group.add(m) }
  group.position.set(...at)
  scene.add(group)
  return (t) => { group.rotation.y = t * 0.42 }
}
