<template>
  <!-- For the pointer alone: the keyboard resizes the window from its frame. -->
  <span
    v-for="{ name, sides, listeners } in handles"
    :key="name"
    class="comms-mesh-area-resize-handle"
    :class="[
      `comms-mesh-area-resize-handle--across${sides.across}`,
      `comms-mesh-area-resize-handle--down${sides.down}`,
    ]"
    :style="{ cursor: `${name}-resize` }"
    :data-side="name"
    aria-hidden="true"
    v-on="listeners"
  />
</template>

<script setup lang="ts">
/** The strips along a floating window's sides, and the squares at its corners, that resize it. */
import type { ResizedSides } from './floatingBox'
import type { FloatingHandle } from './useFloatingWindow'

const props = defineProps<{
  /** What drags the sides given. */
  resizeHandle: (sides: ResizedSides) => FloatingHandle
}>()

/** Each by the compass point its cursor is named for. */
const SIDES: Readonly<Record<string, ResizedSides>> = {
  n: { across: 0, down: -1 },
  e: { across: 1, down: 0 },
  s: { across: 0, down: 1 },
  w: { across: -1, down: 0 },
  nw: { across: -1, down: -1 },
  ne: { across: 1, down: -1 },
  se: { across: 1, down: 1 },
  sw: { across: -1, down: 1 },
}
const handles = Object.entries(SIDES).map(([name, sides]) => ({
  name,
  sides,
  listeners: props.resizeHandle(sides),
}))
</script>

<style scoped>
/* Mostly outside the window, so that the frame itself is left to move it by. */
.comms-mesh-area-resize-handle {
  --reach: -7px;
  --side: 10px;
  --corner: 18px;

  position: absolute;
  z-index: 3;
  touch-action: none;
}

.comms-mesh-area-resize-handle--across0 {
  right: 0;
  left: 0;
  height: var(--side);
}

.comms-mesh-area-resize-handle--down0 {
  top: 0;
  bottom: 0;
  width: var(--side);
}

.comms-mesh-area-resize-handle--across-1 {
  left: var(--reach);
}

.comms-mesh-area-resize-handle--across1 {
  right: var(--reach);
}

.comms-mesh-area-resize-handle--down-1 {
  top: var(--reach);
}

.comms-mesh-area-resize-handle--down1 {
  bottom: var(--reach);
}

.comms-mesh-area-resize-handle:not(
  .comms-mesh-area-resize-handle--across0,
  .comms-mesh-area-resize-handle--down0
) {
  z-index: 4;
  width: var(--corner);
  height: var(--corner);
}
</style>
