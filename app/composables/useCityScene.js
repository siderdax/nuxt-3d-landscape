import * as THREE from 'three'
import { createDrift } from '../models/kit/atmosphere'
import { createMirror } from '../models/kit/mirror'
import { createRain } from '../models/kit/particles'
import { useWalkScene } from '../models/kit/useWalkScene'
import { loadPanorama, loadWorld } from '../models/kit/world'
import { createFoliage } from '../models/city/foliage'
import { createLife } from '../models/city/life'
import { paintSigns } from '../models/city/signs'
import { SKY } from '../models/city/sky'
import { CUSTOM, RECIPES, cityMaterials, fog } from '../models/city/surfaces'

// First-person walk through a rainy neon city: a square with a moon-shaped lamp over its fountain,
// a shopping avenue, a lantern alley, the monorail station, a cinema roof with a cat bar, and the
// sky deck of the tower. All light is baked by scripts/blender/build_city_world.py; the streets
// mirror it. Coordinates: north is -z, streets and shop floors lie at y = 0.

const PLATFORM = 5.1, TERRACE = 11.12, DECK = 76.03, TOWER = [0, -33]

const SPOTS = {
  plaza: { x: -6.2, z: 14.2, yaw: -15, pitch: 0.15 },
  street: { x: 1.2, z: 35.2, yaw: 180, pitch: 0.08 },
  alley: { x: -12.6, z: 43.4, yaw: 90, pitch: 0.06 },
  monorail: { x: 20.3, z: 11.4, yaw: 8, pitch: 0.03 },
  rooftop: { x: -27.8, z: 13.4, yaw: -52, pitch: 0.02 },
  overview: { x: -1.2, z: -24.53, yaw: 183, pitch: -0.40 },
  airship: { x: 6.7, z: -33, yaw: -90, pitch: 0.12 }
}

const inside = (x, z, [x1, x2, z1, z2]) => x > x1 && x < x2 && z > z1 && z < z2
const STAIR = [9, 18.5, 8.5, 12], HALL = [18.4, 22.95, -14.8, 12.9], ROOF = [-33.4, -18.55, -0.4, 15.4]
// the storeys never overlap in plan, so a point on the map has one floor
function groundY(x, z) {
  if (inside(x, z, HALL)) return PLATFORM
  if (inside(x, z, STAIR)) return (x - 9) / 9.5 * PLATFORM
  if (inside(x, z, ROOF)) return TERRACE
  return Math.abs(x - TOWER[0]) < 9 && Math.abs(z - TOWER[1]) < 9 ? DECK : 0
}
const areas = [[-18, 18.5, -20, 16], [-32, 32, 16, 29], [-11, 11, 29, 86], [-40, -11, 41, 45.6], HALL, ROOF] // shops are added once they have loaded
const allowed = (x, z) => areas.some((a) => inside(x, z, a)) || (Math.abs(x) < 8.8 && Math.abs(z - TOWER[1]) < 8.8 && Math.max(Math.abs(x), Math.abs(z - TOWER[1])) > 4.25)

export function useCityScene(containerRef) {
  return useWalkScene(containerRef, {
    name: 'city',
    walk: { spots: SPOTS, first: 'plaza', groundY, allowed },
    stage: { exposure: 1.35, bloom: [0.20, 0.62, 1.25], grade: { saturation: 1.14, shadows: [0.95, 0.98, 1.09], lights: [1.03, 1.0, 0.97], contrast: 0.24, vignette: 0.42 } },
    build
  })
}

async function build(stage, walk) {
  const { scene, renderer, camera, life, sized, owned, uTime, loader } = stage
  const sky = SKY.bake(renderer), signs = paintSigns(), uClock = { value: new THREE.Vector3() }, uSignal = { value: new THREE.Vector2() }, mirror = createMirror(renderer, { y: 0, width: 768, height: 432, mips: true })
  scene.background = sky.background
  scene.fog = fog()
  owned.push(sky, signs, mirror)

  const [world, cats, people, around] = await Promise.all([
    loadWorld(stage, {
      scene: 'city', lightmaps: ['', 'u'], recipes: RECIPES, custom: CUSTOM, chunk: 36, reach: { Ceramic: 55, Cloth: 60, Menu: 40, Screen: 45, Soil: 45, Glass: 60, Glazing: 95, Wood: 80, Bark: 100, Paint: 110, Metal: 130, Tile: 130 },
      materials: (c) => cityMaterials(c, { mirror, uTime, uClock, uSignal, signs, fountain: [0, 0.42, -2], moon: [0, 5.9, -2] }),
      mirrored: ['Brick', 'Plaster', 'Stone', 'Tile', 'Room', 'Far', 'Glow', 'Neon', 'Bulb', 'Lantern', 'Moon', 'SignH', 'SignV', 'Marquee', 'Poster', 'Lobby', 'Ad', 'Tarp', 'Signal', 'Screen']
    }),
    loader.loadAsync('/models/cyclades/cyclades-animals.glb'), loader.loadAsync('/models/city/city-people.glb'), loadPanorama(renderer, '/models/city/city-env.webp')
  ])
  if (!world || stage.disposed) { around.dispose(); return }
  scene.environment = around.texture
  owned.push(around)
  const { layout } = world.extras, { sampleLight, anchors, materials } = world
  world.root.traverse((o) => { if (o.isMesh && o.material === materials.Glazing) o.renderOrder = 3 })
  walk.circles.push(...layout.solid)
  walk.rects.push(...layout.rects)
  areas.push(...layout.shops)

  // the city's roofs keep the rain out
  const rain = createRain(uTime, { roofs: [...layout.shops.map(([a, b, c, d]) => [a, b, -1, 4.2, c, d]), [18.1, 27.8, -1, 10.6, -15, 13.2], [-18, -14.9, -1, 4.6, 1.6, 13.4], [-18, -14.6, -1, 3.9, -13.4, -6.6], [-36.9, -32.3, -1, 2.8, 41, 43.9], [-36.3, -29.3, -1, 4.2, 45, 49], [-29.2, -24.8, -1, 2.6, 16, 18], [-33.6, -30, TERRACE, TERRACE + 3.3, 3.4, 11.6]] })
  const petals = createDrift(uTime, SKY.sunDir, { count: 40, petals: 40, petal: [0.62, 0.30, 0.42] })
  scene.add(rain.mesh, petals.points)
  sized.push(petals)

  const fauna = createLife({ cats, people }, { world, layout, camera, uTime, uClock, uSignal, signs, spots: SPOTS })
  scene.add(fauna.group)
  sized.push(...fauna.sized)
  owned.push(fauna)
  const foliage = createFoliage({ anchors, sampleLight, uTime, lightScale: world.lightScale, woodMaterial: materials.Bark })
  scene.add(foliage.group)
  owned.push(foliage)

  let drawn = 0
  life.push(fauna.update, () => {
    const { x, y, z } = camera.position
    world.cull(camera.position)
    petals.points.visible = z < 17 && Math.abs(x) < 18.5 && y < 5
    if (++drawn > 3) foliage.thin(camera, 10, 46, 0.35)
    if (y < 12.5) mirror.render(scene, camera) // from the tower the puddles are out of sight
  })
}
