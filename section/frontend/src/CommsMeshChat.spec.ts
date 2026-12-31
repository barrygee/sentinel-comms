import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import MeshChat from '@sentinel/meshcore/messages/MeshChat.vue'
import { useMeshMessagesStore } from '@sentinel/meshcore/stores/meshMessagesStore'
import { useMeshPaneStore } from '@sentinel/meshcore/stores/meshPaneStore'
import { fakeElementSize } from '@sentinel/meshcore/testing/elementSize'
import { meshMessage, meshSending } from '@sentinel/meshcore/testing/meshFixtures'
import { shownSidebarPane } from '@sentinel/shell-api/composables/shownSidebarPane'
import CommsMeshChat from './CommsMeshChat.vue'
import { useCommsStore } from './stores/comms'

/**
 * The mesh's chat in the sidebar's FILTER pane. What matters: it is there only while it can be
 * seen, as what it shows counts as read, and the messages are read all the while.
 */

let wrapper: VueWrapper
let pane: HTMLElement
const fetchMock = vi.fn()
const chat = () => wrapper.findComponent(MeshChat)
const messageReads = () =>
  fetchMock.mock.calls.filter(([url]) => String(url).includes('/messages')).length

beforeEach(async () => {
  setActivePinia(createPinia())
  fakeElementSize(386, 600)
  fetchMock
    .mockReset()
    .mockImplementation(async (url: unknown) =>
      Response.json(
        String(url).includes('/messages') ? { messages: [meshMessage(1)] } : meshSending(),
      ),
    )
  vi.stubGlobal('fetch', fetchMock)
  pane = document.createElement('div')
  pane.id = 'msb-pane-search'
  document.body.append(pane)
  shownSidebarPane.value = 'search'
  wrapper = mount(CommsMeshChat)
  await flushPromises()
})
afterEach(() => {
  wrapper.unmount()
  pane.remove()
  shownSidebarPane.value = null
  vi.unstubAllGlobals()
})

describe('CommsMeshChat', () => {
  it('reads the messages before it is opened, so they are there when it is', () => {
    expect(chat().exists()).toBe(false)
    expect(messageReads()).toBe(1)
    expect(useMeshMessagesStore().messages).toHaveLength(1)
  })

  it('fills the FILTER pane with the kind that is chosen', async () => {
    useMeshPaneStore().openPane = 'direct'
    await flushPromises()
    expect(chat().props('kind')).toBe('direct')
    expect(pane.contains(chat().element)).toBe(true)
    for (const otherPane of ['traffic', 'nodes', null] as const) {
      useMeshPaneStore().openPane = otherPane
      await flushPromises()
      expect(chat().exists()).toBe(false)
    }
  })

  it.each([null, 'alerts'] as const)(
    'is not there, reading out of sight, while the sidebar shows %s',
    async (shownPane) => {
      useMeshPaneStore().openPane = 'channels'
      shownSidebarPane.value = shownPane
      await flushPromises()
      expect(chat().exists()).toBe(false)
      shownSidebarPane.value = 'search'
      await flushPromises()
      expect(chat().props('kind')).toBe('channels')
    },
  )

  it('reads the messages again once the chat has changed them', async () => {
    useMeshPaneStore().openPane = 'channels'
    await flushPromises()
    const readsBefore = messageReads()
    chat().vm.$emit('changed')
    await flushPromises()
    expect(messageReads()).toBe(readsBefore + 1)
  })

  it('gives the chat the operator’s favourites and order, and saves what they change', async () => {
    const saved = { favourites: ['channel:#b'], channelOrder: [] }
    useCommsStore().meshArrangement = saved
    useMeshPaneStore().openPane = 'channels'
    await flushPromises()
    expect(useMeshMessagesStore().arrangement).toEqual(saved)
    const changed = { favourites: [], channelOrder: ['channel:#a'] }
    chat().vm.$emit('arranged', changed)
    await flushPromises()
    expect(useCommsStore().meshArrangement).toEqual(changed)
    const [url, request] = fetchMock.mock.calls.at(-1)!
    expect(String(url)).toContain('/api/settings/comms/meshArrangement')
    expect(JSON.parse(request.body)).toEqual({ value: changed })
  })

  it('uncovers the map on a phone when a route is asked for on it', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }))
    useMeshPaneStore().openPane = 'channels'
    await flushPromises()
    const onHide = vi.fn()
    document.addEventListener('sentinel:hide-sidebar', onHide, { once: true })
    chat().vm.$emit('replay')
    expect(onHide).toHaveBeenCalledOnce()
  })
})
