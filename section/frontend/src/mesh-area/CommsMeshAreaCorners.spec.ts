import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { axe } from 'jest-axe'
import CommsMeshAreaCorners from './CommsMeshAreaCorners.vue'

/**
 * The corners that resize the area on the main map. What matters: they show only over the area
 * itself, each moves its own two sides, by pointer or keyboard, and letting go is told once.
 */

const ROOM = { left: 50, top: 70, width: 1000, height: 600 }
const OUTLINE = { left: 200, top: 200, width: 100, height: 80 }

let corners: VueWrapper
let mapElement: HTMLElement

beforeEach(() => {
  HTMLElement.prototype.setPointerCapture = vi.fn()
  mapElement = document.createElement('div')
  mapElement.className = 'map-container'
  document.body.append(mapElement)
  corners = mount(CommsMeshAreaCorners, {
    props: { outline: OUTLINE, room: ROOM },
    attachTo: document.body,
  })
})
afterEach(() => {
  corners.unmount()
  document.body.innerHTML = ''
  Reflect.deleteProperty(HTMLElement.prototype, 'setPointerCapture')
})

const corner = (name: string) =>
  corners.get<HTMLButtonElement>(`button[aria-label="${name} corner"]`)
const areDotsShown = () =>
  corners.findAll('button').every((dot) => dot.classes('comms-mesh-area-corner--shown'))

async function pointAt(clientX: number, clientY: number, target: EventTarget = mapElement) {
  target.dispatchEvent(new MouseEvent('pointermove', { clientX, clientY, bubbles: true }))
  await corners.vm.$nextTick()
}
/** A press or a move on a corner, which holds the pointer from the press on. */
async function pointer(name: string, type: string, init: MouseEventInit): Promise<void> {
  const event = new MouseEvent(type, { bubbles: true, ...init })
  Object.defineProperty(event, 'pointerId', { value: 7 })
  corner(name).element.dispatchEvent(event)
  await corners.vm.$nextTick()
}
async function drag(name: string, across: number, down: number): Promise<void> {
  await pointer(name, 'pointerdown', { button: 0, clientX: 10, clientY: 10 })
  await pointer(name, 'pointermove', { clientX: 10 + across, clientY: 10 + down })
}

describe('CommsMeshAreaCorners', () => {
  it('puts one on each corner of the area, within the map', () => {
    const places = corners.findAll('button').map((dot) => {
      const { left, top, cursor } = dot.element.style
      return [dot.attributes('aria-label'), left, top, cursor]
    })
    expect(places).toEqual([
      ['Top left corner', '150px', '130px', 'nw-resize'],
      ['Top right corner', '250px', '130px', 'ne-resize'],
      ['Bottom right corner', '250px', '210px', 'se-resize'],
      ['Bottom left corner', '150px', '210px', 'sw-resize'],
    ])
  })

  it.each([
    ['in the middle of it', 250, 240, true],
    ['at a dot’s reach from its top left', 186, 186, true],
    ['at a dot’s reach from its bottom right', 314, 294, true],
    ['left of it', 185, 240, false],
    ['right of it', 315, 240, false],
    ['above it', 250, 185, false],
    ['below it', 250, 295, false],
  ])('shows its dots with the pointer %s: %s, %s', async (_where, clientX, clientY, shown) => {
    expect(areDotsShown()).toBe(false)
    await pointAt(clientX, clientY)
    expect(areDotsShown()).toBe(shown)
  })

  it('keeps them hidden with the pointer over something that covers the area', async () => {
    const areaWindow = document.createElement('div')
    areaWindow.className = 'comms-mesh-area-window'
    // The window has a map of its own.
    const windowMap = document.createElement('div')
    windowMap.className = 'map-container'
    areaWindow.append(windowMap)
    const panel = document.createElement('div')
    document.body.append(areaWindow, panel)
    for (const cover of [windowMap, panel, document]) {
      await pointAt(250, 240)
      expect(areDotsShown()).toBe(true)
      await pointAt(250, 240, cover)
      expect(areDotsShown()).toBe(false)
    }
    await pointAt(200, 200, corner('Top left').element)
    expect(areDotsShown()).toBe(true)
  })

  it.each([
    ['Top left', { left: 220, top: 210, width: 80, height: 70 }],
    ['Top right', { left: 200, top: 210, width: 120, height: 70 }],
    ['Bottom right', { left: 200, top: 200, width: 120, height: 90 }],
    ['Bottom left', { left: 220, top: 200, width: 80, height: 90 }],
  ])('moves the two sides that meet at the %s corner', async (name, resized) => {
    await drag(name, 20, 10)
    expect(corners.emitted('resize')).toEqual([[resized]])
    expect(HTMLElement.prototype.setPointerCapture).toHaveBeenCalledExactlyOnceWith(7)
  })

  it('measures a whole drag from where it began, and tells once that it was let go', async () => {
    await drag('Bottom right', 20, 10)
    expect(areDotsShown()).toBe(true)
    await corners.setProps({ outline: { ...OUTLINE, width: 120, height: 90 } })
    await pointer('Bottom right', 'pointermove', { clientX: 40, clientY: 40 })
    expect(corners.emitted('resize')!.at(-1)).toEqual([{ ...OUTLINE, width: 130, height: 110 }])
    expect(corners.emitted('resized')).toBeUndefined()
    await corner('Bottom right').trigger('lostpointercapture')
    expect(corners.emitted('resized')).toHaveLength(1)
    expect(areDotsShown()).toBe(false)
    await pointer('Bottom right', 'pointermove', { clientX: 90, clientY: 90 })
    expect(corners.emitted('resize')).toHaveLength(2)
  })

  it('does nothing for a press without a move, or with another button', async () => {
    await pointer('Top left', 'pointerdown', { button: 0 })
    await corner('Top left').trigger('lostpointercapture')
    await pointer('Top left', 'pointerdown', { button: 2 })
    await pointer('Top left', 'pointermove', { clientX: 90, clientY: 90 })
    expect(corners.emitted('resize')).toBeUndefined()
    expect(corners.emitted('resized')).toBeUndefined()
  })

  it('keeps the area within the map, and large enough to take hold of', async () => {
    await drag('Bottom right', 5000, 5000)
    expect(corners.emitted('resize')![0]).toEqual([{ ...OUTLINE, width: 850, height: 470 }])
    await pointer('Bottom right', 'pointermove', { clientX: -5000, clientY: -5000 })
    expect(corners.emitted('resize')![1]).toEqual([{ ...OUTLINE, width: 32, height: 32 }])
  })

  it('is resized by the arrow keys, and by no others', async () => {
    const pressed = new KeyboardEvent('keydown', { key: 'ArrowRight', cancelable: true })
    corner('Top left').element.dispatchEvent(pressed)
    // Or the main map would move as well.
    expect(pressed.defaultPrevented).toBe(true)
    const [resized] = corners.emitted<[typeof OUTLINE]>('resize')![0]!
    expect(resized.left).toBeGreaterThan(OUTLINE.left)
    expect(resized.left + resized.width).toBe(OUTLINE.left + OUTLINE.width)
    expect(resized).toMatchObject({ top: OUTLINE.top, height: OUTLINE.height })
    expect(corners.emitted('resized')).toHaveLength(1)
    const tab = new KeyboardEvent('keydown', { key: 'Tab', cancelable: true })
    corner('Top left').element.dispatchEvent(tab)
    expect(tab.defaultPrevented).toBe(false)
    expect(corners.emitted('resized')).toHaveLength(1)
  })

  it('tells a screen reader how, and has no accessibility violations', async () => {
    const hintId = corner('Top left').attributes('aria-describedby')
    expect(corners.get(`[id="${hintId}"]`).text()).toBe('Arrow keys resize the area.')
    expect(await axe(corners.element)).toHaveNoViolations()
  })
})
