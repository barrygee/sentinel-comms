import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue'
import type {
  MeshNode,
  MeshPacket,
  MeshPacketFilters,
  MeshPacketPage,
  MeshTransmission,
} from '../api/meshTypes'
import {
  isTransmission,
  nodePart,
  packetMeets,
  transmissionMeets,
  type MeshNodePart,
  type MeshPacketCriteria,
  type MeshTrafficDirection,
} from '../log/packetFilter'
import { meshPacketTypesOf, type MeshPacketKind } from '../map/meshSymbols'
import { useMeshPaneStore, type MeshPane } from './meshPaneStore'
import { useMeshStore } from './meshStore'

/** The most packets read at once (the API's own limit), and the room the log has for live ones. */
export const MESH_LOG_LIMIT = 500
/** The node filters, by where on a packet's way the node is: anywhere, for `node`. */
export type MeshNodeFilter = 'node' | 'sender' | 'via' | 'receiver'

/** One way of the traffic of one of the operator's radios, by its public key. */
export interface MeshOwnTrafficChoice {
  publicKey: string
  direction: MeshTrafficDirection
}

/** The blocks a packet's details are in. */
export type MeshPacketBlockName = 'packet' | 'hearings' | 'payload' | 'bytes'

const ANY_NODES: Record<MeshNodeFilter, string | null> = {
  node: null,
  sender: null,
  via: null,
  receiver: null,
}

/**
 * The live log: which packets the operator wants, and those heard. The filters
 * govern the packets drawn on the map as well, so the two always tell the same story.
 */
export const useMeshLogStore = defineStore('meshLog', () => {
  const mesh = useMeshStore()
  const pane = useMeshPaneStore()

  /** The public key each node filter asks for, or null for any node. */
  const nodeFilters = ref({ ...ANY_NODES })
  const kinds = ref<MeshPacketKind[]>([])
  /**
   * The blocks of a packet's details that are folded away, whichever packet is open. The long ones
   * start so, which keeps every heading in reach.
   */
  const foldedBlocks = ref<MeshPacketBlockName[]>(['hearings', 'bytes'])
  /** The operator's own traffic asked for: any of these, or everyone's when there are none. */
  const ownTraffic = ref<MeshOwnTrafficChoice[]>([])
  /** The node the log is for and its place on a packet's way, when only one node is asked for. */
  const chosenNode = computed(() => {
    const [chosen, another] = (
      Object.entries(nodeFilters.value) as [MeshNodeFilter, string | null][]
    ).filter(([, publicKey]) => publicKey !== null)
    if (!chosen || another) return null
    const [filter, publicKey] = chosen
    return { filter, publicKey: publicKey! }
  })

  /** What was on show and asked for before a node was chosen, to go back to. */
  let beforeNode: {
    pane: MeshPane | null
    kinds: MeshPacketKind[]
    ownTraffic: MeshOwnTrafficChoice[]
  } | null = null

  /** Packets that meet the filters, by hash. */
  const packets = shallowRef<ReadonlyMap<string, MeshPacket>>(new Map())
  /** The time to go on looking back from, or null when every match is listed. */
  const olderFrom = ref<number | null>(null)
  const olderState = ref<'idle' | 'reading' | 'failed'>('idle')
  /** The most packets held: the oldest make way for live ones. It grows as the operator looks back. */
  let capacity = MESH_LOG_LIMIT
  const readState = ref<'reading' | 'ready' | 'failed'>('reading')
  // Hearings that arrive while the log is being read, which the answer may be too old to hold.
  let heardDuringRead: MeshPacket[] | null = null
  /** The node with this key, or enough of one to match by key when it isn't known (yet). */
  function nodeOf(publicKey: string): MeshNode {
    return (
      mesh.nodes.get(publicKey) ?? {
        publicKey,
        name: null,
        role: 'none',
        latitude: null,
        longitude: null,
        firstHeardAt: 0,
        lastHeardAt: 0,
        lastActiveAt: 0,
      }
    )
  }
  function wantedNode(publicKey: string | null): MeshNode | null {
    return publicKey === null ? null : nodeOf(publicKey)
  }

  const criteria = computed<MeshPacketCriteria>(() => ({
    node: wantedNode(nodeFilters.value.node),
    sender: wantedNode(nodeFilters.value.sender),
    via: wantedNode(nodeFilters.value.via),
    receiver: wantedNode(nodeFilters.value.receiver),
    ownTraffic: ownTraffic.value.map(({ publicKey, direction }) => ({
      radio: nodeOf(publicKey),
      direction,
    })),
    kinds: kinds.value,
  }))
  const activeFilterCount = computed(
    () =>
      Object.values(nodeFilters.value).filter((publicKey) => publicKey !== null).length +
      (ownTraffic.value.length > 0 ? 1 : 0) +
      (kinds.value.length > 0 ? 1 : 0),
  )

  /** The matching packets, newest first. */
  const shownPackets = computed<readonly MeshPacket[]>(() => {
    const since = mesh.shownSince ?? 0
    // By first hearing, so a row stays put while more observers report the same packet.
    return [...packets.value.values()]
      .filter((packet) => packet.lastHeardAt >= since)
      .sort((first, second) => second.firstHeardAt - first.firstHeardAt)
  })
  /** Whether a live packet belongs in the log and on the map. */
  function accepts(packet: MeshPacket): boolean {
    return packetMeets(packet, criteria.value)
  }

  /** Whether a message sent from here belongs on the map. */
  function acceptsTransmission(transmission: MeshTransmission): boolean {
    return transmissionMeets(transmission, criteria.value)
  }

  /** What the node the log is for did with a packet, or null when it is for no one node. */
  function partInPacket(packet: MeshPacket): MeshNodePart | null {
    const { node } = criteria.value
    return node && nodePart(packet, node)
  }

  /** The radios whose own traffic is asked for this way, or undefined for none. */
  function ownRadios(direction: MeshTrafficDirection): string[] | undefined {
    const chosen = ownTraffic.value.filter((choice) => choice.direction === direction)
    return chosen.length > 0 ? chosen.map(({ publicKey }) => publicKey) : undefined
  }

  /** The API filters for what the log wants now. */
  function apiFilters(): MeshPacketFilters {
    const { node, sender, via, receiver } = nodeFilters.value
    return {
      node: node ?? undefined,
      sender: sender ?? undefined,
      via: via ?? undefined,
      receiver: receiver ?? undefined,
      outboundFrom: ownRadios('out'),
      inboundTo: ownRadios('in'),
      types: kinds.value.length > 0 ? meshPacketTypesOf(kinds.value) : undefined,
      since: mesh.shownSince ?? undefined,
      limit: MESH_LOG_LIMIT,
    }
  }

  /** Add one hearing to `known`: a new row if it matches, or news of a packet already listed. */
  function putHearing(known: Map<string, MeshPacket>, packet: MeshPacket): void {
    const listed = known.get(packet.hash)
    if (listed) {
      // The row keeps the hearing it was listed for: this one may not meet the filters. A
      // message sent from here gives way to the first hearing of it, which shows a path.
      const shown = isTransmission(listed.hearing) && accepts(packet) ? packet : listed
      known.set(packet.hash, {
        ...packet,
        observationCount: Math.max(listed.observationCount, packet.observationCount),
        lastHeardAt: Math.max(listed.lastHeardAt, packet.lastHeardAt),
        firstHeardAt: Math.min(listed.firstHeardAt, packet.firstHeardAt),
        sender: shown.sender,
        destination: shown.destination,
        hearing: shown.hearing,
      })
    } else if (accepts(packet)) {
      known.set(packet.hash, packet)
    }
  }

  /** Take in one live hearing. */
  function receive(packet: MeshPacket): void {
    heardDuringRead?.push(packet)
    const updated = new Map(packets.value)
    putHearing(updated, packet)
    if (updated.size > capacity) {
      const [oldest] = [...updated.values()].sort(
        (first, second) => first.lastHeardAt - second.lastHeardAt,
      )
      updated.delete(oldest!.hash)
      olderFrom.value = oldest!.lastHeardAt
    }
    packets.value = updated
  }

  function beginRead(): void {
    heardDuringRead = []
    readState.value = 'reading'
    olderState.value = 'idle'
  }

  /** Take in the packets a read found, with any heard while it was on its way. */
  function finishRead(page: MeshPacketPage): void {
    const updated = new Map(page.packets.map((packet) => [packet.hash, packet]))
    for (const packet of heardDuringRead ?? []) putHearing(updated, packet)
    heardDuringRead = null
    packets.value = updated
    olderFrom.value = page.nextUntil
    capacity = MESH_LOG_LIMIT
    readState.value = 'ready'
  }

  /** Take in packets from before those listed. */
  function finishOlderRead(page: MeshPacketPage): void {
    // One listed already has the later news.
    packets.value = new Map([
      ...page.packets.map((packet) => [packet.hash, packet] as const),
      ...packets.value,
    ])
    olderFrom.value = page.nextUntil
    capacity = packets.value.size + MESH_LOG_LIMIT
    olderState.value = 'idle'
  }

  function failRead(): void {
    heardDuringRead = null
    readState.value = 'failed'
  }

  /** Narrow what is already listed at once; the read that follows fills in the rest. */
  function applyFilters(): void {
    packets.value = new Map([...packets.value].filter(([, packet]) => accepts(packet)))
  }

  /** Ask for packets with this node in this place, or with any node there. */
  function filterByNode(filter: MeshNodeFilter, publicKey: string | null): void {
    // Chosen here, among the filters, it has nowhere to go back to.
    beforeNode = null
    nodeFilters.value = { ...nodeFilters.value, [filter]: publicKey }
    applyFilters()
  }

  /** Ask for the node the log is for in another place on a packet's way. */
  function placeChosenNode(filter: MeshNodeFilter): void {
    if (chosenNode.value === null) return
    nodeFilters.value = { ...ANY_NODES, [filter]: chosenNode.value.publicKey }
    applyFilters()
  }

  function foldBlock(name: MeshPacketBlockName, isFolded: boolean): void {
    const others = foldedBlocks.value.filter((folded) => folded !== name)
    foldedBlocks.value = isFolded ? [...others, name] : others
  }

  /** Whether this traffic of the operator's own is asked for. */
  function wantsOwnTraffic(publicKey: string, direction: MeshTrafficDirection): boolean {
    return ownTraffic.value.some(
      (choice) => choice.publicKey === publicKey && choice.direction === direction,
    )
  }

  /** Ask for one way of the traffic of one of the operator's radios as well, or no longer. */
  function toggleOwnTraffic(publicKey: string, direction: MeshTrafficDirection): void {
    ownTraffic.value = wantsOwnTraffic(publicKey, direction)
      ? ownTraffic.value.filter(
          (choice) => choice.publicKey !== publicKey || choice.direction !== direction,
        )
      : [...ownTraffic.value, { publicKey, direction }]
    applyFilters()
  }

  function toggleKind(kind: MeshPacketKind): void {
    kinds.value = kinds.value.includes(kind)
      ? kinds.value.filter((chosen) => chosen !== kind)
      : [...kinds.value, kind]
    applyFilters()
  }

  /** Show every kind of packet. */
  function clearKinds(): void {
    kinds.value = []
    applyFilters()
  }

  function clearFilters(): void {
    beforeNode = null
    nodeFilters.value = { ...ANY_NODES }
    ownTraffic.value = []
    clearKinds()
  }

  /**
   * List the packets with this node in this place, whatever else was asked for before.
   * {@link leaveNode} goes back to that.
   */
  function showPacketsOf(filter: MeshNodeFilter, publicKey: string): void {
    const before = { pane: pane.openPane, kinds: kinds.value, ownTraffic: ownTraffic.value }
    // From one node to another, the way back is still to before the first.
    const wayBack = (chosenNode.value && beforeNode) ?? before
    clearFilters()
    filterByNode(filter, publicKey)
    beforeNode = wayBack
    pane.openPane = 'traffic'
  }

  /**
   * Ask for no node in particular. After {@link showPacketsOf} that is back to the list and filters
   * from before; one chosen among the filters leaves the others as they are.
   */
  function leaveNode(): void {
    if (beforeNode !== null) {
      kinds.value = beforeNode.kinds
      ownTraffic.value = beforeNode.ownTraffic
      pane.openPane = beforeNode.pane ?? 'traffic'
      beforeNode = null
    }
    nodeFilters.value = { ...ANY_NODES }
    applyFilters()
  }

  return {
    nodeFilters,
    chosenNode,
    kinds,
    ownTraffic,
    olderFrom,
    olderState,
    readState,
    activeFilterCount,
    shownPackets,
    accepts,
    acceptsTransmission,
    partInPacket,
    apiFilters,
    receive,
    beginRead,
    finishRead,
    finishOlderRead,
    failRead,
    filterByNode,
    placeChosenNode,
    foldedBlocks,
    foldBlock,
    wantsOwnTraffic,
    toggleOwnTraffic,
    toggleKind,
    clearKinds,
    clearFilters,
    showPacketsOf,
    leaveNode,
  }
})

export type MeshLogStore = ReturnType<typeof useMeshLogStore>
