<template>
  <div
    class="mesh-panel-resizer"
    :class="`mesh-panel-resizer--${edge}`"
    role="separator"
    :aria-orientation="edge === 'top' ? 'horizontal' : 'vertical'"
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
/** A panel's edge over the map: drag it, or use the arrow keys, Home and End, to change the panel's size. */
import { ref } from 'vue'

const KEY_STEP_PX = 30

const props = defineProps<{
  /** The edge it is: the top one changes the panel's height, the left one its width. */
  edge: 'top' | 'left'
  /** What it changes, for screen readers. */
  label: string
  /** The panel's size, and its least and greatest (px). */
  size: number
  smallest: number
  largest: number
}>()
const emit = defineEmits<{
  /** The size asked for (px), within the least and the greatest. */
  resize: [size: number]
}>()

const dragStart = ref<{ pointerAt: number; size: number } | null>(null)

/** Where the pointer is along the way the edge moves. */
function pointerAlong(event: PointerEvent): number {
  return props.edge === 'top' ? event.clientY : event.clientX
}

function ask(size: number): void {
  emit('resize', Math.round(Math.min(props.largest, Math.max(props.smallest, size))))
}

function startDragging(event: PointerEvent): void {
  if (event.button !== 0) return
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
  dragStart.value = { pointerAt: pointerAlong(event), size: props.size }
}

function drag(event: PointerEvent): void {
  if (dragStart.value === null) return
  // Up and left are both away from the panel, which makes it larger.
  ask(dragStart.value.size + dragStart.value.pointerAt - pointerAlong(event))
}

function onKeydown(event: KeyboardEvent): void {
  const [growKey, shrinkKey] =
    props.edge === 'top' ? ['ArrowUp', 'ArrowDown'] : ['ArrowLeft', 'ArrowRight']
  const sizes: Record<string, number> = {
    [growKey!]: props.size + KEY_STEP_PX,
    [shrinkKey!]: props.size - KEY_STEP_PX,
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
  display: grid;
  box-sizing: border-box;
  touch-action: none;
}

.mesh-panel-resizer--top {
  inset: calc(-1 * var(--resizer-reach)) 0 auto;
  place-items: end center;
  height: calc(var(--resizer-reach) + 4px);
  padding-bottom: 2px;
  cursor: ns-resize;
}

.mesh-panel-resizer--left {
  inset: 0 auto 0 calc(-1 * var(--resizer-reach));
  place-items: center end;
  width: calc(var(--resizer-reach) + 4px);
  padding-right: 2px;
  cursor: ew-resize;
}

@media (pointer: coarse) {
  .mesh-panel-resizer {
    --resizer-reach: 22px;
  }
}

.mesh-panel-resizer::after {
  content: '';
  background: var(--mesh-muted-ink, rgb(255 255 255 / 70%));
}

.mesh-panel-resizer--top::after {
  width: var(--resizer-grip-length);
  height: 3px;
}

.mesh-panel-resizer--left::after {
  width: 3px;
  height: var(--resizer-grip-length);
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
