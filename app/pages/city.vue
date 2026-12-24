<template>
  <WalkScene title="Neon Rain Avenue" theme="city" :spots="SPOTS" :scene="useCityScene" />
</template>

<script setup>
import { useCityScene } from '../composables/useCityScene'

const SPOTS = [
  { key: 'plaza', label: 'Plaza' },
  { key: 'street', label: 'Street' },
  { key: 'alley', label: 'Alley' },
  { key: 'monorail', label: 'Monorail' },
  { key: 'rooftop', label: 'Rooftop' },
  { key: 'overview', label: 'Overview' },
  { key: 'airship', label: 'Airship' }
]
</script>
