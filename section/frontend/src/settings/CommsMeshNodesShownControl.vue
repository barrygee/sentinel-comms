<template>
  <MeshPeriodSetting
    setting-key="meshNodesShownMinutes"
    accessible-name="How long mesh nodes stay on the map"
    :stored-minutes="commsStore.meshNodesShownMinutes"
    :mirror-to-store="commsStore.setMeshNodesShownMinutes"
    @stage="emit('stage', $event)"
    @commit="emit('commit')"
  />
</template>

<script setup lang="ts">
/**
 * Settings-panel control for how long a repeater, companion or other mesh node stays on the map
 * after it was last heard. The node is only hidden: the node list keeps it, and it is back on the
 * map as soon as it is heard again.
 */
import { useCommsStore } from '../stores/comms'
import MeshPeriodSetting from './MeshPeriodSetting.vue'

const commsStore = useCommsStore()
const emit = defineEmits<{
  stage: [fn: () => Promise<unknown> | void]
  commit: []
}>()
</script>
