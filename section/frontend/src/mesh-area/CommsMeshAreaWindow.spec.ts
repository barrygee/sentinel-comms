import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import { axe } from 'jest-axe'
import CommsMeshAreaWindow from './CommsMeshAreaWindow.vue'

/** The window's frame and its buttons (CommsMeshAreaControls). */

const BOX = { left: 100, top: 100, width: 300, height: 250 }

let wrapper: VueWrapper<InstanceType<typeof CommsMeshAreaWindow>>

function mountWindow(props: Record<string, unknown> = {}) {
  wrapper = mount(CommsMeshAreaWindow, {
    props: {
      box: BOX,
      'onUpdate:box': (box: typeof BOX) => wrapper.setProps({ box }),
      room: { width: 1000, height: 600 },
      placement: 'floating',
      canPin: true,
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
      padding: '6px',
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

  it('is moved and resized from the keyboard', async () => {
    mountWindow()
    await button('Move').trigger('keydown', { key: 'ArrowRight' })
    await button('Resize').trigger('keydown', { key: 'ArrowDown' })
    expect(wrapper.props('box')).toEqual({ ...BOX, left: 120, height: 270 })
  })

  it('asks to be closed and pinned', async () => {
    mountWindow()
    await button('Close').trigger('click')
    expect(wrapper.emitted('close')).toHaveLength(1)
    await button('Pin the zoomed area').trigger('click')
    expect(wrapper.emitted('togglePin')).toHaveLength(1)
  })

  it('fills the pane it is pinned in, with nothing to move or resize it by', async () => {
    mountWindow()
    await wrapper.setProps({ placement: 'pinned' })
    await flushPromises()
    const { style } = wrapper.element as HTMLElement
    expect(style.width).toBe('')
    expect(style.padding).toBe('')
    expect(button('Move').exists()).toBe(false)
    expect(button('Resize').exists()).toBe(false)
    // Its place in the page changed under the keyboard.
    expect(document.activeElement).toBe(button('Unpin').element)
  })

  it('has no pin where there is no panel beside the map, and loses nothing by it', async () => {
    mountWindow({ canPin: false, placement: 'pinned' })
    expect(button('Unpin').exists()).toBe(false)
    await wrapper.setProps({ placement: 'floating' })
    await flushPromises()
    expect(button('Pin').exists()).toBe(false)
    expect(document.activeElement).toBe(document.body)
  })

  it.each([
    ['floating', true, '104px'],
    ['floating', false, '72px'],
    ['pinned', true, '72px'],
  ])('%s, with a pin %s, leaves its buttons %s over the zoom ones', (placement, canPin, top) => {
    const { style } = mountWindow({ placement, canPin }).element as HTMLElement
    expect(style.getPropertyValue('--mesh-area-zoom-top')).toBe(top)
  })

  it('fades out of the way, and takes the focus when given it', () => {
    mountWindow({ isFaded: true })
    expect(wrapper.classes()).toContain('comms-mesh-area-window--faded')
    wrapper.vm.focus()
    expect(document.activeElement).toBe(wrapper.element)
  })

  it.each(['floating', 'pinned'])('has no accessibility violations %s', async (placement) => {
    expect(await axe(mountWindow({ placement }).element)).toHaveNoViolations()
  })
})
