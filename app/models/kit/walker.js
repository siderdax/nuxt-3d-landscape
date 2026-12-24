import * as THREE from 'three'
import { ref } from 'vue'

// First-person walking: always-on run speed, no head bob, sliding around obstacles,
// and named viewpoints reached through a short fade.

const CODES = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'])

// spots: { key: { x, z, yaw (degrees), pitch (radians) } }
// allowed(x, z): is this point inside the walkable area; groundY(x, z): floor height there
// circles [x, z, r] and rects [x1, x2, z1, z2] are solid; both arrays may grow while loading
export function createWalker({ spots, first, groundY, allowed, circles = [], rects = [], eye = 1.66, radius = 0.32, speed = 6.4 }) {
  const spotKey = ref(first), spotFade = ref(true) // veiled until the scene has loaded
  const start = spots[first]
  const ctrl = {
    yaw: start.yaw * Math.PI / 180, pitch: start.pitch,
    pos: new THREE.Vector3(start.x, groundY(start.x, start.z), start.z),
    vel: new THREE.Vector3(), keys: new Set(), drag: false, lx: 0, ly: 0, fly: false
  }
  let timers = [], ready = false, detach = () => {}

  const RIM = Array.from({ length: 8 }, (_, i) => [Math.cos(i * Math.PI / 4) * radius, Math.sin(i * Math.PI / 4) * radius])
  // the whole footprint is tested against the area, so junctions never create seams
  const walkable = (x, z) => allowed(x, z) && RIM.every(([a, b]) => allowed(x + a, z + b))

  // slide around props instead of stopping dead
  function pushOut(p) {
    for (const [cx, cz, r] of circles) {
      const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz, m = r + radius
      if (d2 >= m * m || d2 < 1e-8) continue
      const d = Math.sqrt(d2)
      p.x = cx + dx / d * m
      p.z = cz + dz / d * m
    }
    for (const [x1, x2, z1, z2] of rects) {
      const nx = Math.max(x1, Math.min(x2, p.x)), nz = Math.max(z1, Math.min(z2, p.z)), dx = p.x - nx, dz = p.z - nz, d = Math.hypot(dx, dz)
      if (d >= radius) continue
      if (d > 1e-5) { p.x = nx + dx / d * radius; p.z = nz + dz / d * radius; continue }
      const out = [p.x - x1, x2 - p.x, p.z - z1, z2 - p.z], k = out.indexOf(Math.min(...out))
      if (k === 0) p.x = x1 - radius; else if (k === 1) p.x = x2 + radius; else if (k === 2) p.z = z1 - radius; else p.z = z2 + radius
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
    if (timers.length) {
      timers.forEach(clearTimeout)
      timers = []
      if (ready) spotFade.value = false
    }
    spotKey.value = 'free'
  }

  function spotOn(key) {
    const s = spots[key]
    if (!s) return
    spotKey.value = key
    ctrl.keys.clear()
    ctrl.vel.set(0, 0, 0)
    spotFade.value = true
    timers.forEach(clearTimeout)
    timers = [
      setTimeout(() => {
        ctrl.pos.set(s.x, groundY(s.x, s.z), s.z)
        ctrl.yaw = s.yaw * Math.PI / 180
        ctrl.pitch = s.pitch
        ctrl.vel.set(0, 0, 0)
        ctrl.fly = false
      }, 170),
      setTimeout(() => { timers = []; if (ready) spotFade.value = false }, 290)
    ]
  }

  function attach(dom) {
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
    detach = () => on.forEach((f) => f())
  }

  const _fw = new THREE.Vector3(), _rt = new THREE.Vector3(), _tv = new THREE.Vector3()
  function update(dt, camera) {
    const { keys, pos, vel } = ctrl, held = (c) => (keys.has(c) ? 1 : 0)
    ctrl.yaw += (held('ArrowLeft') - held('ArrowRight')) * 1.9 * dt
    ctrl.pitch = Math.max(-1.45, Math.min(1.45, ctrl.pitch + (held('ArrowUp') - held('ArrowDown')) * 1.4 * dt))
    _fw.set(-Math.sin(ctrl.yaw), 0, -Math.cos(ctrl.yaw))
    _rt.set(Math.cos(ctrl.yaw), 0, -Math.sin(ctrl.yaw))
    _tv.set(0, 0, 0).addScaledVector(_fw, held('KeyW') - held('KeyS')).addScaledVector(_rt, held('KeyD') - held('KeyA'))
    if (_tv.lengthSq() > 0) _tv.normalize().multiplyScalar(speed)
    vel.lerp(_tv, 1 - Math.exp(-14 * dt))
    if (vel.lengthSq() > 1e-5) {
      const nx = pos.x + vel.x * dt, nz = pos.z + vel.z * dt
      tryMove(nx, nz) || tryMove(nx, pos.z) || tryMove(pos.x, nz)
      ctrl.fly = false
    }
    if (!ctrl.fly) pos.y += (groundY(pos.x, pos.z) - pos.y) * Math.min(1, 12 * dt) // no head bob, by request
    camera.position.set(pos.x, pos.y + eye, pos.z)
    camera.rotation.set(ctrl.pitch, ctrl.yaw, 0)
  }

  return {
    ctrl, circles, rects, spotKey, spotFade, spotOn, attach, update, walkable,
    reveal() { // floors may only be known now that the scene has loaded
      ready = true
      if (!ctrl.fly) ctrl.pos.y = groundY(ctrl.pos.x, ctrl.pos.z)
      if (!timers.length) spotFade.value = false
    },
    // jump anywhere; with y the camera hovers (debugging and screenshots)
    place(x, z, yaw = 0, pitch = 0, y) {
      ctrl.keys.clear()
      ctrl.vel.set(0, 0, 0)
      ctrl.pos.set(x, y ?? groundY(x, z), z)
      ctrl.fly = y !== undefined
      ctrl.yaw = yaw * Math.PI / 180
      ctrl.pitch = pitch * Math.PI / 180
      spotKey.value = 'free'
    },
    dispose() { detach(); timers.forEach(clearTimeout); timers = [] }
  }
}
