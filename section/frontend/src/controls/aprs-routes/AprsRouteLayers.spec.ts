import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import type * as maplibregl from 'maplibre-gl'
import { AprsRouteLayers } from './AprsRouteLayers'
import { useCommsStore } from '../../stores/comms'
import { aprsHopFixture, aprsRouteFixture, aprsStationFixture } from '../../testing/aprsFixtures'

// The moving packets have specs of their own.
const animations = vi.hoisted(() => ({
  created: vi.fn(),
  applyTheme: vi.fn(),
  detach: vi.fn(),
}))
vi.mock('./AprsPacketAnimations', () => ({
  AprsPacketAnimations: class {
    applyTheme = animations.applyTheme
    detach = animations.detach
    constructor(...options: unknown[]) {
      animations.created(...options)
    }
  },
}))

const SOURCE = 'comms-aprs-route'

interface FakeLayer {
  id: string
  paint: Record<string, unknown>
}

/** A map holding just sources and layers, refusing duplicates as MapLibre does. */
function makeFakeMap() {
  const layers = new Map<string, FakeLayer>()
  const sources = new Map<string, { data: GeoJSON.FeatureCollection }>()
  const map = {
    getLayer: (id: string) => layers.get(id),
    removeLayer: (id: string) => layers.delete(id),
    addLayer: (layer: FakeLayer) => {
      if (layers.has(layer.id)) throw new Error(`duplicate layer ${layer.id}`)
      layers.set(layer.id, layer)
    },
    getSource: (id: string) => sources.get(id),
    removeSource: (id: string) => {
      if (layers.size > 0) throw new Error('source in use')
      sources.delete(id)
    },
    addSource: (id: string, { data }: { data: GeoJSON.FeatureCollection }) => {
      if (sources.has(id)) throw new Error(`duplicate source ${id}`)
      const source = {
        data,
        setData: (next: GeoJSON.FeatureCollection) => (source.data = next),
      }
      sources.set(id, source)
    },
  }
  return { map: map as unknown as maplibregl.Map, layers, sources }
}

describe('AprsRouteLayers', () => {
  let store: ReturnType<typeof useCommsStore>
  let fake: ReturnType<typeof makeFakeMap>
  let routeLayers: AprsRouteLayers

  const station = aprsStationFixture({
    longitude: -1,
    latitude: 52,
    routes: [aprsRouteFixture(), aprsRouteFixture([aprsHopFixture()])],
  })

  beforeEach(() => {
    localStorage.clear()
    vi.clearAllMocks()
    setActivePinia(createPinia())
    store = useCommsStore()
    store.setAprsLayerVisible(true)
    store.setAprsReceiverPosition([0, 51])
    store.aprsStations = [station]
    fake = makeFakeMap()
    routeLayers = new AprsRouteLayers(store)
    routeLayers.onAdd(fake.map)
    routeLayers.initLayers()
  })
  afterEach(() => {
    routeLayers.onRemove()
    delete document.documentElement.dataset.mapTheme
  })

  /** The relays marked on the map. */
  function relays() {
    return fake.sources.get(SOURCE)!.data.features
  }
  async function select(callsign: string) {
    store.setSearchExpandedCallsign(callsign)
    await nextTick()
  }

  it('draws nothing until a station is selected', () => {
    expect(relays()).toEqual([])
  })

  it('marks the relays of the selected station’s latest packet, where they are', async () => {
    await select('M0ABC-9')
    expect(relays()).toEqual([
      {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [-0.4, 51.6] },
        properties: { callsign: 'MB7UAA', named: true },
      },
    ])
  })

  it('marks a shared digipeater once, naming it only when the map does not already', async () => {
    const viaBoth = aprsRouteFixture([aprsHopFixture(), aprsHopFixture({ callsign: 'MB7UBB' })])
    store.aprsStations = [
      { ...station, routes: [aprsRouteFixture([aprsHopFixture()]), viaBoth] },
      aprsStationFixture({ callsign: 'MB7UBB' }),
    ]
    await select('M0ABC-9')
    expect(relays().map((relay) => relay.properties)).toEqual([
      { callsign: 'MB7UAA', named: true },
      { callsign: 'MB7UBB', named: false },
    ])
  })

  it('gives the moving packets the map, the stations and the selected one', async () => {
    expect(animations.created).toHaveBeenCalledExactlyOnceWith(
      fake.map,
      store,
      expect.any(Function),
    )
    const selectedEntry = animations.created.mock.calls[0]![2] as () => unknown
    expect(selectedEntry()).toBeUndefined()
    await select('M0ABC-9')
    expect(selectedEntry()).toEqual(station)
  })

  it('clears when the APRS layer is hidden or its type filtered away', async () => {
    await select('M0ABC-9')
    store.setAprsLayerVisible(false)
    await nextTick()
    expect(relays()).toEqual([])
    store.setAprsLayerVisible(true)
    await nextTick()
    expect(relays()).toHaveLength(1)
    store.setAprsCategory('weather')
    await nextTick()
    expect(relays()).toEqual([])
  })

  it('redraws the selection in the new theme’s ink when a style loads', async () => {
    await select('M0ABC-9')
    const markColour = () => fake.layers.get(`${SOURCE}-relays`)!.paint['circle-stroke-color']
    expect(markColour()).toBe('#ffffff')
    expect(animations.applyTheme).toHaveBeenCalledTimes(1)
    document.documentElement.dataset.mapTheme = 'light'
    routeLayers.initLayers()
    expect(markColour()).toBe('#000000')
    expect(animations.applyTheme).toHaveBeenCalledTimes(2)
    expect(relays()).toHaveLength(1)
  })

  it('copes with a selection before the style has loaded', async () => {
    const early = makeFakeMap()
    const earlyLayers = new AprsRouteLayers(store)
    earlyLayers.onAdd(early.map)
    await select('M0ABC-9')
    expect(early.sources.size).toBe(0)
    earlyLayers.initLayers()
    expect(early.sources.get(SOURCE)!.data.features).not.toEqual([])
    earlyLayers.onRemove()
  })

  it('stops following once removed, and removing twice is harmless', async () => {
    routeLayers.onRemove()
    expect(animations.detach).toHaveBeenCalledTimes(1)
    await select('M0ABC-9')
    expect(relays()).toEqual([])
    fake.layers.clear()
    routeLayers.initLayers()
    expect(fake.layers.size).toBe(0)
    expect(() => new AprsRouteLayers(store).onRemove()).not.toThrow()
  })
})
