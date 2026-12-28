import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { mount } from '@vue/test-utils'
import { dateAndTime } from '../log/packetText'
import { useMeshLogStore } from '../stores/meshLogStore'
import { useMeshPaneStore } from '../stores/meshPaneStore'
import { useMeshStore } from '../stores/meshStore'
import { HEARD_AT, meshNode } from '../testing/meshFixtures'
import MeshNodeList from './MeshNodeList.vue'

/**
 * The map's nodes as a list. What matters: every node is here, placed or not,
 * in an order that holds still, and each leads to its packets and its place.
 */

const NODES = [
  meshNode('bb', { name: 'Hilltop', latitude: 54.1, longitude: -2 }),
  meshNode('aa', {
    name: 'Alice',
    role: 'companion',
    latitude: null,
    longitude: null,
    firstHeardAt: HEARD_AT - 5_000,
    lastActiveAt: HEARD_AT - 120_000,
  }),
]

function mountList(nodes = NODES) {
  const mesh = useMeshStore()
  mesh.setNodes(nodes)
  mesh.now = HEARD_AT
  const list = mount(MeshNodeList, { props: { searchText: '', ground: 'dark' } })
  const headers = () => list.findAll('.mesh-disclosure-row-header')
  const button = (name: string) => list.findAll('button').find((found) => found.text() === name)
  return {
    list,
    headers,
    button,
    mesh,
    names: () => list.findAll('.mesh-node-row-name').map((name) => name.text()),
  }
}

describe('MeshNodeList', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('lists every node by name, with its role and when it was last active', () => {
    const { headers, names } = mountList()
    expect(names()).toEqual(['Alice', 'Hilltop'])
    expect(headers()[0]!.text()).toBe('AliceCompanion · active 2 min ago')
    expect(headers()[1]!.text()).toBe('HilltopRepeater · active just now')
  })

  it('shows each node’s dot in the colour it has on the map', async () => {
    const { list } = mountList()
    const colours = () =>
      list.findAll('.mesh-symbol-icon').map((icon) => (icon.element as SVGElement).style.color)
    // Alice, a companion, then Hilltop, a repeater.
    expect(colours()).toEqual(['rgb(255, 255, 255)', 'rgb(255, 255, 255)'])
    await list.setProps({ ground: 'mint' })
    expect(colours()).toEqual(['rgb(0, 170, 255)', 'rgb(157, 194, 171)'])
    await list.setProps({ ground: 'bright' })
    // Black on that map, which would be lost on the dark panel.
    expect(colours()).toEqual(['rgb(255, 255, 255)', 'rgb(255, 255, 255)'])
    await list.setProps({ ground: 'night' })
    expect(colours()).toEqual(['rgb(168, 168, 168)', 'rgb(168, 168, 168)'])
  })

  it('finds nodes, and says when there are none', async () => {
    const { list, names } = mountList()
    const status = () => list.get('[role="status"]').text()
    expect(status()).toBe('')
    await list.setProps({ searchText: 'hill' })
    expect(names()).toEqual(['Hilltop'])
    await list.setProps({ searchText: 'nobody' })
    expect(names()).toEqual([])
    expect(status()).toBe('No node matches.')
    useMeshStore().setNodes([])
    await list.vm.$nextTick()
    expect(status()).toBe('No nodes heard yet.')
  })

  it('finds a node without a name by the start of its key', async () => {
    const { list, names } = mountList([
      meshNode('ab12', { name: null }),
      meshNode('cd34', { name: null }),
    ])
    await list.setProps({ searchText: 'AB' })
    expect(names()).toEqual(['ab12'])
  })

  it('opens one node at a time, with what is known of it', async () => {
    const { list, headers } = mountList()
    const facts = () => list.findAll('dd').map((fact) => fact.text())
    await headers()[0]!.trigger('click')
    expect(facts()).toEqual([
      'Not given',
      dateAndTime(HEARD_AT),
      dateAndTime(HEARD_AT - 5_000),
      'aa',
    ])
    await headers()[1]!.trigger('click')
    expect(facts()[0]).toBe('54.10000, -2.00000')
    expect(facts()).toHaveLength(4)
    await headers()[1]!.trigger('click')
    expect(facts()).toEqual([])
  })

  it.each([
    ['All', { node: 'aa', sender: null, via: null, receiver: null }],
    ['Sent', { node: null, sender: 'aa', via: null, receiver: null }],
    ['Passed on', { node: null, sender: null, via: 'aa', receiver: null }],
    ['Received', { node: null, sender: null, via: null, receiver: 'aa' }],
  ])('lists only the packets asked for with %s', async (name, expected) => {
    const log = useMeshLogStore()
    log.toggleKind('trace')
    log.filterByNode('sender', 'bb')
    const { headers, button } = mountList()
    await headers()[0]!.trigger('click')
    await button(name)!.trigger('click')
    expect(log.nodeFilters).toEqual(expected)
    expect(log.kinds).toEqual([])
    expect(useMeshPaneStore().openPane).toBe('traffic')
  })

  it('shows a node on the map when its place is known', async () => {
    const { list, headers, button, mesh } = mountList()
    const onRequest = vi.fn()
    mesh.onMapRequest(onRequest)
    await headers()[0]!.trigger('click')
    expect(button('Show on map')).toBeUndefined()
    await headers()[1]!.trigger('click')
    await button('Show on map')!.trigger('click')
    expect(onRequest).toHaveBeenCalledExactlyOnceWith({ kind: 'locate', position: [-2, 54.1] })
    // So that a host whose list covers the map can put it away.
    expect(list.emitted('locate')).toHaveLength(1)
  })

  it('lists a hundred nodes, and more on request', async () => {
    const { names, button } = mountList(
      Array.from({ length: 101 }, (_unused, index) => meshNode(`k${index}`)),
    )
    expect(names()).toHaveLength(100)
    await button('Show more')!.trigger('click')
    expect(names()).toHaveLength(101)
    expect(button('Show more')).toBeUndefined()
  })
})
