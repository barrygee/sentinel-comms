import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { axe } from 'jest-axe'
import MeshWorkspace from '@sentinel/meshcore/MeshWorkspace.vue'
import { useThemeStore } from '@sentinel/shell-api/stores/theme'
import CommsMeshWorkspace from './CommsMeshWorkspace.vue'
import { MESH_KEY_BUTTON_ID, MESH_KEY_ID } from './constants/meshKey'

/**
 * What goes over the mesh's map, as COMMS hosts it. What matters: it follows the map's theme, and
 * never leaves the keyboard nowhere when the key is put away.
 */

let wrapper: VueWrapper
let keyButton: HTMLButtonElement
const workspace = () => wrapper.getComponent(MeshWorkspace)
const key = () => document.getElementById(MESH_KEY_ID)

beforeEach(async () => {
  setActivePinia(createPinia())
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
    const elsewhere = document.createElement('button')
    document.body.append(elsewhere)
    elsewhere.focus()
    await wrapper.setProps({ isKeyShown: false })
    await flushPromises()
    expect(key()).toBeNull()
    expect(document.activeElement).toBe(elsewhere)
    elsewhere.remove()
  })

  it('has no accessibility violations, with the key or without', async () => {
    expect(await axe(wrapper.element)).toHaveNoViolations()
    await wrapper.setProps({ isKeyShown: true })
    expect(await axe(wrapper.element)).toHaveNoViolations()
  })
})
