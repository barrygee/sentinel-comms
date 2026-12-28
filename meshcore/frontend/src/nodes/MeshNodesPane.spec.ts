import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { mount, type VueWrapper } from '@vue/test-utils'
import { axe } from 'jest-axe'
import { useMeshStore } from '../stores/meshStore'
import { HEARD_AT, meshNode } from '../testing/meshFixtures'
import MeshNodeList from './MeshNodeList.vue'
import MeshNodesPane from './MeshNodesPane.vue'

/**
 * The nodes with the search over them. What matters: the search reaches the list, and the host
 * hears when a node is to be seen on the map.
 */

let pane: VueWrapper
const names = () => pane.findAll('.mesh-node-row-name').map((name) => name.text())

beforeEach(() => {
  setActivePinia(createPinia())
  const mesh = useMeshStore()
  mesh.setNodes([
    meshNode('aa', { name: 'Alice' }),
    meshNode('bb', { name: 'Hilltop', latitude: 54.1, longitude: -2 }),
  ])
  mesh.now = HEARD_AT
  pane = mount(MeshNodesPane, { props: { ground: 'mint' }, attachTo: document.body })
})
afterEach(() => {
  pane.unmount()
})

describe('MeshNodesPane', () => {
  it('lists the nodes for the map on screen, and looks through them', async () => {
    expect(pane.getComponent(MeshNodeList).props('ground')).toBe('mint')
    expect(names()).toEqual(['Alice', 'Hilltop'])
    const search = pane.get('input[type="search"]')
    expect(search.attributes('aria-label')).toBe('Search nodes')
    await search.setValue('hill')
    expect(names()).toEqual(['Hilltop'])
  })

  it('tells the host when a node is to be seen on the map', async () => {
    await pane.findAll('.mesh-disclosure-row-header')[1]!.trigger('click')
    expect(pane.emitted('locate')).toBeUndefined()
    await pane.get('.mesh-node-row-locate').trigger('click')
    expect(pane.emitted('locate')).toHaveLength(1)
  })

  it('has no accessibility violations, with a node open', async () => {
    await pane.findAll('.mesh-disclosure-row-header')[1]!.trigger('click')
    expect(await axe(pane.element)).toHaveNoViolations()
  })
})
