<template>
  <div ref="containerRef" class="lab">
    <div class="hud">
      <div class="hud-head">
        <span class="eyebrow">Model Lab</span>
        <span class="hint">drag orbit · wheel zoom</span>
      </div>

      <div class="group">
        <button
          v-for="m in models"
          :key="m.id"
          class="chip"
          :class="{ active: m.id === activeId }"
          @click="selectModel(m.id)"
        >
          {{ m.label }}
        </button>
      </div>

      <div class="group">
        <span class="group-label">Pose</span>
        <button
          v-for="p in poses"
          :key="p.id"
          class="chip small"
          :class="{ active: p.id === pose }"
          @click="setPose(p.id)"
        >
          {{ p.label }}
        </button>
      </div>

      <div class="group">
        <button class="chip small" :class="{ active: paused }" @click="togglePause">
          {{ paused ? 'Paused' : 'Playing' }}
        </button>
        <button class="chip small" :class="{ active: autoRotate }" @click="toggleAutoRotate">Auto-rotate</button>
        <button class="chip small" :class="{ active: showGrid }" @click="toggleGrid">Grid</button>
        <button class="chip small" :class="{ active: wireframe }" @click="toggleWireframe">Wireframe</button>
        <button class="chip small" @click="resetView">Reset view</button>
      </div>

      <p class="keys">Space pause · P pose · R rotate · G grid · W wireframe · 1–9 model</p>
    </div>
  </div>
</template>

<script setup>
import { useModelTestScene } from '../composables/useModelTestScene'

const containerRef = ref(null)
const {
  init,
  dispose,
  models,
  poses,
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
} = useModelTestScene(containerRef)

onMounted(() => {
  init()
})

onBeforeUnmount(() => {
  dispose()
})
</script>

<style scoped>
.lab {
  position: relative;
  width: 100vw;
  height: 100vh;
  overflow: hidden;
  background: #000;
}

.hud {
  position: absolute;
  top: 1.25rem;
  left: 1.25rem;
  z-index: 10;
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  max-width: 30rem;
  padding: 0.9rem 1rem;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 0.75rem;
  background: rgba(10, 10, 12, 0.72);
  backdrop-filter: blur(10px);
  pointer-events: none;
}

.hud-head {
  display: flex;
  align-items: baseline;
  gap: 0.7rem;
}

.eyebrow {
  font-size: 0.72rem;
  font-weight: 600;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: rgba(255, 255, 255, 0.9);
}

.hint {
  font-size: 0.7rem;
  color: rgba(255, 255, 255, 0.4);
}

.group {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem;
}

.group-label {
  margin-right: 0.15rem;
  font-size: 0.7rem;
  color: rgba(255, 255, 255, 0.45);
}

.chip {
  pointer-events: auto;
  padding: 0.32rem 0.7rem;
  border: 1px solid rgba(255, 255, 255, 0.14);
  border-radius: 0.45rem;
  background: rgba(255, 255, 255, 0.04);
  color: rgba(255, 255, 255, 0.65);
  font-size: 0.75rem;
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s, color 0.15s;
}

.chip.small {
  padding: 0.28rem 0.55rem;
  font-size: 0.7rem;
}

.chip:hover {
  background: rgba(255, 255, 255, 0.1);
  border-color: rgba(255, 255, 255, 0.3);
  color: rgba(255, 255, 255, 0.9);
}

.chip.active {
  background: rgba(255, 255, 255, 0.16);
  border-color: rgba(255, 255, 255, 0.45);
  color: #fff;
}

.keys {
  margin-top: 0.15rem;
  font-size: 0.66rem;
  color: rgba(255, 255, 255, 0.32);
}
</style>
