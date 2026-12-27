import type { Map, StyleImageMetadata } from 'maplibre-gl'
import { MESH_NODE_SYMBOLS, MESH_SHAPE_SIZE } from './meshSymbols'
import { MESH_LABEL } from './meshLabel'
import type { MeshPalette } from './meshPalette'
import type { MeshNodeRole } from '../api/meshTypes'

/** Drawn at twice its size on the map, so it stays sharp on a high-density screen. */
const PIXEL_RATIO = 2
/** Makes the dot 7 px across, as map-kit's `SiteMarkers` draws AIR's airports. */
const NODE_SIZE_PX = 14
/** The clear square round a node's dot: a larger target than the dot. */
const NODE_TARGET_PX = 26

/** The width of the part of a label's image that is stretched to its text's width. */
const LABEL_STRETCH_PX = 2

/** The map image a node of `role` is drawn with, or one of the operator's own radios. */
export function nodeImageId(role: MeshNodeRole, isOwn = false): string {
  return `mesh-${isOwn ? 'own-' : ''}node-${role}`
}

/** The map image behind a node's name: MapLibre stretches it to the name's width. */
export const LABEL_IMAGE_ID = 'mesh-label'
/** The same for one of the operator's own radios. */
export const OWN_LABEL_IMAGE_ID = 'mesh-own-label'
/** The same for a label without a symbol. */
export const BARE_LABEL_IMAGE_ID = 'mesh-bare-label'

/** A node's dot, in the middle of a clear square. */
function drawNode(path: string, fill: string): ImageData | null {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = NODE_TARGET_PX * PIXEL_RATIO
  const context = canvas.getContext('2d')
  if (!context) return null
  fillDot(context, path, fill, NODE_TARGET_PX)
  return context.getImageData(0, 0, canvas.width, canvas.height)
}

/** Fill a node's dot in the middle of the image's first square, `squarePx` wide. */
function fillDot(
  context: CanvasRenderingContext2D,
  path: string,
  fill: string,
  squarePx: number,
): void {
  const marginPx = (squarePx - NODE_SIZE_PX) / 2
  const scale = (NODE_SIZE_PX * PIXEL_RATIO) / MESH_SHAPE_SIZE
  context.translate(marginPx * PIXEL_RATIO, marginPx * PIXEL_RATIO)
  context.scale(scale, scale)
  context.fillStyle = fill
  context.fill(new Path2D(path))
}

/** How a label's pill is drawn. */
interface LabelLook {
  ground: string
  /** The dot at its start, or null where there is none or the map's own shows. */
  dotColour: string | null
}

/** The pill, `widthPx` wide. */
function drawLabel(widthPx: number, { ground, dotColour }: LabelLook): ImageData | null {
  const canvas = document.createElement('canvas')
  canvas.width = widthPx * PIXEL_RATIO
  canvas.height = MESH_LABEL.heightPx * PIXEL_RATIO
  const context = canvas.getContext('2d')
  if (!context) return null
  context.fillStyle = ground
  context.fillRect(0, 0, canvas.width, canvas.height)
  if (dotColour) fillDot(context, MESH_NODE_SYMBOLS.none.path, dotColour, MESH_LABEL.heightPx)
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

function putLabelImage(map: Map, imageId: string, textStartPx: number, look: LabelLook): void {
  const textEndPx = textStartPx + LABEL_STRETCH_PX
  const textStart = textStartPx * PIXEL_RATIO
  const textEnd = textEndPx * PIXEL_RATIO
  const lineHeightPx = MESH_LABEL.fontSizePx * MESH_LABEL.lineHeightEm
  const lineTopPx = (MESH_LABEL.heightPx - lineHeightPx) / 2 + MESH_LABEL.nameDropPx
  putImage(map, imageId, drawLabel(textEndPx + MESH_LABEL.endPaddingPx, look), {
    stretchX: [[textStart, textEnd]],
    content: [
      textStart,
      lineTopPx * PIXEL_RATIO,
      textEnd,
      (lineTopPx + lineHeightPx) * PIXEL_RATIO,
    ],
  })
}

/** Give the map every node and label image in `palette`, in place of any it has. */
export function putMeshImages(map: Map, palette: MeshPalette): void {
  for (const role of Object.keys(MESH_NODE_SYMBOLS) as MeshNodeRole[]) {
    const { path } = MESH_NODE_SYMBOLS[role]
    putImage(map, nodeImageId(role), drawNode(path, palette.nodes[role]))
    putImage(map, nodeImageId(role, true), drawNode(path, palette.ownNode))
  }
  const { labelDots, labelGround: ground } = palette
  putLabelImage(map, LABEL_IMAGE_ID, MESH_LABEL.heightPx, {
    ground,
    dotColour: labelDots?.node ?? null,
  })
  putLabelImage(map, OWN_LABEL_IMAGE_ID, MESH_LABEL.heightPx, {
    ground,
    dotColour: labelDots?.own ?? null,
  })
  putLabelImage(map, BARE_LABEL_IMAGE_ID, MESH_LABEL.startPaddingPx, { ground, dotColour: null })
}
