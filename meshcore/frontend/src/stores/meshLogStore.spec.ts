import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import {
  HEARD_AT,
  meshNode,
  meshPacket,
  meshPacketPage,
  routeStop,
  travelled,
} from '../testing/meshFixtures'
import { MESH_LOG_LIMIT, useMeshLogStore } from './meshLogStore'
import { useMeshPaneStore } from './meshPaneStore'
import { useMeshStore } from './meshStore'

/**
 * The live log's state. What matters: a packet is one row however many hear
 * it, nothing heard during a read is lost, and the filters apply at once to what is listed and what arrives.
 */

const from = (publicKey: string) => ({ sender: routeStop(publicKey, null) })

function logWith(...hashes: string[]) {
  const log = useMeshLogStore()
  log.finishRead(
    meshPacketPage(hashes.map((hash, index) => meshPacket(hash, { receivedAt: HEARD_AT - index }))),
  )
  return log
}
const hashesOf = (log: ReturnType<typeof useMeshLogStore>) =>
  log.shownPackets.map(({ hash }) => hash)

describe('useMeshLogStore', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: HEARD_AT })
    setActivePinia(createPinia())
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  describe('rows', () => {
    it('lists packets newest first', () => {
      const log = logWith('b', 'a')
      log.receive(meshPacket('c', { receivedAt: HEARD_AT + 1 }))
      expect(hashesOf(log)).toEqual(['c', 'b', 'a'])
    })

    it('shows how a message sent from here was first heard, once it is, and then keeps that', () => {
      const log = useMeshLogStore()
      const sender = routeStop('own', null, { kind: 'sender' })
      const observer = routeStop('own', null, { kind: 'observer' })
      const sentAt = HEARD_AT
      const heard = (hop: string, receivedAt: number) =>
        meshPacket('a', {
          sender,
          receivedAt,
          route: travelled(sender, routeStop(hop, null), observer),
        })
      log.receive(meshPacket('a', { sender, observationCount: 0, route: travelled(sender) }))
      log.receive(heard('hill', sentAt + 5))
      log.receive(heard('dale', sentAt + 9))
      const [row] = log.shownPackets
      expect(row!.hearing.route.stops[1]!.publicKey).toBe('hill')
      expect([row!.firstHeardAt, row!.lastHeardAt]).toEqual([sentAt, sentAt + 9])
      expect(row!.observationCount).toBe(1)
    })

    it('keeps a sent message’s row when a hearing doesn’t meet the filters', () => {
      const log = useMeshLogStore()
      const sender = routeStop('own', null, { kind: 'sender' })
      log.filterByNode('sender', 'own')
      log.receive(meshPacket('a', { sender, route: travelled(sender) }))
      log.receive(meshPacket('a', { sender: null, route: travelled(routeStop('hill', null)) }))
      expect(log.shownPackets[0]!.hearing.route.stops).toEqual([sender])
    })

    it('updates a listed packet in place, keeping the hearing it was listed for', () => {
      const log = logWith('b')
      const listed = meshPacket('a', {
        ...from('alice'),
        observationCount: 3,
        receivedAt: HEARD_AT - 9,
      })
      log.receive(listed)
      const later = {
        ...meshPacket('a', { observationCount: 4, receivedAt: HEARD_AT + 5 }),
        firstHeardAt: HEARD_AT - 9,
      }
      log.receive(later)
      expect(hashesOf(log)).toEqual(['b', 'a'])
      expect(log.shownPackets[1]).toEqual({
        ...listed,
        observationCount: 4,
        lastHeardAt: HEARD_AT + 5,
      })
      // A hearing that arrives late takes nothing back.
      log.receive({ ...later, observationCount: 2, lastHeardAt: HEARD_AT })
      expect(log.shownPackets[1]).toMatchObject({ observationCount: 4, lastHeardAt: HEARD_AT + 5 })
    })

    it('lists all that is kept, or only what was heard since the page was opened', () => {
      const log = useMeshLogStore()
      log.receive(meshPacket('before', { receivedAt: HEARD_AT - 1 }))
      log.receive(meshPacket('since', { receivedAt: HEARD_AT }))
      expect(hashesOf(log)).toEqual(['since', 'before'])
      useMeshStore().retainedShown = false
      expect(hashesOf(log)).toEqual(['since'])
    })

    it('lets the oldest go when full, and says from when there are more', () => {
      const log = logWith(
        ...Array.from({ length: MESH_LOG_LIMIT }, (_unused, index) => `p${index}`),
      )
      expect(log.olderFrom).toBeNull()
      log.receive(meshPacket('new', { receivedAt: HEARD_AT + 1 }))
      expect(log.shownPackets).toHaveLength(MESH_LOG_LIMIT)
      expect(hashesOf(log)[0]).toBe('new')
      expect(hashesOf(log)).not.toContain(`p${MESH_LOG_LIMIT - 1}`)
      expect(log.olderFrom).toBe(HEARD_AT - MESH_LOG_LIMIT + 1)
    })
  })

  describe('reading', () => {
    it('replaces the rows, adding what was heard meanwhile', () => {
      const log = logWith('gone')
      log.beginRead()
      expect(log.readState).toBe('reading')
      log.receive(meshPacket('live', { receivedAt: HEARD_AT + 1 }))
      log.receive(meshPacket('both', { observationCount: 5 }))
      log.finishRead(meshPacketPage([meshPacket('both', { observationCount: 4 })], 7))
      expect(hashesOf(log)).toEqual(['live', 'both'])
      expect(log.shownPackets[1]!.observationCount).toBe(5)
      expect(log).toMatchObject({ readState: 'ready', olderFrom: 7 })
    })

    it('keeps the rows when it fails, and forgets what the next read will hold', () => {
      const log = logWith('kept')
      log.beginRead()
      log.receive(meshPacket('live'))
      log.failRead()
      expect(log.readState).toBe('failed')
      expect(hashesOf(log)).toContain('kept')
      log.finishRead(meshPacketPage())
      expect(hashesOf(log)).toEqual([])
    })

    it('adds older packets, keeping the later news of one already listed', () => {
      const log = useMeshLogStore()
      log.finishRead(meshPacketPage([meshPacket('a', { observationCount: 2 })], 7))
      log.olderState = 'reading'
      const older = [meshPacket('a'), meshPacket('b', { receivedAt: HEARD_AT - 9 })]
      log.finishOlderRead(meshPacketPage(older, 5))
      expect(hashesOf(log)).toEqual(['a', 'b'])
      expect(log.shownPackets[0]!.observationCount).toBe(2)
      expect(log).toMatchObject({ olderFrom: 5, olderState: 'idle' })
    })

    it('makes room for the older packets, until the log is read afresh', () => {
      const page = (count: number, name: string, at: number) =>
        meshPacketPage(
          Array.from({ length: count }, (_unused, index) =>
            meshPacket(`${name}${index}`, { receivedAt: at }),
          ),
        )
      const log = useMeshLogStore()
      log.finishRead(page(MESH_LOG_LIMIT, 'new', HEARD_AT))
      log.finishOlderRead(page(1, 'old', HEARD_AT - 9))
      log.receive(meshPacket('live', { receivedAt: HEARD_AT + 1 }))
      expect(hashesOf(log)).toHaveLength(MESH_LOG_LIMIT + 2)
      expect(hashesOf(log).at(-1)).toBe('old0')
      log.finishRead(page(MESH_LOG_LIMIT, 'new', HEARD_AT))
      log.receive(meshPacket('later', { receivedAt: HEARD_AT + 2 }))
      expect(hashesOf(log)).toHaveLength(MESH_LOG_LIMIT)
    })
  })

  describe('filters', () => {
    it('narrows the rows at once and what arrives after', () => {
      const log = useMeshLogStore()
      log.receive(meshPacket('a', from('alice')))
      log.receive(meshPacket('b', from('bob')))
      log.filterByNode('sender', 'alice')
      expect(hashesOf(log)).toEqual(['a'])
      log.receive(meshPacket('c', from('bob')))
      expect(hashesOf(log)).toEqual(['a'])
      expect(log.accepts(meshPacket('d', from('alice')))).toBe(true)
    })

    it('knows a sender by name once its node is known', () => {
      const log = useMeshLogStore()
      log.filterByNode('sender', 'alice')
      const named = meshPacket('a', { sender: routeStop(null, null, { namedAs: 'Alice' }) })
      expect(log.accepts(named)).toBe(false)
      useMeshStore().setNodes([meshNode('alice', { name: 'Alice' })])
      expect(log.accepts(named)).toBe(true)
    })

    it('adds and removes kinds, counting them as one filter', () => {
      const log = useMeshLogStore()
      log.toggleKind('advert')
      log.toggleKind('trace')
      log.filterByNode('via', 'hilltop')
      expect(log.kinds).toEqual(['advert', 'trace'])
      expect(log.activeFilterCount).toBe(2)
      log.toggleKind('advert')
      expect(log.kinds).toEqual(['trace'])
      log.clearKinds()
      expect(log.activeFilterCount).toBe(1)
      log.toggleKind('trace')
      log.clearFilters()
      expect(log.activeFilterCount).toBe(0)
      expect(log.nodeFilters).toEqual({ node: null, sender: null, via: null, receiver: null })
    })

    it('shows one node’s packets, whatever was asked for before', () => {
      const log = useMeshLogStore()
      log.toggleKind('trace')
      log.filterByNode('via', 'bob')
      log.showPacketsOf('node', 'alice')
      expect(log).toMatchObject({
        kinds: [],
        nodeFilters: { node: 'alice', sender: null, via: null, receiver: null },
      })
      expect(useMeshPaneStore().openPane).toBe('traffic')
    })

    it('goes back from a node to the list and filters from before the first one', () => {
      const log = useMeshLogStore()
      const pane = useMeshPaneStore()
      pane.openPane = 'channels'
      log.toggleKind('trace')
      log.toggleOwnTraffic('own', 'in')
      log.showPacketsOf('node', 'alice')
      log.showPacketsOf('sender', 'bob')
      log.placeChosenNode('via')
      expect(log).toMatchObject({ kinds: [], ownTraffic: [] })
      log.leaveNode()
      expect(log.chosenNode).toBeNull()
      expect(log.kinds).toEqual(['trace'])
      expect(log.ownTraffic).toEqual([{ publicKey: 'own', direction: 'in' }])
      expect(pane.openPane).toBe('channels')
    })

    it('goes back to all the traffic when no list was open', () => {
      const log = useMeshLogStore()
      log.showPacketsOf('node', 'alice')
      log.leaveNode()
      expect(useMeshPaneStore().openPane).toBe('traffic')
    })

    it('leaves a node chosen among the filters without touching the rest', () => {
      const log = useMeshLogStore()
      const pane = useMeshPaneStore()
      pane.openPane = 'nodes'
      log.showPacketsOf('node', 'alice')
      log.toggleKind('trace')
      log.filterByNode('node', null)
      log.filterByNode('via', 'bob')
      log.leaveNode()
      expect(log.nodeFilters).toEqual({ node: null, sender: null, via: null, receiver: null })
      expect(log.kinds).toEqual(['trace'])
      expect(pane.openPane).toBe('traffic')
    })

    it('is for one node only while nothing else is asked of the nodes', () => {
      const log = useMeshLogStore()
      expect(log.chosenNode).toBeNull()
      log.placeChosenNode('via')
      expect(log.activeFilterCount).toBe(0)
      log.filterByNode('sender', 'alice')
      expect(log.chosenNode).toEqual({ filter: 'sender', publicKey: 'alice' })
      log.receive(meshPacket('sent', from('alice')))
      log.placeChosenNode('via')
      expect(log.nodeFilters).toEqual({ node: null, sender: null, via: 'alice', receiver: null })
      expect(hashesOf(log)).toEqual([])
      log.filterByNode('receiver', 'bob')
      expect(log.chosenNode).toBeNull()
    })

    it('says what the node the log is for did with a packet, and nothing without one', () => {
      const log = useMeshLogStore()
      const packet = meshPacket('a', { route: travelled(routeStop('alice', null)) })
      expect(log.partInPacket(packet)).toBeNull()
      log.filterByNode('node', 'alice')
      expect(log.partInPacket(packet)).toBe('passedOn')
    })

    it('asks the API for the same', () => {
      const log = useMeshLogStore()
      expect(log.apiFilters()).toEqual({ limit: MESH_LOG_LIMIT })
      log.filterByNode('node', 'dale')
      log.filterByNode('sender', 'alice')
      log.filterByNode('via', 'hilltop')
      log.filterByNode('receiver', 'shed')
      log.toggleKind('channel')
      useMeshStore().retainedShown = false
      expect(log.apiFilters()).toEqual({
        node: 'dale',
        sender: 'alice',
        via: 'hilltop',
        receiver: 'shed',
        types: ['grp_txt', 'grp_data'],
        since: HEARD_AT,
        limit: MESH_LOG_LIMIT,
      })
    })
  })
})
