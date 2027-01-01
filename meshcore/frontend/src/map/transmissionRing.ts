import type { MeshPosition } from './meshPositions'
import type { MeshPacketKind } from './meshSymbols'

/** A message or an advert leaving the operator's own radio, drawn as rings spreading from it. */
export interface TransmissionAnimation {
  kind: MeshPacketKind
  from: MeshPosition
  /** When it was transmitted, on the clock {@link ringsOf} is given. */
  startedAt: number
}

/** One ring at one moment. */
export interface TransmissionRing {
  at: MeshPosition
  radiusPx: number
  opacity: number
}

/** How long one ring takes to spread and fade. */
export const RING_DURATION_MS = 1_400
/** How long after the one before each ring sets off. */
export const RING_INTERVAL_MS = 450
export const RING_COUNT = 3
/** Where nothing may move, how long a single ring takes to fade. */
export const STILL_RING_MS = 2_500

const FIRST_RADIUS_PX = 6
const LAST_RADIUS_PX = 44
const STILL_RADIUS_PX = 22

/** The rings to draw of a transmission at `now`, or null when it has finished. */
export function ringsOf(
  { from, startedAt }: TransmissionAnimation,
  now: number,
  isStill: boolean,
): TransmissionRing[] | null {
  const elapsedMs = Math.max(0, now - startedAt)
  if (isStill) {
    if (elapsedMs >= STILL_RING_MS) return null
    return [{ at: from, radiusPx: STILL_RADIUS_PX, opacity: 1 - elapsedMs / STILL_RING_MS }]
  }
  if (elapsedMs >= RING_DURATION_MS + (RING_COUNT - 1) * RING_INTERVAL_MS) return null
  const rings: TransmissionRing[] = []
  for (let index = 0; index < RING_COUNT; index += 1) {
    const progress = (elapsedMs - index * RING_INTERVAL_MS) / RING_DURATION_MS
    if (progress < 0 || progress >= 1) continue
    rings.push({
      at: from,
      radiusPx: FIRST_RADIUS_PX + (LAST_RADIUS_PX - FIRST_RADIUS_PX) * progress,
      opacity: 1 - progress,
    })
  }
  return rings
}
