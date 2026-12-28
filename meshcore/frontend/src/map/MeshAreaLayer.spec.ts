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
  it('draws an area as Air does its air-to-air ones: thin and black, over a black tint', () => {
    const { map } = drawnLayer()
    expect([...map.layers.keys()]).toEqual([MESH_LAYER.areaFill, MESH_LAYER.areaOutline])
    expect([...map.sources.keys()]).toEqual([MESH_LAYER.areaOutline])
    expect([...map.layers.values()].map(({ paint }) => paint)).toMatchObject([
      { 'fill-color': '#000000', 'fill-opacity': 0.22 },
      { 'line-color': '#000000', 'line-opacity': 0.75, 'line-width': 1 },
    ])
  })

  it('lights the line on the night map, which is black itself', () => {
    const map = new FakeMeshMap()
    new MeshAreaLayer(map.asMap).draw(MESH_PALETTES.night)
    expect(map.layers.get(MESH_LAYER.areaOutline)?.paint).toMatchObject({ 'line-color': '#ffffff' })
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
