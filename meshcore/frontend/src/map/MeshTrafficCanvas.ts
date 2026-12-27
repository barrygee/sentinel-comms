import type { Map as MapLibreMap } from 'maplibre-gl'
import type { MeshPalette } from './meshPalette'
import type { MeshPosition } from './meshPositions'
import { MESH_PACKET_SYMBOLS, MESH_SHAPE_SIZE, type MeshPacketKind } from './meshSymbols'
import type { PacketFrame } from './packetAnimation'
import type { TransmissionRing } from './transmissionRing'

const PACKET_SIZE_PX = 14
const PACKET_OUTLINE_WIDTH_PX = 1.5
const TRAIL_WIDTH_PX = 2
const UNCERTAIN_TRAIL_WIDTH_PX = 1.5
const UNCERTAIN_TRAIL_DASH_PX = [4.5, 6]
const GLOW_WIDTH_PX = 6
/** How strong a trail's glow is beside the trail itself. */
const GLOW_STRENGTH = 0.2

/** One packet at one moment, and what kind it is. */
export interface DrawnFrame extends PacketFrame {
  kind: MeshPacketKind
}

/** A ring round the operator's own radio, and the kind of packet it sent. */
export interface DrawnRing extends TransmissionRing {
  kind: MeshPacketKind
}

/**
 * The moving packets' own canvas, over the map's. MapLibre prepares its sources in a worker
 * shared with the basemap and every label, so a source that changes each frame arrives late
 * and unevenly on a busy mesh. This is drawn at once, at the screen's own frame rate.
 */
export class MeshTrafficCanvas {
  private readonly canvas = document.createElement('canvas')
  private readonly context = this.canvas.getContext('2d')
  private readonly shapes = new Map<MeshPacketKind, Path2D>()
  private frames: readonly DrawnFrame[] = []
  private rings: readonly DrawnRing[] = []
  private palette: MeshPalette | null = null
  private isBlank = true

  constructor(private readonly map: MapLibreMap) {
    this.canvas.setAttribute('aria-hidden', 'true')
    // Clicks and drags are the map's.
    this.canvas.style.cssText =
      'position:absolute;top:0;left:0;width:100%;height:100%;pointer-events:none'
    // Straight after the map's own canvas, and so under any marker.
    map.getCanvas().after(this.canvas)
    map.on('render', this.redraw)
  }

  /** Draw `frames` and `rings` in place of those before. */
  draw(frames: readonly DrawnFrame[], rings: readonly DrawnRing[], palette: MeshPalette): void {
    this.frames = frames
    this.rings = rings
    this.palette = palette
    this.redraw()
  }

  remove(): void {
    this.map.off('render', this.redraw)
    this.canvas.remove()
  }

  /** Also run as the map draws itself, so that packets stay in place while it moves. */
  private readonly redraw = (): void => {
    const { context, palette } = this
    if (!context || !palette) return
    const isEmpty =
      this.rings.length === 0 &&
      this.frames.every(({ trails, packetAt }) => trails.length === 0 && packetAt === null)
    if (isEmpty && this.isBlank) return
    this.clear(context)
    this.isBlank = isEmpty
    for (const ring of this.rings) this.drawRing(context, ring, palette)
    for (const frame of this.frames) this.drawTrails(context, frame, palette)
    for (const frame of this.frames) this.drawPacket(context, frame, palette)
  }

  /** Empty the canvas, at the map's size and the screen's density, to be drawn on in CSS pixels. */
  private clear(context: CanvasRenderingContext2D): void {
    const { clientWidth, clientHeight } = this.map.getContainer()
    const density = devicePixelRatio
    const width = Math.round(clientWidth * density)
    const height = Math.round(clientHeight * density)
    if (this.canvas.width !== width) this.canvas.width = width
    if (this.canvas.height !== height) this.canvas.height = height
    context.setTransform(density, 0, 0, density, 0, 0)
    context.clearRect(0, 0, clientWidth, clientHeight)
  }

  private drawRing(
    context: CanvasRenderingContext2D,
    { kind, at, radiusPx, opacity }: DrawnRing,
    palette: MeshPalette,
  ): void {
    const { x, y } = this.pixelOf(at, this.turnsTo(at))
    context.beginPath()
    context.arc(x, y, radiusPx, 0, 2 * Math.PI)
    context.strokeStyle = palette.packets[kind]
    context.globalAlpha = opacity
    context.lineWidth = TRAIL_WIDTH_PX
    context.stroke()
    context.globalAlpha = 1
  }

  private drawTrails(
    context: CanvasRenderingContext2D,
    { kind, trails }: DrawnFrame,
    palette: MeshPalette,
  ): void {
    context.strokeStyle = palette.packets[kind]
    for (const { from, to, certain, opacity } of trails) {
      const turns = this.turnsTo(from)
      const start = this.pixelOf(from, turns)
      const end = this.pixelOf(to, turns)
      context.beginPath()
      context.moveTo(start.x, start.y)
      context.lineTo(end.x, end.y)
      context.lineCap = 'round'
      context.globalAlpha = opacity * GLOW_STRENGTH
      context.lineWidth = GLOW_WIDTH_PX
      context.stroke()
      context.globalAlpha = opacity
      context.lineWidth = certain ? TRAIL_WIDTH_PX : UNCERTAIN_TRAIL_WIDTH_PX
      if (!certain) {
        context.lineCap = 'butt'
        context.setLineDash(UNCERTAIN_TRAIL_DASH_PX)
      }
      context.stroke()
      context.setLineDash([])
    }
    context.globalAlpha = 1
  }

  /** The packet's symbol, outlined to lift it off the map. */
  private drawPacket(
    context: CanvasRenderingContext2D,
    { kind, packetAt }: DrawnFrame,
    palette: MeshPalette,
  ): void {
    if (!packetAt) return
    const { x, y } = this.pixelOf(packetAt, this.turnsTo(packetAt))
    const scale = PACKET_SIZE_PX / MESH_SHAPE_SIZE
    const shape = this.shapeOf(kind)
    context.save()
    context.translate(x - PACKET_SIZE_PX / 2, y - PACKET_SIZE_PX / 2)
    context.scale(scale, scale)
    context.lineJoin = 'round'
    context.strokeStyle = palette.outline
    // Half of the stroke is under the fill.
    context.lineWidth = (2 * PACKET_OUTLINE_WIDTH_PX) / scale
    context.stroke(shape)
    context.fillStyle = palette.packets[kind]
    context.fill(shape)
    context.restore()
  }

  private shapeOf(kind: MeshPacketKind): Path2D {
    const known = this.shapes.get(kind)
    if (known) return known
    const shape = new Path2D(MESH_PACKET_SYMBOLS[kind].path)
    this.shapes.set(kind, shape)
    return shape
  }

  /** How many times round the world the copy of a place nearest the map's centre is. */
  private turnsTo([longitude]: MeshPosition): number {
    return Math.round((this.map.getCenter().lng - longitude) / 360)
  }

  private pixelOf([longitude, latitude]: MeshPosition, turns: number): { x: number; y: number } {
    return this.map.project([longitude + turns * 360, latitude])
  }
}
