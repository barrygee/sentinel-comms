import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { axe } from 'jest-axe'
import MeshPanelResizer from './MeshPanelResizer.vue'

/** A panel's top edge over the map. What matters: it can be dragged or moved by keyboard, never past its limits. */

function mountResizer() {
  const resizer = mount(MeshPanelResizer, {
    props: { label: 'Panel size', size: 300, smallest: 150, largest: 500 },
  })
  const setPointerCapture = vi.fn()
  Object.assign(resizer.element, { setPointerCapture })
  const pointer = (type: string, at = 0, button = 0) =>
    resizer.element.dispatchEvent(
      Object.assign(new MouseEvent(type, { clientY: at, button }), { pointerId: 7 }),
    )
  return { resizer, pointer, setPointerCapture, asked: () => resizer.emitted('resize') ?? [] }
}

describe('MeshPanelResizer', () => {
  it('follows the pointer until it is let go', () => {
    const { pointer, asked, setPointerCapture } = mountResizer()
    pointer('pointermove', 390)
    expect(asked()).toEqual([])
    pointer('pointerdown', 400)
    expect(setPointerCapture).toHaveBeenCalledExactlyOnceWith(7)
    pointer('pointermove', 350)
    pointer('pointermove', 420.4)
    pointer('pointermove', 9_000)
    pointer('pointermove', -9_000)
    expect(asked()).toEqual([[350], [280], [150], [500]])
    pointer('lostpointercapture')
    pointer('pointermove', 350)
    expect(asked()).toHaveLength(4)
  })

  it('isn’t dragged by another mouse button', () => {
    const { pointer, asked } = mountResizer()
    pointer('pointerdown', 400, 2)
    pointer('pointermove', 350)
    expect(asked()).toEqual([])
  })

  it.each([
    ['ArrowUp', 330],
    ['ArrowDown', 270],
    ['Home', 150],
    ['End', 500],
  ])('moves with %s', (key, size) => {
    const { resizer, asked } = mountResizer()
    const event = new KeyboardEvent('keydown', { key, cancelable: true })
    resizer.element.dispatchEvent(event)
    expect(asked()).toEqual([[size]])
    expect(event.defaultPrevented).toBe(true)
  })

  it.each(['Tab', 'ArrowLeft'])('leaves %s alone', (key) => {
    const { resizer, asked } = mountResizer()
    const event = new KeyboardEvent('keydown', { key, cancelable: true })
    resizer.element.dispatchEvent(event)
    expect(asked()).toEqual([])
    expect(event.defaultPrevented).toBe(false)
  })

  it('says what it is, with no accessibility violations', async () => {
    const { resizer } = mountResizer()
    expect(resizer.attributes()).toMatchObject({
      role: 'separator',
      'aria-label': 'Panel size',
      'aria-orientation': 'horizontal',
      tabindex: '0',
      'aria-valuenow': '300',
      'aria-valuemin': '150',
      'aria-valuemax': '500',
    })
    // The panel it is part of is the landmark.
    expect(
      await axe(resizer.element, { rules: { region: { enabled: false } } }),
    ).toHaveNoViolations()
  })
})
