import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { axe } from 'jest-axe'
import { MeshApiError, type MeshApi } from '../api/meshApi'
import type { MeshRadioContact } from '../api/meshTypes'
import { dateAndTime } from '../log/packetText'
import { useMeshMessagesStore } from '../stores/meshMessagesStore'
import { useMeshStore } from '../stores/meshStore'
import { deferred } from '../testing/deferred'
import { ALICE_KEY, HEARD_AT, meshMessage, meshNode, meshSending } from '../testing/meshFixtures'
import MeshContactDetails from './MeshContactDetails.vue'

/**
 * The details of a contact. What matters: what was heard and what the radio knows are told apart
 * from what nobody knows, a contact is deleted only once confirmed, a failure says why and loses
 * nothing, and nothing can be changed without the login or, for deleting, the radio.
 */

const KEY_START = ALICE_KEY.slice(0, 12)
const RADIO_CONTACT: MeshRadioContact = {
  name: 'Alice by radio',
  lastAdvertAt: HEARD_AT - 5_000,
  latitude: 52.5,
  longitude: -2.25,
  route: ['a1', 'b2'],
}

const readContact = vi.fn<MeshApi['readContact']>()
const nameContact = vi.fn<MeshApi['nameContact']>()
const deleteContact = vi.fn<MeshApi['deleteContact']>()
const signInToSend = vi.fn<MeshApi['signInToSend']>()

enableAutoUnmount(afterEach)
beforeEach(() => {
  setActivePinia(createPinia())
  readContact.mockReset().mockResolvedValue(RADIO_CONTACT)
  nameContact.mockReset().mockResolvedValue(undefined)
  deleteContact.mockReset().mockResolvedValue(undefined)
  signInToSend.mockReset().mockResolvedValue(undefined)
  useMeshMessagesStore().receive([], meshSending())
})
afterEach(() => {
  getSelection()?.removeAllRanges()
  Reflect.deleteProperty(navigator, 'clipboard')
  Reflect.deleteProperty(document, 'execCommand')
})

async function showDetails(publicKey = ALICE_KEY, messageCount = 2) {
  const details = mount(MeshContactDetails, {
    props: {
      api: { readContact, nameContact, deleteContact, signInToSend },
      conversation: {
        key: `node:${publicKey}`,
        label: 'Alice',
        isChannel: false,
        target: null,
        messages: Array.from({ length: messageCount }, (_, index) => meshMessage(index)),
      },
    },
    attachTo: document.body,
  })
  await flushPromises()
  const findButton = (name: string) =>
    details.findAll('button').find((candidate) => candidate.text() === name)
  const press = async (name: string) => {
    await findButton(name)!.trigger('click')
    await flushPromises()
  }
  const nameField = () => details.get<HTMLInputElement>('form input')
  const saveName = async (name: string) => {
    await nameField().setValue(name)
    await details.get('form').trigger('submit')
    await flushPromises()
  }
  const facts = () =>
    Object.fromEntries(
      details
        .findAll('dt')
        .map((term) => [term.text(), term.element.nextElementSibling!.textContent]),
    )
  return { details, facts, findButton, press, nameField, saveName }
}

describe('the facts', () => {
  it('are what was heard of them, with what only the radio knows', async () => {
    useMeshStore().setNodes([
      meshNode(ALICE_KEY, {
        name: 'Alice',
        role: 'companion',
        firstHeardAt: HEARD_AT - 9_000,
        lastHeardAt: HEARD_AT - 2_000,
        lastActiveAt: HEARD_AT,
      }),
    ])
    const { details, facts } = await showDetails()
    expect(readContact).toHaveBeenCalledExactlyOnceWith(ALICE_KEY)
    expect(facts()).toEqual({
      'Own name': 'Alice',
      Type: 'Companion',
      'On your radio': 'Yes',
      Route: 'By repeaters a1, b2',
      Position: '51.00000, -1.00000',
      'Last advert': dateAndTime(HEARD_AT - 2_000),
      'Last active': dateAndTime(HEARD_AT),
      'First heard': dateAndTime(HEARD_AT - 9_000),
      Messages: '2',
    })
    expect(details.text()).toContain(`Public key${ALICE_KEY}`)
  })

  it('are the radio’s for someone not heard since', async () => {
    const { facts } = await showDetails()
    expect(facts()).toEqual({
      'Own name': 'Alice by radio',
      'On your radio': 'Yes',
      Route: 'By repeaters a1, b2',
      Position: '52.50000, -2.25000',
      'Last advert': dateAndTime(HEARD_AT - 5_000),
      Messages: '2',
    })
  })

  it('say what is not known', async () => {
    readContact.mockResolvedValue(null)
    const { facts, findButton } = await showDetails(ALICE_KEY, 0)
    expect(facts()).toEqual({
      'Own name': 'Not given',
      'On your radio': 'No',
      Position: 'Not given',
      'Last advert': 'None heard',
      Messages: '0',
    })
    expect(findButton('Show on map')).toBeUndefined()
  })

  it.each([
    [null, 'None known yet, so messages go by every repeater'],
    [[], 'Direct, with no repeaters'],
    [['a1'], 'By repeaters a1'],
  ])('tell the route %j', async (route, expected) => {
    readContact.mockResolvedValue({ ...RADIO_CONTACT, route })
    expect((await showDetails()).facts().Route).toBe(expected)
  })

  it('say that the radio is being asked until it answers', async () => {
    const answer = deferred<MeshRadioContact | null>()
    readContact.mockReturnValue(answer.promise)
    const { facts } = await showDetails()
    expect(facts()['On your radio']).toBe('Checking…')
    answer.resolve(RADIO_CONTACT)
    await flushPromises()
    expect(facts()['On your radio']).toBe('Yes')
  })

  it.each([
    ['the API’s reason', new MeshApiError(409, 'x', 'No radio.'), 'No radio.'],
    ['none when the API gives none', new MeshApiError(500, 'x'), 'The radio could not be asked.'],
    ['none for a lost connection', new TypeError('down'), 'The radio could not be asked.'],
  ])('give %s when the radio can’t be asked', async (_label, error, expected) => {
    readContact.mockRejectedValue(error)
    const { facts } = await showDetails()
    expect(facts()['On your radio']).toBe(expected)
    expect(facts()).not.toHaveProperty('Route')
  })

  it('of someone known by only the start of a key leave the radio out of it, and the name', async () => {
    const { details, facts, findButton } = await showDetails(KEY_START)
    expect(readContact).not.toHaveBeenCalled()
    expect(facts()['On your radio']).toBe('Not known')
    expect(details.text()).toContain(`Start of public key${KEY_START}`)
    expect(details.find('form').exists()).toBe(false)
    expect(findButton('Delete contact')).toBeDefined()
  })
})

it('shows where they are on the map', async () => {
  const onRequest = vi.fn()
  useMeshStore().onMapRequest(onRequest)
  const { details, press } = await showDetails()
  await press('Show on map')
  expect(onRequest).toHaveBeenCalledExactlyOnceWith({ kind: 'locate', position: [-2.25, 52.5] })
  expect(details.emitted('locate')).toHaveLength(1)
})

describe('the key', () => {
  it('is copied whole, and says so', async () => {
    const writeText = vi.fn(() => Promise.resolve())
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    const { details, press } = await showDetails()
    expect(details.get('.mesh-contact-key-copy [role="status"]').text()).toBe('')
    await press('Copy key')
    expect(writeText.mock.calls).toEqual([[ALICE_KEY]])
    expect(details.get('.mesh-contact-key-copy [role="status"]').text()).toBe('Copied.')
  })

  it('is copied by the older command on a page with no clipboard', async () => {
    const copied: string[] = []
    Object.defineProperty(document, 'execCommand', {
      configurable: true,
      value: (command: string) => command === 'copy' && copied.push(String(getSelection())) > 0,
    })
    const { details, press } = await showDetails()
    await press('Copy key')
    expect(copied).toEqual([ALICE_KEY])
    expect(details.text()).toContain('Copied.')
  })

  it('is left selected when it can’t be copied', async () => {
    const writeText = () => Promise.reject(new Error('denied'))
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    const { details, press } = await showDetails()
    await press('Copy key')
    expect(details.text()).toContain('It could not be copied.')
    expect(String(getSelection())).toBe(ALICE_KEY)
  })
})

describe('renaming', () => {
  it('saves a changed name without the space around it, and has it read again', async () => {
    const { details, nameField, findButton, saveName } = await showDetails()
    expect(nameField().element.value).toBe('')
    expect(nameField().attributes('placeholder')).toBe('Alice by radio')
    expect(findButton('Save name')!.attributes('disabled')).toBeDefined()
    await saveName('  Mum ')
    expect(nameContact).toHaveBeenCalledExactlyOnceWith(ALICE_KEY, 'Mum')
    expect(details.emitted('changed')).toHaveLength(1)
    expect(details.text()).toContain('Saved.')
    await nameField().setValue('Mum 2')
    expect(details.text()).not.toContain('Saved.')
  })

  it('starts from the name given before, which emptying removes', async () => {
    useMeshMessagesStore().receive([], meshSending({ contactNames: { [ALICE_KEY]: 'Mum' } }))
    const { nameField, findButton, saveName } = await showDetails()
    expect(nameField().element.value).toBe('Mum')
    await nameField().setValue(' Mum ')
    expect(findButton('Save name')!.attributes('disabled')).toBeDefined()
    await saveName('')
    expect(nameContact).toHaveBeenCalledExactlyOnceWith(ALICE_KEY, '')
  })

  it('suggests the start of the key where no name is known', async () => {
    readContact.mockResolvedValue(null)
    expect((await showDetails()).nameField().attributes('placeholder')).toBe(ALICE_KEY.slice(0, 8))
  })

  it('goes once at a time', async () => {
    const answer = deferred<void>()
    nameContact.mockReturnValueOnce(answer.promise)
    const { details, findButton, saveName } = await showDetails()
    await saveName('Mum')
    expect(findButton('Saving…')!.attributes('disabled')).toBeDefined()
    await details.get('form').trigger('submit')
    expect(nameContact).toHaveBeenCalledOnce()
    answer.resolve()
  })

  it.each([
    ['the API’s reason', new MeshApiError(409, 'x', 'Too long.'), 'Too long.'],
    ['that it failed, with no reason', new Error('down'), 'The name could not be saved.'],
  ])('says %s, and keeps what was typed', async (_label, error, expected) => {
    nameContact.mockRejectedValueOnce(error)
    const { details, nameField, saveName } = await showDetails()
    await saveName('Mum')
    expect(details.get('[role="alert"]').text()).toBe(expected)
    expect(nameField().element.value).toBe('Mum')
    expect(details.text()).not.toContain('Saved.')
    expect(details.emitted('changed')).toBeUndefined()
  })
})

describe('deleting', () => {
  it('is asked about first, from the harmless answer, and can be given up', async () => {
    const { details, findButton, press } = await showDetails()
    await press('Delete contact')
    const question = details.get('[role="group"]')
    expect(document.getElementById(question.attributes('aria-labelledby')!)!.textContent).toContain(
      'Delete Alice?',
    )
    expect(document.activeElement).toBe(findButton('Cancel')!.element)
    await press('Cancel')
    expect(document.activeElement).toBe(findButton('Delete contact')!.element)
    expect(deleteContact).not.toHaveBeenCalled()
    expect(details.emitted('deleted')).toBeUndefined()
  })

  it('goes once at a time, and says when it is done', async () => {
    const answer = deferred<void>()
    deleteContact.mockReturnValueOnce(answer.promise)
    const { details, findButton, press } = await showDetails()
    await press('Delete contact')
    await press('Delete')
    expect(findButton('Deleting…')!.attributes('disabled')).toBeDefined()
    expect(findButton('Cancel')!.attributes('disabled')).toBeDefined()
    expect(details.emitted('deleted')).toBeUndefined()
    answer.resolve()
    await flushPromises()
    expect(deleteContact).toHaveBeenCalledExactlyOnceWith(ALICE_KEY)
    expect(details.emitted('deleted')).toHaveLength(1)
  })

  it.each([
    ['the API’s reason', new MeshApiError(502, 'x', 'The radio refused.'), 'The radio refused.'],
    ['that it failed, with no reason', new Error('down'), 'The contact could not be deleted.'],
  ])('says %s, until it is asked for again', async (_label, error, expected) => {
    deleteContact.mockRejectedValueOnce(error)
    const { details, press } = await showDetails()
    await press('Delete contact')
    await press('Delete')
    expect(details.get('.mesh-contact-delete [role="alert"]').text()).toBe(expected)
    expect(details.emitted('deleted')).toBeUndefined()
    await press('Cancel')
    await press('Delete contact')
    expect(details.find('.mesh-contact-delete [role="alert"]').exists()).toBe(false)
  })

  it('needs the radio, which renaming doesn’t', async () => {
    useMeshMessagesStore().receive([], meshSending({ radio: null }))
    const { details, findButton } = await showDetails()
    expect(findButton('Delete contact')).toBeUndefined()
    expect(details.text()).toContain('Connect the companion radio to delete this contact.')
    expect(findButton('Save name')).toBeDefined()
  })
})

describe('without the login', () => {
  it('asks this browser to sign in, then offers the changes', async () => {
    useMeshMessagesStore().setSignedIn(false)
    const { details, findButton } = await showDetails()
    expect(details.text()).toContain('Sign in to rename or delete this contact.')
    expect(findButton('Save name')).toBeUndefined()
    expect(findButton('Delete contact')).toBeUndefined()
    await details.get('input[autocomplete="username"]').setValue('barney')
    await details.get('input[type="password"]').setValue('long enough')
    await details.get('form').trigger('submit')
    await flushPromises()
    expect(signInToSend).toHaveBeenCalledExactlyOnceWith('barney', 'long enough')
    expect(details.emitted('changed')).toHaveLength(1)
    expect(findButton('Save name')).toBeDefined()
    expect(findButton('Delete contact')).toBeDefined()
  })

  it('asks again when the password was changed since', async () => {
    deleteContact.mockRejectedValueOnce(new MeshApiError(403, 'x', 'Sign in first.'))
    const { details, press } = await showDetails()
    await press('Delete contact')
    await press('Delete')
    expect(details.find('input[type="password"]').exists()).toBe(true)
    expect(details.emitted('deleted')).toBeUndefined()
  })

  it.each([
    ['none is set', meshSending({ loginSet: false, signedIn: false })],
    ['nothing is known of it yet', null],
  ])('offers no changes while %s', async (_label, sending) => {
    useMeshMessagesStore().sending = sending
    const { details, findButton } = await showDetails()
    expect(details.text()).toContain('set a transmit username and password in Settings')
    expect(details.find('form').exists()).toBe(false)
    expect(findButton('Delete contact')).toBeUndefined()
  })
})

it('has no accessibility violations, signed in or not, and while confirming', async () => {
  const { details, press } = await showDetails()
  expect(await axe(details.element)).toHaveNoViolations()
  await press('Delete contact')
  expect(await axe(details.element)).toHaveNoViolations()
  useMeshMessagesStore().setSignedIn(false)
  await flushPromises()
  expect(await axe(details.element)).toHaveNoViolations()
})
