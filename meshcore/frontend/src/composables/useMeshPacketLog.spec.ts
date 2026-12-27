import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises } from '@vue/test-utils'
import { effectScope, nextTick, ref } from 'vue'
import type { MeshApi } from '../api/meshApi'
import type { MeshStreamState } from '../api/meshLiveStream'
import type { MeshPacketPage } from '../api/meshTypes'
import { useMeshLogStore } from '../stores/meshLogStore'
import { useMeshStore } from '../stores/meshStore'
import { deferred, type Deferred } from '../testing/deferred'
import { HEARD_AT, meshPacket, meshPacketPage } from '../testing/meshFixtures'
import { useMeshPacketLog } from './useMeshPacketLog'

/**
 * What keeps the log filled. What matters: it reads again whenever something
 * may have been missed, and only the newest read counts.
 */

const page = (...hashes: string[]): MeshPacketPage =>
  meshPacketPage(hashes.map((hash) => meshPacket(hash, { receivedAt: Date.now() })))

function runLog({ isActive = true, state = 'live' as MeshStreamState | null } = {}) {
  const listPackets = vi.fn<MeshApi['listPackets']>(async () => page('read'))
  const mesh = useMeshStore()
  mesh.streamState = state
  const active = ref(isActive)
  const scope = effectScope()
  const { read, readOlder } = scope.run(() => useMeshPacketLog({ listPackets }, active))!
  return { listPackets, mesh, log: useMeshLogStore(), active, scope, read, readOlder }
}
const hashesOf = (log: ReturnType<typeof useMeshLogStore>) =>
  log.shownPackets.map(({ hash }) => hash)

describe('useMeshPacketLog', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('reads the log when there is already a connection', async () => {
    const { listPackets, log } = runLog()
    await flushPromises()
    expect(listPackets).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ limit: 500, since: undefined }),
    )
    expect(hashesOf(log)).toEqual(['read'])
  })

  it('reads again when kept traffic is shown or hidden, from the time that asks for', async () => {
    const openedAt = Date.now()
    const { listPackets, mesh } = runLog()
    await flushPromises()
    mesh.retainedShown = false
    await flushPromises()
    expect(listPackets).toHaveBeenCalledTimes(2)
    const [whenShown, whenHidden] = listPackets.mock.calls.map(([filters]) => filters!.since)
    expect(whenShown).toBeUndefined()
    expect(whenHidden).toBeGreaterThanOrEqual(openedAt)
    expect(whenHidden).toBeLessThanOrEqual(Date.now())
  })

  it.each([null, 'connecting'] as const)(
    'waits for the first connection from %s',
    async (state) => {
      const { listPackets, mesh } = runLog({ state })
      expect(listPackets).not.toHaveBeenCalled()
      mesh.streamState = 'live'
      await nextTick()
      expect(listPackets).toHaveBeenCalledOnce()
    },
  )

  it('reads again on reconnecting, but not on losing the connection', async () => {
    const { listPackets, mesh } = runLog()
    mesh.streamState = 'reconnecting'
    await nextTick()
    expect(listPackets).toHaveBeenCalledOnce()
    mesh.streamState = 'live'
    await nextTick()
    expect(listPackets).toHaveBeenCalledTimes(2)
  })

  it('reads what the API has while the stream can’t be reached', () => {
    expect(runLog({ state: 'reconnecting' }).listPackets).toHaveBeenCalledOnce()
  })

  it('reads again for new filters', async () => {
    const { listPackets, log } = runLog()
    log.filterByNode('sender', 'alice')
    await nextTick()
    expect(listPackets.mock.lastCall![0]).toMatchObject({ sender: 'alice' })
    log.toggleKind('trace')
    await nextTick()
    expect(listPackets.mock.lastCall![0]).toMatchObject({ types: ['trace'] })
    expect(listPackets).toHaveBeenCalledTimes(3)
  })

  it('takes only the newest read, whichever ends last', async () => {
    const { listPackets, log, read } = runLog()
    await flushPromises()
    const answers: Deferred<MeshPacketPage>[] = []
    listPackets.mockImplementation(() => {
      const answer = deferred<MeshPacketPage>()
      answers.push(answer)
      return answer.promise
    })
    void read()
    void read()
    void read()
    answers[2]!.resolve(page('newest'))
    await flushPromises()
    answers[0]!.resolve(page('stale'))
    answers[1]!.reject(new Error('stale'))
    await flushPromises()
    expect(hashesOf(log)).toEqual(['newest'])
    expect(log.readState).toBe('ready')
  })

  it('says when a read failed, and can try again', async () => {
    const { listPackets, log, read } = runLog({ state: null })
    listPackets.mockRejectedValueOnce(new Error('down'))
    await read()
    expect(log.readState).toBe('failed')
    await read()
    expect(log.readState).toBe('ready')
  })

  describe('older packets', () => {
    /** A log that has read its first page, with more from before `HEARD_AT`. */
    async function runLongLog() {
      const running = runLog({ state: null })
      running.listPackets.mockResolvedValueOnce(meshPacketPage([meshPacket('new')], HEARD_AT))
      await running.read()
      running.listPackets.mockClear()
      return running
    }

    it('are read from where the last page ended, and added', async () => {
      const { listPackets, log, readOlder } = await runLongLog()
      log.filterByNode('sender', 'alice')
      log.clearFilters()
      listPackets.mockResolvedValueOnce(
        meshPacketPage([meshPacket('new'), meshPacket('old', { receivedAt: HEARD_AT - 1 })]),
      )
      await readOlder()
      expect(listPackets).toHaveBeenCalledExactlyOnceWith({
        ...log.apiFilters(),
        until: HEARD_AT,
      })
      expect(log.olderFrom).toBeNull()
      // There are no more now.
      await readOlder()
      expect(listPackets).toHaveBeenCalledOnce()
    })

    it('are asked for once at a time', async () => {
      const { listPackets, log, readOlder } = await runLongLog()
      const answer = deferred<MeshPacketPage>()
      listPackets.mockReturnValueOnce(answer.promise)
      const reading = readOlder()
      expect(log.olderState).toBe('reading')
      await readOlder()
      expect(listPackets).toHaveBeenCalledOnce()
      answer.resolve(page('old'))
      await reading
      expect(hashesOf(log).sort()).toEqual(['new', 'old'])
      expect(log.olderState).toBe('idle')
    })

    it('can be asked for again after a failure', async () => {
      const { listPackets, log, readOlder } = await runLongLog()
      listPackets.mockRejectedValueOnce(new Error('down'))
      await readOlder()
      expect(log).toMatchObject({ olderState: 'failed', olderFrom: HEARD_AT })
      await readOlder()
      expect(log.olderState).toBe('idle')
    })

    it.each(['answer', 'failure'])(
      'are dropped when the log has been read afresh since: %s',
      async (end) => {
        const { listPackets, log, read, readOlder } = await runLongLog()
        const answer = deferred<MeshPacketPage>()
        listPackets.mockReturnValueOnce(answer.promise)
        const reading = readOlder()
        await read()
        if (end === 'answer') answer.resolve(page('stale'))
        else answer.reject(new Error('stale'))
        await reading
        expect(hashesOf(log)).toEqual(['read'])
        expect(log.olderState).toBe('idle')
      },
    )
  })

  it('takes in live packets only while active', async () => {
    const { mesh, log, active } = runLog({ state: null })
    mesh.receivePacket(meshPacket('heard', { receivedAt: Date.now() }))
    active.value = false
    await nextTick()
    mesh.receivePacket(meshPacket('missed', { receivedAt: Date.now() }))
    expect(hashesOf(log)).toEqual(['heard'])
  })

  it('drops a read it no longer wants, and reads again when active', async () => {
    const { listPackets, mesh, log, active } = runLog({ state: null })
    const slow = deferred<MeshPacketPage>()
    listPackets.mockReturnValueOnce(slow.promise)
    mesh.streamState = 'live'
    await nextTick()
    active.value = false
    await nextTick()
    slow.resolve(page('unwanted'))
    await flushPromises()
    expect(hashesOf(log)).toEqual([])
    active.value = true
    await flushPromises()
    expect(listPackets).toHaveBeenCalledTimes(2)
    expect(hashesOf(log)).toEqual(['read'])
  })

  it('stops listening when it goes', async () => {
    const { mesh, log, scope } = runLog()
    scope.stop()
    await flushPromises()
    mesh.receivePacket(meshPacket('late', { receivedAt: Date.now() }))
    expect(hashesOf(log)).toEqual([])
  })
})
