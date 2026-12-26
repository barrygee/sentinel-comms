import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { HEARD_AT, meshNode, meshPacket, routeStop } from '../testing/meshFixtures'
import { MESH_LOG_LIMIT, useMeshLogStore } from './meshLogStore'
import { MESH_ACTIVE_WINDOW_MS, useMeshStore } from './meshStore'

/**
 * The live log's state. What matters: a packet is one row however many hear
 * it, nothing heard during a read is lost, and the filters apply at once to what is listed and what arrives.
 */

const from = (publicKey: string) => ({ sender: routeStop(publicKey, null) })

function logWith(...hashes: string[]) {
  const log = useMeshLogStore()
  log.finishRead({
    packets: hashes.map((hash, index) => meshPacket(hash, { receivedAt: HEARD_AT - index })),
    hasMore: false,
  })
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

    it('drops packets that are over a day old', () => {
      const log = useMeshLogStore()
      const mesh = useMeshStore()
      mesh.tick()
      log.receive(meshPacket('edge', { receivedAt: HEARD_AT - MESH_ACTIVE_WINDOW_MS }))
      log.receive(meshPacket('old', { receivedAt: HEARD_AT - MESH_ACTIVE_WINDOW_MS - 1 }))
      expect(hashesOf(log)).toEqual(['edge'])
      vi.advanceTimersByTime(1)
      mesh.tick()
      expect(hashesOf(log)).toEqual([])
    })

    it('lets the oldest go when full, and says there are more', () => {
      const log = logWith(
        ...Array.from({ length: MESH_LOG_LIMIT }, (_unused, index) => `p${index}`),
      )
      expect(log.hasMore).toBe(false)
      log.receive(meshPacket('new', { receivedAt: HEARD_AT + 1 }))
      expect(log.shownPackets).toHaveLength(MESH_LOG_LIMIT)
      expect(hashesOf(log)[0]).toBe('new')
      expect(hashesOf(log)).not.toContain(`p${MESH_LOG_LIMIT - 1}`)
      expect(log.hasMore).toBe(true)
    })
  })

  describe('reading', () => {
    it('replaces the rows, adding what was heard meanwhile', () => {
      const log = logWith('gone')
      log.beginRead()
      expect(log.readState).toBe('reading')
      log.receive(meshPacket('live', { receivedAt: HEARD_AT + 1 }))
      log.receive(meshPacket('both', { observationCount: 5 }))
      log.finishRead({ packets: [meshPacket('both', { observationCount: 4 })], hasMore: true })
      expect(hashesOf(log)).toEqual(['live', 'both'])
      expect(log.shownPackets[1]!.observationCount).toBe(5)
      expect(log).toMatchObject({ readState: 'ready', hasMore: true })
    })

    it('keeps the rows when it fails, and forgets what the next read will hold', () => {
      const log = logWith('kept')
      log.beginRead()
      log.receive(meshPacket('live'))
      log.failRead()
      expect(log.readState).toBe('failed')
      expect(hashesOf(log)).toContain('kept')
      log.finishRead({ packets: [], hasMore: false })
      expect(hashesOf(log)).toEqual([])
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
      expect(log.nodeFilters).toEqual({ sender: null, via: null, receiver: null })
    })

    it('asks the API for the same', () => {
      const log = useMeshLogStore()
      expect(log.apiFilters()).toEqual({
        sender: undefined,
        via: undefined,
        receiver: undefined,
        types: undefined,
        since: HEARD_AT - MESH_ACTIVE_WINDOW_MS,
        limit: MESH_LOG_LIMIT,
      })
      log.filterByNode('sender', 'alice')
      log.filterByNode('via', 'hilltop')
      log.filterByNode('receiver', 'shed')
      log.toggleKind('channel')
      expect(log.apiFilters()).toEqual({
        sender: 'alice',
        via: 'hilltop',
        receiver: 'shed',
        types: ['grp_txt', 'grp_data'],
        since: HEARD_AT - MESH_ACTIVE_WINDOW_MS,
        limit: MESH_LOG_LIMIT,
      })
    })
  })
})
