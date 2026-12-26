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

/** The node colours for every map but the one-colour one. Repeaters, which carry the mesh, take the theme's accent. */
function nodesWith(themeAccent: string): MeshPalette['nodes'] {
  return {
    repeater: themeAccent,
    companion: '#00aaff',
    room: '#ff9f43',
    sensor: '#ff7ad9',
    none: '#8d949e',
  }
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
    nodes: nodesWith(LIME),
    ownNode: '#ffffff',
    outline: '#0b0c0e',
    link: '#8fb8d8',
    packets: packetsOnDark(LIME),
  },
  mint: {
    ground: '#414248',
    nodes: nodesWith(SAGE),
    ownNode: '#ffffff',
    outline: '#16181b',
    link: '#a9bccb',
    packets: packetsOnDark(SAGE),
  },
  bright: {
    ground: '#f2efe9',
    nodes: nodesWith(LIME),
    ownNode: '#ffffff',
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
    // One colour, so only the operator's own differ, by being brighter.
    nodes: {
      repeater: NIGHT_NODE,
      companion: NIGHT_NODE,
      room: NIGHT_NODE,
      sensor: NIGHT_NODE,
      none: NIGHT_NODE,
    },
    ownNode: '#ffffff',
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
