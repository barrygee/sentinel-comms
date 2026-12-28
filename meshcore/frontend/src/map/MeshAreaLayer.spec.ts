import { describe, expect, it } from 'vitest'
import { FakeMeshMap } from '../testing/fakeMeshMap'
import { MeshAreaLayer } from './MeshAreaLayer'
import { MESH_LAYER } from './meshLayerIds'
import { MESH_PALETTES } from './meshPalette'

function drawnLayer() {
  const map = new FakeMeshMap()
  const layer = new MeshAreaLayer(map.asMap)
  layer.draw(MESH_PALETTES.dark)
  return { map, layer }
}

describe('MeshAreaLayer', () => {
  it('outlines an area over its tint, from the one source, in the theme’s colour', () => {
    const { map } = drawnLayer()
    expect([...map.layers.keys()]).toEqual([MESH_LAYER.areaFill, MESH_LAYER.areaOutline])
    expect([...map.sources.keys()]).toEqual([MESH_LAYER.areaOutline])
    expect([...map.layers.values()].map(({ paint }) => paint)).toMatchObject([
      { 'fill-color': MESH_PALETTES.dark.area },
      { 'line-color': MESH_PALETTES.dark.area },
    ])
  })

  it('draws an area’s four corners, then none', () => {
    const { map, layer } = drawnLayer()
    expect(map.featuresOf(MESH_LAYER.areaOutline)).toEqual([])
    layer.setArea({ west: -3, south: 51, east: -1, north: 52 })
    expect(map.featuresOf(MESH_LAYER.areaOutline).map(({ geometry }) => geometry)).toEqual([
      {
        type: 'Polygon',
        coordinates: [
          [
            [-3, 51],
            [-1, 51],
            [-1, 52],
            [-3, 52],
            [-3, 51],
          ],
        ],
      },
    ])
    layer.setArea(null)
    expect(map.featuresOf(MESH_LAYER.areaOutline)).toEqual([])
  })
})
