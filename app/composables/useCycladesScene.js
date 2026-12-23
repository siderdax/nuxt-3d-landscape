import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { createGull, createGullMaterials, createPerchedGull, updateGull, updatePerchedGull } from '../models/gull'
import { SUN_DIR, bakeSky } from '../models/cyclades/sky'
import { bakeSurfaces, createVillageMaterials } from '../models/cyclades/surfaces'
import { beachHeight, createSea } from '../models/cyclades/water'
import { createFoliage, createLaundry } from '../models/cyclades/foliage'
import { createAnimals } from '../models/cyclades/animals'
import { createCampfire, createDrift, createGradePass, createIslands, paintSigns } from '../models/cyclades/atmosphere'

// First-person walk through a Cycladic village at golden hour.
//
// The static village (walls, stairs, joinery, props, cliffs, beach, windmill) is authored by
// scripts/blender/build_cyclades_village.py. Its GLB carries baked sky, lantern and bounce light:
// a lightmap for the big surfaces and a per-vertex _LIGHT attribute for joinery and props. At
// runtime the only real-time light is the sun, through one shadow map that is rendered once.
//
// Layout: the street spine runs along Z (x = 0) from the church (z = 34) to the cliff edge
// (z = -19.5); the shore alley and the cliff stairs lead down to the cove in the north-west.

const EYE = 1.66
const RADIUS = 0.32
const MOVE_SPEED = 6.4 // always-on run speed (no walk/sprint toggle)
const SEA_Y = -8.0
const STAIR = { x1: -11.2, x2: -7.4, zTop: -20, zBot: -30.4, yBot: -7.42 }

const MODELS = {
  village: '/models/cyclades/cyclades-village.glb',
  light: '/models/cyclades/cyclades-village-light.webp',
  caique: '/models/cyclades/cyclades-caique.glb',
  animals: '/models/cyclades/cyclades-animals.glb'
}

// walkable union of rects [x1, x2, z1, z2]; neighbours must overlap by more than 2 * RADIUS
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

// Looks up baked light near a point, so plants and animals sit in the same light as the props.
function createLightProbe(root, scale) {
  const cells = new Map(), v = new THREE.Vector3(), size = 0.8
  const key = (x, y, z) => `${Math.floor(x / size)},${Math.floor(y / size)},${Math.floor(z / size)}`
  root.traverse((o) => {
    const L = o.isMesh && o.geometry.attributes._light
    if (!L) return
    const p = o.geometry.attributes.position
    for (let i = 0; i < p.count; i += 2) {
      v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld)
      const k = key(v.x, v.y, v.z), e = [v.x, v.y, v.z, L.getX(i) ** 2 * scale, L.getY(i) ** 2 * scale, L.getZ(i) ** 2 * scale]
      if (cells.has(k)) cells.get(k).push(e)
      else cells.set(k, [e])
    }
  })
  const seen = new Map() // plants ask thousands of times within a few centimetres
  return (x, y, z, radius = 1) => {
    const k = `${Math.round(x * 3)},${Math.round(y * 3)},${Math.round(z * 3)},${radius}`
    if (!seen.has(k)) seen.set(k, measure(x, y, z, radius))
    return seen.get(k).clone()
  }
  function measure(x, y, z, radius) {
    for (let r = radius; r < radius * 9; r *= 1.8) {
      const n = Math.ceil(r / size), hit = []
      for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) for (let k = -n; k <= n; k++) {
        for (const e of cells.get(key(x + i * size, y + j * size, z + k * size)) || []) {
          if ((e[0] - x) ** 2 + (e[1] - y) ** 2 + (e[2] - z) ** 2 < r * r) hit.push(e)
        }
      }
      if (hit.length < 12) continue
      // buried and back-facing vertices bake to black: trust the brighter half
      hit.sort((a, b) => b[4] - a[4])
      const half = hit.slice(0, Math.ceil(hit.length / 2)), c = new THREE.Color(0, 0, 0)
      for (const e of half) { c.r += e[3]; c.g += e[4]; c.b += e[5] }
      return c.multiplyScalar(1 / half.length)
    }
    return new THREE.Color(0.5, 0.48, 0.55)
  }
}

export function useCycladesScene(containerRef) {
  let renderer, scene, camera, composer, sky, sea, frame, disposed = false
  let updateLife = null, cleanup = null
  const owned = [] // everything with a dispose() that scene.traverse cannot reach
  const spotKey = ref('street')
  const spotFade = ref(true) // veiled until the village has loaded
  let spotTimers = []
  const uTime = { value: 0 }

  const ctrl = {
    yaw: 0, pitch: SPOTS.street.pitch,
    pos: new THREE.Vector3(SPOTS.street.x, 0, SPOTS.street.z),
    vel: new THREE.Vector3(),
    keys: new Set(),
    drag: false, lx: 0, ly: 0
  }

  function init() {
    const container = containerRef.value
    if (!container) return
    renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' })
    renderer.toneMapping = THREE.AgXToneMapping
    renderer.toneMappingExposure = 1.0
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFShadowMap
    renderer.shadowMap.needsUpdate = true
    renderer.shadowMap.autoUpdate = false // the sun does not move: render once per content change
    container.appendChild(renderer.domElement)

    scene = new THREE.Scene()
    sky = bakeSky(renderer)
    scene.background = sky.background
    scene.environment = sky.environment
    owned.push(sky)

    camera = new THREE.PerspectiveCamera(72, 1, 0.1, 4200)
    camera.rotation.order = 'YXZ'
    camera.layers.enable(1)

    const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 })
    composer = new EffectComposer(renderer, target)
    composer.addPass(new RenderPass(scene, camera))
    const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.13, 0.5, 1.9), fullSize = bloom.setSize.bind(bloom)
    bloom.setSize = (w, h) => fullSize(w / 2, h / 2) // a soft glow does not need full resolution
    // one invalid pixel would be blurred over the entire screen: max() and min() drop NaN and infinity here
    const bright = bloom.materialHighPassFilter
    bright.fragmentShader = bright.fragmentShader.replace('texture2D( tDiffuse, vUv );', 'min( max( texture2D( tDiffuse, vUv ), vec4( 0.0 ) ), vec4( 500.0 ) );')
    composer.addPass(bloom)
    composer.addPass(createGradePass())

    // debug: ?pos=x,z,yawDeg overrides the spawn point and facing
    const debug = (new URLSearchParams(window.location.search).get('pos') || '').split(',').map(Number)
    if (debug.length === 3 && debug.every(Number.isFinite)) {
      ctrl.pos.set(debug[0], groundY(debug[0], debug[1]), debug[1])
      ctrl.yaw = debug[2] * Math.PI / 180
      spotKey.value = 'free'
    }

    addSun()
    scene.add(createIslands({ seaY: SEA_Y, sunDir: SUN_DIR }))
    const drift = createDrift(uTime, SUN_DIR)
    scene.add(drift.points)
    const sized = [drift]
    const gulls = createGulls()

    // ---- resolution: starts at the display's own, steps down only if the GPU cannot keep up ----
    let scale = 1, autoScale = true
    const resize = () => {
      const w = container.clientWidth, h = container.clientHeight, dpr = Math.min(window.devicePixelRatio, 2) * scale
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setPixelRatio(dpr)
      renderer.setSize(w, h)
      composer.setPixelRatio(dpr)
      composer.setSize(w, h)
      for (const s of sized) s.setHeight(h * dpr)
    }
    resize()
    window.addEventListener('resize', resize)
    const releaseInput = setupInput(renderer.domElement)
    cleanup = () => { window.removeEventListener('resize', resize); releaseInput() }

    const life = []
    updateLife = (t, dt) => { for (const f of life) f(t, dt) }
    life.push(gulls)

    loadVillage({ life, sized, resize }).then(() => {
      if (disposed) return
      spotFade.value = false
    }).catch((err) => {
      console.warn('[cyclades] village failed to load', err)
      spotFade.value = false
    })

    let last = performance.now(), slow = 0, warm = 0
    const animate = () => {
      if (disposed) return
      frame = requestAnimationFrame(animate)
      const now = performance.now(), raw = (now - last) / 1000, dt = Math.min(raw, 0.05)
      last = now
      uTime.value = now / 1000
      if (sea && autoScale && !document.hidden && raw < 0.5 && ++warm > 90) {
        slow = raw > 1 / 34 ? slow + raw : Math.max(0, slow - raw * 2)
        if (slow > 2 && scale > 0.6) { scale -= 0.15; slow = 0; warm = 0; resize() }
      }
      updateController(dt)
      const { x, z } = ctrl.pos
      sea?.update(uTime.value, z < -7 || x > 5)
      updateLife(uTime.value, dt)
      composer.render()
    }
    animate()

    if (import.meta.dev) {
      window.__cyc = {
        set(x, z, yaw = 0, pitch = 0, y) { ctrl.keys.clear(); ctrl.vel.set(0, 0, 0); ctrl.pos.set(x, y ?? groundY(x, z), z); ctrl.fly = y !== undefined; ctrl.yaw = yaw * Math.PI / 180; ctrl.pitch = pitch * Math.PI / 180 },
        info: () => ({ scale, pos: ctrl.pos.toArray(), key: spotKey.value }),
        turn(yaw) { ctrl.yaw = yaw },
        lock(v = 1) { autoScale = false; scale = v; resize() },
        ready: () => !!sea && !spotFade.value, scene, renderer, camera
      }
    }
  }

  function addSun() {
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
  async function loadVillage({ life, sized, resize }) {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    const [gltf, lightMap] = await Promise.all([loader.loadAsync(MODELS.village), new THREE.TextureLoader().loadAsync(MODELS.light)])
    if (disposed) { lightMap.dispose(); return }
    Object.assign(lightMap, { colorSpace: THREE.SRGBColorSpace, channel: 1, generateMipmaps: false, minFilter: THREE.LinearFilter })
    const { anchors, lightScale } = gltf.scene.userData

    const surfaces = bakeSurfaces(renderer), signs = paintSigns()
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

    sea = createSea(renderer, { seaY: SEA_Y, skyCube: sky.background, coastMeshes: [byName.Sand, byName.Rock, byName.Plaster], camera })
    owned.push(sea)
    scene.add(sea.mesh)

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
      if (potted.has(kind) && p[1] > 0.2 && p[1] < 0.75) BLOCK.push([p[0], p[2], 0.3 * s])
      if (kind === 'fire') {
        const fire = createCampfire(new THREE.Vector3(...p), uTime)
        fire.group.traverse((o) => o.layers.set(1))
        scene.add(fire.group)
        sized.push(fire)
        sea.fire.set(p[0], p[1] + 0.6, p[2], 1)
        life.push((t) => { sea.fire.w = 1 + Math.sin(t * 11) * 0.14 + Math.sin(t * 17.3) * 0.1 })
      }
    }
    const [, pets] = await Promise.all([loadCaique(loader, life), loader.loadAsync(MODELS.animals)])
    if (disposed) return
    const animals = createAnimals(pets, ANIMALS, { sampleLight, uTime, camera })
    scene.add(animals.group)
    life.push(animals.update)
    for (const a of ANIMALS) if (a.r) BLOCK.push([a.x, a.z, a.r])
    BLOCK.push([-3.7, -2.2, 0.36], [-4.85, -2.8, 0.36]) // the donkey is longer than it is wide
    resize()
    renderer.shadowMap.needsUpdate = true
    // compile against the HDR target the composer uses, so the first walk has no shader hitches
    renderer.setRenderTarget(composer.readBuffer)
    await renderer.compileAsync(scene, camera)
    renderer?.setRenderTarget(null)
  }
  const BLOCK = BLOCK_CIRCLES.slice()

  async function loadCaique(loader, life) {
    const { scene: boat } = await loader.loadAsync(MODELS.caique)
    if (disposed) return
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
  function createGulls() {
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

  // ---------- first-person controller ----------
  const inRects = (x, z) => WALK_RECTS.some(([x1, x2, z1, z2]) => x >= x1 && x <= x2 && z >= z1 && z <= z2)
  const RIM = Array.from({ length: 8 }, (_, i) => [Math.cos(i * Math.PI / 4) * RADIUS, Math.sin(i * Math.PI / 4) * RADIUS])
  // the whole footprint is tested against the union, so junctions never create seams
  const walkable = (x, z) => inRects(x, z) && RIM.every(([a, b]) => inRects(x + a, z + b))

  // slide around props instead of stopping dead
  function pushOut(p) {
    for (const [cx, cz, r] of BLOCK) {
      const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz, m = r + RADIUS
      if (d2 >= m * m || d2 < 1e-8) continue
      const d = Math.sqrt(d2)
      p.x = cx + dx / d * m
      p.z = cz + dz / d * m
    }
    for (const [x1, x2, z1, z2] of BLOCK_RECTS) {
      const nx = Math.max(x1, Math.min(x2, p.x)), nz = Math.max(z1, Math.min(z2, p.z)), dx = p.x - nx, dz = p.z - nz, d = Math.hypot(dx, dz)
      if (d >= RADIUS) continue
      if (d > 1e-5) { p.x = nx + dx / d * RADIUS; p.z = nz + dz / d * RADIUS; continue }
      const out = [p.x - x1, x2 - p.x, p.z - z1, z2 - p.z], k = out.indexOf(Math.min(...out))
      if (k === 0) p.x = x1 - RADIUS; else if (k === 1) p.x = x2 + RADIUS; else if (k === 2) p.z = z1 - RADIUS; else p.z = z2 + RADIUS
    }
    return p
  }
  const _p = { x: 0, z: 0 }
  function tryMove(x, z) {
    _p.x = x
    _p.z = z
    pushOut(_p)
    if (!walkable(_p.x, _p.z)) return false
    ctrl.pos.x = _p.x
    ctrl.pos.z = _p.z
    return true
  }

  function cancelSpot() {
    if (spotTimers.length) {
      spotTimers.forEach(clearTimeout)
      spotTimers = []
      if (sea) spotFade.value = false
    }
    spotKey.value = 'free'
  }

  function spotOn(key) {
    const s = SPOTS[key]
    if (!s) return
    spotKey.value = key
    ctrl.keys.clear()
    ctrl.vel.set(0, 0, 0)
    spotFade.value = true
    spotTimers.forEach(clearTimeout)
    spotTimers = [
      setTimeout(() => {
        ctrl.pos.set(s.x, groundY(s.x, s.z), s.z)
        ctrl.yaw = s.yaw * Math.PI / 180
        ctrl.pitch = s.pitch
        ctrl.vel.set(0, 0, 0)
      }, 170),
      setTimeout(() => { spotTimers = []; if (sea) spotFade.value = false }, 290)
    ]
  }

  function setupInput(dom) {
    const CODES = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'])
    const on = []
    const listen = (el, type, fn) => { el.addEventListener(type, fn); on.push(() => el.removeEventListener(type, fn)) }
    listen(window, 'keydown', (e) => {
      const t = e.target
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
      if (!CODES.has(e.code) || e.ctrlKey || e.metaKey || e.altKey) return
      e.preventDefault()
      // ignore OS auto-repeat: cancelling the spot on every repeat used to zero the velocity
      if (e.repeat || ctrl.keys.has(e.code)) return
      ctrl.keys.add(e.code)
      cancelSpot()
    })
    listen(window, 'keyup', (e) => ctrl.keys.delete(e.code))
    listen(window, 'blur', () => ctrl.keys.clear())
    listen(dom, 'pointerdown', (e) => {
      ctrl.drag = true
      ctrl.lx = e.clientX
      ctrl.ly = e.clientY
      dom.setPointerCapture?.(e.pointerId)
    })
    listen(dom, 'pointermove', (e) => {
      if (!ctrl.drag) return
      const dx = e.clientX - ctrl.lx, dy = e.clientY - ctrl.ly
      ctrl.lx = e.clientX
      ctrl.ly = e.clientY
      if (dx || dy) cancelSpot()
      ctrl.yaw -= dx * 0.0038
      ctrl.pitch = Math.max(-1.45, Math.min(1.45, ctrl.pitch - dy * 0.0038))
    })
    const up = () => { ctrl.drag = false }
    listen(dom, 'pointerup', up)
    listen(dom, 'pointercancel', up)
    dom.style.touchAction = 'none'
    return () => on.forEach((f) => f())
  }

  const _fw = new THREE.Vector3(), _rt = new THREE.Vector3(), _tv = new THREE.Vector3()
  function updateController(dt) {
    const { keys, pos, vel } = ctrl, held = (c) => (keys.has(c) ? 1 : 0)
    ctrl.yaw += (held('ArrowLeft') - held('ArrowRight')) * 1.9 * dt
    ctrl.pitch = Math.max(-1.45, Math.min(1.45, ctrl.pitch + (held('ArrowUp') - held('ArrowDown')) * 1.4 * dt))
    _fw.set(-Math.sin(ctrl.yaw), 0, -Math.cos(ctrl.yaw))
    _rt.set(Math.cos(ctrl.yaw), 0, -Math.sin(ctrl.yaw))
    _tv.set(0, 0, 0).addScaledVector(_fw, held('KeyW') - held('KeyS')).addScaledVector(_rt, held('KeyD') - held('KeyA'))
    if (_tv.lengthSq() > 0) _tv.normalize().multiplyScalar(MOVE_SPEED)
    vel.lerp(_tv, 1 - Math.exp(-14 * dt))
    if (vel.lengthSq() > 1e-5) {
      const nx = pos.x + vel.x * dt, nz = pos.z + vel.z * dt
      tryMove(nx, nz) || tryMove(nx, pos.z) || tryMove(pos.x, nz)
      ctrl.fly = false
    }
    if (!ctrl.fly) pos.y += (groundY(pos.x, pos.z) - pos.y) * Math.min(1, 12 * dt) // no head bob, by request
    camera.position.set(pos.x, pos.y + EYE, pos.z)
    camera.rotation.set(ctrl.pitch, ctrl.yaw, 0)
  }

  function dispose() {
    disposed = true
    cancelAnimationFrame(frame)
    spotTimers.forEach(clearTimeout)
    spotTimers = []
    cleanup?.()
    if (!scene) return
    scene.traverse((o) => {
      o.geometry?.dispose()
      for (const m of [o.material].flat()) m?.dispose?.()
      o.shadow?.dispose?.()
    })
    composer.passes.forEach((p) => p.dispose?.())
    composer.dispose()
    for (const o of owned) o.dispose()
    owned.length = 0
    renderer.dispose()
    renderer.forceContextLoss() // hand the GPU memory back now, not at the next garbage collection
    renderer.domElement.remove()
    if (import.meta.dev) delete window.__cyc
    renderer = scene = camera = composer = sky = sea = updateLife = null
  }

  return { init, dispose, spotOn, spotKey, spotFade }
}
