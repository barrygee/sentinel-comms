<script setup lang="ts">
/** An on/off switch for whether COMMS › MESHCORE draws something, with no caption beside it: the setting's title says what it is. */
import BaseToggleSetting from '@sentinel/shell-api/settings/BaseToggleSetting.vue'
import { useCommsStore } from '../stores/comms'

defineProps<{
  /** What the switch is called to assistive technology. */
  accessibleName: string
  settingKey: string
  readFromStore: () => boolean
  mirrorToStore: (isShown: boolean) => void
}>()
const emit = defineEmits<{ stage: [fn: () => Promise<unknown> | void] }>()

const commsStore = useCommsStore()
</script>

<template>
  <BaseToggleSetting
    class="mesh-shown-toggle"
    label=""
    :accessible-name="accessibleName"
    namespace="comms"
    :setting-key="settingKey"
    :hydrate-from-db="commsStore.hydrateDefaultLayers"
    :read-from-store="readFromStore"
    :mirror-to-store="mirrorToStore"
    defer-mirror
    @stage="emit('stage', $event)"
  />
</template>

<style scoped>
/* The shared row leaves a gap for its caption even when that is empty. */
.mesh-shown-toggle :deep(.toggle-setting-label) {
  display: none;
}
</style>
