<template>
  <WalkScene title="Cyclades Walk" theme="cyclades" :spots="SPOTS" :scene="useCycladesScene" />
</template>

<script setup>
import { useCycladesScene } from '../composables/useCycladesScene'

const SPOTS = [
  { key: 'street', label: 'Street' },
  { key: 'plaza', label: 'Plaza' },
  { key: 'taverna', label: 'Taverna' },
  { key: 'terrace', label: 'Terrace' },
  { key: 'overlook', label: 'Overlook' },
  { key: 'cove', label: 'Cove' }
]
</script>
