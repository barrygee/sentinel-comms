import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import type { FloatingBox } from './floatingBox'
import { useFloatingWindow, type FloatingHandle } from './useFloatingWindow'

const OPENED: FloatingBox = { left: 100, top: 100, width: 300, height: 250 }

function openWindow() {
  const box = ref({ ...OPENED })
  const handles = useFloatingWindow(box, ref({ width: 1000, height: 600 }))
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
function pressKey(handle: FloatingHandle, key: string) {
  const preventDefault = vi.fn()
  handle.keydown({ key, preventDefault } as unknown as KeyboardEvent)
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

  it('is resized with its top left where it was, as far as its room goes', () => {
    const { box, resizeHandle } = openWindow()
    press(resizeHandle)
    drag(resizeHandle, 70, 60)
    expect(box.value).toEqual({ ...OPENED, width: 320, height: 260 })
    drag(resizeHandle, 5000, 5000)
    expect(box.value).toEqual({ ...OPENED, width: 900, height: 500 })
    drag(resizeHandle, -5000, -5000)
    expect(box.value).toEqual({ ...OPENED, width: 240, height: 220 })
  })

  it.each([
    ['ArrowLeft', { left: 80 }, { width: 280 }],
    ['ArrowRight', { left: 120 }, { width: 320 }],
    ['ArrowUp', { top: 80 }, { height: 230 }],
    ['ArrowDown', { top: 120 }, { height: 270 }],
  ])('moves and resizes a step with %s, which then does no scrolling', (key, moved, resized) => {
    const moving = openWindow()
    expect(pressKey(moving.moveHandle, key)).toHaveBeenCalledOnce()
    expect(moving.box.value).toEqual({ ...OPENED, ...moved })
    const resizing = openWindow()
    expect(pressKey(resizing.resizeHandle, key)).toHaveBeenCalledOnce()
    expect(resizing.box.value).toEqual({ ...OPENED, ...resized })
  })

  it('leaves other keys to the page', () => {
    const { box, moveHandle } = openWindow()
    expect(pressKey(moveHandle, 'Tab')).not.toHaveBeenCalled()
    expect(box.value).toEqual(OPENED)
  })
})
