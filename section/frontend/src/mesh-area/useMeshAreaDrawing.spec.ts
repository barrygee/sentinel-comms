import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, type EffectScope } from 'vue'
import { fakeAreaMap } from '../testing/fakeAreaMap'
import { DRAWING_CLASS, useMeshAreaDrawing } from './useMeshAreaDrawing'

/** Drawing an area: with the mouse, or with Enter alone. */

let scope: EffectScope
let map: ReturnType<typeof fakeAreaMap>
let drawing: ReturnType<typeof useMeshAreaDrawing>
const onDrawn = vi.fn()

beforeEach(() => {
  onDrawn.mockReset()
  map = fakeAreaMap()
  scope = effectScope()
  drawing = scope.run(() =>
    useMeshAreaDrawing({
      coveredEdges: () => ({ top: 0, right: 100, bottom: 300, left: 200 }),
      onDrawn,
    }),
  )!
})
afterEach(() => {
  scope.stop()
  document.body.innerHTML = ''
})

function pressEnter(target: Element = document.body, repeat = false): KeyboardEvent {
  const event = new KeyboardEvent('keydown', {
    key: 'Enter',
    repeat,
    bubbles: true,
    cancelable: true,
  })
  target.dispatchEvent(event)
  return event
}

describe('useMeshAreaDrawing', () => {
  it('draws nothing before there is a map', () => {
    drawing.start()
    drawing.cancel()
    expect(drawing.isDrawing.value).toBe(false)
  })

  it('gives the area dragged out, showing it on the way', () => {
    drawing.attach(map.asMap)
    drawing.start()
    expect(drawing.isDrawing.value).toBe(true)
    expect(map.container.classList).toContain(DRAWING_CLASS)
    map.point('pointerdown', 100, 100)
    map.point('pointermove', 300, 200)
    const area = { west: 1, south: 58, east: 3, north: 59 }
    expect(drawing.preview.value).toEqual(area)
    map.point('pointerup', 300, 200)
    expect(onDrawn).toHaveBeenCalledExactlyOnceWith(area)
    expect(drawing.isDrawing.value).toBe(false)
    expect(drawing.preview.value).toBeNull()
    expect(map.container.classList).not.toContain(DRAWING_CLASS)
  })

  it.each([
    ['narrow', [111, 300]],
    ['flat', [300, 111]],
  ] as const)('goes on drawing after an area too %s to be meant', (_shape, [across, down]) => {
    drawing.attach(map.asMap)
    drawing.start()
    map.drag([100, 100], [across, down])
    expect(onDrawn).not.toHaveBeenCalled()
    expect(drawing.isDrawing.value).toBe(true)
    map.drag([100, 100], [300, 300])
    expect(onDrawn).toHaveBeenCalledOnce()
    expect(drawing.isDrawing.value).toBe(false)
  })

  it('takes the middle third of what can be seen with Enter', () => {
    drawing.attach(map.asMap)
    drawing.start()
    const event = pressEnter()
    // 600 by 300 px can be seen, from 200 px across.
    expect(onDrawn).toHaveBeenCalledExactlyOnceWith({ west: 4, south: 58, east: 6, north: 59 })
    expect(event.defaultPrevented).toBe(true)
    expect(drawing.isDrawing.value).toBe(false)
  })

  it('takes it from the map or its rail, and leaves Enter alone elsewhere', () => {
    document.body.insertAdjacentHTML(
      'beforeend',
      '<div class="icon-rail"><button></button></div><textarea></textarea>',
    )
    drawing.attach(map.asMap)
    drawing.start()
    expect(pressEnter(document.querySelector('textarea')!).defaultPrevented).toBe(false)
    expect(onDrawn).not.toHaveBeenCalled()
    pressEnter(document.querySelector('.icon-rail button')!)
    expect(onDrawn).toHaveBeenCalledOnce()
    drawing.start()
    pressEnter(map.getCanvas())
    expect(onDrawn).toHaveBeenCalledTimes(2)
  })

  it('takes nothing with a held Enter, another key, or when not drawing', () => {
    drawing.attach(map.asMap)
    pressEnter()
    drawing.start()
    pressEnter(document.body, true)
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }))
    expect(onDrawn).not.toHaveBeenCalled()
    expect(drawing.isDrawing.value).toBe(true)
  })

  it('gives up when told to, or when its map goes', () => {
    drawing.attach(map.asMap)
    drawing.start()
    drawing.cancel()
    expect(drawing.isDrawing.value).toBe(false)
    drawing.start()
    drawing.detach()
    expect(drawing.isDrawing.value).toBe(false)
    drawing.start()
    expect(drawing.isDrawing.value).toBe(false)
  })

  it('stops hearing the keyboard with its host', () => {
    const removeListener = vi.spyOn(window, 'removeEventListener')
    scope.stop()
    expect(removeListener).toHaveBeenCalledExactlyOnceWith('keydown', expect.any(Function), {
      capture: true,
    })
  })
})
