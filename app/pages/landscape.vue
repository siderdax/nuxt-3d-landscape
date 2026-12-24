<template>
  <WalkScene title="Maple Lake Walk" theme="landscape" :spots="SPOTS" :scene="useScene" />
</template>

<script setup>
import { useScene } from '../composables/useScene'

const SPOTS = [
  { key: 'overview', label: 'Overview' },
  { key: 'lake', label: 'Lake' },
  { key: 'pier', label: 'Pier' },
  { key: 'boathouse', label: 'Boathouse' },
  { key: 'gazebo', label: 'Gazebo' },
  { key: 'launch', label: 'Launch' }
]
</script>
