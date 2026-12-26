import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { axe } from 'jest-axe'
import * as settingsApi from '@sentinel/shell-api/services/settingsApi'
import { useCommsStore } from '../stores/comms'
import CommsMeshNodesShownControl from './CommsMeshNodesShownControl.vue'

vi.mock('@sentinel/shell-api/services/settingsApi', () => ({
  put: vi.fn(),
  getNamespace: vi.fn(),
}))

async function mountControl() {
  const wrapper = mount(CommsMeshNodesShownControl)
  await flushPromises()
  return { wrapper, input: wrapper.get('input') }
}

describe('CommsMeshNodesShownControl', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
    vi.clearAllMocks()
    vi.mocked(settingsApi.getNamespace).mockResolvedValue(null)
  })

  const shown = ({ wrapper, input }: Awaited<ReturnType<typeof mountControl>>) =>
    `${input.element.value} ${wrapper.get('[role="combobox"]').text()}`

  async function chooseUnit(wrapper: VueWrapper, label: string) {
    const option = wrapper.findAll('[role="option"]').find((entry) => entry.text() === label)!
    await option.trigger('mousedown')
  }

  it('starts at an hour', async () => {
    expect(shown(await mountControl())).toBe('1 hours')
  })

  it.each([
    [1, '1 minutes'],
    [90, '90 minutes'],
    [120, '2 hours'],
    [20_160, '14 days'],
  ])('shows a saved %i minutes as %s', async (meshNodesShownMinutes, text) => {
    vi.mocked(settingsApi.getNamespace).mockResolvedValue({ meshNodesShownMinutes })
    expect(shown(await mountControl())).toBe(text)
  })

  it('ignores a saved time that can’t be right', async () => {
    vi.mocked(settingsApi.getNamespace).mockResolvedValue({ meshNodesShownMinutes: 0 })
    expect(shown(await mountControl())).toBe('1 hours')
  })

  it('changes the map at once, and is saved on APPLY', async () => {
    const { wrapper, input } = await mountControl()
    await chooseUnit(wrapper, 'days')
    expect(useCommsStore().meshNodesShownMinutes).toBe(1_440)
    await input.setValue('2')
    expect(useCommsStore().meshNodesShownMinutes).toBe(2_880)
    expect(settingsApi.put).not.toHaveBeenCalled()
    await (wrapper.emitted('stage')!.at(-1)![0] as () => unknown)()
    expect(settingsApi.put).toHaveBeenCalledExactlyOnceWith('comms', 'meshNodesShownMinutes', 2_880)
  })

  it('leaves the time as typed, though a longer unit would fit', async () => {
    const control = await mountControl()
    await chooseUnit(control.wrapper, 'minutes')
    await control.input.setValue('60')
    expect(shown(control)).toBe('60 minutes')
  })

  it.each(['0', '337', '', '1.5', '-1'])('refuses “%s” hours', async (amount) => {
    const { wrapper, input } = await mountControl()
    await input.setValue(amount)
    expect(input.attributes('aria-invalid')).toBe('true')
    expect(wrapper.emitted('stage')).toBeUndefined()
  })

  it('refuses a unit that makes the time too long, until the number fits', async () => {
    const { wrapper, input } = await mountControl()
    await input.setValue('20')
    await chooseUnit(wrapper, 'days')
    expect(input.attributes('aria-invalid')).toBe('true')
    expect(useCommsStore().meshNodesShownMinutes).toBe(20 * 60)
    await input.setValue('2')
    expect(input.attributes('aria-invalid')).not.toBe('true')
    expect(useCommsStore().meshNodesShownMinutes).toBe(2 * 1_440)
  })

  it('applies on Enter', async () => {
    const { wrapper, input } = await mountControl()
    await input.trigger('keydown.enter')
    expect(wrapper.emitted('commit')).toHaveLength(1)
  })

  it('is accessible', async () => {
    const { wrapper } = await mountControl()
    const results = await axe(wrapper.element, { rules: { region: { enabled: false } } })
    expect(results).toHaveNoViolations()
  })
})
