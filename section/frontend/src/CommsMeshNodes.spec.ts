import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { axe } from 'jest-axe'
import MeshNodesPane from '@sentinel/meshcore/nodes/MeshNodesPane.vue'
import { useMeshPaneStore } from '@sentinel/meshcore/stores/meshPaneStore'
import { shownSidebarPane } from '@sentinel/shell-api/composables/shownSidebarPane'
import { useThemeStore } from '@sentinel/shell-api/stores/theme'
import CommsMeshNodes from './CommsMeshNodes.vue'

/**
 * The mesh's nodes in the sidebar's FILTER pane. What matters: they are there only while NODES is
 * chosen and the pane is on screen, and on a phone a node shown on the map can be seen.
 */

let wrapper: VueWrapper
let sidebarPane: HTMLElement
const hideRequested = vi.fn()
const pane = () => wrapper.findComponent(MeshNodesPane)

beforeEach(async () => {
  setActivePinia(createPinia())
  sidebarPane = document.createElement('div')
  sidebarPane.id = 'msb-pane-search'
  document.body.append(sidebarPane)
  shownSidebarPane.value = 'search'
  document.addEventListener('sentinel:hide-sidebar', hideRequested)
  useThemeStore().setMapTheme('light')
  useMeshPaneStore().openPane = 'nodes'
  wrapper = mount(CommsMeshNodes)
  await flushPromises()
})
afterEach(() => {
  wrapper.unmount()
  sidebarPane.remove()
  shownSidebarPane.value = null
  document.removeEventListener('sentinel:hide-sidebar', hideRequested)
  hideRequested.mockReset()
  vi.unstubAllGlobals()
})

describe('CommsMeshNodes', () => {
  it('fills the FILTER pane while NODES is chosen, for the map’s theme', async () => {
    expect(sidebarPane.contains(pane().element)).toBe(true)
    expect(pane().props('ground')).toBe('bright')
    for (const otherPane of ['traffic', null] as const) {
      useMeshPaneStore().openPane = otherPane
      await flushPromises()
      expect(pane().exists()).toBe(false)
    }
  })

  it.each([null, 'alerts'] as const)('makes way while the sidebar shows %s', async (shownPane) => {
    shownSidebarPane.value = shownPane
    await flushPromises()
    expect(pane().exists()).toBe(false)
  })

  it.each([
    ['puts the sidebar away for a node on the map it covers', true, 1],
    ['stays for a node on the map beside it', false, 0],
  ])('%s', (_label, coversMap, expectedRequests) => {
    vi.stubGlobal('matchMedia', () => ({ matches: !coversMap }))
    pane().vm.$emit('locate')
    expect(hideRequested).toHaveBeenCalledTimes(expectedRequests)
  })

  it('has no accessibility violations', async () => {
    expect(await axe(sidebarPane)).toHaveNoViolations()
  })
})
