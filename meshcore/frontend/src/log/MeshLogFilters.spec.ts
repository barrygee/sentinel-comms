import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { axe } from 'jest-axe'
import { MESH_PACKET_SYMBOLS } from '../map/meshSymbols'
import { useMeshLogStore } from '../stores/meshLogStore'
import { useMeshStore } from '../stores/meshStore'
import { HEARD_AT, meshNode } from '../testing/meshFixtures'
import { clickOption, openOptions, optionLabel } from '../testing/selectMenus'
import MeshLogFilters from './MeshLogFilters.vue'

/**
 * The packet filters. What matters: each picker sets its own filter, every node
 * is offered, latest active first, and the folded header says when filters are on.
 */

const NODES = [
  meshNode('aa11', { name: 'Coast Relay', lastActiveAt: HEARD_AT + 2 }),
  meshNode('bb22', { name: 'Dale Relay', lastActiveAt: HEARD_AT + 1 }),
  meshNode('cc33', { name: null, role: 'sensor' }),
]

enableAutoUnmount(afterEach)

async function mountFilters() {
  const filters = mount(MeshLogFilters, { attachTo: document.body })
  await filters.get('button[aria-expanded]').trigger('click')
  const picker = (name: string) => filters.get(`[role="combobox"][aria-label="${name}"]`)
  const button = (name: string) => filters.findAll('button').find((found) => found.text() === name)
  return { filters, picker, button, log: useMeshLogStore() }
}

describe('MeshLogFilters', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    useMeshStore().setNodes(NODES)
    document.body.innerHTML = ''
  })

  it('stays folded until wanted, and says how many filters are on', async () => {
    const filters = mount(MeshLogFilters)
    const header = filters.get('button[aria-expanded]')
    expect(header.attributes('aria-expanded')).toBe('false')
    expect(header.text()).toBe('Filter traffic')
    useMeshLogStore().filterByNode('via', 'aa11')
    await filters.vm.$nextTick()
    expect(header.text()).toBe('Filter traffic (1 on)')
  })

  it.each([
    ['Node', 'node'],
    ['Sender', 'sender'],
    ['Via', 'via'],
    ['Receiver', 'receiver'],
  ] as const)('sets the filter its picker is labelled for: %s', async (name, filter) => {
    const { picker, log } = await mountFilters()
    expect(picker(name).text()).toBe('Any node')
    await picker(name).trigger('click')
    await clickOption('Coast Relay')
    expect(log.nodeFilters[filter]).toBe('aa11')
    expect(log.activeFilterCount).toBe(1)
    expect(picker(name).text()).toBe('Coast Relay')
    await picker(name).trigger('click')
    await clickOption('Any node')
    expect(log.nodeFilters[filter]).toBeNull()
  })

  it('offers any node, then each by name or key with its role, latest active first', async () => {
    const { picker } = await mountFilters()
    await picker('Sender').trigger('click')
    expect(openOptions().map(optionLabel)).toEqual([
      'Any node',
      'Coast Relay',
      'Dale Relay',
      'cc33',
    ])
    const details = openOptions().map(
      (option) => option.querySelector('.base-select-menu-option-detail')?.textContent,
    )
    expect(details).toEqual([undefined, 'Repeater', 'Repeater', 'Sensor'])
  })

  it('shows the key of a chosen node it doesn’t know', async () => {
    useMeshLogStore().filterByNode('sender', '0123456789')
    const { picker } = await mountFilters()
    expect(picker('Sender').text()).toBe('01234567')
  })

  it('switches kinds of packet on and off, or back to all', async () => {
    const { button, log } = await mountFilters()
    expect(button('All types')!.attributes('aria-pressed')).toBe('true')
    for (const { label } of Object.values(MESH_PACKET_SYMBOLS)) {
      expect(button(label)!.attributes('aria-pressed')).toBe('false')
    }
    await button(MESH_PACKET_SYMBOLS.trace.label)!.trigger('click')
    expect(log.kinds).toEqual(['trace'])
    expect(button(MESH_PACKET_SYMBOLS.trace.label)!.attributes('aria-pressed')).toBe('true')
    expect(button('All types')!.attributes('aria-pressed')).toBe('false')
    await button('All types')!.trigger('click')
    expect(log.kinds).toEqual([])
  })

  it('clears every filter at once, offering to only when one is on', async () => {
    const { filters, button, log } = await mountFilters()
    expect(button('Clear filters')).toBeUndefined()
    log.toggleKind('trace')
    log.filterByNode('via', 'aa11')
    await filters.vm.$nextTick()
    await button('Clear filters')!.trigger('click')
    expect(log.activeFilterCount).toBe(0)
  })

  it('has no accessibility violations while choosing', async () => {
    const { filters, picker } = await mountFilters()
    await picker('Sender').trigger('click')
    expect(openOptions()).toHaveLength(4)
    expect(await axe(filters.element)).toHaveNoViolations()
  })
})
