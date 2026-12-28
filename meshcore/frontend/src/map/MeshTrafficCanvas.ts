import type { Map as MapLibreMap } from 'maplibre-gl'
import type { MeshPalette } from './meshPalette'
import type { MeshPosition } from './meshPositions'
import type { MeshPacketKind } from './meshSymbols'
import type { PacketFrame } from './packetAnimation'
import type { TransmissionRing } from './transmissionRing'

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
      this.rings.length === 0 && this.frames.every(({ trails }) => trails.length === 0)
    if (isEmpty && this.isBlank) return
    this.clear(context)
    this.isBlank = isEmpty
    for (const ring of this.rings) this.drawRing(context, ring, palette)
    for (const frame of this.frames) this.drawTrails(context, frame, palette)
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

  /** How many times round the world the copy of a place nearest the map's centre is. */
  private turnsTo([longitude]: MeshPosition): number {
    return Math.round((this.map.getCenter().lng - longitude) / 360)
  }

  private pixelOf([longitude, latitude]: MeshPosition, turns: number): { x: number; y: number } {
    return this.map.project([longitude + turns * 360, latitude])
  }
}
