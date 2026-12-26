import type { Map as MapLibreMap } from 'maplibre-gl'
import type { MeshPacket, MeshPacketDetail } from '../api/meshTypes'
import type { MeshPalette } from './meshPalette'
import { MeshTrafficCanvas, type DrawnFrame } from './MeshTrafficCanvas'
import { meshPacketKind } from './meshSymbols'
import { nodesAt, type MeshPosition } from './meshPositions'
import {
  frameOf,
  lastKnownPlace,
  LEG_DURATION_MS,
  routeLegs,
  routePulses,
  type PacketAnimation,
  type PacketPulse,
  type RouteLeg,
} from './packetAnimation'

/** Packets drawn at once; on a busier mesh the oldest makes way. */
const MAX_ANIMATIONS = 60
/** Packets whose drawn hops are remembered, for the later observers of the same packet. */
const MAX_REMEMBERED_PACKETS = 300

function legKey({ from, to }: RouteLeg): string {
  return `${from.join()}>${to.join()}`
}

function legEnds(legs: readonly RouteLeg[]): MeshPosition[] {
  return legs.flatMap(({ from, to }) => [from, to])
}

/** A packet being drawn, and the keys of the nodes its hops join. */
interface DrawnPacket extends PacketAnimation {
  nodes: readonly string[]
}

/**
 * Packets moving along their routes as they are heard, each with a glowing trail
 * that fades behind it and a pulse at every node it reaches.
 */
export class MeshLivePacketsLayer {
  private readonly canvas: MeshTrafficCanvas
  private isShown = true
  private animations: DrawnPacket[] = []
  /** The hops already drawn for each recent packet, by hash, and the places it has pulsed at. */
  private readonly drawnByHash = new Map<string, Set<string>>()
  private palette: MeshPalette | null = null
  private frameRequest: number | null = null
  private readonly reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
  private activeNodes: ReadonlySet<string> = new Set()

  /** `onActiveNodes` hears which nodes have a path being drawn through them, on every change. */
  constructor(
    map: MapLibreMap,
    private readonly onActiveNodes: (publicKeys: ReadonlySet<string>) => void,
  ) {
    this.canvas = new MeshTrafficCanvas(map)
  }

  /**
   * Draw one hearing of a packet. Observers of a flooded packet share the start
   * of its route, so only the hops not drawn for it yet are drawn.
   */
  play(packet: MeshPacket, uncertainHopsShown: boolean): void {
    // A hidden page draws no frames, so its packets would all set off together on return.
    if (!this.isShown || document.hidden) return
    const { route } = packet.hearing
    const place = lastKnownPlace(route)
    if (!place) return
    const allLegs = routeLegs(route)
    const drawn = this.hopsDrawnFor(packet.hash)
    const legs = allLegs.filter(
      (leg) => (leg.certain || uncertainHopsShown) && !drawn.has(legKey(leg)),
    )
    if (legs.length === 0) {
      // Nothing moves: pulse at the one known place, once, unless its hops were drawn or hidden.
      if (allLegs.length > 0 || drawn.has(place.join())) return
    }
    for (const leg of legs) drawn.add(legKey(leg))
    this.animate({
      kind: meshPacketKind(packet.type),
      legs,
      pulses: this.newPulses(routePulses(route, legs), drawn),
      startedAt: performance.now(),
      nodes: nodesAt(route, legs.length > 0 ? legEnds(legs) : [place]),
    })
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
    let hasMoved = false
    let onlyPlace: { pulses: PacketPulse[]; nodes: string[] } | null = null
    for (const { route } of hearings) {
      const place = lastKnownPlace(route)
      if (!place) continue
      onlyPlace ??= { pulses: routePulses(route, []), nodes: nodesAt(route, [place]) }
      const allLegs = routeLegs(route)
      // Observers share the start of a flooded packet's route: draw it once, and
      // set off along the rest when the packet gets there.
      const firstNew = allLegs.findIndex((leg) => !drawn.has(legKey(leg)))
      if (firstNew === -1) continue
      const legs = allLegs.slice(firstNew)
      for (const leg of legs) drawn.add(legKey(leg))
      hasMoved = true
      this.animate({
        kind,
        legs,
        pulses: this.newPulses(routePulses(route, legs), drawn),
        startedAt,
        nodes: nodesAt(route, legEnds(legs)),
        delayMs: this.reducedMotion.matches ? 0 : firstNew * LEG_DURATION_MS,
      })
    }
    if (!hasMoved && onlyPlace) this.animate({ kind, legs: [], startedAt, ...onlyPlace })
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
    if (this.palette) this.canvas.draw([], this.palette)
    this.reportActiveNodes()
  }

  /** Take the packets' canvas off the map. */
  detach(): void {
    this.stop()
    this.canvas.remove()
  }

  private animate(animation: DrawnPacket): void {
    this.animations.push(animation)
    if (this.animations.length > MAX_ANIMATIONS) this.animations.shift()
    this.requestFrame()
  }

  /** Those of `pulses` at places this packet hasn't pulsed at yet, remembered in `drawn`. */
  private newPulses(pulses: readonly PacketPulse[], drawn: Set<string>): PacketPulse[] {
    return pulses.filter(({ at }) => {
      const isNew = !drawn.has(at.join())
      drawn.add(at.join())
      return isNew
    })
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

  private reportActiveNodes(): void {
    const active = new Set(this.animations.flatMap(({ nodes }) => nodes))
    const isSame =
      active.size === this.activeNodes.size &&
      [...active].every((publicKey) => this.activeNodes.has(publicKey))
    if (isSame) return
    this.activeNodes = active
    this.onActiveNodes(active)
  }

  private requestFrame(): void {
    this.frameRequest ??= requestAnimationFrame(this.onFrame)
  }

  private readonly onFrame = (now: number): void => {
    this.frameRequest = null
    this.drawFrame(now)
    // The frame that finds the last packet finished has also cleared it from the map.
    if (this.animations.length > 0) this.requestFrame()
  }

  private drawFrame(now: number): void {
    if (!this.palette) return
    const frames: DrawnFrame[] = []
    this.animations = this.animations.filter((animation) => {
      const frame = frameOf(animation, now, this.reducedMotion.matches)
      if (frame) frames.push({ ...frame, kind: animation.kind })
      return frame !== null
    })
    this.reportActiveNodes()
    this.canvas.draw(frames, this.palette)
  }
}
