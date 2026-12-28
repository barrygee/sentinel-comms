import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { computed, ref, shallowRef } from 'vue'
import { axe } from 'jest-axe'
import { fakeElementSize } from '@sentinel/meshcore/testing/elementSize'
import { shownSidebarPane } from '@sentinel/shell-api/composables/shownSidebarPane'
import { useCommsStore } from '../stores/comms'
import CommsMeshArea from './CommsMeshArea.vue'
import CommsMeshAreaMap from './CommsMeshAreaMap.vue'
import CommsMeshAreaWindow from './CommsMeshAreaWindow.vue'
import { MESH_AREA_BUTTON_ID } from './meshAreaButtonId'
import type { MeshArea } from './useMeshArea'

/** Where the zoomed-in map's window goes: over the page, or pinned in the sidebar's FILTER pane. */

const AREA = { west: 1, south: 55, east: 2, north: 56 }
const OTHER_AREA = { west: 5, south: 55, east: 6, north: 56 }

let wrapper: VueWrapper
let pane: HTMLElement
let elementSize: ReturnType<typeof fakeElementSize>
const showPane = vi.fn()

function fakeArea(framed: typeof AREA | null) {
  const framedArea = shallowRef(framed)
  return {
    framed: framedArea,
    isDrawing: ref(false),
    isOpen: computed(() => framedArea.value !== null),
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

async function mountArea(framed: typeof AREA | null = AREA) {
  const area = fakeArea(framed)
  wrapper = mount(CommsMeshArea, {
    props: { area: area as unknown as MeshArea, meshDrawing: { ground: ref('dark') } as never },
    global: { stubs: { CommsMeshAreaMap: true } },
    attachTo: document.body,
  })
  await flushPromises()
  return area
}
const areaWindow = () => wrapper.findComponent(CommsMeshAreaWindow)
/** Whether the window is there and, if so, whether in the pane. */
const whereItIs = () => {
  if (!areaWindow().exists()) return 'nowhere'
  return pane.contains(areaWindow().element) ? 'pinned' : 'floating'
}
async function showInSidebar(shownPane: typeof shownSidebarPane.value) {
  shownSidebarPane.value = shownPane
  await flushPromises()
}

beforeEach(() => {
  setActivePinia(createPinia())
  localStorage.clear()
  showPane.mockReset()
  vi.stubGlobal('innerWidth', 1280)
  vi.stubGlobal('innerHeight', 720)
  elementSize = fakeElementSize(1000, 600)
  pane = document.createElement('div')
  pane.id = 'msb-pane-search'
  document.body.append(pane)
  shownSidebarPane.value = null
  document.addEventListener('sentinel:show-filter-pane', showPane)
})
afterEach(() => {
  wrapper.unmount()
  document.removeEventListener('sentinel:show-filter-pane', showPane)
  shownSidebarPane.value = null
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
})

describe('CommsMeshArea', () => {
  it('has no window with no area, only how to draw one while drawing', async () => {
    const area = await mountArea(null)
    expect(whereItIs()).toBe('nowhere')
    expect(wrapper.text()).toBe('')
    area.isDrawing.value = true
    await flushPromises()
    expect(wrapper.text()).toContain('Drag over an area')
  })

  it('opens the window beside an area that is drawn, and gives it the keyboard', async () => {
    const area = await mountArea(null)
    vi.spyOn(wrapper.element, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(44, 68, 1000, 600),
    )
    area.framed.value = AREA
    await flushPromises()
    expect(whereItIs()).toBe('floating')
    // On the right, as the area is on the left; both measured from the room's own corner.
    const box = { left: 44 + 488, top: 68 + 12, width: 500, height: 256 }
    expect(areaWindow().props('box')).toEqual(box)
    expect(useCommsStore().meshArea.box).toEqual(box)
    expect(document.activeElement).toBe(areaWindow().element)
  })

  it('opens all the same when the main map can’t say where the area is', async () => {
    const area = fakeArea(AREA)
    area.pageBoxOf.mockReturnValue(null)
    wrapper = mount(CommsMeshArea, {
      props: { area: area as unknown as MeshArea, meshDrawing: {} as never },
      global: { stubs: { CommsMeshAreaMap: true } },
    })
    await flushPromises()
    expect(areaWindow().props('box')).toMatchObject({ left: 488, top: 12, width: 500 })
  })

  it('waits for the room to have a size', async () => {
    elementSize.resize({ width: 0, height: 0 })
    await mountArea()
    expect(whereItIs()).toBe('nowhere')
    expect(useCommsStore().meshArea.box).toBeNull()
    elementSize.resize({ width: 1000, height: 600 })
    await flushPromises()
    expect(whereItIs()).toBe('floating')
  })

  it('opens where it was left, as far as the page now goes, and stays where it is moved', async () => {
    const store = useCommsStore()
    store.setMeshArea(AREA, { left: 1200, top: 50, width: 300, height: 250 })
    await mountArea()
    expect(areaWindow().props('box')).toEqual({ left: 980, top: 50, width: 300, height: 250 })
    const moved = { left: 0, top: 0, width: 300, height: 250 }
    areaWindow().vm.$emit('update:box', moved)
    await flushPromises()
    expect(store.meshArea).toMatchObject({ bounds: AREA, box: moved })
    expect(areaWindow().props('box')).toEqual(moved)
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

  it('gives the keyboard back to the rail’s button when closed', async () => {
    const railButton = document.createElement('button')
    railButton.id = MESH_AREA_BUTTON_ID
    document.body.append(railButton)
    const area = await mountArea()
    areaWindow().vm.$emit('close')
    await flushPromises()
    expect(area.close).toHaveBeenCalledOnce()
    expect(whereItIs()).toBe('nowhere')
    expect(document.activeElement).toBe(railButton)
  })

  describe('pinned', () => {
    it('stays where it was until the sidebar’s pane is open for it', async () => {
      const store = useCommsStore()
      await mountArea()
      expect(store.meshAreaNeedsPane).toBe(false)
      areaWindow().vm.$emit('togglePin')
      await flushPromises()
      expect(showPane).toHaveBeenCalledOnce()
      expect(store.meshAreaNeedsPane).toBe(true)
      expect(whereItIs()).toBe('floating')
      expect(store.meshArea.isPinned).toBe(false)
      await showInSidebar('search')
      expect(whereItIs()).toBe('pinned')
      expect(store.meshArea.isPinned).toBe(true)
      expect(store.meshAreaNeedsPane).toBe(true)
    })

    it('is not pinned by the pane being opened for something else', async () => {
      await mountArea()
      await showInSidebar('search')
      expect(whereItIs()).toBe('floating')
      expect(useCommsStore().meshArea.isPinned).toBe(false)
    })

    it('goes with its pane and comes back with it, then floats again when unpinned', async () => {
      const store = useCommsStore()
      store.setMeshAreaPinned(true)
      shownSidebarPane.value = 'search'
      await mountArea()
      expect(whereItIs()).toBe('pinned')
      await showInSidebar('alerts')
      expect(whereItIs()).toBe('nowhere')
      await showInSidebar('search')
      expect(whereItIs()).toBe('pinned')
      areaWindow().vm.$emit('togglePin')
      await flushPromises()
      expect(whereItIs()).toBe('floating')
      expect(store.meshAreaNeedsPane).toBe(false)
    })

    it('opens its pane for a newly drawn area', async () => {
      useCommsStore().setMeshAreaPinned(true)
      const area = await mountArea()
      expect(showPane).not.toHaveBeenCalled()
      area.framed.value = OTHER_AREA
      await flushPromises()
      expect(showPane).toHaveBeenCalledOnce()
    })

    it('floats on a page with no room for the sidebar beside the map', async () => {
      vi.stubGlobal('innerWidth', 768)
      useCommsStore().setMeshAreaPinned(true)
      shownSidebarPane.value = 'search'
      await mountArea()
      expect(whereItIs()).toBe('floating')
      expect(areaWindow().props('canPin')).toBe(false)
    })

    it('needs its pane no more once the mesh is off the map', async () => {
      const store = useCommsStore()
      store.setMeshAreaPinned(true)
      await mountArea()
      expect(store.meshAreaNeedsPane).toBe(true)
      wrapper.unmount()
      expect(store.meshAreaNeedsPane).toBe(false)
    })
  })

  it('has no accessibility violations', async () => {
    const area = await mountArea()
    area.isDrawing.value = true
    await flushPromises()
    expect(await axe(wrapper.element.parentElement!)).toHaveNoViolations()
  })
})
