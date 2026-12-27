import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { axe } from 'jest-axe'
import MeshPanel from '@sentinel/meshcore/panel/MeshPanel.vue'
import { fakeElementSize } from '@sentinel/meshcore/testing/elementSize'
import { meshSending } from '@sentinel/meshcore/testing/meshFixtures'
import { useThemeStore } from '@sentinel/shell-api/stores/theme'
import CommsMeshPanel from './CommsMeshPanel.vue'
import { COMMS_MESH_PANEL_ID } from './composables/commsMapCover'
import { useCommsStore } from './stores/comms'

/**
 * The mesh's panel as COMMS hosts it. What matters: it follows the map's theme,
 * keeps the height the operator chose, and moves the map's credit out from under it.
 */

let wrapper: VueWrapper
let layout: ReturnType<typeof fakeElementSize>
const panel = () => wrapper.getComponent(MeshPanel)
const footCover = () => document.documentElement.style.getPropertyValue('--map-foot-cover')

/** The API with nothing heard and nothing written yet. */
async function answer(url: unknown): Promise<Response> {
  const path = String(url)
  if (path.includes('/packets')) {
    return Response.json({ packets: [], hasMore: false, nextUntil: null })
  }
  if (path.includes('/messages')) return Response.json({ messages: [] })
  return Response.json(meshSending())
}

beforeEach(async () => {
  setActivePinia(createPinia())
  layout = fakeElementSize(1_200, 320)
  vi.stubGlobal('fetch', vi.fn(answer))
  wrapper = mount(CommsMeshPanel, { props: { status: null }, attachTo: document.body })
  await flushPromises()
})
afterEach(() => {
  wrapper.unmount()
  vi.unstubAllGlobals()
})

describe('CommsMeshPanel', () => {
  it('is drawn for the map’s theme', async () => {
    const themeStore = useThemeStore()
    themeStore.setMapTheme('light')
    await flushPromises()
    expect(panel().props('ground')).toBe('bright')
    themeStore.setMapTheme('night')
    await flushPromises()
    expect(panel().props('ground')).toBe('night')
  })

  it('suits its height to the screen until the operator chooses one, which is kept', async () => {
    const commsStore = useCommsStore()
    expect(panel().props('height')).toBeNull()
    panel().vm.$emit('update:height', 280)
    await flushPromises()
    expect(commsStore.meshPanelHeight).toBe(280)
    expect(panel().props('height')).toBe(280)
    panel().vm.$emit('update:height', null)
    await flushPromises()
    expect(commsStore.meshPanelHeight).toBe(0)
    expect(panel().props('height')).toBeNull()
  })

  it('says how much of the map’s foot it covers, for as long as it is there', async () => {
    expect(panel().attributes('id')).toBe(COMMS_MESH_PANEL_ID)
    expect(footCover()).toBe('320px')
    layout.resize({ height: 36 })
    await flushPromises()
    expect(footCover()).toBe('36px')
    wrapper.unmount()
    expect(footCover()).toBe('')
  })

  it('has no accessibility violations', async () => {
    expect(await axe(wrapper.element)).toHaveNoViolations()
  })
})
