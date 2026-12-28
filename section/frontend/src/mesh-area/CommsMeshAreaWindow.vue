<template>
  <section
    ref="windowElement"
    class="comms-mesh-area-window comms-mesh-theme"
    :class="[`comms-mesh-area-window--${placement}`, { 'comms-mesh-area-window--faded': isFaded }]"
    aria-label="Zoomed area"
    tabindex="-1"
    :style="[
      { '--mesh-area-zoom-top': zoomButtonsTop },
      placement === 'floating' && {
        left: `${box.left}px`,
        top: `${box.top}px`,
        width: `${box.width}px`,
        height: `${box.height}px`,
        padding: `${FRAME_WIDTH_PX}px`,
      },
    ]"
    @pointerdown.self="moveHandle.pointerdown"
    @pointermove="moveHandle.pointermove"
    @lostpointercapture="moveHandle.lostpointercapture"
  >
    <slot />
    <CommsMeshAreaControls
      class="comms-mesh-area-window-controls"
      :is-pinned="placement === 'pinned'"
      :can-pin="canPin"
      :move-handle="moveHandle"
      @close="emit('close')"
      @toggle-pin="emit('togglePin')"
    />
    <button
      v-if="placement === 'floating'"
      type="button"
      class="comms-mesh-area-window-resizer"
      aria-label="Resize the zoomed area with the arrow keys"
      v-on="resizeHandle"
    />
  </section>
</template>

<script setup lang="ts">
/**
 * The plain black frame a zoomed-in map is in: moved by its edge and resized by its corner, or
 * pinned in the sidebar with no frame.
 */
import { computed, ref, toRef } from 'vue'
import CommsMeshAreaControls from './CommsMeshAreaControls.vue'
import { FRAME_WIDTH_PX, type FloatingBox, type FloatingRoom } from './floatingBox'
import type { MeshAreaPlacement } from './meshAreaPlacement'
import { useFloatingWindow } from './useFloatingWindow'

const props = defineProps<{
  /** The space it can be moved in. */
  room: FloatingRoom
  placement: MeshAreaPlacement
  /** Whether there is a sidebar to pin it in. */
  canPin: boolean
  /** Whether it is out of the way, as while a new area is drawn. */
  isFaded: boolean
}>()
const emit = defineEmits<{ close: []; togglePin: [] }>()
const box = defineModel<FloatingBox>('box', { required: true })

const { moveHandle, resizeHandle } = useFloatingWindow(box, toRef(props, 'room'))

/** Each of the window's own buttons, with the gap after it. */
const BUTTON_STEP_PX = 32
const zoomButtonsTop = computed(() => {
  const buttonCount = 1 + Number(props.canPin) + Number(props.placement === 'floating')
  return `${8 + buttonCount * BUTTON_STEP_PX}px`
})

const windowElement = ref<HTMLElement | null>(null)
defineExpose({ focus: (): void => windowElement.value?.focus({ preventScroll: true }) })
</script>

<style scoped>
.comms-mesh-area-window {
  display: grid;
  position: relative;
  box-sizing: border-box;
  overflow: hidden;
  background: #000;
  color: var(--mesh-ink);
  pointer-events: auto;
}

/* Anywhere on the page, so over the nav, the rails and the footer. */
.comms-mesh-area-window--floating {
  position: fixed;
  z-index: 10001;
  cursor: move;
  touch-action: none;
  box-shadow: 0 6px 24px rgb(0 0 0 / 45%);
}

/* All of the pane, or the top half with a chat open below. */
.comms-mesh-area-window--pinned {
  flex: 1 1 0;
  order: -1;
  min-height: 0;
}

/* Out of the way of a new area, which may be under it. */
.comms-mesh-area-window--faded {
  opacity: 0.35;
  pointer-events: none;
}

/* The sidebar is over all of the map here, and what it shows is wanted first. */
@media (max-width: 768px) {
  body[data-sidebar-open] .comms-mesh-area-window--floating {
    visibility: hidden;
  }
}

.comms-mesh-area-window:focus {
  outline: none !important;
}

.comms-mesh-area-window-controls {
  position: absolute;
  z-index: 2;
  top: 14px;
  right: 14px;
}

.comms-mesh-area-window--pinned .comms-mesh-area-window-controls {
  top: 8px;
  right: 8px;
}

.comms-mesh-area-window-resizer {
  position: absolute;
  z-index: 3;
  right: 0;
  bottom: 0;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  background: #000;
  color: rgb(255 255 255 / 70%);
  /* The corner's own triangle, with its grip lines. */
  clip-path: polygon(100% 0, 100% 100%, 0 100%);
  cursor: nwse-resize;
  touch-action: none;
}

.comms-mesh-area-window-resizer::after {
  content: '';
  position: absolute;
  inset: 0;
  background: repeating-linear-gradient(135deg, transparent 0 3px, currentcolor 3px 4px);
  opacity: 0.6;
}

.comms-mesh-area-window-resizer:hover {
  color: #fff;
}

.comms-mesh-area-window-resizer:focus-visible {
  outline: none !important;
  background: var(--mesh-focus-bg);
  color: var(--mesh-focus-ink);
}
</style>
