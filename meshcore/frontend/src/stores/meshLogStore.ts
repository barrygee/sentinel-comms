import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue'
import type { MeshNode, MeshPacket, MeshPacketFilters, MeshPacketPage } from '../api/meshTypes'
import { packetMeets, type MeshPacketCriteria } from '../log/packetFilter'
import { meshPacketTypesOf, type MeshPacketKind } from '../map/meshSymbols'
import { MESH_ACTIVE_WINDOW_MS, useMeshStore } from './meshStore'

/** The most packets the log holds, which is also the most the API lists at once. */
export const MESH_LOG_LIMIT = 500
/** The node filters, by where on a packet's way the node is. */
export type MeshNodeFilter = 'sender' | 'via' | 'receiver'

/**
 * The live log: which packets the operator wants, and those heard. The filters
 * govern the packets drawn on the map as well, so the two always tell the same story.
 */
export const useMeshLogStore = defineStore('meshLog', () => {
  const mesh = useMeshStore()

  /** The public key each node filter asks for, or null for any node. */
  const nodeFilters = ref<Record<MeshNodeFilter, string | null>>({
    sender: null,
    via: null,
    receiver: null,
  })
  const kinds = ref<MeshPacketKind[]>([])

  /** Packets that meet the filters, by hash. */
  const packets = shallowRef<ReadonlyMap<string, MeshPacket>>(new Map())
  /** Whether older packets in the window may match too. */
  const hasMore = ref(false)
  const readState = ref<'reading' | 'ready' | 'failed'>('reading')
  // Hearings that arrive while the log is being read, which the answer may be too old to hold.
  let heardDuringRead: MeshPacket[] | null = null
  /** The node with this key, or enough of one to match by key when it isn't known (yet). */
  function wantedNode(publicKey: string | null): MeshNode | null {
    if (publicKey === null) return null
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

  const criteria = computed<MeshPacketCriteria>(() => ({
    sender: wantedNode(nodeFilters.value.sender),
    via: wantedNode(nodeFilters.value.via),
    receiver: wantedNode(nodeFilters.value.receiver),
    kinds: kinds.value,
  }))
  const activeFilterCount = computed(
    () =>
      Object.values(nodeFilters.value).filter((publicKey) => publicKey !== null).length +
      (kinds.value.length > 0 ? 1 : 0),
  )

  /** The matching packets of the last {@link MESH_ACTIVE_WINDOW_MS}, newest first. */
  const shownPackets = computed<readonly MeshPacket[]>(() => {
    const windowStart = mesh.shownSince(MESH_ACTIVE_WINDOW_MS, mesh.now)
    // By first hearing, so a row stays put while more observers report the same packet.
    return [...packets.value.values()]
      .filter((packet) => packet.lastHeardAt >= windowStart)
      .sort((first, second) => second.firstHeardAt - first.firstHeardAt)
  })
  /** Whether a live packet belongs in the log and on the map. */
  function accepts(packet: MeshPacket): boolean {
    return packetMeets(packet, criteria.value)
  }

  /** The API filters for what the log wants now. */
  function apiFilters(): MeshPacketFilters {
    const { sender, via, receiver } = nodeFilters.value
    return {
      sender: sender ?? undefined,
      via: via ?? undefined,
      receiver: receiver ?? undefined,
      types: kinds.value.length > 0 ? meshPacketTypesOf(kinds.value) : undefined,
      since: mesh.shownSince(MESH_ACTIVE_WINDOW_MS),
      limit: MESH_LOG_LIMIT,
    }
  }

  /** Add one hearing to `known`: a new row if it matches, or news of a packet already listed. */
  function putHearing(known: Map<string, MeshPacket>, packet: MeshPacket): void {
    const listed = known.get(packet.hash)
    if (listed) {
      // The row keeps the hearing it was listed for: this one may not meet the filters.
      known.set(packet.hash, {
        ...packet,
        observationCount: Math.max(listed.observationCount, packet.observationCount),
        lastHeardAt: Math.max(listed.lastHeardAt, packet.lastHeardAt),
        sender: listed.sender,
        destination: listed.destination,
        hearing: listed.hearing,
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
    if (updated.size > MESH_LOG_LIMIT) {
      const [oldest] = [...updated.values()].sort(
        (first, second) => first.lastHeardAt - second.lastHeardAt,
      )
      updated.delete(oldest!.hash)
      hasMore.value = true
    }
    packets.value = updated
  }

  function beginRead(): void {
    heardDuringRead = []
    readState.value = 'reading'
  }

  /** Take in the packets a read found, with any heard while it was on its way. */
  function finishRead(page: MeshPacketPage): void {
    const updated = new Map(page.packets.map((packet) => [packet.hash, packet]))
    for (const packet of heardDuringRead ?? []) putHearing(updated, packet)
    heardDuringRead = null
    packets.value = updated
    hasMore.value = page.hasMore
    readState.value = 'ready'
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
    nodeFilters.value = { ...nodeFilters.value, [filter]: publicKey }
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
    nodeFilters.value = { sender: null, via: null, receiver: null }
    clearKinds()
  }

  return {
    nodeFilters,
    kinds,
    hasMore,
    readState,
    activeFilterCount,
    shownPackets,
    accepts,
    apiFilters,
    receive,
    beginRead,
    finishRead,
    failRead,
    filterByNode,
    toggleKind,
    clearKinds,
    clearFilters,
  }
})

export type MeshLogStore = ReturnType<typeof useMeshLogStore>
