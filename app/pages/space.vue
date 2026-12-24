<template>
  <WalkScene title="Starfall Terminus" theme="space" :spots="SPOTS" :scene="useSpaceScene" />
</template>

<script setup>
import { useSpaceScene } from '../composables/useSpaceScene'

const SPOTS = [
  { key: 'arrival', label: 'Arrival' },
  { key: 'observatory', label: 'Observatory' },
  { key: 'gate', label: 'Jump Gate' },
  { key: 'docking', label: 'Docking' },
  { key: 'garden', label: 'Garden' },
  { key: 'core', label: 'Core' },
  { key: 'deepfield', label: 'Deep Field' }
]
</script>
