import type { FilterSpecification, LayerSpecification, Map, MapLayerMouseEvent } from 'maplibre-gl'
import type { MeshNode } from '../api/meshTypes'
import { DEFAULT_MESH_LABEL_FIELDS, MESH_LABEL, type MeshLabelFields } from './meshLabel'
import { MESH_LAYER } from './meshLayerIds'
import { MeshMapLayer } from './meshMapLayer'
import { nodePosition } from './meshPositions'
import { MESH_NODE_SYMBOLS } from './meshSymbols'
import {
  BARE_LABEL_IMAGE_ID,
  LABEL_IMAGE_ID,
  nodeImageId,
  OWN_LABEL_IMAGE_ID,
} from './meshSymbolImages'
import type { MeshPalette } from './meshPalette'
import { ageLabel } from '../log/packetText'

/** The zoom from which nodes are labelled; further out there are only their dots. */
const LABELS_MIN_ZOOM = 9
const INACTIVE_OPACITY = 0.45
/** Enough of a key to tell nodes apart, for one that gives no name. */
const SHORT_KEY_DIGITS = 8

/** What a click acts on: a node, by its dot or its label. */
const CLICKABLE_LAYERS: string[] = [
  MESH_LAYER.nodes,
  MESH_LAYER.nodeNames,
  MESH_LAYER.hoveredNodeName,
  MESH_LAYER.bareNodeNames,
  MESH_LAYER.hoveredBareNodeName,
]

/** Emoji and the characters that join them. */
const EMOJI =
  /[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\u{FE0F}\u{200D}]/gu

/** Any character the Latin font lacks: its glyphs stop at U+00FF. */
const NOT_LATIN = /[^\u{20}-\u{FF}]/u

/**
 * A node's name as its label writes it, or the start of its key in capitals.
 * Without emoji: map text has one colour, so they would be solid blocks.
 */
function mapName({ name, publicKey }: MeshNode): string {
  const written = (name ?? '').replace(EMOJI, '').replace(/\s+/g, ' ').trim()
  return written || publicKey.slice(0, SHORT_KEY_DIGITS).toUpperCase()
}

/** A label's values that are written small, each after what it is. In the order they are shown. */
const CAPTIONED_FIELDS = [
  { field: 'role', caption: 'ROLE' },
  { field: 'heard', caption: 'HEARD' },
  { field: 'key', caption: 'KEY' },
  { field: 'position', caption: 'POS' },
] as const satisfies readonly { field: keyof MeshLabelFields; caption: string }[]

/**
 * MapLibre can't place a letter more than about 42 text sizes from its node, which cut the end
 * off a long label. Its text is laid out at twice its size, then drawn at half that, to reach
 * twice as far.
 */
const LAYOUT_SCALE = 2

/** Between a label and one moved a row to make room for it. MapLibre pads what it places by 2 px a side. */
const LABEL_ROW_GAP_PX = 4
/** MapLibre's own margin round text it places. */
const TEXT_PADDING_PX = 2
/** How far MapLibre moves text anchored by its top or bottom back towards the node, unasked. */
const ANCHOR_BASELINE_SHIFT_EM = 7 / 24

/** The fonts names are written in. The host's basemap style must serve their glyphs. */
export interface MeshLabelFonts {
  /** For names in Latin letters. */
  latin: string
  /** For the rest: one with every alphabet's. */
  other: string
}

/** Every node with a known position, by role, faded when not heard from lately. */
export class MeshNodesLayer extends MeshMapLayer {
  // The names have a source of their own: a tile waits for its labels' glyphs, and the symbols shouldn't.
  protected readonly sourceIds = [MESH_LAYER.nodes, MESH_LAYER.nodeNames]

  private labelFields: Readonly<MeshLabelFields> = DEFAULT_MESH_LABEL_FIELDS

  constructor(
    map: Map,
    private readonly labelFonts: MeshLabelFonts,
    /** Hears the public key of a node the operator clicks. */
    private readonly onNodeClick: (publicKey: string) => void,
  ) {
    super(map)
    map.on('mousemove', MESH_LAYER.nodes, this.onHover)
    map.on('mouseleave', MESH_LAYER.nodes, this.onLeave)
    map.on('click', CLICKABLE_LAYERS, this.onClick)
    map.on('mouseenter', CLICKABLE_LAYERS, this.onClickableEnter)
    map.on('mouseleave', CLICKABLE_LAYERS, this.onClickableLeave)
  }

  detach(): void {
    this.map.off('mousemove', MESH_LAYER.nodes, this.onHover)
    this.map.off('mouseleave', MESH_LAYER.nodes, this.onLeave)
    this.map.off('click', CLICKABLE_LAYERS, this.onClick)
    this.map.off('mouseenter', CLICKABLE_LAYERS, this.onClickableEnter)
    this.map.off('mouseleave', CLICKABLE_LAYERS, this.onClickableLeave)
  }

  /** Choose what the labels show, from the next `draw` on. */
  setLabelFields(fields: Readonly<MeshLabelFields>): void {
    this.labelFields = fields
  }

  /**
   * Draw `nodes` as of `now`; one last active before `activeSince` is faded (both Unix ms).
   * Those in `ownKeys` are the operator's own radios.
   */
  setNodes(
    nodes: Iterable<MeshNode>,
    activeSince: number,
    now: number,
    ownKeys: ReadonlySet<string> = new Set(),
  ): void {
    const features: GeoJSON.Feature[] = []
    for (const node of nodes) {
      const position = nodePosition(node)
      if (!position) continue
      const name = mapName(node)
      const isOwn = ownKeys.has(node.publicKey)
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: position },
        properties: {
          publicKey: node.publicKey,
          isOwn,
          name,
          isLatin: !NOT_LATIN.test(name),
          role: MESH_NODE_SYMBOLS[node.role].label.toUpperCase(),
          heard: ageLabel(now - node.lastActiveAt).toUpperCase(),
          key: node.publicKey.slice(0, SHORT_KEY_DIGITS).toUpperCase(),
          position: `${position[1].toFixed(4)}, ${position[0].toFixed(4)}`,
          image: nodeImageId(node.role, isOwn),
          opacity: node.lastActiveAt >= activeSince ? 1 : INACTIVE_OPACITY,
          // The operator's own stay on top where symbols overlap, then repeaters, which carry the mesh.
          order: isOwn ? 2 : node.role === 'repeater' ? 1 : 0,
        },
      })
    }
    this.setFeatures(MESH_LAYER.nodes, features)
    this.setFeatures(MESH_LAYER.nodeNames, features)
  }

  protected buildLayers(palette: MeshPalette): LayerSpecification[] {
    const symbols = {
      id: MESH_LAYER.nodes,
      type: 'symbol',
      source: MESH_LAYER.nodes,
      layout: {
        'icon-image': ['get', 'image'],
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
        'symbol-sort-key': ['get', 'order'],
      },
      paint: { 'icon-opacity': ['get', 'opacity'] },
    }
    // Under the symbols, so no node is hidden by another's label; but a label without a
    // symbol, or with its own, goes over them, to cover the one it stands for.
    const coversSymbol = !this.labelFields.symbol || palette.labelDots !== null
    const labels = this.buildLabelLayers(coversSymbol)
    const layers = coversSymbol ? [symbols, ...labels] : [...labels, symbols]
    return layers as LayerSpecification[]
  }

  /** The labels' text: the name, then each value wanted after its caption. */
  private labelText(): unknown[] {
    const small = (sizePx: number) => ({
      'font-scale': sizePx / (MESH_LABEL.fontSizePx * LAYOUT_SCALE),
      // Never the name's: these are always in Latin letters.
      'text-font': ['literal', [this.labelFonts.latin]],
    })
    const parts: unknown[][] = this.labelFields.name
      ? [[['get', 'name'], { 'font-scale': 1 / LAYOUT_SCALE }]]
      : []
    for (const { field, caption } of CAPTIONED_FIELDS) {
      if (!this.labelFields[field]) continue
      const gap = parts.length > 0 ? '   ' : ''
      parts.push(
        [
          `${gap}${caption} `,
          {
            ...small(MESH_LABEL.captionFontSizePx),
            'text-color': MESH_LABEL.captionColor,
          },
        ],
        [['get', field], small(MESH_LABEL.valueFontSizePx)],
      )
    }
    return parts.flat()
  }

  private buildLabelLayers(coversSymbol: boolean): object[] {
    const text = this.labelText()
    // A symbol by itself needs no label: it is on the map already.
    if (text.length === 0) return []
    const hasSymbol = this.labelFields.symbol
    const textStartPx = hasSymbol ? MESH_LABEL.heightPx : MESH_LABEL.startPaddingPx
    const layoutSizePx = MESH_LABEL.fontSizePx * LAYOUT_SCALE
    // In text sizes, as MapLibre wants them.
    const textOffsetX = (textStartPx - MESH_LABEL.heightPx / 2) / layoutSizePx
    const textOffsetY = MESH_LABEL.nameDropPx / layoutSizePx
    // A row up or down, less the half line the anchor's change moves the text by itself.
    const halfLinePx = (MESH_LABEL.fontSizePx * MESH_LABEL.lineHeightEm) / 2 + TEXT_PADDING_PX
    const rowPx = MESH_LABEL.heightPx + LABEL_ROW_GAP_PX
    const rowShift = (rowPx - halfLinePx) / layoutSizePx + ANCHOR_BASELINE_SHIFT_EM
    const layout = {
      'text-field': ['format', ...text],
      'text-font': [
        'case',
        ['get', 'isLatin'],
        ['literal', [this.labelFonts.latin]],
        ['literal', [this.labelFonts.other]],
      ],
      'text-size': layoutSizePx,
      'text-letter-spacing': MESH_LABEL.letterSpacingEm / LAYOUT_SCALE,
      'text-line-height': MESH_LABEL.lineHeightEm,
      // On one line, however long.
      'text-max-width': 1000,
      // The label's first square, where the dot is if it has one, is centred on the node.
      'text-anchor': 'left',
      'text-offset': [textOffsetX, textOffsetY],
      'icon-image': hasSymbol
        ? ['case', ['get', 'isOwn'], OWN_LABEL_IMAGE_ID, LABEL_IMAGE_ID]
        : BARE_LABEL_IMAGE_ID,
      'icon-text-fit': 'both',
    }
    const paint = { 'text-color': MESH_LABEL.textColor }
    return [
      {
        id: hasSymbol ? MESH_LAYER.nodeNames : MESH_LAYER.bareNodeNames,
        type: 'symbol',
        source: MESH_LAYER.nodeNames,
        minzoom: LABELS_MIN_ZOOM,
        layout: {
          ...layout,
          'symbol-sort-key': ['-', ['get', 'order']],
        },
        paint: {
          ...paint,
          'text-opacity': ['get', 'opacity'],
          // Over a symbol the pill stays solid, or that would show through.
          'icon-opacity': coversSymbol ? 1 : ['get', 'opacity'],
        },
      },
      {
        id: this.alwaysNamedLayerId,
        type: 'symbol',
        source: MESH_LAYER.nodeNames,
        filter: this.alwaysNamedFilter,
        layout: {
          ...layout,
          'text-allow-overlap': true,
          'icon-allow-overlap': true,
          // Where another label has its place, one goes a row above or below its symbol instead:
          // MapLibre draws every label's text over every pill, so two in one place would mix.
          'text-variable-anchor-offset': [
            'left',
            [textOffsetX, textOffsetY],
            'bottom-left',
            [textOffsetX, textOffsetY - rowShift],
            'top-left',
            [textOffsetX, textOffsetY + rowShift],
          ],
        },
        paint,
      },
    ]
  }

  private get alwaysNamedLayerId(): string {
    return this.labelFields.symbol ? MESH_LAYER.hoveredNodeName : MESH_LAYER.hoveredBareNodeName
  }

  /** The nodes labelled at any zoom: the chosen one, and the one under the pointer. */
  private get alwaysNamedFilter(): FilterSpecification {
    const publicKeys = [this.chosenKey, this.hoveredKey].filter((key) => key !== null)
    return ['in', ['get', 'publicKey'], ['literal', publicKeys]]
  }

  private hoveredKey: string | null = null
  private chosenKey: string | null = null

  /** Label this node at any zoom, in place of the one before. */
  setChosen(publicKey: string | null): void {
    this.chosenKey = publicKey
    this.applyAlwaysNamed()
  }

  private nameHovered(publicKey: string | null): void {
    if (publicKey === this.hoveredKey) return
    this.hoveredKey = publicKey
    this.applyAlwaysNamed()
  }

  private applyAlwaysNamed(): void {
    if (this.map.getLayer(this.alwaysNamedLayerId)) {
      this.map.setFilter(this.alwaysNamedLayerId, this.alwaysNamedFilter)
    }
  }

  private readonly onHover = (event: MapLayerMouseEvent): void => {
    this.nameHovered((event.features?.[0]?.properties.publicKey as string | undefined) ?? null)
  }

  private readonly onLeave = (): void => this.nameHovered(null)

  private readonly onClick = ({ features }: MapLayerMouseEvent): void => {
    const clicked = features?.[0]
    if (clicked) this.onNodeClick(clicked.properties.publicKey as string)
  }

  private readonly onClickableEnter = (): void => {
    this.map.getCanvas().style.cursor = 'pointer'
  }

  private readonly onClickableLeave = (): void => {
    this.map.getCanvas().style.cursor = ''
  }
}
