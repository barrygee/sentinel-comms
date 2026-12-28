import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { axe } from 'jest-axe'
import { useMeshMessagesStore } from '../stores/meshMessagesStore'
import { fakeElementSize } from '../testing/elementSize'
import { ALICE_KEY, meshMessage, meshSending } from '../testing/meshFixtures'
import MeshChat from './MeshChat.vue'
import MeshConversations from './MeshConversations.vue'

/**
 * The chat's column. What matters: both kinds of conversation can be reached and searched, each
 * says what is unread in it, and there is a way out.
 */

const NARROW = 400
const WIDE = 640
let chat: VueWrapper

beforeEach(async () => {
  setActivePinia(createPinia())
  fakeElementSize(NARROW, 600)
  const store = useMeshMessagesStore()
  store.receive([meshMessage(1)], meshSending())
  const api = {
    sendMessage: vi.fn(),
    signInToSend: vi.fn(),
    setChannelScope: vi.fn(),
    addScope: vi.fn(),
  }
  chat = mount(MeshChat, { props: { api, width: NARROW }, attachTo: document.body })
  await flushPromises()
})
afterEach(() => {
  chat.unmount()
  vi.unstubAllGlobals()
})

const tab = (name: string) =>
  chat.findAll<HTMLElement>('[role="tab"]').find((found) => found.text().startsWith(name))!
const search = () => chat.find<HTMLInputElement>('input[type="search"]')
const rowNames = () => chat.findAll('.mesh-conversation-row-name').map((row) => row.text())

describe('MeshChat', () => {
  it('has the channels, then the direct messages, a tab each', async () => {
    expect(rowNames()).toEqual(['#test'])
    expect(tab('Channels').attributes('aria-selected')).toBe('true')
    await tab('Direct').trigger('click')
    expect(useMeshMessagesStore().chatKind).toBe('direct')
    expect(rowNames()).toEqual(['Alice'])
    const body = chat.get('[role="tabpanel"]')
    expect(tab('Direct').attributes('aria-controls')).toBe(body.attributes('id'))
    expect(body.attributes('aria-labelledby')).toBe(tab('Direct').attributes('id'))
  })

  it('counts what nobody has read in each', async () => {
    useMeshMessagesStore().messages = [
      meshMessage(4, { channelName: null, peerPublicKey: ALICE_KEY }),
      meshMessage(3),
      meshMessage(2),
    ]
    await flushPromises()
    expect(tab('Channels').text()).toBe('Channels 2 unread')
    expect(tab('Direct').text()).toBe('Direct 1 unread')
    await chat.get('.mesh-conversation-row').trigger('click')
    expect(tab('Channels').text()).toBe('Channels')
  })

  it('searches the tab on show, and each keeps its own', async () => {
    expect(search().attributes('aria-label')).toBe('Search channels')
    await search().setValue('zebra')
    expect(rowNames()).toEqual([])
    await tab('Direct').trigger('click')
    expect(search().attributes('aria-label')).toBe('Search contacts')
    expect(search().element.value).toBe('')
    expect(rowNames()).toEqual(['Alice'])
    await tab('Channels').trigger('click')
    expect(search().element.value).toBe('zebra')
  })

  it('has no search beside a conversation that has taken its list’s place', async () => {
    await chat.get('.mesh-conversation-row').trigger('click')
    expect(search().exists()).toBe(false)
    expect(rowNames()).toEqual([])
    await chat.setProps({ width: WIDE })
    expect(search().exists()).toBe(true)
    expect(rowNames()).toEqual(['#test'])
    expect(chat.find('[role="log"]').exists()).toBe(true)
    await chat.setProps({ width: WIDE - 1 })
    expect(search().exists()).toBe(false)
  })

  it('takes the keyboard to the tab on show', async () => {
    await tab('Direct').trigger('click')
    ;(chat.vm as unknown as { focus: () => void }).focus()
    expect(document.activeElement).toBe(tab('Direct').element)
  })

  it('asks its host to close it, where the host gives no other way, and to read the messages again', async () => {
    expect(chat.find('button[aria-label="Close chat"]').exists()).toBe(false)
    await chat.setProps({ isClosable: true })
    await chat.get('button[aria-label="Close chat"]').trigger('click')
    expect(chat.emitted('close')).toHaveLength(1)
    chat.getComponent(MeshConversations).vm.$emit('changed')
    expect(chat.emitted('changed')).toHaveLength(1)
  })

  it('has no accessibility violations, with the list or a conversation', async () => {
    expect(await axe(chat.element)).toHaveNoViolations()
    await chat.get('.mesh-conversation-row').trigger('click')
    expect(await axe(chat.element)).toHaveNoViolations()
  })
})
