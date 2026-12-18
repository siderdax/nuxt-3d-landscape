import * as THREE from 'three'
import { LoftGeometry } from 'three/addons/geometries/LoftGeometry.js'

// Loft a chain of elliptical cross-sections along +X into one closed solid mesh.
// sections: [{ x, cy, cz, ry, rz }]
export function makeLoft(sections, seg = 14) {
  const rings = sections.map((s) => {
    const cz = s.cz || 0
    const ring = []
    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * Math.PI * 2
      ring.push(new THREE.Vector3(s.x, s.cy + Math.cos(a) * s.ry, cz + Math.sin(a) * s.rz))
    }
    return ring
  })
  return new LoftGeometry(rings, { closed: true, capStart: true, capEnd: true })
}
