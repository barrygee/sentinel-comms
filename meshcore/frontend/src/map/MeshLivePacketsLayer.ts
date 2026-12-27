import type { Map as MapLibreMap } from 'maplibre-gl'
import type { MeshPacket, MeshPacketDetail, MeshPacketType } from '../api/meshTypes'
import type { ExpectedLeg } from './expectedLegs'
import type { MeshPalette } from './meshPalette'
import type { MeshPosition } from './meshPositions'
import { MeshTrafficCanvas, type DrawnFrame, type DrawnRing } from './MeshTrafficCanvas'
import { meshPacketKind } from './meshSymbols'
import {
  frameOf,
  LEG_DURATION_MS,
  routeLegs,
  type PacketAnimation,
  type RouteLeg,
} from './packetAnimation'
import { ringsOf, type TransmissionAnimation } from './transmissionRing'

/** Packets drawn at once; on a busier mesh the oldest makes way. */
const MAX_ANIMATIONS = 60
/** Packets whose drawn hops are remembered, for the later observers of the same packet. */
const MAX_REMEMBERED_PACKETS = 300

function legKey({ from, to }: RouteLeg): string {
  return `${from.join()}>${to.join()}`
}

/**
 * Packets moving along their routes as they are heard, each with a glowing trail
 * that fades behind it. The nodes it passes are left as they are.
 */
export class MeshLivePacketsLayer {
  private readonly canvas: MeshTrafficCanvas
  private isShown = true
  private animations: PacketAnimation[] = []
  private transmissions: TransmissionAnimation[] = []
  /** The hops already drawn for each recent packet, by hash. */
  private readonly drawnByHash = new Map<string, Set<string>>()
  private palette: MeshPalette | null = null
  private frameRequest: number | null = null
  private readonly reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')

  constructor(map: MapLibreMap) {
    this.canvas = new MeshTrafficCanvas(map)
  }

  /**
   * Draw one hearing of a packet. Observers of a flooded packet share the start
   * of its route, so only the hops not drawn for it yet are drawn.
   */
  play(packet: MeshPacket, uncertainHopsShown: boolean): void {
    // A hidden page draws no frames, so its packets would all set off together on return.
    if (!this.isShown || document.hidden) return
    const drawn = this.hopsDrawnFor(packet.hash)
    const legs = routeLegs(packet.hearing.route).filter(
      (leg) => (leg.certain || uncertainHopsShown) && !drawn.has(legKey(leg)),
    )
    if (legs.length === 0) return
    for (const leg of legs) drawn.add(legKey(leg))
    this.animate({ kind: meshPacketKind(packet.type), legs, startedAt: performance.now() })
  }

  /**
   * Draw a message leaving the operator's own radio, from where it is, and going
   * on along the hops it is expected to make.
   */
  showTransmission(
    type: MeshPacketType,
    from: MeshPosition,
    expectedLegs: readonly ExpectedLeg[],
  ): void {
    if (!this.isShown || document.hidden) return
    const kind = meshPacketKind(type)
    const startedAt = performance.now()
    this.transmissions.push({ kind, from, startedAt })
    for (const { step, leg } of expectedLegs) {
      this.animate({ kind, legs: [leg], startedAt, delayMs: this.delayBefore(step) })
    }
    this.requestFrame()
  }

  /**
   * Draw a packet again, along every route it was heard on at once. Uncertain
   * hops are always drawn: the operator asked for this packet's whole way.
   */
  replay({ type, hearings }: MeshPacketDetail): void {
    if (!this.isShown) return
    const kind = meshPacketKind(type)
    const startedAt = performance.now()
    const drawn = new Set<string>()
    for (const { route } of hearings) {
      const allLegs = routeLegs(route)
      // Observers share the start of a flooded packet's route: draw it once, and
      // set off along the rest when the packet gets there.
      const firstNew = allLegs.findIndex((leg) => !drawn.has(legKey(leg)))
      if (firstNew === -1) continue
      const legs = allLegs.slice(firstNew)
      for (const leg of legs) drawn.add(legKey(leg))
      this.animate({
        kind,
        legs,
        startedAt,
        delayMs: this.delayBefore(firstNew),
      })
    }
  }

  /** Draw in `palette` from the next frame on. Nothing is drawn before the first. */
  setPalette(palette: MeshPalette): void {
    this.palette = palette
  }

  setVisible(visible: boolean): void {
    this.isShown = visible
    if (!visible) this.stop()
  }

  /** Drop every packet being drawn. */
  stop(): void {
    if (this.frameRequest !== null) cancelAnimationFrame(this.frameRequest)
    this.frameRequest = null
    this.animations = []
    this.transmissions = []
    if (this.palette) this.canvas.draw([], [], this.palette)
  }

  /** Take the packets' canvas off the map. */
  detach(): void {
    this.stop()
    this.canvas.remove()
  }

  /** How long after its packet sets off a hop starts. Where nothing may move, all show at once. */
  private delayBefore(hopIndex: number): number {
    return this.reducedMotion.matches ? 0 : hopIndex * LEG_DURATION_MS
  }

  private animate(animation: PacketAnimation): void {
    this.animations.push(animation)
    if (this.animations.length > MAX_ANIMATIONS) this.animations.shift()
    this.requestFrame()
  }

  private hopsDrawnFor(hash: string): Set<string> {
    const known = this.drawnByHash.get(hash)
    if (known) return known
    const drawn = new Set<string>()
    this.drawnByHash.set(hash, drawn)
    if (this.drawnByHash.size > MAX_REMEMBERED_PACKETS) {
      const [oldestHash] = this.drawnByHash.keys()
      this.drawnByHash.delete(oldestHash!)
    }
    return drawn
  }

  private requestFrame(): void {
    this.frameRequest ??= requestAnimationFrame(this.onFrame)
  }

  private readonly onFrame = (now: number): void => {
    this.frameRequest = null
    this.drawFrame(now)
    // The frame that finds the last packet finished has also cleared it from the map.
    if (this.animations.length > 0 || this.transmissions.length > 0) this.requestFrame()
  }

  private drawFrame(now: number): void {
    if (!this.palette) return
    const frames: DrawnFrame[] = []
    this.animations = this.animations.filter((animation) => {
      const frame = frameOf(animation, now, this.reducedMotion.matches)
      if (frame) frames.push({ ...frame, kind: animation.kind })
      return frame !== null
    })
    const drawnRings: DrawnRing[] = []
    this.transmissions = this.transmissions.filter((transmission) => {
      const rings = ringsOf(transmission, now, this.reducedMotion.matches)
      for (const ring of rings ?? []) drawnRings.push({ ...ring, kind: transmission.kind })
      return rings !== null
    })
    this.canvas.draw(frames, drawnRings, this.palette)
  }
}
