<template>
  <div ref="containerRef" class="scene-container">
    <div class="fade-veil" :class="{ active: spotFade }"></div>
    <div class="overlay">
      <h1 class="title">Starfall Terminus</h1>
      <p class="subtitle">
        <span class="icon">🖱</span> Drag to look &nbsp;·&nbsp;
        <span class="icon">⌨️</span> WASD run · ←→↑↓ look
      </p>
      <div class="view-bar">
        <button
          v-for="spot in SPOTS"
          :key="spot.key"
          class="view-btn"
          :class="{ active: spotKey === spot.key }"
          @click="spotOn(spot.key)"
        >
          {{ spot.label }}
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { useSpaceScene } from '../composables/useSpaceScene'

const containerRef = ref(null)
const { init, dispose, spotOn, spotKey, spotFade } = useSpaceScene(containerRef)

const SPOTS = [
  { key: 'arrival', label: 'Arrival' },
  { key: 'observatory', label: 'Observatory' },
  { key: 'gate', label: 'Gate' },
  { key: 'docking', label: 'Docking' },
  { key: 'core', label: 'Core' },
  { key: 'deepfield', label: 'Deep Field' }
]

onMounted(() => {
  init()
})

onBeforeUnmount(() => {
  dispose()
})
</script>

<style scoped>
.scene-container {
  position: relative;
  width: 100vw;
  height: 100vh;
  overflow: hidden;
}

.fade-veil {
  position: absolute;
  inset: 0;
  background: #050612;
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.14s ease;
  z-index: 20;
}

.fade-veil.active {
  opacity: 1;
}

.overlay {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  padding: 2rem;
  pointer-events: none;
  z-index: 10;
  background: linear-gradient(to bottom, rgba(4, 5, 20, 0.58), transparent);
}

.title {
  font-size: 2.5rem;
  font-weight: 300;
  color: white;
  text-shadow: 0 2px 10px rgba(0, 0, 0, 0.5);
  letter-spacing: 0.05em;
}

.subtitle {
  margin-top: 0.5rem;
  font-size: 0.9rem;
  color: rgba(255, 255, 255, 0.78);
  text-shadow: 0 1px 5px rgba(0, 0, 0, 0.5);
}

.icon {
  font-size: 1rem;
}

.view-bar {
  margin-top: 0.85rem;
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  max-width: 38rem;
  pointer-events: auto;
}

.view-btn {
  padding: 0.34rem 0.76rem;
  border: 1px solid rgba(120, 200, 255, 0.3);
  border-radius: 999px;
  background: rgba(8, 14, 34, 0.5);
  color: rgba(224, 242, 255, 0.86);
  font-size: 0.74rem;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  cursor: pointer;
  backdrop-filter: blur(6px);
  transition: color 0.2s, background 0.2s, border-color 0.2s, box-shadow 0.2s;
}

.view-btn:hover {
  color: #fff;
  border-color: rgba(255, 196, 110, 0.62);
  background: rgba(42, 54, 126, 0.52);
}

.view-btn.active {
  color: #071422;
  background: linear-gradient(180deg, #c9f4ff, #6fd8ff);
  border-color: rgba(210, 246, 255, 0.94);
  box-shadow: 0 0 16px rgba(92, 214, 255, 0.42);
}

@media (max-width: 640px) {
  .overlay {
    padding: 1.25rem;
  }

  .title {
    font-size: 2rem;
  }

  .view-btn {
    padding: 0.32rem 0.64rem;
    font-size: 0.68rem;
  }
}
</style>
