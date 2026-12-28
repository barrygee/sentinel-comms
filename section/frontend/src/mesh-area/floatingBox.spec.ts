import { describe, expect, it } from 'vitest'
import { canFloat, canPin, fitInRoom, openingBox } from './floatingBox'

const ROOM = { width: 1000, height: 600 }

describe('the page widths the window needs', () => {
  it.each([
    [647, false, false],
    [648, true, false],
    [768, true, false],
    [769, true, true],
  ])('at %i px: floats %s, pins %s', (width, floats, pins) => {
    expect(canFloat({ width, height: 600 })).toBe(floats)
    expect(canPin({ width, height: 600 })).toBe(pins)
  })
})

describe('fitInRoom', () => {
  it('leaves a box that fits as it is, in whole pixels', () => {
    expect(fitInRoom({ left: 10.4, top: 20.6, width: 300, height: 250 }, ROOM)).toEqual({
      left: 10,
      top: 21,
      width: 300,
      height: 250,
    })
  })

  it.each([
    ['left and up', { left: -50, top: -1 }, { left: 0, top: 0 }],
    ['right and down', { left: 2000, top: 2000 }, { left: 700, top: 350 }],
  ])('moves one too far %s back inside', (_where, place, fitted) => {
    expect(fitInRoom({ ...place, width: 300, height: 250 }, ROOM)).toMatchObject(fitted)
  })

  it('keeps it from being too small to use, or larger than its room', () => {
    const place = { left: 0, top: 0 }
    expect(fitInRoom({ ...place, width: 1, height: 1 }, ROOM)).toMatchObject({
      width: 240,
      height: 220,
    })
    expect(fitInRoom({ ...place, width: 5000, height: 5000 }, ROOM)).toMatchObject(ROOM)
  })

  it('fills a room smaller than the least it should be', () => {
    const room = { width: 200, height: 100 }
    expect(fitInRoom({ left: 5, top: 5, width: 300, height: 300 }, room)).toEqual({
      left: 0,
      top: 0,
      ...room,
    })
  })
})

describe('openingBox', () => {
  it('opens beside the area, in its shape within the frame', () => {
    // Drawn on the left: half the room's width, at the right.
    const box = openingBox({ left: 0, top: 0, width: 200, height: 150 }, ROOM)
    expect(box).toEqual({ left: 488, top: 12, width: 500, height: 378 })
    expect((box.width - 12) / (box.height - 12)).toBe(200 / 150)
  })

  it('opens on the left for an area on the right, no taller than leaves the map in view', () => {
    const box = openingBox({ left: 800, top: 0, width: 100, height: 100 }, ROOM)
    expect(box).toEqual({ left: 12, top: 12, width: 450, height: 450 })
  })

  it('opens wide enough to use for a tall, thin area', () => {
    const box = openingBox({ left: 0, top: 0, width: 10, height: 400 }, ROOM)
    expect(box).toMatchObject({ width: 240, height: 450 })
  })
})
