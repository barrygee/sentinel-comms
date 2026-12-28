import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { computed, ref, shallowRef } from 'vue'
import { axe } from 'jest-axe'
import { fakeElementSize } from '@sentinel/meshcore/testing/elementSize'
import { MESH_KEY_ID } from '../constants/meshKey'
import { useCommsStore } from '../stores/comms'
import CommsMeshArea from './CommsMeshArea.vue'
import CommsMeshAreaCorners from './CommsMeshAreaCorners.vue'
import CommsMeshAreaMap from './CommsMeshAreaMap.vue'
import CommsMeshAreaWindow from './CommsMeshAreaWindow.vue'
import { MAP_LAYERS_BUTTON_ID, MESH_AREA_BUTTON_ID } from './meshAreaButtonId'
import type { MeshArea } from './useMeshArea'

/** Where the zoomed-in map's window goes: within what can be seen of the main map, beside its key. */

const AREA = { west: 1, south: 55, east: 2, north: 56 }
const OTHER_AREA = { west: 5, south: 55, east: 6, north: 56 }

let wrapper: VueWrapper
let elementSize: ReturnType<typeof fakeElementSize>

function fakeArea(framed: typeof AREA | null) {
  const framedArea = shallowRef(framed)
  return {
    framed: framedArea,
    isDrawing: ref(false),
    isOpen: computed(() => framedArea.value !== null),
    outlineBox: shallowRef<MeshArea['outlineBox']['value']>(null),
    previewResize: vi.fn(),
    finishResize: vi.fn(),
    showView: vi.fn(),
    keepView: vi.fn(),
    close: vi.fn(() => {
      framedArea.value = null
    }),
    pageBoxOf: vi.fn(
      (): ReturnType<MeshArea['pageBoxOf']> => ({
        left: 100,
        top: 100,
        width: 200,
        height: 100,
      }),
    ),
  }
}

async function mountArea(framed: typeof AREA | null = AREA, area = fakeArea(framed)) {
  wrapper = mount(CommsMeshArea, {
    props: {
      area: area as unknown as MeshArea,
      isKeyShown: false,
      meshDrawing: { ground: ref('dark') } as never,
    },
    global: { stubs: { CommsMeshAreaMap: true } },
    attachTo: document.body,
  })
  await flushPromises()
  return area
}
const areaWindow = () => wrapper.findComponent(CommsMeshAreaWindow)
const windowBox = () => areaWindow().props('box')

/** The map's key, at the top right of the room (1444 px across and 868 down). */
async function showKey(rect = new DOMRect(1100, 80, 332, 420)): Promise<void> {
  const key = document.createElement('div')
  key.id = MESH_KEY_ID
  key.getBoundingClientRect = () => rect
  document.body.append(key)
  await wrapper.setProps({ isKeyShown: true })
  await flushPromises()
}

beforeEach(() => {
  setActivePinia(createPinia())
  localStorage.clear()
  elementSize = fakeElementSize(1400, 800)
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(44, 68, 1400, 800),
  )
})
afterEach(() => {
  wrapper.unmount()
  document.body.innerHTML = ''
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('CommsMeshArea', () => {
  it('has no window with no area, only how to draw one while drawing', async () => {
    const area = await mountArea(null)
    expect(areaWindow().exists()).toBe(false)
    expect(wrapper.text()).toBe('')
    area.isDrawing.value = true
    await flushPromises()
    expect(wrapper.text()).toContain('Drag over an area')
  })

  it('opens the window beside an area that is drawn, and gives it the keyboard', async () => {
    const area = await mountArea(null)
    area.framed.value = AREA
    await flushPromises()
    // On the right, as the area is on the left, and clear of the edges of the map.
    const box = { left: 1444 - 12 - 510, top: 68 + 12, width: 510, height: 290 }
    expect(windowBox()).toEqual(box)
    expect(useCommsStore().meshArea.box).toEqual(box)
    expect(document.activeElement).toBe(areaWindow().element)
  })

  it('opens all the same when the main map can’t say where the area is', async () => {
    const area = fakeArea(AREA)
    area.pageBoxOf.mockReturnValue(null)
    await mountArea(AREA, area)
    expect(windowBox()).toMatchObject({ left: 922, top: 80 })
  })

  it.each([
    ['not measured', { width: 0, height: 0 }],
    ['with no height', { width: 1400, height: 0 }],
    ['too low for its buttons', { width: 1400, height: 183 }],
  ])('has no window while the map is %s', async (_state, size) => {
    elementSize.resize(size)
    await mountArea()
    expect(areaWindow().exists()).toBe(false)
    expect(useCommsStore().meshArea.box).toBeNull()
    elementSize.resize({ width: 1400, height: 184 })
    await flushPromises()
    expect(areaWindow().exists()).toBe(true)
  })

  it('stays within the map, and goes back to where it was left when there is room', async () => {
    const store = useCommsStore()
    const left = { left: 1100, top: 500, width: 300, height: 250 }
    store.setMeshArea(AREA, left)
    await mountArea()
    expect(windowBox()).toEqual(left)
    // The Traffic panel is pulled up.
    elementSize.resize({ width: 1400, height: 400 })
    await flushPromises()
    expect(windowBox()).toEqual({ ...left, top: 68 + 400 - 12 - 250 })
    expect(store.meshArea.box).toEqual(left)
    elementSize.resize({ width: 1400, height: 800 })
    await flushPromises()
    expect(windowBox()).toEqual(left)
  })

  it('stays where it is moved', async () => {
    useCommsStore().setMeshArea(AREA, null)
    await mountArea()
    const moved = { left: 60, top: 90, width: 300, height: 250 }
    areaWindow().vm.$emit('update:box', moved)
    await flushPromises()
    expect(useCommsStore().meshArea).toMatchObject({ bounds: AREA, box: moved })
    expect(windowBox()).toEqual(moved)
  })

  it('goes with the map’s left edge as the side panel closes, when it is on the left', async () => {
    await mountArea()
    const placed = { left: 56, top: 90, width: 300, height: 250 }
    areaWindow().vm.$emit('update:box', placed)
    await flushPromises()
    expect(windowBox()).toEqual(placed)
    vi.mocked(HTMLElement.prototype.getBoundingClientRect).mockReturnValue(
      new DOMRect(0, 68, 1444, 800),
    )
    elementSize.resize({ width: 1444, height: 800 })
    await flushPromises()
    expect(windowBox()).toEqual({ ...placed, left: 12 })
  })

  describe('resizing the area on the main map', () => {
    const OUTLINE = { left: 100, top: 100, width: 200, height: 200 }
    const corners = () => wrapper.findComponent(CommsMeshAreaCorners)

    it('has corners only on an outline that is on show', async () => {
      const area = await mountArea()
      expect(corners().exists()).toBe(false)
      area.outlineBox.value = OUTLINE
      await flushPromises()
      expect(corners().props()).toMatchObject({
        outline: OUTLINE,
        room: { left: 44, top: 68, width: 1400, height: 800 },
      })
    })

    it('gives the window the area’s new shape, and leaves the keyboard on the corner', async () => {
      const area = await mountArea()
      area.outlineBox.value = OUTLINE
      await flushPromises()
      const larger = { ...OUTLINE, width: 220 }
      corners().vm.$emit('resize', larger)
      expect(area.previewResize).toHaveBeenCalledWith(larger)
      const corner = corners().get('button').element
      corner.focus()
      area.finishResize.mockImplementation(() => {
        area.framed.value = OTHER_AREA
      })
      corners().vm.$emit('resized')
      await flushPromises()
      // 494 by 274 px of map becomes 368 square, still in the top right.
      expect(area.finishResize).toHaveBeenCalledExactlyOnceWith({
        left: 1432 - 384,
        top: 80,
        width: 384,
        height: 384,
      })
      expect(document.activeElement).toBe(corner)
      // One drawn afresh still takes the keyboard to its window.
      area.framed.value = AREA
      await flushPromises()
      expect(document.activeElement).toBe(areaWindow().element)
    })

    it('leaves it be if the outline has gone by the time the corner is let go', async () => {
      const area = await mountArea()
      area.outlineBox.value = OUTLINE
      await flushPromises()
      const shownCorners = corners()
      area.outlineBox.value = null
      shownCorners.vm.$emit('resized')
      expect(area.finishResize).not.toHaveBeenCalled()
    })
  })

  describe('with the key open', () => {
    it('moves aside for it, and back when it is closed', async () => {
      await mountArea()
      const opened = windowBox()
      await showKey()
      // 16 px from the key.
      expect(windowBox()).toEqual({ ...opened, left: 1100 - 16 - 510 })
      expect(areaWindow().props('room')).toMatchObject({ left: 56, width: 1100 - 16 - 56 })
      await wrapper.setProps({ isKeyShown: false })
      await flushPromises()
      expect(windowBox()).toEqual(opened)
    })

    it('stays where it is if the key is not in its way', async () => {
      const below = { left: 1100, top: 520, width: 300, height: 250 }
      useCommsStore().setMeshArea(AREA, below)
      await mountArea()
      await showKey()
      expect(windowBox()).toEqual(below)
      expect(areaWindow().props('room')).toMatchObject({ width: 1376 })
    })

    it('stays where it is if the key can’t be found', async () => {
      await mountArea()
      const opened = windowBox()
      await wrapper.setProps({ isKeyShown: true })
      await flushPromises()
      expect(windowBox()).toEqual(opened)
    })
  })

  it('has its outline shown and hidden on the main map', async () => {
    const store = useCommsStore()
    await mountArea()
    expect(areaWindow().props('isOutlineShown')).toBe(false)
    areaWindow().vm.$emit('toggleOutline')
    await flushPromises()
    expect(store.meshArea.isOutlineShown).toBe(true)
    expect(areaWindow().props('isOutlineShown')).toBe(true)
    areaWindow().vm.$emit('toggleOutline')
    expect(store.meshArea.isOutlineShown).toBe(false)
  })

  it('passes on what its map shows, and fades while another area is drawn', async () => {
    const area = await mountArea()
    const areaMap = wrapper.findComponent(CommsMeshAreaMap)
    expect(areaMap.props('area')).toEqual(AREA)
    areaMap.vm.$emit('view', OTHER_AREA)
    expect(area.showView).toHaveBeenCalledExactlyOnceWith(OTHER_AREA)
    areaMap.vm.$emit('settled', AREA)
    expect(area.keepView).toHaveBeenCalledExactlyOnceWith(AREA)
    expect(areaWindow().props('isFaded')).toBe(false)
    area.isDrawing.value = true
    await flushPromises()
    expect(areaWindow().props('isFaded')).toBe(true)
  })

  it.each([
    ['its button', false, MESH_AREA_BUTTON_ID],
    ['MAP LAYERS, when that is folded over its button', true, MAP_LAYERS_BUTTON_ID],
  ])('gives the keyboard back to %s when closed', async (_which, isFolded, focusedId) => {
    for (const id of [MAP_LAYERS_BUTTON_ID, MESH_AREA_BUTTON_ID]) {
      const railButton = document.createElement('button')
      railButton.id = id
      // As out of sight, a button can't be focused.
      railButton.disabled = isFolded && id === MESH_AREA_BUTTON_ID
      document.body.append(railButton)
    }
    const area = await mountArea()
    areaWindow().vm.$emit('close')
    await flushPromises()
    expect(area.close).toHaveBeenCalledOnce()
    expect(areaWindow().exists()).toBe(false)
    expect(document.activeElement?.id).toBe(focusedId)
  })

  it('closes with neither button there', async () => {
    const area = await mountArea()
    areaWindow().vm.$emit('close')
    expect(area.close).toHaveBeenCalledOnce()
  })

  it('has no accessibility violations', async () => {
    const area = await mountArea()
    area.isDrawing.value = true
    await flushPromises()
    expect(await axe(wrapper.element.parentElement!)).toHaveNoViolations()
  })
})
