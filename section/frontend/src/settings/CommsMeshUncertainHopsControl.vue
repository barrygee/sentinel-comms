<script setup lang="ts">
/** Settings-panel control for whether COMMS › MESHCORE draws uncertain hops on the map. */
import { useCommsStore } from '../stores/comms'
import MeshShownToggle from './MeshShownToggle.vue'

const commsStore = useCommsStore()
const emit = defineEmits<{ stage: [fn: () => Promise<unknown> | void] }>()
</script>

<template>
  <MeshShownToggle
    accessible-name="Uncertain hops"
    setting-key="meshUncertainHopsShown"
    :read-from-store="() => commsStore.meshUncertainHopsShown"
    :mirror-to-store="commsStore.setMeshUncertainHopsShown"
    @stage="emit('stage', $event)"
  />
</template>
