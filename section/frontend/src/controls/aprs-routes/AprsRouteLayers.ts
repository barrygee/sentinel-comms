import type * as maplibregl from 'maplibre-gl'
import { watch, type WatchStopHandle } from 'vue'
import { isBrightBasemap } from '@sentinel/map-kit/utils/mapTheme'
import type { AprsStation, useCommsStore } from '../../stores/comms'
import { latestRoutes, placedRelays, type RoutePoint } from '../../utils/aprsRoutes'
import { APRS_ACCENT_COLOR } from '../../constants/aprs'
import { AprsPacketAnimations } from './AprsPacketAnimations'

type CommsStore = ReturnType<typeof useCommsStore>

const SOURCE_ID = 'comms-aprs-route'
const RELAY_LAYER_ID = `${SOURCE_ID}-relays`
const LABEL_LAYER_ID = `${SOURCE_ID}-labels`

/** Bottom to top. */
const LAYER_IDS = [RELAY_LAYER_ID, LABEL_LAYER_ID]

const RELAY_OUTLINE_PX = 2

/**
 * Draws how APRS packets reach the receiver: station, each digipeater, receiver.
 * They move as the mesh's packets do (`AprsPacketAnimations`): as they are heard,
 * and again when a station is selected. A dashed hop passes over a relay whose
 * position isn't known, or comes from a gateway. The relays the selected
 * station's latest packet went through stay marked and named while it is selected.
 *
 * "Selected" is the row open in the FILTER pane, which is also what a click on a
 * map label opens. The pane's ROUTE section says the same in words, so nothing
 * here is the only place to learn it.
 */
export class AprsRouteLayers {
  private map: maplibregl.Map | null = null
  private packets: AprsPacketAnimations | null = null
  private stopWatching: WatchStopHandle | null = null

  constructor(private readonly commsStore: CommsStore) {}

  /** Follow the stations on this map. Draws once `initLayers` has run. */
  onAdd(map: maplibregl.Map): void {
    this.map = map
    this.packets = new AprsPacketAnimations(map, this.commsStore, () => this.selectedEntry())
    this.stopWatching = watch(
      () => [
        this.commsStore.searchExpandedCallsign,
        this.commsStore.aprsShownStations,
        this.commsStore.aprsLayerVisible,
      ],
      () => this.redraw(),
    )
  }

  /** Stop following. The relay layers go with the map. */
  onRemove(): void {
    this.stopWatching?.()
    this.stopWatching = null
    this.packets?.detach()
    this.packets = null
    this.map = null
  }

  /** Add the source and layers. Run on every style load, which drops them and may change the ink. */
  initLayers(): void {
    const map = this.map
    if (!map) return
    this.packets?.applyTheme()
    for (const id of LAYER_IDS) if (map.getLayer(id)) map.removeLayer(id)
    if (map.getSource(SOURCE_ID)) map.removeSource(SOURCE_ID)

    const ink = isBrightBasemap() ? '#000000' : APRS_ACCENT_COLOR
    const casing = isBrightBasemap() ? '#ffffff' : '#000000'
    map.addSource(SOURCE_ID, { type: 'geojson', data: this.buildFeatures() })
    map.addLayer({
      id: RELAY_LAYER_ID,
      type: 'circle',
      source: SOURCE_ID,
      paint: {
        'circle-radius': 5,
        'circle-color': casing,
        'circle-stroke-color': ink,
        'circle-stroke-width': RELAY_OUTLINE_PX,
      },
    })
    map.addLayer({
      id: LABEL_LAYER_ID,
      type: 'symbol',
      source: SOURCE_ID,
      filter: ['get', 'named'],
      layout: {
        'text-field': ['get', 'callsign'],
        'text-font': ['Barlow Condensed Medium'],
        'text-size': 14,
        'text-letter-spacing': 0.08,
        'text-anchor': 'top',
        'text-offset': [0, 0.8],
        'text-allow-overlap': true,
        'text-ignore-placement': true,
      },
      paint: { 'text-color': ink, 'text-halo-color': casing, 'text-halo-width': 1 },
    })
  }

  private redraw(): void {
    const source = this.map?.getSource(SOURCE_ID) as maplibregl.GeoJSONSource | undefined
    source?.setData(this.buildFeatures())
  }

  /** The selected entry, while the APRS layer is showing it. */
  private selectedEntry(): AprsStation | undefined {
    if (!this.commsStore.aprsLayerVisible) return undefined
    return this.commsStore.aprsShownStations.find(
      (entry) => entry.callsign === this.commsStore.searchExpandedCallsign,
    )
  }

  private buildFeatures(): GeoJSON.FeatureCollection {
    const entry = this.selectedEntry()
    const features: GeoJSON.Feature[] = []
    if (!entry) return { type: 'FeatureCollection', features }
    // Routes can share a digipeater: one mark each.
    const relays = new Map<string, RoutePoint>(
      latestRoutes(entry.routes)
        .flatMap(placedRelays)
        .map(({ callsign, position }) => [callsign, position]),
    )
    const labelled = new Set(this.commsStore.aprsShownStations.map((station) => station.callsign))
    for (const [callsign, position] of relays) {
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: position },
        // A digipeater heard lately has its own station label already.
        properties: { callsign, named: !labelled.has(callsign) },
      })
    }
    return { type: 'FeatureCollection', features }
  }
}
