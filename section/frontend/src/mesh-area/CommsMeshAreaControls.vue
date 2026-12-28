<template>
  <div class="comms-mesh-area-controls theme-dark" role="group" aria-label="Zoomed area window">
    <BaseIconButton
      class="comms-mesh-area-controls-button comms-mesh-area-controls-close"
      tooltip-side="left"
      tooltip="CLOSE"
      accessible-name="Close the zoomed area"
      @click="emit('close')"
    >
      <CloseIcon />
    </BaseIconButton>
    <BaseIconButton
      class="comms-mesh-area-controls-button comms-mesh-area-controls-outline"
      tooltip-side="left"
      :tooltip="isOutlineShown ? 'HIDE OUTLINE ON MAIN MAP' : 'SHOW OUTLINE ON MAIN MAP'"
      accessible-name="Outline on the main map"
      :active="isOutlineShown"
      :aria-pressed="isOutlineShown"
      @click="emit('toggleOutline')"
    >
      <svg viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <rect
          x="1.5"
          y="3"
          width="13"
          height="10"
          stroke="currentColor"
          stroke-width="1.3"
          stroke-dasharray="2.6 2"
        />
      </svg>
    </BaseIconButton>
  </div>
</template>

<script setup lang="ts">
/** The zoomed-in map's own buttons, over the top right of it: close, and outline it on the main map. */
import BaseIconButton from '@sentinel/ui/base/BaseIconButton.vue'
import CloseIcon from '@sentinel/ui/icons/CloseIcon.vue'

defineProps<{
  /** Whether the main map outlines the area. */
  isOutlineShown: boolean
}>()
const emit = defineEmits<{ close: []; toggleOutline: [] }>()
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

/* No heavier than the zoom buttons' + and −, where a rail's icons are 19px. */
.comms-mesh-area-controls .comms-mesh-area-controls-close :deep(svg) {
  height: 11px;
}

.comms-mesh-area-controls .comms-mesh-area-controls-close :deep(line) {
  stroke-width: 1.1;
}

.comms-mesh-area-controls .comms-mesh-area-controls-outline :deep(svg) {
  height: 14px;
}
</style>
