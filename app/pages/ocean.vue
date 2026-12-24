<template>
  <WalkScene title="Ocean Walk" theme="ocean" :spots="SPOTS" :scene="useOceanScene" />
</template>

<script setup>
import { useOceanScene } from '../composables/useOceanScene'

const SPOTS = [
  { key: 'arrival', label: 'Arrival' },
  { key: 'harbor', label: 'Harbor' },
  { key: 'lighthouse', label: 'Lighthouse' },
  { key: 'lagoon', label: 'Lagoon' },
  { key: 'sunset', label: 'Sunset' },
  { key: 'cove', label: 'Cove' }
]
</script>
