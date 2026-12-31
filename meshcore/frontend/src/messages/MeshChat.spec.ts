import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { axe } from 'jest-axe'
import { useMeshMessagesStore } from '../stores/meshMessagesStore'
import { fakeElementSize } from '../testing/elementSize'
import { meshMessage, meshSending } from '../testing/meshFixtures'
import MeshChat from './MeshChat.vue'
import MeshConversations from './MeshConversations.vue'

/**
 * The chat, on the kind of conversation its host chose. What matters: it says which kind it is,
 * each keeps its own search, and it makes the most of the room it is given.
 */

const NARROW = 400
const WIDE = 640
let chat: VueWrapper
let layout: ReturnType<typeof fakeElementSize>

beforeEach(async () => {
  setActivePinia(createPinia())
  layout = fakeElementSize(NARROW, 600)
  useMeshMessagesStore().receive([meshMessage(1)], meshSending())
  const api = {
    sendMessage: vi.fn(),
    signInToSend: vi.fn(),
    setChannelScope: vi.fn(),
    addScope: vi.fn(),
    announceRadio: vi.fn(),
    getPacket: vi.fn(),
  }
  chat = mount(MeshChat, { props: { api, kind: 'channels' }, attachTo: document.body })
  await flushPromises()
})
afterEach(() => {
  chat.unmount()
  vi.unstubAllGlobals()
})

const search = () => chat.find<HTMLInputElement>('input[type="search"]')
const rowNames = () => chat.findAll('.mesh-conversation-row-name').map((row) => row.text())
async function setWidth(width: number): Promise<void> {
  layout.resize({ width })
  await flushPromises()
}

describe('MeshChat', () => {
  it('lists the kind of conversation it is given, and says which that is', async () => {
    expect(chat.attributes('aria-label')).toBe('Mesh channels')
    expect(rowNames()).toEqual(['#test'])
    await chat.setProps({ kind: 'direct' })
    expect(chat.attributes('aria-label')).toBe('Mesh direct messages')
    expect(rowNames()).toEqual(['Alice'])
  })

  it('searches the kind on show, and each keeps its own', async () => {
    expect(search().attributes('aria-label')).toBe('Search channels')
    await search().setValue('zebra')
    expect(rowNames()).toEqual([])
    await chat.setProps({ kind: 'direct' })
    expect(search().attributes('aria-label')).toBe('Search contacts')
    expect(search().element.value).toBe('')
    expect(rowNames()).toEqual(['Alice'])
    await chat.setProps({ kind: 'channels' })
    expect(search().element.value).toBe('zebra')
  })

  it('has no search beside a conversation that has taken its list’s place', async () => {
    await chat.get('.mesh-conversation-row').trigger('click')
    expect(search().exists()).toBe(false)
    expect(rowNames()).toEqual([])
    await setWidth(WIDE)
    expect(search().exists()).toBe(true)
    expect(rowNames()).toEqual(['#test'])
    expect(chat.find('[role="log"]').exists()).toBe(true)
    await setWidth(WIDE - 1)
    expect(search().exists()).toBe(false)
  })

  it('asks its host to read the messages again', () => {
    chat.getComponent(MeshConversations).vm.$emit('changed')
    expect(chat.emitted('changed')).toHaveLength(1)
  })

  it('tells its host of a new order to save, and of a route to show on the map', () => {
    const arrangement = { favourites: ['channel:#test'], channelOrder: [] }
    chat.getComponent(MeshConversations).vm.$emit('arranged', arrangement)
    chat.getComponent(MeshConversations).vm.$emit('replay')
    expect(chat.emitted('arranged')).toEqual([[arrangement]])
    expect(chat.emitted('replay')).toHaveLength(1)
  })

  it('has no accessibility violations, with the list or a conversation', async () => {
    expect(await axe(chat.element)).toHaveNoViolations()
    await chat.get('.mesh-conversation-row').trigger('click')
    expect(await axe(chat.element)).toHaveNoViolations()
  })
})
