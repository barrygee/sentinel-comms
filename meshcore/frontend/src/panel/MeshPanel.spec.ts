import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { axe } from 'jest-axe'
import type { MeshApi } from '../api/meshApi'
import type { MeshPacketPage, MeshSourceStatus, MeshStatus } from '../api/meshTypes'
import { useMeshLogStore } from '../stores/meshLogStore'
import { useMeshMessagesStore } from '../stores/meshMessagesStore'
import { useMeshStore } from '../stores/meshStore'
import { deferred } from '../testing/deferred'
import { fakeElementSize } from '../testing/elementSize'
import {
  meshMessage,
  meshNode,
  meshPacket,
  meshPacketDetail,
  meshPacketPage,
  meshSending,
  meshSource,
  routeStop,
  travelled,
} from '../testing/meshFixtures'
import MeshPanel from './MeshPanel.vue'

/**
 * The panel under the map as a whole. What matters: every tab can be reached and
 * says what is new in it, it says why it is empty in terms the operator can act
 * on, a failed read can be tried again, and it never takes the whole map.
 */

const WIDE = 1_200
const NARROW = 375
const ROOM_HEIGHT = 800

function status(overrides: Partial<MeshStatus> = {}): MeshStatus {
  return {
    configured: false,
    configError: null,
    bluetoothPinEntry: 'sentinel',
    sources: [],
    ...overrides,
  }
}
const listening = (...sources: Partial<MeshSourceStatus>[]) =>
  status({ configured: true, sources: sources.map(meshSource) })
const LIVE = listening({})

let panel: VueWrapper
let layout: ReturnType<typeof fakeElementSize>

interface PanelOptions {
  meshStatus?: MeshStatus | null
  hashes?: string[]
  listPackets?: ReturnType<typeof vi.fn<MeshApi['listPackets']>>
  width?: number
  height?: number | null
}

async function mountPanel({
  meshStatus = LIVE,
  hashes = [],
  listPackets = vi.fn<MeshApi['listPackets']>(async () =>
    meshPacketPage(
      hashes.map((hash) =>
        meshPacket(hash, { receivedAt: Date.now(), route: travelled(routeStop('ab', [1, 2])) }),
      ),
    ),
  ),
  width = WIDE,
  height = null,
}: PanelOptions = {}) {
  layout = fakeElementSize(width, ROOM_HEIGHT)
  useMeshStore().streamState = 'live'
  const api = {
    listPackets,
    getPacket: async (hash: string) => meshPacketDetail(hash),
    listMessages: vi.fn<MeshApi['listMessages']>(async () => [meshMessage(1)]),
    getSending: async () => meshSending(),
    sendMessage: vi.fn<MeshApi['sendMessage']>(async () => meshMessage(2)),
    signInToSend: vi.fn<MeshApi['signInToSend']>(),
    setChannelScope: vi.fn<MeshApi['setChannelScope']>(),
    addScope: vi.fn<MeshApi['addScope']>(),
  }
  panel = mount(MeshPanel, {
    props: { api, status: meshStatus, ground: 'dark', height },
    attachTo: document.body,
  })
  await flushPromises()
  return api
}

const button = (name: string) =>
  panel
    .findAll('button')
    .find((found) => (found.attributes('aria-label') ?? found.text()) === name)!
const tab = (name: string) =>
  panel.findAll<HTMLElement>('[role="tab"]').find((found) => found.text().startsWith(name))!
async function openTab(name: string): Promise<void> {
  await tab(name).trigger('click')
  await flushPromises()
}
const message = () => panel.get('.mesh-traffic-message').text()
const packetRows = () => panel.findAll('.mesh-packet-list li')
const search = () => panel.find<HTMLInputElement>('input[type="search"]')
const shownHeight = () => (panel.element as HTMLElement).style.height

beforeEach(() => {
  setActivePinia(createPinia())
})
afterEach(() => {
  panel.unmount()
  vi.unstubAllGlobals()
})

describe('the traffic', () => {
  it.each([
    ['before the first status', null, 'Checking the MeshCore sources…'],
    ['with no source', status(), 'No MeshCore source is set.'],
    [
      'with refused settings',
      status({ configError: 'bad' }),
      'The MeshCore settings can’t be used.',
    ],
    ['while it connects', listening({ state: 'connecting' }), 'Connecting…'],
    [
      'with a source it can’t reach',
      listening({ state: 'reconnecting', error: 'the host name was not found' }),
      'Can’t reach Shed: the host name was not found. Trying again.',
    ],
    [
      'with a source that gives no reason',
      listening({ state: 'reconnecting' }),
      'Can’t reach Shed: no answer. Trying again.',
    ],
    [
      'with one source up and another down',
      listening({ state: 'reconnecting' }, {}),
      'No packets heard yet.',
    ],
  ])('says why it is empty %s', async (_label, meshStatus, expected) => {
    await mountPanel({ meshStatus })
    expect(message()).toBe(expected)
    expect(panel.get('.mesh-traffic-message').attributes('role')).toBe('status')
  })

  it('says so while it is read, then what found nothing', async () => {
    const answer = deferred<MeshPacketPage>()
    await mountPanel({
      listPackets: vi.fn<MeshApi['listPackets']>().mockReturnValue(answer.promise),
    })
    expect(message()).toBe('Reading the packets…')
    answer.resolve(meshPacketPage())
    await flushPromises()
    expect(message()).toBe('No packets heard yet.')
    useMeshLogStore().toggleKind('trace')
    await flushPromises()
    expect(message()).toBe('No packets match the filters.')
  })

  it('offers to try a failed read again', async () => {
    const listPackets = vi
      .fn<MeshApi['listPackets']>()
      .mockRejectedValueOnce(new Error('down'))
      .mockResolvedValue(meshPacketPage([meshPacket('aa', { receivedAt: Date.now() })]))
    await mountPanel({ listPackets })
    expect(message()).toBe('The packets can’t be read.')
    await button('Try again').trigger('click')
    await flushPromises()
    expect(message()).toBe('')
    expect(button('Try again')).toBeUndefined()
    expect(packetRows()).toHaveLength(1)
  })

  it('looks further back when asked, and says there is more until then', async () => {
    const listPackets = vi
      .fn<MeshApi['listPackets']>()
      .mockResolvedValue(meshPacketPage([meshPacket('old', { receivedAt: 5 })]))
      .mockResolvedValueOnce(meshPacketPage([meshPacket('new', { receivedAt: 9 })], 7))
    await mountPanel({ listPackets })
    expect(tab('Traffic').text()).toBe('Traffic 1+')
    await button('Show older packets').trigger('click')
    await flushPromises()
    expect(listPackets).toHaveBeenLastCalledWith(expect.objectContaining({ until: 7 }))
    expect(packetRows()).toHaveLength(2)
    expect(tab('Traffic').text()).toBe('Traffic 2')
    expect(button('Show older packets')).toBeUndefined()
  })

  it('unfolds its filters from the header, which says how many are on', async () => {
    await mountPanel()
    const filters = () => panel.find('[role="group"][aria-label="Filter traffic"]')
    expect(button('Filter traffic').attributes('aria-expanded')).toBe('false')
    expect(filters().exists()).toBe(false)
    await button('Filter traffic').trigger('click')
    expect(filters().exists()).toBe(true)
    useMeshLogStore().toggleKind('trace')
    await flushPromises()
    expect(button('Filter traffic (1 on)').attributes('aria-expanded')).toBe('true')
    await openTab('Nodes')
    expect(button('Filter traffic (1 on)')).toBeUndefined()
  })

  it('says which node it is for, what it did, and goes back to all', async () => {
    useMeshStore().setNodes([meshNode('ab', { name: 'Hilltop' })])
    await mountPanel({ hashes: ['aa'] })
    const chosen = () => panel.get('.mesh-log-node')
    expect(chosen().text()).toBe('')
    useMeshLogStore().showPacketsOf('node', 'ab')
    await flushPromises()
    expect(chosen().get('[role="status"]').text()).toBe('Hilltop')
    expect(button('All').attributes('aria-pressed')).toBe('true')
    expect(panel.get('.mesh-packet-row-part').text()).toBe('Passed on ·')
    expect(await axe(panel.element)).toHaveNoViolations()
    await button('Sent').trigger('click')
    expect(useMeshLogStore().nodeFilters).toMatchObject({ node: null, sender: 'ab' })
    expect(button('Sent').attributes('aria-pressed')).toBe('true')
    await button('Show all traffic').trigger('click')
    expect(useMeshLogStore().activeFilterCount).toBe(0)
    expect(chosen().text()).toBe('')
  })

  it('names a node it doesn’t know by the start of its key', async () => {
    await mountPanel()
    useMeshLogStore().showPacketsOf('node', '0123456789')
    await flushPromises()
    expect(panel.get('.mesh-log-node-name').text()).toBe('01234567')
  })
})

describe('the tabs', () => {
  it('come in the order traffic, channels, direct, nodes, and say how much is in them', async () => {
    useMeshStore().setNodes([meshNode('ab'), meshNode('cd')])
    await mountPanel({ hashes: ['aa'] })
    expect(panel.findAll('[role="tab"]').map((found) => found.text())).toEqual([
      'Traffic 1',
      'Channels',
      'Direct',
      'Nodes 2',
    ])
  })

  it('show one thing at a time, which the tab names', async () => {
    await mountPanel()
    for (const [name, contents] of [
      ['Channels', '.mesh-conversations'],
      ['Direct', '.mesh-conversations'],
      ['Nodes', '.mesh-node-list'],
      ['Traffic', '.mesh-packet-list'],
    ] as const) {
      await openTab(name)
      const selected = panel.findAll('[role="tab"][aria-selected="true"]')
      expect(selected.map((found) => found.text())).toEqual([expect.stringMatching(name)])
      const body = panel.get('[role="tabpanel"]')
      expect(selected[0]!.attributes('aria-controls')).toBe(body.attributes('id'))
      expect(body.attributes('aria-labelledby')).toBe(selected[0]!.attributes('id'))
      expect(body.find(contents).exists()).toBe(true)
    }
  })

  it('are moved between by keyboard, with one of them in the Tab order', async () => {
    await mountPanel()
    tab('Traffic').element.focus()
    await tab('Traffic').trigger('keydown', { key: 'ArrowRight' })
    expect(document.activeElement).toBe(tab('Channels').element)
    expect(useMeshLogStore().panelTab).toBe('channels')
    const inTabOrder = panel.findAll('[role="tab"][tabindex="0"]')
    expect(inTabOrder.map((found) => found.text())).toEqual(['Channels'])
  })

  it('count the messages nobody has read, until they are', async () => {
    await mountPanel()
    const store = useMeshMessagesStore()
    store.messages = [meshMessage(3), meshMessage(2), meshMessage(1)]
    await flushPromises()
    expect(tab('Channels').text()).toBe('Channels 2 unread')
    expect(tab('Direct').text()).toBe('Direct')
    await openTab('Channels')
    expect(tab('Channels').text()).toBe('Channels')
  })

  it('go to the traffic when one node’s is wanted', async () => {
    useMeshStore().setNodes([meshNode('ab', { name: 'Hilltop' })])
    await mountPanel({ hashes: ['aa'] })
    await openTab('Nodes')
    await panel.get('.mesh-node-list li button').trigger('click')
    await button('Passed on').trigger('click')
    expect(tab('Traffic').attributes('aria-selected')).toBe('true')
    expect(useMeshLogStore().nodeFilters.via).toBe('ab')
  })

  it('read the messages again once one is sent', async () => {
    const api = await mountPanel()
    await openTab('Channels')
    const readsBefore = api.listMessages.mock.calls.length
    await panel.get('textarea').setValue('hello')
    await panel.get('form').trigger('submit')
    await flushPromises()
    expect(api.sendMessage).toHaveBeenCalledOnce()
    expect(api.listMessages.mock.calls.length).toBe(readsBefore + 1)
  })
})

describe('the search', () => {
  it('looks through the tab on show, and each keeps its own', async () => {
    useMeshStore().setNodes([meshNode('ab', { name: 'Hilltop' }), meshNode('cd', { name: 'Shed' })])
    await mountPanel({ hashes: ['aa'] })
    expect(search().attributes('aria-label')).toBe('Search traffic')
    await search().setValue('zebra')
    expect(message()).toBe('No packet matches the search.')
    expect(packetRows()).toHaveLength(0)
    await openTab('Nodes')
    expect(search().attributes('aria-label')).toBe('Search nodes')
    expect(search().element.value).toBe('')
    await search().setValue('hill')
    expect(panel.findAll('.mesh-node-list li')).toHaveLength(1)
    await openTab('Channels')
    expect(search().attributes('aria-label')).toBe('Search channels')
    await openTab('Direct')
    expect(search().attributes('aria-label')).toBe('Search contacts')
    await openTab('Traffic')
    expect(search().element.value).toBe('zebra')
  })

  it('gives way to a conversation that has taken its list’s place', async () => {
    await mountPanel({ width: NARROW })
    await openTab('Channels')
    expect(search().exists()).toBe(true)
    await panel.get('.mesh-conversation-row').trigger('click')
    expect(panel.find('input[type="search"]').exists()).toBe(false)
    layout.resize({ width: WIDE })
    await flushPromises()
    expect(search().exists()).toBe(true)
    expect(panel.find('.mesh-conversation-row').exists()).toBe(true)
  })
})

describe('its height', () => {
  it.each([
    ['suits a wide screen', WIDE, 800, '336px'],
    ['stops growing on a tall wide screen', WIDE, 1_200, '360px'],
    ['is more of a phone', NARROW, 700, '378px'],
    ['keeps some rows in sight on a short screen', WIDE, 400, '230px'],
    ['is never more than three quarters of the map', NARROW, 280, '210px'],
  ])('%s', async (_label, width, roomHeight, expected) => {
    await mountPanel()
    layout.resize({ width, height: roomHeight })
    await flushPromises()
    expect(shownHeight()).toBe(expected)
  })

  it.each([
    [400, '400px'],
    [20, '150px'],
    [5_000, '600px'],
  ])('is what the operator chose, within reason: %i', async (height, expected) => {
    await mountPanel({ height })
    expect(shownHeight()).toBe(expected)
  })

  it('is asked of the host when the edge is moved', async () => {
    await mountPanel({ height: 400 })
    await panel.get('[role="separator"]').trigger('keydown', { key: 'ArrowUp' })
    expect(panel.emitted('update:height')).toEqual([[430]])
  })
})

describe('folding', () => {
  it.each([
    ['a wide screen', WIDE],
    ['a phone', NARROW],
  ])('leaves only the tabs on %s, and any of them opens it', async (_label, width) => {
    await mountPanel({ hashes: ['aa'], width })
    const fold = button('Fold panel')
    expect(fold.attributes('aria-controls')).toBe(panel.get('[role="tabpanel"]').attributes('id'))
    await fold.trigger('click')
    expect(shownHeight()).toBe('')
    expect(panel.find('[role="tabpanel"]').exists()).toBe(false)
    expect(panel.find('[role="separator"]').exists()).toBe(false)
    expect(panel.find('input').exists()).toBe(false)
    expect(tab('Traffic').attributes('aria-controls')).toBeUndefined()
    expect(button('Open panel').attributes('aria-expanded')).toBe('false')
    await openTab('Nodes')
    expect(panel.find('.mesh-node-list').exists()).toBe(true)
    expect(button('Fold panel').attributes('aria-expanded')).toBe('true')
  })

  it('shows the newest packet where there is room, if there is one', async () => {
    await mountPanel()
    await button('Fold panel').trigger('click')
    const latest = () => panel.get('.mesh-panel-latest').text()
    expect(latest()).toBe('')
    const said = { senderName: 'Alice', text: 'Hello', senderTimestamp: 0 }
    useMeshLogStore().receive(meshPacket('a', { receivedAt: Date.now(), message: said }))
    await flushPromises()
    expect(latest()).toMatch(/^\d\d:\d\d:\d\d\s+Alice: Hello$/)
    layout.resize({ width: NARROW })
    await flushPromises()
    expect(panel.find('.mesh-panel-latest').exists()).toBe(false)
  })
})

it('has no accessibility violations in any tab', async () => {
  useMeshStore().setNodes([meshNode('ab')])
  await mountPanel({ hashes: ['aa'] })
  await button('Filter traffic').trigger('click')
  await packetRows()[0]!.get('button').trigger('click')
  await flushPromises()
  expect(await axe(panel.element)).toHaveNoViolations()
  for (const name of ['Channels', 'Direct', 'Nodes']) {
    await openTab(name)
    expect(await axe(panel.element)).toHaveNoViolations()
  }
})
