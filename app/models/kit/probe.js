import * as THREE from 'three'

// Looks up baked light near a point, so plants and animals sit in the same light as the props.
export function createLightProbe(root, scale, fallback = [0.5, 0.48, 0.55]) {
  const P = [], C = [], v = new THREE.Vector3(), CELL = 0.8, CAP = 40
  root.traverse((o) => {
    const L = o.isMesh && o.geometry.attributes._light
    if (!L) return
    const p = o.geometry.attributes.position
    for (let i = 0; i < p.count; i += 2) {
      v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld)
      P.push(v.x, v.y, v.z)
      C.push(L.getX(i) ** 2 * scale, L.getY(i) ** 2 * scale, L.getZ(i) ** 2 * scale)
    }
  })
  // one grid per scale: wide searches use big cells that keep a fair sample instead of every vertex
  const grids = [], key = (i, j, k) => ((i + 32768) * 65536 + j + 32768) * 65536 + k + 32768
  function grid(level) {
    if (grids[level]) return grids[level]
    const cells = new Map(), size = CELL * 2 ** level, seen = new Map()
    for (let e = 0; e < P.length; e += 3) {
      const k = key(Math.floor(P[e] / size), Math.floor(P[e + 1] / size), Math.floor(P[e + 2] / size)), list = cells.get(k)
      if (!list) cells.set(k, [e])
      else if (!level || list.length < CAP) list.push(e)
      else { // reservoir sampling with a fixed sequence
        const n = (seen.get(k) || CAP) + 1, at = (e * 2654435.761 % 1000003 | 0) % n
        seen.set(k, n)
        if (at < CAP) list[at] = e
      }
    }
    return (grids[level] = { cells, size })
  }
  const known = new Map() // plants ask thousands of times within a few centimetres
  return (x, y, z, radius = 1) => {
    const q = 3 / Math.max(1, radius / 2), k = `${Math.round(x * q)},${Math.round(y * q)},${Math.round(z * q)},${radius}`
    if (!known.has(k)) known.set(k, measure(x, y, z, radius))
    return known.get(k).clone()
  }
  function measure(x, y, z, radius) {
    for (let r = radius; r < radius * 9; r *= 1.8) {
      const { cells, size } = grid(Math.max(0, Math.ceil(Math.log2(r / (CELL * 3))))), hit = []
      const lo = [x, y, z].map((a) => Math.floor((a - r) / size)), hi = [x, y, z].map((a) => Math.floor((a + r) / size))
      for (let i = lo[0]; i <= hi[0]; i++) for (let j = lo[1]; j <= hi[1]; j++) for (let k = lo[2]; k <= hi[2]; k++) {
        const list = cells.get(key(i, j, k))
        if (list) for (const e of list) if ((P[e] - x) ** 2 + (P[e + 1] - y) ** 2 + (P[e + 2] - z) ** 2 < r * r) hit.push(e)
      }
      if (hit.length < 12) continue
      // buried and back-facing vertices bake to black: trust the brighter half
      const middle = Float32Array.from(hit, (e) => C[e + 1]).sort()[hit.length >> 1], c = new THREE.Color(0, 0, 0)
      let n = 0
      for (const e of hit) if (C[e + 1] >= middle - 1e-6) { c.r += C[e]; c.g += C[e + 1]; c.b += C[e + 2]; n++ }
      return c.multiplyScalar(1 / n)
    }
    return new THREE.Color(...fallback)
  }
}
