import type { Map as MapLibreMap } from 'maplibre-gl'
import { computed, onScopeDispose, ref, watch, type Ref } from 'vue'
import type { MeshNode, MeshPacket } from '../api/meshTypes'
import { centreOnPlace, framePlaces, type MapEdges } from '../map/mapFraming'
import { MeshLinksLayer } from '../map/MeshLinksLayer'
import { MeshLivePacketsLayer } from '../map/MeshLivePacketsLayer'
import { MeshNodesLayer, type MeshLabelFonts } from '../map/MeshNodesLayer'
import { DEFAULT_MESH_LABEL_FIELDS, type MeshLabelFields } from '../map/meshLabel'
import { MESH_PALETTES, type MeshGround } from '../map/meshPalette'
import { nodePosition, routePlaces } from '../map/meshPositions'
import { putMeshImages } from '../map/meshSymbolImages'
import { useMeshLogStore } from '../stores/meshLogStore'
import { MESH_ACTIVE_WINDOW_MS, useMeshStore, type MeshMapRequest } from '../stores/meshStore'

/** Room left around a route, for the symbols at its ends. */
const FRAME_MARGIN_PX = 48

/** What the mesh's map layers need from their host. */
export interface MeshMapLayersOptions {
  /** Whether the mesh is on show. */
  visible: Ref<boolean>
  /** The basemap on screen. A change is drawn on the style load it comes with. */
  ground: Ref<MeshGround>
  /** The fonts for the nodes' names, if the basemap style serves others. */
  labelFonts?: MeshLabelFonts
  /** What the nodes' labels show: by default their symbol and name. */
  labelFields?: Ref<Readonly<MeshLabelFields>>
  /** The public keys of the operator's own radios, drawn apart from other nodes. */
  ownKeys?: Ref<ReadonlySet<string>>
  /** How long a node stays on the map after it was last heard. By default for as long as it is known. */
  nodesShownForMinutes?: Ref<number>
  /** What covers each edge of the map (px), so a replayed route is framed clear of it. */
  coveredEdges?: () => MapEdges
  /**
   * Whether the map moves to show what the operator asks for. By default it does. One that stays
   * where it was put still plays a packet again, on whatever of its way is in view.
   */
  movesToRequests?: boolean
}

const MS_PER_MINUTE = 60_000

const NOTHING_COVERED: MapEdges = { top: 0, right: 0, bottom: 0, left: 0 }

/**
 * Draw the mesh store on a host's map: links, then nodes, then live packets on
 * top. Live packets follow the log's filters, and clicking a node filters the
 * log to the packets it sent, passed on or received. The host calls
 * `onStyleLoaded` after every style load, the first included, since a new style
 * drops the layers.
 */
export function useMeshMapLayers({
  visible,
  ground,
  labelFonts = { latin: 'Noto Sans Regular', other: 'Noto Sans Regular' },
  labelFields = ref(DEFAULT_MESH_LABEL_FIELDS),
  ownKeys = ref(new Set<string>()),
  nodesShownForMinutes = ref(Infinity),
  coveredEdges = () => NOTHING_COVERED,
  movesToRequests = true,
}: MeshMapLayersOptions): {
  onStyleLoaded: (map: MapLibreMap) => void
  /** Let go of the map. Call it before the map is removed. */
  detach: () => void
} {
  const store = useMeshStore()
  const log = useMeshLogStore()
  let layers: {
    map: MapLibreMap
    links: MeshLinksLayer
    nodes: MeshNodesLayer
    packets: MeshLivePacketsLayer
  } | null = null

  /** When a node last heard at `lastActiveAt` leaves the map (Unix ms). */
  const leavesAt = ({ lastActiveAt }: MeshNode) =>
    lastActiveAt + nodesShownForMinutes.value * MS_PER_MINUTE
  /** The nodes heard recently enough to be on the map, the one the log is for, and the operator's own radios. */
  const shownNodes = computed<ReadonlyMap<string, MeshNode>>(() => {
    return new Map(
      [...store.nodes].filter(
        ([publicKey, node]) =>
          leavesAt(node) >= store.now ||
          publicKey === log.nodeFilters.node ||
          ownKeys.value.has(publicKey),
      ),
    )
  })

  function drawNodes(): void {
    layers?.nodes.setNodes(
      shownNodes.value.values(),
      store.now - MESH_ACTIVE_WINDOW_MS,
      store.now,
      ownKeys.value,
    )
  }

  function drawLinks(): void {
    layers?.links.setLinks(store.links, shownNodes.value)
  }

  let leavingTimer: ReturnType<typeof setTimeout> | undefined

  /** Draw the nodes and the links between them, and again as soon as the next node's time is up. */
  function drawNodesAndLinks(): void {
    drawNodes()
    drawLinks()
    clearTimeout(leavingTimer)
    if (!layers) return
    let nextLeavesAt = Infinity
    for (const node of shownNodes.value.values()) {
      if (leavesAt(node) >= store.now) nextLeavesAt = Math.min(nextLeavesAt, leavesAt(node))
    }
    const waitMs = nextLeavesAt + 1 - Date.now()
    // Any later, and the redraw each minute comes first.
    if (waitMs > MS_PER_MINUTE) return
    leavingTimer = setTimeout(() => {
      store.tick()
      drawNodesAndLinks()
    }, waitMs)
  }

  function applyVisibility(): void {
    layers?.links.setVisible(visible.value && store.linksShown && store.retainedShown)
    layers?.nodes.setVisible(visible.value)
    layers?.packets.setVisible(visible.value)
  }

  /** A click on a node asks for its packets, and a second one leaves it again. */
  function chooseNode(publicKey: string): void {
    if (log.chosenNode?.publicKey === publicKey) log.leaveNode()
    else log.showPacketsOf('node', publicKey)
  }

  function onStyleLoaded(map: MapLibreMap): void {
    layers ??= {
      map,
      links: new MeshLinksLayer(map),
      nodes: new MeshNodesLayer(map, labelFonts, chooseNode),
      packets: new MeshLivePacketsLayer(map),
    }
    drawAll()
  }

  /** Draw every layer afresh, in order: adding some again would put them over the rest. */
  function drawAll(): void {
    if (!layers) return
    const palette = MESH_PALETTES[ground.value]
    putMeshImages(layers.map, palette)
    layers.nodes.setLabelFields(labelFields.value)
    layers.nodes.setChosen(log.nodeFilters.node)
    layers.links.draw(palette)
    layers.nodes.draw(palette)
    layers.packets.setPalette(palette)
    applyVisibility()
    drawNodesAndLinks()
  }

  function framePadding(): MapEdges {
    const { top, right, bottom, left } = coveredEdges()
    return {
      top: top + FRAME_MARGIN_PX,
      right: right + FRAME_MARGIN_PX,
      bottom: bottom + FRAME_MARGIN_PX,
      left: left + FRAME_MARGIN_PX,
    }
  }

  function showOnMap(request: MeshMapRequest): void {
    if (!layers) return
    if (!movesToRequests) {
      if (request.kind === 'replay') layers.packets.replay(request.packet)
      return
    }
    if (request.kind === 'locate') {
      centreOnPlace(layers.map, request.position, framePadding())
      return
    }
    const places = routePlaces(request.packet.hearings)
    if (places.length === 0) return
    // `layers` is read again once the map has moved: it may have gone meanwhile.
    framePlaces(layers.map, places, framePadding(), () => layers?.packets.replay(request.packet))
  }

  function detach(): void {
    clearTimeout(leavingTimer)
    layers?.packets.detach()
    layers?.nodes.detach()
    layers = null
  }

  // By the minute too, since what is shown, what is faded and how long ago a node was heard change by
  // themselves. Links go with their nodes, whose places may arrive after them.
  watch(
    [() => store.nodes, () => Math.floor(store.now / MS_PER_MINUTE), ownKeys, nodesShownForMinutes],
    drawNodesAndLinks,
  )
  watch(
    () => log.nodeFilters.node,
    (publicKey) => {
      layers?.nodes.setChosen(publicKey)
      drawNodesAndLinks()
    },
  )
  watch(labelFields, drawAll)
  watch(() => store.links, drawLinks)
  watch([visible, () => store.linksShown, () => store.retainedShown], applyVisibility)
  /** Whether one of the operator's own radios is known, not guessed, to have sent a packet. */
  function isSentFromHere({ sender }: MeshPacket): boolean {
    return !!sender?.publicKey && !sender.ambiguous && ownKeys.value.has(sender.publicKey)
  }

  const stopListening = store.onLivePacket((packet) => {
    if (!log.accepts(packet)) return
    if (isSentFromHere(packet)) layers?.packets.playOwn(packet, store.uncertainHopsShown)
    else layers?.packets.play(packet, store.uncertainHopsShown)
  })
  const stopHearingTransmissions = store.onTransmission((transmission) => {
    if (!log.acceptsTransmission(transmission)) return
    const from = nodePosition(store.nodes.get(transmission.publicKey))
    if (!from) return
    layers?.packets.showTransmission(transmission.type, from)
  })
  const stopShowing = store.onMapRequest(showOnMap)
  onScopeDispose(() => {
    stopListening()
    stopHearingTransmissions()
    stopShowing()
    detach()
  })

  return { onStyleLoaded, detach }
}
