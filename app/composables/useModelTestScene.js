import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { MODELS } from '../models/index'

const POSES = [
  { id: 'auto', label: 'Auto' },
  { id: 'flap', label: 'Flap' },
  { id: 'glide', label: 'Glide' },
  { id: 'still', label: 'Still' }
]

export function useModelTestScene(containerRef) {
  let renderer, scene, camera, orbit, frame, disposed = false
  let grid = null
  let envRT = null
  let clock = null
  let animTime = 0

  // built models: id -> { def, model }
  const built = new Map()

  const activeId = ref(MODELS[0]?.id ?? '')
  const pose = ref('auto')
  const paused = ref(false)
  const autoRotate = ref(false)
  const showGrid = ref(false)
  const wireframe = ref(false)

  const models = MODELS.map(({ id, label }) => ({ id, label }))

  function buildModel(id) {
    const def = MODELS.find((m) => m.id === id)
    if (!def) return null
    const model = def.create()
    model.group.visible = false
    scene.add(model.group)
    built.set(id, { def, model })
    return built.get(id)
  }

  function focusCamera(model) {
    const focus = model.focus ?? { y: 0, distance: 2 }
    const d = focus.distance ?? 2
    orbit.target.set(0, focus.y ?? 0, 0)
    camera.position.set(d * 0.55, (focus.y ?? 0) + d * 0.3, d * 0.83)
    orbit.update()
  }

  function selectModel(id, resetView = true) {
    if (!scene) return
    let entry = built.get(id)
    if (!entry) entry = buildModel(id)
    if (!entry) return
    for (const [bid, e] of built) e.model.group.visible = bid === id
    activeId.value = id
    if (resetView) focusCamera(entry.model)
    applyWireframe()
  }

  function setPose(id) {
    if (!POSES.some((p) => p.id === id)) return
    pose.value = id
  }

  function cyclePose() {
    const i = POSES.findIndex((p) => p.id === pose.value)
    setPose(POSES[(i + 1) % POSES.length].id)
  }

  function togglePause() {
    paused.value = !paused.value
  }

  function applyAutoRotate() {
    if (!orbit) return
    orbit.autoRotate = autoRotate.value
    orbit.autoRotateSpeed = 0.9
  }

  function toggleAutoRotate() {
    autoRotate.value = !autoRotate.value
    applyAutoRotate()
  }

  function applyGrid() {
    if (grid) grid.visible = showGrid.value
  }

  function toggleGrid() {
    showGrid.value = !showGrid.value
    applyGrid()
  }

  function applyWireframe() {
    const seen = new Set()
    for (const { model } of built.values()) {
      model.group.traverse((obj) => {
        const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : []
        for (const m of mats) {
          if (!m || seen.has(m)) continue
          seen.add(m)
          if ('wireframe' in m) m.wireframe = wireframe.value
        }
      })
    }
  }

  function toggleWireframe() {
    wireframe.value = !wireframe.value
    applyWireframe()
  }

  function resetView() {
    const entry = built.get(activeId.value)
    if (entry) focusCamera(entry.model)
  }

  function setCamera(px, py, pz, tx, ty, tz) {
    camera.position.set(px, py, pz)
    orbit.target.set(tx, ty, tz)
    orbit.update()
  }

  function onKey(e) {
    if (e.target instanceof HTMLInputElement) return
    if (e.code === 'Space') {
      e.preventDefault()
      togglePause()
    } else if (e.code === 'KeyP') {
      cyclePose()
    } else if (e.code === 'KeyR') {
      toggleAutoRotate()
    } else if (e.code === 'KeyG') {
      toggleGrid()
    } else if (e.code === 'KeyW') {
      toggleWireframe()
    } else if (/^Digit[1-9]$/.test(e.code)) {
      const i = Number(e.code.slice(5)) - 1
      if (MODELS[i]) selectModel(MODELS[i].id)
    }
  }

  function init() {
    if (!containerRef.value) return
    const container = containerRef.value
    const width = container.clientWidth
    const height = container.clientHeight

    renderer = new THREE.WebGLRenderer({ antialias: true })
    renderer.setSize(width, height)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.05
    container.appendChild(renderer.domElement)

    scene = new THREE.Scene()
    scene.background = new THREE.Color(0x000000)

    camera = new THREE.PerspectiveCamera(45, width / height, 0.01, 100)
    camera.position.set(1.2, 0.75, 1.8)

    orbit = new OrbitControls(camera, renderer.domElement)
    orbit.enableDamping = true
    orbit.dampingFactor = 0.06
    orbit.minDistance = 0.35
    orbit.maxDistance = 12
    orbit.autoRotateSpeed = 0.9

    // neutral studio environment, kept subtle so the black void stays black
    const pmrem = new THREE.PMREMGenerator(renderer)
    const room = new RoomEnvironment()
    envRT = pmrem.fromScene(room, 0.04)
    room.dispose()
    scene.environment = envRT.texture
    scene.environmentIntensity = 0.35
    pmrem.dispose()

    // three-point studio rig
    const key = new THREE.DirectionalLight(0xfff2e2, 2.6)
    key.position.set(3, 4, 2.5)
    scene.add(key)

    const fill = new THREE.DirectionalLight(0xbfd4ff, 0.9)
    fill.position.set(-3, 1.5, 2)
    scene.add(fill)

    const rim = new THREE.DirectionalLight(0xffffff, 2.2)
    rim.position.set(-1.5, 2.5, -3.5)
    scene.add(rim)

    const under = new THREE.DirectionalLight(0x8a9bb0, 0.4)
    under.position.set(0, -3, 1)
    scene.add(under)

    // optional scale reference
    grid = new THREE.GridHelper(8, 32, 0x2a2a2a, 0x161616)
    grid.position.y = -0.12
    grid.visible = false
    scene.add(grid)

    selectModel(activeId.value)
    applyGrid()
    applyAutoRotate()

    const onResize = () => {
      const w = container.clientWidth
      const h = container.clientHeight
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setSize(w, h)
    }
    window.addEventListener('resize', onResize)
    window.addEventListener('keydown', onKey)
    dispose.onCleanup = () => {
      window.removeEventListener('resize', onResize)
      window.removeEventListener('keydown', onKey)
    }

    clock = { last: performance.now() }
    function animate() {
      if (disposed) return
      frame = requestAnimationFrame(animate)
      const now = performance.now()
      const dt = Math.min((now - clock.last) / 1000, 0.05)
      clock.last = now
      if (!paused.value) animTime += dt

      for (const { model } of built.values()) {
        model.update?.(animTime, { pose: pose.value, paused: paused.value })
      }

      orbit.update()
      renderer.render(scene, camera)
    }
    animate()

    // dev hook for scripted screenshots / inspection
    window.__modelLab = {
      scene,
      camera,
      orbit,
      built,
      selectModel,
      setPose,
      setPaused: (v) => { paused.value = v },
      setAutoRotate: (v) => { autoRotate.value = v; applyAutoRotate() },
      setGrid: (v) => { showGrid.value = v; applyGrid() },
      setWireframe: (v) => { wireframe.value = v; applyWireframe() },
      setCamera,
      resetView,
      get animTime() { return animTime }
    }
  }

  function dispose() {
    disposed = true
    cancelAnimationFrame(frame)
    dispose.onCleanup?.()
    if (!scene) return
    orbit?.dispose()
    scene.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose()
      const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : []
      for (const m of mats) {
        for (const key of ['map', 'normalMap', 'bumpMap', 'roughnessMap', 'metalnessMap', 'alphaMap', 'emissiveMap']) {
          m?.[key]?.dispose?.()
        }
        m?.dispose?.()
      }
    })
    envRT?.dispose()
    renderer?.dispose()
    renderer = scene = camera = orbit = grid = envRT = clock = null
    if (typeof window !== 'undefined') window.__modelLab = null
  }

  return {
    init,
    dispose,
    models,
    poses: POSES,
    activeId,
    pose,
    paused,
    autoRotate,
    showGrid,
    wireframe,
    selectModel,
    setPose,
    togglePause,
    toggleAutoRotate,
    toggleGrid,
    toggleWireframe,
    resetView
  }
}
