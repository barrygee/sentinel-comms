import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { axe } from 'jest-axe'
import { useMeshLogStore } from '../stores/meshLogStore'
import { useMeshStore } from '../stores/meshStore'
import { fakeElementSize } from '../testing/elementSize'
import { meshNode } from '../testing/meshFixtures'
import MeshPanel from './MeshPanel.vue'

/**
 * The nodes under the map. What matters: folded, it still says what is in it and how to open it,
 * and open, it never takes the whole map.
 */

const WIDE = 1_200
const NARROW = 375
const ROOM_HEIGHT = 800

let panel: VueWrapper
let layout: ReturnType<typeof fakeElementSize>

async function mountPanel({ isOpen = true, height = null as number | null } = {}): Promise<void> {
  layout = fakeElementSize(WIDE, ROOM_HEIGHT)
  if (isOpen) useMeshLogStore().isPanelOpen = true
  panel = mount(MeshPanel, { props: { ground: 'dark', height }, attachTo: document.body })
  await flushPromises()
}
const button = (name: string) =>
  panel.findAll('button').find((found) => found.attributes('aria-label') === name)!
const nodeRows = () => panel.findAll('.mesh-node-list li')
const shownHeight = () => (panel.element as HTMLElement).style.height

beforeEach(() => {
  setActivePinia(createPinia())
  useMeshStore().setNodes([meshNode('ab', { name: 'Hilltop' }), meshNode('cd', { name: 'Shed' })])
})
afterEach(() => {
  panel.unmount()
  vi.unstubAllGlobals()
})

describe('folding', () => {
  it('starts as a bar that says how many nodes there are, and opens', async () => {
    await mountPanel({ isOpen: false })
    expect(panel.get('h2').text()).toBe('Nodes 2')
    expect(shownHeight()).toBe('')
    expect(panel.find('input').exists()).toBe(false)
    expect(panel.find('[role="separator"]').exists()).toBe(false)
    expect(nodeRows()).toHaveLength(0)
    expect(button('Open panel').attributes('aria-expanded')).toBe('false')
    await button('Open panel').trigger('click')
    expect(nodeRows()).toHaveLength(2)
    const fold = button('Fold panel')
    expect(fold.attributes('aria-expanded')).toBe('true')
    expect(fold.attributes('aria-controls')).toBe(
      panel.get('.mesh-panel-contents').attributes('id'),
    )
    await fold.trigger('click')
    expect(nodeRows()).toHaveLength(0)
  })
})

describe('the search', () => {
  it('looks through the nodes', async () => {
    await mountPanel()
    const search = panel.get('input[type="search"]')
    expect(search.attributes('aria-label')).toBe('Search nodes')
    await search.setValue('hill')
    expect(nodeRows().map((row) => row.text())).toEqual([expect.stringContaining('Hilltop')])
  })
})

describe('its height', () => {
  it.each([
    ['suits a wide screen', WIDE, 800, '336px'],
    ['stops growing on a tall wide screen', WIDE, 1_200, '360px'],
    ['is more of a phone', NARROW, 700, '378px'],
    ['keeps some rows in sight on a short screen', WIDE, 400, '230px'],
    ['is never more than three quarters of the map', NARROW, 280, '210px'],
  ])('%s', async (_label, width, roomHeight, expected) => {
    await mountPanel()
    layout.resize({ width, height: roomHeight })
    await flushPromises()
    expect(shownHeight()).toBe(expected)
  })

  it.each([
    [400, '400px'],
    [20, '150px'],
    [5_000, '600px'],
  ])('is what the operator chose, within reason: %i', async (height, expected) => {
    await mountPanel({ height })
    expect(shownHeight()).toBe(expected)
  })

  it('is asked of the host when the edge is moved', async () => {
    await mountPanel({ height: 400 })
    await panel.get('[role="separator"]').trigger('keydown', { key: 'ArrowUp' })
    expect(panel.emitted('update:height')).toEqual([[430]])
  })
})

it('has no accessibility violations, folded or open', async () => {
  await mountPanel({ isOpen: false })
  expect(await axe(panel.element)).toHaveNoViolations()
  await button('Open panel').trigger('click')
  expect(await axe(panel.element)).toHaveNoViolations()
})
