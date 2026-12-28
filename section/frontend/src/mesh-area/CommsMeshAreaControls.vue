<template>
  <div class="comms-mesh-area-controls theme-dark" role="group" aria-label="Zoomed area window">
    <BaseIconButton
      class="comms-mesh-area-controls-button"
      tooltip-side="left"
      tooltip="CLOSE"
      accessible-name="Close the zoomed area"
      @click="emit('close')"
    >
      <CloseIcon :size="13" />
    </BaseIconButton>
    <BaseIconButton
      v-if="canPin"
      ref="pinButton"
      class="comms-mesh-area-controls-button"
      tooltip-side="left"
      :tooltip="isPinned ? 'UNPIN' : 'PIN TO LEFT PANEL'"
      :accessible-name="
        isPinned
          ? 'Unpin the zoomed area from the left panel'
          : 'Pin the zoomed area to the left panel'
      "
      @click="emit('togglePin')"
    >
      <PinIcon :size="15" :is-crossed-out="isPinned" />
    </BaseIconButton>
    <BaseIconButton
      v-if="!isPinned"
      class="comms-mesh-area-controls-button comms-mesh-area-controls-mover"
      tooltip-side="left"
      tooltip="DRAG TO MOVE"
      accessible-name="Move the zoomed area with the arrow keys"
      v-on="moveHandle"
    >
      <span class="comms-mesh-area-controls-grip" aria-hidden="true" />
    </BaseIconButton>
  </div>
</template>

<script setup lang="ts">
/** The zoomed-in map's own buttons, over the top right of it: close, pin and move. */
import { nextTick, ref, watch, type ComponentPublicInstance } from 'vue'
import BaseIconButton from '@sentinel/ui/base/BaseIconButton.vue'
import CloseIcon from '@sentinel/ui/icons/CloseIcon.vue'
import PinIcon from '@sentinel/ui/icons/PinIcon.vue'
import type { FloatingHandle } from './useFloatingWindow'

const props = defineProps<{
  isPinned: boolean
  /** Whether there is a sidebar to pin it in. */
  canPin: boolean
  /** Moves the window. */
  moveHandle: FloatingHandle
}>()
const emit = defineEmits<{ close: []; togglePin: [] }>()

const pinButton = ref<ComponentPublicInstance | null>(null)
// Pinning moves the window elsewhere in the page, which drops the keyboard's place in it.
watch(
  () => props.isPinned,
  async () => {
    await nextTick()
    ;(pinButton.value?.$el as HTMLElement | undefined)?.focus({ preventScroll: true })
  },
)
</script>

<style scoped>
/* Drawn as the zoom buttons below them are (BaseZoomButtons). */
.comms-mesh-area-controls {
  display: flex;
  flex-direction: column;
  gap: 2px;
  width: 30px;
}

.comms-mesh-area-controls-button {
  --ba-rail-height: 30px;
  --ba-rail-bg: var(--map-bar-bg);
  --ba-rail-hover-bg:
    linear-gradient(rgba(var(--rail-ink-rgb), 0.08), rgba(var(--rail-ink-rgb), 0.08)),
    var(--map-bar-bg);
}

.comms-mesh-area-controls-mover {
  cursor: move;
  touch-action: none;
}

.comms-mesh-area-controls-grip {
  width: 10px;
  height: 15px;
  background: radial-gradient(circle, currentcolor 1px, transparent 1.4px) 0 0 / 5px 5px;
}
</style>
