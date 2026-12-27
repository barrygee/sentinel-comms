import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { axe } from 'jest-axe'
import MeshPanelResizer from './MeshPanelResizer.vue'

/** A panel's edge over the map. What matters: it can be dragged or moved by keyboard, never past its limits. */

function mountResizer(edge: 'top' | 'left' = 'top') {
  const resizer = mount(MeshPanelResizer, {
    props: { edge, label: 'Panel size', size: 300, smallest: 150, largest: 500 },
  })
  const setPointerCapture = vi.fn()
  Object.assign(resizer.element, { setPointerCapture })
  const pointer = (type: string, at = 0, button = 0) =>
    resizer.element.dispatchEvent(
      Object.assign(
        new MouseEvent(type, { [edge === 'top' ? 'clientY' : 'clientX']: at, button }),
        { pointerId: 7 },
      ),
    )
  return { resizer, pointer, setPointerCapture, asked: () => resizer.emitted('resize') ?? [] }
}

describe('MeshPanelResizer', () => {
  it.each(['top', 'left'] as const)(
    'follows the pointer from the %s until it is let go',
    (edge) => {
      const { pointer, asked, setPointerCapture } = mountResizer(edge)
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
    },
  )

  it('isn’t dragged by another mouse button', () => {
    const { pointer, asked } = mountResizer()
    pointer('pointerdown', 400, 2)
    pointer('pointermove', 350)
    expect(asked()).toEqual([])
  })

  it.each([
    ['top', 'ArrowUp', 330],
    ['top', 'ArrowDown', 270],
    ['top', 'Home', 150],
    ['left', 'ArrowLeft', 330],
    ['left', 'ArrowRight', 270],
    ['left', 'End', 500],
  ] as const)('moves the %s edge with %s', (edge, key, size) => {
    const { resizer, asked } = mountResizer(edge)
    const event = new KeyboardEvent('keydown', { key, cancelable: true })
    resizer.element.dispatchEvent(event)
    expect(asked()).toEqual([[size]])
    expect(event.defaultPrevented).toBe(true)
  })

  it.each([
    ['top', 'Tab'],
    ['top', 'ArrowLeft'],
    ['left', 'ArrowUp'],
  ] as const)('leaves other keys alone: on the %s edge, %s', (edge, key) => {
    const { resizer, asked } = mountResizer(edge)
    const event = new KeyboardEvent('keydown', { key, cancelable: true })
    resizer.element.dispatchEvent(event)
    expect(asked()).toEqual([])
    expect(event.defaultPrevented).toBe(false)
  })

  it.each([
    ['top', 'horizontal'],
    ['left', 'vertical'],
  ] as const)('says what the %s edge is, with no accessibility violations', async (edge, way) => {
    const { resizer } = mountResizer(edge)
    expect(resizer.attributes()).toMatchObject({
      role: 'separator',
      'aria-label': 'Panel size',
      'aria-orientation': way,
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
