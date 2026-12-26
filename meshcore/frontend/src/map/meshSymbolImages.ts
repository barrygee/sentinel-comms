import type { Map, StyleImageMetadata } from 'maplibre-gl'
import {
  MESH_NODE_SYMBOLS,
  MESH_PACKET_SYMBOLS,
  MESH_SHAPE_SIZE,
  type MeshPacketKind,
} from './meshSymbols'
import { MESH_LABEL } from './meshLabel'
import type { MeshPalette } from './meshPalette'
import type { MeshNodeRole } from '../api/meshTypes'

/** Drawn at twice its size on the map, so it stays sharp on a high-density screen. */
const PIXEL_RATIO = 2
/** Makes the dot 7 px across, as map-kit's `SiteMarkers` draws AIR's airports. */
const NODE_SIZE_PX = 14
const DOT_OUTLINE_WIDTH_PX = 1
/** Lifts a pale dot off a pale map. Unseen on a label. */
const DOT_OUTLINE = 'rgba(0, 0, 0, 0.75)'
const PACKET_SIZE_PX = 14
const OUTLINE_WIDTH_PX = 1.5

/** The width of the part of a label's image that is stretched to its text's width. */
const LABEL_STRETCH_PX = 2

/** The map image a node of `role` is drawn with, or one of the operator's own radios. */
export function nodeImageId(role: MeshNodeRole, isOwn = false): string {
  return `mesh-${isOwn ? 'own-' : ''}node-${role}`
}

/** The map image behind a node's name: MapLibre stretches it to the name's width. */
export const LABEL_IMAGE_ID = 'mesh-label'
/** The same for a label without a symbol, and so without its well. */
export const BARE_LABEL_IMAGE_ID = 'mesh-bare-label'

/** The map image a packet of `kind` is drawn with. */
export function packetImageId(kind: MeshPacketKind): string {
  return `mesh-packet-${kind}`
}

/** A packet's symbol, outlined to lift it off the map. */
function drawPacket(path: string, fill: string, outline: string): ImageData | null {
  const sizePx = PACKET_SIZE_PX
  const marginPx = OUTLINE_WIDTH_PX
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = Math.ceil((sizePx + 2 * marginPx) * PIXEL_RATIO)
  const context = canvas.getContext('2d')
  if (!context) return null
  const scale = (sizePx * PIXEL_RATIO) / MESH_SHAPE_SIZE
  context.translate(marginPx * PIXEL_RATIO, marginPx * PIXEL_RATIO)
  context.scale(scale, scale)
  const shape = new Path2D(path)
  context.lineJoin = 'round'
  context.strokeStyle = outline
  // Half of the stroke is under the fill.
  context.lineWidth = (2 * OUTLINE_WIDTH_PX * PIXEL_RATIO) / scale
  context.stroke(shape)
  context.fillStyle = fill
  context.fill(shape)
  return context.getImageData(0, 0, canvas.width, canvas.height)
}

/** A node's dot, in the middle of a clear square the size of its label's well: a larger target than the dot. */
function drawNode(path: string, fill: string): ImageData | null {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = MESH_LABEL.heightPx * PIXEL_RATIO
  const context = canvas.getContext('2d')
  if (!context) return null
  const marginPx = (MESH_LABEL.heightPx - NODE_SIZE_PX) / 2
  const scale = (NODE_SIZE_PX * PIXEL_RATIO) / MESH_SHAPE_SIZE
  context.translate(marginPx * PIXEL_RATIO, marginPx * PIXEL_RATIO)
  context.scale(scale, scale)
  const dot = new Path2D(path)
  context.strokeStyle = DOT_OUTLINE
  // Half of the stroke is under the fill.
  context.lineWidth = (2 * DOT_OUTLINE_WIDTH_PX * PIXEL_RATIO) / scale
  context.stroke(dot)
  context.fillStyle = fill
  context.fill(dot)
  return context.getImageData(0, 0, canvas.width, canvas.height)
}

/** The pill, `widthPx` wide, with a square well for the node's symbol if it has one. */
function drawLabel(widthPx: number, hasWell: boolean): ImageData | null {
  const canvas = document.createElement('canvas')
  canvas.width = widthPx * PIXEL_RATIO
  canvas.height = MESH_LABEL.heightPx * PIXEL_RATIO
  const context = canvas.getContext('2d')
  if (!context) return null
  context.fillStyle = MESH_LABEL.background
  context.fillRect(0, 0, canvas.width, canvas.height)
  if (hasWell) {
    context.fillStyle = MESH_LABEL.wellBackground
    context.fillRect(0, 0, canvas.height, canvas.height)
  }
  return context.getImageData(0, 0, canvas.width, canvas.height)
}

function putImage(
  map: Map,
  imageId: string,
  image: ImageData | null,
  stretch: Partial<StyleImageMetadata> = {},
): void {
  if (map.hasImage(imageId)) map.removeImage(imageId)
  if (image) map.addImage(imageId, image, { pixelRatio: PIXEL_RATIO, ...stretch })
}

function putLabelImage(map: Map, imageId: string, textStartPx: number, hasWell: boolean): void {
  const textEndPx = textStartPx + LABEL_STRETCH_PX
  const textStart = textStartPx * PIXEL_RATIO
  const textEnd = textEndPx * PIXEL_RATIO
  const lineHeightPx = MESH_LABEL.fontSizePx * MESH_LABEL.lineHeightEm
  const lineTopPx = (MESH_LABEL.heightPx - lineHeightPx) / 2 + MESH_LABEL.nameDropPx
  putImage(map, imageId, drawLabel(textEndPx + MESH_LABEL.endPaddingPx, hasWell), {
    stretchX: [[textStart, textEnd]],
    content: [
      textStart,
      lineTopPx * PIXEL_RATIO,
      textEnd,
      (lineTopPx + lineHeightPx) * PIXEL_RATIO,
    ],
  })
}

/** Give the map every node and packet image in `palette`, in place of any it has. */
export function putMeshImages(map: Map, palette: MeshPalette): void {
  for (const role of Object.keys(MESH_NODE_SYMBOLS) as MeshNodeRole[]) {
    const { path } = MESH_NODE_SYMBOLS[role]
    putImage(map, nodeImageId(role), drawNode(path, palette.nodes[role]))
    putImage(map, nodeImageId(role, true), drawNode(path, palette.ownNode))
  }
  for (const [kind, { path }] of Object.entries(MESH_PACKET_SYMBOLS)) {
    const fill = palette.packets[kind as MeshPacketKind]
    const image = drawPacket(path, fill, palette.outline)
    putImage(map, packetImageId(kind as MeshPacketKind), image)
  }
  putLabelImage(map, LABEL_IMAGE_ID, MESH_LABEL.heightPx + MESH_LABEL.namePaddingPx, true)
  putLabelImage(map, BARE_LABEL_IMAGE_ID, MESH_LABEL.startPaddingPx, false)
}
