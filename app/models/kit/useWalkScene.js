import { ref } from 'vue'
import { createStage } from './stage'
import { createWalker } from './walker'

// One walkable scene: engine + controller + life cycle. A scene supplies its viewpoints, its
// ground, and build(ctx), which may be async; the picture stays veiled until build() resolves.
export function useWalkScene(containerRef, { name, walk: walkOptions, stage: stageOptions, build }) {
  const walk = createWalker(walkOptions)
  const failed = ref(false)
  let stage = null

  function init() {
    const container = containerRef.value
    if (!container) return
    try {
      stage = createStage(container, stageOptions)
    } catch (err) { // no WebGL, or the browser blocked it after an earlier crash
      console.warn(`[${name}] no 3D graphics`, err)
      failed.value = true
      return
    }
    const s = stage
    s.renderer.domElement.addEventListener('webglcontextlost', () => { if (!s.disposed) failed.value = true })
    // debug: ?pos=x,z,yawDeg overrides the spawn point and facing
    const at = (new URLSearchParams(window.location.search).get('pos') || '').split(',').map(Number)
    if (at.length === 3 && at.every(Number.isFinite)) walk.place(...at)
    walk.attach(s.renderer.domElement)

    build(s, walk).then(async () => {
      if (s.disposed) return
      s.resize()
      await s.compile()
    }).catch((err) => { if (!s.disposed) console.warn(`[${name}] scene failed to load`, err) }).finally(() => {
      if (s.disposed) return
      s.ready = true
      walk.reveal()
    })
    s.run((dt) => walk.update(dt, s.camera))

    if (import.meta.dev) {
      window.__walk = {
        set: walk.place, turn(yaw) { walk.ctrl.yaw = yaw }, ready: () => s.ready && !walk.spotFade.value,
        info: () => ({ scale: s.scale, pos: walk.ctrl.pos.toArray(), key: walk.spotKey.value, calls: s.renderer.info.render.calls }),
        lock(v = 1) { s.autoScale = false; s.scale = v; s.resize() }, stage: s, walk
      }
    }
  }

  function dispose() {
    walk.dispose()
    stage?.dispose()
    stage = null
    if (import.meta.dev) delete window.__walk
  }

  return { init, dispose, spotOn: walk.spotOn, spotKey: walk.spotKey, spotFade: walk.spotFade, failed }
}
