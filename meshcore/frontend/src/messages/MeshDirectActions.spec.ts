import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { axe } from 'jest-axe'
import { MeshApiError, type MeshApi } from '../api/meshApi'
import { useMeshMessagesStore } from '../stores/meshMessagesStore'
import { useMeshStore } from '../stores/meshStore'
import { deferred } from '../testing/deferred'
import { HEARD_AT, meshNode, meshRadio, meshSending } from '../testing/meshFixtures'
import { clickOption, openOptions, optionLabel } from '../testing/selectMenus'
import MeshDirectActions from './MeshDirectActions.vue'

/**
 * Writing to someone new, adding a contact, and sending the radio's advert. What matters: only people
 * are offered, never the operator's own radios, a key is checked before the radio is asked, and what
 * came of it all is said.
 */

const addContact = vi.fn<MeshApi['addContact']>()
const sendAdvert = vi.fn<MeshApi['sendAdvert']>()
const signInToSend = vi.fn<MeshApi['signInToSend']>()

enableAutoUnmount(afterEach)
beforeEach(() => {
  setActivePinia(createPinia())
  document.body.innerHTML = ''
  addContact.mockReset().mockResolvedValue(undefined)
  sendAdvert.mockReset().mockResolvedValue(undefined)
  signInToSend.mockReset().mockResolvedValue(undefined)
  useMeshMessagesStore().receive([], meshSending())
  useMeshStore().setNodes([
    meshNode('aa', { name: 'Alice', role: 'companion', lastActiveAt: HEARD_AT }),
    meshNode('bb', { name: 'Bob', role: 'companion', lastActiveAt: HEARD_AT + 1 }),
    meshNode('cc', { name: 'Hilltop', role: 'repeater' }),
    meshNode('dd', { name: 'Base', role: 'companion' }),
  ])
  useMeshStore().ownRadios = [meshRadio('dd')]
})

function mountActions() {
  const actions = mount(MeshDirectActions, {
    props: { api: { addContact, sendAdvert, signInToSend } },
    attachTo: document.body,
  })
  const advertButton = () => actions.findAll('button').find((found) => found.text() === 'Advert')
  return {
    actions,
    picker: () => actions.get('[role="combobox"][aria-label="New message to"]'),
    advertButton,
    outcome: () => actions.get('[aria-live="polite"]').text(),
    pressAdvert: async () => {
      await advertButton()!.trigger('click')
      await flushPromises()
    },
  }
}

describe('MeshDirectActions', () => {
  it('offers the people heard, latest first, and says who is chosen', async () => {
    const { actions, picker } = mountActions()
    await picker().trigger('click')
    expect(openOptions().map(optionLabel)).toEqual(['Bob', 'Alice'])
    await clickOption('Alice')
    expect(actions.emitted('start')).toEqual([['aa']])
    // Ready for the next one, rather than left on the last.
    expect(picker().text()).toBe('New message')
  })

  it('goes by the operator’s name for someone, else their own, else their key', async () => {
    useMeshMessagesStore().receive([], meshSending({ contactNames: { aa: 'Mum' } }))
    const nameless = { role: 'companion', lastActiveAt: HEARD_AT + 2 } as const
    useMeshStore().setNodes([
      meshNode('aa', { name: 'Alice', role: 'companion', lastActiveAt: HEARD_AT + 4 }),
      meshNode('bb', { name: 'Bob', role: 'companion', lastActiveAt: HEARD_AT + 3 }),
      meshNode('ee'.repeat(32), { ...nameless, name: null }),
      meshNode('ff'.repeat(32), { ...nameless, name: ' ', lastActiveAt: HEARD_AT + 1 }),
    ])
    await mountActions().picker().trigger('click')
    expect(openOptions().map(optionLabel)).toEqual(['Mum', 'Bob', 'eeeeeeee', 'ffffffff'])
  })

  it('ignores a choice of nobody', () => {
    const { actions } = mountActions()
    actions.getComponent({ name: 'MeshSelectMenu' }).vm.$emit('update:modelValue', null)
    expect(actions.emitted('start')).toBeUndefined()
  })

  it('can’t be opened while nobody has been heard', async () => {
    useMeshStore().setNodes([meshNode('cc')])
    const { picker } = mountActions()
    expect(picker().attributes('aria-disabled')).toBe('true')
    await picker().trigger('click')
    expect(openOptions()).toEqual([])
  })

  it('sends the advert, once at a time, and says so', async () => {
    const answer = deferred<void>()
    sendAdvert.mockReturnValueOnce(answer.promise)
    const { advertButton, pressAdvert, outcome } = mountActions()
    await pressAdvert()
    expect(advertButton()!.attributes('disabled')).toBeDefined()
    expect(outcome()).toBe('')
    answer.resolve()
    await flushPromises()
    expect(sendAdvert).toHaveBeenCalledOnce()
    expect(outcome()).toBe('Advert sent.')
    expect(advertButton()!.attributes('disabled')).toBeUndefined()
  })

  it.each([
    ['the API’s reason', new MeshApiError(503, 'x', 'The radio is busy.'), 'The radio is busy.'],
    ['that it failed, with no reason', new Error('down'), 'The advert could not be sent.'],
    [
      'that it failed, when the API gives no reason',
      new MeshApiError(500, 'x'),
      'The advert could not be sent.',
    ],
  ])('says %s', async (_label, error, expected) => {
    sendAdvert.mockRejectedValueOnce(error)
    const { pressAdvert, outcome, advertButton } = mountActions()
    await pressAdvert()
    expect(outcome()).toBe(expected)
    expect(advertButton()!.attributes('disabled')).toBeUndefined()
  })

  it('sends an advert only from a browser that has signed in to send', () => {
    useMeshMessagesStore().setSignedIn(false)
    expect(mountActions().advertButton()).toBeUndefined()
  })

  describe('adding a contact', () => {
    const KEY = 'ab'.repeat(32)

    async function openForm() {
      const { actions, outcome, pressAdvert } = mountActions()
      const button = (name: string) =>
        actions.findAll('button').find((found) => found.text() === name)!
      const field = (label: string) => {
        const caption = actions.findAll('label').find((found) => found.text() === label)!
        return actions.get<HTMLInputElement>(`[id="${caption.attributes('for')}"]`)
      }
      const submit = async () => {
        await actions.get('form').trigger('submit')
        await flushPromises()
      }
      await button('Add contact').trigger('click')
      await flushPromises()
      return { actions, button, field, submit, outcome, pressAdvert }
    }

    it('asks for the key, and closes again from either button', async () => {
      const { actions, button, field } = await openForm()
      const opener = button('Add contact')
      for (const closer of ['Cancel', 'Add contact']) {
        expect(opener.attributes('aria-expanded')).toBe('true')
        expect(document.activeElement).toBe(field('Public key').element)
        await button(closer).trigger('click')
        expect(actions.find('form').exists()).toBe(false)
        expect(opener.attributes('aria-expanded')).toBe('false')
        expect(document.activeElement).toBe(opener.element)
        await opener.trigger('click')
        await flushPromises()
      }
      expect(addContact).not.toHaveBeenCalled()
    })

    it('takes a key in capitals and broken over lines, and opens their conversation', async () => {
      const { actions, field, submit } = await openForm()
      await field('Public key').setValue(` ${'AB'.repeat(16)} ${'ab'.repeat(16)} `)
      await field('Name (optional)').setValue(' Dave ')
      await submit()
      expect(addContact).toHaveBeenCalledExactlyOnceWith(KEY, 'Dave')
      expect(actions.emitted('start')).toEqual([[KEY]])
      expect(actions.emitted('changed')).toHaveLength(1)
      expect(actions.find('form').exists()).toBe(false)
    })

    it.each([
      ['too short', KEY.slice(1)],
      ['too long', `${KEY}a`],
      ['not hexadecimal', `${KEY.slice(1)}g`],
    ])('refuses a key that is %s, until it is changed', async (_label, typed) => {
      const { actions, field, submit } = await openForm()
      await field('Public key').setValue(typed)
      await field('Name (optional)').element.focus()
      await submit()
      expect(addContact).not.toHaveBeenCalled()
      expect(actions.text()).toContain('A public key is 64 characters')
      expect(field('Public key').attributes('aria-invalid')).toBe('true')
      expect(document.activeElement).toBe(field('Public key').element)
      await field('Public key').setValue(KEY)
      expect(actions.text()).not.toContain('A public key is 64 characters')
    })

    it('needs a key, and asks the radio once at a time', async () => {
      const answer = deferred<void>()
      addContact.mockReturnValueOnce(answer.promise)
      const { button, field, submit } = await openForm()
      expect(button('Add').attributes('disabled')).toBeDefined()
      await field('Public key').setValue(KEY)
      expect(button('Add').attributes('disabled')).toBeUndefined()
      await submit()
      await submit()
      expect(button('Adding…').attributes('disabled')).toBeDefined()
      expect(addContact).toHaveBeenCalledOnce()
      answer.resolve()
    })

    it.each([
      [
        'the API’s reason',
        new MeshApiError(502, 'x', 'Its list may be full.'),
        'Its list may be full.',
      ],
      ['that it failed, with no reason', new Error('down'), 'The contact could not be added.'],
    ])('says %s, and keeps what was typed', async (_label, error, expected) => {
      addContact.mockRejectedValueOnce(error)
      const { actions, button, field, submit } = await openForm()
      await field('Public key').setValue(KEY)
      await submit()
      expect(actions.text()).toContain(expected)
      expect(field('Public key').element.value).toBe(KEY)
      expect(button('Add').attributes('disabled')).toBeUndefined()
      expect(actions.emitted('start')).toBeUndefined()
    })

    it('asks a browser that hasn’t signed in to do so first', async () => {
      useMeshMessagesStore().setSignedIn(false)
      const { actions, field, submit } = await openForm()
      await field('Username').setValue('barney')
      await field('Password').setValue('long enough')
      await submit()
      expect(signInToSend).toHaveBeenCalledExactlyOnceWith('barney', 'long enough')
      expect(actions.emitted('changed')).toHaveLength(1)
      expect(document.activeElement).toBe(field('Public key').element)
    })

    it('asks to sign in again when the password was changed since', async () => {
      addContact.mockRejectedValueOnce(new MeshApiError(403, 'x', 'Sign in first.'))
      const { field, submit } = await openForm()
      await field('Public key').setValue(KEY)
      await submit()
      expect(document.contains(field('Username').element)).toBe(true)
    })

    it('clears what was said of the last advert', async () => {
      const { button, outcome, pressAdvert } = await openForm()
      await button('Cancel').trigger('click')
      await pressAdvert()
      expect(outcome()).toBe('Advert sent.')
      await button('Add contact').trigger('click')
      expect(outcome()).toBe('')
    })

    it('is not offered while sending is off', () => {
      useMeshMessagesStore().sending = meshSending({ loginSet: false })
      expect(mountActions().actions.text()).not.toContain('Add contact')
    })

    it('has no accessibility violations', async () => {
      expect(await axe((await openForm()).actions.element)).toHaveNoViolations()
    })
  })

  it('has no accessibility violations', async () => {
    expect(await axe(mountActions().actions.element)).toHaveNoViolations()
  })
})
