import type { MeshNodeRole } from '../api/meshTypes'
import type { MeshPacketKind } from './meshSymbols'

/**
 * The basemap the mesh is drawn on: dark, bright, `mint` for a grey one with sage
 * green controls, or `night` for a map shown in a single colour, where packets
 * differ by shape only.
 */
export type MeshGround = 'dark' | 'bright' | 'mint' | 'night'

/** The colours the mesh is drawn in. MapLibre can't read CSS variables, so they live here. */
export interface MeshPalette {
  /** The basemap's own land colour, for the legend to show the symbols on. */
  ground: string
  /** A node's dot, by its role. */
  nodes: Readonly<Record<MeshNodeRole, string>>
  /** The operator's own radios. */
  ownNode: string
  /** What nodes' names are written on: dark in every theme. */
  labelGround: string
  /**
   * The dots on nodes' labels, or null where the map's own can be
   * seen there. A label with a dot of its own covers the node's.
   */
  labelDots: { node: string; own: string } | null
  /** The outline that lifts a symbol off the map and the lines under it. */
  outline: string
  link: string
  packets: Readonly<Record<MeshPacketKind, string>>
}

/** The themes' accents. */
const LIME = '#c8ff00'
const SAGE = '#9dc2ab'
const NIGHT_INK = '#f2f2f2'
const NIGHT_NODE = '#a8a8a8'
const WHITE = '#ffffff'
const BLACK = '#000000'

/** The same colour for every node, whatever its role. */
function everyNode(colour: string): MeshPalette['nodes'] {
  return { repeater: colour, companion: colour, room: colour, sensor: colour, none: colour }
}

/** The packet colours for dark maps. A channel message takes the theme's own accent. */
function packetsOnDark(themeAccent: string): MeshPalette['packets'] {
  return {
    advert: '#4dd2ff',
    channel: themeAccent,
    direct: '#ff8ae0',
    request: '#ffa35c',
    delivery: '#bca6ff',
    trace: '#ff8080',
    other: '#dfe3e8',
  }
}

export const MESH_PALETTES: Readonly<Record<MeshGround, MeshPalette>> = {
  dark: {
    ground: '#1b1d20',
    labelGround: BLACK,
    nodes: everyNode(WHITE),
    ownNode: LIME,
    labelDots: null,
    outline: '#0b0c0e',
    link: '#8fb8d8',
    packets: packetsOnDark(LIME),
  },
  mint: {
    ground: '#414248',
    labelGround: '#151618',
    // Repeaters, which carry the mesh, take the theme's accent.
    nodes: {
      repeater: SAGE,
      companion: '#00aaff',
      room: '#ff9f43',
      sensor: '#ff7ad9',
      none: '#8d949e',
    },
    ownNode: WHITE,
    labelDots: null,
    outline: '#16181b',
    link: '#a9bccb',
    packets: packetsOnDark(SAGE),
  },
  bright: {
    ground: '#f2efe9',
    labelGround: BLACK,
    nodes: everyNode(BLACK),
    ownNode: '#7a5cff',
    labelDots: { node: WHITE, own: '#7a5cff' },
    outline: '#ffffff',
    link: '#2f5673',
    packets: {
      advert: '#005f8a',
      channel: '#4d7600',
      direct: '#a8107a',
      request: '#a83c00',
      delivery: '#5636c0',
      trace: '#b0102a',
      other: '#454c57',
    },
  },
  night: {
    ground: '#0a0a0a',
    labelGround: BLACK,
    // One colour, so only the operator's own differ, by being brighter.
    nodes: everyNode(NIGHT_NODE),
    ownNode: WHITE,
    labelDots: null,
    // Lit, as black vanishes into this map.
    outline: '#000000',
    link: '#a0a0a0',
    packets: {
      advert: NIGHT_INK,
      channel: NIGHT_INK,
      direct: NIGHT_INK,
      request: NIGHT_INK,
      delivery: NIGHT_INK,
      trace: NIGHT_INK,
      other: NIGHT_INK,
    },
  },
}

/**
 * A node's dot in the panel: as on the map, but white where that is black, as the panel is
 * dark in every theme.
 */
export function nodeColourOnPanel(ground: MeshGround, role: MeshNodeRole): string {
  const colour = MESH_PALETTES[ground].nodes[role]
  return colour === BLACK ? WHITE : colour
}

/** A packet's symbol in the panel: as on the map, but as on dark maps where the map is bright. */
export function packetColourOnPanel(ground: MeshGround, kind: MeshPacketKind): string {
  return MESH_PALETTES[ground === 'bright' ? 'dark' : ground].packets[kind]
}
