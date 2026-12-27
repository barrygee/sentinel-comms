import type { FilterSpecification, LayerSpecification, Map, MapLayerMouseEvent } from 'maplibre-gl'
import type { MeshNode } from '../api/meshTypes'
import { DEFAULT_MESH_LABEL_FIELDS, MESH_LABEL, type MeshLabelFields } from './meshLabel'
import { MESH_LAYER } from './meshLayerIds'
import { MeshMapLayer } from './meshMapLayer'
import { nodePosition, type MeshPosition } from './meshPositions'
import { MESH_NODE_SYMBOLS } from './meshSymbols'
import {
  BARE_LABEL_IMAGE_ID,
  LABEL_IMAGE_ID,
  nodeImageId,
  OWN_LABEL_IMAGE_ID,
} from './meshSymbolImages'
import { groupByCell } from './nodeGroups'
import type { MeshPalette } from './meshPalette'
import { ageLabel } from '../log/packetText'

/** The zoom from which labels show every value wanted; further out there is room for the name only. */
const DETAILS_MIN_ZOOM = 9
/** The zoom from which every node is drawn by itself, however close to another: one past the repeaters'. */
const ALL_NODES_MIN_ZOOM = 11
/** A count's filled middle, and the ring round it (px). */
const GROUP_RADIUS_PX = 10
const GROUP_RING_PX = 6
/** The square whose nodes are counted together, so that counts sit clear of each other. */
const COUNT_CELL_PX = 1.5 * 2 * (GROUP_RADIUS_PX + GROUP_RING_PX)
/** Keeps names off a count's circle, which is wider than its digits (px). */
const COUNT_CLEARANCE_PX = 10
/** The highest count written out: a longer one wouldn't fit. */
const MAX_WRITTEN_COUNT = 99
/** How much closer clicking a group goes. */
const GROUP_CLICK_ZOOM_STEP = 2
const GROUP_CLICK_DURATION_MS = 300
const INACTIVE_OPACITY = 0.45
/** Enough of a key to tell nodes apart, for one that gives no name. */
const SHORT_KEY_DIGITS = 8

/** What a click acts on: a group, or a node by its dot or its label. */
const CLICKABLE_LAYERS: string[] = [
  MESH_LAYER.nodeGroups,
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

/** A node on the map. */
interface NodeFeature extends GeoJSON.Feature<GeoJSON.Point> {
  properties: Record<string, unknown> & { isOwn: boolean }
}

/**
 * Every node with a known position, by role, faded when not heard from lately. Those close
 * together are one count until the map is near enough, as repeaters are; the operator's own
 * radios never are, nor is the node the operator chose.
 */
export class MeshNodesLayer extends MeshMapLayer {
  // The names have a source of their own: a tile waits for its labels' glyphs, and the symbols shouldn't.
  protected readonly sourceIds = [MESH_LAYER.nodeGroups, MESH_LAYER.nodes, MESH_LAYER.nodeNames]

  private nodeFeatures: NodeFeature[] = []
  private groupedAtZoom: number | null = null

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
    map.on('moveend', this.onMoveEnd)
    map.on('click', CLICKABLE_LAYERS, this.onClick)
    map.on('mouseenter', CLICKABLE_LAYERS, this.onClickableEnter)
    map.on('mouseleave', CLICKABLE_LAYERS, this.onClickableLeave)
  }

  detach(): void {
    this.map.off('mousemove', MESH_LAYER.nodes, this.onHover)
    this.map.off('mouseleave', MESH_LAYER.nodes, this.onLeave)
    this.map.off('moveend', this.onMoveEnd)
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
    const features: NodeFeature[] = []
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
    this.nodeFeatures = features
    this.drawFeatures()
  }

  /** Draw the nodes, each by itself or in a group, as they fall at the map's zoom. */
  private drawFeatures(): void {
    const zoom = this.map.getZoom()
    this.groupedAtZoom = zoom
    const others = this.nodeFeatures.filter(({ properties }) => !properties.isOwn)
    const groups =
      zoom >= ALL_NODES_MIN_ZOOM
        ? []
        : groupByCell(
            others,
            ({ geometry }) => geometry.coordinates as MeshPosition,
            zoom,
            COUNT_CELL_PX,
          ).filter(({ members }) => members.length > 1)
    const grouped = new Set(groups.flatMap(({ members }) => members))
    const features = this.nodeFeatures.map((feature) => ({
      ...feature,
      properties: { ...feature.properties, grouped: grouped.has(feature) },
    }))
    this.setFeatures(MESH_LAYER.nodes, features)
    this.setFeatures(MESH_LAYER.nodeNames, features)
    this.setFeatures(
      MESH_LAYER.nodeGroups,
      groups.map(({ members: { length }, centre }) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: centre },
        properties: {
          count: length > MAX_WRITTEN_COUNT ? `${MAX_WRITTEN_COUNT}+` : String(length),
        },
      })),
    )
  }

  protected buildLayers(palette: MeshPalette): LayerSpecification[] {
    const symbols = {
      id: MESH_LAYER.nodes,
      type: 'symbol',
      source: MESH_LAYER.nodes,
      filter: this.drawnApartFilter,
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
    const [names, ...alwaysNamed] = this.buildLabelLayers(coversSymbol)
    // MapLibre places the topmost layer first, so over the names the counts keep their places.
    const labels = [...(names ? [names] : []), ...this.buildGroupLayers(palette), ...alwaysNamed]
    const layers = coversSymbol ? [symbols, ...labels] : [...labels, symbols]
    return layers as LayerSpecification[]
  }

  private buildGroupLayers({ group }: MeshPalette): object[] {
    return [
      {
        id: MESH_LAYER.nodeGroups,
        type: 'circle',
        source: MESH_LAYER.nodeGroups,
        paint: {
          'circle-radius': GROUP_RADIUS_PX,
          'circle-color': group.fill,
          'circle-stroke-width': GROUP_RING_PX,
          'circle-stroke-color': group.ring,
        },
      },
      {
        id: MESH_LAYER.nodeGroupCounts,
        type: 'symbol',
        source: MESH_LAYER.nodeGroups,
        layout: {
          'text-field': ['get', 'count'],
          'text-font': [this.labelFonts.latin],
          'text-size': ['case', ['>', ['length', ['get', 'count']], 2], 10, 13],
          'text-allow-overlap': true,
          'text-padding': COUNT_CLEARANCE_PX,
        },
        paint: { 'text-color': group.text },
      },
    ]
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
        // Without a name there is nothing short to show further out.
        minzoom: this.labelFields.name ? 0 : DETAILS_MIN_ZOOM,
        filter: ['!', ['get', 'grouped']],
        layout: {
          ...layout,
          'text-field': this.labelFields.name
            ? [
                'step',
                ['zoom'],
                ['format', ...text.slice(0, 2)],
                DETAILS_MIN_ZOOM,
                ['format', ...text],
              ]
            : layout['text-field'],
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

  /** The nodes with a dot of their own: those in no group, and the chosen one. */
  private get drawnApartFilter(): FilterSpecification {
    return ['any', ['!', ['get', 'grouped']], ['==', ['get', 'publicKey'], this.chosenKey]]
  }

  private hoveredKey: string | null = null
  private chosenKey: string | null = null

  /** Draw and label this node at any zoom, grouped or not, in place of the one before. */
  setChosen(publicKey: string | null): void {
    this.chosenKey = publicKey
    if (this.map.getLayer(MESH_LAYER.nodes)) {
      this.map.setFilter(MESH_LAYER.nodes, this.drawnApartFilter)
    }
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

  /** Groups are fixed to the ground, so only a new zoom changes them. */
  private readonly onMoveEnd = (): void => {
    if (this.map.getZoom() !== this.groupedAtZoom) this.drawFeatures()
  }

  /** Only what is on top counts, where a node and a group overlap. */
  private readonly onClick = ({ features }: MapLayerMouseEvent): void => {
    const clicked = features?.[0]
    if (!clicked) return
    if (clicked.source === MESH_LAYER.nodeGroups) this.zoomToGroup(clicked)
    else this.onNodeClick(clicked.properties.publicKey as string)
  }

  private zoomToGroup(group: GeoJSON.Feature): void {
    this.map.easeTo({
      center: (group.geometry as GeoJSON.Point).coordinates as MeshPosition,
      zoom: Math.max(this.map.getZoom() + GROUP_CLICK_ZOOM_STEP, DETAILS_MIN_ZOOM),
      duration: GROUP_CLICK_DURATION_MS,
    })
  }

  private readonly onClickableEnter = (): void => {
    this.map.getCanvas().style.cursor = 'pointer'
  }

  private readonly onClickableLeave = (): void => {
    this.map.getCanvas().style.cursor = ''
  }
}
