<template>
  <div
    class="mesh-panel-resizer"
    role="separator"
    aria-orientation="horizontal"
    aria-label="Panel height"
    tabindex="0"
    :aria-valuenow="height"
    :aria-valuemin="smallest"
    :aria-valuemax="largest"
    @pointerdown="startDragging"
    @pointermove="drag"
    @lostpointercapture="dragStart = null"
    @keydown="onKeydown"
  />
</template>

<script setup lang="ts">
/** The panel's top edge: drag it, or use the arrow keys, Home and End, to make the panel taller or shorter. */
import { ref } from 'vue'

const KEY_STEP_PX = 30

const props = defineProps<{
  /** The panel's height, and its least and greatest (px). */
  height: number
  smallest: number
  largest: number
}>()
const emit = defineEmits<{
  /** The height asked for (px), within the least and the greatest. */
  resize: [height: number]
}>()

const dragStart = ref<{ pointerY: number; height: number } | null>(null)

function ask(height: number): void {
  emit('resize', Math.round(Math.min(props.largest, Math.max(props.smallest, height))))
}

function startDragging(event: PointerEvent): void {
  if (event.button !== 0) return
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
  dragStart.value = { pointerY: event.clientY, height: props.height }
}

function drag(event: PointerEvent): void {
  if (dragStart.value === null) return
  ask(dragStart.value.height + dragStart.value.pointerY - event.clientY)
}

function onKeydown(event: KeyboardEvent): void {
  const heights: Record<string, number> = {
    ArrowUp: props.height + KEY_STEP_PX,
    ArrowDown: props.height - KEY_STEP_PX,
    Home: props.smallest,
    End: props.largest,
  }
  const height = heights[event.key]
  if (height === undefined) return
  event.preventDefault()
  ask(height)
}
</script>

<style scoped>
/* Half over the map, so it doesn't take the tabs' clicks. */
.mesh-panel-resizer {
  position: absolute;
  z-index: 1;
  inset: -14px 0 auto;
  display: grid;
  place-items: end center;
  height: 18px;
  padding-bottom: 2px;
  box-sizing: border-box;
  cursor: ns-resize;
  touch-action: none;
}

@media (pointer: coarse) {
  .mesh-panel-resizer {
    inset-block-start: -22px;
    height: 26px;
  }
}

.mesh-panel-resizer::after {
  content: '';
  width: 44px;
  height: 3px;
  background: var(--mesh-muted-ink, rgb(255 255 255 / 70%));
}

.mesh-panel-resizer:hover::after,
.mesh-panel-resizer:focus-visible::after {
  width: 88px;
  background: var(--mesh-focus-bg, #ffffff);
}

/* The wide accent grip shows the focus. */
.mesh-panel-resizer:focus-visible {
  outline: none !important;
}
</style>
