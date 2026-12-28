/** Where a floating window is and how large (px), from the top left of the room it has. */
export interface FloatingBox {
  left: number
  top: number
  width: number
  height: number
}

/** The space a floating window may take up (px). */
export interface FloatingRoom {
  width: number
  height: number
}

/** The window's frame, on each side of its map. */
export const FRAME_WIDTH_PX = 6
const SMALLEST_WIDTH_PX = 240
/** Room for the buttons down its side, with the map's credit below them. */
const SMALLEST_HEIGHT_PX = 220
/** Left between the window and the edges of its room when it opens. */
const OPENING_MARGIN_PX = 12
/** The most of its room the window takes when it opens, so the main map stays in view. */
const OPENING_WIDTH_SHARE = 0.5
const OPENING_HEIGHT_SHARE = 0.75
/** On a narrower page, a phone's, there is no room for the window over the main map. */
const LEAST_FLOATING_WIDTH_PX = 648
/** From this width the sidebar is beside the map, so a map in it can be seen with the main one. */
const LEAST_PINNING_WIDTH_PX = 769

function within(value: number, least: number, most: number): number {
  return Math.round(Math.max(least, Math.min(most, value)))
}

/** Whether a page this size has room for the window over the main map. */
export function canFloat(screenSize: FloatingRoom): boolean {
  return screenSize.width >= LEAST_FLOATING_WIDTH_PX
}

/** Whether a page this size has room for the window in the sidebar, beside the main map. */
export function canPin(screenSize: FloatingRoom): boolean {
  return screenSize.width >= LEAST_PINNING_WIDTH_PX
}

/** `box`, made to fit its room: smaller if it must be, then moved inside. */
export function fitInRoom(box: FloatingBox, room: FloatingRoom): FloatingBox {
  const width = within(box.width, Math.min(SMALLEST_WIDTH_PX, room.width), room.width)
  const height = within(box.height, Math.min(SMALLEST_HEIGHT_PX, room.height), room.height)
  return {
    left: within(box.left, 0, room.width - width),
    top: within(box.top, 0, room.height - height),
    width,
    height,
  }
}

/**
 * Where a window opens for an area `drawn` in the same room: as large as leaves
 * the main map in view, in the area's shape, and on the side the area isn't.
 */
export function openingBox(drawn: FloatingBox, room: FloatingRoom): FloatingBox {
  const frame = 2 * FRAME_WIDTH_PX
  const mostMapWidth = room.width * OPENING_WIDTH_SHARE - frame
  const mostMapHeight = room.height * OPENING_HEIGHT_SHARE - frame
  const scale = Math.min(mostMapWidth / drawn.width, mostMapHeight / drawn.height)
  const width = Math.max(SMALLEST_WIDTH_PX, drawn.width * scale + frame)
  const isDrawnOnRight = drawn.left + drawn.width / 2 > room.width / 2
  return fitInRoom(
    {
      left: isDrawnOnRight ? OPENING_MARGIN_PX : room.width - width - OPENING_MARGIN_PX,
      top: OPENING_MARGIN_PX,
      width,
      height: drawn.height * scale + frame,
    },
    room,
  )
}
