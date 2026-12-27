import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { axe } from 'jest-axe'
import * as settingsApi from '@sentinel/shell-api/services/settingsApi'
import { useCommsStore } from '../stores/comms'
import CommsMeshRetentionControl from './CommsMeshRetentionControl.vue'

vi.mock('@sentinel/shell-api/services/settingsApi', () => ({
  put: vi.fn(),
  getNamespace: vi.fn(),
}))

/**
 * How long mesh history is kept. What matters: it is this setting that is read and saved, in the
 * minutes the backend takes; the field itself is covered by `CommsMeshNodesShownControl`.
 */

async function mountControl() {
  const wrapper = mount(CommsMeshRetentionControl)
  await flushPromises()
  const input = wrapper.get<HTMLInputElement>('input[aria-label="How long mesh history is kept"]')
  const shown = () => `${input.element.value} ${wrapper.get('[role="combobox"]').text()}`
  return { wrapper, input, shown }
}

describe('CommsMeshRetentionControl', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
    vi.clearAllMocks()
    vi.mocked(settingsApi.getNamespace).mockResolvedValue(null)
  })

  it('starts at a day', async () => {
    expect((await mountControl()).shown()).toBe('1 days')
  })

  it('shows what is saved, and ignores more than the 14 days the backend takes', async () => {
    vi.mocked(settingsApi.getNamespace).mockResolvedValue({ meshRetentionMinutes: 10_080 })
    expect((await mountControl()).shown()).toBe('7 days')
    vi.mocked(settingsApi.getNamespace).mockResolvedValue({ meshRetentionMinutes: 20_161 })
    expect((await mountControl()).shown()).toBe('7 days')
  })

  it('saves the days typed as minutes, on APPLY', async () => {
    const { wrapper, input } = await mountControl()
    await input.setValue('14')
    expect(useCommsStore().meshRetentionMinutes).toBe(20_160)
    expect(settingsApi.put).not.toHaveBeenCalled()
    await (wrapper.emitted('stage')!.at(-1)![0] as () => unknown)()
    expect(settingsApi.put).toHaveBeenCalledExactlyOnceWith('comms', 'meshRetentionMinutes', 20_160)
  })

  it('refuses more than 14 days', async () => {
    const { wrapper, input } = await mountControl()
    await input.setValue('15')
    expect(input.attributes('aria-invalid')).toBe('true')
    expect(wrapper.emitted('stage')).toBeUndefined()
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
