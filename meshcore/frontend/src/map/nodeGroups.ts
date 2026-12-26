import type { MeshPosition } from './meshPositions'

/** The world's width at zoom 0 (px): MapLibre's tile size. */
const WORLD_SIZE_AT_ZOOM_ZERO_PX = 512

/** Points that share a square of the map, and the middle of them. */
export interface PointGroup<Point> {
  members: Point[]
  centre: MeshPosition
}

/** Where a place is on the whole world drawn at size 1, from its top left corner. */
function worldFraction([longitude, latitude]: MeshPosition): { x: number; y: number } {
  const radians = (latitude * Math.PI) / 180
  return {
    x: longitude / 360 + 0.5,
    y: 0.5 - Math.asinh(Math.tan(radians)) / (2 * Math.PI),
  }
}

function placeAt(x: number, y: number): MeshPosition {
  const radians = Math.atan(Math.sinh((0.5 - y) * 2 * Math.PI))
  return [(x - 0.5) * 360, (radians * 180) / Math.PI]
}

/**
 * Gather points by the square, `cellPx` wide at `zoom`, that each falls in, as map-kit's
 * `groupByGridCell` does for COMMS's repeaters (this package can't import it). The squares are
 * fixed to the ground, so moving the map never regroups.
 */
export function groupByCell<Point>(
  points: readonly Point[],
  placeOf: (point: Point) => MeshPosition,
  zoom: number,
  cellPx: number,
): PointGroup<Point>[] {
  const cellsAcross = (WORLD_SIZE_AT_ZOOM_ZERO_PX * 2 ** zoom) / cellPx
  const cells = new Map<string, { members: Point[]; sumX: number; sumY: number }>()
  for (const point of points) {
    const { x, y } = worldFraction(placeOf(point))
    const key = `${Math.floor(x * cellsAcross)}:${Math.floor(y * cellsAcross)}`
    const cell = cells.get(key) ?? { members: [], sumX: 0, sumY: 0 }
    cell.members.push(point)
    cell.sumX += x
    cell.sumY += y
    cells.set(key, cell)
  }
  return [...cells.values()].map(({ members, sumX, sumY }) => ({
    members,
    centre: placeAt(sumX / members.length, sumY / members.length),
  }))
}
