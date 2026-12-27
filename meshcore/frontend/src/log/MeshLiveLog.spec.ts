import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount } from '@vue/test-utils'
import { axe } from 'jest-axe'
import type { MeshApi } from '../api/meshApi'
import type { MeshPacketPage, MeshSourceStatus, MeshStatus } from '../api/meshTypes'
import { useMeshLogStore } from '../stores/meshLogStore'
import { useMeshMessagesStore } from '../stores/meshMessagesStore'
import { useMeshStore } from '../stores/meshStore'
import { deferred } from '../testing/deferred'
import {
  meshNode,
  meshPacket,
  meshPacketDetail,
  meshPacketPage,
  meshSource,
  routeStop,
  travelled,
} from '../testing/meshFixtures'
import MeshLiveLog from './MeshLiveLog.vue'

/**
 * The live log as a whole. What matters: it says why it is empty in terms the
 * operator can act on, a failed read can be tried again, and the
 * lists and the scopes work from their buttons.
 */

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

async function mountLog(
  meshStatus: MeshStatus | null = LIVE,
  hashes: string[] = [],
  listPackets = vi.fn<MeshApi['listPackets']>(async () =>
    meshPacketPage(
      hashes.map((hash) =>
        meshPacket(hash, { receivedAt: Date.now(), route: travelled(routeStop('ab', [1, 2])) }),
      ),
    ),
  ),
) {
  useMeshStore().streamState = 'live'
  const api = {
    listPackets,
    getPacket: async (hash: string) => meshPacketDetail(hash),
    listMessages: async () => [],
    getSending: vi.fn<MeshApi['getSending']>(async () => ({
      loginSet: true,
      signedIn: true,
      scopes: ['northeast'],
      radio: null,
    })),
    sendMessage: vi.fn<MeshApi['sendMessage']>(),
    signInToSend: vi.fn<MeshApi['signInToSend']>(),
    setChannelScope: vi.fn<MeshApi['setChannelScope']>(),
    addScope: vi.fn<MeshApi['addScope']>(),
    removeScope: vi.fn<MeshApi['removeScope']>(),
    setDefaultScope: vi.fn<MeshApi['setDefaultScope']>(),
  }
  const log = mount(MeshLiveLog, {
    props: { api, status: meshStatus, ground: 'dark' },
    attachTo: document.body,
  })
  await flushPromises()
  const button = (name: string) =>
    log
      .findAll('button')
      .find((found) => (found.attributes('aria-label') ?? found.text()) === name)!
  return { api, log, button, listPackets, message: () => log.get('.mesh-live-log-message').text() }
}

describe('MeshLiveLog', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    document.body.innerHTML = ''
  })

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
    const { log, message } = await mountLog(meshStatus)
    expect(message()).toBe(expected)
    expect(log.get('.mesh-live-log-message').attributes('role')).toBe('status')
  })

  it('says so while it reads, then what found nothing', async () => {
    const answer = deferred<MeshPacketPage>()
    const { message } = await mountLog(
      LIVE,
      [],
      vi.fn<MeshApi['listPackets']>().mockReturnValue(answer.promise),
    )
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
    const { log, button, message } = await mountLog(LIVE, [], listPackets)
    expect(message()).toBe('The packets can’t be read.')
    await button('Try again').trigger('click')
    await flushPromises()
    expect(message()).toBe('')
    expect(button('Try again')).toBeUndefined()
    expect(log.findAll('.mesh-packet-list li')).toHaveLength(1)
  })

  it('goes to the nodes, and back when one’s packets are wanted', async () => {
    useMeshStore().setNodes([meshNode('ab', { name: 'Hilltop' })])
    const { log, button } = await mountLog(LIVE, ['aa'])
    await button('Nodes').trigger('click')
    expect(button('Nodes').attributes('aria-pressed')).toBe('true')
    expect(log.find('.mesh-packet-list').exists()).toBe(false)
    await log.get('.mesh-node-list li button').trigger('click')
    await button('Passed on').trigger('click')
    expect(button('All traffic').attributes('aria-pressed')).toBe('true')
    expect(useMeshLogStore().nodeFilters.via).toBe('ab')
    await button('Nodes').trigger('click')
    await button('All traffic').trigger('click')
    expect(log.find('.mesh-packet-list').exists()).toBe(true)
  })

  it('says which node it is for once one is clicked on the map, and goes back to all', async () => {
    useMeshStore().setNodes([meshNode('ab', { name: 'Hilltop' })])
    const { log, button } = await mountLog(LIVE, ['aa'])
    const chosen = () => log.get('.mesh-log-node')
    expect(chosen().text()).toBe('')
    expect(button('Show all')).toBeUndefined()
    useMeshLogStore().showPacketsOf('node', 'ab')
    await flushPromises()
    expect(chosen().get('[role="status"]').text()).toBe('HilltopSent, passed on and received')
    expect(log.get('.mesh-packet-row-part').text()).toBe('Passed on')
    expect(await axe(log.element)).toHaveNoViolations()
    await button('Show all').trigger('click')
    expect(useMeshLogStore().nodeFilters.node).toBeNull()
    expect(chosen().text()).toBe('')
  })

  it('names a node it doesn’t know by the start of its key', async () => {
    const { log } = await mountLog()
    useMeshLogStore().showPacketsOf('node', '0123456789')
    await flushPromises()
    expect(log.get('.mesh-log-node-name').text()).toBe('01234567')
  })

  it('looks further back when asked', async () => {
    const listPackets = vi
      .fn<MeshApi['listPackets']>()
      .mockResolvedValue(meshPacketPage([meshPacket('old', { receivedAt: 5 })]))
      .mockResolvedValueOnce(meshPacketPage([meshPacket('new', { receivedAt: 9 })], 7))
    const { log, button } = await mountLog(LIVE, [], listPackets)
    await button('Show older packets').trigger('click')
    await flushPromises()
    expect(listPackets).toHaveBeenLastCalledWith(expect.objectContaining({ until: 7 }))
    expect(log.findAll('.mesh-packet-list li')).toHaveLength(2)
    expect(button('Show older packets')).toBeUndefined()
  })

  it('goes to the messages', async () => {
    const { log, button } = await mountLog()
    await button('Channels').trigger('click')
    await flushPromises()
    expect(button('Channels').attributes('aria-pressed')).toBe('true')
    expect(log.find('.mesh-conversation-list').exists()).toBe(true)
  })

  it('searches each list from the top, and keeps each one’s search', async () => {
    useMeshStore().setNodes([meshNode('ab', { name: 'Hilltop' }), meshNode('cd', { name: 'Shed' })])
    const { log, button, message } = await mountLog(LIVE, ['aa'])
    const search = () => log.get<HTMLInputElement>('input[type="search"]')
    expect(log.get('section').element.firstElementChild!.contains(search().element)).toBe(true)
    expect(search().attributes('aria-label')).toBe('Search packets')
    await search().setValue('zebra')
    expect(message()).toBe('No packet matches the search.')
    expect(log.findAll('.mesh-packet-list li')).toHaveLength(0)
    await button('Nodes').trigger('click')
    expect(search().attributes('aria-label')).toBe('Search nodes')
    expect(search().element.value).toBe('')
    await search().setValue('hill')
    expect(log.findAll('.mesh-node-list li')).toHaveLength(1)
    await button('All traffic').trigger('click')
    expect(search().element.value).toBe('zebra')
    await search().setValue('')
    expect(log.findAll('.mesh-packet-list li')).toHaveLength(1)
  })

  it('leaves a conversation open while the list is searched', async () => {
    const { log, button } = await mountLog()
    await button('Channels').trigger('click')
    await flushPromises()
    const search = log.get('input[type="search"]')
    expect(search.attributes('aria-label')).toBe('Search conversations')
    useMeshMessagesStore().openKey = 'channel:#test'
    await search.setValue('ali')
    expect(useMeshMessagesStore().openKey).toBe('channel:#test')
  })

  it('folds the choice of list away, and names it in the title', async () => {
    const { log, button } = await mountLog()
    const title = button('View (All traffic)')
    const choices = log.get(`[id="${title.attributes('aria-controls')}"]`)
    expect(log.get('section').attributes('aria-label')).toBe('Mesh traffic')
    expect(title.text()).toBe('View (All traffic)')
    expect(title.attributes('aria-expanded')).toBe('false')
    expect(choices.isVisible()).toBe(false)
    await title.trigger('click')
    expect(choices.isVisible()).toBe(true)
    await button('Nodes').trigger('click')
    expect(title.text()).toBe('View (Nodes)')
    expect(choices.isVisible()).toBe(true)
  })

  it('shows all of it for All traffic, whatever it was narrowed to', async () => {
    const { button } = await mountLog(LIVE, ['aa'])
    const log = useMeshLogStore()
    log.toggleKind('trace')
    log.filterByNode('node', 'ab')
    await button('Nodes').trigger('click')
    expect(log.activeFilterCount).toBe(2)
    await button('All traffic').trigger('click')
    expect(log.activeFilterCount).toBe(0)
  })

  it('has no accessibility violations, listing packets or nodes', async () => {
    useMeshStore().setNodes([meshNode('ab')])
    const { log, button } = await mountLog(LIVE, ['aa'])
    await button('Filter traffic').trigger('click')
    await log.get('.mesh-packet-list li button').trigger('click')
    await flushPromises()
    expect(await axe(log.element)).toHaveNoViolations()
    await button('Nodes').trigger('click')
    await log.get('.mesh-node-list li button').trigger('click')
    expect(await axe(log.element)).toHaveNoViolations()
  })
})
