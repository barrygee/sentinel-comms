import { beforeEach, describe, expect, it } from 'vitest'
import { watch } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount } from '@vue/test-utils'
import { axe } from 'jest-axe'
import type { MeshSourceStatus, MeshStatus } from '../api/meshTypes'
import { useMeshLogStore } from '../stores/meshLogStore'
import { useMeshPaneStore } from '../stores/meshPaneStore'
import { useMeshStore } from '../stores/meshStore'
import {
  meshHearing,
  meshNode,
  meshPacket,
  meshPacketDetail,
  meshPacketPage,
  meshSource,
  routeStop,
  travelled,
} from '../testing/meshFixtures'
import MeshTrafficPane from './MeshTrafficPane.vue'

/**
 * The traffic, as the host puts it beside the map. What matters: it says why it is empty in terms
 * the operator can act on, a failed read can be tried again, and what narrows it is always in sight.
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

const HILLTOP = routeStop('ab', [1, 2])
const SHED = routeStop('cd', [3, 4], { kind: 'observer' })

function mountPane(meshStatus: MeshStatus | null = listening({})) {
  const pane = mount(MeshTrafficPane, {
    props: {
      api: {
        getPacket: async (hash: string) =>
          meshPacketDetail(hash, { hearings: [meshHearing({ route: travelled(HILLTOP, SHED) })] }),
      },
      status: meshStatus,
      ground: 'dark',
    },
    attachTo: document.body,
  })
  const button = (name: string) =>
    pane
      .findAll('button')
      .find((found) => (found.attributes('aria-label') ?? found.text()) === name)!
  const message = () => pane.get('.mesh-traffic-message').text()
  const packetRows = () => pane.findAll('.mesh-packet-list li')
  return { pane, button, message, packetRows }
}

/** Fill the log, as the host does. */
function hear(hashes: string[], nextUntil: number | null = null): void {
  useMeshLogStore().finishRead(
    meshPacketPage(
      hashes.map((hash) => meshPacket(hash, { receivedAt: Date.now(), route: travelled(HILLTOP) })),
      nextUntil,
    ),
  )
}

beforeEach(() => {
  setActivePinia(createPinia())
  document.body.innerHTML = ''
})

describe('MeshTrafficPane', () => {
  describe('with nothing to list', () => {
    it.each([
      ['it is before the first status', null, 'Checking the MeshCore sources…'],
      ['it is empty with no source', status(), 'No MeshCore source is set.'],
      [
        'with refused settings',
        status({ configError: 'bad' }),
        'The MeshCore settings can’t be used.',
      ],
      ['it is empty while it connects', listening({ state: 'connecting' }), 'Connecting…'],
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
    ])('says why %s', (_label, meshStatus, expected) => {
      hear([])
      const { pane, message } = mountPane(meshStatus)
      expect(message()).toBe(expected)
      expect(pane.get('.mesh-traffic-message').attributes('role')).toBe('status')
    })

    it('says so while it is read, then what found nothing', async () => {
      const log = useMeshLogStore()
      log.beginRead()
      const { message } = mountPane()
      expect(message()).toBe('Reading the packets…')
      hear([])
      await flushPromises()
      expect(message()).toBe('No packets heard yet.')
      log.toggleKind('trace')
      await flushPromises()
      expect(message()).toBe('No packets match the filters.')
    })

    it('asks the host to try a failed read again', async () => {
      useMeshLogStore().failRead()
      const { pane, button, message } = mountPane()
      expect(message()).toBe('The packets can’t be read.')
      await button('Try again').trigger('click')
      expect(pane.emitted('retry')).toHaveLength(1)
      hear(['aa'])
      await flushPromises()
      expect(message()).toBe('')
      expect(button('Try again')).toBeUndefined()
    })
  })

  it('asks the host for older packets, while there are some', async () => {
    hear(['aa'], 7)
    const { pane, button } = mountPane()
    await button('Show older packets').trigger('click')
    expect(pane.emitted('olderWanted')).toHaveLength(1)
    hear(['aa'])
    await flushPromises()
    expect(button('Show older packets')).toBeUndefined()
  })

  it('tells the host of a replay that was asked for, not of a row being opened', async () => {
    hear(['aa'])
    const { pane, button, packetRows } = mountPane()
    await packetRows()[0]!.get('button').trigger('click')
    await flushPromises()
    expect(pane.emitted('replay')).toBeUndefined()
    await button('Replay on map').trigger('click')
    expect(pane.emitted('replay')).toHaveLength(1)
  })

  it('looks through what is listed', async () => {
    hear(['aa', 'bb'])
    const { pane, message, packetRows } = mountPane()
    const search = pane.get('input[type="search"]')
    expect(search.attributes('aria-label')).toBe('Search traffic')
    expect(pane.get('[role="search"]').element.contains(search.element)).toBe(true)
    expect(packetRows()).toHaveLength(2)
    await search.setValue('zebra')
    expect(message()).toBe('No packet matches the search.')
    expect(packetRows()).toHaveLength(0)
  })

  it('unfolds its filters from a button that says how many are on', async () => {
    const { pane, button } = mountPane()
    const filters = () => pane.find('[role="group"][aria-label="Filter traffic"]')
    expect(button('Filter traffic').attributes('aria-expanded')).toBe('false')
    expect(filters().exists()).toBe(false)
    await button('Filter traffic').trigger('click')
    expect(filters().exists()).toBe(true)
    useMeshLogStore().toggleKind('trace')
    await flushPromises()
    expect(button('Filter traffic (1 on)').attributes('aria-expanded')).toBe('true')
    expect(button('Filter traffic (1 on)').classes()).toContain('mesh-traffic-pane-filter--on')
  })

  it('brings the filters into sight when they are unfolded, and holds still as they fold', async () => {
    const { pane, button } = mountPane()
    const scroller = pane.get('.mesh-traffic').element
    scroller.scrollTop = 400
    await button('Filter traffic').trigger('click')
    expect(scroller.scrollTop).toBe(0)
    scroller.scrollTop = 300
    await button('Filter traffic').trigger('click')
    expect(scroller.scrollTop).toBe(300)
  })

  it('says which node it is for in place of the search, and what it did', async () => {
    useMeshStore().setNodes([meshNode('ab', { name: 'Hilltop' })])
    hear(['aa'])
    const { pane, button, packetRows } = mountPane()
    const search = () => pane.find<HTMLInputElement>('input[type="search"]')
    const announced = () => pane.get('.mesh-list-pane > [role="status"]').text()
    await search().setValue('nothing like it')
    expect(packetRows()).toHaveLength(0)
    expect(announced()).toBe('')
    useMeshLogStore().showPacketsOf('node', 'ab')
    await flushPromises()
    expect(search().exists()).toBe(false)
    expect(pane.get('h2').text()).toBe('Hilltop')
    expect(announced()).toBe('Hilltop')
    // What was searched for before can't be seen now, so it hides nothing.
    expect(packetRows()).toHaveLength(1)
    expect(button('All').attributes('aria-pressed')).toBe('true')
    expect(pane.get('.mesh-packet-row-part').text()).toBe('Passed on ·')
    expect(await axe(pane.element)).toHaveNoViolations()
    await button('Sent').trigger('click')
    expect(useMeshLogStore().nodeFilters).toMatchObject({ node: null, sender: 'ab' })
    expect(button('Sent').attributes('aria-pressed')).toBe('true')
  })

  it('goes back from the node to what was there, with the keyboard still in the pane', async () => {
    useMeshStore().setNodes([meshNode('ab', { name: 'Hilltop' })])
    const { pane, button } = mountPane()
    await pane.get('input[type="search"]').setValue('alice')
    useMeshLogStore().showPacketsOf('node', 'ab')
    await flushPromises()
    await button('Unselect Hilltop').trigger('click')
    await flushPromises()
    expect(useMeshLogStore().activeFilterCount).toBe(0)
    expect(button('Sent')).toBeUndefined()
    expect(pane.get<HTMLInputElement>('input[type="search"]').element.value).toBe('alice')
    expect(document.activeElement).toBe(button('Filter traffic').element)
  })

  it('goes back from the node to another list, which takes its own place', async () => {
    useMeshPaneStore().openPane = 'nodes'
    const { pane, button } = mountPane()
    useMeshLogStore().showPacketsOf('node', '0123456789')
    await flushPromises()
    const back = button('Unselect 01234567')
    // As the host does once another list is open.
    watch(
      () => useMeshPaneStore().openPane,
      () => pane.unmount(),
      { flush: 'sync' },
    )
    await back.trigger('click')
    await flushPromises()
    expect(useMeshPaneStore().openPane).toBe('nodes')
    expect(useMeshLogStore().chosenNode).toBeNull()
  })

  it('names a node it doesn’t know by the start of its key', async () => {
    const { pane } = mountPane()
    useMeshLogStore().showPacketsOf('node', '0123456789')
    await flushPromises()
    expect(pane.get('h2').text()).toBe('01234567')
  })

  it('has no accessibility violations with its filters and a packet open', async () => {
    useMeshStore().setNodes([meshNode('ab')])
    hear(['aa'])
    const { pane, button, packetRows } = mountPane()
    await button('Filter traffic').trigger('click')
    await packetRows()[0]!.get('button').trigger('click')
    await flushPromises()
    expect(await axe(pane.element)).toHaveNoViolations()
  })
})
