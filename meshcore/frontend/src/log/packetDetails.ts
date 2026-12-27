import type { MeshNodeRole, MeshPacketDetail } from '../api/meshTypes'
import { MESH_NODE_SYMBOLS } from '../map/meshSymbols'
import { dateAndTime, positionLabel } from './packetText'

/** One decoded field of a packet's payload. */
export interface PayloadField {
  label: string
  value: string
  /** Bytes or a key. */
  isCode?: boolean
}

/** What a decoded packet's payload says. */
export type DecodedPayload = Pick<MeshPacketDetail, 'channelName' | 'message' | 'details'>

/** Written out from the message, or as one line made of several fields. */
const SHOWN_ELSEWHERE = new Set(['message', 'channel_name', 'latitude', 'longitude'])

/** By the number an advert gives its role (`NodeRole` in `packet/kinds.py`). */
const ROLES_BY_NUMBER: readonly MeshNodeRole[] = ['none', 'companion', 'repeater', 'room', 'sensor']

const FIELD_LABELS: Readonly<Record<string, string>> = {
  destination_hash: 'To (key starts)',
  source_hash: 'From (key starts)',
  source_public_key: 'From (key)',
  node_public_key_prefix: 'Node key',
  hop_snrs: 'SNR at each hop',
  snr: 'SNR',
  timestamp: 'Sent',
}

const CODE_FIELDS = new Set([
  'public_key',
  'source_public_key',
  'node_public_key_prefix',
  'destination_hash',
  'source_hash',
  'channel_hash',
  'checksum',
  'ack_checksum',
  'tag',
  'route_hops',
  'content',
])

function fieldLabel(name: string): string {
  const words = name.replaceAll('_', ' ')
  return FIELD_LABELS[name] ?? words.charAt(0).toUpperCase() + words.slice(1)
}

function fieldValue(name: string, value: unknown): string {
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (typeof value === 'number') {
    if (name === 'timestamp') return dateAndTime(value * 1000)
    if (name === 'snr') return `${value} dB`
    const role = name === 'role' ? ROLES_BY_NUMBER[value] : undefined
    if (role) return MESH_NODE_SYMBOLS[role].label
  }
  if (Array.isArray(value)) return value.join(', ') + (name === 'hop_snrs' ? ' dB' : '')
  return String(value)
}

/** What the channel message says, the text first. */
function messageFields({ channelName, message }: DecodedPayload): PayloadField[] {
  const fields: PayloadField[] = []
  if (message) {
    fields.push({ label: 'Message', value: message.text })
    if (message.senderName) fields.push({ label: 'From', value: message.senderName })
    fields.push({ label: 'Sent', value: dateAndTime(message.senderTimestamp * 1000) })
  }
  if (channelName) fields.push({ label: 'Channel', value: channelName })
  return fields
}

/** Why part of the payload can't be shown, or null when all of it is. */
function unreadPart({ channelName, message, details }: DecodedPayload): string | null {
  if ('destination_hash' in details) return 'Encrypted: only the two nodes can read it'
  if (!('channel_hash' in details) || message) return null
  return channelName === null ? 'Encrypted: no key for this channel' : 'Not a text message'
}

/**
 * The decoded payload as labelled fields, whatever its type, and a line for the
 * part that can't be read. Empty fields are left out: an old packet may lack
 * what a newer decoder reads.
 */
export function payloadFields(payload: DecodedPayload): PayloadField[] {
  const { details } = payload
  const fields = messageFields(payload)
  for (const [name, value] of Object.entries(details)) {
    if (SHOWN_ELSEWHERE.has(name) || value === null || value === '') continue
    if (Array.isArray(value) ? value.length === 0 : typeof value === 'object') continue
    fields.push({
      label: fieldLabel(name),
      value: fieldValue(name, value),
      ...(CODE_FIELDS.has(name) && { isCode: true }),
    })
  }
  const { latitude, longitude } = details
  if (typeof latitude === 'number' && typeof longitude === 'number') {
    fields.push({ label: 'Position', value: positionLabel([longitude, latitude]) })
  }
  const unread = unreadPart(payload)
  if (unread) fields.push({ label: 'Contents', value: unread })
  return fields
}
