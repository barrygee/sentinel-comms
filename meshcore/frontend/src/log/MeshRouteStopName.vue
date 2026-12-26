<template>
  <span class="mesh-route-stop-name" :title="uncertainty"
    >{{ stopLabel(stop)
    }}<template v-if="uncertainty"
      ><span aria-hidden="true">&nbsp;⚠</span
      ><MeshHiddenText> (uncertain)</MeshHiddenText></template
    ></span
  >
</template>

<script setup lang="ts">
/** A stop on a packet's way by name, marked when the node behind it isn't certain. */
import { computed } from 'vue'
import type { MeshRouteStop } from '../api/meshTypes'
import MeshHiddenText from './MeshHiddenText.vue'
import { stopLabel } from './packetText'

const props = defineProps<{ stop: MeshRouteStop }>()

const uncertainty = computed(() => {
  if (props.stop.ambiguous) return 'More than one node fits'
  return props.stop.publicKey === null ? 'No known node fits' : undefined
})
</script>

<style scoped>
/* A name moves to the next line whole, and breaks only when it is longer than one. */
.mesh-route-stop-name {
  display: inline-block;
  max-width: 100%;
  overflow-wrap: anywhere;
}
</style>
