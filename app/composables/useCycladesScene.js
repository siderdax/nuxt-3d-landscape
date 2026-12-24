import * as THREE from 'three'
import { createGull, createGullMaterials, createPerchedGull, updateGull, updatePerchedGull } from '../models/gull'
import { useWalkScene } from '../models/kit/useWalkScene'
import { createLightProbe } from '../models/kit/probe'
import { SUN_DIR, bakeSky } from '../models/cyclades/sky'
import { bakeVillageSurfaces, createVillageMaterials } from '../models/cyclades/surfaces'
import { beachHeight, createSea } from '../models/cyclades/water'
import { createFoliage, createLaundry } from '../models/cyclades/foliage'
import { createAnimals } from '../models/cyclades/animals'
import { createCampfire, createDrift, createIslands, paintSigns } from '../models/cyclades/atmosphere'

// First-person walk through a Cycladic village at golden hour.
//
// The static village (walls, stairs, joinery, props, cliffs, beach, windmill) is authored by
// scripts/blender/build_cyclades_village.py. Its GLB carries baked sky, lantern and bounce light:
// a lightmap for the big surfaces and a per-vertex _LIGHT attribute for joinery and props. At
// runtime the only real-time light is the sun, through one shadow map that is rendered once.
//
// Layout: the street spine runs along Z (x = 0) from the church (z = 34) to the cliff edge
// (z = -19.5); the shore alley and the cliff stairs lead down to the cove in the north-west.

const SEA_Y = -8.0
const STAIR = { x1: -11.2, x2: -7.4, zTop: -20, zBot: -30.4, yBot: -7.42 }

const MODELS = {
  village: '/models/cyclades/cyclades-village.glb',
  light: '/models/cyclades/cyclades-village-light.webp',
  caique: '/models/cyclades/cyclades-caique.glb',
  animals: '/models/cyclades/cyclades-animals.glb'
}

// walkable union of rects [x1, x2, z1, z2]; neighbours must overlap by more than two body radii
const WALK_RECTS = [
  [-2.7, 2.7, -19.5, 33.5],      // main street
  [-6.5, 2.7, -7.5, 1.5],        // bell tower plaza
  [1.9, 8.4, -3.2, -0.8],        // right alley
  [7.4, 13.1, -8.0, 2.5],        // taverna terrace
  [-7.0, -1.9, 4.8, 7.8],        // left alley dead end
  [-11.2, -1.9, -12.5, -8.5],    // shore alley, upper leg
  [-11.2, -7.4, -20, -11.6],     // shore alley, north leg
  [-11.2, -7.4, -31.6, -19.2],   // cliff stairs
  [-26.5, -11.2, -39.4, -24.0],  // cove, west
  [-12.1, -6.1, -39.4, -30.7],   // cove, foot of the stairs
  [-6.9, 2.5, -39.4, -24.0]      // cove, east
]

// solid things inside the walkable area
const BLOCK_RECTS = [
  [-2.95, -1.65, 2.2, 3.9], [1.65, 2.95, 2.2, 3.9],                      // bridge house piers
  [-2.75, -1.82, 13.1, 18.75],                                           // outside stair
  [-6.6, -6.05, -1.7, 1.4], [2.25, 2.8, 11.0, 12.9], [-2.8, -2.28, 32.0, 34.0], [2.28, 2.8, -9.6, -8.0],
  [7.3, 7.85, -4.6, -3.4], [12.62, 13.2, -5.4, -3.2], [-1.6, 1.4, -19.6, -19.02],
  ...[[-21.7, -32.6], [-20.0, -32.7], [-17.6, -33.0], [-15.9, -33.1], [-4.0, -33.2], [-2.4, -33.1]].map(([x, z]) => [x - 0.36, x + 0.36, z - 1.0, z + 1.0])
]
const BLOCK_CIRCLES = [
  [-4.5, -5.2, 1.08], [1.7, -6.2, 0.68],                                 // olive planter, well
  [8.75, 0.35, 0.5], [10.75, 0.6, 0.5], [12.2, -0.15, 0.5], [11.0, -5.6, 0.5],
  [8.05, 0.4, 0.24], [9.45, 0.25, 0.24], [8.8, 1.1, 0.24], [10.05, 0.7, 0.24], [11.45, 0.55, 0.24], [10.7, 1.3, 0.24], [12.15, 0.62, 0.24], [12.25, -0.9, 0.24], [10.35, -5.3, 0.24], [11.65, -5.95, 0.24],
  [7.75, -0.75, 0.1], [10.35, -0.75, 0.1], [12.95, -0.75, 0.1], [7.95, -1.55, 0.3],
  [12.85, 1.95, 0.34], [2.35, 5.3, 0.32], [9.55, 2.2, 0.36], [2.3, 4.55, 0.34],
  [-2.32, 5.25, 0.32], [-2.42, 13.55, 0.24], [6.9, -1.15, 0.3], [-3.05, -7.1, 0.33], [2.35, 1.75, 0.27], [-7.85, -19.0, 0.28],
  [-20.9, -32.2, 0.1], [-16.8, -32.6, 0.1], [-3.2, -32.8, 0.1],
  [-13.2, -35.0, 0.8], [-14.1, -34.0, 0.4], [-12.0, -35.5, 0.4],
  [-9.9, -34.7, 0.62], [-9.2, -35.4, 0.68], [-8.5, -36.1, 0.6], [-25.4, -35.1, 0.55], [-25.0, -34.4, 0.6], [-24.6, -33.6, 0.55],
  [-15.4, -36.0, 0.6], [-19.8, -27.0, 0.5], [0.6, -31, 0.65], [-5.7, -34.4, 0.4], [-24.6, -29.4, 0.6], [-13.0, -30.4, 0.35], [1.2, -34.6, 0.42], [-22.6, -37.6, 0.48],
  [-6.8, -32.0, 0.42], [-10.9, -31.3, 0.32]
]

const ANIMALS = [
  { name: 'Donkey', x: -4.3, y: 0, z: -2.5, ry: 1.15, r: 0.5 },
  { name: 'CatSit', x: -6.3, y: 0.44, z: 0.35, ry: 1.3 },
  { name: 'CatWalk', x: 1.15, y: 0, z: 23.4, ry: -0.35, r: 0.14 },
  { name: 'CatSit', x: 9.35, y: 0, z: -1.55, ry: 0.25, r: 0.14, scale: 0.95 },
  { name: 'CatLoaf', x: 12.9, y: 0.44, z: -4.2, ry: -1.9 },
  { name: 'CatLoaf', x: 1.75, y: 0.16, z: 33.75, ry: 2.8 },
  { name: 'CatWalk', x: -9.6, y: 0, z: -14.6, ry: 2.7, r: 0.14, scale: 0.94 }
]

const SPOTS = {
  street: { x: 0, z: 28, yaw: 0, pitch: 0.03 },
  plaza: { x: -0.6, z: 0.4, yaw: 52, pitch: 0.2 },
  taverna: { x: 10.2, z: -3.9, yaw: 180, pitch: 0.06 },
  terrace: { x: 9.3, z: -3.6, yaw: -27, pitch: 0.0 },
  overlook: { x: 0.4, z: -17.6, yaw: -8, pitch: 0.0 },
  cove: { x: -14.2, z: -31.0, yaw: -10, pitch: 0.0 }
}

const beach = (x, z) => beachHeight(x, z, SEA_Y)

function groundY(x, z) {
  if (z <= STAIR.zTop && x >= STAIR.x1 - 0.5 && x <= STAIR.x2 + 0.5 && z >= STAIR.zBot) {
    return STAIR.yBot * (STAIR.zTop - z) / (STAIR.zTop - STAIR.zBot)
  }
  return z < STAIR.zTop - 0.4 && x < 3 ? beach(x, z) : 0
}

const inRects = (x, z) => WALK_RECTS.some(([x1, x2, z1, z2]) => x >= x1 && x <= x2 && z >= z1 && z <= z2)

export function useCycladesScene(containerRef) {
  return useWalkScene(containerRef, {
    name: 'cyclades',
    walk: { spots: SPOTS, first: 'street', groundY, allowed: inRects, circles: BLOCK_CIRCLES.slice(), rects: BLOCK_RECTS },
    build
  })
}

async function build(stage, walk) {
  const { scene, sized, life, uTime, owned, renderer } = stage
  stage.sky = bakeSky(renderer)
  scene.background = stage.sky.background
  scene.environment = stage.sky.environment
  owned.push(stage.sky)
  addSun(stage)
  scene.add(createIslands({ seaY: SEA_Y, sunDir: SUN_DIR }))
  const drift = createDrift(uTime, SUN_DIR)
  scene.add(drift.points)
  sized.push(drift)
  life.push(createGulls(stage))
  await loadVillage(stage, walk)
}

function addSun({ scene, renderer }) {
  const sun = new THREE.DirectionalLight(new THREE.Color(1, 0.62, 0.31), 5) // same units as the bake
  const centre = new THREE.Vector3(2, 0, -4)
  sun.position.copy(centre).addScaledVector(SUN_DIR, 90)
  sun.target.position.copy(centre)
  sun.castShadow = true
  const s = sun.shadow, big = renderer.capabilities.maxTextureSize >= 8192
  s.mapSize.set(big ? 4096 : 2048, big ? 2048 : 1024)
  Object.assign(s.camera, { left: -42, right: 42, bottom: -19, top: 19, near: 20, far: 165 })
  s.bias = -0.0004
  s.normalBias = 0.025
  s.radius = 1.6
  scene.add(sun, sun.target)
}

// ---------- the village and everything that depends on it ----------
async function loadVillage(stage, walk) {
  const { loader, renderer, scene, camera, life, sized, owned, uTime, sky } = stage
  const [gltf, lightMap] = await Promise.all([loader.loadAsync(MODELS.village), stage.loadLightmap(MODELS.light)])
  if (stage.disposed) { lightMap.dispose(); return }
  const { anchors, lightScale } = gltf.scene.userData

  const surfaces = bakeVillageSurfaces(renderer), signs = paintSigns()
  owned.push(lightMap, signs, ...Object.values(surfaces))
  const { materials, noise } = createVillageMaterials(surfaces, { lightMap, lightScale, signTaverna: signs.taverna, signMenu: signs.menu, checkTex: signs.check })
  owned.push(noise, ...Object.values(materials))

  const village = gltf.scene, sails = village.getObjectByName('Sails')
  const mirrored = new Set(['Plaster', 'Rock', 'Sand'])
  const byName = {}
  village.traverse((o) => {
    if (!o.isMesh) return
    const name = o.material.name, onSail = o.parent === sails
    o.material.dispose()
    o.material = materials[onSail ? 'Sail' + name : name]
    o.castShadow = !['Glow', 'Paving', 'Sand', 'SignMenu', 'SignTaverna'].includes(name) && !onSail
    o.receiveShadow = name !== 'Glow'
    if (!mirrored.has(name) && !onSail) o.layers.set(1) // too small to matter in the sea's mirror
    byName[name] ??= o
  })
  village.updateMatrixWorld(true)
  scene.add(village)
  life.push((t) => { sails.rotation.z = -t * 0.32 })
  sails.rotation.order = 'YXZ'
  const pivot = new THREE.Group() // keep the baked orientation, spin inside it
  pivot.position.copy(sails.position)
  pivot.quaternion.copy(sails.quaternion)
  sails.parent.add(pivot)
  pivot.add(sails)
  sails.position.set(0, 0, 0)
  sails.quaternion.identity()

  const sea = createSea(renderer, { seaY: SEA_Y, skyCube: sky.background, coastMeshes: [byName.Sand, byName.Rock, byName.Plaster], camera })
  owned.push(sea)
  scene.add(sea.mesh)
  life.push((t) => sea.update(t, walk.ctrl.pos.z < -7 || walk.ctrl.pos.x > 5))

  const sampleLight = createLightProbe(village, lightScale)
  const foliage = createFoliage({ anchors, sampleLight, woodMaterial: materials.Wood, stoneMaterial: materials.Stone, uTime, lightScale })
  foliage.group.traverse((o) => o.layers.set(1))
  scene.add(foliage.group)
  const laundry = createLaundry({ anchors, sampleLight, weave: surfaces.weave.normalMap, uTime })
  laundry.mesh.layers.set(1)
  scene.add(laundry.mesh)
  owned.push(foliage, laundry)

  const potted = new Set(['geranium', 'basil', 'lemon', 'lavender', 'agave'])
  for (const [kind, p, s] of anchors) {
    if (potted.has(kind) && p[1] > 0.2 && p[1] < 0.75) walk.circles.push([p[0], p[2], 0.3 * s])
    if (kind === 'fire') {
      const fire = createCampfire(new THREE.Vector3(...p), uTime)
      fire.group.traverse((o) => o.layers.set(1))
      scene.add(fire.group)
      sized.push(fire)
      sea.fire.set(p[0], p[1] + 0.6, p[2], 1)
      life.push((t) => { sea.fire.w = 1 + Math.sin(t * 11) * 0.14 + Math.sin(t * 17.3) * 0.1 })
    }
  }
  const [, pets] = await Promise.all([loadCaique(stage), loader.loadAsync(MODELS.animals)])
  if (stage.disposed) return
  const animals = createAnimals(pets, ANIMALS, { sampleLight, uTime, camera })
  scene.add(animals.group)
  life.push(animals.update)
  for (const a of ANIMALS) if (a.r) walk.circles.push([a.x, a.z, a.r])
  walk.circles.push([-3.7, -2.2, 0.36], [-4.85, -2.8, 0.36]) // the donkey is longer than it is wide
}

async function loadCaique(stage) {
  const { loader, scene, life } = stage
  const { scene: boat } = await loader.loadAsync(MODELS.caique)
  if (stage.disposed) return
  boat.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true })
  const base = new THREE.Vector3(-16.5, SEA_Y + 0.02, -46.5), yaw = -Math.PI / 2 - 0.35
  boat.position.copy(base)
  scene.add(boat)
  life.push((t) => {
    boat.position.y = base.y + Math.sin(t * 0.9) * 0.06
    boat.rotation.set(Math.sin(t * 0.75) * 0.025, yaw + Math.sin(t * 0.28) * 0.04, Math.sin(t * 0.85 + 0.9) * 0.04)
  })
}

// ---------- gulls (shared model) ----------
function createGulls({ scene, owned }) {
  const materials = createGullMaterials()
  owned.push(materials.wingTex, materials.tailTex)
  const flock = [
    { cx: 0, cy: 13, cz: -14, r: 11, speed: 0.32, phase: 0 },
    { cx: 26, cy: 10, cz: -38, r: 16, speed: 0.24, phase: 2.2 },
    { cx: -4, cy: 12, cz: 16, r: 9, speed: 0.36, phase: 4.1 },
    { cx: -12, cy: 2.5, cz: -40, r: 10, speed: 0.34, phase: 5.4 },
    { cx: 24, cy: 14, cz: -18, r: 13, speed: 0.29, phase: 3.3 },
    { cx: -8, cy: 6.5, cz: -46, r: 12, speed: 0.31, phase: 1.8 }
  ].map((cfg) => {
    const gull = createGull(materials)
    gull.group.scale.setScalar(0.82)
    gull.group.traverse((o) => o.layers.set(1))
    scene.add(gull.group)
    return { ...gull, cfg }
  })
  const perched = createPerchedGull(materials)
  perched.group.scale.setScalar(0.82)
  perched.group.position.set(13.3, 0.86 + 0.215 * 0.82, -6.4)
  perched.group.rotation.y = Math.PI * 0.62
  perched.group.traverse((o) => { o.layers.set(1); o.castShadow = o.isMesh })
  scene.add(perched.group)
  return (t) => {
    for (const b of flock) {
      const { group, cfg } = b, a = t * cfg.speed + cfg.phase
      group.position.set(cfg.cx + Math.cos(a) * cfg.r, cfg.cy + Math.sin(t * 0.7 + cfg.phase) * 0.9, cfg.cz + Math.sin(a) * cfg.r)
      group.rotation.y = Math.atan2(-Math.cos(a), -Math.sin(a)) // model faces +x, heading is the circle tangent
      group.rotation.z = -0.32
      updateGull(b, t, 'auto', cfg.phase)
    }
    updatePerchedGull(perched, t)
  }
}
