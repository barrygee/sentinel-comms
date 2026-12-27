import { describe, expect, it, vi } from 'vitest'
import type { MeshNode } from '../api/meshTypes'
import { FakeMeshMap } from '../testing/fakeMeshMap'
import { HEARD_AT, meshNode } from '../testing/meshFixtures'
import { MESH_LAYER } from './meshLayerIds'
import { MeshNodesLayer } from './MeshNodesLayer'
import { MESH_PALETTES } from './meshPalette'
import { DEFAULT_MESH_LABEL_FIELDS, type MeshLabelFields } from './meshLabel'
import { BARE_LABEL_IMAGE_ID, LABEL_IMAGE_ID, OWN_LABEL_IMAGE_ID } from './meshSymbolImages'

/**
 * The nodes on the map. What matters: each shows by role at its place, fades
 * when quiet, carries a name the map can write, and is named under the pointer.
 */

function drawnLayer(labelFields: Partial<MeshLabelFields> = {}) {
  const map = new FakeMeshMap()
  const onNodeClick = vi.fn()
  const fonts = { latin: 'Latin Font', other: 'Any Font' }
  const layer = new MeshNodesLayer(map.asMap, fonts, onNodeClick)
  layer.setLabelFields({ ...DEFAULT_MESH_LABEL_FIELDS, ...labelFields })
  layer.draw(MESH_PALETTES.dark)
  return { map, layer, onNodeClick }
}

function propertiesOf(node: MeshNode): GeoJSON.GeoJsonProperties {
  const { map, layer } = drawnLayer()
  layer.setNodes([node], HEARD_AT, HEARD_AT + 7_200_000)
  return map.featuresOf(MESH_LAYER.nodes)[0]!.properties
}

/** The layers drawn over the groups'. */
const layersOfNodes = (map: FakeMeshMap) => {
  const [groups, counts, ...others] = map.layers.keys()
  expect([groups, counts]).toEqual([MESH_LAYER.nodeGroups, MESH_LAYER.nodeGroupCounts])
  return others
}

/** The filter that names these nodes, whatever the zoom. */
const naming = (...publicKeys: string[]) => ['in', ['get', 'publicKey'], ['literal', publicKeys]]

/** The filter that draws the nodes in no group by themselves, and this one whatever. */
const drawnApart = (publicKey: string | null) => [
  'any',
  ['!', ['get', 'grouped']],
  ['==', ['get', 'publicKey'], publicKey],
]

const pointAt = (map: FakeMeshMap, publicKey: string) =>
  map.fire('mousemove', MESH_LAYER.nodes, { features: [{ properties: { publicKey } }] })

describe('MeshNodesLayer', () => {
  it('draws each node with a position, and its name, at its place', () => {
    const { map, layer } = drawnLayer()
    layer.setNodes([meshNode('a'), meshNode('b', { latitude: null })], HEARD_AT, HEARD_AT)
    const expected = [
      {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [-1, 51] },
        properties: {
          publicKey: 'a',
          isOwn: false,
          grouped: false,
          name: 'NODE A',
          role: 'REPEATER',
          heard: 'JUST NOW',
          key: 'A',
          position: '51.0000, -1.0000',
          isLatin: true,
          image: 'mesh-node-repeater',
          opacity: 1,
          order: 1,
        },
      },
    ]
    expect(map.featuresOf(MESH_LAYER.nodes)).toEqual(expected)
    expect(map.featuresOf(MESH_LAYER.nodeNames)).toEqual(expected)
  })

  it('fades a node not active since the time given', () => {
    expect(propertiesOf(meshNode('a', { lastActiveAt: HEARD_AT - 1 }))!.opacity).toBe(0.45)
  })

  it('keeps repeaters above the rest', () => {
    expect(propertiesOf(meshNode('a', { role: 'companion' }))).toMatchObject({
      image: 'mesh-node-companion',
      order: 0,
    })
  })

  it('draws the operator’s own nodes apart, above the rest', () => {
    const { map, layer } = drawnLayer()
    layer.setNodes([meshNode('a'), meshNode('b')], HEARD_AT, HEARD_AT, new Set(['b']))
    expect(map.featuresOf(MESH_LAYER.nodes).map(({ properties }) => properties)).toMatchObject([
      { image: 'mesh-node-repeater', order: 1 },
      { image: 'mesh-own-node-repeater', order: 2 },
    ])
  })

  it('draws the dots at one size however far out', () => {
    const { map } = drawnLayer()
    expect(map.layers.get(MESH_LAYER.nodes)!.layout).not.toHaveProperty('icon-size')
  })

  it.each([
    ['without its emoji', '🏔️ Hill  👩‍🚀 Top 🇬🇧', 'HILL TOP'],
    ['as its key when it has only emoji', '📡', '01234567'],
    ['as its key when it gives none', null, '01234567'],
    ['with its digits, which emoji share', 'Node 7 #1', 'NODE 7 #1'],
  ])('names a node %s', (_label, name, written) => {
    expect(propertiesOf(meshNode('0123456789abcdef', { name }))!.name).toBe(written)
  })

  it('writes names in the Latin font, or the other for letters it lacks', () => {
    expect(propertiesOf(meshNode('a', { name: 'Café' }))!.isLatin).toBe(true)
    // Its capital is past the Latin font's last letter, though it isn't.
    expect(propertiesOf(meshNode('a', { name: 'ÿ' }))!.isLatin).toBe(false)
    expect(propertiesOf(meshNode('a', { name: 'Київ' }))!.isLatin).toBe(false)
    const { map } = drawnLayer()
    expect(map.layers.get(MESH_LAYER.nodeNames)!.layout).toMatchObject({
      'text-font': [
        'case',
        ['get', 'isLatin'],
        ['literal', ['Latin Font']],
        ['literal', ['Any Font']],
      ],
    })
  })

  it('puts each name on a label with its well under the node, faded with it', () => {
    const { map } = drawnLayer()
    const label = map.layers.get(MESH_LAYER.nodeNames)!
    // The well is 26 px, so its middle is 13 px and 6 px before the name, laid out at 28 px.
    expect(label.layout).toMatchObject({
      'icon-image': ['case', ['get', 'isOwn'], OWN_LABEL_IMAGE_ID, LABEL_IMAGE_ID],
      'icon-text-fit': 'both',
      'text-anchor': 'left',
      'text-size': 28,
      'text-offset': [19 / 28, -0.5 / 28],
    })
    expect(label.paint).toMatchObject({
      'text-opacity': ['get', 'opacity'],
      'icon-opacity': ['get', 'opacity'],
    })
  })

  it('describes a node for its label: role, when last active, key and place', () => {
    const publicKey = '0123456789abcdef'
    const node = meshNode(publicKey, { role: 'room', latitude: 51.123456, longitude: -0.1 })
    expect(propertiesOf(node)).toMatchObject({
      role: 'ROOM SERVER',
      heard: '2 H AGO',
      key: '01234567',
      position: '51.1235, -0.1000',
    })
  })

  describe('what the labels show', () => {
    /** The label's text at its drawn sizes: each part, and its size in pixels. */
    function labelText(map: FakeMeshMap): [unknown, number][] {
      const layout = map.layers.get(MESH_LAYER.nodeNames)!.layout as Record<string, unknown>
      const [, ...parts] = layout['text-field'] as unknown[]
      const written: [unknown, number][] = []
      for (let index = 0; index < parts.length; index += 2) {
        const { 'font-scale': scale } = parts[index + 1] as { 'font-scale': number }
        written.push([parts[index], Math.round((layout['text-size'] as number) * scale)])
      }
      return written
    }

    it('is the name alone to begin with', () => {
      expect(labelText(drawnLayer().map)).toEqual([[['get', 'name'], 14]])
    })

    it('adds each field wanted after the name, small, behind its caption', () => {
      const { map } = drawnLayer({ role: true, heard: true, key: true, position: true })
      expect(labelText(map)).toEqual([
        [['get', 'name'], 14],
        ['   ROLE ', 10],
        [['get', 'role'], 12],
        ['   HEARD ', 10],
        [['get', 'heard'], 12],
        ['   KEY ', 10],
        [['get', 'key'], 12],
        ['   POS ', 10],
        [['get', 'position'], 12],
      ])
    })

    it('starts with the first field when the name is off', () => {
      const { map } = drawnLayer({ name: false, key: true })
      expect(labelText(map)).toEqual([
        ['KEY ', 10],
        [['get', 'key'], 12],
      ])
    })

    it('is nothing but the symbols on the map with every other field off', () => {
      const { map } = drawnLayer({ name: false })
      expect(layersOfNodes(map)).toEqual([MESH_LAYER.nodes])
      pointAt(map, 'a')
      expect(map.setFilter).not.toHaveBeenCalled()
    })

    it('covers the symbols with solid labels without a well when the symbol is off', () => {
      const { map } = drawnLayer({ symbol: false })
      expect(layersOfNodes(map)).toEqual([
        MESH_LAYER.nodes,
        MESH_LAYER.bareNodeNames,
        MESH_LAYER.hoveredBareNodeName,
      ])
      const label = map.layers.get(MESH_LAYER.bareNodeNames)!
      // 12 px in, where a well's middle would be 13 px.
      expect(label.layout).toMatchObject({
        'icon-image': BARE_LABEL_IMAGE_ID,
        'text-offset': [-1 / 28, -0.5 / 28],
      })
      expect(label.paint).toMatchObject({ 'icon-opacity': 1, 'text-opacity': ['get', 'opacity'] })
      pointAt(map, 'a')
      expect(map.setFilter).toHaveBeenCalledExactlyOnceWith(
        MESH_LAYER.hoveredBareNodeName,
        naming('a'),
      )
    })

    it('covers the symbols with solid labels where those have dots of their own', () => {
      const { map, layer } = drawnLayer()
      layer.draw(MESH_PALETTES.bright)
      expect(layersOfNodes(map)).toEqual([
        MESH_LAYER.nodes,
        MESH_LAYER.nodeNames,
        MESH_LAYER.hoveredNodeName,
      ])
      expect(map.layers.get(MESH_LAYER.nodeNames)!.paint).toMatchObject({ 'icon-opacity': 1 })
    })

    it('leaves nothing of the old labels behind when it changes', () => {
      const { map, layer } = drawnLayer()
      layer.setLabelFields({ ...DEFAULT_MESH_LABEL_FIELDS, symbol: false })
      layer.draw(MESH_PALETTES.dark)
      expect(map.layers.has(MESH_LAYER.nodeNames)).toBe(false)
      expect(map.layers.has(MESH_LAYER.hoveredNodeName)).toBe(false)
      layer.setLabelFields(DEFAULT_MESH_LABEL_FIELDS)
      layer.draw(MESH_PALETTES.dark)
      expect(layersOfNodes(map)).toEqual([
        MESH_LAYER.nodeNames,
        MESH_LAYER.hoveredNodeName,
        MESH_LAYER.nodes,
      ])
    })
  })

  it('draws the symbols over the labels, so none is hidden', () => {
    const { map } = drawnLayer()
    expect([...map.layers.keys()].at(-1)).toBe(MESH_LAYER.nodes)
  })

  it('names the node under the pointer, once, until it leaves', () => {
    const { map } = drawnLayer()
    pointAt(map, 'a')
    pointAt(map, 'a')
    expect(map.setFilter.mock.calls).toEqual([[MESH_LAYER.hoveredNodeName, naming('a')]])
    map.fire('mouseleave', MESH_LAYER.nodes)
    expect(map.filters.get(MESH_LAYER.hoveredNodeName)).toEqual(naming())
  })

  it('names the chosen node too, until another or none is', () => {
    const { map, layer } = drawnLayer()
    const named = () => map.filters.get(MESH_LAYER.hoveredNodeName)
    layer.setChosen('a')
    expect(named()).toEqual(naming('a'))
    pointAt(map, 'c')
    expect(named()).toEqual(naming('a', 'c'))
    layer.setChosen('b')
    expect(named()).toEqual(naming('b', 'c'))
    layer.setChosen(null)
    expect(named()).toEqual(naming('c'))
  })

  it('names the chosen node far out, a row from the one under the pointer if they would share a place', () => {
    const { map } = drawnLayer()
    const label = map.layers.get(MESH_LAYER.hoveredNodeName)!
    expect(label.minzoom).toBeUndefined()
    const layout = label.layout as Record<string, unknown>
    expect(layout).toMatchObject({ 'text-allow-overlap': true, 'icon-allow-overlap': true })
    const places = layout['text-variable-anchor-offset'] as [
      string,
      [number, number],
      string,
      [number, number],
      string,
      [number, number],
    ]
    const [first, usual, second, above, third, below] = places
    expect([first, second, third]).toEqual(['left', 'bottom-left', 'top-left'])
    expect(usual).toEqual(layout['text-offset'])
    // MapLibre sets text anchored by its bottom half a line (8.4 px) and 7/24 of a text size (28 px)
    // above the place given, less its 2 px margin; below is the same the other way up.
    const rowPx = (offset: [number, number]) =>
      Math.abs(offset[1] - usual[1]) * 28 + 8.4 + 2 - 28 * (7 / 24)
    expect(rowPx(above)).toBeCloseTo(26 + 4)
    expect(rowPx(below)).toBeCloseTo(26 + 4)
    expect(above[1]).toBeLessThan(usual[1])
    expect(below[1]).toBeGreaterThan(usual[1])
  })

  it('names none when the pointer is over no node', () => {
    const { map } = drawnLayer()
    map.fire('mousemove', MESH_LAYER.nodes)
    map.fire('mousemove', MESH_LAYER.nodes, { features: [] })
    expect(map.setFilter).not.toHaveBeenCalled()
  })

  it('still names the chosen node and the one under the pointer after a new style', () => {
    const { map, layer } = drawnLayer()
    map.loadNewStyle()
    pointAt(map, 'a')
    layer.setChosen('b')
    expect(map.setFilter).not.toHaveBeenCalled()
    layer.draw(MESH_PALETTES.bright)
    expect(map.layers.get(MESH_LAYER.hoveredNodeName)).toMatchObject({
      filter: naming('b', 'a'),
    })
    expect(map.layers.get(MESH_LAYER.nodes)).toMatchObject({ filter: drawnApart('b') })
  })

  it('stops following the pointer once detached', () => {
    const { map, layer } = drawnLayer()
    pointAt(map, 'a')
    layer.detach()
    pointAt(map, 'b')
    map.fire('mouseleave', MESH_LAYER.nodes)
    expect(map.setFilter).toHaveBeenCalledOnce()
  })

  describe('clicking a node', () => {
    const nodeFeature = { source: MESH_LAYER.nodes, properties: { publicKey: 'a' } }

    it.each([
      ['dot', MESH_LAYER.nodes, MESH_LAYER.nodes],
      ['label', MESH_LAYER.nodeNames, MESH_LAYER.nodeNames],
      ['label under the pointer', MESH_LAYER.hoveredNodeName, MESH_LAYER.nodeNames],
      ['label without a symbol', MESH_LAYER.bareNodeNames, MESH_LAYER.nodeNames],
      ['such a label under the pointer', MESH_LAYER.hoveredBareNodeName, MESH_LAYER.nodeNames],
    ])('says which it was, by its %s', (_label, layerId, source) => {
      const { map, onNodeClick } = drawnLayer()
      map.fire('click', layerId, { features: [{ ...nodeFeature, source }] })
      expect(onNodeClick).toHaveBeenCalledExactlyOnceWith('a')
      expect(map.easeTo).not.toHaveBeenCalled()
    })

    it('counts only what is on top', () => {
      const { map, onNodeClick } = drawnLayer()
      const group = { source: MESH_LAYER.nodeGroups, properties: { count: '2' } }
      map.fire('click', MESH_LAYER.nodes, { features: [nodeFeature, group] })
      expect(onNodeClick).toHaveBeenCalledOnce()
      expect(map.easeTo).not.toHaveBeenCalled()
    })

    it('shows that it can be, and does nothing once detached', () => {
      const { map, layer, onNodeClick } = drawnLayer()
      map.fire('mouseenter', MESH_LAYER.nodes)
      expect(map.canvas.style.cursor).toBe('pointer')
      map.fire('mouseleave', MESH_LAYER.nodes)
      expect(map.canvas.style.cursor).toBe('')
      layer.detach()
      map.fire('click', MESH_LAYER.nodes, { features: [nodeFeature] })
      map.fire('mouseenter', MESH_LAYER.nodes)
      expect(onNodeClick).not.toHaveBeenCalled()
      expect(map.canvas.style.cursor).toBe('')
    })
  })

  describe('nodes close together', () => {
    const SUMMIT = { latitude: 54, longitude: -2 }
    /** So close to the summit that no zoom below 11 tells them apart. */
    const BESIDE = { latitude: 54.0001, longitude: -2.0001 }
    const FAR = { latitude: 50, longitude: 1 }

    function layerAt(zoom: number, labelFields: Partial<MeshLabelFields> = {}) {
      const { map, layer } = drawnLayer(labelFields)
      map.zoom = zoom
      const counts = () =>
        map.featuresOf(MESH_LAYER.nodeGroups).map(({ properties }) => properties!.count)
      const grouped = () =>
        map
          .featuresOf(MESH_LAYER.nodes)
          .filter(({ properties }) => properties!.grouped)
          .map(({ properties }) => properties!.publicKey)
      const show = (nodes: MeshNode[], own: string[] = []) =>
        layer.setNodes(nodes, HEARD_AT, HEARD_AT, new Set(own))
      return { map, layer, counts, grouped, show }
    }

    it('are one count, with a node by itself left as it is', () => {
      const { map, counts, grouped, show } = layerAt(6)
      show([meshNode('a', SUMMIT), meshNode('b', BESIDE), meshNode('c', FAR)])
      expect(counts()).toEqual(['2'])
      expect(grouped()).toEqual(['a', 'b'])
      const { geometry } = map.featuresOf(MESH_LAYER.nodeGroups)[0]!
      const [longitude, latitude] = (geometry as GeoJSON.Point).coordinates
      expect(longitude).toBeCloseTo(-2.00005, 6)
      expect(latitude).toBeCloseTo(54.00005, 6)
      expect(map.layers.get(MESH_LAYER.nodeNames)).toMatchObject({
        filter: ['!', ['get', 'grouped']],
      })
    })

    it.each([
      [99, '99'],
      [100, '99+'],
    ])('are counted, %i as %s', (count, written) => {
      const { counts, show } = layerAt(6)
      show(Array.from({ length: count }, (_, index) => meshNode(`n${index}`, SUMMIT)))
      expect(counts()).toEqual([written])
    })

    it('come apart at zoom 11, where every node is drawn, and go back again', () => {
      const { map, counts, grouped, show } = layerAt(10.9)
      show([meshNode('a', SUMMIT), meshNode('b', BESIDE)])
      expect(counts()).toEqual(['2'])
      map.zoom = 11
      map.fire('moveend')
      expect([counts(), grouped()]).toEqual([[], []])
      map.zoom = 8
      map.fire('moveend')
      expect(counts()).toEqual(['2'])
    })

    it('aren’t worked out again when the map only moves', () => {
      const { map, show } = layerAt(6)
      show([meshNode('a', SUMMIT)])
      const before = map.featuresOf(MESH_LAYER.nodes)
      map.fire('moveend')
      expect(map.featuresOf(MESH_LAYER.nodes)).toBe(before)
    })

    it('never include the operator’s own radios', () => {
      const { counts, show } = layerAt(6)
      show([meshNode('a', SUMMIT), meshNode('b', BESIDE)], ['b'])
      expect(counts()).toEqual([])
    })

    it('need more room once they are named, and more for each extra value', () => {
      // About 90 px apart at zoom 9, over one edge of a 48 px square but in one of 150 px.
      const apart = [meshNode('a', SUMMIT), meshNode('b', { ...SUMMIT, longitude: -1.88 })]
      const groupsAt = (zoom: number, fields?: Partial<MeshLabelFields>) => {
        const { counts, show } = layerAt(zoom, fields)
        show(apart)
        return counts().length
      }
      expect(groupsAt(9, { name: false })).toBe(0)
      expect(groupsAt(9)).toBe(1)
      const wider = [meshNode('a', SUMMIT), meshNode('b', { ...SUMMIT, longitude: -1.7 })]
      const { counts, show } = layerAt(9)
      show(wider)
      expect(counts()).toEqual([])
      const all = layerAt(9, { role: true, heard: true, key: true, position: true })
      all.show(wider)
      expect(all.counts()).toEqual(['2'])
    })

    it('are drawn by themselves while chosen', () => {
      const { map, layer } = layerAt(6)
      layer.setChosen('a')
      expect(map.filters.get(MESH_LAYER.nodes)).toEqual(drawnApart('a'))
      layer.setChosen(null)
      expect(map.filters.get(MESH_LAYER.nodes)).toEqual(drawnApart(null))
    })

    it('open up when their count is clicked, and show that it can be', () => {
      const { map, layer } = layerAt(6)
      const click = (features: Parameters<FakeMeshMap['fire']>[2]) =>
        map.fire('click', MESH_LAYER.nodeGroups, features)
      const count = {
        source: MESH_LAYER.nodeGroups,
        properties: {},
        geometry: { type: 'Point' as const, coordinates: [-2, 54] },
      }
      click({ features: [count] })
      expect(map.easeTo).toHaveBeenLastCalledWith({ center: [-2, 54], zoom: 9, duration: 300 })
      map.zoom = 8.5
      click({ features: [count] })
      expect(map.easeTo).toHaveBeenLastCalledWith(expect.objectContaining({ zoom: 10.5 }))
      click({})
      expect(map.easeTo).toHaveBeenCalledTimes(2)

      map.fire('mouseenter', MESH_LAYER.nodeGroups)
      expect(map.canvas.style.cursor).toBe('pointer')
      map.fire('mouseleave', MESH_LAYER.nodeGroups)
      expect(map.canvas.style.cursor).toBe('')

      layer.detach()
      click({ features: [count] })
      expect(map.easeTo).toHaveBeenCalledTimes(2)
    })
  })
})
