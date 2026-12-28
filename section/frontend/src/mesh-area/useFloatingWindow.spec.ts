import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import type { FloatingBox } from './floatingBox'
import { useFloatingWindow, type FloatingHandle } from './useFloatingWindow'

const OPENED: FloatingBox = { left: 100, top: 100, width: 300, height: 250 }

function openWindow() {
  const box = ref({ ...OPENED })
  const handles = useFloatingWindow(box, ref({ left: 0, top: 0, width: 1000, height: 600 }))
  return { box, ...handles }
}

function press(handle: FloatingHandle, button = 0) {
  const setPointerCapture = vi.fn()
  handle.pointerdown({
    button,
    pointerId: 7,
    clientX: 50,
    clientY: 50,
    currentTarget: { setPointerCapture },
  } as unknown as PointerEvent)
  return setPointerCapture
}
const drag = (handle: FloatingHandle, clientX: number, clientY: number) =>
  handle.pointermove({ clientX, clientY } as PointerEvent)
function pressKey(onArrowKey: (event: KeyboardEvent) => void, key: string, shiftKey = false) {
  const preventDefault = vi.fn()
  onArrowKey({ key, shiftKey, preventDefault } as unknown as KeyboardEvent)
  return preventDefault
}

describe('useFloatingWindow', () => {
  it('follows a drag from where it began, until it is let go', () => {
    const { box, moveHandle } = openWindow()
    drag(moveHandle, 90, 90)
    expect(box.value).toEqual(OPENED)
    expect(press(moveHandle)).toHaveBeenCalledExactlyOnceWith(7)
    drag(moveHandle, 60, 70)
    drag(moveHandle, 80, 40)
    const moved = { ...OPENED, left: 130, top: 90 }
    expect(box.value).toEqual(moved)
    moveHandle.lostpointercapture()
    drag(moveHandle, 200, 200)
    expect(box.value).toEqual(moved)
  })

  it('stops at the edges of its room', () => {
    const { box, moveHandle } = openWindow()
    press(moveHandle)
    drag(moveHandle, 5000, 5000)
    expect(box.value).toEqual({ ...OPENED, left: 700, top: 350 })
  })

  it('is dragged by the main button alone', () => {
    const { box, moveHandle } = openWindow()
    expect(press(moveHandle, 2)).not.toHaveBeenCalled()
    drag(moveHandle, 90, 90)
    expect(box.value).toEqual(OPENED)
  })

  it('is resized by the sides a handle is for, from where the drag began', () => {
    const { box, resizeHandle } = openWindow()
    const topLeft = resizeHandle({ across: -1, down: -1 })
    press(topLeft)
    drag(topLeft, 60, 40)
    drag(topLeft, 70, 60)
    expect(box.value).toEqual({ left: 120, top: 110, width: 280, height: 240 })
    topLeft.lostpointercapture()
    const right = resizeHandle({ across: 1, down: 0 })
    press(right)
    drag(right, 5000, 5000)
    expect(box.value).toEqual({ left: 120, top: 110, width: 880, height: 240 })
  })

  it.each([
    ['ArrowLeft', { left: 80 }, { width: 280 }],
    ['ArrowRight', { left: 120 }, { width: 320 }],
    ['ArrowUp', { top: 80 }, { height: 230 }],
    ['ArrowDown', { top: 120 }, { height: 270 }],
  ])('moves a step with %s, or resizes with Shift, scrolling nothing', (key, moved, resized) => {
    const moving = openWindow()
    expect(pressKey(moving.onArrowKey, key)).toHaveBeenCalledOnce()
    expect(moving.box.value).toEqual({ ...OPENED, ...moved })
    const resizing = openWindow()
    expect(pressKey(resizing.onArrowKey, key, true)).toHaveBeenCalledOnce()
    expect(resizing.box.value).toEqual({ ...OPENED, ...resized })
  })

  it('leaves other keys to the page', () => {
    const { box, onArrowKey } = openWindow()
    expect(pressKey(onArrowKey, 'Tab')).not.toHaveBeenCalled()
    expect(box.value).toEqual(OPENED)
  })
})
