import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DOMWrapper, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { axe } from 'jest-axe'
import { useSettingsStore } from '@sentinel/shell-api/stores/settings'
import type { MeshRadio } from '@sentinel/meshcore/api/meshTypes'
import { MESH_SETTINGS_STATUS_POLL_MS } from '../constants/meshSettings'
import CommsMeshCompanionControl from './CommsMeshCompanionControl.vue'

/**
 * The radios' locations in Settings › COMMS › MESH › Companion Radio, run whole against a fake
 * backend. What matters: each radio has its own location, in its own settings; only the connected one can be changed, and
 * only by a signed-in browser; and the regular reads never overwrite what is being typed.
 */

const API = '/api/comms/mesh/sending'
const BASE_KEY = 'aa'.repeat(32)
const VAN_KEY = 'bb'.repeat(32)
const PLACE = { latitude: 54.978312, longitude: -1.617812 }

/** The companion radio as saved: the one called Base. */
const COMPANION = { transport: 'ble', bleAddress: 'AA:BB', bleName: 'MeshCore-Base' }

let companion: unknown
let radios: MeshRadio[]
let loginSet: boolean
let signedIn: boolean
let readable: boolean
let refusal: Response | null
let requests: { method: string; path: string; body: unknown }[]
let wrapper: VueWrapper

const meshRadio = (fields: Partial<MeshRadio>): MeshRadio => ({
  publicKey: BASE_KEY,
  name: 'Base',
  transport: 'ble',
  connected: true,
  location: null,
  sharesLocation: false,
  lastConnectedAt: 1_800_000_000_000,
  ...fields,
})

async function fakeBackend(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  if (String(input) === '/api/settings/comms') return Response.json({ meshCompanion: companion })
  if (String(input) === '/api/comms/mesh/status') return new Response('', { status: 503 })
  const path = String(input).replace(API, '')
  const method = init?.method ?? 'GET'
  if (method === 'GET') {
    return readable
      ? Response.json({ loginSet, signedIn, radios })
      : new Response('', { status: 503 })
  }
  const body = init?.body ? (JSON.parse(init.body as string) as Record<string, unknown>) : null
  requests.push({ method, path, body })
  if (refusal) return refusal
  if (path === '/sign-in') signedIn = true
  if (method === 'DELETE') radios = radios.filter(({ publicKey }) => !path.endsWith(publicKey))
  if (path === '/location') {
    const { publicKey, latitude, longitude } = body as {
      publicKey: string
      latitude: number | null
      longitude: number | null
    }
    const location = latitude === null || longitude === null ? null : { latitude, longitude }
    radios = radios.map((radio) => (radio.publicKey === publicKey ? { ...radio, location } : radio))
  }
  return new Response(null, { status: 204 })
}

beforeEach(() => {
  setActivePinia(createPinia())
  radios = [
    meshRadio({}),
    meshRadio({ publicKey: VAN_KEY, name: 'Van', connected: false, location: PLACE }),
  ]
  companion = COMPANION
  loginSet = signedIn = readable = true
  refusal = null
  requests = []
  vi.stubGlobal('fetch', vi.fn(fakeBackend))
})
afterEach(() => {
  wrapper.unmount()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

/** Open Settings, and each radio's own settings. */
async function show(): Promise<void> {
  useSettingsStore().open = true
  wrapper = mount(CommsMeshCompanionControl, { attachTo: document.body })
  await flushPromises()
  for (const edit of wrapper.findAll('button[aria-label^="Edit "]')) await edit.trigger('click')
}

type Region = Pick<DOMWrapper<Element>, 'get' | 'findAll'>
function field(region: Region, caption: string) {
  const label = region.findAll('label').find((candidate) => candidate.text() === caption)!
  return region.get<HTMLInputElement>(`[id="${label.attributes('for')}"]`)
}
/** One radio's location form, found by its accessible name. */
function radioNamed(name: string) {
  const form = wrapper.get(`form[aria-label="Location of ${name}"]`)
  const button = (label: string) => form.findAll('button').find((found) => found.text() === label)
  return {
    form,
    values: () => [field(form, 'Latitude').element.value, field(form, 'Longitude').element.value],
    canType: () => !field(form, 'Latitude').element.disabled,
    buttons: () => form.findAll('button').map((found) => found.text()),
    isDisabled: (label: string) => button(label)!.element.disabled,
    outcome: () => form.get('[role="status"]').text(),
    async enter(latitude: string, longitude: string) {
      await field(form, 'Latitude').setValue(latitude)
      await field(form, 'Longitude').setValue(longitude)
    },
    async press(label: string) {
      await button(label)!.trigger('click')
      await flushPromises()
    },
    async save() {
      await form.trigger('submit')
      await flushPromises()
    },
  }
}
const alerts = () =>
  wrapper
    .findAll('[role="alert"]')
    .map((found) => found.text())
    .filter(Boolean)

describe('the radios', () => {
  it('gives each radio its own location, open to change only while it is connected', async () => {
    await show()
    const [base, van] = [radioNamed('Base'), radioNamed('Van')]
    expect(base.values()).toEqual(['', ''])
    expect(base.canType()).toBe(true)
    expect(base.buttons()).toEqual(['SAVE TO RADIO'])
    expect(van.values()).toEqual(['54.978312', '-1.617812'])
    expect(van.canType()).toBe(false)
    expect(van.isDisabled('SAVE TO RADIO')).toBe(true)
    expect(van.isDisabled('REMOVE LOCATION')).toBe(true)
    await van.save()
    expect(requests).toEqual([])
  })

  it.each([
    [{}, 'The radio doesn’t tell others its location.'],
    [{ sharesLocation: true }, 'The radio tells others its location.'],
    [{ connected: false }, 'The radio keeps its location, so connect it to change this.'],
  ] satisfies [Partial<MeshRadio>, string][])('says how a radio is: %o', async (fields, text) => {
    radios = [meshRadio(fields)]
    await show()
    expect(radioNamed('Base').form.text()).toContain(text)
  })

  it('says when one used before was last connected', async () => {
    await show()
    const rows = wrapper.findAll('.sdr-device-row').map((row) => row.text())
    expect(rows).toHaveLength(2)
    expect(rows[1]).toContain('Van')
    expect(rows[1]).toContain(`Last connected ${new Date(1_800_000_000_000).toLocaleString()}`)
  })

  it('lists those used before when no companion is set', async () => {
    companion = null
    radios = radios.map((radio) => ({ ...radio, connected: false }))
    await show()
    expect(wrapper.text()).toContain('No companion radio yet.')
    expect(wrapper.findAll('.sdr-device-row')).toHaveLength(2)
  })

  it('names a radio without a name by the start of its key', async () => {
    radios = [meshRadio({}), meshRadio({ publicKey: VAN_KEY, name: '', connected: false })]
    await show()
    expect(radioNamed('bbbbbbbb').canType()).toBe(false)
    expect(wrapper.find('button[aria-label="Remove bbbbbbbb"]').exists()).toBe(true)
  })

  it('follows a radio connecting and going while Settings is open', async () => {
    vi.useFakeTimers()
    await show()
    radios = radios.map((radio) => ({ ...radio, connected: false }))
    await vi.advanceTimersByTimeAsync(MESH_SETTINGS_STATUS_POLL_MS)
    expect(radioNamed('Base').canType()).toBe(false)
    radios = radios.map((radio) => ({ ...radio, connected: radio.name === 'Base' }))
    await vi.advanceTimersByTimeAsync(MESH_SETTINGS_STATUS_POLL_MS)
    expect(radioNamed('Base').canType()).toBe(true)
    useSettingsStore().open = false
    await flushPromises()
    const readsBefore = vi.mocked(fetch).mock.calls.length
    await vi.advanceTimersByTimeAsync(3 * MESH_SETTINGS_STATUS_POLL_MS)
    expect(vi.mocked(fetch).mock.calls.length).toBe(readsBefore)
  })

  it('stops reading once it has gone', async () => {
    vi.useFakeTimers()
    await show()
    wrapper.unmount()
    const readsBefore = vi.mocked(fetch).mock.calls.length
    await vi.advanceTimersByTimeAsync(3 * MESH_SETTINGS_STATUS_POLL_MS)
    expect(vi.mocked(fetch).mock.calls.length).toBe(readsBefore)
  })

  it('has no accessibility violations', async () => {
    await show()
    expect(await axe(wrapper.element)).toHaveNoViolations()
  })
})

describe('what it says when there is nothing to change', () => {
  const note = () => wrapper.get('.mesh-radio-location-obstacle').text()

  it('until the radio is known, and keeps what it knew after', async () => {
    vi.useFakeTimers()
    readable = false
    await show()
    expect(note()).toContain('once it has connected')
    readable = true
    await vi.advanceTimersByTimeAsync(MESH_SETTINGS_STATUS_POLL_MS)
    expect(radioNamed('Base').canType()).toBe(true)
    readable = false
    await vi.advanceTimersByTimeAsync(MESH_SETTINGS_STATUS_POLL_MS)
    expect(radioNamed('Base').canType()).toBe(true)
  })

  it('before the radio has connected, asking for no login', async () => {
    radios = []
    signedIn = false
    await show()
    expect(note()).toContain('once it has connected')
    expect(wrapper.find('form').exists()).toBe(false)
  })

  it('while Transmit is off', async () => {
    loginSet = signedIn = false
    await show()
    expect(note()).toContain('Turn on Transmit')
    expect(radioNamed('Base').canType()).toBe(false)
    expect(wrapper.findAll('label').map((label) => label.text())).not.toContain('Password')
  })
})

it('asks for the login first, then opens the connected radio to change', async () => {
  signedIn = false
  await show()
  expect(radioNamed('Base').canType()).toBe(false)
  await field(wrapper, 'Username').setValue('barney')
  await field(wrapper, 'Password').setValue('long enough')
  await wrapper.get('form').trigger('submit')
  await flushPromises()
  expect(requests).toEqual([
    { method: 'POST', path: '/sign-in', body: { username: 'barney', password: 'long enough' } },
  ])
  expect(radioNamed('Base').canType()).toBe(true)
  expect(wrapper.findAll('label').map((label) => label.text())).not.toContain('Password')
})

describe('a location', () => {
  it('is saved on its own radio', async () => {
    await show()
    const base = radioNamed('Base')
    expect(base.isDisabled('SAVE TO RADIO')).toBe(true)
    await base.enter(' 54.978312', '-1.617812')
    await base.save()
    expect(requests).toEqual([
      { method: 'PUT', path: '/location', body: { publicKey: BASE_KEY, ...PLACE } },
    ])
    expect(base.outcome()).toBe('Saved on the radio.')
    expect(base.values()).toEqual(['54.978312', '-1.617812'])
    expect(base.buttons()).toEqual(['SAVE TO RADIO', 'REMOVE LOCATION'])
  })

  it('is removed', async () => {
    radios = [meshRadio({ location: PLACE })]
    await show()
    await radioNamed('Base').press('REMOVE LOCATION')
    expect(requests.map(({ body }) => body)).toEqual([
      { publicKey: BASE_KEY, latitude: null, longitude: null },
    ])
    expect(radioNamed('Base').outcome()).toBe('Removed from the radio.')
    expect(radioNamed('Base').values()).toEqual(['', ''])
  })

  it.each([
    ['91', '0', 'Enter a number from -90 to 90.'],
    ['0', '181', 'Enter a number from -180 to 180.'],
    ['north', '0', 'Enter a number from -90 to 90.'],
    ['54', ' ', ''],
  ])('of “%s”, “%s” is refused', async (latitude, longitude, reason) => {
    await show()
    const base = radioNamed('Base')
    await base.enter(latitude, longitude)
    expect(base.form.text().includes('Enter a number')).toBe(reason !== '')
    expect(base.form.text()).toContain(reason)
    expect(base.isDisabled('SAVE TO RADIO')).toBe(true)
    await base.save()
    expect(requests).toEqual([])
  })

  it('being typed is left alone by the regular reads', async () => {
    vi.useFakeTimers()
    radios = [meshRadio({ location: PLACE })]
    await show()
    await radioNamed('Base').enter('10', '20')
    radios = [meshRadio({ location: { ...PLACE } })]
    await vi.advanceTimersByTimeAsync(MESH_SETTINGS_STATUS_POLL_MS)
    expect(radioNamed('Base').values()).toEqual(['10', '20'])
  })

  it('that can’t be saved says why, keeps the numbers, and can be tried again', async () => {
    await show()
    const base = radioNamed('Base')
    await base.enter('10', '20')
    refusal = Response.json({ detail: 'The radio refused it.' }, { status: 502 })
    await base.save()
    expect(alerts()).toEqual(['The radio refused it.'])
    expect(base.outcome()).toBe('')
    expect(base.values()).toEqual(['10', '20'])
    refusal = null
    await base.save()
    expect(alerts()).toEqual([])
    expect(base.outcome()).toBe('Saved on the radio.')
  })

  it('no longer says it was saved once the radio has gone', async () => {
    vi.useFakeTimers()
    await show()
    await radioNamed('Base').enter('10', '20')
    await radioNamed('Base').save()
    expect(radioNamed('Base').outcome()).toBe('Saved on the radio.')
    radios = radios.map((radio) => ({ ...radio, connected: false }))
    await vi.advanceTimersByTimeAsync(MESH_SETTINGS_STATUS_POLL_MS)
    expect(radioNamed('Base').outcome()).toBe('')
  })
})

describe('a radio used before', () => {
  async function removeVan(): Promise<void> {
    await wrapper.get('button[aria-label="Remove Van"]').trigger('click')
    wrapper.getComponent({ name: 'BaseInlineConfirm' }).vm.$emit('confirm')
    await flushPromises()
  }

  it('can be taken off the list', async () => {
    await show()
    await removeVan()
    expect(requests).toEqual([{ method: 'DELETE', path: `/radios/${VAN_KEY}`, body: null }])
    expect(wrapper.findAll('.sdr-device-row')).toHaveLength(1)
  })

  it('asks to sign in when that is needed first, and can then be removed', async () => {
    signedIn = false
    companion = null
    refusal = Response.json({ detail: 'Sign in to transmit.' }, { status: 403 })
    radios = [meshRadio({ publicKey: VAN_KEY, name: 'Van', connected: false })]
    await show()
    // Closed again, so that nothing asks yet.
    await wrapper.get('button[aria-label="Edit Van"]').trigger('click')
    expect(wrapper.find('form').exists()).toBe(false)
    await removeVan()
    refusal = null
    await field(wrapper, 'Username').setValue('barney')
    await field(wrapper, 'Password').setValue('long enough')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.findAll('label').map((label) => label.text())).not.toContain('Password')
    await removeVan()
    expect(wrapper.findAll('.sdr-device-row')).toHaveLength(0)
  })

  it('stays when it can’t be, and says why', async () => {
    refusal = new Response('', { status: 500 })
    await show()
    await removeVan()
    expect(alerts()).toEqual(['The radio could not be removed.'])
    expect(wrapper.findAll('.sdr-device-row')).toHaveLength(2)
  })
})
