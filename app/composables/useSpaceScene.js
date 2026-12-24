import * as THREE from 'three'
import { useWalkScene } from '../models/kit/useWalkScene'
import { createDrift } from '../models/kit/atmosphere'
import { createMirror } from '../models/kit/mirror'
import { createStars } from '../models/kit/night'
import { addSun, loadPanorama, loadWorld } from '../models/kit/world'
import { createFoliage } from '../models/space/foliage'
import { createLife } from '../models/space/life'
import { createPlanets } from '../models/space/planets'
import { SKY } from '../models/space/sky'
import { CUSTOM, RECIPES, paintBoard, paintSigns, stationMaterials } from '../models/space/surfaces'

// First-person walk through an orbital terminus: a glass-domed concourse around the reactor well,
// with an observatory (north), jump-gate promenade (east), hangar (south) and garden (west).
//
// The world is authored and lit by scripts/blender/build_space_world.py; the star is the only
// real-time light. Coordinates: north is -z, the concourse is centred on the origin.

const SUN_COLOR = [1, 0.93, 0.82]
const HALL = 15.3, WELL = 5.05, GARDEN = [-29.6, 0], OBS = [0, -25.8], OBS_Y = 0.51, END = 37

const SPOTS = {
  arrival: { x: 1.2, z: 13.4, yaw: 7, pitch: 0.12 },
  observatory: { x: 2.7, z: -21.0, yaw: 16, pitch: 0.12 },
  gate: { x: 33.4, z: 1.5, yaw: -92, pitch: 0.07 },
  docking: { x: -7.0, z: 23.0, yaw: 214, pitch: 0.05 },
  garden: { x: -24.3, z: -3.2, yaw: 112, pitch: 0.06 },
  core: { x: 5.8, z: 7.4, yaw: 38, pitch: 0.06 },
  deepfield: { x: -40.8, z: 0.5, yaw: 90, pitch: 0.04 }
}

// the floor is flat except for three steps up to the observatory
function groundY(x, z) {
  if (z > -16.9 || Math.abs(x) > 8) return 0
  return z > -17.23 ? 0.17 : z > -17.56 ? 0.34 : OBS_Y
}
function allowed(x, z) {
  const r = Math.hypot(x, z), ax = Math.abs(x), az = Math.abs(z)
  if (r > WELL && r < HALL) return true
  if (z < 0 && ax < 2.86 && z > -20.4 && r > WELL) return true // north corridor
  if (Math.hypot(x - OBS[0], z - OBS[1]) < 6.76) return true
  if (z > 0 && ax < 2.98 && r > WELL && z < 21.2) return true // south corridor
  if (ax < 13.55 && z > 20.66 && z < 46.1) return true // hangar
  if (x > 0 && r > WELL && x < 17.4 && az < 3.0) return true // way to the gate
  if (x > 16.8 && x < END && az < 4.5) return true
  if (x >= END && Math.hypot(x - END, z) < 3.84) return true
  if (x < 0 && r > WELL && x > -24 && az < 1.76) return true // way to the garden
  const g = Math.hypot(x - GARDEN[0], z - GARDEN[1])
  if (g > 4.96 && g < 6.71) return true
  return x < -34.9 && x > -43.75 && az < 1.76
}

export function useSpaceScene(containerRef) {
  return useWalkScene(containerRef, {
    name: 'space',
    walk: { spots: SPOTS, first: 'arrival', groundY, allowed },
    stage: { exposure: 1.18, bloom: [0.16, 0.55, 1.7], grade: { saturation: 1.12, shadows: [0.96, 0.99, 1.07], lights: [1.03, 1.0, 0.97], contrast: 0.26, vignette: 0.40 } },
    build
  })
}

async function build(stage, walk) {
  const { scene, renderer, camera, life, sized, owned, uTime, loader } = stage
  const sky = SKY.bake(renderer), signs = paintSigns(), uClock = { value: new THREE.Vector3() }, mirror = createMirror(renderer, { y: 0, width: 768, height: 432, mips: true })
  scene.background = sky.background
  owned.push(sky, signs, mirror)
  addSun(stage, { dir: SKY.sunDir, color: SUN_COLOR, intensity: 4.6, centre: [-4.6, 3.3, 7.4], half: [41, 20], distance: 110, depth: [10, 230], normalBias: 0.03 })
  const planets = createPlanets(renderer, SKY.sunDir, uTime), stars = createStars({ count: 7000, uTime, pole: [0.38, 0.72, 0.58], band: 0.45, avoid: SKY.sunDir, minY: -1, brightness: 1.1, twinkle: 0.06 })
  scene.add(planets.group, stars.points)
  owned.push(planets)
  sized.push(stars)
  const dust = createDrift(uTime, SKY.sunDir, { count: 200, petals: 0, dust: [0.9, 0.8, 0.66], strength: 0.8 }), petals = createDrift(uTime, SKY.sunDir, { count: 46, petals: 46, petal: [0.95, 0.50, 0.62] })
  scene.add(dust.points, petals.points)
  sized.push(dust, petals)

  const [world, cats, interior] = await Promise.all([
    loadWorld(stage, {
      scene: 'space', lightmaps: ['', 'w'], recipes: RECIPES, custom: CUSTOM, materials: (c) => stationMaterials(c, { mirror, sun: SKY.sunDir, uTime, uClock, signs }),
      noShadow: ['Glazing', 'Fall', 'Dial', 'Deck', 'Plates', 'Parquet', 'Path', 'Soil', 'Window', 'Porthole', 'Thrust', 'Shade', 'Solar', ...Object.keys(signs)], mirrored: ['Panel', 'Paint', 'Hull', 'Glow', 'Wood', 'Ship', 'Window', 'Board', 'SignN', 'SignE', 'SignS', 'SignW', 'Bark', 'Cloth', 'Solar', 'Thrust']
    }),
    loader.loadAsync('/models/cyclades/cyclades-animals.glb'),
    loadPanorama(renderer, '/models/space/space-env.webp')
  ])
  if (!world || stage.disposed) { interior.dispose(); return }
  scene.environment = interior.texture
  owned.push(interior)
  const { layout } = world.extras, { sampleLight, anchors, materials, noise } = world
  world.root.traverse((o) => { if (o.isMesh && o.material === materials.Glazing) o.renderOrder = 3 })
  walk.circles.push(...layout.solid)

  const fauna = createLife(cats, { world, layout, walk, camera, uTime, uClock, mirror, noise, sun: SKY.sunDir, board: signs.Board, paintBoard })
  scene.add(fauna.group)
  sized.push(...fauna.sized)
  owned.push(fauna)
  const foliage = createFoliage({ anchors, sampleLight, uTime, lightScale: world.lightScale, woodMaterial: materials.Bark })
  scene.add(foliage.group)
  owned.push(foliage)

  let drawn = 0
  life.push(planets.update, fauna.update, (t) => {
    const { x, z } = camera.position, garden = x < -18
    petals.points.visible = garden && x > -39.5
    dust.points.visible = !petals.points.visible
    if (++drawn > 3) foliage.thin(camera, 9, 34, 0.35)
    // nothing polished in the observatory or behind the deep-field window: skip the reflection there
    if (z > -20 && x > -41) mirror.render(scene, camera)
  })
}
