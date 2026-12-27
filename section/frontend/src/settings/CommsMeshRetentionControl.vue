<template>
  <MeshPeriodSetting
    setting-key="meshRetentionMinutes"
    accessible-name="How long mesh history is kept"
    :stored-minutes="commsStore.meshRetentionMinutes"
    :mirror-to-store="commsStore.setMeshRetentionMinutes"
    @stage="emit('stage', $event)"
    @commit="emit('commit')"
  />
</template>

<script setup lang="ts">
/**
 * Settings-panel control for how long mesh traffic is kept, and so how far back the log goes: the
 * packets, the links they show and the messages. The backend enforces it.
 */
import { useCommsStore } from '../stores/comms'
import MeshPeriodSetting from './MeshPeriodSetting.vue'

const commsStore = useCommsStore()
const emit = defineEmits<{
  stage: [fn: () => Promise<unknown> | void]
  commit: []
}>()
</script>
