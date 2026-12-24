import * as THREE from 'three'
import { useWalkScene } from '../models/kit/useWalkScene'
import { createCampfire } from '../models/kit/atmosphere'
import { createGround } from '../models/kit/ground'
import { createAurora, createMoon, createStars } from '../models/kit/night'
import { createPuffs, createSnowfall } from '../models/kit/particles'
import { bakeWaves, createWater } from '../models/kit/water'
import { addSun, loadWorld } from '../models/kit/world'
import { createFoliage } from '../models/arctic/foliage'
import { createLife } from '../models/arctic/life'
import { MILKY_WAY, MOON, SKY, bakeEnvironment } from '../models/arctic/sky'
import { CUSTOM, RECIPES, fjordMaterials, paintSigns } from '../models/arctic/surfaces'

// First-person walk through a fjord in the polar night: an expedition camp, a tidewater glacier
// with a cave, seals and orcas between the floes, aurora overhead.
//
// The world is authored and lit by scripts/blender/build_arctic_world.py; the moon is the only
// real-time light. The fjord runs north-south (z), the camp lies on the east bank.

const WATER_Y = 0
const MOONLIGHT = [0.60, 0.76, 1.0]

const SPOTS = {
  overlook: { x: 12.2, z: 27.0, yaw: 20, pitch: 0.08 },
  camp: { x: 20.6, z: 21.4, yaw: -64, pitch: 0.08 },
  fjord: { x: 9.0, z: 16.4, yaw: 40, pitch: 0.06 },
  glacier: { x: 10.4, z: -21.5, yaw: 4, pitch: 0.16 },
  seals: { x: 6.0, z: 19.4, yaw: 124, pitch: -0.10 },
  orca: { x: 9.6, z: 3.4, yaw: 68, pitch: -0.02 }
}

const ground = createGround()
let place = null // cabin, dome and cave, from the build

const local = ([x0, z0, r], x, z) => { const dx = x - x0, dz = z - z0, c = Math.cos(r), s = Math.sin(r); return [dx * c - dz * s, dx * s + dz * c] }
function indoors(x, z) {
  if (!place) return null
  const [a, b] = local(place.cabin, x, z), deep = place.cabin[4], y = ground.height(place.cabin[0], place.cabin[1])
  if (Math.abs(a) < 1.75 && b > deep - 0.1 && b < deep + 2.5) return y + 0.09 - Math.max(0, b - deep - 1.98) * 0.42
  if (Math.hypot(x - place.dome[0], z - place.dome[1]) < place.dome[3] + 0.12) return ground.height(place.dome[0], place.dome[1]) + 0.22
  return null
}
const groundY = (x, z) => indoors(x, z) ?? ground.height(x, z)

// distance to the centre line of the ice cave, and how wide it is there
function cave(x, z) {
  const P = place.cave, n = P.length - 1; let best = 99
  for (let i = 0; i < n; i++) {
    const [ax, , az] = P[i], [bx, , bz] = P[i + 1], ux = bx - ax, uz = bz - az, t = THREE.MathUtils.clamp(((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz), 0, 1), s = (i + t) / n
    best = Math.min(best, Math.hypot(x - ax - ux * t, z - az - uz * t) - (1.55 + 1.35 * THREE.MathUtils.smoothstep(s, 0.62, 1)))
  }
  return best
}
function allowed(x, z) {
  if (!ground.ready) return true
  if (z < -32.5) return cave(x, z) < 0
  if (indoors(x, z) !== null) return true
  const h = ground.height(x, z)
  if (h < 0.08 || x < -4 || x > 46 || z > 46) return false
  return Math.hypot(ground.height(x + 0.3, z) - ground.height(x - 0.3, z), ground.height(x, z + 0.3) - ground.height(x, z - 0.3)) < 0.80
}

export function useArcticScene(containerRef) {
  return useWalkScene(containerRef, {
    name: 'arctic',
    walk: { spots: SPOTS, first: 'overlook', groundY, allowed },
    stage: { exposure: 2.9, bloom: [0.16, 0.6, 0.62], grade: { saturation: 1.22, shadows: [0.92, 1.0, 1.10], lights: [1.02, 1.0, 0.98], contrast: 0.30, vignette: 0.5 } },
    build
  })
}

async function build(stage, walk) {
  const { scene, renderer, camera, life, sized, owned, uTime, loader } = stage
  const sky = SKY.bake(renderer), glow = bakeEnvironment(renderer), waves = bakeWaves(renderer), signs = paintSigns(), uTent = { value: new THREE.Vector3(0, -99, 0) }
  scene.background = sky.background
  scene.environment = glow.environment
  owned.push(sky, glow, waves, signs)
  const stars = createStars({ uTime, pole: MILKY_WAY, avoid: MOON, brightness: 0.55 }), aurora = createAurora(renderer, { strength: 0.62 })
  scene.add(stars.points, createMoon({ dir: MOON, brightness: 0.62 }), aurora.mesh)
  sized.push(stars)
  owned.push(aurora)
  life.push((t, dt) => aurora.update(t, dt))
  addSun(stage, { dir: MOON, color: MOONLIGHT, intensity: 1.25, centre: [13, 5, 2], half: [46, 20], distance: 110, depth: [10, 215], normalBias: 0.04 })

  const [world, animals] = await Promise.all([
    loadWorld(stage, {
      scene: 'arctic', recipes: RECIPES, custom: CUSTOM, ground, materials: (c) => fjordMaterials(c, { sky: SKY.glsl, moon: { dir: MOON.toArray() }, uTime, uTent, skyCube: glow.background, signs }),
      noShadow: ['Ground', 'Peaks', 'Pane', 'Window', 'Beacon', 'Icicle', ...Object.keys(signs)], mirrored: ['Ground', 'Peaks', 'Ice', 'Rock', 'Floe']
    }),
    loader.loadAsync('/models/arctic/arctic-animals.glb')
  ])
  if (!world || stage.disposed) return
  const { layout } = world.extras, { sampleLight, anchors, byName, materials } = world, at = (kind) => new THREE.Vector3(...anchors.find((a) => a[0] === kind)[1])
  place = layout
  uTent.value.copy(at('tent'))
  walk.circles.push(...layout.solid, ...layout.rocks)

  const rings = Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, -99, 0))
  const water = createWater(renderer, {
    y: WATER_Y, sky: SKY, skyCube: glow.background, camera, coastMeshes: [byName.Ground, byName.Rock, byName.Ice], coast: [-62, 66, -72, 72], floor: -5, top: 26, coastSize: 1024,
    sunColor: MOONLIGHT.map((v) => v * 0.42), waveTarget: waves, waves: 0.42, shallow: [0.006, 0.030, 0.036], deep: [0.0012, 0.0060, 0.0110], murk: 0.55, crest: [0.002, 0.006, 0.007], absorb: 0.9, maxReflect: 0.92, mirror: [0.92, 0.7], foam: 0.35, foamColor: [0.05, 0.08, 0.10], haze: 0.0011, breakDepth: 0.4, fires: 3, fireColor: [0.55, 0.26, 0.09],
    uniforms: { uRing: { value: rings } }, head: 'uniform vec4 uRing[4];',
    // rings spread from wherever an orca breaks the surface
    ripples: 'for (int i = 0; i < 4; i++) { float age = uTime - uRing[i].z; if (age > 0.0 && age < 9.0) { vec2 q = p - uRing[i].xy; float L = max(length(q), 0.05), k = L - age * 1.35; g += q / L * sin(k * 5.5) * exp(-k * k * 0.55) * exp(-age * 0.42) * uRing[i].w * 0.55; } }'
  })
  owned.push(water)
  scene.add(water.mesh)
  life.push((t) => water.update(t, camera.position.z > -36, scene))
  ;[[11.0, 20.6], [13.0, 0.4], [11.2, -15.4]].forEach(([x, z], i) => water.fires[i].set(x, ground.height(x, z) + 1.5, z, 0.8))

  const foliage = createFoliage({ anchors, sampleLight, uTime, lightScale: world.lightScale })
  scene.add(foliage.group)
  owned.push(foliage)

  // camp: fire, chimney, blinking mast, weather station
  const fire = createCampfire(at('fire'), uTime, { size: 0.85, gain: 0.36 })
  fire.group.traverse((o) => o.layers.set(1))
  const smoke = createPuffs({ sources: [at('smoke')], per: 34, life: 13, size: [0.30, 3.2], rise: 0.50, wind: [0.42, 0, 0.10], color: [0.085, 0.115, 0.145], opacity: 0.34 }), snow = createSnowfall(uTime)
  scene.add(fire.group, smoke.points, snow.points)
  owned.push(smoke)
  sized.push(fire, smoke, snow)
  const cups = world.node('Cups'), vane = world.node('Vane')
  life.push((t, dt) => {
    smoke.update(t)
    cups.rotation.y -= dt * (3.2 + Math.sin(t * 0.4) * 1.4)
    vane.rotation.y = 0.9 + Math.sin(t * 0.5) * 0.25 + Math.sin(t * 1.3) * 0.08
    const f = t % 2.4
    materials.Beacon.color.setRGB(1.9, 0.09, 0.05).multiplyScalar(f < 0.35 ? 1 : 0.08)
    snow.amount.value = THREE.MathUtils.smoothstep(camera.position.z, -39, -34) // none falls inside the glacier
  })

  // ice floes ride the tide
  for (let i = 0; i < 6; i++) {
    const floe = world.node(`Floe${i}`), y = floe.position.y, p = i * 1.7
    life.push((t) => { floe.position.y = y + Math.sin(t * 0.55 + p) * 0.035; floe.rotation.x = Math.sin(t * 0.43 + p) * 0.014; floe.rotation.z = Math.cos(t * 0.37 + p * 1.3) * 0.016 })
  }
  scene.add(createShaft())

  const fauna = createLife(animals, { sampleLight, uTime, camera, ground, layout, node: world.node, anchors, rings, waterY: WATER_Y })
  scene.add(fauna.group)
  sized.push(...fauna.sized)
  owned.push(fauna)
  walk.circles.push(...fauna.solids)
  life.push(fauna.update)
}

// moonlight falling down the melt shaft at the end of the ice cave
function createShaft() {
  const H = 12, geo = new THREE.CylinderGeometry(0.75, 1.9, H, 28, 1, true).translate(0, H / 2, 0)
  const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec3 vV, vN; varying float vH; void main() { vH = uv.y; vec4 w = modelMatrix * vec4(position, 1.0); vV = normalize(cameraPosition - w.xyz); vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: 'varying vec3 vV, vN; varying float vH; void main() { float e = pow(clamp(abs(dot(normalize(vV), normalize(vN))), 0.0, 1.0), 2.5); gl_FragColor = vec4(vec3(0.10, 0.17, 0.23) * e * smoothstep(0.0, 0.35, vH) * smoothstep(1.0, 0.8, vH) * 0.55, 1.0); }'
  }))
  m.position.set(17.4, 0.9, -56.6)
  m.layers.set(1)
  m.renderOrder = 6
  return m
}
