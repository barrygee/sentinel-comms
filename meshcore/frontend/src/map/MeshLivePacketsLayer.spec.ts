import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { FakeMeshMap } from '../testing/fakeMeshMap'
import {
  ahead,
  meshHearing,
  meshPacket,
  meshPacketDetail,
  routeStop,
  travelled,
} from '../testing/meshFixtures'
import { MeshLivePacketsLayer } from './MeshLivePacketsLayer'
import { MeshTrafficCanvas } from './MeshTrafficCanvas'
import { MESH_PALETTES } from './meshPalette'
import { LEG_DURATION_MS, WHOLE_WAY_FADE_MS, TRAIL_FADE_MS, type RouteLeg } from './packetAnimation'
import { RING_COUNT, RING_DURATION_MS, RING_INTERVAL_MS } from './transmissionRing'

/**
 * Packets moving on the map. What matters: each hop of a packet is drawn once
 * however many observers hear it, uncertain hops only when wanted, nothing
 * runs while there is nothing to draw, and less motion is respected.
 */

const WEST = routeStop('a', [0, 0])
const MIDDLE = routeStop('b', [1, 0])
const EAST = routeStop('c', [2, 0])
const NOWHERE = routeStop('d', null)
const NORTH = routeStop('e', [1, 1])

const oneHop = travelled(WEST, MIDDLE)

let reducedMotion = false
let drawOnCanvas: MockInstance<MeshTrafficCanvas['draw']>

function drawnLayer() {
  const map = new FakeMeshMap()
  const layer = new MeshLivePacketsLayer(map.asMap)
  layer.setPalette(MESH_PALETTES.dark)
  const frames = () => drawOnCanvas.mock.lastCall?.[0] ?? []
  const trails = () => frames().flatMap((frame) => frame.trails)
  /** The packets on the move, and where to: those whose line ends between stops, which are at whole degrees. */
  const packets = () =>
    frames().flatMap(({ kind, trails: lines }) => {
      const at = lines.at(-1)?.to
      return at && !at.every(Number.isInteger) ? [{ kind, at }] : []
    })
  const rings = () => drawOnCanvas.mock.lastCall?.[1] ?? []
  return { map, layer, trails, packets, rings }
}

describe('MeshLivePacketsLayer', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    drawOnCanvas = vi.spyOn(MeshTrafficCanvas.prototype, 'draw')
    // Fake timers start their clock at 0, where the first frame would count as too soon.
    vi.advanceTimersByTime(1_000)
    reducedMotion = false
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(prefers-reduced-motion: reduce)' && reducedMotion,
    }))
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('moves a packet along its route, then clears it and stops drawing', () => {
    const { layer, trails, packets } = drawnLayer()
    layer.play(meshPacket('aa', { route: oneHop, type: 'trace' }), true)
    vi.advanceTimersByTime(LEG_DURATION_MS / 2)
    expect(packets()).toHaveLength(1)
    expect(packets()[0]!.kind).toBe('trace')
    const [longitude] = packets()[0]!.at
    expect(longitude).toBeGreaterThan(0.4)
    expect(longitude).toBeLessThan(0.6)
    expect(trails()).toEqual([{ from: [0, 0], to: packets()[0]!.at, certain: true, opacity: 0.8 }])
    expect(drawOnCanvas.mock.lastCall![2]).toBe(MESH_PALETTES.dark)

    vi.advanceTimersByTime(LEG_DURATION_MS + TRAIL_FADE_MS)
    expect(trails()).toEqual([])
    expect(packets()).toEqual([])
    expect(vi.getTimerCount()).toBe(0)
  })

  it('redraws on every frame of the screen', () => {
    const { layer } = drawnLayer()
    layer.play(meshPacket('aa', { route: travelled(WEST, MIDDLE, EAST) }), true)
    vi.advanceTimersByTime(1_000)
    // The fake screen draws one every 16 ms.
    expect(drawOnCanvas.mock.calls.length).toBeGreaterThan(55)
  })

  it('draws only the hops a second observer adds', () => {
    const { layer, trails, packets } = drawnLayer()
    layer.play(meshPacket('aa', { route: oneHop }), true)
    layer.play(meshPacket('aa', { route: oneHop }), true)
    layer.play(meshPacket('aa', { route: travelled(WEST, MIDDLE, EAST) }), true)
    vi.advanceTimersByTime(LEG_DURATION_MS / 2)
    expect(packets()).toHaveLength(2)
    expect(trails().map(({ from }) => from)).toEqual([
      [0, 0],
      [1, 0],
    ])
  })

  it('draws another packet’s hops over the same nodes', () => {
    const { layer, packets } = drawnLayer()
    layer.play(meshPacket('aa', { route: oneHop }), true)
    layer.play(meshPacket('bb', { route: oneHop }), true)
    vi.advanceTimersByTime(LEG_DURATION_MS / 2)
    expect(packets()).toHaveLength(2)
  })

  it('moves a host’s own packet along legs already worked out, each once', () => {
    const { layer, trails, packets } = drawnLayer()
    const first = { from: [0, 0], to: [1, 0], certain: true } as RouteLeg
    const second = { from: [1, 0], to: [2, 0], certain: false } as RouteLeg
    layer.playLegs('host packet', 'other', [first])
    layer.playLegs('host packet', 'other', [first, second])
    vi.advanceTimersByTime(LEG_DURATION_MS / 2)
    expect(packets().map(({ kind }) => kind)).toEqual(['other', 'other'])
    expect(trails().map(({ from, certain }) => [from, certain])).toEqual([
      [[0, 0], true],
      [[1, 0], false],
    ])
  })

  it('draws uncertain hops only when they are wanted', () => {
    const { layer, trails } = drawnLayer()
    layer.play(meshPacket('aa', { route: ahead(WEST, MIDDLE) }), false)
    expect(vi.getTimerCount()).toBe(0)

    layer.play(meshPacket('aa', { route: ahead(WEST, MIDDLE) }), true)
    vi.advanceTimersByTime(LEG_DURATION_MS / 2)
    expect(trails()[0]!.certain).toBe(false)
  })

  it('draws nothing for a route with fewer than two places known', () => {
    const { layer } = drawnLayer()
    layer.play(meshPacket('aa', { route: travelled(NOWHERE, WEST) }), true)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('draws nothing while hidden, and drops what was moving', () => {
    const { layer, packets } = drawnLayer()
    layer.play(meshPacket('aa', { route: oneHop }), true)
    vi.advanceTimersByTime(LEG_DURATION_MS / 2)
    layer.setVisible(false)
    expect(packets()).toEqual([])
    expect(vi.getTimerCount()).toBe(0)
    layer.play(meshPacket('bb', { route: oneHop }), true)
    expect(vi.getTimerCount()).toBe(0)

    layer.setVisible(true)
    layer.play(meshPacket('cc', { route: oneHop }), true)
    vi.advanceTimersByTime(LEG_DURATION_MS / 2)
    expect(packets()).toHaveLength(1)
  })

  it('draws nothing while the page is hidden', () => {
    const { layer } = drawnLayer()
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    layer.play(meshPacket('aa', { route: oneHop }), true)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('keeps the newest sixty when more are heard at once', () => {
    const { layer, packets } = drawnLayer()
    for (let index = 0; index < 61; index += 1) {
      const type = index === 0 ? 'trace' : 'advert'
      layer.play(meshPacket(`p${index}`, { route: oneHop, type }), true)
    }
    vi.advanceTimersByTime(LEG_DURATION_MS / 2)
    expect(packets()).toHaveLength(60)
    expect(packets().map(({ kind }) => kind)).not.toContain('trace')
  })

  it('remembers the hops of the last three hundred packets', () => {
    const { layer } = drawnLayer()
    const isDrawnAgain = (hash: string) => {
      layer.stop()
      layer.play(meshPacket(hash, { route: oneHop }), true)
      return vi.getTimerCount() > 0
    }
    for (let index = 0; index < 300; index += 1) {
      layer.play(meshPacket(`p${index}`, { route: oneHop }), true)
    }
    expect(isDrawnAgain('p0')).toBe(false)
    layer.play(meshPacket('p300', { route: oneHop }), true)
    expect(isDrawnAgain('p1')).toBe(false)
    expect(isDrawnAgain('p0')).toBe(true)
  })

  it('shows the whole route at once, with nothing moving, when less motion is asked for', () => {
    reducedMotion = true
    const { layer, trails, packets } = drawnLayer()
    layer.play(meshPacket('aa', { route: travelled(WEST, MIDDLE, EAST) }), true)
    vi.advanceTimersByTime(50)
    expect(trails()).toHaveLength(2)
    expect(packets()).toEqual([])
  })

  describe('replay', () => {
    const heardOn = (...routes: ReturnType<typeof travelled>[]) =>
      meshPacketDetail('aa', {
        type: 'trace',
        hearings: routes.map((route) => meshHearing({ route })),
      })

    it('draws a packet again however often, uncertain hops included', () => {
      const { layer, trails, packets } = drawnLayer()
      layer.play(meshPacket('aa', { route: oneHop }), true)
      layer.stop()
      for (let time = 0; time < 2; time += 1) {
        layer.replay(heardOn(ahead(WEST, MIDDLE)))
        vi.advanceTimersByTime(LEG_DURATION_MS / 2)
        expect(trails()[0]!.certain).toBe(false)
        expect(packets()[0]!.kind).toBe('trace')
        layer.stop()
      }
    })

    it('draws a shared start once, and branches off when the packet gets there', () => {
      const { layer, packets } = drawnLayer()
      layer.replay(heardOn(travelled(WEST, MIDDLE, EAST), travelled(WEST, MIDDLE, NORTH), oneHop))
      vi.advanceTimersByTime(LEG_DURATION_MS / 2)
      expect(packets()).toHaveLength(1)
      vi.advanceTimersByTime(LEG_DURATION_MS)
      const places = packets().map(({ at }) => at)
      expect(places).toHaveLength(2)
      expect(places.filter(([, latitude]) => latitude! > 0.1)).toHaveLength(1)
    })

    it('draws a host’s own routes the same way, keeping each hop until all are made', () => {
      const { layer, trails } = drawnLayer()
      layer.replayLegs('other', [
        [{ from: [0, 0], to: [1, 0], certain: true }],
        [
          { from: [0, 0], to: [1, 0], certain: true },
          { from: [1, 0], to: [2, 0], certain: true },
        ],
      ])
      vi.advanceTimersByTime(2 * LEG_DURATION_MS + 1_000)
      expect(trails().map(({ from, opacity }) => [from, opacity])).toEqual([
        [[0, 0], 0.8],
        [[1, 0], 0.8],
      ])
    })

    it('keeps the whole way on the map until it has arrived everywhere, then clears it', () => {
      const { layer, trails, packets } = drawnLayer()
      // The second route is the longer, and sets off along its own hops once it leaves the first.
      layer.replay(heardOn(oneHop, travelled(WEST, MIDDLE, EAST, NORTH)))
      const arrivedMs = 3 * LEG_DURATION_MS
      vi.advanceTimersByTime(arrivedMs + 2_400)
      expect(packets()).toEqual([])
      expect(trails().map(({ from, to, opacity }) => [from, to, opacity])).toEqual([
        [[0, 0], [1, 0], 0.8],
        [[1, 0], [2, 0], 0.8],
        [[2, 0], [1, 1], 0.8],
      ])
      vi.advanceTimersByTime(200 + WHOLE_WAY_FADE_MS)
      expect(trails()).toEqual([])
      expect(vi.getTimerCount()).toBe(0)
    })

    it('takes the place of the replay before it, and leaves live packets be', () => {
      const { layer, trails } = drawnLayer()
      layer.replay(heardOn(travelled(WEST, NORTH)))
      vi.advanceTimersByTime(LEG_DURATION_MS + 50)
      layer.play(meshPacket('bb', { route: travelled(MIDDLE, EAST) }), true)
      layer.replay(heardOn(oneHop))
      vi.advanceTimersByTime(LEG_DURATION_MS / 2)
      expect(trails().map(({ from }) => from)).toEqual([
        [1, 0],
        [0, 0],
      ])
    })

    it('shows every route at once when less motion is asked for', () => {
      reducedMotion = true
      const { layer, trails, packets } = drawnLayer()
      layer.replay(heardOn(travelled(WEST, MIDDLE, EAST), travelled(WEST, MIDDLE, NORTH)))
      vi.advanceTimersByTime(50)
      expect(trails()).toHaveLength(3)
      expect(packets()).toEqual([])
    })

    it('draws nothing with fewer than two places known, or while hidden', () => {
      const { layer } = drawnLayer()
      layer.replay(heardOn(travelled(NOWHERE), travelled(WEST), travelled(EAST)))
      expect(vi.getTimerCount()).toBe(0)
      layer.setVisible(false)
      layer.replay(heardOn(oneHop))
      expect(vi.getTimerCount()).toBe(0)
    })
  })

  describe('a packet the operator’s own radio sent', () => {
    const heardBackBy = (...stops: Parameters<typeof travelled>) =>
      meshPacket('aa', { route: travelled(...stops), type: 'grp_txt' })

    it('keeps its whole route drawn for 10 seconds once it has arrived, then clears it', () => {
      const { layer, trails, packets } = drawnLayer()
      layer.playOwn(heardBackBy(WEST, MIDDLE, EAST), true)
      vi.advanceTimersByTime(LEG_DURATION_MS / 2)
      expect(packets().map(({ kind }) => kind)).toEqual(['channel'])
      vi.advanceTimersByTime(1.5 * LEG_DURATION_MS + 9_900)
      expect(packets()).toEqual([])
      expect(trails()).toEqual([
        { from: [0, 0], to: [1, 0], certain: true, opacity: 0.8 },
        { from: [1, 0], to: [2, 0], certain: true, opacity: 0.8 },
      ])
      vi.advanceTimersByTime(200 + WHOLE_WAY_FADE_MS)
      expect(trails()).toEqual([])
      expect(vi.getTimerCount()).toBe(0)
    })

    it('draws all of a later route beside the first, their shared start included', () => {
      const { layer, trails } = drawnLayer()
      layer.playOwn(heardBackBy(WEST, MIDDLE), true)
      vi.advanceTimersByTime(4_000)
      layer.playOwn(heardBackBy(WEST, MIDDLE, NORTH), true)
      vi.advanceTimersByTime(3_000)
      expect(trails().map(({ from, to }) => [from, to])).toEqual([
        [
          [0, 0],
          [1, 0],
        ],
        [
          [0, 0],
          [1, 0],
        ],
        [
          [1, 0],
          [1, 1],
        ],
      ])
    })

    it('draws the hops round an unknown repeater only when uncertain ones are wanted', () => {
      const { layer, trails } = drawnLayer()
      layer.playOwn(heardBackBy(WEST, NOWHERE, MIDDLE), false)
      expect(vi.getTimerCount()).toBe(0)
      layer.playOwn(heardBackBy(WEST, NOWHERE, MIDDLE), true)
      vi.advanceTimersByTime(1_000)
      expect(trails().map(({ certain }) => certain)).toEqual([false])
    })

    it('isn’t drawn while the layer or the page is hidden', () => {
      const { layer } = drawnLayer()
      layer.setVisible(false)
      layer.playOwn(heardBackBy(WEST, MIDDLE), true)
      expect(vi.getTimerCount()).toBe(0)
      layer.setVisible(true)
      const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
      layer.playOwn(heardBackBy(WEST, MIDDLE), true)
      hidden.mockRestore()
      expect(vi.getTimerCount()).toBe(0)
    })
  })

  it('waits for its colours before drawing a packet', () => {
    const layer = new MeshLivePacketsLayer(new FakeMeshMap().asMap)
    layer.play(meshPacket('aa', { route: oneHop }), true)
    vi.advanceTimersByTime(50)
    expect(drawOnCanvas).not.toHaveBeenCalled()
    layer.setPalette(MESH_PALETTES.dark)
    vi.advanceTimersByTime(50)
    expect(drawOnCanvas.mock.lastCall![0]).toHaveLength(1)
  })

  it('stops, and takes its canvas off the map, when it is let go', () => {
    const { map, layer } = drawnLayer()
    const canvases = () => map.canvas.parentElement!.querySelectorAll('canvas[aria-hidden]').length
    const before = canvases()
    layer.play(meshPacket('aa', { route: oneHop }), true)
    layer.detach()
    expect(vi.getTimerCount()).toBe(0)
    expect(canvases()).toBe(before - 1)
  })

  it('stops quietly before it has any colours', () => {
    const layer = new MeshLivePacketsLayer(new FakeMeshMap().asMap)
    layer.stop()
    expect(drawOnCanvas).not.toHaveBeenCalled()
  })

  describe('a transmission', () => {
    it('spreads rings from where it was sent, then stops drawing', () => {
      const { layer, rings } = drawnLayer()
      layer.showTransmission('grp_txt', [1, 2])
      vi.advanceTimersByTime(RING_DURATION_MS / 2)
      expect(rings().length).toBeGreaterThan(0)
      expect(rings().every(({ kind, at }) => kind === 'channel' && at.join() === '1,2')).toBe(true)
      vi.advanceTimersByTime(RING_DURATION_MS + RING_COUNT * RING_INTERVAL_MS)
      expect(rings()).toEqual([])
      expect(vi.getTimerCount()).toBe(0)
    })

    it('is dropped with the layer, and not drawn while it or the page is hidden', () => {
      const { layer, rings } = drawnLayer()
      layer.showTransmission('txt_msg', [1, 2])
      vi.advanceTimersByTime(100)
      expect(rings()).toHaveLength(1)
      layer.setVisible(false)
      expect(rings()).toEqual([])
      layer.showTransmission('txt_msg', [1, 2])
      expect(vi.getTimerCount()).toBe(0)
      layer.setVisible(true)
      const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
      layer.showTransmission('txt_msg', [1, 2])
      hidden.mockRestore()
      expect(vi.getTimerCount()).toBe(0)
    })
  })
})
