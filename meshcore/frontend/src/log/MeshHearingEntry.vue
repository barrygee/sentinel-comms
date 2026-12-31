<template>
  <li class="mesh-hearing">
    <MeshDetailAccordion v-model:open="isOpen" :level="level">
      <template #heading><MeshRouteStopName :stop="hearing.observer" /></template>
      <template #summary>
        <p class="mesh-hearing-reading">
          SNR {{ readingLabel(hearing.snr, 'dB') }} · RSSI {{ readingLabel(hearing.rssi, 'dBm') }} ·
          {{ hopsLabel(hearing) }}
        </p>
      </template>
      <MeshRouteSteps class="mesh-hearing-steps" :route="hearing.route" />
    </MeshDetailAccordion>
  </li>
</template>

<script setup lang="ts">
/** One observer's hearing of a packet: how well, and, folding away, each step it took. */
import { ref } from 'vue'
import type { MeshHearing } from '../api/meshTypes'
import MeshDetailAccordion from './MeshDetailAccordion.vue'
import MeshRouteSteps from './MeshRouteSteps.vue'
import MeshRouteStopName from './MeshRouteStopName.vue'
import { hopsLabel, readingLabel } from './packetText'

const props = withDefaults(
  defineProps<{
    hearing: MeshHearing
    /** Whether its steps are on show to begin with. */
    opensFirst: boolean
    /** Its heading's level: one below that of what it is in. */
    level?: 3 | 4
  }>(),
  { level: 4 },
)

const isOpen = ref(props.opensFirst)
</script>

<style scoped>
.mesh-hearing {
  font-size: 13px;
  font-weight: 400;
  line-height: 20px;
}

.mesh-hearing-reading {
  margin: 0;
  font-size: 10px;
  letter-spacing: 0.08em;
  color: var(--mesh-muted-ink, rgb(255 255 255 / 70%));
}

.mesh-hearing-steps {
  margin-top: 10px;
}
</style>
