<template>
  <div class="comms-mesh-area-corners" role="group" aria-label="Area on the main map">
    <span :id="keysHintId" hidden>Arrow keys resize the area.</span>
    <button
      v-for="{ name, label, sides, listeners } in corners"
      :key="name"
      type="button"
      class="comms-mesh-area-corner"
      :class="{ 'comms-mesh-area-corner--shown': isPointerOver || isDragging }"
      :style="{
        left: `${outline.left - room.left + (sides.across === 1 ? outline.width : 0)}px`,
        top: `${outline.top - room.top + (sides.down === 1 ? outline.height : 0)}px`,
        cursor: `${name}-resize`,
      }"
      :aria-label="label"
      :aria-describedby="keysHintId"
      v-on="listeners"
      @keydown="onArrowKey($event, sides)"
    />
  </div>
</template>

<script setup lang="ts">
/**
 * The corners of the area outlined on the main map, which resize it. They show as dots while the
 * pointer is over the area, and to the keyboard.
 */
import { ref, useId } from 'vue'
import { useDocumentEvent } from '@sentinel/ui/composables/useDocumentEvent'
import {
  resizedBox,
  type FloatingBox,
  type FloatingRoom,
  type ResizedSides,
  type SmallestSize,
} from './floatingBox'
import { ARROW_STEPS, type FloatingHandle } from './useFloatingWindow'

/** Room for all four dots to be told apart. */
const SMALLEST_AREA: SmallestSize = { width: 32, height: 32 }
/** How far outside the area its dots still show, as they reach that far themselves. */
const REACH_PX = 14

const props = defineProps<{
  /** Where the area is on the page. */
  outline: FloatingBox
  /** The part of the page the main map can be seen in. */
  room: FloatingRoom
}>()
const emit = defineEmits<{
  /** Where the area is now wanted, as a corner is moved. */
  resize: [outline: FloatingBox]
  /** The corner was let go. */
  resized: []
}>()

const keysHintId = useId()
const isPointerOver = ref(false)
const isDragging = ref(false)

/** Over the area itself, rather than over a window or panel that covers it. */
function isOverArea({ clientX, clientY, target }: PointerEvent): boolean {
  const { left, top, width, height } = props.outline
  return (
    clientX >= left - REACH_PX &&
    clientX <= left + width + REACH_PX &&
    clientY >= top - REACH_PX &&
    clientY <= top + height + REACH_PX &&
    target instanceof Element &&
    target.closest('.comms-mesh-area-window') === null &&
    target.closest('.map-container, .comms-mesh-area-corners') !== null
  )
}
useDocumentEvent('pointermove', (event) => {
  isPointerOver.value = isOverArea(event)
})

function moveCorner(from: FloatingBox, sides: ResizedSides, across: number, down: number): void {
  emit('resize', resizedBox(from, sides, { across, down }, props.room, SMALLEST_AREA))
}

function listenersFor(sides: ResizedSides): FloatingHandle {
  let start: { x: number; y: number; outline: FloatingBox } | null = null
  return {
    pointerdown(event) {
      if (event.button !== 0) return
      ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
      start = { x: event.clientX, y: event.clientY, outline: props.outline }
    },
    pointermove(event) {
      if (!start) return
      isDragging.value = true
      moveCorner(start.outline, sides, event.clientX - start.x, event.clientY - start.y)
    },
    lostpointercapture() {
      start = null
      if (isDragging.value) emit('resized')
      isDragging.value = false
    },
  }
}

function onArrowKey(event: KeyboardEvent, sides: ResizedSides): void {
  const step = ARROW_STEPS[event.key]
  if (!step) return
  event.preventDefault()
  moveCorner(props.outline, sides, ...step)
  emit('resized')
}

const CORNERS: Readonly<Record<string, { label: string; sides: ResizedSides }>> = {
  nw: { label: 'Top left corner', sides: { across: -1, down: -1 } },
  ne: { label: 'Top right corner', sides: { across: 1, down: -1 } },
  se: { label: 'Bottom right corner', sides: { across: 1, down: 1 } },
  sw: { label: 'Bottom left corner', sides: { across: -1, down: 1 } },
}
const corners = Object.entries(CORNERS).map(([name, { label, sides }]) => ({
  name,
  label,
  sides,
  listeners: listenersFor(sides),
}))
</script>

<style scoped>
/* A corner under a menu round the map is out of sight with the rest of the area. */
.comms-mesh-area-corners {
  position: absolute;
  inset: 0;
  overflow: clip;
}

/* Larger than the dot in it, to be easy to take hold of. */
.comms-mesh-area-corner {
  display: grid;
  position: absolute;
  place-items: center;
  width: 28px;
  height: 28px;
  margin: -14px 0 0 -14px;
  padding: 0;
  border: 0;
  background: none;
  pointer-events: auto;
  touch-action: none;
}

.comms-mesh-area-corner::before {
  content: '';
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 0 0 2px #000;
  opacity: 0;
}

.comms-mesh-area-corner--shown::before,
.comms-mesh-area-corner:focus-visible::before {
  opacity: 1;
}

.comms-mesh-area-corner:focus {
  outline: none !important;
}

.comms-mesh-area-corner:focus-visible::before {
  width: 12px;
  height: 12px;
  background: var(--mesh-focus-bg);
}

/* Nothing hovers here. */
@media (hover: none) {
  .comms-mesh-area-corner::before {
    opacity: 1;
  }
}
</style>
