import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { axe } from 'jest-axe'
import { useSettingsStore } from '@sentinel/shell-api/stores/settings'
import CommsMeshScopesControl from './CommsMeshScopesControl.vue'

/**
 * Settings › COMMS › MESHCORE › Channels & Scopes. The scopes' own behaviour is tested in the
 * mesh package; what matters here is that they show, and are read only while Settings is open.
 */

const SENDING_URL = '/api/comms/mesh/sending'

let wrapper: VueWrapper
const readsOfSending = () =>
  vi.mocked(fetch).mock.calls.filter(([url]) => String(url) === SENDING_URL).length

beforeEach(() => {
  setActivePinia(createPinia())
  vi.useFakeTimers()
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) =>
      Response.json(
        String(input) === SENDING_URL
          ? { loginSet: true, signedIn: true, scopes: ['northeast'], radio: null }
          : { messages: [] },
      ),
    ),
  )
})
afterEach(() => {
  wrapper.unmount()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('CommsMeshScopesControl', () => {
  it('lists the scopes, and reads them only while Settings is open', async () => {
    const settings = useSettingsStore()
    wrapper = mount(CommsMeshScopesControl, { attachTo: document.body })
    await vi.advanceTimersByTimeAsync(20_000)
    expect(readsOfSending()).toBe(0)

    settings.open = true
    await flushPromises()
    expect(wrapper.get('[aria-label="Scopes added"]').text()).toContain('northeast')

    settings.open = false
    await flushPromises()
    const readsBefore = readsOfSending()
    await vi.advanceTimersByTimeAsync(20_000)
    expect(readsOfSending()).toBe(readsBefore)
  })

  it('has no accessibility violations', async () => {
    useSettingsStore().open = true
    wrapper = mount(CommsMeshScopesControl, { attachTo: document.body })
    await flushPromises()
    vi.useRealTimers()
    expect(await axe(wrapper.element)).toHaveNoViolations()
  })
})
