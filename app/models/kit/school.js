import * as THREE from 'three'
import { creatureMaterial, createCreatureState } from './creature'

// Many copies of one creature moving together: a handful of draw calls, matrices written per frame.
// place(i, t, position) sets where number i is at time t; headings follow from the motion.
export function createSwarm(gltf, name, species, { uTime, light, count, place, size = () => 1, layer = 1, roll = 0, shadows = false }) {
  const state = createCreatureState(light), src = gltf.scene.getObjectByName(name), group = new THREE.Group(), sets = []
  state.gait.value = 1
  const body = creatureMaterial({ name: name + '-swarm', ...species, uTime, state }), eye = creatureMaterial({ name: name + '-swarm-eye', ...species, hair: null, roughness: 0.08, wet: true, shade: '', uTime, state })
  src.traverse((o) => {
    if (!o.isMesh) return
    const m = new THREE.InstancedMesh(o.geometry, o.material.name === 'Wet' ? eye : body, count)
    m.frustumCulled = false
    m.castShadow = shadows
    m.receiveShadow = true
    m.layers.set(layer)
    group.add(m)
    sets.push(m)
  })
  const o = new THREE.Object3D(), a = new THREE.Vector3(), b = new THREE.Vector3(), scales = Array.from({ length: count }, (_, i) => size(i))
  return {
    group, state,
    update(t) {
      for (let i = 0; i < count; i++) {
        place(i, t, a)
        place(i, t + 0.12, b)
        o.position.copy(a)
        o.up.set(0, 1, 0)
        o.lookAt(b.x, a.y + (b.y - a.y) * 0.5, b.z)
        if (roll) o.rotateZ(Math.sin(t * 0.7 + i) * roll)
        o.scale.setScalar(scales[i])
        o.updateMatrix()
        for (const m of sets) m.setMatrixAt(i, o.matrix)
      }
      for (const m of sets) m.instanceMatrix.needsUpdate = true
    }
  }
}
