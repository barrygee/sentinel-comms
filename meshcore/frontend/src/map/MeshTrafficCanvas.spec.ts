import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FakeMeshMap } from '../testing/fakeMeshMap'
import { MESH_PALETTES } from './meshPalette'
import { MeshTrafficCanvas, type DrawnFrame } from './MeshTrafficCanvas'

/**
 * What is painted for the moving packets. What matters: each is in its kind's colour at its
 * place on the map, stays there while the map moves, and leaves nothing behind.
 */

interface Painted {
  shape: string
  colour: string
  alpha: number
  width: number
  dash: number[]
}

/** A 2D context that lists what is painted on it, emptied by each clear. */
function fakeContext() {
  const painted: Painted[] = []
  let shape = ''
  let dash: number[] = []
  const context = {
    strokeStyle: '',
    globalAlpha: 1,
    lineWidth: 0,
    setTransform: vi.fn(),
    clearRect: vi.fn(() => void painted.splice(0)),
    beginPath: () => (shape = ''),
    moveTo: (x: number, y: number) => (shape = `line ${x},${y}`),
    arc: (x: number, y: number, radius: number) => (shape = `ring ${x},${y} r${radius}`),
    lineTo: (x: number, y: number) => (shape += ` to ${x},${y}`),
    setLineDash: (pattern: number[]) => (dash = pattern),
    stroke: () =>
      painted.push({
        shape,
        colour: context.strokeStyle,
        alpha: context.globalAlpha,
        width: context.lineWidth,
        dash,
      }),
  }
  return { context, painted }
}

const PALETTE = MESH_PALETTES.dark
const NOTHING: DrawnFrame = { kind: 'trace', trails: [] }
/** A packet partway along a hop. */
const MOVING: DrawnFrame = {
  kind: 'trace',
  trails: [{ from: [7, 7], to: [8, 8], certain: true, opacity: 1 }],
}

let fake: ReturnType<typeof fakeContext>
let map: FakeMeshMap

describe('MeshTrafficCanvas', () => {
  beforeEach(() => {
    fake = fakeContext()
    map = new FakeMeshMap()
    vi.stubGlobal('devicePixelRatio', 2)
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
      () => fake.context as never,
    )
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  const canvas = () => map.canvas.nextElementSibling as HTMLCanvasElement

  it('lies over the map, sharp on a dense screen, and out of the way', () => {
    const traffic = new MeshTrafficCanvas(map.asMap)
    expect(canvas().getAttribute('aria-hidden')).toBe('true')
    expect(canvas().style.pointerEvents).toBe('none')
    traffic.draw([MOVING], [], PALETTE)
    expect([canvas().width, canvas().height]).toEqual([800, 600])
    expect(fake.context.setTransform).toHaveBeenLastCalledWith(2, 0, 0, 2, 0, 0)
    const added = canvas()
    traffic.remove()
    expect(added.isConnected).toBe(false)
  })

  it('draws a trail with a glow, dashed where it is uncertain', () => {
    const trail = { from: [0, 0], to: [10, 5], opacity: 0.5 } as const
    new MeshTrafficCanvas(map.asMap).draw(
      [
        {
          ...NOTHING,
          trails: [
            { ...trail, from: [0, 0], to: [10, 5], certain: true },
            { ...trail, from: [0, 0], to: [10, 5], certain: false },
          ],
        },
      ],
      [],
      PALETTE,
    )
    const line = { shape: 'line 0,0 to 10,5', colour: PALETTE.packets.trace }
    const glow = { ...line, alpha: 0.1, width: 6, dash: [] }
    expect(fake.painted).toEqual([
      glow,
      { ...line, alpha: 0.5, width: 2, dash: [] },
      glow,
      { ...line, alpha: 0.5, width: 1.5, dash: [4.5, 6] },
    ])
  })

  it('draws nothing but the line, without a symbol where it ends', () => {
    new MeshTrafficCanvas(map.asMap).draw([MOVING], [], PALETTE)
    // The glow, then the line itself.
    expect(fake.painted.map(({ shape }) => shape)).toEqual(['line 7,7 to 8,8', 'line 7,7 to 8,8'])
  })

  it('draws on the copy of the world in view', () => {
    map.centreLongitude = 350
    new MeshTrafficCanvas(map.asMap).draw([MOVING], [], PALETTE)
    expect(fake.painted[0]!.shape).toBe('line 367,7 to 368,8')
  })

  it('stays in place as the map moves, until it is removed', () => {
    const traffic = new MeshTrafficCanvas(map.asMap)
    map.fire('render')
    expect(fake.context.clearRect).not.toHaveBeenCalled()
    traffic.draw([MOVING], [], PALETTE)
    map.fire('render')
    expect(fake.context.clearRect).toHaveBeenCalledTimes(2)
    traffic.remove()
    map.fire('render')
    expect(fake.context.clearRect).toHaveBeenCalledTimes(2)
  })

  it('is wiped once when the last packet has gone, then left alone', () => {
    const traffic = new MeshTrafficCanvas(map.asMap)
    traffic.draw([MOVING], [], PALETTE)
    traffic.draw([NOTHING], [], PALETTE)
    expect(fake.painted).toEqual([])
    traffic.draw([], [], PALETTE)
    expect(fake.context.clearRect).toHaveBeenCalledTimes(2)
  })

  it('draws the rings of a transmission in its kind’s colour, and wipes them', () => {
    const traffic = new MeshTrafficCanvas(map.asMap)
    const ring = { kind: 'channel', at: [20, 30], radiusPx: 12, opacity: 0.5 } as const
    traffic.draw([], [{ ...ring, at: [20, 30] }], PALETTE)
    expect(fake.painted).toEqual([
      { shape: 'ring 20,30 r12', colour: PALETTE.packets.channel, alpha: 0.5, width: 2, dash: [] },
    ])
    expect(fake.context.globalAlpha).toBe(1)
    traffic.draw([], [], PALETTE)
    expect(fake.painted).toEqual([])
  })

  it('draws nothing where the browser gives no canvas', () => {
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(null)
    const traffic = new MeshTrafficCanvas(map.asMap)
    expect(() => traffic.draw([MOVING], [], PALETTE)).not.toThrow()
  })
})
