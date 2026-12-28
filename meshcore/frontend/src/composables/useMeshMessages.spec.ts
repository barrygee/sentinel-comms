import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import type { MeshApi } from '../api/meshApi'
import type { MeshMessage } from '../api/meshTypes'
import { useMeshMessagesStore } from '../stores/meshMessagesStore'
import { useMeshStore } from '../stores/meshStore'
import { deferred } from '../testing/deferred'
import { ALICE_KEY, meshMessage, meshNode, meshSending } from '../testing/meshFixtures'
import {
  MESH_MESSAGES_POLL_MS,
  MESH_OUT_OF_SIGHT_POLL_MS,
  useMeshMessages,
} from './useMeshMessages'

/**
 * Keeping the messages up to date. What matters: they are read at once and then
 * regularly until the caller goes, a slow answer never replaces a newer one, and
 * a failed read keeps what was there.
 */

let scope: ReturnType<typeof effectScope>
const listMessages = vi.fn<MeshApi['listMessages']>()
const getSending = vi.fn<MeshApi['getSending']>()

function start() {
  return scope.run(() => useMeshMessages({ listMessages, getSending }))!
}

describe('useMeshMessages', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    setActivePinia(createPinia())
    scope = effectScope()
    listMessages.mockReset().mockResolvedValue([meshMessage(1)])
    getSending.mockReset().mockResolvedValue(meshSending())
  })
  afterEach(() => {
    scope.stop()
    vi.useRealTimers()
  })

  it('reads at once, then again and again until the caller goes', async () => {
    const store = useMeshMessagesStore()
    expect(store.readState).toBe('reading')
    start()
    await flushPromises()
    expect(store.readState).toBe('read')
    expect(store.messages).toEqual([meshMessage(1)])
    expect(store.sending).toEqual(meshSending())
    vi.advanceTimersByTime(MESH_MESSAGES_POLL_MS)
    expect(listMessages).toHaveBeenCalledTimes(2)
    scope.stop()
    vi.advanceTimersByTime(MESH_MESSAGES_POLL_MS * 3)
    expect(listMessages).toHaveBeenCalledTimes(2)
  })

  it('reads less often while they are out of sight, and at once when they come into view', async () => {
    const areInView = ref(false)
    scope.run(() => useMeshMessages({ listMessages, getSending }, areInView))
    vi.advanceTimersByTime(MESH_OUT_OF_SIGHT_POLL_MS - 1)
    expect(listMessages).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(1)
    expect(listMessages).toHaveBeenCalledTimes(2)
    areInView.value = true
    await nextTick()
    expect(listMessages).toHaveBeenCalledTimes(3)
    vi.advanceTimersByTime(MESH_MESSAGES_POLL_MS)
    expect(listMessages).toHaveBeenCalledTimes(4)
  })

  it('drops an answer, or a failure, overtaken by a later read', async () => {
    const slow = deferred<MeshMessage[]>()
    const failing = deferred<MeshMessage[]>()
    listMessages.mockReturnValueOnce(slow.promise).mockReturnValueOnce(failing.promise)
    const { read } = start()
    void read()
    await read()
    slow.resolve([meshMessage(9)])
    failing.reject(new Error('down'))
    await flushPromises()
    expect(useMeshMessagesStore().messages).toEqual([meshMessage(1)])
    expect(useMeshMessagesStore().readState).toBe('read')
  })

  it('says when nothing could ever be read, but keeps what was read before', async () => {
    const store = useMeshMessagesStore()
    getSending.mockRejectedValueOnce(new Error('down'))
    const { read } = start()
    await flushPromises()
    expect(store.readState).toBe('failed')
    await read()
    getSending.mockRejectedValueOnce(new Error('down'))
    await read()
    expect(store.readState).toBe('read')
    expect(store.messages).toHaveLength(1)
  })
})

describe('the messages store', () => {
  /** How many messages are unread in each conversation of either kind. */
  function unreadByKind() {
    const { conversationsByKind, unreadIn } = useMeshMessagesStore()
    return {
      channels: conversationsByKind.channels.map(unreadIn),
      direct: conversationsByKind.direct.map(unreadIn),
    }
  }

  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('names nodes as the map does', () => {
    const store = useMeshMessagesStore()
    useMeshStore().setNodes([meshNode(ALICE_KEY, { name: 'Alice on the hill' })])
    store.messages = [meshMessage(1, { channelName: null, peerPublicKey: ALICE_KEY })]
    expect(store.conversations.map(({ label }) => label)).toEqual(['Alice on the hill'])
  })

  it('counts what is unread from the first look on, until it is seen, in this browser', () => {
    const store = useMeshMessagesStore()
    const direct = { channelName: null, peerPublicKey: ALICE_KEY }
    const first = [meshMessage(2, direct), meshMessage(1)]
    store.receive(first, meshSending())
    expect(unreadByKind()).toEqual({ channels: [0], direct: [0] })
    const later = [meshMessage(5, direct), meshMessage(4), meshMessage(3), ...first]
    store.receive(later, meshSending())
    expect(unreadByKind()).toEqual({ channels: [2], direct: [1] })
    const [channel] = store.conversationsByKind.channels
    expect(store.unreadIn(channel!)).toBe(2)
    store.markRead(channel!)
    expect(unreadByKind()).toEqual({ channels: [0], direct: [1] })
    // As after a reload.
    setActivePinia(createPinia())
    useMeshMessagesStore().receive(later, meshSending())
    expect(unreadByKind()).toEqual({ channels: [0], direct: [1] })
  })

  it('counts from the start when there was nothing at the first look', () => {
    const store = useMeshMessagesStore()
    store.receive([], meshSending())
    store.receive([meshMessage(1)], meshSending())
    expect(unreadByKind()).toEqual({ channels: [1], direct: [0] })
  })

  it('changes only whether this browser can send, once that much is known', () => {
    const store = useMeshMessagesStore()
    store.setSignedIn(true)
    expect(store.sending).toBeNull()
    store.sending = meshSending()
    store.setSignedIn(false)
    expect(store.sending).toEqual(meshSending({ signedIn: false }))
  })
})
