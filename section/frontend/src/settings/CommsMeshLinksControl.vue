<script setup lang="ts">
/** Settings-panel control for whether COMMS › MESH draws the links between nodes on the map. */
import BaseToggleSetting from '@sentinel/shell-api/settings/BaseToggleSetting.vue'
import { useCommsStore } from '../stores/comms'

const commsStore = useCommsStore()
const emit = defineEmits<{ stage: [fn: () => Promise<unknown> | void] }>()
</script>

<template>
  <BaseToggleSetting
    label="SHOW"
    accessible-name="Mesh links"
    namespace="comms"
    setting-key="meshLinksShown"
    :hydrate-from-db="commsStore.hydrateDefaultLayers"
    :read-from-store="() => commsStore.meshLinksShown"
    :mirror-to-store="commsStore.setMeshLinksShown"
    defer-mirror
    @stage="emit('stage', $event)"
  />
</template>
