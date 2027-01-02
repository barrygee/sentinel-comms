import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { ALICE_KEY, meshMessage, meshSending } from '../testing/meshFixtures'
import { useMeshMessagesStore } from './meshMessagesStore'

/**
 * Forgetting a deleted contact. What matters: all of theirs goes, whatever became of the radio
 * meanwhile, and nothing of anyone else's. The rest of the store is tested with the chat.
 */

const fromAlice = meshMessage(1, { channelName: null, peerPublicKey: ALICE_KEY })
const onChannel = meshMessage(2)

describe('forgetContact', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  function storeWithAlice() {
    const store = useMeshMessagesStore()
    store.receive([onChannel, fromAlice], meshSending())
    store.startWith(ALICE_KEY)
    const alice = store.conversations.find(({ key }) => key === `node:${ALICE_KEY}`)!
    return { store, alice }
  }

  it('takes them out of the radio’s contacts, and leaves another conversation open', () => {
    const { store, alice } = storeWithAlice()
    store.openKeys = { channels: 'channel:#test', direct: 'node:other' }
    store.drafts = { [alice.key]: 'to her', 'node:other': 'to another' }
    store.forgetContact(alice)
    expect(store.sending!.radio!.contacts).toEqual([])
    expect(store.sending!.radio!.channels).toHaveLength(1)
    expect(store.conversations.map(({ key }) => key)).toEqual(['channel:#test'])
    expect(store.openKeys).toEqual({ channels: 'channel:#test', direct: 'node:other' })
    expect(store.drafts).toEqual({ 'node:other': 'to another' })
  })

  it.each([
    ['the radio has gone', meshSending({ radio: null })],
    ['nothing is known of sending', null],
  ])('takes their messages away when %s meanwhile', (_label, sending) => {
    const { store, alice } = storeWithAlice()
    store.openKeys.direct = alice.key
    store.sending = sending
    store.forgetContact(alice)
    expect(store.messages).toEqual([onChannel])
    expect(store.openKeys.direct).toBeNull()
    expect(store.sending).toEqual(sending)
  })
})
