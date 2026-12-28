<template>
  <div
    class="mesh-panel-resizer"
    role="separator"
    aria-orientation="horizontal"
    :aria-label="label"
    tabindex="0"
    :aria-valuenow="size"
    :aria-valuemin="smallest"
    :aria-valuemax="largest"
    @pointerdown="startDragging"
    @pointermove="drag"
    @lostpointercapture="dragStart = null"
    @keydown="onKeydown"
  />
</template>

<script setup lang="ts">
/** A panel's top edge over the map: drag it, or use the arrow keys, Home and End, to change the panel's height. */
import { ref } from 'vue'

const KEY_STEP_PX = 30

const props = defineProps<{
  /** What it changes, for screen readers. */
  label: string
  /** The panel's height, and its least and greatest (px). */
  size: number
  smallest: number
  largest: number
}>()
const emit = defineEmits<{
  /** The height asked for (px), within the least and the greatest. */
  resize: [size: number]
}>()

const dragStart = ref<{ pointerAt: number; size: number } | null>(null)

function ask(size: number): void {
  emit('resize', Math.round(Math.min(props.largest, Math.max(props.smallest, size))))
}

function startDragging(event: PointerEvent): void {
  if (event.button !== 0) return
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
  dragStart.value = { pointerAt: event.clientY, size: props.size }
}

function drag(event: PointerEvent): void {
  if (dragStart.value === null) return
  // Up is away from the panel, which makes it larger.
  ask(dragStart.value.size + dragStart.value.pointerAt - event.clientY)
}

function onKeydown(event: KeyboardEvent): void {
  const sizes: Record<string, number> = {
    ArrowUp: props.size + KEY_STEP_PX,
    ArrowDown: props.size - KEY_STEP_PX,
    Home: props.smallest,
    End: props.largest,
  }
  const size = sizes[event.key]
  if (size === undefined) return
  event.preventDefault()
  ask(size)
}
</script>

<style scoped>
/* Mostly over the map, so it doesn't take the clicks of what is beside it. */
.mesh-panel-resizer {
  --resizer-reach: 14px;
  --resizer-grip-length: 44px;

  position: absolute;
  z-index: 1;
  inset: calc(-1 * var(--resizer-reach)) 0 auto;
  display: grid;
  place-items: end center;
  box-sizing: border-box;
  height: calc(var(--resizer-reach) + 4px);
  padding-bottom: 2px;
  cursor: ns-resize;
  touch-action: none;
}

@media (pointer: coarse) {
  .mesh-panel-resizer {
    --resizer-reach: 22px;
  }
}

.mesh-panel-resizer::after {
  content: '';
  width: var(--resizer-grip-length);
  height: 3px;
  background: var(--mesh-muted-ink, rgb(255 255 255 / 70%));
}

.mesh-panel-resizer:is(:hover, :focus-visible) {
  --resizer-grip-length: 88px;
}

.mesh-panel-resizer:is(:hover, :focus-visible)::after {
  background: var(--mesh-focus-bg, #ffffff);
}

/* The wide accent grip shows the focus. */
.mesh-panel-resizer:focus-visible {
  outline: none !important;
}
</style>
