import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, type EffectScope } from 'vue'
import { useRowDrag } from './useRowDrag'

/** Rows 40 px high from the top of the page, dragged by the first one's grip. */
const GROUP = ['a', 'b', 'c']
const ROW_HEIGHT = 40

let scope: EffectScope
let rowDrag: ReturnType<typeof useRowDrag>
let elements: Map<string, HTMLElement>
let grip: HTMLElement
const drop = vi.fn()
const setPointerCapture = vi.fn()

/** jsdom has no pointer events. */
function pointer(type: string, fields: { button?: number; clientY?: number } = {}): PointerEvent {
  const event = new MouseEvent(type, { cancelable: true, ...fields })
  return Object.assign(event, { pointerId: 7 }) as unknown as PointerEvent
}
function grab(key: string, button = 0): PointerEvent {
  const event = pointer('pointerdown', { button })
  grip.addEventListener('pointerdown', (held) => rowDrag.start(held, key, GROUP), { once: true })
  grip.dispatchEvent(event)
  return event
}
const moveTo = (clientY: number) => grip.dispatchEvent(pointer('pointermove', { clientY }))
const letGo = () => grip.dispatchEvent(pointer('pointerup'))

beforeEach(() => {
  drop.mockReset()
  setPointerCapture.mockReset()
  grip = Object.assign(document.createElement('span'), { setPointerCapture })
  elements = new Map(
    GROUP.map((key, index) => {
      const row = document.createElement('li')
      row.getBoundingClientRect = () => new DOMRect(0, index * ROW_HEIGHT, 100, ROW_HEIGHT)
      row.scrollIntoView = vi.fn()
      return [key, row]
    }),
  )
  scope = effectScope()
  rowDrag = scope.run(() => useRowDrag((key) => elements.get(key), drop))!
})
afterEach(() => scope.stop())

describe('useRowDrag', () => {
  it('shows where the row would land, and moves it there once it is let go', () => {
    const grabbed = grab('a')
    expect(grabbed.defaultPrevented).toBe(true)
    expect(setPointerCapture).toHaveBeenCalledExactlyOnceWith(7)
    expect(rowDrag.draggedKey.value).toBe('a')
    expect(rowDrag.dropPlace.value).toBeNull()
    moveTo(61)
    expect(rowDrag.dropPlace.value).toEqual({ key: 'b', side: 'after' })
    moveTo(200)
    expect(rowDrag.dropPlace.value).toEqual({ key: 'c', side: 'after' })
    expect(elements.get('c')!.scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' })
    expect(drop).not.toHaveBeenCalled()
    letGo()
    expect(drop).toHaveBeenCalledExactlyOnceWith('a', 2)
    expect([rowDrag.draggedKey.value, rowDrag.dropPlace.value]).toEqual([null, null])
  })

  it('moves a row up, past the middle of the one it takes the place of', () => {
    grab('c')
    moveTo(61)
    expect(rowDrag.dropPlace.value).toBeNull()
    moveTo(59)
    expect(rowDrag.dropPlace.value).toEqual({ key: 'b', side: 'before' })
    letGo()
    expect(drop).toHaveBeenCalledExactlyOnceWith('c', 1)
  })

  it('leaves a row let go where it was', () => {
    grab('a')
    moveTo(100)
    moveTo(5)
    letGo()
    expect(drop).not.toHaveBeenCalled()
  })

  it.each(['pointercancel', 'the list going'])('moves nothing after %s', (interruption) => {
    grab('a')
    moveTo(100)
    if (interruption === 'pointercancel') grip.dispatchEvent(pointer(interruption))
    else scope.stop()
    letGo()
    expect(drop).not.toHaveBeenCalled()
    expect(rowDrag.draggedKey.value).toBeNull()
  })

  it('is dragged by the main button alone', () => {
    expect(grab('a', 2).defaultPrevented).toBe(false)
    expect(rowDrag.draggedKey.value).toBeNull()
  })

  it('follows only the latest of two drags', () => {
    grab('a')
    grab('b')
    moveTo(200)
    letGo()
    expect(drop).toHaveBeenCalledExactlyOnceWith('b', 2)
  })

  it('passes over a row that isn’t on the page, as in a long list', () => {
    elements.delete('c')
    grab('a')
    moveTo(500)
    letGo()
    expect(drop).toHaveBeenCalledExactlyOnceWith('a', 1)
    drop.mockReset()
    // Past the last row there is, so there is nothing to scroll to.
    grab('b')
    elements.delete('a')
    elements.delete('b')
    moveTo(0)
    expect(rowDrag.dropPlace.value).toEqual({ key: 'a', side: 'before' })
  })
})
