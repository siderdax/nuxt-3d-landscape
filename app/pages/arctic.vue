<template>
  <WalkScene title="Aurora Fjord Walk" theme="arctic" :spots="SPOTS" :scene="useArcticScene" />
</template>

<script setup>
import { useArcticScene } from '../composables/useArcticScene'

const SPOTS = [
  { key: 'overlook', label: 'Overlook' },
  { key: 'camp', label: 'Camp' },
  { key: 'fjord', label: 'Fjord' },
  { key: 'glacier', label: 'Glacier' },
  { key: 'seals', label: 'Seals' },
  { key: 'orca', label: 'Orca' }
]
</script>
