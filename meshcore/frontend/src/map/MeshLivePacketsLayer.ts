import type { Map as MapLibreMap } from 'maplibre-gl'
import type { MeshPacket, MeshPacketDetail, MeshPacketType } from '../api/meshTypes'
import type { MeshPalette } from './meshPalette'
import type { MeshPosition } from './meshPositions'
import { MeshTrafficCanvas, type DrawnFrame, type DrawnRing } from './MeshTrafficCanvas'
import { meshPacketKind, type MeshPacketKind } from './meshSymbols'
import {
  frameOf,
  LEG_DURATION_MS,
  routeLegs,
  type PacketAnimation,
  type RouteLeg,
} from './packetAnimation'
import { ringsOf, type TransmissionAnimation } from './transmissionRing'

/** How long the whole way of a replayed packet stays drawn once it has arrived everywhere. */
const WHOLE_WAY_HOLD_MS = 2_500
/**
 * How long each route a packet of the operator's own was heard by stays drawn once it has arrived.
 * Repeats come in over several seconds, so this is long enough to see them together.
 */
const OWN_ROUTE_HOLD_MS = 10_000
/** Packets drawn at once; on a busier mesh the oldest makes way. */
const MAX_ANIMATIONS = 60
/** Packets whose drawn hops are remembered, for the later observers of the same packet. */
const MAX_REMEMBERED_PACKETS = 300

/** Part of a packet's way that is made in one go, and how long after it sets off that starts. */
interface WayBranch {
  legs: RouteLeg[]
  delayMs: number
}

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
    const legs = routeLegs(packet.hearing.route).filter((leg) => leg.certain || uncertainHopsShown)
    this.playLegs(packet.hash, meshPacketKind(packet.type), legs)
  }

  /**
   * As {@link play}, for a route already worked out, so that a host's other packets can move
   * just as the mesh's do. Legs already drawn for the packet called `packetKey` are left out.
   */
  playLegs(packetKey: string, kind: MeshPacketKind, routeOfPacket: readonly RouteLeg[]): void {
    // A hidden page draws no frames, so its packets would all set off together on return.
    if (!this.isShown || document.hidden) return
    const drawn = this.hopsDrawnFor(packetKey)
    const legs = routeOfPacket.filter((leg) => !drawn.has(legKey(leg)))
    if (legs.length === 0) return
    for (const leg of legs) drawn.add(legKey(leg))
    this.animate({ kind, legs, startedAt: performance.now() })
  }

  /**
   * Draw one hearing of a packet the operator's own radio sent: the proof of a way it went. All of
   * it is drawn, though other hearings may share its start, and stays a while.
   */
  playOwn(packet: MeshPacket, uncertainHopsShown: boolean): void {
    if (!this.isShown || document.hidden) return
    const legs = routeLegs(packet.hearing.route).filter((leg) => leg.certain || uncertainHopsShown)
    if (legs.length === 0) return
    this.animateWholeWay(
      meshPacketKind(packet.type),
      performance.now(),
      [{ legs, delayMs: 0 }],
      OWN_ROUTE_HOLD_MS,
    )
  }

  /**
   * Draw a message leaving the operator's own radio, from where it is. Where it goes from there
   * isn't known until someone is heard passing it on: see {@link playOwn}.
   */
  showTransmission(type: MeshPacketType, from: MeshPosition): void {
    if (!this.isShown || document.hidden) return
    this.transmissions.push({ kind: meshPacketKind(type), from, startedAt: performance.now() })
    this.requestFrame()
  }

  /**
   * Draw a packet again, along every route it was heard on at once, in place of
   * any whole way still drawn from before. Each hop stays drawn until the whole way has been
   * seen. Uncertain hops are always drawn: the operator asked for all of it.
   */
  replay({ type, hearings }: MeshPacketDetail): void {
    this.replayLegs(
      meshPacketKind(type),
      hearings.map(({ route }) => routeLegs(route)),
    )
  }

  /** As {@link replay}, for routes already worked out. */
  replayLegs(kind: MeshPacketKind, routes: readonly RouteLeg[][]): void {
    if (!this.isShown) return
    const startedAt = performance.now()
    const drawn = new Set<string>()
    const branches: WayBranch[] = []
    for (const allLegs of routes) {
      // Observers share the start of a flooded packet's route: draw it once, and
      // set off along the rest when the packet gets there.
      const firstNew = allLegs.findIndex((leg) => !drawn.has(legKey(leg)))
      if (firstNew === -1) continue
      const legs = allLegs.slice(firstNew)
      for (const leg of legs) drawn.add(legKey(leg))
      branches.push({ legs, delayMs: this.delayBefore(firstNew) })
    }
    this.animations = this.animations.filter((animation) => !animation.trailsKeptForMs)
    this.animateWholeWay(kind, startedAt, branches)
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

  /** Draw a packet along all of `branches`, keeping every hop until the last is made and seen. */
  private animateWholeWay(
    kind: MeshPacketKind,
    startedAt: number,
    branches: readonly WayBranch[],
    holdMs = WHOLE_WAY_HOLD_MS,
  ): void {
    const arrivalsMs = branches.map(({ legs, delayMs }) => delayMs + legs.length * LEG_DURATION_MS)
    const trailsKeptForMs = Math.max(...arrivalsMs) + holdMs
    for (const branch of branches) this.animate({ kind, startedAt, trailsKeptForMs, ...branch })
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
