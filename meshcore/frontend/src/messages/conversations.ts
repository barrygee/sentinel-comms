import type { MeshMessage, MeshMessageTarget, MeshSendingRadio } from '../api/meshTypes'

/** The messages on one channel, or to and from one node. */
export interface MeshConversation {
  /** Unique, and the same on every read. */
  key: string
  label: string
  isChannel: boolean
  /** Whom to write to, or null when the connected radio can't reach it. */
  target: MeshMessageTarget | null
  /** Oldest first. */
  messages: MeshMessage[]
}

const PUBLIC_KEY_DIGITS = 64
/** What a direct conversation's key has before the public key. */
const NODE_KEY_START = 'node:'

/** Those who can be written to without being in the radio's contacts: it adds them on sending. */
export interface MeshPeople {
  isPerson: (publicKey: string) => boolean
  /** The public keys of those a conversation was started with. */
  started: readonly string[]
}

const NOBODY_ELSE: MeshPeople = { isPerson: () => false, started: [] }

/** Whether this is all of a public key, rather than the start of one. */
export function isWholeKey(publicKey: string): boolean {
  return publicKey.length === PUBLIC_KEY_DIGITS
}

/** The public key of whoever a direct conversation is with, or the start of it when no more is known. */
export function peerKeyOf({ key }: Pick<MeshConversation, 'key'>): string {
  return key.slice(NODE_KEY_START.length)
}

/**
 * The whole key a direct message belongs to. The radio gives only the start of a key it can't match
 * to one node, so that is completed from its contacts when only one fits.
 */
function wholeKey(peerPublicKey: string, radio: MeshSendingRadio | null): string {
  if (isWholeKey(peerPublicKey)) return peerPublicKey
  const fitting = (radio?.contacts ?? []).filter(({ publicKey }) =>
    publicKey.startsWith(peerPublicKey),
  )
  return fitting.length === 1 ? fitting[0]!.publicKey : peerPublicKey
}

/**
 * Every conversation: those with messages first, latest first, then the radio's other channels and
 * contacts by name, so that one can be started.
 *
 * @param messages newest first, as the API gives them
 * @param nameOf a node's name by its public key, or null when it isn't known
 * @param people who can be written to besides the radio's contacts
 */
export function meshConversations(
  messages: readonly MeshMessage[],
  radio: MeshSendingRadio | null,
  nameOf: (publicKey: string) => string | null,
  people: MeshPeople = NOBODY_ELSE,
): MeshConversation[] {
  const conversations = new Map<string, MeshConversation>()
  const contactNames = new Map(radio?.contacts.map(({ publicKey, name }) => [publicKey, name]))
  const nodeName = (publicKey: string) => nameOf(publicKey) ?? contactNames.get(publicKey) ?? null

  function conversationWith(message: MeshMessage): MeshConversation {
    const isChannel = message.channelName !== null
    const id = message.channelName ?? wholeKey(message.peerPublicKey ?? '', radio)
    const key = `${isChannel ? 'channel' : 'node'}:${id}`
    const existing = conversations.get(key)
    if (existing) return existing
    // The other node's own name for itself, when nothing else knows it.
    const spokenName = message.direction === 'in' ? message.senderName : null
    const label = isChannel ? id : (nodeName(id) ?? spokenName ?? id.slice(0, 8))
    const isReachable = radio !== null && !isChannel && people.isPerson(id)
    const target = isReachable ? { contactKey: id } : null
    const conversation: MeshConversation = { key, label, isChannel, target, messages: [] }
    conversations.set(key, conversation)
    return conversation
  }
  for (const message of messages) conversationWith(message).messages.unshift(message)

  const quiet: MeshConversation[] = []
  function offer(key: string, label: string, isChannel: boolean, target: MeshMessageTarget): void {
    const existing = conversations.get(key)
    if (existing) existing.target = target
    else quiet.push({ key, label, isChannel, target, messages: [] })
  }
  for (const { index, name } of radio?.channels ?? []) {
    offer(`channel:${name}`, name, true, { channelIndex: index, channelName: name })
  }
  const contactKeys = radio?.contacts.map(({ publicKey }) => publicKey) ?? []
  for (const publicKey of new Set([...contactKeys, ...(radio ? people.started : [])])) {
    const label = nodeName(publicKey) ?? publicKey.slice(0, 8)
    offer(`node:${publicKey}`, label, false, { contactKey: publicKey })
  }
  quiet.sort(
    (first, second) =>
      Number(second.isChannel) - Number(first.isChannel) || first.label.localeCompare(second.label),
  )
  return [...conversations.values(), ...quiet]
}

/** What became of a message sent from here, or null for one that came in. */
export function deliveryLabel(message: MeshMessage): string | null {
  if (message.direction === 'in') return null
  switch (message.status) {
    case 'queued':
      return 'Sending…'
    case 'failed':
      return 'Not sent'
    case 'unknown':
      return 'May not have been sent'
    case 'acked':
      return 'Delivered'
    default:
      if (message.channelName === null) return 'Sent, not confirmed'
      // Nobody confirms a channel message, but a repeater passing it on shows it was heard.
      return message.passedOn ? 'Sent, passed on by a repeater' : 'Sent'
  }
}

/** The length the radio counts: UTF-8 bytes, so an emoji is four. */
export function textBytes(text: string): number {
  return new TextEncoder().encode(text.trim()).length
}
