import type { Ref } from 'vue'
import {
  fitInRoom,
  resizedBox,
  type FloatingBox,
  type FloatingRoom,
  type ResizedSides,
} from './floatingBox'

const KEY_STEP_PX = 20

/** How far each arrow key goes, across and down. */
export const ARROW_STEPS: Readonly<Record<string, readonly [number, number]>> = {
  ArrowLeft: [-KEY_STEP_PX, 0],
  ArrowRight: [KEY_STEP_PX, 0],
  ArrowUp: [0, -KEY_STEP_PX],
  ArrowDown: [0, KEY_STEP_PX],
}

/** Listeners for an element a window is dragged by: `v-on` them all. */
export interface FloatingHandle {
  pointerdown: (event: PointerEvent) => void
  pointermove: (event: PointerEvent) => void
  lostpointercapture: () => void
}

/** Move and resize a window within its room, by dragging or with the arrow keys. */
export function useFloatingWindow(
  box: Ref<FloatingBox>,
  room: Ref<FloatingRoom>,
): {
  moveHandle: FloatingHandle
  /** What drags these sides of the window. */
  resizeHandle: (sides: ResizedSides) => FloatingHandle
  /** The arrow keys move the window, and with Shift its bottom right corner. */
  onArrowKey: (event: KeyboardEvent) => void
} {
  type BoxChange = (from: FloatingBox, across: number, down: number) => FloatingBox

  const moved: BoxChange = (from, across, down) =>
    fitInRoom({ ...from, left: from.left + across, top: from.top + down }, room.value)
  const resizedBy =
    (sides: ResizedSides): BoxChange =>
    (from, across, down) =>
      resizedBox(from, sides, { across, down }, room.value)

  function handleFor(changed: BoxChange): FloatingHandle {
    let start: { x: number; y: number; box: FloatingBox } | null = null
    return {
      pointerdown(event) {
        if (event.button !== 0) return
        ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
        start = { x: event.clientX, y: event.clientY, box: box.value }
      },
      pointermove(event) {
        if (!start) return
        box.value = changed(start.box, event.clientX - start.x, event.clientY - start.y)
      },
      lostpointercapture() {
        start = null
      },
    }
  }

  return {
    moveHandle: handleFor(moved),
    resizeHandle: (sides) => handleFor(resizedBy(sides)),
    onArrowKey(event) {
      const step = ARROW_STEPS[event.key]
      if (!step) return
      event.preventDefault()
      const changed = event.shiftKey ? resizedBy({ across: 1, down: 1 }) : moved
      box.value = changed(box.value, ...step)
    },
  }
}
