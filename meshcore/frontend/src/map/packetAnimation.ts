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

/** A packet being drawn along its route. */
export interface PacketAnimation {
  kind: MeshPacketKind
  /** Its hops in order. */
  legs: RouteLeg[]
  /** When it set off, on the clock {@link frameOf} is given. */
  startedAt: number
  /** How long after that its first hop starts, with nothing drawn until then. */
  delayMs?: number
  /**
   * For a replay, or a message sent from here: how long after it set off every hop made stays drawn, before all of them fade
   * together. Without it each hop fades as soon as it is made.
   */
  trailsKeptForMs?: number
}

/** What to draw of one packet at one moment. */
export interface PacketFrame {
  /** The packet itself, or null once it has arrived (or while nothing may move). */
  packetAt: MeshPosition | null
  /** The hops made so far, the current one up to the packet. */
  trails: { from: MeshPosition; to: MeshPosition; certain: boolean; opacity: number }[]
}

/** How long a packet takes over each hop. Real hops are too quick, and too uneven, to follow. */
export const LEG_DURATION_MS = 450
/** How long a hop's trail takes to fade once the packet has made it. */
export const TRAIL_FADE_MS = 360
/** How long a packet's whole way, where it was kept drawn, takes to fade, once it has been seen. */
export const WHOLE_WAY_FADE_MS = 800
/** Where nothing may move, how long a packet's whole route takes to fade. */
export const STILL_FADE_MS = 2_500

const TRAIL_OPACITY = 0.8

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

/**
 * What to draw of a packet at `now`, or null when it has finished. With
 * `isStill` (the operator asked for less motion) nothing travels: the whole
 * route shows at once, then fades.
 */
export function frameOf(
  animation: PacketAnimation,
  now: number,
  isStill: boolean,
): PacketFrame | null {
  const { legs } = animation
  const elapsedMs = Math.max(0, now - animation.startedAt) - (animation.delayMs ?? 0)
  if (elapsedMs < 0) return { packetAt: null, trails: [] }
  const keptForMs =
    animation.trailsKeptForMs === undefined
      ? null
      : animation.trailsKeptForMs - (animation.delayMs ?? 0)
  const movingMs =
    keptForMs === null
      ? legs.length * LEG_DURATION_MS + TRAIL_FADE_MS
      : keptForMs + WHOLE_WAY_FADE_MS
  if (elapsedMs >= (isStill ? STILL_FADE_MS : movingMs)) return null

  if (isStill) {
    const opacity = fadeOver(STILL_FADE_MS, elapsedMs)
    return {
      packetAt: null,
      trails: legs.map((leg) => ({ ...leg, opacity: TRAIL_OPACITY * opacity })),
    }
  }

  const currentIndex = Math.floor(elapsedMs / LEG_DURATION_MS)
  const trails = legs
    .slice(0, currentIndex)
    .map((leg, index) => ({
      ...leg,
      opacity:
        TRAIL_OPACITY *
        (keptForMs === null
          ? fadeOver(TRAIL_FADE_MS, elapsedMs - (index + 1) * LEG_DURATION_MS)
          : fadeOver(WHOLE_WAY_FADE_MS, elapsedMs - keptForMs)),
    }))
    .filter(({ opacity }) => opacity > 0)
  const current = legs[currentIndex]
  if (!current) return { packetAt: null, trails }
  const packetAt = pointAlong(current, (elapsedMs % LEG_DURATION_MS) / LEG_DURATION_MS)
  return {
    packetAt,
    trails: [...trails, { ...current, to: packetAt, opacity: TRAIL_OPACITY }],
  }
}
