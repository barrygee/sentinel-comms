import type { LayerSpecification } from 'maplibre-gl'
import { MESH_LAYER } from './meshLayerIds'
import { MeshMapLayer } from './meshMapLayer'
import type { MeshPalette } from './meshPalette'

/** An area of the map, by its edges in degrees. */
export interface MeshAreaBounds {
  west: number
  south: number
  east: number
  north: number
}

function areaFeature({ west, south, east, north }: MeshAreaBounds): GeoJSON.Feature {
  return {
    type: 'Feature',
    properties: {},
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [west, south],
          [east, south],
          [east, north],
          [west, north],
          [west, south],
        ],
      ],
    },
  }
}

/** The area a second map shows closer up, or the one being drawn for it. */
export class MeshAreaLayer extends MeshMapLayer {
  protected readonly sourceIds = [MESH_LAYER.areaOutline]

  /** Draw this area in place of the one before, or none. */
  setArea(bounds: MeshAreaBounds | null): void {
    this.setFeatures(MESH_LAYER.areaOutline, bounds ? [areaFeature(bounds)] : [])
  }

  protected buildLayers(palette: MeshPalette): LayerSpecification[] {
    return [
      {
        id: MESH_LAYER.areaFill,
        type: 'fill',
        source: MESH_LAYER.areaOutline,
        paint: { 'fill-color': palette.area, 'fill-opacity': 0.06 },
      },
      {
        id: MESH_LAYER.areaOutline,
        type: 'line',
        source: MESH_LAYER.areaOutline,
        paint: { 'line-color': palette.area, 'line-width': 2, 'line-dasharray': [2, 1.5] },
      },
    ]
  }
}
