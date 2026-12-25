<template>
  <div ref="containerRef" class="scene-container" :style="theme">
    <div class="fade-veil" :class="{ active: spotFade || failed }">
      <p v-if="failed" class="failed">This browser has stopped 3D graphics for this page.<br>Close every browser window, open it again and come back.</p>
      <span v-else-if="spotFade" class="loading">Loading scene…</span>
    </div>
    <div class="overlay">
      <h1 class="title">{{ title }}</h1>
      <p class="subtitle">
        <span class="icon">🖱</span> Drag to look &nbsp;·&nbsp;
        <span class="icon">⌨️</span> WASD run · ←→↑↓ look
      </p>
      <div class="view-bar">
        <button
          v-for="spot in spots"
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
import { sceneThemes } from '../models/kit/themes'

// Page shell of a walkable scene: canvas, title, controls hint and viewpoint buttons.
const props = defineProps({
  title: { type: String, required: true },
  theme: { type: String, required: true },
  spots: { type: Array, required: true }, // [{ key, label }]
  scene: { type: Function, required: true } // a use*Scene composable
})

const theme = sceneThemes[props.theme]
const containerRef = ref(null)
const { init, dispose, spotOn, spotKey, spotFade, failed } = props.scene(containerRef)

onMounted(init)
onBeforeUnmount(dispose)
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
  background: var(--veil);
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.14s ease;
  z-index: 20;
}

.fade-veil.active {
  opacity: 1;
}

/* only shows up when a scene takes a while: viewpoint changes are over long before */
.loading {
  position: absolute;
  top: 50%;
  left: 0;
  right: 0;
  text-align: center;
  font-size: 0.9rem;
  letter-spacing: 0.12em;
  color: rgba(255, 255, 255, 0.7);
  opacity: 0;
  animation: loading 1.8s ease-in-out 0.9s infinite alternate;
}

.failed {
  position: absolute;
  top: 45%;
  left: 0;
  right: 0;
  padding: 0 2rem;
  text-align: center;
  line-height: 1.7;
  color: #fff;
  text-shadow: 0 1px 6px rgba(0, 0, 0, 0.6);
}

@keyframes loading {
  from { opacity: 0.25; }
  to { opacity: 1; }
}

.overlay {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  padding: 2rem;
  pointer-events: none;
  z-index: 10;
  background: linear-gradient(to bottom, var(--shade), transparent);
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
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--button);
  color: var(--text);
  font-size: 0.74rem;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  cursor: pointer;
  backdrop-filter: blur(6px);
  transition: color 0.2s, background 0.2s, border-color 0.2s, box-shadow 0.2s;
}

.view-btn:hover {
  color: #fff;
  border-color: var(--hover-line);
  background: var(--hover);
}

.view-btn.active {
  color: var(--on-active);
  background: var(--active);
  border-color: var(--active-line);
  box-shadow: 0 0 16px var(--glow);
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
