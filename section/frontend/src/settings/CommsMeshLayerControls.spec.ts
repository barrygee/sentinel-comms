import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { axe } from 'jest-axe'
import * as settingsApi from '@sentinel/shell-api/services/settingsApi'
import { useCommsStore } from '../stores/comms'
import CommsMeshLinksControl from './CommsMeshLinksControl.vue'
import CommsMeshUncertainHopsControl from './CommsMeshUncertainHopsControl.vue'

/** Settings › COMMS › MESHCORE › Mesh Links and Mesh Uncertain Hops: the map changes on APPLY, not before. */

vi.mock('@sentinel/shell-api/services/settingsApi', () => ({
  put: vi.fn(async () => undefined),
  getNamespace: vi.fn(async () => null),
}))

const CONTROLS = [
  { name: 'Mesh links', setting: 'meshLinksShown', control: CommsMeshLinksControl },
  {
    name: 'Uncertain hops',
    setting: 'meshUncertainHopsShown',
    control: CommsMeshUncertainHopsControl,
  },
] as const

describe.each(CONTROLS)('the switch for $name', ({ name, setting, control }) => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
    vi.clearAllMocks()
    vi.stubGlobal('fetch', async () => Response.json({ [setting]: false }))
  })

  async function show() {
    const wrapper = mount(control)
    await flushPromises()
    return { wrapper, toggle: wrapper.get('[role="switch"]') }
  }

  it('shows the saved choice, by name', async () => {
    const { toggle } = await show()
    expect(toggle.attributes('aria-label')).toBe(name)
    expect(toggle.attributes('aria-checked')).toBe('false')
  })

  it('has no words beside it: the setting’s title says what it is', async () => {
    const { wrapper } = await show()
    expect(wrapper.text()).toBe('')
  })

  it('stages a change, and shows it on the map only once it is applied', async () => {
    const { wrapper, toggle } = await show()
    await toggle.trigger('click')
    expect(toggle.attributes('aria-checked')).toBe('true')
    expect(useCommsStore()[setting]).toBe(false)
    expect(settingsApi.put).not.toHaveBeenCalled()
    const staged = wrapper.emitted<[() => Promise<unknown>]>('stage')!
    await staged.at(-1)![0]()
    expect(settingsApi.put).toHaveBeenCalledExactlyOnceWith('comms', setting, true)
    expect(useCommsStore()[setting]).toBe(true)
  })

  it('has no accessibility violations', async () => {
    const { wrapper } = await show()
    expect(
      await axe(wrapper.element, { rules: { region: { enabled: false } } }),
    ).toHaveNoViolations()
  })
})
