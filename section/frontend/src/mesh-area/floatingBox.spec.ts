import { describe, expect, it } from 'vitest'
import {
  boxShapedAs,
  canFloat,
  fitInRoom,
  hasRoomFor,
  openingBox,
  placedIn,
  placeIn,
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

describe('a place that is remembered', () => {
  const box = { left: 62, top: 100, width: 300, height: 250 }
  /** The room once the side panel has closed: its left edge moves, its right one doesn't. */
  const WIDER_ROOM = { ...ROOM, left: 0, width: 1050 }

  it('keeps its distance from the left edge, on the left of its room', () => {
    const placed = placedIn(box, ROOM)
    expect(placed).toEqual({ ...box, fromLeftEdge: 12 })
    expect(placeIn(placed, ROOM)).toEqual(box)
    expect(placeIn(placed, WIDER_ROOM)).toEqual({ ...box, left: 12 })
  })

  it('stays where it is on the page, on the right of its room', () => {
    const onRight = { ...box, left: 700 }
    expect(placedIn(onRight, ROOM)).toEqual(onRight)
    expect(placeIn(placedIn(onRight, ROOM), WIDER_ROOM)).toEqual(onRight)
  })

  it.each([
    ['in the middle', 400, 350],
    ['just right of it', 401, undefined],
  ])('counts as on the left up to the middle: %s', (_where, left, fromLeftEdge) => {
    expect(placedIn({ ...box, left }, ROOM).fromLeftEdge).toBe(fromLeftEdge)
  })

  it('is brought back inside a room it no longer fits', () => {
    const narrower = { ...ROOM, left: 500, width: 320 }
    expect(placeIn({ ...box, fromLeftEdge: 200 }, narrower)).toMatchObject({ left: 520 })
  })
})

describe('boxShapedAs', () => {
  const frame = 16
  const box = { left: 100, top: 100, width: 416, height: 216 }
  const mapShape = ({ width, height }: { width: number; height: number }) =>
    (width - frame) / (height - frame)

  it('leaves one already of that shape as it is', () => {
    expect(boxShapedAs({ width: 40, height: 20 }, box, ROOM)).toEqual(box)
  })

  it('takes the area’s shape, with as much of it on show, from the corner it is nearest', () => {
    // 400 by 200 px of map becomes 283 by 283.
    const square = { width: 299, height: 299 }
    expect(boxShapedAs({ width: 50, height: 50 }, box, ROOM)).toEqual({
      ...square,
      left: 100,
      top: 100,
    })
    const atBottomRight = { ...box, left: 600, top: 440 }
    expect(boxShapedAs({ width: 50, height: 50 }, atBottomRight, ROOM)).toEqual({
      ...square,
      left: 1016 - 299,
      top: 656 - 299,
    })
  })

  it.each([
    ['wide', { width: 300, height: 100 }, 3],
    ['tall', { width: 100, height: 150 }, 2 / 3],
  ])('keeps the shape of a %s one in a window as small as it may be', (_label, area, shape) => {
    const small = { left: 100, top: 100, width: 240, height: 190 }
    const reshaped = boxShapedAs(area, small, ROOM)
    expect(reshaped.width).toBeGreaterThanOrEqual(240)
    expect(reshaped.height).toBeGreaterThanOrEqual(190)
    expect(mapShape(reshaped)).toBeCloseTo(shape, 1)
  })

  it('is no larger than its room', () => {
    const reshaped = boxShapedAs({ width: 100, height: 100 }, ROOM, ROOM)
    expect(reshaped).toMatchObject({ width: 600, height: 600 })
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
