import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { axe } from 'jest-axe'
import MeshWorkspace, { MESH_CHAT_BESIDE_MAP_PX } from '@sentinel/meshcore/MeshWorkspace.vue'
import { useMeshMessagesStore } from '@sentinel/meshcore/stores/meshMessagesStore'
import { fakeElementSize } from '@sentinel/meshcore/testing/elementSize'
import { meshSending } from '@sentinel/meshcore/testing/meshFixtures'
import { useThemeStore } from '@sentinel/shell-api/stores/theme'
import CommsMeshWorkspace from './CommsMeshWorkspace.vue'
import { useCommsStore } from './stores/comms'

/**
 * What goes over the mesh's map, as COMMS hosts it. What matters: it follows the map's theme,
 * keeps the sizes the operator chose, moves the map's credit out from under it, and never leaves
 * the chat and the sidebar to crowd the map out between them.
 */

const TOO_NARROW = MESH_CHAT_BESIDE_MAP_PX - 1
let wrapper: VueWrapper
let layout: ReturnType<typeof fakeElementSize>
const onHideSidebar = vi.fn()
const workspace = () => wrapper.getComponent(MeshWorkspace)
const cover = (edge: 'foot' | 'side') =>
  document.documentElement.style.getPropertyValue(`--map-${edge}-cover`)

/** The API with nothing heard and nothing written yet. */
async function answer(url: unknown): Promise<Response> {
  const path = String(url)
  if (path.includes('/packets')) {
    return Response.json({ packets: [], hasMore: false, nextUntil: null })
  }
  if (path.includes('/messages')) return Response.json({ messages: [] })
  return Response.json(meshSending())
}

/** The sidebar's panel, open or not, with the map beside it or under it. */
function setSidebar(isOpen: boolean, isBesideMap = true): void {
  document.body.toggleAttribute('data-sidebar-open', isOpen)
  vi.stubGlobal('matchMedia', () => ({ matches: isBesideMap }))
}

beforeEach(async () => {
  setActivePinia(createPinia())
  layout = fakeElementSize(1_200, 320)
  vi.stubGlobal('fetch', vi.fn(answer))
  setSidebar(false)
  onHideSidebar.mockReset()
  document.addEventListener('sentinel:hide-sidebar', onHideSidebar)
  wrapper = mount(CommsMeshWorkspace, { props: { status: null }, attachTo: document.body })
  await flushPromises()
})
afterEach(() => {
  wrapper.unmount()
  document.removeEventListener('sentinel:hide-sidebar', onHideSidebar)
  document.body.removeAttribute('data-sidebar-open')
  vi.unstubAllGlobals()
})

describe('CommsMeshWorkspace', () => {
  it('is drawn for the map’s theme', async () => {
    const themeStore = useThemeStore()
    themeStore.setMapTheme('light')
    await flushPromises()
    expect(workspace().props('ground')).toBe('bright')
    themeStore.setMapTheme('night')
    await flushPromises()
    expect(workspace().props('ground')).toBe('night')
  })

  it.each([
    ['panelHeight', 'meshPanelHeight'],
    ['chatWidth', 'meshChatWidth'],
  ] as const)(
    'suits its %s to the screen until one is chosen, which is kept',
    async (size, key) => {
      const commsStore = useCommsStore()
      expect(workspace().props(size)).toBeNull()
      workspace().vm.$emit(`update:${size}` as 'update:chatWidth', 420)
      await flushPromises()
      expect(commsStore[key]).toBe(420)
      expect(workspace().props(size)).toBe(420)
      workspace().vm.$emit(`update:${size}` as 'update:chatWidth', null)
      await flushPromises()
      expect(commsStore[key]).toBe(0)
      expect(workspace().props(size)).toBeNull()
    },
  )

  it('says how much of the map it covers, for as long as it is there', async () => {
    expect([cover('foot'), cover('side')]).toEqual(['320px', '0px'])
    useMeshMessagesStore().isChatOpen = true
    layout.resize({ height: 36 })
    await flushPromises()
    expect([cover('foot'), cover('side')]).toEqual(['36px', '400px'])
    wrapper.unmount()
    expect([cover('foot'), cover('side')]).toEqual(['', ''])
  })

  describe('with the sidebar open too', () => {
    const openChat = async () => {
      useMeshMessagesStore().isChatOpen = true
      await flushPromises()
    }

    it('closes the sidebar for the chat when there is no room for both', async () => {
      setSidebar(true)
      layout.resize({ width: TOO_NARROW })
      await flushPromises()
      await openChat()
      expect(onHideSidebar).toHaveBeenCalledOnce()
      expect(useMeshMessagesStore().isChatOpen).toBe(true)
      useMeshMessagesStore().isChatOpen = false
      await flushPromises()
      expect(onHideSidebar).toHaveBeenCalledOnce()
    })

    it.each([
      ['there is room', MESH_CHAT_BESIDE_MAP_PX, true, true],
      ['the sidebar is closed', TOO_NARROW, false, true],
      ['the sidebar is over the map, as on a phone', TOO_NARROW, true, false],
    ])('leaves the sidebar alone when %s', async (_label, width, isOpen, isBesideMap) => {
      setSidebar(isOpen, isBesideMap)
      layout.resize({ width })
      await openChat()
      expect(onHideSidebar).not.toHaveBeenCalled()
    })

    it.each([
      ['closes', 'the sidebar takes its room', true, false],
      ['stays, in the map’s place, when', 'the window itself is narrowed', false, true],
    ])('the chat %s when %s', async (_verb, _label, isSidebarOpen, isChatOpen) => {
      await openChat()
      setSidebar(isSidebarOpen)
      layout.resize({ width: TOO_NARROW })
      await flushPromises()
      expect(useMeshMessagesStore().isChatOpen).toBe(isChatOpen)
    })

    it('the chat stays when there is more room again', async () => {
      layout.resize({ width: TOO_NARROW })
      await openChat()
      setSidebar(true)
      layout.resize({ width: 1_200 })
      await flushPromises()
      expect(useMeshMessagesStore().isChatOpen).toBe(true)
    })
  })

  it('has no accessibility violations', async () => {
    expect(await axe(wrapper.element)).toHaveNoViolations()
  })
})
