<script setup lang="ts">
/** Settings-panel control for whether COMMS › MESHCORE draws the links between nodes on the map. */
import { useCommsStore } from '../stores/comms'
import MeshShownToggle from './MeshShownToggle.vue'

const commsStore = useCommsStore()
const emit = defineEmits<{ stage: [fn: () => Promise<unknown> | void] }>()
</script>

<template>
  <MeshShownToggle
    accessible-name="Mesh links"
    setting-key="meshLinksShown"
    :read-from-store="() => commsStore.meshLinksShown"
    :mirror-to-store="commsStore.setMeshLinksShown"
    @stage="emit('stage', $event)"
  />
</template>
