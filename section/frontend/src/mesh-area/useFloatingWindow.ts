import type { Ref } from 'vue'
import { fitInRoom, type FloatingBox, type FloatingRoom } from './floatingBox'

const KEY_STEP_PX = 20

/** How far each arrow key goes, across and down. */
const ARROW_STEPS: Readonly<Record<string, readonly [number, number]>> = {
  ArrowLeft: [-KEY_STEP_PX, 0],
  ArrowRight: [KEY_STEP_PX, 0],
  ArrowUp: [0, -KEY_STEP_PX],
  ArrowDown: [0, KEY_STEP_PX],
}

/** Listeners for an element a window is moved or resized by: `v-on` them all. */
export interface FloatingHandle {
  pointerdown: (event: PointerEvent) => void
  pointermove: (event: PointerEvent) => void
  lostpointercapture: () => void
  keydown: (event: KeyboardEvent) => void
}

/** Move and resize a window within its room, by dragging or with the arrow keys. */
export function useFloatingWindow(
  box: Ref<FloatingBox>,
  room: Ref<FloatingRoom>,
): { moveHandle: FloatingHandle; resizeHandle: FloatingHandle } {
  function handleFor(
    changed: (from: FloatingBox, across: number, down: number) => FloatingBox,
  ): FloatingHandle {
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
      keydown(event) {
        const step = ARROW_STEPS[event.key]
        if (!step) return
        event.preventDefault()
        box.value = changed(box.value, ...step)
      },
    }
  }

  return {
    moveHandle: handleFor((from, across, down) =>
      fitInRoom({ ...from, left: from.left + across, top: from.top + down }, room.value),
    ),
    resizeHandle: handleFor((from, across, down) => {
      // Its top left stays put, so it grows no further than the room to its right and below.
      const { left, top } = from
      const { width, height } = fitInRoom(
        { left: 0, top: 0, width: from.width + across, height: from.height + down },
        { width: room.value.width - left, height: room.value.height - top },
      )
      return { left, top, width, height }
    }),
  }
}
