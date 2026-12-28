import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { axe } from 'jest-axe'
import MeshWorkspace from '@sentinel/meshcore/MeshWorkspace.vue'
import { fakeElementSize } from '@sentinel/meshcore/testing/elementSize'
import { useThemeStore } from '@sentinel/shell-api/stores/theme'
import CommsMeshWorkspace from './CommsMeshWorkspace.vue'
import { MESH_KEY_BUTTON_ID, MESH_KEY_ID } from './constants/meshKey'
import { useCommsStore } from './stores/comms'

/**
 * What goes over the mesh's map, as COMMS hosts it. What matters: it follows the map's theme,
 * keeps the height the operator chose, moves the map's credit out from under it, and never leaves
 * the keyboard nowhere when the key is put away.
 */

let wrapper: VueWrapper
let keyButton: HTMLButtonElement
let layout: ReturnType<typeof fakeElementSize>
const workspace = () => wrapper.getComponent(MeshWorkspace)
const key = () => document.getElementById(MESH_KEY_ID)
const footCover = () => document.documentElement.style.getPropertyValue('--map-foot-cover')

beforeEach(async () => {
  setActivePinia(createPinia())
  layout = fakeElementSize(1_200, 320)
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ packets: [], hasMore: false, nextUntil: null })),
  )
  keyButton = document.createElement('button')
  keyButton.id = MESH_KEY_BUTTON_ID
  document.body.append(keyButton)
  wrapper = mount(CommsMeshWorkspace, {
    props: {
      status: null,
      isKeyShown: false,
      'onUpdate:isKeyShown': (isKeyShown: boolean) => wrapper.setProps({ isKeyShown }),
    },
    attachTo: document.body,
  })
  await flushPromises()
})
afterEach(() => {
  wrapper.unmount()
  keyButton.remove()
  vi.unstubAllGlobals()
})

describe('CommsMeshWorkspace', () => {
  it('is drawn for the map’s theme', async () => {
    const themeStore = useThemeStore()
    themeStore.setMapTheme('light')
    await flushPromises()
    expect(workspace().props('ground')).toBe('bright')
    themeStore.setMapTheme('night')
    await flushPromises()
    expect(workspace().props('ground')).toBe('night')
  })

  it('suits its height to the screen until one is chosen, which is kept', async () => {
    const commsStore = useCommsStore()
    expect(workspace().props('panelHeight')).toBeNull()
    workspace().vm.$emit('update:panelHeight', 420)
    await flushPromises()
    expect(commsStore.meshPanelHeight).toBe(420)
    expect(workspace().props('panelHeight')).toBe(420)
    workspace().vm.$emit('update:panelHeight', null)
    await flushPromises()
    expect(commsStore.meshPanelHeight).toBe(0)
    expect(workspace().props('panelHeight')).toBeNull()
  })

  it('says how much of the map it covers, for as long as it is there', async () => {
    expect(footCover()).toBe('320px')
    layout.resize({ height: 36 })
    await flushPromises()
    expect(footCover()).toBe('36px')
    wrapper.unmount()
    expect(footCover()).toBe('')
  })

  it('gives the keyboard back to the key’s button when Escape puts the key away', async () => {
    await wrapper.setProps({ isKeyShown: true })
    expect(document.activeElement).not.toBe(keyButton)
    key()!.focus()
    key()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await flushPromises()
    expect(key()).toBeNull()
    expect(document.activeElement).toBe(keyButton)
  })

  it('leaves the keyboard alone when the key goes without it', async () => {
    await wrapper.setProps({ isKeyShown: true })
    const tab = wrapper.get<HTMLElement>('[role="tab"]').element
    tab.focus()
    await wrapper.setProps({ isKeyShown: false })
    await flushPromises()
    expect(key()).toBeNull()
    expect(document.activeElement).toBe(tab)
  })

  it('has no accessibility violations, with the key or without', async () => {
    expect(await axe(wrapper.element)).toHaveNoViolations()
    await wrapper.setProps({ isKeyShown: true })
    expect(await axe(wrapper.element)).toHaveNoViolations()
  })
})
