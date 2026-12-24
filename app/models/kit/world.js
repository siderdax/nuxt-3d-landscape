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

// cuts the static meshes into square columns that share one set of vertices
function divide(world, size) {
  const parts = [], p = new THREE.Vector3(), box = new THREE.Box3()
  for (const o of [...world.children]) {
    if (!o.isMesh || !o.geometry.index) continue
    const g = o.geometry, ix = g.index.array, pos = g.attributes.position, cells = new Map(), n = pos.count, cell = new Int32Array(n)
    for (let i = 0; i < n; i++) { p.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld); cell[i] = (Math.floor(p.x / size) + 64) + (Math.floor(p.z / size) + 64) * 128 + Math.floor(p.y / (size * 1.5)) * 16384 }
    for (let i = 0; i < ix.length; i += 3) { const k = cell[ix[i]]; let c = cells.get(k); if (!c) cells.set(k, c = []); c.push(ix[i], ix[i + 1], ix[i + 2]) }
    for (const list of cells.values()) {
      const q = new THREE.BufferGeometry()
      for (const [k, a] of Object.entries(g.attributes)) q.setAttribute(k, a)
      q.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(list) : new Uint16Array(list), 1))
      box.makeEmpty()
      for (const i of list) box.expandByPoint(p.fromBufferAttribute(pos, i))
      q.boundingBox = box.clone()
      q.boundingSphere = box.getBoundingSphere(new THREE.Sphere())
      const m = new THREE.Mesh(q, o.material)
      m.name = o.name; m.castShadow = o.castShadow; m.receiveShadow = o.receiveShadow; m.renderOrder = o.renderOrder; m.layers.mask = o.layers.mask
      m.position.copy(o.position); m.quaternion.copy(o.quaternion); m.scale.copy(o.scale)
      m.updateMatrixWorld(true)
      world.add(m)
      parts.push({ mesh: m, key: o.name.replace(/^D_/, ''), at: q.boundingSphere.center.clone().applyMatrix4(m.matrixWorld), r: q.boundingSphere.radius * o.scale.x })
    }
    world.remove(o)
  }
  return parts
}

// recipes: shared texture recipes to generate, custom: the scene's own; materials(ctx): scene materials,
// chunk: size in metres of the pieces big meshes are cut into, so the camera only draws what is around it,
// with reach[name] = how far away that material still matters;
// noShadow: names that do not cast; mirrored: names big enough to matter in reflections (layer 0)
export async function loadWorld(stage, { scene: name, lightmaps = [''], recipes = [], custom = {}, materials = () => ({}), noShadow = [], mirrored = [], ground, gain = 1, fallbackLight, chunk = 0, reach = {} }) {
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
  const sampleLight = createLightProbe(world, lightScale * gain, fallbackLight), parts = chunk ? divide(world, chunk) : []
  scene.add(world)
  // hides chunks of small things once they are too far away to be seen
  const cull = (eye) => { for (const { mesh, at, r, key } of parts) if (reach[key]) mesh.visible = at.distanceTo(eye) - r < reach[key] }
  return { cull, root: world, anchors, extras, lightScale, materials: M, surfaces: S, noise, byName, node: (n) => world.getObjectByName(n), sampleLight, of: (kind) => anchors.filter((a) => a[0] === kind) }
}

// a scene as its own polished metal sees it: a Blender panorama stored as sqrt(light / 16)
export async function loadPanorama(renderer, url) {
  const bitmap = await createImageBitmap(await (await fetch(url)).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), { width: w, height: h } = bitmap
  const cv = document.createElement('canvas')
  cv.width = w
  cv.height = h
  const g = cv.getContext('2d', { willReadFrequently: true })
  g.drawImage(bitmap, 0, 0)
  bitmap.close()
  const px = g.getImageData(0, 0, w, h).data, data = new Uint16Array(w * h * 4)
  for (let y = 0; y < h; y++) for (let x = 0; x < w * 4; x++) data[(h - 1 - y) * w * 4 + x] = THREE.DataUtils.toHalfFloat(x % 4 === 3 ? 1 : (px[y * w * 4 + x] / 255) ** 2 * 16)
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.HalfFloatType)
  Object.assign(tex, { mapping: THREE.EquirectangularReflectionMapping, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, needsUpdate: true })
  const pmrem = new THREE.PMREMGenerator(renderer), env = pmrem.fromEquirectangular(tex)
  pmrem.dispose()
  tex.dispose()
  return env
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
