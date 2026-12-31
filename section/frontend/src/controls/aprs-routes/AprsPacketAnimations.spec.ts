import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import type * as maplibregl from 'maplibre-gl'
import { MESH_PALETTES } from '@sentinel/meshcore/map/meshPalette'
import { AprsPacketAnimations } from './AprsPacketAnimations'
import { useCommsStore, type AprsRoute, type AprsStation } from '../../stores/comms'
import {
  APRS_FIXTURE_HEARD_MS,
  aprsHopFixture,
  aprsRouteFixture,
  aprsStationFixture,
} from '../../testing/aprsFixtures'

/**
 * Which APRS packets are animated, along which legs. How they then move is the
 * mesh's own layer, tested with it and stood in for here.
 */
const mesh = vi.hoisted(() => ({
  createdFor: vi.fn(),
  playLegs: vi.fn(),
  replayLegs: vi.fn(),
  setPalette: vi.fn(),
  setVisible: vi.fn(),
  detach: vi.fn(),
}))
vi.mock('@sentinel/meshcore/map/MeshLivePacketsLayer', () => ({
  MeshLivePacketsLayer: class {
    playLegs = mesh.playLegs
    replayLegs = mesh.replayLegs
    setPalette = mesh.setPalette
    setVisible = mesh.setVisible
    detach = mesh.detach
    constructor(map: unknown) {
      mesh.createdFor(map)
    }
  },
}))

const map = {} as maplibregl.Map
const STATION = [-1, 52]
const DIGIPEATER = [-0.4, 51.6]
const RECEIVER: [number, number] = [0, 51]

describe('AprsPacketAnimations', () => {
  let store: ReturnType<typeof useCommsStore>
  let animations: AprsPacketAnimations
  const selectedEntry = () =>
    store.aprsShownStations.find((entry) => entry.callsign === store.searchExpandedCallsign)

  beforeEach(() => {
    localStorage.clear()
    vi.clearAllMocks()
    setActivePinia(createPinia())
    store = useCommsStore()
    store.setAprsLayerVisible(true)
    store.setAprsReceiverPosition(RECEIVER)
    animations = new AprsPacketAnimations(map, store, selectedEntry)
  })
  afterEach(() => {
    animations.detach()
    delete document.documentElement.dataset.mapTheme
  })

  function station(routes: AprsRoute[], overrides: Partial<AprsStation> = {}): AprsStation {
    return aprsStationFixture({ longitude: -1, latitude: 52, routes, ...overrides })
  }
  /** A direct route, or one through `hops`, heard `afterMs` after the first list. */
  function heard(afterMs: number, hops = [] as ReturnType<typeof aprsHopFixture>[]): AprsRoute {
    return aprsRouteFixture(hops, { last_heard_ms: APRS_FIXTURE_HEARD_MS + afterMs })
  }
  async function poll(...stations: AprsStation[]): Promise<void> {
    store.aprsStations = stations
    await nextTick()
  }

  it('draws on the map it is given', () => {
    expect(mesh.createdFor).toHaveBeenCalledExactlyOnceWith(map)
  })

  describe('packets as they are heard', () => {
    it('does not play what was heard before the first list', async () => {
      await poll(station([heard(0)]))
      expect(mesh.playLegs).not.toHaveBeenCalled()
    })

    it('plays a new packet along each hop to the receiver, once', async () => {
      await poll(station([heard(0)]))
      const next = station([heard(60_000, [aprsHopFixture()]), heard(0)])
      await poll(next)
      expect(mesh.playLegs).toHaveBeenCalledExactlyOnceWith(expect.any(String), 'other', [
        { from: STATION, to: DIGIPEATER, certain: true },
        { from: DIGIPEATER, to: RECEIVER, certain: true },
      ])
      await poll({ ...next })
      expect(mesh.playLegs).toHaveBeenCalledTimes(1)
    })

    it('plays the first packet ever heard, after a list that was empty', async () => {
      await poll()
      await poll(station([heard(0)]))
      expect(mesh.playLegs).toHaveBeenCalledTimes(1)
    })

    it('plays copies in the order heard, as one packet, and the next beacon as another', async () => {
      await poll(station([heard(0)]))
      await poll(station([heard(62_000, [aprsHopFixture()]), heard(60_000)]))
      await poll(station([heard(80_000, [aprsHopFixture({ callsign: 'MB7UBB' })])]))
      await poll(station([heard(80_001)]))
      const keys = mesh.playLegs.mock.calls.map(([key]) => key as string)
      expect(keys).toHaveLength(4)
      // The last came more than 20 seconds after the first copy.
      expect(new Set(keys.slice(0, 3)).size).toBe(1)
      expect(keys[3]).not.toBe(keys[0])
      const legCounts = mesh.playLegs.mock.calls.map(([, , legs]) => (legs as unknown[]).length)
      expect(legCounts.slice(0, 2)).toEqual([1, 2])
    })

    it('tells two stations heard at the same moment apart', async () => {
      await poll()
      await poll(station([heard(0)]), station([heard(0)], { callsign: 'G0XYZ' }))
      const keys = mesh.playLegs.mock.calls.map(([key]) => key as string)
      expect(new Set(keys).size).toBe(2)
    })

    it('plays an object’s packet as its owner’s, from where the owner is', async () => {
      await poll()
      const object = station([heard(0)], {
        callsign: 'EVENT',
        kind: 'object',
        owner: 'M0ABC-9',
        longitude: 5,
      })
      await poll(station([heard(0)]), object)
      const [own, ofObject] = mesh.playLegs.mock.calls
      expect(ofObject).toEqual(own)
      expect(ofObject![2]).toEqual([{ from: STATION, to: RECEIVER, certain: true }])
    })

    it('marks a hop nobody knows happened as uncertain', async () => {
      await poll()
      await poll(station([heard(0, [aprsHopFixture({ latitude: null, longitude: null })])]))
      expect(mesh.playLegs.mock.calls[0]![2]).toEqual([
        { from: STATION, to: RECEIVER, certain: false },
      ])
    })

    it('leaves out a hop with no length', async () => {
      await poll()
      await poll(
        station([
          heard(0, [
            aprsHopFixture({ longitude: -1, latitude: 52 }),
            // The same longitude alone is not the same place.
            aprsHopFixture({ longitude: -1, latitude: 51.6 }),
          ]),
        ]),
      )
      expect(mesh.playLegs.mock.calls[0]![2]).toEqual([
        { from: STATION, to: [-1, 51.6], certain: true },
        { from: [-1, 51.6], to: RECEIVER, certain: true },
      ])
    })

    it('plays only the kinds of station on show, and not the others later', async () => {
      await poll()
      store.setAprsCategory('weather')
      await poll(station([heard(0)]))
      store.setAprsCategory('all')
      await poll(station([heard(0)]))
      expect(mesh.playLegs).not.toHaveBeenCalled()
    })
  })

  describe('a selected station', () => {
    async function select(callsign: string): Promise<void> {
      store.setSearchExpandedCallsign(callsign)
      await nextTick()
    }

    it('plays every copy of its latest packet again', async () => {
      await poll(station([heard(1_000, [aprsHopFixture()]), heard(0), heard(-60_000)]))
      await select('M0ABC-9')
      expect(mesh.replayLegs).toHaveBeenCalledExactlyOnceWith('other', [
        [
          { from: STATION, to: DIGIPEATER, certain: true },
          { from: DIGIPEATER, to: RECEIVER, certain: true },
        ],
        [{ from: STATION, to: RECEIVER, certain: true }],
      ])
    })

    it('is not played again by each poll, but is when selected again', async () => {
      await poll(station([heard(0)]))
      await select('M0ABC-9')
      await poll(station([heard(0)]))
      expect(mesh.replayLegs).toHaveBeenCalledTimes(1)
      await select('')
      expect(mesh.replayLegs).toHaveBeenCalledTimes(1)
      await select('M0ABC-9')
      expect(mesh.replayLegs).toHaveBeenCalledTimes(2)
    })

    it('replays nothing when there is no hop to draw', async () => {
      store.setAprsReceiverPosition(null)
      await poll(station([heard(0)]))
      await select('M0ABC-9')
      expect(mesh.replayLegs).not.toHaveBeenCalled()
    })
  })

  it('is shown with the APRS layer', async () => {
    expect(mesh.setVisible).toHaveBeenLastCalledWith(true)
    store.setAprsLayerVisible(false)
    await nextTick()
    expect(mesh.setVisible).toHaveBeenLastCalledWith(false)
  })

  it.each([
    ['dark', 'dark', '#ffffff'],
    ['mint', 'mint', '#ffffff'],
    ['night', 'night', '#ffffff'],
    ['light', 'bright', '#000000'],
  ] as const)('draws packets in the %s theme’s ink', (theme, ground, ink) => {
    document.documentElement.dataset.mapTheme = theme
    animations.applyTheme()
    expect(mesh.setPalette).toHaveBeenCalledExactlyOnceWith({
      ...MESH_PALETTES[ground],
      packets: { ...MESH_PALETTES[ground].packets, other: ink },
    })
  })

  it('stops following the stations when let go', async () => {
    await poll(station([heard(0)]))
    animations.detach()
    expect(mesh.detach).toHaveBeenCalledTimes(1)
    mesh.setVisible.mockClear()
    store.setSearchExpandedCallsign('M0ABC-9')
    await poll(station([heard(60_000)]))
    store.setAprsLayerVisible(false)
    await nextTick()
    expect(mesh.playLegs).not.toHaveBeenCalled()
    expect(mesh.replayLegs).not.toHaveBeenCalled()
    expect(mesh.setVisible).not.toHaveBeenCalled()
  })
})
