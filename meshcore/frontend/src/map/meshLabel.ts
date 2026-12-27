/** What a node's label on the map shows. */
export interface MeshLabelFields {
  /** The symbol of the node's role, at the label's start. */
  symbol: boolean
  name: boolean
  role: boolean
  /** How long ago the node was last active. */
  heard: boolean
  /** The start of its public key. */
  key: boolean
  position: boolean
}

export const DEFAULT_MESH_LABEL_FIELDS: Readonly<MeshLabelFields> = {
  symbol: true,
  name: true,
  role: false,
  heard: false,
  key: false,
  position: false,
}

/**
 * The look of a node's name on the map: a flat pill with the node's dot at its
 * start. Smaller than Sentinel's other map labels, as there are often
 * many nodes close together. Its colour is the palette's `labelGround`.
 */
export const MESH_LABEL = {
  /** The pill's height, and the side of the square at its start that the dot is in. */
  heightPx: 20,
  textColor: '#ffffff',
  /** What a value is, written small before it. */
  captionColor: 'rgba(255, 255, 255, 0.55)',
  fontSizePx: 13,
  valueFontSizePx: 11,
  captionFontSizePx: 10,
  letterSpacingEm: 0.03,
  /** MapLibre's own default, needed to centre the name on the pill. */
  lineHeightEm: 1.2,
  /** How far to lower the name (raise it, below 0) to centre its capitals on the pill. */
  nameDropPx: -0.5,
  /** Before the name on a label without a dot. */
  startPaddingPx: 8,
  /** After the name. */
  endPaddingPx: 8,
} as const
