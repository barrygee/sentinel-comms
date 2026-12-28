import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import type { MeshMessage, MeshSending } from '../api/meshTypes'
import { meshConversations, type MeshConversation } from '../messages/conversations'
import { loadReadMarkers, saveReadMarkers, unreadMessages } from '../messages/readMarkers'
import { searchNodes } from '../nodes/nodeSearch'
import { useMeshStore } from './meshStore'

/** The two kinds of conversation, each with a list of its own. */
export type MeshConversationKind = 'channels' | 'direct'

/**
 * The messages, whom the radio can write to, what is being written, and what is yet to be read.
 * Kept here because the chat comes and goes.
 */
export const useMeshMessagesStore = defineStore('mesh-messages', () => {
  const mesh = useMeshStore()
  /** Newest first. */
  const messages = ref<MeshMessage[]>([])
  const sending = ref<MeshSending | null>(null)
  const readState = ref<'reading' | 'read' | 'failed'>('reading')
  /** The kind the chat is open on, or null while it is closed. */
  const openKind = ref<MeshConversationKind | null>(null)
  /** The conversation that is open in each kind. */
  const openKeys = ref<Record<MeshConversationKind, string | null>>({
    channels: null,
    direct: null,
  })
  /** What is written but not sent, by conversation. */
  const drafts = ref<Record<string, string>>({})
  const readMarkers = ref(loadReadMarkers())
  /** Those a conversation was started with here, by public key. */
  const startedWith = ref<string[]>([])
  /** Everyone who has announced themselves and can be written to, the latest heard first. */
  const people = computed(() => {
    const ownKeys = new Set(mesh.ownRadios.map(({ publicKey }) => publicKey))
    return searchNodes(mesh.nodes.values(), '').filter(
      ({ publicKey, role }) => role === 'companion' && !ownKeys.has(publicKey),
    )
  })
  const personKeys = computed(() => new Set(people.value.map(({ publicKey }) => publicKey)))

  const conversations = computed(() =>
    meshConversations(
      messages.value,
      sending.value?.radio ?? null,
      (publicKey) => mesh.nodes.get(publicKey)?.name ?? null,
      { isPerson: (publicKey) => personKeys.value.has(publicKey), started: startedWith.value },
    ),
  )
  const conversationsByKind = computed<Record<MeshConversationKind, MeshConversation[]>>(() => ({
    channels: conversations.value.filter(({ isChannel }) => isChannel),
    direct: conversations.value.filter(({ isChannel }) => !isChannel),
  }))

  function unreadIn(conversation: MeshConversation): number {
    return unreadMessages(conversation, readMarkers.value).length
  }
  /** The first message in it that is yet to be read, or null when all of it was. */
  function firstUnreadIn(conversation: MeshConversation): MeshMessage | null {
    return unreadMessages(conversation, readMarkers.value)[0] ?? null
  }

  /** Have a conversation with someone, there or not yet, and return its key. */
  function startWith(publicKey: string): string {
    if (!startedWith.value.includes(publicKey)) startedWith.value.push(publicKey)
    return `node:${publicKey}`
  }

  /** Take in what a read found. */
  function receive(readMessages: MeshMessage[], readSending: MeshSending): void {
    messages.value = readMessages
    sending.value = readSending
    readState.value = 'read'
    if (readMarkers.value.countedFrom !== null) return
    // The first look ever: count from here, or a day of old messages would all be new.
    readMarkers.value.countedFrom = Math.max(0, ...readMessages.map(({ recordedAt }) => recordedAt))
    saveReadMarkers(readMarkers.value)
  }

  /** The operator has this conversation in front of them. */
  function markRead(conversation: MeshConversation): void {
    if (unreadIn(conversation) === 0) return
    readMarkers.value.seenUntil[conversation.key] = Math.max(
      ...conversation.messages.map(({ recordedAt }) => recordedAt),
    )
    saveReadMarkers(readMarkers.value)
  }

  /** This browser turned out to be able to send, or not. */
  function setSignedIn(signedIn: boolean): void {
    if (sending.value !== null) sending.value = { ...sending.value, signedIn }
  }

  return {
    messages,
    sending,
    readState,
    openKind,
    openKeys,
    drafts,
    conversations,
    conversationsByKind,
    people,
    startWith,
    unreadIn,
    firstUnreadIn,
    receive,
    markRead,
    setSignedIn,
  }
})
