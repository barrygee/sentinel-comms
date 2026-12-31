import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { effectScope, nextTick, ref } from 'vue'
import type { MeshTransmission } from '../api/meshTypes'
import { DEFAULT_MESH_LABEL_FIELDS } from '../map/meshLabel'
import type { MapEdges } from '../map/mapFraming'
import { MESH_LAYER } from '../map/meshLayerIds'
import { MeshLivePacketsLayer } from '../map/MeshLivePacketsLayer'
import { MeshTrafficCanvas } from '../map/MeshTrafficCanvas'
import { MESH_PALETTES, type MeshGround } from '../map/meshPalette'
import { useMeshLogStore } from '../stores/meshLogStore'
import { useMeshPaneStore } from '../stores/meshPaneStore'
import { MESH_ACTIVE_WINDOW_MS, useMeshStore } from '../stores/meshStore'
import { FakeMeshMap } from '../testing/fakeMeshMap'
import {
  ahead,
  HEARD_AT,
  meshLink,
  meshNode,
  meshHearing,
  meshPacket,
  meshPacketDetail,
  routeStop,
  travelled,
} from '../testing/meshFixtures'
import { useMeshMapLayers, type MeshMapLayersOptions } from './useMeshMapLayers'

/**
 * The mesh store drawn on a host's map. What matters: the map follows the
 * store, the operator's switches and the theme, and lets go when told to.
 */

const NODES = [
  meshNode('a', { longitude: 0 }),
  meshNode('b', { longitude: 1, lastActiveAt: HEARD_AT - MESH_ACTIVE_WINDOW_MS - 1 }),
]

/** The packets drawn in the latest frame. */
const framesDrawn = () => vi.mocked(MeshTrafficCanvas.prototype.draw).mock.lastCall?.[0] ?? []

function runLayers(coveredEdges?: () => MapEdges, options: Partial<MeshMapLayersOptions> = {}) {
  const map = new FakeMeshMap()
  const store = useMeshStore()
  const visible = ref(true)
  const ground = ref<MeshGround>('dark')
  const scope = effectScope()
  const layers = scope.run(() =>
    useMeshMapLayers({ visible, ground, ...(coveredEdges && { coveredEdges }), ...options }),
  )!
  return { map, store, visible, ground, scope, ...layers }
}

describe('useMeshMapLayers', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: HEARD_AT })
    setActivePinia(createPinia())
    vi.spyOn(MeshTrafficCanvas.prototype, 'draw')
    vi.stubGlobal('matchMedia', () => ({ matches: false }))
    // jsdom has no canvas; the images have a spec of their own.
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('draws what the store already knows, links under nodes', () => {
    const { map, store, onStyleLoaded } = runLayers()
    store.setNodes(NODES)
    store.setLinks([meshLink('a', 'b', 1)])
    onStyleLoaded(map.asMap)
    expect([...map.layers.keys()]).toEqual([
      MESH_LAYER.links,
      MESH_LAYER.nodeNames,
      MESH_LAYER.hoveredNodeName,
      MESH_LAYER.nodes,
    ])
    expect(map.featuresOf(MESH_LAYER.links)).toHaveLength(1)
    expect(map.featuresOf(MESH_LAYER.nodes).map(({ properties }) => properties!.opacity)).toEqual([
      1, 0.45,
    ])
  })

  it('follows the store, drawing links once their nodes arrive', async () => {
    const { map, store, onStyleLoaded } = runLayers()
    onStyleLoaded(map.asMap)
    store.setLinks([meshLink('a', 'b', 1)])
    await nextTick()
    expect(map.featuresOf(MESH_LAYER.links)).toHaveLength(0)
    store.setNodes(NODES)
    await nextTick()
    expect(map.featuresOf(MESH_LAYER.nodes)).toHaveLength(2)
    expect(map.featuresOf(MESH_LAYER.links)).toHaveLength(1)
  })

  it('shows and hides the mesh, and its links by themselves', async () => {
    const { map, store, visible, onStyleLoaded } = runLayers()
    onStyleLoaded(map.asMap)
    store.linksShown = false
    await nextTick()
    expect(map.visibility.get(MESH_LAYER.links)).toBe('none')
    expect(map.visibility.get(MESH_LAYER.nodes)).toBe('visible')

    visible.value = false
    store.linksShown = true
    await nextTick()
    expect(new Set(map.visibility.values())).toEqual(new Set(['none']))
  })

  it('draws no links with live traffic alone, for they are its past', async () => {
    const { map, store, onStyleLoaded } = runLayers()
    onStyleLoaded(map.asMap)
    expect(map.visibility.get(MESH_LAYER.links)).toBe('visible')
    store.retainedShown = false
    await nextTick()
    expect(map.visibility.get(MESH_LAYER.links)).toBe('none')
    expect(map.visibility.get(MESH_LAYER.nodes)).toBe('visible')
    store.retainedShown = true
    await nextTick()
    expect(map.visibility.get(MESH_LAYER.links)).toBe('visible')
  })

  it('draws the operator’s own radios apart, as they come and go', async () => {
    const map = new FakeMeshMap()
    const ownKeys = ref<ReadonlySet<string>>(new Set(['a']))
    const { onStyleLoaded } = effectScope().run(() =>
      useMeshMapLayers({ visible: ref(true), ground: ref<MeshGround>('dark'), ownKeys }),
    )!
    useMeshStore().setNodes(NODES)
    onStyleLoaded(map.asMap)
    const images = () => map.featuresOf(MESH_LAYER.nodes).map(({ properties }) => properties!.image)
    expect(images()).toEqual(['mesh-own-node-repeater', 'mesh-node-repeater'])
    ownKeys.value = new Set(['b'])
    await nextTick()
    expect(images()).toEqual(['mesh-node-repeater', 'mesh-own-node-repeater'])
  })

  it('leaves the nodes a live packet passes as they are', () => {
    const { map, store, onStyleLoaded } = runLayers()
    store.setNodes(NODES)
    onStyleLoaded(map.asMap)
    const before = map.featuresOf(MESH_LAYER.nodes)
    vi.advanceTimersByTime(1_000)
    const route = ahead(routeStop('a', [0, 0]), routeStop('b', [1, 0]))
    store.receivePacket(meshPacket('aa', { route }))
    vi.advanceTimersByTime(100)
    expect(framesDrawn()).toHaveLength(1)
    expect(map.setFilter).not.toHaveBeenCalled()
    expect(map.featuresOf(MESH_LAYER.nodes)).toBe(before)
  })

  describe('a clicked node', () => {
    const click = (map: FakeMeshMap, publicKey: string) =>
      map.fire('click', MESH_LAYER.nodes, {
        features: [{ source: MESH_LAYER.nodes, properties: { publicKey } }],
      })

    it('has the log show its packets alone, and is labelled', async () => {
      const { map, store, onStyleLoaded } = runLayers()
      const log = useMeshLogStore()
      log.toggleKind('trace')
      store.setNodes(NODES)
      onStyleLoaded(map.asMap)
      click(map, 'a')
      expect(useMeshPaneStore().openPane).toBe('traffic')
      expect(log).toMatchObject({ kinds: [], activeFilterCount: 1 })
      expect(log.nodeFilters.node).toBe('a')
      await nextTick()
      expect(map.filters.get(MESH_LAYER.hoveredNodeName)).toEqual([
        'in',
        ['get', 'publicKey'],
        ['literal', ['a']],
      ])
      // It is still labelled when a new style has every layer drawn afresh.
      map.loadNewStyle()
      onStyleLoaded(map.asMap)
      expect(map.layers.get(MESH_LAYER.hoveredNodeName)).toMatchObject({
        filter: ['in', ['get', 'publicKey'], ['literal', ['a']]],
      })
    })

    it('is left again by a second click, and another node takes its place', () => {
      const { map, store, onStyleLoaded } = runLayers()
      const log = useMeshLogStore()
      store.setNodes(NODES)
      onStyleLoaded(map.asMap)
      click(map, 'a')
      click(map, 'b')
      expect(log.chosenNode).toEqual({ filter: 'node', publicKey: 'b' })
      click(map, 'b')
      expect(log.chosenNode).toBeNull()
    })

    it('stays on the map past its time for as long as the log is for it', async () => {
      const { map, store, onStyleLoaded } = runLayers(undefined, { nodesShownForMinutes: ref(1) })
      const log = useMeshLogStore()
      store.setNodes(NODES)
      onStyleLoaded(map.asMap)
      const shown = () =>
        map.featuresOf(MESH_LAYER.nodes).map(({ properties }) => properties!.publicKey)
      expect(shown()).toEqual(['a'])
      log.filterByNode('node', 'b')
      await nextTick()
      expect(shown()).toEqual(['a', 'b'])
      log.filterByNode('node', null)
      await nextTick()
      expect(shown()).toEqual(['a'])
    })

    it('is remembered before there is a map to draw it on', async () => {
      const { map, onStyleLoaded } = runLayers()
      useMeshLogStore().filterByNode('node', 'a')
      await nextTick()
      onStyleLoaded(map.asMap)
      expect(map.layers.get(MESH_LAYER.hoveredNodeName)).toMatchObject({
        filter: ['in', ['get', 'publicKey'], ['literal', ['a']]],
      })
    })
  })

  it('redraws in order, nodes and all, when the label fields change', async () => {
    const map = new FakeMeshMap()
    const labelFields = ref(DEFAULT_MESH_LABEL_FIELDS)
    const { onStyleLoaded } = effectScope().run(() =>
      useMeshMapLayers({ visible: ref(false), ground: ref<MeshGround>('dark'), labelFields }),
    )!
    // Before there is a map there is nothing to redraw.
    labelFields.value = { ...DEFAULT_MESH_LABEL_FIELDS, role: true }
    await nextTick()
    expect(map.layers.size).toBe(0)

    useMeshStore().setNodes(NODES)
    onStyleLoaded(map.asMap)
    labelFields.value = { ...DEFAULT_MESH_LABEL_FIELDS, symbol: false }
    await nextTick()
    expect([...map.layers.keys()]).toEqual([
      MESH_LAYER.links,
      MESH_LAYER.nodes,
      MESH_LAYER.bareNodeNames,
      MESH_LAYER.hoveredBareNodeName,
    ])
    expect(map.featuresOf(MESH_LAYER.nodes)).toHaveLength(2)
    expect(new Set(map.visibility.values())).toEqual(new Set(['none']))
  })

  it('keeps how long ago a node was heard up to date, by the minute', async () => {
    const { map, store, onStyleLoaded } = runLayers()
    store.setNodes(NODES)
    onStyleLoaded(map.asMap)
    // So the redraw below is the clock's doing, not the nodes'.
    await nextTick()
    const heard = () => map.featuresOf(MESH_LAYER.nodes)[0]!.properties!.heard
    expect(heard()).toBe('JUST NOW')
    vi.setSystemTime(HEARD_AT + 180_000)
    store.tick()
    await nextTick()
    expect(heard()).toBe('3 MIN AGO')
  })

  it('draws again in the new ground’s colours after a new style', () => {
    const { map, store, ground, onStyleLoaded } = runLayers()
    store.setNodes(NODES)
    onStyleLoaded(map.asMap)
    map.loadNewStyle()
    ground.value = 'bright'
    onStyleLoaded(map.asMap)
    expect(map.featuresOf(MESH_LAYER.nodes)).toHaveLength(2)
    expect(map.layers.get(MESH_LAYER.links)!.paint).toMatchObject({
      'line-color': MESH_PALETTES.bright.link,
    })
  })

  it('leaves nodes not heard for the time chosen off the map, and their links, but never the operator’s own', async () => {
    const nodesShownForMinutes = ref(60)
    const ownKeys = ref(new Set<string>())
    const { map, store, onStyleLoaded } = runLayers(undefined, { nodesShownForMinutes, ownKeys })
    const heardAgo = (key: string, minutes: number) =>
      meshNode(key, { longitude: 1, lastActiveAt: HEARD_AT - minutes * 60_000 })
    store.setNodes([heardAgo('a', 0), heardAgo('b', 60)])
    store.setLinks([meshLink('a', 'b', 1)])
    onStyleLoaded(map.asMap)
    const shown = () =>
      map.featuresOf(MESH_LAYER.nodes).map(({ properties }) => properties!.publicKey)
    const links = () => map.featuresOf(MESH_LAYER.links)
    expect(shown()).toHaveLength(2)
    expect(links()).toHaveLength(1)

    vi.advanceTimersByTime(60_000)
    store.tick()
    await nextTick()
    expect(shown()).toEqual([store.nodes.keys().next().value])
    expect(links()).toEqual([])

    nodesShownForMinutes.value = 120
    await nextTick()
    expect(shown()).toHaveLength(2)

    nodesShownForMinutes.value = 60
    ownKeys.value = new Set([[...store.nodes.keys()][1]!])
    await nextTick()
    expect(shown()).toHaveLength(2)
  })

  it('takes nodes off the map one by one, to the millisecond', async () => {
    const { map, store, onStyleLoaded } = runLayers(undefined, { nodesShownForMinutes: ref(1) })
    // Their minute is up in a second.
    const start = Date.now() - 59_000
    const place = { longitude: 1 }
    store.setNodes([
      meshNode('a', { ...place, lastActiveAt: start }),
      meshNode('b', { ...place, lastActiveAt: start + 200 }),
    ])
    onStyleLoaded(map.asMap)
    const count = () => map.featuresOf(MESH_LAYER.nodes).length
    await vi.advanceTimersByTimeAsync(1_000)
    expect(count()).toBe(2)
    await vi.advanceTimersByTimeAsync(1)
    expect(count()).toBe(1)
    await vi.advanceTimersByTimeAsync(200)
    expect(count()).toBe(0)
  })

  it('plays live packets, with uncertain hops while they are wanted', () => {
    const { map, store, onStyleLoaded } = runLayers()
    onStyleLoaded(map.asMap)
    vi.advanceTimersByTime(1_000)
    const stops = [routeStop('a', [0, 0]), routeStop('b', [1, 0])]
    store.uncertainHopsShown = false
    store.receivePacket(meshPacket('aa', { route: ahead(...stops) }))
    store.receivePacket(meshPacket('bb', { route: travelled(...stops) }))
    vi.advanceTimersByTime(100)
    expect(framesDrawn()).toHaveLength(1)

    store.uncertainHopsShown = true
    store.receivePacket(meshPacket('cc', { route: ahead(...stops) }))
    vi.advanceTimersByTime(100)
    expect(framesDrawn()).toHaveLength(2)
  })

  it('draws only the live packets the log wants', () => {
    const { map, store, onStyleLoaded } = runLayers()
    const log = useMeshLogStore()
    onStyleLoaded(map.asMap)
    vi.advanceTimersByTime(1_000)
    const route = travelled(routeStop('a', [0, 0]), routeStop('b', [1, 0]))
    log.toggleKind('trace')
    store.receivePacket(meshPacket('aa', { route, type: 'advert' }))
    expect(vi.getTimerCount()).toBe(0)
    store.receivePacket(meshPacket('cc', { route, type: 'trace' }))
    vi.advanceTimersByTime(100)
    expect(framesDrawn()).toHaveLength(1)
  })

  describe('what is asked of the map', () => {
    const route = travelled(routeStop('a', [10, 10]), routeStop('b', [350, 10]))
    const packet = meshPacketDetail('aa', { hearings: [meshHearing({ route })] })
    const covered = { top: 1, right: 2, bottom: 3, left: 104 }

    it('replays a route once it is framed clear of what covers the map', () => {
      const { map, store, onStyleLoaded } = runLayers(() => covered)
      onStyleLoaded(map.asMap)
      vi.advanceTimersByTime(1_000)
      store.requestOnMap({ kind: 'replay', packet })
      expect(map.fitBounds).toHaveBeenCalledExactlyOnceWith(
        [
          [10, 10],
          [350, 10],
        ],
        expect.objectContaining({ padding: { top: 49, right: 50, bottom: 51, left: 152 } }),
      )
      expect(vi.getTimerCount()).toBe(0)
      map.endMove()
      vi.advanceTimersByTime(100)
      expect(framesDrawn()).toHaveLength(1)
    })

    it('replays without moving on a map that stays where it is put', () => {
      const { map, store, onStyleLoaded } = runLayers(undefined, { movesToRequests: false })
      onStyleLoaded(map.asMap)
      const replay = vi.spyOn(MeshLivePacketsLayer.prototype, 'replay')
      store.requestOnMap({ kind: 'locate', position: [1, 2] })
      expect(replay).not.toHaveBeenCalled()
      const packet = meshPacketDetail('aa')
      store.requestOnMap({ kind: 'replay', packet })
      expect(replay).toHaveBeenCalledExactlyOnceWith(packet)
      expect(map.easeTo).not.toHaveBeenCalled()
      expect(map.fitBounds).not.toHaveBeenCalled()
    })

    it('drops a replay whose map went while it moved', () => {
      const { map, store, onStyleLoaded, detach } = runLayers()
      onStyleLoaded(map.asMap)
      store.requestOnMap({ kind: 'replay', packet })
      detach()
      map.endMove()
      expect(vi.getTimerCount()).toBe(0)
    })

    it('stays put for a packet with no place known', () => {
      const { map, store, onStyleLoaded } = runLayers()
      onStyleLoaded(map.asMap)
      store.requestOnMap({ kind: 'replay', packet: meshPacketDetail('aa') })
      expect(map.fitBounds).not.toHaveBeenCalled()
      expect(vi.getTimerCount()).toBe(0)
    })

    it('centres on a place, by default with only a margin around it', () => {
      const { map, store, scope, onStyleLoaded } = runLayers()
      store.requestOnMap({ kind: 'locate', position: [1, 2] })
      expect(map.easeTo).not.toHaveBeenCalled()
      onStyleLoaded(map.asMap)
      store.requestOnMap({ kind: 'locate', position: [1, 2] })
      expect(map.easeTo).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ center: [1, 2], offset: [0, 0] }),
      )
      scope.stop()
      map.loadNewStyle()
      onStyleLoaded(map.asMap)
      store.requestOnMap({ kind: 'locate', position: [1, 2] })
      expect(map.easeTo).toHaveBeenCalledOnce()
    })
  })

  it('ignores the store and the switches before there is a map', async () => {
    const { store, visible } = runLayers()
    store.setNodes(NODES)
    store.receivePacket(meshPacket('aa', { route: travelled(routeStop('a', [0, 0])) }))
    visible.value = false
    await nextTick()
    expect(vi.getTimerCount()).toBe(0)
  })

  it.each(['detach', 'its owner going away'])('lets go of the map on %s', async (way) => {
    const { map, store, scope, onStyleLoaded, detach } = runLayers()
    onStyleLoaded(map.asMap)
    const route = travelled(routeStop('a', [0, 0]), routeStop('b', [1, 0]))
    store.receivePacket(meshPacket('aa', { route }))
    if (way === 'detach') detach()
    else scope.stop()
    expect(vi.getTimerCount()).toBe(0)

    store.setNodes(NODES)
    store.receivePacket(meshPacket('bb', { route }))
    await nextTick()
    expect(map.featuresOf(MESH_LAYER.nodes)).toEqual([])
    map.fire('mousemove', MESH_LAYER.nodes, { features: [{ properties: { publicKey: 'a' } }] })
    expect(map.setFilter).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('hears no more packets once its owner has gone, even on a map loaded since', () => {
    const { map, store, scope, onStyleLoaded } = runLayers()
    scope.stop()
    onStyleLoaded(map.asMap)
    const route = travelled(routeStop('a', [0, 0]), routeStop('b', [1, 0]))
    store.receivePacket(meshPacket('aa', { route }))
    expect(vi.getTimerCount()).toBe(0)
  })

  describe('a message sent from here', () => {
    const sent: MeshTransmission = {
      publicKey: 'a',
      type: 'grp_txt',
    }
    const ringsDrawn = () => vi.mocked(MeshTrafficCanvas.prototype.draw).mock.lastCall?.[1] ?? []

    it('spreads from the radio, until the map is let go', () => {
      const { map, store, scope, onStyleLoaded } = runLayers()
      store.setNodes(NODES)
      store.receiveTransmission(sent)
      onStyleLoaded(map.asMap)
      store.receiveTransmission(sent)
      vi.advanceTimersByTime(100)
      expect(ringsDrawn().map(({ at }) => at)).toEqual([[0, 51]])
      scope.stop()
      store.receiveTransmission(sent)
      vi.advanceTimersByTime(100)
      expect(ringsDrawn()).toEqual([])
    })

    it('shows no way it may go, only where it was sent', () => {
      const { map, store, onStyleLoaded } = runLayers()
      store.setNodes(NODES)
      store.setLinks([meshLink('a', 'b', 1)])
      onStyleLoaded(map.asMap)
      store.receiveTransmission(sent)
      vi.advanceTimersByTime(1_000)
      expect(ringsDrawn().length).toBeGreaterThan(0)
      expect(framesDrawn()).toEqual([])
    })

    // Any other packet's route is gone within a second of its arrival.
    it.each([
      ['stays when a radio here sent it', { publicKey: 'a', ambiguous: false }, 1],
      ['fades when its sender is only a guess', { publicKey: 'a', ambiguous: true }, 0],
      ['fades when another node sent it', { publicKey: 'b', ambiguous: false }, 0],
      ['fades when its sender is unknown', { publicKey: null, ambiguous: false }, 0],
      ['fades when it names no sender', null, 0],
    ])('has its route drawn as it is heard, which %s', (_label, sender, routesLeft) => {
      const { map, store, onStyleLoaded } = runLayers(undefined, { ownKeys: ref(new Set(['a'])) })
      onStyleLoaded(map.asMap)
      vi.advanceTimersByTime(1_000)
      const route = travelled(routeStop('a', [0, 0]), routeStop('b', [1, 0]))
      store.receivePacket(
        meshPacket('aa', { route, sender: sender && routeStop(null, null, sender) }),
      )
      vi.advanceTimersByTime(100)
      expect(framesDrawn()).toHaveLength(1)
      vi.advanceTimersByTime(5_000)
      expect(framesDrawn()).toHaveLength(routesLeft)
    })

    it('has its uncertain hops drawn only while they are wanted', () => {
      const { map, store, onStyleLoaded } = runLayers(undefined, { ownKeys: ref(new Set(['a'])) })
      onStyleLoaded(map.asMap)
      vi.advanceTimersByTime(1_000)
      const stops = [routeStop('a', [0, 0]), routeStop(null, null), routeStop('b', [1, 0])]
      const heard = meshPacket('aa', { route: travelled(...stops), sender: stops[0]! })
      store.uncertainHopsShown = false
      store.receivePacket(heard)
      vi.advanceTimersByTime(100)
      expect(framesDrawn()).toEqual([])
      store.uncertainHopsShown = true
      store.receivePacket(heard)
      vi.advanceTimersByTime(100)
      expect(framesDrawn()).toHaveLength(1)
    })

    it.each([
      ['filtered out', () => useMeshLogStore().toggleKind('trace')],
      ['from a radio with no known place', () => useMeshStore().setNodes([])],
    ])('isn’t drawn when %s', (_label, prepare) => {
      const { map, store, onStyleLoaded } = runLayers()
      store.setNodes(NODES)
      onStyleLoaded(map.asMap)
      prepare()
      store.receiveTransmission(sent)
      vi.advanceTimersByTime(100)
      expect(ringsDrawn()).toEqual([])
    })
  })
})
