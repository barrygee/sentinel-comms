/** Where a floating window is and how large (px), from the top left of the page. */
export interface FloatingBox {
  left: number
  top: number
  width: number
  height: number
}

/** The part of the page a floating window may take up (px). */
export type FloatingRoom = FloatingBox

/** The window's frame, on each side of its map. */
export const FRAME_WIDTH_PX = 8
const SMALLEST_WIDTH_PX = 240
/** Room for the buttons down its side, with the map's credit below them. */
const SMALLEST_HEIGHT_PX = 190
/** The buttons alone. */
const LEAST_ROOM_HEIGHT_PX = 160
/** Left between the window and what it moves aside for. */
const GAP_PX = 16
const OPENING_WIDTH_PX = 510
const OPENING_HEIGHT_PX = 290
/** The most of its room the window takes when it opens, so the main map stays in view. */
const OPENING_WIDTH_SHARE = 0.5
const OPENING_HEIGHT_SHARE = 0.75
/** On a narrower page, a phone's, there is no room for the window over the main map. */
const LEAST_FLOATING_WIDTH_PX = 648

function within(value: number, least: number, most: number): number {
  return Math.round(Math.max(least, Math.min(most, value)))
}

/** Whether a page this size has room for the window over the main map. */
export function canFloat(screenSize: { width: number }): boolean {
  return screenSize.width >= LEAST_FLOATING_WIDTH_PX
}

/** Whether a room is large enough for the window and all of its buttons. */
export function hasRoomFor(room: FloatingRoom): boolean {
  return room.width >= SMALLEST_WIDTH_PX && room.height >= LEAST_ROOM_HEIGHT_PX
}

/**
 * The room left for `box` beside something in the right of its room, such as the map's key: the
 * whole room if it is above or below that, or if too little would be left.
 */
export function roomBeside(
  box: FloatingBox,
  obstacle: FloatingBox | null,
  room: FloatingRoom,
): FloatingRoom {
  if (!obstacle) return room
  const isBelow = box.top >= obstacle.top + obstacle.height
  const isAbove = box.top + box.height <= obstacle.top
  if (isBelow || isAbove) return room
  const width = obstacle.left - GAP_PX - room.left
  return width >= SMALLEST_WIDTH_PX ? { ...room, width } : room
}

/** `box`, made to fit its room: smaller if it must be, then moved inside. */
export function fitInRoom(box: FloatingBox, room: FloatingRoom): FloatingBox {
  const width = within(box.width, Math.min(SMALLEST_WIDTH_PX, room.width), room.width)
  const height = within(box.height, Math.min(SMALLEST_HEIGHT_PX, room.height), room.height)
  return {
    left: within(box.left, room.left, room.left + room.width - width),
    top: within(box.top, room.top, room.top + room.height - height),
    width,
    height,
  }
}

/** Which side a window is resized by, across and down: its left or top (-1), its right or bottom (1), or neither. */
export interface ResizedSides {
  across: -1 | 0 | 1
  down: -1 | 0 | 1
}

/** One side of a span moved by `distance`, while the other stays put. */
function stretched(
  { start, size }: { start: number; size: number },
  side: -1 | 0 | 1,
  distance: number,
  smallest: number,
  room: { start: number; size: number },
): { start: number; size: number } {
  if (side === 0) return { start, size }
  const end = start + size
  const mostSize = side === 1 ? room.start + room.size - start : end - room.start
  const newSize = within(size + side * distance, Math.min(smallest, mostSize), mostSize)
  return { start: side === 1 ? start : end - newSize, size: newSize }
}

/** `box` with the sides given moved by so many px, no further than its room or its smallest size allow. */
export function resizedBox(
  box: FloatingBox,
  sides: ResizedSides,
  moved: { across: number; down: number },
  room: FloatingRoom,
): FloatingBox {
  const across = stretched(
    { start: box.left, size: box.width },
    sides.across,
    moved.across,
    SMALLEST_WIDTH_PX,
    { start: room.left, size: room.width },
  )
  const down = stretched(
    { start: box.top, size: box.height },
    sides.down,
    moved.down,
    SMALLEST_HEIGHT_PX,
    { start: room.top, size: room.height },
  )
  return { left: across.start, top: down.start, width: across.size, height: down.size }
}

/** Where a window opens for an area `drawn` in the same room: on the side the area isn't. */
export function openingBox(drawn: FloatingBox | null, room: FloatingRoom): FloatingBox {
  const width = Math.min(OPENING_WIDTH_PX, room.width * OPENING_WIDTH_SHARE)
  const height = Math.min(OPENING_HEIGHT_PX, room.height * OPENING_HEIGHT_SHARE)
  const isDrawnOnRight = drawn !== null && drawn.left + drawn.width / 2 > room.left + room.width / 2
  return fitInRoom(
    {
      left: isDrawnOnRight ? room.left : room.left + room.width - width,
      top: room.top,
      width,
      height,
    },
    room,
  )
}
