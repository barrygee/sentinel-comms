import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { axe } from 'jest-axe'
import MeshInformation from './legend/MeshInformation.vue'
import MeshWorkspace from './MeshWorkspace.vue'

/**
 * What goes over the mesh's map. What matters: the key is there when the host asks, and can be put
 * away from the keyboard.
 */

let workspace: VueWrapper
const key = () => workspace.findComponent(MeshInformation)

beforeEach(async () => {
  setActivePinia(createPinia())
  workspace = mount(MeshWorkspace, {
    props: {
      status: null,
      ground: 'mint',
      keyId: 'the-key',
      isKeyShown: false,
    },
    attachTo: document.body,
  })
  await flushPromises()
})
afterEach(() => {
  workspace.unmount()
})

describe('MeshWorkspace', () => {
  it('has the key only while the host shows it, under the id its button names', async () => {
    expect(key().exists()).toBe(false)
    await workspace.setProps({ isKeyShown: true })
    expect(key().props()).toEqual({ status: null, ground: 'mint' })
    expect(key().attributes('id')).toBe('the-key')
  })

  it('asks for the key to be put away on Escape, and on no other key', async () => {
    await workspace.setProps({ isKeyShown: true })
    await key().trigger('keydown', { key: 'ArrowDown' })
    expect(workspace.emitted('update:isKeyShown')).toBeUndefined()
    await key().trigger('keydown', { key: 'Escape' })
    expect(workspace.emitted('update:isKeyShown')).toEqual([[false]])
  })

  it('has no accessibility violations with the key open', async () => {
    await workspace.setProps({ isKeyShown: true })
    expect(await axe(workspace.element)).toHaveNoViolations()
  })
})
