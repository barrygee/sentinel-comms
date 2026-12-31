import type * as maplibregl from 'maplibre-gl'
import { watch, type WatchStopHandle } from 'vue'
import { currentMapTheme, isBrightBasemap } from '@sentinel/map-kit/utils/mapTheme'
import { MeshLivePacketsLayer } from '@sentinel/meshcore/map/MeshLivePacketsLayer'
import { MESH_PALETTES } from '@sentinel/meshcore/map/meshPalette'
import type { MeshPacketKind } from '@sentinel/meshcore/map/meshSymbols'
import type { RouteLeg as AnimatedLeg } from '@sentinel/meshcore/map/packetAnimation'
import { meshGroundFor } from '../../composables/commsMesh'
import { APRS_ACCENT_COLOR } from '../../constants/aprs'
import type { AprsRoute, AprsStation, useCommsStore } from '../../stores/comms'
import {
  latestRoutes,
  routeLegs,
  SAME_TRANSMISSION_MS,
  transmitterPosition,
} from '../../utils/aprsRoutes'

type CommsStore = ReturnType<typeof useCommsStore>

/** The mesh's kinds of packet mean nothing here, so every APRS packet is drawn as one. */
const APRS_PACKET_KIND: MeshPacketKind = 'other'

/** The callsign of the station whose radio sent an entry's packets: an object's are its owner's. */
function transmitterCallsign(entry: AprsStation): string {
  return entry.owner ?? entry.callsign
}

/**
 * APRS packets moving along their routes to the receiver, drawn by the mesh
 * map's own packet layer so that both move alike: each packet travels hop by hop
 * as it is heard, its trail fading behind it, and choosing a station plays its
 * latest packet again, along every route it took.
 */
export class AprsPacketAnimations {
  private readonly packets: MeshLivePacketsLayer
  private readonly stopWatching: WatchStopHandle[]
  /** When the newest packet dealt with was heard (the server's clock), or null before the first list. */
  private newestHeardMs: number | null = null
  /** When each station's current transmission was first heard, to tell its copies from its next one. */
  private readonly transmissionStartedMs = new Map<string, number>()

  constructor(
    map: maplibregl.Map,
    private readonly commsStore: CommsStore,
    /** The entry whose route is on show, if any. */
    selectedEntry: () => AprsStation | undefined,
  ) {
    this.packets = new MeshLivePacketsLayer(map)
    this.stopWatching = [
      watch(
        () => commsStore.aprsLayerVisible,
        (isVisible) => this.packets.setVisible(isVisible),
        { immediate: true },
      ),
      watch(
        () => commsStore.aprsStations,
        () => this.playNewlyHeard(),
      ),
      // By callsign: each poll brings a new object for the same station.
      watch(
        () => selectedEntry()?.callsign,
        () => this.replay(selectedEntry()),
        { immediate: true },
      ),
    ]
  }

  /** Draw in the ink of the basemap on screen. Nothing is drawn before the first call. */
  applyTheme(): void {
    const palette = MESH_PALETTES[meshGroundFor(currentMapTheme())]
    const ink = isBrightBasemap() ? '#000000' : APRS_ACCENT_COLOR
    this.packets.setPalette({
      ...palette,
      packets: { ...palette.packets, [APRS_PACKET_KIND]: ink },
    })
  }

  /** Stop, and take the animations' canvas off the map. */
  detach(): void {
    for (const stop of this.stopWatching) stop()
    this.packets.detach()
  }

  /** Play every packet heard since the last list. The first list is history, not news. */
  private playNewlyHeard(): void {
    const { aprsStations, aprsShownStations } = this.commsStore
    const heardUpToMs = this.newestHeardMs
    this.newestHeardMs = Math.max(
      heardUpToMs ?? 0,
      ...aprsStations.flatMap(({ routes }) => routes.map((route) => route.last_heard_ms)),
    )
    if (heardUpToMs === null) return
    for (const entry of aprsShownStations) {
      const newRoutes = entry.routes
        .filter((route) => route.last_heard_ms > heardUpToMs)
        .sort((earlier, later) => earlier.last_heard_ms - later.last_heard_ms)
      for (const route of newRoutes) {
        this.packets.playLegs(
          this.transmissionKey(transmitterCallsign(entry), route.last_heard_ms),
          APRS_PACKET_KIND,
          this.animatedLegs(entry, route),
        )
      }
    }
  }

  private replay(entry: AprsStation | undefined): void {
    if (!entry) return
    const routes = latestRoutes(entry.routes).map((route) => this.animatedLegs(entry, route))
    if (routes.some((legs) => legs.length > 0)) this.packets.replayLegs(APRS_PACKET_KIND, routes)
  }

  /**
   * A name for the transmission heard at `heardMs`. Copies of one share it, so
   * that a hop they have in common is drawn once.
   */
  private transmissionKey(callsign: string, heardMs: number): string {
    let startedMs = this.transmissionStartedMs.get(callsign)
    if (startedMs === undefined || heardMs - startedMs > SAME_TRANSMISSION_MS) {
      startedMs = heardMs
      this.transmissionStartedMs.set(callsign, startedMs)
    }
    return `${callsign}@${startedMs}`
  }

  private animatedLegs(entry: AprsStation, route: AprsRoute): AnimatedLeg[] {
    const { aprsStations, aprsReceiverPosition } = this.commsStore
    return (
      routeLegs(route, transmitterPosition(entry, aprsStations), aprsReceiverPosition)
        // A digipeater can share its owner's position: such a hop has no length to travel.
        .filter(({ from, to }) => from[0] !== to[0] || from[1] !== to[1])
        .map(({ from, to, inferred }) => ({ from, to, certain: !inferred }))
    )
  }
}
