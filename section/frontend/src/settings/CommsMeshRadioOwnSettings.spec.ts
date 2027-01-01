import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DOMWrapper, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { axe } from 'jest-axe'
import { useSettingsStore } from '@sentinel/shell-api/stores/settings'
import type { MeshRadio } from '@sentinel/meshcore/api/meshTypes'
import { MESH_SETTINGS_STATUS_POLL_MS } from '../constants/meshSettings'
import CommsMeshCompanionControl from './CommsMeshCompanionControl.vue'

/**
 * The radios' names and locations in Settings › COMMS › MESHCORE › Companion Radio, run whole against a fake
 * backend. What matters: each radio has its own location, in its own settings; only the connected one can be changed, and
 * only by a signed-in browser; and the regular reads never overwrite what is being typed.
 */

const API = '/api/comms/mesh/sending'
const SETTING_URL = '/api/settings/comms/meshCompanion'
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
let settingRefusal: Response | null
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
  if (String(input) === SETTING_URL) {
    if (settingRefusal) return settingRefusal
    companion = (JSON.parse(init!.body as string) as { value: unknown }).value
    return new Response(null, { status: 204 })
  }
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
  if (path === '/name') {
    const { publicKey, name } = body as { publicKey: string; name: string }
    radios = radios.map((radio) => (radio.publicKey === publicKey ? { ...radio, name } : radio))
  }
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
  refusal = settingRefusal = null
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
    expect(base.buttons()).toEqual(['SAVE LOCATION TO RADIO'])
    expect(van.values()).toEqual(['54.978312', '-1.617812'])
    expect(van.canType()).toBe(false)
    expect(van.isDisabled('SAVE LOCATION TO RADIO')).toBe(true)
    expect(van.isDisabled('CLEAR LOCATION')).toBe(true)
    await van.save()
    expect(requests).toEqual([])
  })

  it('says why one that is away can’t be changed', async () => {
    const reason = 'connect it to change this'
    await show()
    expect(radioNamed('Base').form.text()).not.toContain(reason)
    expect(radioNamed('Van').form.text()).toContain(reason)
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

describe('the public key', () => {
  const keysShown = () => wrapper.findAll('code').map((key) => key.text())

  it('is shown for every radio, connected or not, each with its own', async () => {
    await show()
    expect(keysShown()).toEqual([BASE_KEY, VAN_KEY])
  })

  it.each([
    ['this browser has not signed in', true],
    ['Transmit is off', false],
  ])('is shown while %s', async (_state, isLoginSet) => {
    loginSet = isLoginSet
    signedIn = false
    await show()
    expect(keysShown()).toEqual([BASE_KEY, VAN_KEY])
  })

  it('is left out until the radio has connected', async () => {
    radios = []
    await show()
    expect(keysShown()).toEqual([])
    expect(wrapper.get('.mesh-radio-own-obstacle').text()).toContain('public key')
  })
})

describe('what it says when there is nothing to change', () => {
  const note = () => wrapper.get('.mesh-radio-own-obstacle').text()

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
    expect(base.isDisabled('SAVE LOCATION TO RADIO')).toBe(true)
    await base.enter(' 54.978312', '-1.617812')
    await base.save()
    expect(requests).toEqual([
      { method: 'PUT', path: '/location', body: { publicKey: BASE_KEY, ...PLACE } },
    ])
    expect(base.outcome()).toBe('Saved on the radio.')
    expect(base.values()).toEqual(['54.978312', '-1.617812'])
    expect(base.buttons()).toEqual(['SAVE LOCATION TO RADIO', 'CLEAR LOCATION'])
  })

  it('is removed', async () => {
    radios = [meshRadio({ location: PLACE })]
    await show()
    await radioNamed('Base').press('CLEAR LOCATION')
    expect(requests.map(({ body }) => body)).toEqual([
      { publicKey: BASE_KEY, latitude: null, longitude: null },
    ])
    expect(radioNamed('Base').outcome()).toBe('Cleared from the radio.')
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
    expect(base.isDisabled('SAVE LOCATION TO RADIO')).toBe(true)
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

describe('a name', () => {
  const nameForm = () => wrapper.get('form[aria-label^="Name of "]')
  const nameField = () => field(nameForm(), 'Name').element
  const saveButton = () => nameForm().get('button').element
  const headings = () => wrapper.findAll('.sdr-device-info--named').map((found) => found.text())
  async function rename(name: string): Promise<void> {
    await field(nameForm(), 'Name').setValue(name)
    await nameForm().trigger('submit')
    await flushPromises()
  }

  it('is offered for the connected radio only', async () => {
    await show()
    expect(wrapper.findAll('form[aria-label^="Name of "]')).toHaveLength(1)
    expect(nameField().value).toBe('Base')
    expect(saveButton().disabled).toBe(true)
  })

  it('can be given to a radio without one', async () => {
    radios = [meshRadio({ name: '' })]
    await show()
    expect(nameForm().attributes('aria-label')).toBe('Name of aaaaaaaa')
    await rename('Loft')
    expect(nameForm().attributes('aria-label')).toBe('Name of Loft')
  })

  it('can’t be changed before signing in', async () => {
    signedIn = false
    await show()
    expect(nameField().disabled).toBe(true)
  })

  it('is saved on the radio, which goes by it from then on, also once it is away', async () => {
    vi.useFakeTimers()
    await show()
    await rename(' Loft ')
    expect(requests).toEqual([
      { method: 'PUT', path: '/name', body: { publicKey: BASE_KEY, name: 'Loft' } },
    ])
    expect(nameForm().get('[role="status"]').text()).toBe('Saved on the radio.')
    expect(nameField().value).toBe('Loft')
    expect(headings()[0]).toMatch(/MeshCore-Loft$/)
    expect(companion).toMatchObject({ bleAddress: 'AA:BB', bleName: 'MeshCore-Loft' })
    expect(wrapper.text()).not.toContain('APPLY TO SAVE')
    radios = radios.map((radio) => ({ ...radio, connected: false }))
    await vi.advanceTimersByTimeAsync(MESH_SETTINGS_STATUS_POLL_MS)
    expect(headings()).toHaveLength(2)
  })

  it('leaves edits waiting for APPLY CHANGES as they are', async () => {
    await show()
    await wrapper.get('[role="radio"][data-value="off"]').trigger('click')
    await rename('Loft')
    expect(wrapper.text()).toContain('EDITED — APPLY TO SAVE')
    expect(headings()[0]).toMatch(/MeshCore-Loft$/)
    expect(companion).toMatchObject({ enabled: true })
  })

  it('is not given to another radio that is being chosen', async () => {
    await show()
    wrapper
      .getComponent({ name: 'MeshCompanionForm' })
      .vm.$emit('change', { bleAddress: 'CC:DD', bleName: 'MeshCore-Shed' })
    await rename('Loft')
    expect(headings()[0]).toMatch(/MeshCore-Shed$/)
    expect(companion).toMatchObject({ bleAddress: 'AA:BB', bleName: 'MeshCore-Loft' })
  })

  it('changes no setting for a radio that isn’t on Bluetooth', async () => {
    companion = { transport: 'serial', serialDevice: '/dev/ttyUSB0' }
    radios = [meshRadio({ transport: 'serial' })]
    await show()
    await rename('Loft')
    expect(nameField().value).toBe('Loft')
    expect(companion).toEqual({ transport: 'serial', serialDevice: '/dev/ttyUSB0' })
  })

  it('says when Sentinel could not note it', async () => {
    settingRefusal = Response.json({ detail: 'meshCompanion: no' }, { status: 400 })
    await show()
    await rename('Loft')
    expect(alerts()).toEqual(['meshCompanion: no'])
  })

  it('too long for the radio is refused, counted as the radio counts', async () => {
    await show()
    await rename('é'.repeat(16))
    expect(nameForm().text()).toContain('Use at most 31 characters')
    await rename(' ')
    expect(saveButton().disabled).toBe(true)
    expect(requests).toEqual([])
  })

  it('that can’t be saved says why and is kept', async () => {
    refusal = Response.json({ detail: 'The radio refused it.' }, { status: 502 })
    await show()
    await rename('Loft')
    expect(alerts()).toEqual(['The radio refused it.'])
    expect(nameField().value).toBe('Loft')
    expect(companion).toEqual(COMPANION)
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
