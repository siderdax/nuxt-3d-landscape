import * as THREE from 'three'
import { createLightProbe } from './probe'
import { bakeSurfaces, createNoiseTexture, litMaterial } from './surfaces'
import { pick } from './recipes'

// Loads a <scene>-world.glb written by scripts/blender/kit_bake.py and dresses it: every mesh is
// matched to a runtime material by its material name.

const TILE = { wood: 0.7, fibre: 0.6, weave: 0.5, clay: 0.6, bark: 0.9 }

// Materials every scene shares; all take their light from the per-vertex bake.
function detailMaterials(S, { lightScale, noise, gain }) {
  const std = (o) => new THREE.MeshStandardMaterial(o), surf = (k, o) => std({ map: S[k].map, normalMap: S[k].normalMap, ...o })
  const lit = (name, mat, tile, glossy = false) => litMaterial(mat, { name, vertexLit: true, scale: lightScale, gain, tile, glossy, noise })
  const M = { Metal: lit('Metal', std({ vertexColors: true, roughness: 0.42, metalness: 0.85 }), 0, true), Paint: lit('Paint', std({ vertexColors: true, roughness: 0.38 }), 0, true) }
  if (S.wood) M.Wood = lit('Wood', surf('wood', { vertexColors: true, roughness: 1 }), TILE.wood, true)
  if (S.bark) M.Bark = lit('Bark', surf('bark', { vertexColors: true, roughness: 1 }), TILE.bark)
  if (S.clay) {
    M.Stone = lit('Stone', surf('clay', { vertexColors: true, roughness: 0.95 }), TILE.clay)
    M.Ceramic = lit('Ceramic', surf('clay', { vertexColors: true, roughness: 0.6, normalScale: new THREE.Vector2(0.5, 0.5) }), TILE.clay, true)
  }
  if (S.weave) M.Cloth = lit('Cloth', surf('weave', { vertexColors: true, roughness: 1, side: THREE.DoubleSide }), TILE.weave)
  if (S.fibre) M.Thatch = lit('Thatch', surf('fibre', { vertexColors: true, roughness: 1, side: THREE.DoubleSide }), TILE.fibre)
  M.Glass = std({ color: 0x0b1218, roughness: 0.06, metalness: 0, envMapIntensity: 1.5, side: THREE.DoubleSide })
  M.Glow = new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(3.1, 2.5, 1.9), side: THREE.DoubleSide })
  return M
}

// recipes: shared texture recipes to generate, custom: the scene's own; materials(ctx): scene materials,
// noShadow: names that do not cast; mirrored: names big enough to matter in reflections (layer 0)
export async function loadWorld(stage, { scene: name, lightmaps = [''], recipes = [], custom = {}, materials = () => ({}), noShadow = [], mirrored = [], ground, gain = 1, fallbackLight }) {
  const base = `/models/${name}/${name}`, { loader, renderer, scene, owned } = stage
  const [gltf, ...maps] = await Promise.all([loader.loadAsync(`${base}-world.glb`), ...lightmaps.map((g) => stage.loadLightmap(`${base}-light${g && '-' + g}.webp`))])
  if (stage.disposed) { maps.forEach((m) => m.dispose()); return null }
  const world = gltf.scene, extras = world.userData, { anchors = [], lightScale = 2 } = extras
  if (ground && extras.ground) ground.load(extras.ground)
  const S = bakeSurfaces(renderer, { ...pick(...recipes), ...custom }), noise = createNoiseTexture(), light = Object.fromEntries(lightmaps.map((g, i) => [g, maps[i]]))
  const ctx = { S, noise, light, lightScale, gain, lit: (mat, o) => litMaterial(mat, { scale: lightScale, gain, noise, ...o }), std: (o) => new THREE.MeshStandardMaterial(o), surf: (k, o = {}) => new THREE.MeshStandardMaterial({ map: S[k].map, normalMap: S[k].normalMap, ...o }) }
  const M = { ...detailMaterials(S, ctx), ...materials(ctx) }
  owned.push(noise, ...maps, ...Object.values(S), ...Object.values(M))

  const silent = new Set(['Glow', 'Glass', ...noShadow]), big = new Set(mirrored), byName = {}
  world.traverse((o) => {
    if (!o.isMesh) return
    const key = o.material.name
    o.material.dispose()
    if (!M[key]) console.warn(`[${name}] no material for ${key}`)
    o.material = M[key] || M.Paint
    o.castShadow = !silent.has(key)
    o.receiveShadow = !o.material.isMeshBasicMaterial
    if (!big.has(key)) o.layers.set(1) // too small to matter in a mirror
    byName[key] ??= o
  })
  world.updateMatrixWorld(true)
  scene.add(world)
  return { root: world, anchors, extras, lightScale, materials: M, surfaces: S, noise, byName, node: (n) => world.getObjectByName(n), sampleLight: createLightProbe(world, lightScale * gain, fallbackLight), of: (kind) => anchors.filter((a) => a[0] === kind) }
}

// the sun or moon: the only real-time light, one shadow map rendered once
export function addSun(stage, { dir, color, intensity, centre = [0, 0, 0], half = [42, 19], distance = 90, depth = [20, 165], size = [4096, 2048], bias = -0.0004, normalBias = 0.025, radius = 1.6 }) {
  const { scene, renderer } = stage, sun = new THREE.DirectionalLight(new THREE.Color(...color), intensity), c = new THREE.Vector3(...centre)
  sun.position.copy(c).addScaledVector(dir, distance)
  sun.target.position.copy(c)
  sun.castShadow = true
  const s = sun.shadow, k = renderer.capabilities.maxTextureSize >= 8192 ? 1 : 0.5
  s.mapSize.set(size[0] * k, size[1] * k)
  Object.assign(s.camera, { left: -half[0], right: half[0], bottom: -half[1], top: half[1], near: depth[0], far: depth[1] })
  Object.assign(s, { bias, normalBias, radius })
  scene.add(sun, sun.target)
  return sun
}
