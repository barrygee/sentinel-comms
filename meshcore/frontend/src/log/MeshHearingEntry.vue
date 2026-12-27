<template>
  <li class="mesh-hearing">
    <p class="mesh-hearing-observer">
      <strong><MeshRouteStopName :stop="hearing.observer" /></strong>
      <span v-if="delayLabel" class="mesh-hearing-delay">{{ delayLabel }}</span>
    </p>
    <p class="mesh-hearing-reading">
      SNR {{ readingLabel(hearing.snr, 'dB') }} · RSSI {{ readingLabel(hearing.rssi, 'dBm') }} ·
      {{ hopsLabel(hearing) }}
    </p>
    <MeshRouteSteps class="mesh-hearing-steps" :route="hearing.route" />
  </li>
</template>

<script setup lang="ts">
/** One observer's hearing of a packet: how well, how long after the first, and each step it took. */
import { computed } from 'vue'
import type { MeshHearing } from '../api/meshTypes'
import MeshRouteSteps from './MeshRouteSteps.vue'
import MeshRouteStopName from './MeshRouteStopName.vue'
import { durationLabel, hopsLabel, readingLabel } from './packetText'

const props = defineProps<{
  hearing: MeshHearing
  /** When the packet was first heard by anyone (Unix ms). */
  firstHeardAt: number
}>()

/** Nothing for the first to hear it: the list starts with that one. */
const delayLabel = computed(() => {
  const delayMs = props.hearing.receivedAt - props.firstHeardAt
  return delayMs > 0 ? `+${durationLabel(delayMs)}` : null
})
</script>

<style scoped>
.mesh-hearing {
  display: grid;
  gap: 10px;
  font-size: 13px;
  font-weight: 400;
  line-height: 20px;
}

.mesh-hearing p {
  margin: 0;
}

.mesh-hearing-observer {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.mesh-hearing-delay,
.mesh-hearing-reading {
  color: var(--mesh-muted-ink, rgb(255 255 255 / 70%));
}

.mesh-hearing-observer strong {
  font-weight: 600;
}

.mesh-hearing-delay {
  flex: none;
}

.mesh-hearing-delay,
.mesh-hearing-reading {
  font-size: 11px;
}

.mesh-hearing-steps {
  margin-top: 12px;
}
</style>
