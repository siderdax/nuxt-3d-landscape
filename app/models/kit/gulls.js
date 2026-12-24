import { createGull, createGullMaterials, createPerchedGull, updateGull, updatePerchedGull } from '../gull'

// A few gulls on circular paths plus some that just sit. paths: [{ cx, cy, cz, r, speed, phase }],
// perches: [[x, y, z, heading]]. Returns the per-frame callback.
export function createGulls({ scene, owned }, paths, perches = [], size = 0.82) {
  const materials = createGullMaterials()
  owned.push(materials.wingTex, materials.tailTex)
  const flock = paths.map((cfg) => {
    const gull = createGull(materials)
    gull.group.scale.setScalar(size)
    gull.group.traverse((o) => o.layers.set(1))
    scene.add(gull.group)
    return { ...gull, cfg }
  })
  const seated = perches.map(([x, y, z, ry]) => {
    const p = createPerchedGull(materials)
    p.group.scale.setScalar(size)
    p.group.position.set(x, y + 0.215 * size, z)
    p.group.rotation.y = ry
    p.group.traverse((o) => { o.layers.set(1); o.castShadow = o.isMesh })
    scene.add(p.group)
    return p
  })
  return (t) => {
    for (const b of flock) {
      const { group, cfg } = b, a = t * cfg.speed + cfg.phase
      group.position.set(cfg.cx + Math.cos(a) * cfg.r, cfg.cy + Math.sin(t * 0.7 + cfg.phase) * 0.9, cfg.cz + Math.sin(a) * cfg.r)
      group.rotation.y = Math.atan2(-Math.cos(a), -Math.sin(a)) // model faces +x, heading is the circle tangent
      group.rotation.z = -0.32
      updateGull(b, t, 'auto', cfg.phase)
    }
    for (const p of seated) updatePerchedGull(p, t)
  }
}
