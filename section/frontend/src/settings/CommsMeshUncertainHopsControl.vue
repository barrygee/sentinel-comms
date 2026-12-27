<script setup lang="ts">
/** Settings-panel control for whether COMMS › MESH draws uncertain hops on the map. */
import BaseToggleSetting from '@sentinel/shell-api/settings/BaseToggleSetting.vue'
import { useCommsStore } from '../stores/comms'

const commsStore = useCommsStore()
const emit = defineEmits<{ stage: [fn: () => Promise<unknown> | void] }>()
</script>

<template>
  <BaseToggleSetting
    label="SHOW"
    accessible-name="Uncertain hops"
    namespace="comms"
    setting-key="meshUncertainHopsShown"
    :hydrate-from-db="commsStore.hydrateDefaultLayers"
    :read-from-store="() => commsStore.meshUncertainHopsShown"
    :mirror-to-store="commsStore.setMeshUncertainHopsShown"
    defer-mirror
    @stage="emit('stage', $event)"
  />
</template>
