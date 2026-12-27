import { describe, expect, it } from 'vitest'
import {
  RING_COUNT,
  RING_DURATION_MS,
  RING_INTERVAL_MS,
  ringsOf,
  STILL_RING_MS,
  type TransmissionAnimation,
} from './transmissionRing'

/** The rings round the operator's own radio: they set off in turn, spread, fade and end. */

const SENT: TransmissionAnimation = { kind: 'channel', from: [1, 2], startedAt: 1_000 }
const ringsAfter = (elapsedMs: number, isStill = false) =>
  ringsOf(SENT, SENT.startedAt + elapsedMs, isStill)
const LAST_ENDS_MS = RING_DURATION_MS + (RING_COUNT - 1) * RING_INTERVAL_MS

describe('ringsOf', () => {
  it('starts with one small, solid ring at the radio, even a moment early', () => {
    const [first, ...others] = ringsAfter(0)!
    expect(first).toEqual({ at: [1, 2], radiusPx: 6, opacity: 1 })
    expect(others).toEqual([])
    expect(ringsAfter(-5)).toEqual([first])
  })

  it('sends each ring after the one before, wider and fainter as it goes', () => {
    expect(ringsAfter(RING_INTERVAL_MS - 1)).toHaveLength(1)
    const [older, newer] = ringsAfter(RING_INTERVAL_MS)!
    expect(older!.radiusPx).toBeGreaterThan(newer!.radiusPx)
    expect(older!.opacity).toBeLessThan(newer!.opacity)
    expect(ringsAfter((RING_COUNT - 1) * RING_INTERVAL_MS)).toHaveLength(RING_COUNT)
  })

  it('drops each ring as it ends, and finishes with the last', () => {
    expect(ringsAfter(RING_DURATION_MS)).toHaveLength(RING_COUNT - 1)
    expect(ringsAfter(LAST_ENDS_MS - 1)).toHaveLength(1)
    expect(ringsAfter(LAST_ENDS_MS)).toBeNull()
  })

  it('fades one ring in place where less motion is wanted', () => {
    const [before] = ringsAfter(0, true)!
    const [after] = ringsAfter(STILL_RING_MS / 2, true)!
    expect(after!.radiusPx).toBe(before!.radiusPx)
    expect([before!.opacity, after!.opacity]).toEqual([1, 0.5])
    expect(ringsAfter(STILL_RING_MS, true)).toBeNull()
  })
})
