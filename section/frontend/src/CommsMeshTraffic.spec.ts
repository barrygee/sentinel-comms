import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import type { MeshStatus } from '@sentinel/meshcore/api/meshTypes'
import MeshTrafficPane from '@sentinel/meshcore/log/MeshTrafficPane.vue'
import { useMeshLogStore } from '@sentinel/meshcore/stores/meshLogStore'
import { useMeshPaneStore } from '@sentinel/meshcore/stores/meshPaneStore'
import { useMeshStore } from '@sentinel/meshcore/stores/meshStore'
import { meshPacket, meshPacketPage, meshSource } from '@sentinel/meshcore/testing/meshFixtures'
import { shownSidebarPane } from '@sentinel/shell-api/composables/shownSidebarPane'
import { useThemeStore } from '@sentinel/shell-api/stores/theme'
import CommsMeshTraffic from './CommsMeshTraffic.vue'

/**
 * The mesh's traffic in the sidebar's FILTER pane. What matters: the packets are read with the pane
 * shut too, choosing a node brings them on screen, and on a phone a replay can be seen.
 */

const LISTENING: MeshStatus = {
  configured: true,
  configError: null,
  bluetoothPinEntry: 'sentinel',
  sources: [meshSource({})],
}

let wrapper: VueWrapper
let sidebarPane: HTMLElement
const fetchMock = vi.fn()
const openRequested = vi.fn()
const hideRequested = vi.fn()
const pane = () => wrapper.findComponent(MeshTrafficPane)
const packetReads = () =>
  fetchMock.mock.calls.map(([url]) => String(url)).filter((url) => url.includes('/packets'))

async function mountTraffic(status: MeshStatus | null = LISTENING): Promise<void> {
  wrapper = mount(CommsMeshTraffic, { props: { status } })
  await flushPromises()
}
async function openPane(): Promise<void> {
  useMeshPaneStore().openPane = 'traffic'
  await flushPromises()
}

beforeEach(() => {
  setActivePinia(createPinia())
  useMeshStore().streamState = 'live'
  fetchMock
    .mockReset()
    .mockImplementation(async () =>
      Response.json(meshPacketPage([meshPacket('aa', { receivedAt: 9 })], 7)),
    )
  vi.stubGlobal('fetch', fetchMock)
  sidebarPane = document.createElement('div')
  sidebarPane.id = 'msb-pane-search'
  document.body.append(sidebarPane)
  shownSidebarPane.value = 'search'
  document.addEventListener('comms-open-mesh-traffic', openRequested)
  document.addEventListener('sentinel:hide-sidebar', hideRequested)
})
afterEach(() => {
  wrapper.unmount()
  sidebarPane.remove()
  shownSidebarPane.value = null
  document.removeEventListener('comms-open-mesh-traffic', openRequested)
  document.removeEventListener('sentinel:hide-sidebar', hideRequested)
  openRequested.mockReset()
  hideRequested.mockReset()
  vi.unstubAllGlobals()
})

describe('CommsMeshTraffic', () => {
  it('reads the packets before it is opened, so they are there when it is', async () => {
    await mountTraffic()
    expect(pane().exists()).toBe(false)
    expect(packetReads()).toHaveLength(1)
    expect(useMeshLogStore().shownPackets).toHaveLength(1)
  })

  it('reads nothing until a source is set', async () => {
    await mountTraffic(null)
    expect(packetReads()).toHaveLength(0)
    await wrapper.setProps({ status: LISTENING })
    await flushPromises()
    expect(packetReads()).toHaveLength(1)
  })

  it('fills the FILTER pane while TRAFFIC is chosen, for the map’s theme', async () => {
    useThemeStore().setMapTheme('light')
    await mountTraffic()
    await openPane()
    expect(sidebarPane.contains(pane().element)).toBe(true)
    expect(pane().props()).toMatchObject({ status: LISTENING, ground: 'bright' })
    useMeshPaneStore().openPane = 'channels'
    await flushPromises()
    expect(pane().exists()).toBe(false)
  })

  it.each([null, 'alerts'] as const)('makes way while the sidebar shows %s', async (shownPane) => {
    await mountTraffic()
    await openPane()
    shownSidebarPane.value = shownPane
    await flushPromises()
    expect(pane().exists()).toBe(false)
  })

  it('reads again, and further back, when the pane asks', async () => {
    await mountTraffic()
    await openPane()
    pane().vm.$emit('retry')
    await flushPromises()
    expect(packetReads()).toHaveLength(2)
    expect(packetReads()[1]).not.toContain('until=')
    pane().vm.$emit('olderWanted')
    await flushPromises()
    expect(packetReads()).toHaveLength(3)
    expect(packetReads()[2]).toContain('until=7')
  })

  it('asks for the sidebar when a node is chosen out of its sight, and only then', async () => {
    shownSidebarPane.value = null
    await mountTraffic()
    const log = useMeshLogStore()
    log.showPacketsOf('node', 'ab')
    await flushPromises()
    expect(openRequested).toHaveBeenCalledTimes(1)
    log.clearFilters()
    await flushPromises()
    expect(openRequested).toHaveBeenCalledTimes(1)
    shownSidebarPane.value = 'search'
    await flushPromises()
    log.showPacketsOf('node', 'cd')
    await flushPromises()
    expect(openRequested).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['puts the sidebar away for a replay where it covers the map', true, 1],
    ['stays for a replay beside the map', false, 0],
  ])('%s', async (_label, coversMap, expectedRequests) => {
    const matchMedia = vi.fn(() => ({ matches: coversMap }))
    await mountTraffic()
    await openPane()
    vi.stubGlobal('matchMedia', matchMedia)
    pane().vm.$emit('replay')
    expect(matchMedia).toHaveBeenCalledWith('(max-width: 768px)')
    expect(hideRequested).toHaveBeenCalledTimes(expectedRequests)
  })
})
