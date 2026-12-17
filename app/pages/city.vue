<template>
  <div ref="containerRef" class="scene-container">
    <div class="overlay">
      <h1 class="title">Cityscape</h1>
      <p class="subtitle">
        <span class="icon">🖱</span> Drag to rotate &nbsp;·&nbsp;
        <span class="icon">🔍</span> Scroll to zoom &nbsp;·&nbsp;
        <span class="icon">⌨️</span> WASD move · ←→ rotate · ↑↓ lift
      </p>
      <div class="control-row">
        <button class="rotate-btn" @click="toggleAutoRotate">
          <span class="icon">{{ autoRotate ? '⏸' : '▶' }}</span>
          Auto-rotate {{ autoRotate ? 'OFF' : 'ON' }}
        </button>
      </div>
      <div class="view-bar">
        <button
          v-for="view in VIEWS"
          :key="view.key"
          class="view-btn"
          :class="{ active: focusKey === view.key }"
          @click="focusOn(view.key)"
        >
          {{ view.label }}
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { useCityScene } from '../composables/useCityScene'

const containerRef = ref(null)
const { init, dispose, autoRotate, toggleAutoRotate, focusOn, focusKey } = useCityScene(containerRef)

const VIEWS = [
  { key: 'overview', label: 'Overview' },
  { key: 'spire', label: 'Spire' },
  { key: 'plaza', label: 'Plaza' },
  { key: 'monorail', label: 'Monorail' },
  { key: 'airship', label: 'Airship' },
  { key: 'street', label: 'Street' }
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

.overlay {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  padding: 2rem;
  pointer-events: none;
  z-index: 10;
  background: linear-gradient(to bottom, rgba(4, 4, 18, 0.55), transparent);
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
  color: rgba(255, 255, 255, 0.7);
  text-shadow: 0 1px 5px rgba(0, 0, 0, 0.5);
}

.icon {
  font-size: 1rem;
}

.control-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.rotate-btn {
  margin-top: 0.8rem;
  pointer-events: auto;
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.4rem 1rem;
  border: 1px solid rgba(255, 255, 255, 0.25);
  border-radius: 0.5rem;
  background: rgba(0, 0, 0, 0.3);
  color: rgba(255, 255, 255, 0.8);
  font-size: 0.8rem;
  cursor: pointer;
  transition: all 0.2s;
}

.rotate-btn:hover {
  background: rgba(255, 255, 255, 0.15);
  border-color: rgba(255, 255, 255, 0.4);
}

.view-bar {
  margin-top: 0.6rem;
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  max-width: 36rem;
  pointer-events: auto;
}

.view-btn {
  padding: 0.34rem 0.72rem;
  border: 1px solid rgba(255, 110, 200, 0.25);
  border-radius: 999px;
  background: rgba(16, 8, 34, 0.48);
  color: rgba(240, 224, 250, 0.76);
  font-size: 0.74rem;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  cursor: pointer;
  backdrop-filter: blur(6px);
  transition: color 0.2s, background 0.2s, border-color 0.2s, box-shadow 0.2s;
}

.view-btn:hover {
  color: #fff;
  border-color: rgba(120, 236, 255, 0.55);
  background: rgba(60, 28, 90, 0.45);
}

.view-btn.active {
  color: #12051c;
  background: linear-gradient(180deg, #ffb1e8, #7fe9ff);
  border-color: rgba(255, 206, 245, 0.9);
  box-shadow: 0 0 16px rgba(255, 96, 196, 0.35);
}

@media (max-width: 640px) {
  .overlay {
    padding: 1.25rem;
  }

  .title {
    font-size: 2rem;
  }

  .view-btn {
    padding: 0.32rem 0.62rem;
    font-size: 0.68rem;
  }
}
</style>
