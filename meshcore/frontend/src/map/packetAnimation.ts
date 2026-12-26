import type { MeshRoute } from '../api/meshTypes'
import type { MeshPacketKind } from './meshSymbols'
import { nodePosition, type MeshPosition } from './meshPositions'

/** One hop a packet is drawn making, between two places on the map. */
export interface RouteLeg {
  from: MeshPosition
  to: MeshPosition
  /** False when an end is a best guess, a stop between has no known place, or it is still to come. */
  certain: boolean
}

/** A node the packet reaches, which pulses when it does. */
export interface PacketPulse {
  at: MeshPosition
  /** How many hops the packet has made by then. */
  afterLegs: number
}

/** A packet being drawn along its route. */
export interface PacketAnimation {
  kind: MeshPacketKind
  /** Its hops in order. None when only one place on the route is known. */
  legs: RouteLeg[]
  /** The nodes that pulse as it reaches them. */
  pulses: PacketPulse[]
  /** When it set off, on the clock {@link frameOf} is given. */
  startedAt: number
  /** How long after that its first hop starts, with nothing drawn until then. */
  delayMs?: number
}

/** What to draw of one packet at one moment. */
export interface PacketFrame {
  /** The packet itself, or null once it has arrived (or while nothing may move). */
  packetAt: MeshPosition | null
  /** The hops made so far, the current one up to the packet. */
  trails: { from: MeshPosition; to: MeshPosition; certain: boolean; opacity: number }[]
  /** The rings spreading from the nodes it has reached. */
  rings: PulseRing[]
}

/** One ring round a node, sized in pixels. */
export interface PulseRing {
  at: MeshPosition
  radius: number
  width: number
  opacity: number
}

/** How long a packet takes over each hop. Real hops are too quick, and too uneven, to follow. */
export const LEG_DURATION_MS = 450
/** How long a hop's trail takes to fade once the packet has made it. */
export const TRAIL_FADE_MS = 360
/**
 * How long a packet still counts as being drawn once it has arrived, so that the names along
 * its path can be read. Where nothing may move, its route fades over this instead.
 */
export const LINGER_MS = 2_500

const TRAIL_OPACITY = 0.8

/** The two rings of a pulse: one that spreads wide, and one that stays close round its dot. */
const PULSE_RINGS = [
  { startRadius: 2, growthPerSecond: 58, startOpacity: 0.9, fadePerSecond: 1.15, width: 2.5 },
  { startRadius: 8, growthPerSecond: 20, startOpacity: 0.95, fadePerSecond: 1.35, width: 3 },
] as const
/** The ring round a node where nothing may move. */
const STILL_RING = { radius: 10, width: 3 }

/** The hops of a route that can be drawn, skipping stops whose place isn't known. */
export function routeLegs(route: MeshRoute): RouteLeg[] {
  const legs: RouteLeg[] = []
  let from: MeshPosition | null = null
  let isCertain = route.meaning === 'travelled'
  for (const stop of route.stops) {
    const to = nodePosition(stop)
    if (to === null) {
      isCertain = false
      continue
    }
    if (from !== null && (from[0] !== to[0] || from[1] !== to[1])) {
      legs.push({ from, to, certain: isCertain && !stop.ambiguous })
    }
    from = to
    isCertain = route.meaning === 'travelled' && !stop.ambiguous
  }
  return legs
}

/**
 * The nodes that pulse as a packet makes `legs`, or at the route's only known place when there
 * are none. One that is a best guess, or that the packet has yet to reach, doesn't.
 */
export function routePulses(route: MeshRoute, legs: readonly RouteLeg[]): PacketPulse[] {
  if (legs.length === 0) {
    const place = lastKnownPlace(route)
    return place ? [{ at: place, afterLegs: 0 }] : []
  }
  const reached = new Set<string>()
  for (const [index, stop] of route.stops.entries()) {
    const position = nodePosition(stop)
    const isReached = route.meaning === 'travelled' || index === 0
    if (position && isReached && !stop.ambiguous) reached.add(position.join())
  }
  const pulses: PacketPulse[] = []
  for (const [index, { from, to }] of legs.entries()) {
    pulses.push({ at: from, afterLegs: index }, { at: to, afterLegs: index + 1 })
  }
  // Each once, as the packet first gets there.
  return pulses.filter(({ at }) => reached.delete(at.join()))
}

/** The last stop on a route whose place is known. */
export function lastKnownPlace(route: MeshRoute): MeshPosition | null {
  for (const stop of route.stops.toReversed()) {
    const position = nodePosition(stop)
    if (position) return position
  }
  return null
}

const DEGREES_TO_RADIANS = Math.PI / 180

function mercatorY(latitude: number): number {
  return Math.log(Math.tan(Math.PI / 4 + (latitude * DEGREES_TO_RADIANS) / 2))
}

function latitudeOf(y: number): number {
  return (2 * Math.atan(Math.exp(y)) - Math.PI / 2) / DEGREES_TO_RADIANS
}

/**
 * The point `progress` (0 to 1) of the way along a hop as the map draws it: a
 * straight line in the map's projection, which isn't one in degrees.
 */
export function pointAlong({ from, to }: RouteLeg, progress: number): MeshPosition {
  const fromY = mercatorY(from[1])
  return [
    from[0] + (to[0] - from[0]) * progress,
    latitudeOf(fromY + (mercatorY(to[1]) - fromY) * progress),
  ]
}

function fadeOver(durationMs: number, elapsedMs: number): number {
  return Math.min(1, Math.max(0, 1 - elapsedMs / durationMs))
}

/** The rings of a pulse that began `elapsedMs` ago, those not yet faded. */
function ringsAt(at: MeshPosition, elapsedMs: number): PulseRing[] {
  if (elapsedMs < 0) return []
  const elapsedS = elapsedMs / 1_000
  return PULSE_RINGS.map((ring) => ({
    at,
    radius: ring.startRadius + ring.growthPerSecond * elapsedS,
    width: ring.width,
    opacity: ring.startOpacity - ring.fadePerSecond * elapsedS,
  })).filter(({ opacity }) => opacity > 0)
}

/**
 * What to draw of a packet at `now`, or null when it has finished. With
 * `isStill` (the operator asked for less motion) nothing travels or spreads:
 * the whole route shows at once, with a ring round each node, then fades.
 */
export function frameOf(
  animation: PacketAnimation,
  now: number,
  isStill: boolean,
): PacketFrame | null {
  const { legs, pulses } = animation
  const elapsedMs = Math.max(0, now - animation.startedAt) - (animation.delayMs ?? 0)
  if (elapsedMs < 0) return { packetAt: null, trails: [], rings: [] }
  const travelMs = isStill ? 0 : legs.length * LEG_DURATION_MS
  if (elapsedMs >= travelMs + LINGER_MS) return null

  if (isStill) {
    const opacity = fadeOver(LINGER_MS, elapsedMs)
    return {
      packetAt: null,
      trails: legs.map((leg) => ({ ...leg, opacity: TRAIL_OPACITY * opacity })),
      rings: pulses.map(({ at }) => ({ at, ...STILL_RING, opacity })),
    }
  }

  const rings = pulses.flatMap(({ at, afterLegs }) =>
    ringsAt(at, elapsedMs - afterLegs * LEG_DURATION_MS),
  )
  const currentIndex = Math.floor(elapsedMs / LEG_DURATION_MS)
  const trails = legs
    .slice(0, currentIndex)
    .map((leg, index) => ({
      ...leg,
      opacity: TRAIL_OPACITY * fadeOver(TRAIL_FADE_MS, elapsedMs - (index + 1) * LEG_DURATION_MS),
    }))
    .filter(({ opacity }) => opacity > 0)
  const current = legs[currentIndex]
  if (!current) return { packetAt: null, trails, rings }
  const packetAt = pointAlong(current, (elapsedMs % LEG_DURATION_MS) / LEG_DURATION_MS)
  return {
    packetAt,
    trails: [...trails, { ...current, to: packetAt, opacity: TRAIL_OPACITY }],
    rings,
  }
}
