import type { MeshExpectedHop, MeshNode } from '../api/meshTypes'
import { nodePosition, type MeshPosition } from './meshPositions'
import type { RouteLeg } from './packetAnimation'

/** A hop a message is expected to make, and how many come before it. */
export interface ExpectedLeg {
  step: number
  leg: RouteLeg
}

/**
 * The hops a message sent from here is expected to make that can be drawn. One
 * past a node whose place isn't known sets off from the last place that is.
 */
export function expectedLegs(
  hops: readonly MeshExpectedHop[],
  nodes: ReadonlyMap<string, MeshNode>,
): ExpectedLeg[] {
  const lastPlaceAt = new Map<string, MeshPosition | null>()
  const legs: ExpectedLeg[] = []
  for (const { step, fromPublicKey, toPublicKey } of hops) {
    const from = lastPlaceAt.get(fromPublicKey) ?? nodePosition(nodes.get(fromPublicKey))
    const to = nodePosition(nodes.get(toPublicKey))
    lastPlaceAt.set(toPublicKey, to ?? from)
    if (from && to && (from[0] !== to[0] || from[1] !== to[1])) {
      legs.push({ step, leg: { from, to, certain: false } })
    }
  }
  return legs
}
