import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FakeMeshMap } from '../testing/fakeMeshMap'
import { MESH_PALETTES } from './meshPalette'
import {
  BARE_LABEL_IMAGE_ID,
  LABEL_IMAGE_ID,
  nodeImageId,
  OWN_LABEL_IMAGE_ID,
  putMeshImages,
} from './meshSymbolImages'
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
  const painted: Record<string, string> = {}
  const rectangles: Record<string, number[]> = {}
  return {
    translate: vi.fn(),
    scale: vi.fn(),
    set fillStyle(colour: string) {
      fillStyle = colour
    },
    fill: ({ path }: FakePath) => Object.assign(painted, { path, fill: fillStyle }),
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
    expect(map.images.size).toBe(13)
    // A clear square of 26 px, at twice the size.
    const node = {
      width: 52,
      height: 52,
      path: MESH_NODE_SYMBOLS.sensor.path,
      fill: palette.nodes.sensor,
    }
    expect(map.images.get(nodeImageId('sensor'))).toEqual(node)
    expect(map.images.get(nodeImageId('repeater'))).toMatchObject({ fill: palette.nodes.repeater })
    expect(map.images.get(nodeImageId('sensor', true))).toEqual({ ...node, fill: palette.ownNode })
    expect(map.addImage.mock.calls.every(([, , options]) => options?.pixelRatio === 2)).toBe(true)
  })

  it('draws the label as a pill with a well, stretched only where the name goes', () => {
    const map = new FakeMeshMap()
    putMeshImages(map.asMap, MESH_PALETTES.dark)
    // A 26 px well, 6 px, 2 px to stretch and 10 px, at twice the size.
    expect(map.images.get(LABEL_IMAGE_ID)).toEqual({
      width: 88,
      height: 52,
      rectangles: { '#000000': [0, 0, 88, 52], '#15171d': [0, 0, 52, 52] },
    })
    const [, , options] = map.addImage.mock.calls.find(([id]) => id === LABEL_IMAGE_ID)!
    expect(options).toEqual({ pixelRatio: 2, stretchX: [[64, 68]], content: [64, 8.2, 68, 41.8] })
  })

  it('puts dots that can be seen on the labels of a map whose own are black', () => {
    const map = new FakeMeshMap()
    putMeshImages(map.asMap, MESH_PALETTES.dark)
    expect(map.images.get(OWN_LABEL_IMAGE_ID)).toEqual(map.images.get(LABEL_IMAGE_ID))
    putMeshImages(map.asMap, MESH_PALETTES.bright)
    const rectangles = { '#000000': [0, 0, 88, 52], '#15171d': [0, 0, 52, 52] }
    const { path } = MESH_NODE_SYMBOLS.none
    const label = { width: 88, height: 52, rectangles, path }
    expect(map.images.get(LABEL_IMAGE_ID)).toEqual({ ...label, fill: '#ffffff' })
    expect(map.images.get(OWN_LABEL_IMAGE_ID)).toEqual({ ...label, fill: '#7a5cff' })
    expect(map.images.get(nodeImageId('none'))).toMatchObject({ fill: '#000000' })
  })

  it('draws the label for a node without a symbol as a pill without a well', () => {
    const map = new FakeMeshMap()
    putMeshImages(map.asMap, MESH_PALETTES.dark)
    // 12 px, 2 px to stretch and 10 px, at twice the size.
    expect(map.images.get(BARE_LABEL_IMAGE_ID)).toEqual({
      width: 48,
      height: 52,
      rectangles: { '#000000': [0, 0, 48, 52] },
    })
    const [, , options] = map.addImage.mock.calls.find(([id]) => id === BARE_LABEL_IMAGE_ID)!
    expect(options).toEqual({ pixelRatio: 2, stretchX: [[24, 28]], content: [24, 8.2, 28, 41.8] })
  })

  it('replaces the images when the palette changes', () => {
    const map = new FakeMeshMap()
    putMeshImages(map.asMap, MESH_PALETTES.dark)
    putMeshImages(map.asMap, MESH_PALETTES.night)
    expect(map.images.size).toBe(13)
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
