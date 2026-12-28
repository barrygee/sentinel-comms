import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FakeMeshMap } from '../testing/fakeMeshMap'
import { MESH_PALETTES } from './meshPalette'
import { BARE_LABEL_IMAGE_ID, LABEL_IMAGE_ID, nodeImageId, putMeshImages } from './meshSymbolImages'
import { MESH_NODE_SYMBOLS } from './meshSymbols'

/**
 * The map's images of the symbols. What matters: there is one for every role
 * and kind, in the palette's colours, and a new palette replaces them.
 * jsdom has no canvas, so a stand-in records what is painted.
 */

class FakePath {
  constructor(readonly path: string) {}
}

function fakeContext() {
  let fillStyle = ''
  const painted: Record<string, unknown> = {}
  let circle = {}
  const rectangles: Record<string, number[]> = {}
  return {
    translate: vi.fn(),
    scale: vi.fn(),
    set fillStyle(colour: string) {
      fillStyle = colour
    },
    beginPath: vi.fn(),
    arc: (x: number, y: number, radius: number) => (circle = { centre: [x, y], radius }),
    // The circle is filled as it was drawn, the dot as a path.
    fill: (shape?: FakePath) =>
      Object.assign(
        painted,
        shape ? { path: shape.path, fill: fillStyle } : { circle: { ...circle, fill: fillStyle } },
      ),
    fillRect: (left: number, top: number, width: number, height: number) =>
      (rectangles[fillStyle] = [left, top, width, height]),
    getImageData: (_left: number, _top: number, width: number, height: number) => ({
      width,
      height,
      ...painted,
      ...(Object.keys(rectangles).length > 0 && { rectangles }),
    }),
  }
}

describe('putMeshImages', () => {
  beforeEach(() => {
    vi.stubGlobal('Path2D', FakePath)
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
      () => fakeContext() as never,
    )
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('draws every node role in its own colour, and the operator’s own radios in another', () => {
    const map = new FakeMeshMap()
    const palette = MESH_PALETTES.dark
    putMeshImages(map.asMap, palette)
    expect(map.images.size).toBe(12)
    // A clear square of 26 px, at twice the size.
    const node = {
      width: 52,
      height: 52,
      path: MESH_NODE_SYMBOLS.sensor.path,
      fill: palette.nodes.sensor,
      circle: expect.anything(),
    }
    expect(map.images.get(nodeImageId('sensor'))).toEqual(node)
    expect(map.images.get(nodeImageId('repeater'))).toMatchObject({ fill: palette.nodes.repeater })
    expect(map.images.get(nodeImageId('sensor', true))).toEqual({ ...node, fill: palette.ownNode })
    expect(map.addImage.mock.calls.every(([, , options]) => options?.pixelRatio === 2)).toBe(true)
  })

  it('draws the label as a flat pill, stretched only where the name goes', () => {
    const map = new FakeMeshMap()
    putMeshImages(map.asMap, MESH_PALETTES.dark)
    // 26 px for the dot, 2 px to stretch and 12 px, at twice the size.
    expect(map.images.get(LABEL_IMAGE_ID)).toEqual({
      width: 80,
      height: 52,
      rectangles: { '#000000': [0, 0, 80, 52] },
    })
    const [, , options] = map.addImage.mock.calls.find(([id]) => id === LABEL_IMAGE_ID)!
    expect(options).toEqual({
      pixelRatio: 2,
      stretchX: [[52, 56]],
      content: [52, expect.closeTo(8.2), 56, expect.closeTo(41.8)],
    })
  })

  it('puts each dot in the middle of a larger circle of the labels’ ground', () => {
    const map = new FakeMeshMap()
    putMeshImages(map.asMap, MESH_PALETTES.mint)
    // 13 px across, at twice the size.
    const circle = { centre: [26, 26], radius: 13, fill: '#151618' }
    expect(map.images.get(nodeImageId('room'))).toMatchObject({ circle, fill: '#ff9f43' })
    expect(map.images.get(nodeImageId('room', true))).toMatchObject({ circle, fill: '#ffffff' })
  })

  it('draws the label for a node without a symbol as a pill without room for a dot', () => {
    const map = new FakeMeshMap()
    putMeshImages(map.asMap, MESH_PALETTES.dark)
    // 12 px, 2 px to stretch and 12 px, at twice the size.
    expect(map.images.get(BARE_LABEL_IMAGE_ID)).toEqual({
      width: 52,
      height: 52,
      rectangles: { '#000000': [0, 0, 52, 52] },
    })
    const [, , options] = map.addImage.mock.calls.find(([id]) => id === BARE_LABEL_IMAGE_ID)!
    expect(options).toEqual({
      pixelRatio: 2,
      stretchX: [[24, 28]],
      content: [24, expect.closeTo(8.2), 28, expect.closeTo(41.8)],
    })
  })

  it('draws every label on the palette’s own ground', () => {
    const map = new FakeMeshMap()
    putMeshImages(map.asMap, MESH_PALETTES.mint)
    for (const imageId of [LABEL_IMAGE_ID, BARE_LABEL_IMAGE_ID]) {
      const { rectangles } = map.images.get(imageId) as { rectangles: Record<string, number[]> }
      expect(Object.keys(rectangles)).toEqual(['#151618'])
    }
  })

  it('replaces the images when the palette changes', () => {
    const map = new FakeMeshMap()
    putMeshImages(map.asMap, MESH_PALETTES.dark)
    putMeshImages(map.asMap, MESH_PALETTES.night)
    expect(map.images.size).toBe(12)
    expect(map.images.get(nodeImageId('room'))).toMatchObject({
      fill: MESH_PALETTES.night.nodes.room,
    })
  })

  it('adds nothing where the browser gives no canvas', () => {
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(null)
    const map = new FakeMeshMap()
    putMeshImages(map.asMap, MESH_PALETTES.dark)
    expect(map.images.size).toBe(0)
  })
})
