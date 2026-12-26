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
import { LEG_DURATION_MS, LINGER_MS } from './packetAnimation'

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
  /** The nodes with a path through them, each time they changed. */
  const activeNodes: string[][] = []
  const layer = new MeshLivePacketsLayer(map.asMap, (publicKeys) =>
    activeNodes.push([...publicKeys]),
  )
  layer.setPalette(MESH_PALETTES.dark)
  const frames = () => drawOnCanvas.mock.lastCall?.[0] ?? []
  const trails = () => frames().flatMap((frame) => frame.trails)
  const rings = () => frames().flatMap((frame) => frame.rings)
  /** Where the pulses are, each place once. */
  const pulsing = () => [...new Set(rings().map(({ at }) => at.join()))]
  /** The packets on the move. */
  const packets = () => frames().filter(({ packetAt }) => packetAt !== null)
  return { map, layer, trails, rings, pulsing, packets, activeNodes }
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
    const [longitude] = packets()[0]!.packetAt!
    expect(longitude).toBeGreaterThan(0.4)
    expect(longitude).toBeLessThan(0.6)
    expect(trails()).toEqual([
      { from: [0, 0], to: packets()[0]!.packetAt, certain: true, opacity: 0.8 },
    ])
    expect(drawOnCanvas.mock.lastCall![1]).toBe(MESH_PALETTES.dark)

    vi.advanceTimersByTime(LEG_DURATION_MS + LINGER_MS)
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

  it('draws uncertain hops only when they are wanted, and no pulse in their place', () => {
    const { layer, trails, pulsing } = drawnLayer()
    layer.play(meshPacket('aa', { route: ahead(WEST, MIDDLE) }), false)
    vi.advanceTimersByTime(LEG_DURATION_MS / 2)
    expect([...trails(), ...pulsing()]).toEqual([])

    layer.play(meshPacket('aa', { route: ahead(WEST, MIDDLE) }), true)
    vi.advanceTimersByTime(LEG_DURATION_MS / 2)
    expect(trails()[0]!.certain).toBe(false)
  })

  it('pulses at the only place known, once a packet', () => {
    const { layer, rings } = drawnLayer()
    layer.play(meshPacket('aa', { route: travelled(NOWHERE, WEST) }), true)
    layer.play(meshPacket('aa', { route: travelled(NOWHERE, WEST) }), true)
    vi.advanceTimersByTime(100)
    expect(rings()).toHaveLength(2)
    expect(rings()[0]).toMatchObject({ at: [0, 0], width: 2.5 })
    expect(rings()[0]!.radius).toBeGreaterThan(2)
    expect(rings()[0]!.opacity).toBeLessThan(0.9)
  })

  it('pulses at each node as the packet gets there, once however many hear it', () => {
    const { layer, pulsing } = drawnLayer()
    layer.play(meshPacket('aa', { route: oneHop }), true)
    vi.advanceTimersByTime(LEG_DURATION_MS / 2)
    expect(pulsing()).toEqual(['0,0'])
    vi.advanceTimersByTime(LEG_DURATION_MS)
    expect(pulsing()).toEqual(['0,0', '1,0'])
    vi.advanceTimersByTime(LEG_DURATION_MS / 2)
    expect(pulsing()).toEqual(['1,0'])
    vi.advanceTimersByTime(LEG_DURATION_MS)
    expect(pulsing()).toEqual([])
    // Another observer adds a hop: only its far end is new.
    layer.play(meshPacket('aa', { route: travelled(WEST, MIDDLE, EAST) }), true)
    vi.advanceTimersByTime(LEG_DURATION_MS / 2)
    expect(pulsing()).toEqual([])
    vi.advanceTimersByTime(LEG_DURATION_MS)
    expect(pulsing()).toEqual(['2,0'])
  })

  it('draws nothing for a route with no place known', () => {
    const { layer } = drawnLayer()
    layer.play(meshPacket('aa', { route: travelled(NOWHERE) }), true)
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
      const { layer, packets, pulsing } = drawnLayer()
      layer.replay(heardOn(travelled(WEST, MIDDLE, EAST), travelled(WEST, MIDDLE, NORTH), oneHop))
      vi.advanceTimersByTime(LEG_DURATION_MS / 2)
      expect(packets()).toHaveLength(1)
      expect(pulsing()).toEqual(['0,0'])
      vi.advanceTimersByTime(LEG_DURATION_MS)
      const places = packets().map(({ packetAt }) => packetAt!)
      expect(places).toHaveLength(2)
      expect(places.filter(([, latitude]) => latitude! > 0.1)).toHaveLength(1)
    })

    it('shows every route at once when less motion is asked for', () => {
      reducedMotion = true
      const { layer, trails, packets } = drawnLayer()
      layer.replay(heardOn(travelled(WEST, MIDDLE, EAST), travelled(WEST, MIDDLE, NORTH)))
      vi.advanceTimersByTime(50)
      expect(trails()).toHaveLength(3)
      expect(packets()).toEqual([])
    })

    it('pulses at one place when it is all that is known', () => {
      const { layer, pulsing } = drawnLayer()
      layer.replay(heardOn(travelled(NOWHERE), travelled(WEST), travelled(EAST)))
      vi.advanceTimersByTime(LEG_DURATION_MS / 2)
      expect(pulsing()).toEqual(['0,0'])
    })

    it('draws nothing with no place known, or while hidden', () => {
      const { layer } = drawnLayer()
      layer.replay(heardOn(travelled(NOWHERE)))
      expect(vi.getTimerCount()).toBe(0)
      layer.setVisible(false)
      layer.replay(heardOn(oneHop))
      expect(vi.getTimerCount()).toBe(0)
    })
  })

  describe('the nodes on an active path', () => {
    it('are reported once for as long as the path shows, then as none', () => {
      const { layer, activeNodes } = drawnLayer()
      layer.play(meshPacket('aa', { route: travelled(WEST, NOWHERE, EAST) }), true)
      vi.advanceTimersByTime(LEG_DURATION_MS)
      // The one with no known place can't be drawn, so it can't be named either.
      expect(activeNodes).toEqual([['a', 'c']])
      vi.advanceTimersByTime(LEG_DURATION_MS * 2 + LINGER_MS)
      expect(activeNodes).toEqual([['a', 'c'], []])
    })

    it('leave out those joined only by hops that aren’t drawn', () => {
      const { layer, activeNodes } = drawnLayer()
      layer.play(meshPacket('aa', { route: oneHop }), true)
      layer.play(meshPacket('aa', { route: travelled(WEST, MIDDLE, EAST) }), true)
      vi.advanceTimersByTime(50)
      expect(activeNodes.at(-1)!.sort()).toEqual(['a', 'b', 'c'])
      layer.stop()
      expect(activeNodes.at(-1)).toEqual([])
      layer.play(meshPacket('aa', { route: travelled(WEST, MIDDLE, EAST, NORTH) }), true)
      vi.advanceTimersByTime(50)
      expect(activeNodes.at(-1)).toEqual(['c', 'e'])
    })

    it('change when one path gives way to another as long', () => {
      const { layer, activeNodes } = drawnLayer()
      layer.play(meshPacket('aa', { route: oneHop }), true)
      vi.advanceTimersByTime(50)
      layer.stop()
      layer.play(meshPacket('bb', { route: travelled(EAST, NORTH) }), true)
      vi.advanceTimersByTime(50)
      expect(activeNodes).toEqual([['a', 'b'], [], ['c', 'e']])
    })

    it('are the one that pulses when that is all that is known, live or replayed', () => {
      const { layer, activeNodes } = drawnLayer()
      layer.play(meshPacket('aa', { route: travelled(NOWHERE, WEST) }), true)
      vi.advanceTimersByTime(50)
      expect(activeNodes).toEqual([['a']])
      layer.stop()
      const hearings = [meshHearing({ route: travelled(EAST) })]
      layer.replay(meshPacketDetail('bb', { hearings }))
      vi.advanceTimersByTime(50)
      expect(activeNodes).toEqual([['a'], [], ['c']])
    })

    it('are those of every route of a replayed packet', () => {
      const { layer, activeNodes } = drawnLayer()
      const hearings = [travelled(WEST, MIDDLE, EAST), travelled(WEST, MIDDLE, NORTH)].map(
        (route) => meshHearing({ route }),
      )
      layer.replay(meshPacketDetail('aa', { hearings }))
      vi.advanceTimersByTime(50)
      expect(activeNodes.at(-1)!.sort()).toEqual(['a', 'b', 'c', 'e'])
    })
  })

  it('waits for its colours before drawing a packet', () => {
    const layer = new MeshLivePacketsLayer(new FakeMeshMap().asMap, vi.fn())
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
    const layer = new MeshLivePacketsLayer(new FakeMeshMap().asMap, vi.fn())
    layer.stop()
    expect(drawOnCanvas).not.toHaveBeenCalled()
  })
})
