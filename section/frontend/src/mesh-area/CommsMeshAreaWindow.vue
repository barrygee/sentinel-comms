<template>
  <section
    ref="windowElement"
    class="comms-mesh-area-window comms-mesh-theme"
    :class="{ 'comms-mesh-area-window--faded': isFaded }"
    aria-label="Zoomed area"
    :aria-describedby="keysHintId"
    tabindex="0"
    :style="{
      left: `${box.left}px`,
      top: `${box.top}px`,
      width: `${box.width}px`,
      height: `${box.height}px`,
      padding: `${FRAME_WIDTH_PX}px`,
    }"
    @pointerdown.self="moveHandle.pointerdown"
    @pointermove="moveHandle.pointermove"
    @lostpointercapture="moveHandle.lostpointercapture"
    @keydown.self="onArrowKey"
  >
    <span :id="keysHintId" hidden>Arrow keys move it. With Shift, they resize it.</span>
    <slot />
    <CommsMeshAreaControls
      class="comms-mesh-area-window-controls"
      :is-outline-shown="isOutlineShown"
      @close="emit('close')"
      @toggle-outline="emit('toggleOutline')"
    />
    <CommsMeshAreaResizeHandles :resize-handle="resizeHandle" />
  </section>
</template>

<script setup lang="ts">
/** The plain black frame a zoomed-in map is in: dragged by the frame, and resized by any side or corner. */
import { ref, toRef, useId } from 'vue'
import CommsMeshAreaControls from './CommsMeshAreaControls.vue'
import CommsMeshAreaResizeHandles from './CommsMeshAreaResizeHandles.vue'
import { FRAME_WIDTH_PX, type FloatingBox, type FloatingRoom } from './floatingBox'
import { useFloatingWindow } from './useFloatingWindow'

const props = defineProps<{
  /** The space it can be moved in. */
  room: FloatingRoom
  /** Whether the main map outlines what is in it. */
  isOutlineShown: boolean
  /** Whether it is out of the way, as while a new area is drawn. */
  isFaded: boolean
}>()
const emit = defineEmits<{ close: []; toggleOutline: [] }>()
const box = defineModel<FloatingBox>('box', { required: true })

const { moveHandle, resizeHandle, onArrowKey } = useFloatingWindow(box, toRef(props, 'room'))

const keysHintId = useId()
const windowElement = ref<HTMLElement | null>(null)
defineExpose({ focus: (): void => windowElement.value?.focus({ preventScroll: true }) })
</script>

<style scoped>
.comms-mesh-area-window {
  /* Under its own two buttons. */
  --mesh-area-zoom-top: 72px;

  display: grid;
  /* No larger than the frame, or a map made smaller would stick out of it. */
  grid-template: minmax(0, 1fr) / minmax(0, 1fr);
  position: fixed;
  box-sizing: border-box;
  background: #000;
  box-shadow: 0 6px 24px rgb(0 0 0 / 45%);
  color: var(--mesh-ink);
  cursor: move;
  pointer-events: auto;
  touch-action: none;
  /* On a layer of its own: without it, Chromium leaves part of the main map unpainted below it. */
  will-change: transform;
}

/* Out of the way of a new area, which may be under it. */
.comms-mesh-area-window--faded {
  opacity: 0.35;
  pointer-events: none;
}

.comms-mesh-area-window:focus {
  outline: none !important;
}

/* The frame is what the arrow keys move. */
.comms-mesh-area-window:focus-visible {
  background: var(--mesh-focus-bg);
}

.comms-mesh-area-window-controls {
  position: absolute;
  z-index: 2;
  top: 16px;
  right: 16px;
}
</style>
