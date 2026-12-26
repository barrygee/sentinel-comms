import { describe, expect, it } from 'vitest'
import { ahead, routeStop, travelled } from '../testing/meshFixtures'
import {
  frameOf,
  lastKnownPlace,
  LEG_DURATION_MS,
  LINGER_MS,
  pointAlong,
  routeLegs,
  routePulses,
  TRAIL_FADE_MS,
  type PacketAnimation,
  type RouteLeg,
} from './packetAnimation'

/**
 * How a packet is drawn along its route. What matters: a hop is only called
 * certain when both its ends are and it was made, and the packet, its fading
 * trail and the pulses at the nodes it reaches come at the right moments, or all at once for an operator
 * who asked for less motion.
 */

const WEST: [number, number] = [0, 0]
const MIDDLE: [number, number] = [1, 0]
const EAST: [number, number] = [2, 0]

const FIRST_LEG: RouteLeg = { from: WEST, to: MIDDLE, certain: true }
const SECOND_LEG: RouteLeg = { from: MIDDLE, to: EAST, certain: false }

describe('routeLegs', () => {
  it('joins each stop to the next, certain when it travelled between known nodes', () => {
    const route = travelled(routeStop('a', WEST), routeStop('b', MIDDLE), routeStop('c', EAST))
    expect(routeLegs(route)).toEqual([
      { from: WEST, to: MIDDLE, certain: true },
      { from: MIDDLE, to: EAST, certain: true },
    ])
  })

  it('is uncertain on both sides of a stop that is a best guess', () => {
    const route = travelled(
      routeStop('a', WEST),
      routeStop('b', MIDDLE, { ambiguous: true }),
      routeStop('c', EAST),
      routeStop('d', WEST),
    )
    expect(routeLegs(route).map(({ certain }) => certain)).toEqual([false, false, true])
  })

  it('jumps a stop whose place isn’t known, uncertainly', () => {
    const route = travelled(routeStop('a', WEST), routeStop('b', null), routeStop('c', EAST))
    expect(routeLegs(route)).toEqual([{ from: WEST, to: EAST, certain: false }])
  })

  it('is uncertain all along a route still to come', () => {
    const route = ahead(routeStop('a', WEST), routeStop('b', MIDDLE), routeStop('c', EAST))
    expect(routeLegs(route).map(({ certain }) => certain)).toEqual([false, false])
  })

  it('draws no hop between two nodes in one place, but one that differs either way', () => {
    const NORTH: [number, number] = [0, 1]
    const route = travelled(routeStop('a', WEST), routeStop('b', WEST), routeStop('c', NORTH))
    expect(routeLegs(route)).toEqual([{ from: WEST, to: NORTH, certain: true }])
  })

  it('has none for a route with no stops', () => {
    expect(routeLegs(travelled())).toEqual([])
  })
})

describe('routePulses', () => {
  const pulsesOf = (route: ReturnType<typeof travelled>) => routePulses(route, routeLegs(route))

  it('has each node pulse once, when the packet first gets there', () => {
    const route = travelled(
      routeStop('a', WEST),
      routeStop('b', MIDDLE),
      routeStop('c', EAST),
      routeStop('b', MIDDLE),
    )
    expect(pulsesOf(route)).toEqual([
      { at: WEST, afterLegs: 0 },
      { at: MIDDLE, afterLegs: 1 },
      { at: EAST, afterLegs: 2 },
    ])
  })

  it('leaves out a best guess, and counts the hops past it', () => {
    const route = travelled(
      routeStop('a', WEST),
      routeStop('b', MIDDLE, { ambiguous: true }),
      routeStop('d', null),
      routeStop('c', EAST),
    )
    expect(pulsesOf(route)).toEqual([
      { at: WEST, afterLegs: 0 },
      { at: EAST, afterLegs: 2 },
    ])
  })

  it('has only the sender pulse on a route still to come', () => {
    const route = ahead(routeStop('a', WEST), routeStop('b', MIDDLE), routeStop('c', EAST))
    expect(pulsesOf(route)).toEqual([{ at: WEST, afterLegs: 0 }])
  })

  it('is the only place known when nothing moves, or nothing', () => {
    const route = travelled(routeStop('a', null), routeStop('b', MIDDLE))
    expect(pulsesOf(route)).toEqual([{ at: MIDDLE, afterLegs: 0 }])
    expect(pulsesOf(travelled(routeStop('a', null)))).toEqual([])
  })
})

describe('lastKnownPlace', () => {
  it('is the last stop with a place', () => {
    const route = travelled(routeStop('a', WEST), routeStop('b', MIDDLE), routeStop('c', null))
    expect(lastKnownPlace(route)).toEqual(MIDDLE)
  })

  it('is null when no stop has one', () => {
    expect(lastKnownPlace(travelled(routeStop('a', null)))).toBeNull()
  })
})

describe('pointAlong', () => {
  it('starts and ends at the hop’s ends', () => {
    const leg: RouteLeg = { from: [-2, 50], to: [4, 60], certain: true }
    for (const [progress, end] of [
      [0, leg.from],
      [1, leg.to],
    ] as const) {
      const [longitude, latitude] = pointAlong(leg, progress)
      expect(longitude).toBeCloseTo(end[0])
      expect(latitude).toBeCloseTo(end[1])
    }
  })

  it('is halfway on the map, which is north of the middle latitude', () => {
    const [longitude, latitude] = pointAlong({ from: [0, 0], to: [10, 60], certain: true }, 0.5)
    expect(longitude).toBe(5)
    // The mean of the two Mercator heights, back in degrees.
    expect(latitude).toBeCloseTo(35.2644, 3)
  })
})

describe('frameOf', () => {
  const STARTED_AT = 5_000
  const twoHops: PacketAnimation = {
    kind: 'advert',
    legs: [FIRST_LEG, SECOND_LEG],
    pulses: [
      { at: WEST, afterLegs: 0 },
      { at: MIDDLE, afterLegs: 1 },
    ],
    startedAt: STARTED_AT,
  }
  const noHops: PacketAnimation = { ...twoHops, legs: [], pulses: [{ at: EAST, afterLegs: 0 }] }
  const frameAt = (elapsedMs: number, animation = twoHops, isStill = false) =>
    frameOf(animation, STARTED_AT + elapsedMs, isStill)

  it('moves the packet along its first hop, with the trail up to it', () => {
    const frame = frameAt(LEG_DURATION_MS / 2)!
    expect(frame.packetAt![0]).toBeCloseTo(0.5)
    expect(frame.trails).toEqual([{ ...FIRST_LEG, to: frame.packetAt, opacity: 0.8 }])
  })

  it('goes on to the next hop while the trail of the last one fades', () => {
    const frame = frameAt(LEG_DURATION_MS * 1.5)!
    expect(frame.packetAt![0]).toBeCloseTo(1.5)
    const [faded, current] = frame.trails
    expect(faded).toMatchObject(FIRST_LEG)
    expect(faded!.opacity).toBeCloseTo(0.8 * (1 - (LEG_DURATION_MS * 0.5) / TRAIL_FADE_MS))
    expect(current).toEqual({ ...SECOND_LEG, to: frame.packetAt, opacity: 0.8 })
  })

  it('drops each trail as it fades, and lingers over the names once the packet has arrived', () => {
    const travelMs = 2 * LEG_DURATION_MS
    const arrived = frameAt(travelMs)!
    expect(arrived.packetAt).toBeNull()
    // The first hop's trail has faded by now.
    expect(arrived.trails).toEqual([{ ...SECOND_LEG, opacity: 0.8 }])
    expect(frameAt(travelMs + LINGER_MS - 1)).toEqual({ packetAt: null, trails: [], rings: [] })
    expect(frameAt(travelMs + LINGER_MS)).toBeNull()
  })

  it('spreads two rings from a node as the packet gets there, until they fade', () => {
    const ringsAt = (elapsedMs: number, place: [number, number]) =>
      frameAt(elapsedMs)!.rings.filter(({ at }) => at === place)
    expect(ringsAt(0, WEST)).toEqual([
      { at: WEST, radius: 2, width: 2.5, opacity: 0.9 },
      { at: WEST, radius: 8, width: 3, opacity: 0.95 },
    ])
    expect(ringsAt(LEG_DURATION_MS - 1, MIDDLE)).toEqual([])
    const [wide, close] = ringsAt(LEG_DURATION_MS + 500, MIDDLE)
    expect(wide!.radius).toBeCloseTo(31)
    expect(wide!.opacity).toBeCloseTo(0.325)
    expect(close!.radius).toBeCloseTo(18)
    expect(close!.opacity).toBeCloseTo(0.275)
    // The close one fades first.
    expect(ringsAt(750, WEST)).toHaveLength(1)
    expect(ringsAt(800, WEST)).toEqual([])
  })

  it('waits at the start when the frame’s clock is behind', () => {
    expect(frameAt(-20)!.packetAt).toEqual(WEST)
  })

  it('draws nothing until its delay is over, then sets off', () => {
    const delayed = { ...twoHops, delayMs: 300 }
    expect(frameAt(299, delayed)).toEqual({ packetAt: null, trails: [], rings: [] })
    expect(frameAt(300, delayed)).toEqual(frameAt(0))
    expect(frameAt(300 + 2 * LEG_DURATION_MS + LINGER_MS, delayed)).toBeNull()
  })

  it('only pulses at the only place known', () => {
    const frame = frameAt(100, noHops)!
    expect(frame).toMatchObject({ packetAt: null, trails: [] })
    expect(frame.rings.map(({ at }) => at)).toEqual([EAST, EAST])
    expect(frameAt(LINGER_MS, noHops)).toBeNull()
  })

  it('with less motion asked for, shows the whole route and its nodes at once, then fades them', () => {
    const still = { width: 3, radius: 10, opacity: 0.5 }
    expect(frameAt(LINGER_MS / 2, twoHops, true)).toEqual({
      packetAt: null,
      trails: [
        { ...FIRST_LEG, opacity: 0.4 },
        { ...SECOND_LEG, opacity: 0.4 },
      ],
      rings: [
        { at: WEST, ...still },
        { at: MIDDLE, ...still },
      ],
    })
    expect(frameAt(LINGER_MS, twoHops, true)).toBeNull()
  })
})
