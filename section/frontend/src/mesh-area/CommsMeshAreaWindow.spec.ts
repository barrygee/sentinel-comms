import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import { axe } from 'jest-axe'
import CommsMeshAreaWindow from './CommsMeshAreaWindow.vue'

/** The window's frame, its resize handles and its buttons (CommsMeshAreaControls). */

const BOX = { left: 100, top: 100, width: 300, height: 250 }

let wrapper: VueWrapper<InstanceType<typeof CommsMeshAreaWindow>>

function mountWindow(props: Record<string, unknown> = {}) {
  wrapper = mount(CommsMeshAreaWindow, {
    props: {
      box: BOX,
      'onUpdate:box': (box: typeof BOX) => wrapper.setProps({ box }),
      room: { left: 0, top: 0, width: 1000, height: 600 },
      isOutlineShown: false,
      isFaded: false,
      ...props,
    },
    slots: { default: '<div class="map-stand-in" />' },
    attachTo: document.body,
  })
  return wrapper
}
const button = (name: string) => wrapper.find(`button[aria-label^="${name}"]`)
async function point(target: Element, type: string, clientX = 0, clientY = 0): Promise<void> {
  target.dispatchEvent(new MouseEvent(type, { clientX, clientY, bubbles: true }))
  await nextTick()
}

beforeEach(() => {
  HTMLElement.prototype.setPointerCapture = vi.fn()
})
afterEach(() => {
  wrapper.unmount()
  Reflect.deleteProperty(HTMLElement.prototype, 'setPointerCapture')
})

describe('CommsMeshAreaWindow', () => {
  it('is a plain frame round its map, where it was put', () => {
    const { style } = mountWindow().element as HTMLElement
    expect(style).toMatchObject({
      left: '100px',
      top: '100px',
      width: '300px',
      height: '250px',
      padding: '8px',
    })
    expect(wrapper.find('header, h2').exists()).toBe(false)
    expect(wrapper.find('.map-stand-in').exists()).toBe(true)
  })

  it('is moved by its frame, but not by what is in it', async () => {
    mountWindow()
    await point(wrapper.get('.map-stand-in').element, 'pointerdown', 150, 150)
    await point(wrapper.element, 'pointermove', 170, 160)
    expect(wrapper.props('box')).toEqual(BOX)
    await point(wrapper.element, 'pointerdown', 102, 102)
    await point(wrapper.element, 'pointermove', 122, 112)
    const moved = { ...BOX, left: 120, top: 110 }
    expect(wrapper.props('box')).toEqual(moved)
    await wrapper.trigger('lostpointercapture')
    await point(wrapper.element, 'pointermove', 300, 300)
    expect(wrapper.props('box')).toEqual(moved)
  })

  it.each([
    ['n', { top: 90, height: 260 }],
    ['e', { width: 320 }],
    ['s', { height: 240 }],
    ['w', { left: 120, width: 280 }],
    ['nw', { left: 120, top: 90, width: 280, height: 260 }],
    ['ne', { top: 90, width: 320, height: 260 }],
    ['se', { width: 320, height: 240 }],
    ['sw', { left: 120, width: 280, height: 240 }],
  ])('is resized by its %s side, not moved', async (side, resized) => {
    const handle = mountWindow().get<HTMLElement>(`[data-side="${side}"]`)
    expect(handle.element.style.cursor).toBe(`${side}-resize`)
    await point(handle.element, 'pointerdown', 100, 100)
    await point(handle.element, 'pointermove', 120, 90)
    expect(wrapper.props('box')).toEqual({ ...BOX, ...resized })
    await handle.trigger('lostpointercapture')
    await point(handle.element, 'pointermove', 300, 300)
    expect(wrapper.props('box')).toEqual({ ...BOX, ...resized })
  })

  it('is moved and resized from the keyboard while its frame has it, as it says', async () => {
    mountWindow()
    expect(wrapper.attributes('tabindex')).toBe('0')
    const hint = document.getElementById(wrapper.attributes('aria-describedby')!)
    expect(hint?.textContent).toBe('Arrow keys move it. With Shift, they resize it.')
    await wrapper.trigger('keydown', { key: 'ArrowRight' })
    await wrapper.trigger('keydown', { key: 'ArrowDown', shiftKey: true })
    const changed = { ...BOX, left: 120, height: 270 }
    expect(wrapper.props('box')).toEqual(changed)
    // The map in it has uses of its own for them.
    await wrapper.get('.map-stand-in').trigger('keydown', { key: 'ArrowRight' })
    expect(wrapper.props('box')).toEqual(changed)
  })

  it('asks to be closed, and for its outline on the main map', async () => {
    mountWindow()
    await button('Close').trigger('click')
    expect(wrapper.emitted('close')).toHaveLength(1)
    const outline = button('Outline on the main map')
    expect(outline.attributes()).toMatchObject({
      'aria-pressed': 'false',
      'data-tooltip': 'SHOW OUTLINE ON MAIN MAP',
    })
    await outline.trigger('click')
    expect(wrapper.emitted('toggleOutline')).toHaveLength(1)
    await wrapper.setProps({ isOutlineShown: true })
    expect(outline.attributes()).toMatchObject({
      'aria-pressed': 'true',
      'data-tooltip': 'HIDE OUTLINE ON MAIN MAP',
    })
  })

  it('fades out of the way, and takes the focus when given it', () => {
    mountWindow({ isFaded: true })
    expect(wrapper.classes()).toContain('comms-mesh-area-window--faded')
    wrapper.vm.focus()
    expect(document.activeElement).toBe(wrapper.element)
  })

  it('has no accessibility violations', async () => {
    expect(await axe(mountWindow({ isOutlineShown: true }).element)).toHaveNoViolations()
  })
})
