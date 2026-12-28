<template>
  <li class="mesh-hearing">
    <p class="mesh-hearing-observer">
      <MeshRouteStopName :stop="hearing.observer" />
    </p>
    <p class="mesh-hearing-reading">
      SNR {{ readingLabel(hearing.snr, 'dB') }} · RSSI {{ readingLabel(hearing.rssi, 'dBm') }} ·
      {{ hopsLabel(hearing) }}
    </p>
    <MeshRouteSteps class="mesh-hearing-steps" :route="hearing.route" />
  </li>
</template>

<script setup lang="ts">
/** One observer's hearing of a packet: how well, and each step it took. */
import type { MeshHearing } from '../api/meshTypes'
import MeshRouteSteps from './MeshRouteSteps.vue'
import MeshRouteStopName from './MeshRouteStopName.vue'
import { hopsLabel, readingLabel } from './packetText'

defineProps<{ hearing: MeshHearing }>()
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
  font-weight: 600;
}

.mesh-hearing-reading {
  font-size: 10px;
  letter-spacing: 0.08em;
  color: var(--mesh-muted-ink, rgb(255 255 255 / 70%));
}

.mesh-hearing-steps {
  margin-top: 12px;
}
</style>
