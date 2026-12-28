import type {
  MeshHearing,
  MeshNode,
  MeshPacket,
  MeshRouteStop,
  MeshTransmission,
} from '../api/meshTypes'
import { meshPacketKind, type MeshPacketKind } from '../map/meshSymbols'

/** Which way the operator's own traffic goes: in to a radio of theirs, or out from it. */
export type MeshTrafficDirection = 'in' | 'out'

/** One way of the traffic of one of the operator's radios. */
export interface MeshOwnTraffic {
  radio: MeshNode
  direction: MeshTrafficDirection
}

/** Which packets the operator wants to see. A packet must meet every filter that is set. */
export interface MeshPacketCriteria {
  /** A node with any part in it: see {@link nodePart}. */
  node: MeshNode | null
  /** The node it came from. */
  sender: MeshNode | null
  /** A repeater on its path. */
  via: MeshNode | null
  /** The node it is for, or one that heard it. */
  receiver: MeshNode | null
  /** Any of this traffic of the operator's own; none means everyone's. */
  ownTraffic: readonly MeshOwnTraffic[]
  /** Any of these kinds; none means every kind. */
  kinds: readonly MeshPacketKind[]
}

/**
 * Whether a stop may be `node`: the one chosen, or among those that fit. A
 * filter should never hide a packet that may well be the one wanted.
 */
function couldBe(stop: MeshRouteStop, node: MeshNode): boolean {
  return (
    stop.publicKey === node.publicKey ||
    stop.candidates.some((candidate) => candidate.publicKey === node.publicKey)
  )
}

function isSentBy({ sender }: MeshPacket, node: MeshNode): boolean {
  // A channel message only claims a name, which its sender's node may share.
  return sender !== null && (sender.namedAs === node.name || couldBe(sender, node))
}

function isPassedOnBy({ hearing }: MeshPacket, node: MeshNode): boolean {
  return hearing.route.stops.some((stop) => stop.kind === 'hop' && couldBe(stop, node))
}

function isReceivedBy({ hearing, destination }: MeshPacket, node: MeshNode): boolean {
  if (hearing.observer.publicKey === node.publicKey) return true
  return destination !== null && couldBe(destination, node)
}

/**
 * Whether a packet came in to a radio of the operator's: addressed to it, or a channel message it
 * heard and could read. What it only passes by, such as others' direct messages, is not.
 */
function isInboundTo(packet: MeshPacket, radio: MeshNode): boolean {
  if (isSentBy(packet, radio)) return false
  if (packet.destination !== null && couldBe(packet.destination, radio)) return true
  return packet.channelName !== null && packet.hearing.observer.publicKey === radio.publicKey
}

function isOwnTraffic(packet: MeshPacket, { radio, direction }: MeshOwnTraffic): boolean {
  return direction === 'out' ? isSentBy(packet, radio) : isInboundTo(packet, radio)
}

/** Whether this is the operator's own radio sending the packet, rather than anyone hearing it. */
export function isTransmission({ route }: Pick<MeshHearing, 'route'>): boolean {
  return route.stops.length === 1 && route.stops[0]!.kind === 'sender'
}

/** Whether a message sent from here is one the operator wants to see. */
export function transmissionMeets(
  { publicKey, type }: MeshTransmission,
  { node, sender, via, receiver, ownTraffic, kinds }: MeshPacketCriteria,
): boolean {
  if (kinds.length > 0 && !kinds.includes(meshPacketKind(type))) return false
  const isWantedOut = ownTraffic.some(
    ({ radio, direction }) => direction === 'out' && radio.publicKey === publicKey,
  )
  if (ownTraffic.length > 0 && !isWantedOut) return false
  return (
    [node, sender].every((wanted) => !wanted || wanted.publicKey === publicKey) && !via && !receiver
  )
}

/** What a node did with a packet. */
export type MeshNodePart = 'sent' | 'passedOn' | 'received'

/** What `node` did with a packet, by one hearing of it, or null when it had no part. */
export function nodePart(packet: MeshPacket, node: MeshNode): MeshNodePart | null {
  if (isSentBy(packet, node)) return 'sent'
  if (isPassedOnBy(packet, node)) return 'passedOn'
  return isReceivedBy(packet, node) ? 'received' : null
}

/**
 * Whether one hearing of a packet meets `criteria`, by the rules
 * `GET <base>/packets` uses (`packet_log.py`), so a packet that arrives live is
 * kept exactly when reading the log again would find it.
 */
export function packetMeets(packet: MeshPacket, criteria: MeshPacketCriteria): boolean {
  const { node, sender, via, receiver, ownTraffic, kinds } = criteria
  if (kinds.length > 0 && !kinds.includes(meshPacketKind(packet.type))) return false
  if (ownTraffic.length > 0 && !ownTraffic.some((wanted) => isOwnTraffic(packet, wanted))) {
    return false
  }
  if (node && nodePart(packet, node) === null) return false
  if (sender && !isSentBy(packet, sender)) return false
  if (via && !isPassedOnBy(packet, via)) return false
  return !receiver || isReceivedBy(packet, receiver)
}
