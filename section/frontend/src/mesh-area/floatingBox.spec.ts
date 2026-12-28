import { describe, expect, it } from 'vitest'
import {
  canFloat,
  fitInRoom,
  hasRoomFor,
  openingBox,
  resizedBox,
  roomBeside,
  type ResizedSides,
} from './floatingBox'

/** Off the page's corner, as the map's is. */
const ROOM = { left: 50, top: 70, width: 1000, height: 600 }

describe('the room the window needs', () => {
  it.each([
    [647, false],
    [648, true],
  ])('on a page %i px wide: %s', (width, floats) => {
    expect(canFloat({ width })).toBe(floats)
  })

  it.each([
    [240, 160, true],
    [239, 160, false],
    [240, 159, false],
  ])('in a room of %i by %i px: %s', (width, height, fits) => {
    expect(hasRoomFor({ left: 0, top: 0, width, height })).toBe(fits)
  })
})

describe('fitInRoom', () => {
  it('leaves a box that fits as it is, in whole pixels', () => {
    expect(fitInRoom({ left: 60.4, top: 80.6, width: 300, height: 250 }, ROOM)).toEqual({
      left: 60,
      top: 81,
      width: 300,
      height: 250,
    })
  })

  it.each([
    ['left and up', { left: 49, top: -1 }, { left: 50, top: 70 }],
    ['right and down', { left: 2000, top: 2000 }, { left: 750, top: 420 }],
  ])('moves one too far %s back inside', (_where, place, fitted) => {
    expect(fitInRoom({ ...place, width: 300, height: 250 }, ROOM)).toMatchObject(fitted)
  })

  it('keeps it from being too small to use, or larger than its room', () => {
    const place = { left: 50, top: 70 }
    expect(fitInRoom({ ...place, width: 1, height: 1 }, ROOM)).toMatchObject({
      width: 240,
      height: 190,
    })
    expect(fitInRoom({ ...place, width: 5000, height: 5000 }, ROOM)).toEqual(ROOM)
  })

  it('fills a room smaller than the least it should be', () => {
    const room = { left: 5, top: 6, width: 200, height: 100 }
    expect(fitInRoom({ left: 50, top: 50, width: 300, height: 300 }, room)).toEqual(room)
  })
})

describe('resizedBox', () => {
  const BOX = { left: 200, top: 200, width: 300, height: 250 }
  const resized = (across: ResizedSides['across'], down: ResizedSides['down'], moved: number) =>
    resizedBox(BOX, { across, down }, { across: moved, down: moved }, ROOM)

  it('moves the sides it is resized by, and no others', () => {
    expect(resized(1, 0, 20)).toEqual({ ...BOX, width: 320 })
    expect(resized(0, 1, 20)).toEqual({ ...BOX, height: 270 })
    expect(resized(-1, 0, 20)).toEqual({ ...BOX, left: 220, width: 280 })
    expect(resized(0, -1, -20)).toEqual({ ...BOX, top: 180, height: 270 })
    expect(resized(-1, 1, 20)).toEqual({ left: 220, top: 200, width: 280, height: 270 })
  })

  it('goes no further than its room', () => {
    expect(resized(1, 1, 5000)).toEqual({ ...BOX, width: 850, height: 470 })
    expect(resized(-1, -1, -5000)).toEqual({ left: 50, top: 70, width: 450, height: 380 })
  })

  it('gets no smaller than it can be used, with the other sides where they were', () => {
    expect(resized(1, 1, -5000)).toEqual({ ...BOX, width: 240, height: 190 })
    expect(resized(-1, -1, 5000)).toEqual({ left: 260, top: 260, width: 240, height: 190 })
  })
})

describe('roomBeside', () => {
  const KEY = { left: 800, top: 80, width: 240, height: 300 }
  const box = (top: number) => ({ left: 700, top, width: 300, height: 250 })

  it('is the whole room with nothing in the way', () => {
    expect(roomBeside(box(100), null, ROOM)).toBe(ROOM)
  })

  it('ends short of what is in the way, with a gap', () => {
    // 16 px between 784 and 800.
    expect(roomBeside(box(379), KEY, ROOM)).toEqual({ ...ROOM, width: 734 })
  })

  it('is the whole room above or below it', () => {
    expect(roomBeside(box(380), KEY, ROOM)).toBe(ROOM)
    expect(roomBeside({ ...box(80), height: 190 }, { ...KEY, top: 270 }, ROOM)).toBe(ROOM)
  })

  it('is the whole room when too little is left beside it', () => {
    expect(roomBeside(box(100), { ...KEY, left: 306 }, ROOM)).toEqual({ ...ROOM, width: 240 })
    expect(roomBeside(box(100), { ...KEY, left: 305 }, ROOM)).toBe(ROOM)
  })
})

describe('openingBox', () => {
  const LARGE_ROOM = { left: 50, top: 70, width: 1400, height: 800 }

  it('opens at its usual size on the right, or on the left of an area on the right', () => {
    const size = { width: 510, height: 290 }
    const right = { left: 940, top: 70, ...size }
    expect(openingBox({ left: 60, top: 80, width: 200, height: 150 }, LARGE_ROOM)).toEqual(right)
    expect(openingBox({ left: 700, top: 80, width: 102, height: 90 }, LARGE_ROOM)).toEqual({
      ...right,
      left: 50,
    })
  })

  it('opens on the right when where the area is isn’t known', () => {
    expect(openingBox(null, LARGE_ROOM)).toMatchObject({ left: 940, top: 70 })
  })

  it('leaves the main map in view in a small room', () => {
    const room = { left: 0, top: 0, width: 600, height: 300 }
    expect(openingBox(null, room)).toEqual({ left: 300, top: 0, width: 300, height: 225 })
  })
})
