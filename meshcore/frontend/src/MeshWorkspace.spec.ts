import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { axe } from 'jest-axe'
import MeshInformation from './legend/MeshInformation.vue'
import MeshWorkspace from './MeshWorkspace.vue'
import MeshPanel from './panel/MeshPanel.vue'
import { fakeElementSize } from './testing/elementSize'
import { meshPacketPage } from './testing/meshFixtures'

/**
 * What goes over the mesh's map, together. What matters: the key is there when the host asks and
 * can be put away from the keyboard, and the host hears how much of the map is covered.
 */

const HEIGHT = 700
let workspace: VueWrapper
let layout: ReturnType<typeof fakeElementSize>
const key = () => workspace.findComponent(MeshInformation)

beforeEach(async () => {
  setActivePinia(createPinia())
  layout = fakeElementSize(1_200, HEIGHT)
  workspace = mount(MeshWorkspace, {
    props: {
      api: { listPackets: async () => meshPacketPage(), getPacket: vi.fn() },
      status: null,
      ground: 'mint',
      keyId: 'the-key',
      panelHeight: null,
      isKeyShown: false,
    },
    attachTo: document.body,
  })
  await flushPromises()
})
afterEach(() => {
  workspace.unmount()
  vi.unstubAllGlobals()
})

describe('MeshWorkspace', () => {
  it('has the panel, for the map on screen, at the height the host is asked for', () => {
    const panel = workspace.getComponent(MeshPanel)
    expect(panel.props()).toMatchObject({ status: null, ground: 'mint', height: null })
    panel.vm.$emit('update:height', 280)
    expect(workspace.emitted('update:panelHeight')).toEqual([[280]])
  })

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

  it('says how much of the map’s foot the panel covers, whenever that changes', async () => {
    expect(workspace.emitted('cover')!.at(-1)).toEqual([HEIGHT])
    layout.resize({ height: 44 })
    await flushPromises()
    expect(workspace.emitted('cover')!.at(-1)).toEqual([44])
  })

  it('has no accessibility violations with the key open', async () => {
    await workspace.setProps({ isKeyShown: true })
    expect(await axe(workspace.element)).toHaveNoViolations()
  })
})
