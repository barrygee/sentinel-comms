<template>
  <div class="mesh-map-key" @keydown.esc="close">
    <MeshPanelButton
      ref="button"
      class="mesh-map-key-button"
      label="Key"
      :aria-expanded="isOpen"
      :aria-controls="isOpen ? contentsId : undefined"
      @click="toggle"
    >
      <CloseIcon v-if="isOpen" :size="14" />
      <KeyIcon v-else :size="21" />
    </MeshPanelButton>
    <MeshInformation
      v-if="isOpen"
      :id="contentsId"
      class="mesh-map-key-contents"
      :status="status"
      :ground="ground"
    />
  </div>
</template>

<script setup lang="ts">
/**
 * A button on the map that opens the key to its symbols, floating over it. It stays open while the
 * map is used, as a key is read against the map. The host's element around it says where it goes.
 */
import { ref, useId } from 'vue'
import { useDisclosure } from '@sentinel/ui/composables/useDisclosure'
import CloseIcon from '@sentinel/ui/icons/CloseIcon.vue'
import KeyIcon from '@sentinel/ui/icons/KeyIcon.vue'
import type { MeshStatus } from '../api/meshTypes'
import type { MeshGround } from '../map/meshPalette'
import MeshPanelButton from '../panel/MeshPanelButton.vue'
import MeshInformation from './MeshInformation.vue'

defineProps<{
  /** The sources' status, or null before the first read. */
  status: MeshStatus | null
  /** The basemap on screen. */
  ground: MeshGround
}>()

const { open: isOpen, toggle } = useDisclosure()
const contentsId = useId()
const button = ref<InstanceType<typeof MeshPanelButton> | null>(null)

/** Close it, from its button or from what it opened, with the keyboard back on the button that opened it. */
function close(): void {
  if (!isOpen.value) return
  isOpen.value = false
  button.value?.focus()
}
</script>

<style scoped>
.mesh-map-key {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  min-height: 0;
  color: var(--mesh-ink, #ffffff);
}

.mesh-map-key-button,
.mesh-map-key-contents {
  /* A host's panel colour may let a little of the map through, which text can't do with. */
  background:
    linear-gradient(var(--mesh-panel-bg, #1b1d20), var(--mesh-panel-bg, #1b1d20)),
    var(--mesh-header-bg, #141517);
}

/* The size of the app's side menu buttons, which it is beside. */
.mesh-map-key-button {
  height: 40px;
  color: var(--mesh-ink, #ffffff);
}

.mesh-map-key-contents {
  flex: 0 1 auto;
  box-sizing: border-box;
  width: 340px;
  max-width: 100%;
}
</style>
