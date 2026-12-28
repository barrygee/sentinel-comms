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
 * Writing to someone new, and announcing the radio. What matters: only people are offered, never
 * the operator's own radios, and what came of announcing is said.
 */

const announceRadio = vi.fn<MeshApi['announceRadio']>()

enableAutoUnmount(afterEach)
beforeEach(() => {
  setActivePinia(createPinia())
  document.body.innerHTML = ''
  announceRadio.mockReset().mockResolvedValue(undefined)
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
    props: { api: { announceRadio } },
    attachTo: document.body,
  })
  const announceButton = () =>
    actions.findAll('button').find((found) => found.text() === 'Announce')
  return {
    actions,
    picker: () => actions.get('[role="combobox"][aria-label="New message to"]'),
    announceButton,
    outcome: () => actions.get('[aria-live="polite"]').text(),
    announce: async () => {
      await announceButton()!.trigger('click')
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

  it('announces the radio, once at a time, and says so', async () => {
    const answer = deferred<void>()
    announceRadio.mockReturnValueOnce(answer.promise)
    const { announceButton, announce, outcome } = mountActions()
    await announce()
    expect(announceButton()!.attributes('disabled')).toBeDefined()
    expect(outcome()).toBe('')
    answer.resolve()
    await flushPromises()
    expect(announceRadio).toHaveBeenCalledOnce()
    expect(outcome()).toBe('Announced.')
    expect(announceButton()!.attributes('disabled')).toBeUndefined()
  })

  it.each([
    ['the API’s reason', new MeshApiError(503, 'x', 'The radio is busy.'), 'The radio is busy.'],
    ['that it failed, with no reason', new Error('down'), 'The radio could not be announced.'],
    [
      'that it failed, when the API gives no reason',
      new MeshApiError(500, 'x'),
      'The radio could not be announced.',
    ],
  ])('says %s', async (_label, error, expected) => {
    announceRadio.mockRejectedValueOnce(error)
    const { announce, outcome, announceButton } = mountActions()
    await announce()
    expect(outcome()).toBe(expected)
    expect(announceButton()!.attributes('disabled')).toBeUndefined()
  })

  it('announces only from a browser that has signed in to send', () => {
    useMeshMessagesStore().setSignedIn(false)
    expect(mountActions().announceButton()).toBeUndefined()
  })

  it('has no accessibility violations', async () => {
    expect(await axe(mountActions().actions.element)).toHaveNoViolations()
  })
})
