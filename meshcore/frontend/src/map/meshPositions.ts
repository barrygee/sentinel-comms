import type { MeshHearing, MeshRoute } from '../api/meshTypes'

/** A place on the map as [longitude, latitude]. */
export type MeshPosition = [longitude: number, latitude: number]

/** Where a node or route stop is, or null when that isn't known. */
export function nodePosition(
  place: { latitude: number | null; longitude: number | null } | undefined,
): MeshPosition | null {
  if (!place || place.latitude === null || place.longitude === null) return null
  return [place.longitude, place.latitude]
}

/** The keys of the nodes on `route` that are at one of `places`. */
export function nodesAt(route: MeshRoute, places: readonly MeshPosition[]): string[] {
  const wanted = new Set(places.map((place) => place.join()))
  return route.stops.flatMap((stop) => {
    const position = nodePosition(stop)
    return stop.publicKey !== null && position && wanted.has(position.join())
      ? [stop.publicKey]
      : []
  })
}

/** Every known place on the routes `hearings` show. */
export function routePlaces(hearings: readonly MeshHearing[]): MeshPosition[] {
  return hearings
    .flatMap(({ route }) => route.stops.map(nodePosition))
    .filter((position) => position !== null)
}
