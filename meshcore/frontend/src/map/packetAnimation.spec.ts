import { describe, expect, it } from 'vitest'
import { ahead, routeStop, travelled } from '../testing/meshFixtures'
import {
  frameOf,
  LEG_DURATION_MS,
  pointAlong,
  WHOLE_WAY_FADE_MS,
  routeLegs,
  STILL_FADE_MS,
  TRAIL_FADE_MS,
  type PacketAnimation,
  type RouteLeg,
} from './packetAnimation'

/**
 * How a packet is drawn along its route. What matters: a hop is only called
 * certain when both its ends are and it was made, and the packet and its fading
 * trail come at the right moments, or all at once for an operator who asked for
 * less motion.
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
    startedAt: STARTED_AT,
  }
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

  it('drops each trail as it fades, and is over once the last one has', () => {
    const travelMs = 2 * LEG_DURATION_MS
    const arrived = frameAt(travelMs)!
    expect(arrived.packetAt).toBeNull()
    // The first hop's trail has faded by now.
    expect(arrived.trails).toEqual([{ ...SECOND_LEG, opacity: 0.8 }])
    expect(frameAt(travelMs + TRAIL_FADE_MS - 1)!.trails).toHaveLength(1)
    expect(frameAt(travelMs + TRAIL_FADE_MS)).toBeNull()
  })

  it('waits at the start when the frame’s clock is behind', () => {
    expect(frameAt(-20)!.packetAt).toEqual(WEST)
  })

  it('draws nothing until its delay is over, then sets off', () => {
    const delayed = { ...twoHops, delayMs: 300 }
    expect(frameAt(299, delayed)).toEqual({ packetAt: null, trails: [] })
    expect(frameAt(300, delayed)).toEqual(frameAt(0))
    expect(frameAt(300 + 2 * LEG_DURATION_MS + TRAIL_FADE_MS, delayed)).toBeNull()
  })

  describe('of a replay', () => {
    const KEPT_FOR_MS = 2_000
    const replayed = { ...twoHops, trailsKeptForMs: KEPT_FOR_MS }
    const wholeWay = (opacity: number) => ({
      packetAt: null,
      trails: [
        { ...FIRST_LEG, opacity },
        { ...SECOND_LEG, opacity },
      ],
    })

    it('keeps each hop drawn in full as the packet goes on, and once it has arrived', () => {
      const moving = frameAt(LEG_DURATION_MS * 1.9, replayed)!
      expect(moving.trails[0]).toEqual({ ...FIRST_LEG, opacity: 0.8 })
      expect(moving.trails).toHaveLength(2)
      expect(frameAt(2 * LEG_DURATION_MS, replayed)).toEqual(wholeWay(0.8))
      expect(frameAt(KEPT_FOR_MS, replayed)).toEqual(wholeWay(0.8))
    })

    it('then fades every hop together, and is over', () => {
      expect(frameAt(KEPT_FOR_MS + WHOLE_WAY_FADE_MS / 2, replayed)).toEqual(wholeWay(0.4))
      expect(frameAt(KEPT_FOR_MS + WHOLE_WAY_FADE_MS, replayed)).toBeNull()
    })

    it('fades a route that set off later at the same moment as the rest', () => {
      const delayed = { ...replayed, delayMs: LEG_DURATION_MS }
      expect(frameAt(KEPT_FOR_MS, delayed)).toEqual(wholeWay(0.8))
      expect(frameAt(KEPT_FOR_MS + WHOLE_WAY_FADE_MS / 2, delayed)).toEqual(wholeWay(0.4))
      expect(frameAt(KEPT_FOR_MS + WHOLE_WAY_FADE_MS, delayed)).toBeNull()
    })
  })

  it('with less motion asked for, shows the whole route at once, then fades it', () => {
    expect(frameAt(STILL_FADE_MS / 2, twoHops, true)).toEqual({
      packetAt: null,
      trails: [
        { ...FIRST_LEG, opacity: 0.4 },
        { ...SECOND_LEG, opacity: 0.4 },
      ],
    })
    expect(frameAt(STILL_FADE_MS, twoHops, true)).toBeNull()
  })
})
