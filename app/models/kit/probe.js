import * as THREE from 'three'

// Looks up baked light near a point, so plants and animals sit in the same light as the props.
export function createLightProbe(root, scale, fallback = [0.5, 0.48, 0.55]) {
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
    return new THREE.Color(...fallback)
  }
}
