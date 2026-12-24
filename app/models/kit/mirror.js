import * as THREE from 'three'

// Planar reflection of a horizontal plane, rendered on request (not from inside another render
// pass). `texture` is sampled with `matrix * worldPosition`; with mips the lookup can be blurred.
export function createMirror(renderer, { y, width = 800, height = 450, mips = false, layers = [0], clip = 0.02 }) {
  const target = new THREE.WebGLRenderTarget(width, height, {
    type: THREE.HalfFloatType, generateMipmaps: mips, minFilter: mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter
  })
  const cam = new THREE.PerspectiveCamera(), matrix = new THREE.Matrix4()
  cam.layers.disableAll()
  layers.forEach((l) => cam.layers.enable(l))
  const look = new THREE.Vector3(), up = new THREE.Vector3(), plane = new THREE.Plane(), clipPlane = new THREE.Vector4(), q = new THREE.Vector4(), rot = new THREE.Matrix4(), black = new THREE.Color(0)
  return {
    texture: target.texture, matrix, camera: cam,
    render(scene, camera) {
      camera.updateMatrixWorld()
      const p = camera.position
      if (p.y <= y) return
      rot.extractRotation(camera.matrixWorld)
      look.set(0, 0, -1).applyMatrix4(rot)
      up.set(0, 1, 0).applyMatrix4(rot)
      cam.position.set(p.x, 2 * y - p.y, p.z)
      cam.up.set(up.x, -up.y, up.z)
      cam.lookAt(p.x + look.x, 2 * y - (p.y + look.y), p.z + look.z)
      cam.near = camera.near
      cam.far = camera.far
      cam.updateMatrixWorld()
      cam.projectionMatrix.copy(camera.projectionMatrix)
      matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse)
      // oblique near plane: nothing below the surface leaks into the picture (Lengyel)
      plane.setFromNormalAndCoplanarPoint(up.set(0, 1, 0), look.set(0, y, 0)).applyMatrix4(cam.matrixWorldInverse)
      clipPlane.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant)
      const e = cam.projectionMatrix.elements
      q.set((Math.sign(clipPlane.x) + e[8]) / e[0], (Math.sign(clipPlane.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14])
      clipPlane.multiplyScalar(2 / clipPlane.dot(q))
      e[2] = clipPlane.x; e[6] = clipPlane.y; e[10] = clipPlane.z + 1 - clip; e[14] = clipPlane.w
      const prev = renderer.getRenderTarget(), tone = renderer.toneMapping, bg = renderer.getClearColor(black.clone())
      renderer.toneMapping = THREE.NoToneMapping
      renderer.setRenderTarget(target)
      renderer.clear()
      renderer.render(scene, cam)
      renderer.setRenderTarget(prev)
      renderer.toneMapping = tone
      renderer.setClearColor(bg)
    },
    dispose() { target.dispose() }
  }
}
