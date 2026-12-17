<template>
  <div ref="containerRef" class="scene-container">
    <div class="fade-veil" :class="{ active: spotFade }"></div>
    <div class="overlay">
      <h1 class="title">Cyclades Walk</h1>
      <p class="subtitle">
        <span class="icon">🖱</span> Drag to look &nbsp;·&nbsp;
        <span class="icon">⌨️</span> WASD walk · Shift run · ←→↑↓ look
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
import { useCycladesScene } from '../composables/useCycladesScene'

const containerRef = ref(null)
const { init, dispose, spotOn, spotKey, spotFade } = useCycladesScene(containerRef)

const SPOTS = [
  { key: 'street', label: 'Street' },
  { key: 'plaza', label: 'Plaza' },
  { key: 'taverna', label: 'Taverna' },
  { key: 'terrace', label: 'Terrace' },
  { key: 'overlook', label: 'Overlook' },
  { key: 'cove', label: 'Cove' }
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
  background: #120c18;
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
  background: linear-gradient(to bottom, rgba(18, 16, 46, 0.52), transparent);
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
  max-width: 36rem;
  pointer-events: auto;
}

.view-btn {
  padding: 0.34rem 0.76rem;
  border: 1px solid rgba(168, 208, 255, 0.34);
  border-radius: 999px;
  background: rgba(18, 24, 52, 0.42);
  color: rgba(242, 247, 255, 0.88);
  font-size: 0.74rem;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  cursor: pointer;
  backdrop-filter: blur(6px);
  transition: color 0.2s, background 0.2s, border-color 0.2s, box-shadow 0.2s;
}

.view-btn:hover {
  color: #fff;
  border-color: rgba(255, 214, 160, 0.65);
  background: rgba(42, 90, 168, 0.5);
}

.view-btn.active {
  color: #1d2238;
  background: linear-gradient(180deg, #fff1d0, #ffc27a);
  border-color: rgba(255, 240, 210, 0.94);
  box-shadow: 0 0 16px rgba(255, 168, 92, 0.4);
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
