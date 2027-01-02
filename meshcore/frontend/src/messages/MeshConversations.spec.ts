import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { axe } from 'jest-axe'
import { MeshApiError, type MeshApi } from '../api/meshApi'
import type { MeshMessage, MeshPacketDetail, MeshRouteStop, MeshSending } from '../api/meshTypes'
import { MESH_DETAIL_SETTLE_MS } from '../composables/useMeshPacketDetail'
import { useMeshMessages } from '../composables/useMeshMessages'
import { useMeshMessagesStore, type MeshConversationKind } from '../stores/meshMessagesStore'
import { useMeshStore, type MeshMapRequest } from '../stores/meshStore'
import { dateAndTime, hoursAndMinutes, logTime } from '../log/packetText'
import { deferred } from '../testing/deferred'
import { fakeElementSize } from '../testing/elementSize'
import {
  ALICE_KEY,
  HEARD_AT,
  meshHearing,
  meshMessage,
  meshNode,
  meshPacket,
  meshPacketDetail,
  meshSending,
  routeStop,
  travelled,
} from '../testing/meshFixtures'
import { clickOption, openOptions, optionLabel } from '../testing/selectMenus'
import MeshConversations from './MeshConversations.vue'

/**
 * The channels and the direct messages, run whole against a fake API. What matters: a message
 * goes to the conversation on show, exactly once and only when it can; signing in
 * is asked for once; a failure says why and keeps what was written; and the keyboard
 * is never left on something that has gone.
 */

let messages: MeshMessage[]
let sending: MeshSending
let wrapper: VueWrapper
let layout: ReturnType<typeof fakeElementSize>
const addContact = vi.fn<MeshApi['addContact']>()
const readContact = vi.fn<MeshApi['readContact']>()
const nameContact = vi.fn<MeshApi['nameContact']>()
const deleteContact = vi.fn<MeshApi['deleteContact']>()
const sendMessage = vi.fn<MeshApi['sendMessage']>()
const signInToSend = vi.fn<MeshApi['signInToSend']>()
const addScope = vi.fn<MeshApi['addScope']>()
const setChannelScope = vi.fn<MeshApi['setChannelScope']>()
const listMessages = vi.fn<MeshApi['listMessages']>()
const getPacket = vi.fn<MeshApi['getPacket']>()
const onArranged = vi.fn()
const onReplay = vi.fn()

beforeEach(() => {
  setActivePinia(createPinia())
  layout = fakeElementSize(300, 200)
  messages = [meshMessage(1)]
  sending = meshSending()
  sendMessage.mockReset().mockImplementation(async () => meshMessage(50))
  signInToSend.mockReset().mockImplementation(async () => {
    sending = { ...sending, signedIn: true }
  })
  addContact.mockReset().mockResolvedValue(undefined)
  readContact.mockReset().mockResolvedValue(null)
  nameContact.mockReset()
  deleteContact.mockReset().mockResolvedValue(undefined)
  addScope.mockReset()
  setChannelScope.mockReset()
  listMessages.mockReset().mockImplementation(async () => messages)
  getPacket.mockReset()
  onArranged.mockReset()
  onReplay.mockReset()
  // jsdom has no layout, so nothing to scroll.
  Element.prototype.scrollIntoView = vi.fn()
})
afterEach(() => {
  wrapper.unmount()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** The panel's part in it: reading the messages, again when they are out of date, and arranging. */
const Host = defineComponent({
  props: {
    api: { type: Object, required: true },
    kind: { type: String, required: true },
    searchText: { type: String, default: '' },
    isSideBySide: Boolean,
  },
  setup(props) {
    const api = props.api as InstanceType<typeof MeshConversations>['$props']['api'] &
      Parameters<typeof useMeshMessages>[0]
    const { read } = useMeshMessages(api)
    const isArranging = ref(false)
    const list = ref<InstanceType<typeof MeshConversations> | null>(null)
    return () =>
      h('div', [
        list.value?.canArrange &&
          h('button', { onClick: () => (isArranging.value = !isArranging.value) }, 'Arrange'),
        h(MeshConversations, {
          ref: list,
          isArranging: isArranging.value,
          'onUpdate:isArranging': (value: boolean) => (isArranging.value = value),
          key: props.kind,
          api,
          kind: props.kind as MeshConversationKind,
          searchText: props.searchText,
          isSideBySide: props.isSideBySide,
          onChanged: () => void read(),
          onArranged,
          onReplay,
        }),
      ])
  },
})

async function show(
  kind: MeshConversationKind = 'channels',
  props: { isSideBySide?: boolean } = {},
): Promise<void> {
  const api = {
    listMessages,
    getSending: async () => sending,
    sendMessage,
    signInToSend,
    setChannelScope,
    addContact,
    readContact,
    nameContact,
    deleteContact,
    addScope,
    getPacket,
  }
  wrapper = mount(Host, { props: { api, kind, ...props }, attachTo: document.body })
  await flushPromises()
}

function button(name: string) {
  const found = wrapper
    .findAll('button')
    .find((candidate) => (candidate.attributes('aria-label') ?? candidate.text()).startsWith(name))
  if (!found) throw new Error(`no button named ${name}`)
  return found
}
async function press(name: string): Promise<void> {
  await button(name).trigger('click')
  await flushPromises()
}
/** Open a conversation from its own tab's list. */
async function open(name: string): Promise<void> {
  await wrapper.setProps({ kind: name.startsWith('#') ? 'channels' : 'direct' })
  await press(name)
}
/** The field with this caption on screen, or for a screen reader. */
function findField(caption: string) {
  const label = wrapper.findAll('label').find((candidate) => candidate.text() === caption)
  return wrapper.find<HTMLInputElement>(
    label ? `[id="${label.attributes('for')}"]` : `[aria-label="${caption}"]`,
  )
}
function field(caption: string) {
  const found = findField(caption)
  if (!found.exists()) throw new Error(`no field captioned ${caption}`)
  return found
}
const hasField = (caption: string) => findField(caption).exists()
const rows = () => wrapper.findAll('.mesh-conversation-row').map((row) => row.text())
const note = () => wrapper.get('[role="status"]').text()
async function submit(): Promise<void> {
  await wrapper.get('form').trigger('submit')
  await flushPromises()
}
async function openAndWrite(conversation: string, text: string): Promise<void> {
  await show()
  await open(conversation)
  await field('Message').setValue(text)
}

/** How many messages in #test are unread. */
function unreadInTest(): number {
  const store = useMeshMessagesStore()
  return store.unreadIn(store.conversations.find(({ label }) => label === '#test')!)
}

describe('the list', () => {
  it('shows each conversation’s latest message, and who wrote it where that isn’t plain', async () => {
    const alice = { channelName: null, peerPublicKey: ALICE_KEY, senderName: 'Alice' }
    messages = [meshMessage(2, { text: 'latest' }), meshMessage(1)]
    await show()
    // When it was is only said of a direct message.
    expect(rows()).toEqual(['#testBob: latest'])
    await wrapper.setProps({ kind: 'direct' })
    expect(rows()).toEqual(['AliceNo messages yet'])
    const unread = meshMessage(4, { ...alice, text: 'hi' })
    useMeshMessagesStore().messages = [unread, meshMessage(3, { senderName: null })]
    await nextTick()
    expect(wrapper.get('.mesh-conversation-row-title').text()).toBe('Alice1 unread')
    expect(rows()).toEqual([`Alice1 unread${logTime(unread.recordedAt, Date.now())}hi`])
    await wrapper.setProps({ kind: 'channels' })
    expect(rows()).toEqual(['#test1 unreadmessage 3'])
    useMeshMessagesStore().messages = [meshMessage(5, { ...alice, direction: 'out', text: 'yo' })]
    await wrapper.setProps({ kind: 'direct' })
    expect(rows()).toEqual([`Alice${logTime(HEARD_AT, Date.now())}You: yo`])
  })

  it('finds a conversation, and says when none match', async () => {
    await show('direct')
    expect(note()).toBe('')
    await wrapper.setProps({ searchText: ' ALI ' })
    expect(rows()).toHaveLength(1)
    await wrapper.setProps({ searchText: 'zebra' })
    expect(rows()).toEqual([])
    expect(note()).toBe('No contact matches.')
    await wrapper.setProps({ kind: 'channels' })
    expect(note()).toBe('No channel matches.')
  })

  it('says why it is empty', async () => {
    const answer = deferred<MeshMessage[]>()
    listMessages.mockReturnValueOnce(answer.promise)
    sending = meshSending({ radio: null })
    await show()
    expect(note()).toBe('Reading the messages…')
    answer.resolve([])
    await flushPromises()
    expect(note()).toBe('No messages yet.')
    wrapper.unmount()
    setActivePinia(createPinia())
    listMessages.mockRejectedValueOnce(new Error('down'))
    await show()
    expect(note()).toBe('The messages can’t be read.')
  })

  it('shows a long list a hundred at a time', async () => {
    const contacts = Array.from({ length: 150 }, (_, index) => ({
      publicKey: String(index).padStart(64, '0'),
      name: `Contact ${index}`,
    }))
    sending = meshSending({ radio: { ...meshSending().radio!, contacts } })
    await show('direct')
    expect(rows()).toHaveLength(100)
    await press('Show more')
    expect(rows()).toHaveLength(150)
    expect(wrapper.text()).not.toContain('Show more')
  })
})

describe('favourites and order', () => {
  const names = () => wrapper.findAll('.mesh-conversation-row-name').map((row) => row.text())
  const hasButton = (name: string) =>
    wrapper.findAll('button').some((candidate) => candidate.text() === name)
  const focusedName = () => document.activeElement?.getAttribute('aria-label')
  const lastArranged = () => onArranged.mock.lastCall?.[0]
  /** The radio's channels, or its contacts. */
  async function showNamed(kind: MeshConversationKind, ...called: string[]): Promise<void> {
    messages = []
    const radio = meshSending().radio!
    sending = meshSending({
      radio: {
        ...radio,
        channels: called.map((name, index) => ({ index, name, scope: '' })),
        contacts: called.map((name, index) => ({ name, publicKey: `${index + 1}`.repeat(64) })),
      },
    })
    await show(kind)
  }

  it('keeps a favourite at the top, says so, and keeps the keyboard on its star', async () => {
    await showNamed('channels', '#a', '#b', '#c')
    expect(button('Favourite #c').attributes()).toMatchObject({
      'aria-pressed': 'false',
      title: 'Add to favourites',
    })
    await press('Favourite #c')
    expect(names()).toEqual(['#c', '#a', '#b'])
    expect(focusedName()).toBe('Favourite #c')
    expect(button('Favourite #c').attributes()).toMatchObject({
      'aria-pressed': 'true',
      title: 'Remove from favourites',
    })
    expect(lastArranged()).toEqual({ favourites: ['channel:#c'], channelOrder: [] })
    await press('Favourite #c')
    expect(names()).toEqual(['#a', '#b', '#c'])
    expect(lastArranged()).toEqual({ favourites: [], channelOrder: [] })
  })

  it('moves channels a step at a time from the keyboard, no further than the ends', async () => {
    await showNamed('channels', '#a', '#b', '#c')
    await press('Arrange')
    expect(wrapper.find('[aria-label^="Favourite"]').exists()).toBe(false)
    await press('Move #a down')
    expect(names()).toEqual(['#b', '#a', '#c'])
    expect(focusedName()).toBe('Move #a down')
    expect(wrapper.text()).toContain('#a, 2 of 3')
    await press('Move #a up')
    expect(names()).toEqual(['#a', '#b', '#c'])
    expect(focusedName()).toBe('Move #a up')
    onArranged.mockReset()
    expect(button('Move #a up').attributes('aria-disabled')).toBe('true')
    expect(button('Move #c down').attributes('aria-disabled')).toBe('true')
    expect(button('Move #b up').attributes('aria-disabled')).toBeUndefined()
    await press('Move #a up')
    await press('Move #c down')
    expect(onArranged).not.toHaveBeenCalled()
    await press('Arrange')
    expect(wrapper.find('[aria-label^="Move"]').exists()).toBe(false)
    expect(button('Favourite #a').exists()).toBe(true)
  })

  it('moves a channel by dragging its grip', async () => {
    await showNamed('channels', '#a', '#b')
    await press('Arrange')
    const items = wrapper.findAll('.mesh-conversation-item')
    items.forEach(({ element }, index) => {
      element.getBoundingClientRect = () => new DOMRect(0, index * 40, 100, 40)
    })
    const grip = wrapper.get('.mesh-move-buttons-grip')
    Object.assign(grip.element, { setPointerCapture: vi.fn() })
    await grip.trigger('pointerdown')
    expect(items[0]!.classes()).toContain('mesh-conversations-row--dragged')
    grip.element.dispatchEvent(new MouseEvent('pointermove', { clientY: 75 }))
    await nextTick()
    expect(items[1]!.classes()).toContain('mesh-conversations-row--drop-after')
    grip.element.dispatchEvent(new MouseEvent('pointerup'))
    await nextTick()
    expect(names()).toEqual(['#b', '#a'])
    expect(lastArranged().channelOrder).toEqual(['channel:#b', 'channel:#a'])
  })

  it('orders only the favourites among contacts, and only once there are two', async () => {
    await showNamed('direct', 'Ann', 'Ben', 'Cat')
    await press('Favourite Cat')
    expect(hasButton('Arrange')).toBe(false)
    await press('Favourite Ben')
    expect(names()).toEqual(['Cat', 'Ben', 'Ann'])
    await press('Arrange')
    expect(wrapper.find('[aria-label="Move Ann up"]').exists()).toBe(false)
    await press('Move Ben up')
    expect(names()).toEqual(['Ben', 'Cat', 'Ann'])
  })

  it('can’t be arranged while searching, or once a conversation is opened', async () => {
    await showNamed('channels', '#a', '#b')
    await press('Arrange')
    await wrapper.setProps({ searchText: '#' })
    expect(names()).toHaveLength(2)
    expect(hasButton('Arrange')).toBe(false)
    expect(wrapper.find('[aria-label^="Move"]').exists()).toBe(false)
    await wrapper.setProps({ searchText: '' })
    expect(wrapper.find('[aria-label^="Move"]').exists()).toBe(true)
    await press('#a')
    await press('All channels')
    expect(hasButton('Arrange')).toBe(true)
    expect(wrapper.find('[aria-label^="Move"]').exists()).toBe(false)
  })

  it('keeps a favourite contact listed with no messages, though the radio doesn’t know them', async () => {
    await showNamed('direct')
    expect(names()).toEqual([])
    useMeshStore().setNodes([meshNode(ALICE_KEY, { name: 'Alice', role: 'companion' })])
    useMeshMessagesStore().arrangement = {
      favourites: [`node:${ALICE_KEY}`, 'channel:#gone', 'node:short'],
      channelOrder: [],
    }
    await nextTick()
    expect(names()).toEqual(['Alice'])
  })

  it('has no accessibility violations, arranging or not', async () => {
    await showNamed('channels', '#a', '#b')
    expect(await axe(wrapper.element)).toHaveNoViolations()
    await press('Arrange')
    expect(await axe(wrapper.element)).toHaveNoViolations()
  })
})

describe('the route of a message', () => {
  const relay = routeStop('aa'.repeat(32), [-2, 54], { name: 'Hilltop' })
  const observer = routeStop('bb'.repeat(32), [-1, 55], { kind: 'observer', name: 'Base' })
  const heardVia = (...stops: MeshRouteStop[]) => meshHearing({ route: travelled(...stops) })
  const routeButton = (name = 'Bob') => button(`Route of the message from ${name}`)
  const isOpen = () => wrapper.find('.mesh-message-route').exists()
  const routeText = () => wrapper.get('.mesh-message-route').text()
  const noteText = () => wrapper.get('.mesh-message-route [role="status"]').text()
  let requests: MeshMapRequest[]

  /** Open #test with these messages, listening for what is asked of the map. */
  async function openWith(...shown: MeshMessage[]): Promise<void> {
    messages = shown
    requests = []
    useMeshStore().onMapRequest((request) => requests.push(request))
    await show()
    await open('#test')
  }

  it('lists the repeaters it came by and draws them on the map, once', async () => {
    const detail = meshPacketDetail('p1', {
      observationCount: 1,
      hearings: [heardVia(relay, observer)],
    })
    const answer = deferred<MeshPacketDetail>()
    getPacket.mockReturnValue(answer.promise)
    await openWith(meshMessage(1, { packetHash: 'p1' }))
    expect(getPacket).not.toHaveBeenCalled()
    expect(routeButton().attributes('aria-expanded')).toBe('false')
    await wrapper.get('.mesh-message-box').trigger('click')
    expect(noteText()).toBe('Reading the route…')
    answer.resolve(detail)
    await flushPromises()
    expect(getPacket.mock.calls[0]![0]).toBe('p1')
    expect(routeButton().attributes('aria-expanded')).toBe('true')
    expect(routeText()).toContain('Hilltop')
    expect(requests).toEqual([{ kind: 'replay', packet: detail }])
    // Only the button may take someone on a phone from the chat to the map.
    expect(onReplay).not.toHaveBeenCalled()
    expect(await axe(wrapper.element)).toHaveNoViolations()

    await press('Replay on map')
    expect(requests).toEqual([1, 2].map(() => ({ kind: 'replay', packet: detail })))
    expect(onReplay).toHaveBeenCalledOnce()
    expect(isOpen()).toBe(true)
  })

  it('is hidden by its own button, which leaves the keyboard on the message', async () => {
    getPacket.mockResolvedValue(meshPacketDetail('p1', { hearings: [heardVia(relay, observer)] }))
    await openWith(meshMessage(1, { packetHash: 'p1' }))
    await routeButton().trigger('click')
    await flushPromises()
    button('Hide path').element.focus()
    await press('Hide path')
    expect(isOpen()).toBe(false)
    expect(routeButton().attributes('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(routeButton().element)
  })

  it('leaves the keyboard where it is when it is hidden from elsewhere', async () => {
    await openWith(meshMessage(1))
    await routeButton().trigger('click')
    const reply = wrapper.get<HTMLElement>('.mesh-message-reply').element
    reply.focus()
    await wrapper.get('.mesh-message-box').trigger('click')
    expect(isOpen()).toBe(false)
    expect(document.activeElement).toBe(reply)
  })

  it('is read again as more of its own packet is heard, without drawing it again', async () => {
    getPacket.mockResolvedValue(meshPacketDetail('p1', { hearings: [heardVia(relay, observer)] }))
    await openWith(meshMessage(1, { packetHash: 'p1' }))
    await routeButton().trigger('click')
    await flushPromises()
    const reads = getPacket.mock.calls.length
    vi.useFakeTimers()
    onTestFinished(() => void vi.useRealTimers())
    useMeshStore().receivePacket(meshPacket('other', { observationCount: 5 }))
    await vi.advanceTimersByTimeAsync(MESH_DETAIL_SETTLE_MS)
    expect(getPacket).toHaveBeenCalledTimes(reads)
    useMeshStore().receivePacket(meshPacket('p1', { observationCount: 5 }))
    await vi.advanceTimersByTimeAsync(MESH_DETAIL_SETTLE_MS)
    expect(getPacket).toHaveBeenCalledTimes(reads + 1)
    expect(requests).toHaveLength(1)
  })

  it('leaves out the radio sending it, and says when no repeater was heard', async () => {
    const sent = heardVia(routeStop('bb'.repeat(32), [-1, 55], { kind: 'sender' }))
    getPacket.mockResolvedValue(meshPacketDetail('p1', { hearings: [sent] }))
    await openWith(meshMessage(1, { direction: 'out', status: 'sent', packetHash: 'p1' }))
    await routeButton('You').trigger('click')
    await flushPromises()
    expect(noteText()).toBe('No repeater was heard passing this on.')
    expect(document.body.textContent).not.toContain('passed on by a repeater')
    expect(requests).toEqual([])
  })

  it('draws nothing, and offers no replay, for a route with no known places', async () => {
    const unplaced = [relay, observer].map((stop) => ({ ...stop, longitude: null, latitude: null }))
    getPacket.mockResolvedValue(meshPacketDetail('p1', { hearings: [heardVia(...unplaced)] }))
    await openWith(meshMessage(1, { packetHash: 'p1' }))
    await routeButton().trigger('click')
    await flushPromises()
    expect(routeText()).toContain('Hilltop')
    expect(routeText()).not.toContain('Replay')
    expect(requests).toEqual([])
  })

  it('says why there is no route to show', async () => {
    getPacket.mockRejectedValue(new MeshApiError(404, 'gone'))
    await openWith(meshMessage(2, { packetHash: 'p1', senderName: 'Ann' }), meshMessage(1))
    await routeButton('Ann').trigger('click')
    await flushPromises()
    expect(noteText()).toBe('This route can’t be read. It may be too old to be kept.')
    // One at a time: the other shuts.
    await routeButton('Bob').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.mesh-message-route')).toHaveLength(1)
    expect(noteText()).toBe('The route of this message isn’t known.')
    await press('Hide path')
    expect(isOpen()).toBe(false)
  })

  it('stays as it is for a click on something else in the message', async () => {
    await openWith(meshMessage(1))
    await wrapper.get('.mesh-message-reply').trigger('click')
    expect(isOpen()).toBe(false)
    const selection = vi.spyOn(document, 'getSelection')
    selection.mockReturnValue({ toString: () => 'mess' } as Selection)
    await wrapper.get('.mesh-message-box').trigger('click')
    expect(isOpen()).toBe(false)
    selection.mockRestore()
    await wrapper.get('.mesh-message-box').trigger('click')
    await wrapper.get('.mesh-message-route').trigger('click')
    expect(isOpen()).toBe(true)
    await wrapper.get('.mesh-message-box').trigger('click')
    expect(isOpen()).toBe(false)
  })
})

describe('writing to someone new', () => {
  const DAN_KEY = 'dd'.repeat(32)
  const newMessageTo = () => wrapper.find('[role="combobox"][aria-label="New message to"]')

  it('opens a conversation with whoever is chosen, and sends to them', async () => {
    useMeshStore().setNodes([meshNode(DAN_KEY, { name: 'Dan', role: 'companion' })])
    await show('direct')
    // Twice, as they may be chosen again before anything is sent.
    for (const _choice of ['first', 'second']) {
      await newMessageTo().trigger('click')
      await clickOption('Dan')
      expect(wrapper.get('h2').text()).toBe('Dan')
      expect(document.activeElement).toBe(wrapper.get('h2').element)
      await press('All contacts')
    }
    expect(rows()).toEqual(['AliceNo messages yet', 'DanNo messages yet'])
    await press('Dan')
    await field('Message').setValue('hello')
    await submit()
    expect(sendMessage).toHaveBeenCalledExactlyOnceWith({ contactKey: DAN_KEY }, 'hello')
  })

  it('adds a contact by their key, has the messages read again, and opens their conversation', async () => {
    await show('direct')
    await press('Add contact')
    await field('Public key').setValue(DAN_KEY)
    listMessages.mockClear()
    await submit()
    expect(addContact).toHaveBeenCalledExactlyOnceWith(DAN_KEY, '')
    expect(listMessages).toHaveBeenCalledOnce()
    expect(wrapper.get('h2').text()).toBe(DAN_KEY.slice(0, 8))
    expect(hasField('Message')).toBe(true)
  })

  it('answers someone who wrote without being one of the radio’s contacts', async () => {
    messages = [1, 2].map((id) =>
      meshMessage(id, {
        channelName: null,
        peerPublicKey: id === 1 ? DAN_KEY : 'ee'.repeat(32),
        senderName: id === 1 ? 'Dan' : 'Hilltop',
      }),
    )
    useMeshStore().setNodes([
      meshNode(DAN_KEY, { name: 'Dan', role: 'companion' }),
      meshNode('ee'.repeat(32), { name: 'Hilltop', role: 'repeater' }),
    ])
    await show('direct')
    await press('Dan')
    expect(hasField('Message')).toBe(true)
    await press('All contacts')
    // A repeater is no one to write to.
    await press('Hilltop')
    expect(hasField('Message')).toBe(false)
  })

  it('is offered for direct messages only, and only with a radio to send by', async () => {
    await show('channels')
    expect(newMessageTo().exists()).toBe(false)
    await wrapper.setProps({ kind: 'direct' })
    expect(newMessageTo().exists()).toBe(true)
    useMeshMessagesStore().sending = meshSending({ radio: null })
    await nextTick()
    expect(newMessageTo().exists()).toBe(false)
  })
})

describe('the details of a contact', () => {
  const ALICE = `node:${ALICE_KEY}`
  const fromAlice = (id: number, text = `from Alice ${id}`) =>
    meshMessage(id, { channelName: null, peerPublicKey: ALICE_KEY, senderName: 'Alice', text })
  const detailsButton = () => button('Contact details')
  const heading = () => wrapper.get('h2').text()
  const authors = () => wrapper.findAll('.mesh-message').map((entry) => entry.text())

  beforeEach(() => {
    messages = [fromAlice(1)]
  })

  it('take the messages’ place and give it back, with what is being written kept', async () => {
    await show('direct')
    await press('Alice')
    await field('Message').setValue('half a mess')
    expect(detailsButton().attributes('aria-pressed')).toBe('false')
    await press('Contact details')
    expect(detailsButton().attributes('aria-pressed')).toBe('true')
    expect(wrapper.find('[aria-label="Details of Alice"]').isVisible()).toBe(true)
    expect(wrapper.get('[role="log"]').isVisible()).toBe(false)
    expect(field('Message').isVisible()).toBe(false)
    await press('Contact details')
    expect(wrapper.find('[aria-label="Details of Alice"]').exists()).toBe(false)
    expect(wrapper.get('[role="log"]').isVisible()).toBe(true)
    expect(field('Message').element.value).toBe('half a mess')
  })

  it('are not offered for a channel', async () => {
    messages = [meshMessage(1)]
    await show()
    await press('#test')
    expect(wrapper.find('[aria-label="Contact details"]').exists()).toBe(false)
  })

  it('leave what comes in behind them unread, and marked as new once they are closed', async () => {
    const store = useMeshMessagesStore()
    const unread = () => store.unreadIn(store.conversations.find(({ key }) => key === ALICE)!)
    await show('direct')
    await press('Alice')
    await press('Contact details')
    store.messages = [fromAlice(2), fromAlice(1)]
    await nextTick()
    document.dispatchEvent(new Event('visibilitychange'))
    await nextTick()
    expect(unread()).toBe(1)
    await press('Contact details')
    expect(unread()).toBe(0)
    const newLine = wrapper.get('.mesh-message-divider--new').element
    expect(newLine.nextElementSibling!.textContent).toContain('from Alice 2')
  })

  it('show the map for where they are', async () => {
    readContact.mockResolvedValue({
      name: 'Alice',
      lastAdvertAt: null,
      latitude: 51,
      longitude: -1,
      route: null,
    })
    await show('direct')
    await press('Alice')
    await press('Contact details')
    await press('Show on map')
    expect(onReplay).toHaveBeenCalledOnce()
  })

  it('give them another name everywhere, or back their own', async () => {
    useMeshStore().setNodes([meshNode(ALICE_KEY, { name: 'Alice', role: 'companion' })])
    nameContact.mockImplementation(async (publicKey, name) => {
      sending = { ...sending, contactNames: name ? { [publicKey]: name } : {} }
    })
    await show('direct')
    await press('Alice')
    await press('Contact details')
    for (const [typed, shown] of [
      ['Mum', 'Mum'],
      ['', 'Alice'],
    ] as const) {
      await field('Name').setValue(typed)
      await wrapper.get('form[aria-label="Name of this contact"]').trigger('submit')
      await flushPromises()
      expect(heading()).toBe(shown)
      expect(authors()[0]).toMatch(new RegExp(`^${shown}from Alice 1`))
    }
  })

  it('leave each writer’s own name in a room, where many write under its key', async () => {
    useMeshStore().setNodes([meshNode(ALICE_KEY, { name: 'Club', role: 'room' })])
    sending = meshSending({ contactNames: { [ALICE_KEY]: 'My club' } })
    messages = [{ ...fromAlice(1), senderName: 'Zed' }]
    await show('direct')
    await press('My club')
    expect(authors()[0]).toMatch(/^Zed/)
  })

  it('show own names with a server from before they could be changed', async () => {
    const { contactNames: _contactNames, ...older } = meshSending()
    sending = older as MeshSending
    await show('direct')
    await press('Alice')
    expect(heading()).toBe('Alice')
  })

  describe('deleting them', () => {
    async function deleteOpenContact(): Promise<void> {
      await press('Contact details')
      await press('Delete contact')
      await wrapper
        .findAll('button')
        .find((candidate) => candidate.text() === 'Delete')!
        .trigger('click')
      await flushPromises()
    }

    it('takes them off the list at once, out of the favourites, and says so', async () => {
      const bobKey = 'b2'.repeat(32)
      const fromBob = meshMessage(2, { channelName: null, peerPublicKey: bobKey, text: 'from Bob' })
      messages = [fromBob, fromAlice(1)]
      sending.radio!.contacts.push({ publicKey: bobKey, name: 'Bob' })
      useMeshMessagesStore().arrangement = {
        favourites: [ALICE, `node:${bobKey}`],
        channelOrder: [],
      }
      await show('direct')
      await press('Alice')
      await field('Message').setValue('never sent')
      // The next read is yet to come: the list mustn't wait for it.
      listMessages.mockReturnValue(new Promise(() => {}))
      const readsBefore = listMessages.mock.calls.length
      await deleteOpenContact()

      expect(deleteContact).toHaveBeenCalledExactlyOnceWith(ALICE_KEY)
      expect(rows()).toHaveLength(1)
      expect(rows()[0]).toContain('Bob')
      const store = useMeshMessagesStore()
      expect(store.messages).toEqual([fromBob])
      expect(store.drafts).toEqual({})
      expect(store.openKeys.direct).toBeNull()
      expect(onArranged).toHaveBeenCalledExactlyOnceWith({
        favourites: [`node:${bobKey}`],
        channelOrder: [],
      })
      expect(listMessages.mock.calls.length).toBe(readsBefore + 1)
      expect(wrapper.findAll('[role="status"]').map((status) => status.text())).toContain(
        'Alice deleted',
      )
      expect(document.activeElement).toBe(wrapper.get('.mesh-conversation-row').element)
    })

    it('forgets that a conversation was started with them, with no favourites to change', async () => {
      const erinKey = 'e5'.repeat(32)
      messages = []
      sending.radio!.contacts = []
      useMeshStore().setNodes([meshNode(erinKey, { name: 'Erin', role: 'companion' })])
      useMeshMessagesStore().startWith(erinKey)
      await show('direct')
      await press('Erin')
      await deleteOpenContact()
      expect(rows()).toEqual([])
      expect(onArranged).not.toHaveBeenCalled()
    })

    it('leaves the list as it is when they can’t be deleted', async () => {
      deleteContact.mockRejectedValue(new MeshApiError(502, 'x', 'The radio refused.'))
      await show('direct')
      await press('Alice')
      await deleteOpenContact()
      expect(wrapper.get('.mesh-contact-delete [role="alert"]').text()).toBe('The radio refused.')
      await press('All contacts')
      expect(rows()).toHaveLength(1)
    })
  })

  it('has no accessibility violations', async () => {
    await show('direct')
    await press('Alice')
    await press('Contact details')
    expect(await axe(wrapper.element)).toHaveNoViolations()
  })
})

describe('replying on a channel', () => {
  const replyNames = () =>
    wrapper.findAll('.mesh-message-reply').map((reply) => reply.attributes('aria-label'))

  it('starts an answer to whoever wrote it, keeping what is written', async () => {
    await openAndWrite('#test', 'on my way')
    await press('Reply to Bob')
    expect(field('Message').element.value).toBe('@[Bob] on my way')
    expect(document.activeElement).toBe(field('Message').element)
  })

  it('starts one with nothing written yet', async () => {
    await show()
    await open('#test')
    await press('Reply to Bob')
    expect(field('Message').element.value).toBe('@[Bob] ')
  })

  it('keeps the answer for once this browser has signed in', async () => {
    sending = meshSending({ signedIn: false })
    await show()
    await open('#test')
    await press('Reply to Bob')
    expect(hasField('Message')).toBe(false)
    useMeshMessagesStore().setSignedIn(true)
    await nextTick()
    expect(field('Message').element.value).toBe('@[Bob] ')
  })

  it('is offered only for what someone with a name wrote', async () => {
    messages = [
      meshMessage(3, { direction: 'out', senderName: 'Base' }),
      meshMessage(2, { senderName: null }),
      meshMessage(1),
    ]
    await show()
    await open('#test')
    expect(replyNames()).toEqual(['Reply to Bob'])
  })

  it('is not offered on a channel the radio doesn’t have, or in a direct message', async () => {
    messages = [
      meshMessage(2, { channelName: null, peerPublicKey: ALICE_KEY, senderName: 'Alice' }),
      meshMessage(1, { channelName: '#gone' }),
    ]
    await show()
    await open('#gone')
    expect(wrapper.findAll('.mesh-message')).toHaveLength(1)
    expect(replyNames()).toEqual([])
    await open('Alice')
    expect(wrapper.findAll('.mesh-message')).toHaveLength(1)
    expect(replyNames()).toEqual([])
  })
})

describe('a conversation', () => {
  it('takes the list’s place where there is no room for both, and gives it back', async () => {
    await show()
    expect(wrapper.find('[role="log"]').exists()).toBe(false)
    await press('#test')
    expect(rows()).toEqual([])
    expect(document.activeElement).toBe(wrapper.get('h2').element)
    expect(wrapper.get('h2').text()).toBe('#test')
    await press('All channels')
    expect(wrapper.find('[role="log"]').exists()).toBe(false)
    expect(document.activeElement).toBe(button('#test').element)
  })

  it('opens beside the list where there is room, the latest to begin with', async () => {
    messages = [meshMessage(2, { channelName: '#busy' }), meshMessage(1)]
    await show('channels', { isSideBySide: true })
    const current = () =>
      wrapper
        .findAll('.mesh-conversation-row[aria-current]')
        .map((row) => row.get('.mesh-conversation-row-name').text())
    expect(current()).toEqual(['#busy'])
    expect(wrapper.get('h2').text()).toBe('#busy')
    expect(wrapper.find('.mesh-conversation-back').exists()).toBe(false)
    button('#test').element.focus()
    await press('#test')
    expect(current()).toEqual(['#test'])
    // The keyboard stays in the list, which is still there.
    expect(document.activeElement).toBe(button('#test').element)
  })

  it('is kept while its list is searched for another', async () => {
    await show('channels', { isSideBySide: true })
    await wrapper.setProps({ searchText: 'zebra' })
    expect(rows()).toEqual([])
    expect(wrapper.get('h2').text()).toBe('#test')
  })

  it('says when nobody has written yet', async () => {
    await show('direct')
    await press('Alice')
    expect(wrapper.get('[role="log"]').text()).toBe('No messages yet.')
  })

  it('shows who wrote each message and what became of ours', async () => {
    messages = [
      meshMessage(3, { direction: 'out', status: 'sent', text: 'hello' }),
      meshMessage(2, { senderName: null }),
      meshMessage(1),
    ]
    await show()
    await press('#test')
    const entries = wrapper.findAll('.mesh-message').map((entry) => entry.text())
    const time = hoursAndMinutes(HEARD_AT)
    expect(entries).toEqual([
      `Bobmessage 1  Route ${time}`,
      `Unknown sendermessage 2 Route ${time}`,
      `YouhelloSent  Route ${time}`,
    ])
    // The box holds the message and what became of it; the time stands beside it.
    expect(wrapper.findAll('.mesh-message-box').map((box) => box.text())).toEqual([
      'Bobmessage 1  Route',
      'Unknown sendermessage 2 Route',
      'YouhelloSent  Route',
    ])
    // With no name to answer and nothing sent, there is nothing to add to the second.
    expect(
      wrapper.findAll('.mesh-message').map((entry) => entry.find('.mesh-message-facts').exists()),
    ).toEqual([true, false, true])
    const when = wrapper.get('.mesh-message time').attributes()
    expect(when.datetime).toBe(new Date(HEARD_AT + 1).toISOString())
    expect(when.title).toBe(dateAndTime(HEARD_AT + 1))
  })

  it('makes a mention stand out, and groups what one person writes in a row', async () => {
    messages = [
      meshMessage(3, { direction: 'out', senderName: 'Base' }),
      meshMessage(2),
      meshMessage(1, { text: 'hello @[Alice] there' }),
    ]
    await show()
    await press('#test')
    expect(wrapper.get('.mesh-message-text').text()).toBe('hello @Alice there')
    expect(wrapper.findAll('.mesh-message-mention').map((part) => part.text())).toEqual(['@Alice'])
    const entries = wrapper.findAll('.mesh-message').map((entry) => entry.classes())
    expect(entries.map((classes) => classes.includes('mesh-message--continued'))).toEqual([
      false,
      true,
      false,
    ])
    expect(entries.map((classes) => classes.includes('mesh-message--own'))).toEqual([
      false,
      false,
      true,
    ])
  })

  describe('marks where what is new begins', () => {
    const dividers = () => wrapper.findAll('.mesh-message-divider').map((line) => line.text())
    const newLine = () => wrapper.find('.mesh-message-divider--new')

    /** Three messages, of which the last two came since the list was first read. */
    async function openWithTwoNew(): Promise<void> {
      await show()
      messages = [meshMessage(3), meshMessage(2), meshMessage(1)]
      useMeshMessagesStore().messages = messages
      await nextTick()
      await press('#test')
    }

    it('before the first unread message, for as long as the conversation is open', async () => {
      await openWithTwoNew()
      expect(newLine().text()).toBe('New')
      expect(newLine().element.nextElementSibling!.textContent).toContain('message 2')
      expect(unreadInTest()).toBe(0)
      useMeshMessagesStore().messages = [meshMessage(4), ...messages]
      await nextTick()
      expect(newLine().element.nextElementSibling!.textContent).toContain('message 2')
      await press('All channels')
      await press('#test')
      expect(newLine().exists()).toBe(false)
      expect(dividers()).toHaveLength(1)
    })

    it('again for what came while the page was hidden', async () => {
      const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
      await show()
      await press('#test')
      expect(newLine().exists()).toBe(false)
      hidden.mockReturnValue(true)
      document.dispatchEvent(new Event('visibilitychange'))
      useMeshMessagesStore().messages = [meshMessage(2), meshMessage(1)]
      await nextTick()
      expect(newLine().exists()).toBe(false)
      hidden.mockReturnValue(false)
      document.dispatchEvent(new Event('visibilitychange'))
      await nextTick()
      expect(newLine().element.nextElementSibling!.textContent).toContain('message 2')
    })

    it.each([
      ['starts from it when more is new than fits', -300, 200, true],
      ['stays at the end when it all fits', 50, 500, false],
    ])('and %s', async (_label, dividerTop, expected, hasLatestButton) => {
      vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(500)
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
        this: Element,
      ) {
        const isNew = this.classList.contains('mesh-message-divider--new')
        return { top: isNew ? dividerTop : 0 } as DOMRect
      })
      await openWithTwoNew()
      expect(wrapper.get('[role="log"]').element.scrollTop).toBe(expected)
      expect(wrapper.find('.mesh-latest-button').exists()).toBe(hasLatestButton)
    })
  })

  it('offers someone reading further up the way back down, with the keyboard', async () => {
    await show()
    await press('#test')
    const log = wrapper.get<HTMLElement>('[role="log"]')
    Object.defineProperties(log.element, {
      scrollHeight: { value: 500 },
      clientHeight: { value: 100 },
    })
    const latest = () => wrapper.find('.mesh-latest-button')
    expect(latest().exists()).toBe(false)
    log.element.scrollTop = 100
    await log.trigger('scroll')
    expect(latest().text()).toBe('Jump to latest')
    await latest().trigger('click')
    expect(log.element.scrollTop).toBe(500)
    expect(latest().exists()).toBe(false)
    expect(document.activeElement).toBe(log.element)
  })

  it.each([
    ['at the end, follows', 380, 500],
    ['further up, leaves', 100, 100],
  ])(
    'for a reader %s a new message, and a change of height',
    async (_label, scrollTop, expected) => {
      await show()
      await press('#test')
      const log = wrapper.get('[role="log"]')
      Object.defineProperties(log.element, {
        scrollHeight: { value: 500 },
        clientHeight: { value: 100 },
      })
      log.element.scrollTop = scrollTop
      await log.trigger('scroll')
      useMeshMessagesStore().messages = [meshMessage(2), meshMessage(1)]
      await nextTick()
      expect(log.element.scrollTop).toBe(expected)
      log.element.scrollTop = scrollTop
      layout.resize({})
      await nextTick()
      expect(log.element.scrollTop).toBe(expected)
    },
  )

  it('counts as read once it is on screen, and not in a page that is hidden', async () => {
    const store = useMeshMessagesStore()
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
    await show()
    await press('#test')
    store.messages = [meshMessage(2), meshMessage(1)]
    await nextTick()
    expect(unreadInTest()).toBe(0)
    hidden.mockReturnValue(true)
    store.messages = [meshMessage(3), ...store.messages]
    await nextTick()
    expect(unreadInTest()).toBe(1)
    hidden.mockReturnValue(false)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(unreadInTest()).toBe(0)
  })
})

describe('a channel’s scope', () => {
  const choice = () => wrapper.get('[role="combobox"]')
  async function choose(label: string): Promise<void> {
    await choice().trigger('click')
    await clickOption(label)
  }

  it('is chosen from the list, for that channel, and shown', async () => {
    setChannelScope.mockImplementationOnce(async (index, name, scope) => {
      const channels = [{ index, name, scope }]
      sending = meshSending({ radio: { ...meshSending().radio!, channels } })
    })
    await show()
    await press('#test')
    expect(choice().attributes('aria-label')).toBe('Scope of #test')
    expect(choice().text()).toBe('Default')
    await choice().trigger('click')
    expect(openOptions().map(optionLabel)).toEqual([
      'The radio’s own setting',
      'northeast',
      'yorkshire',
      'Add a scope…',
    ])
    await choice().trigger('click')
    await choose('northeast')
    expect(setChannelScope).toHaveBeenCalledExactlyOnceWith(1, '#test', 'northeast')
    expect(choice().text()).toBe('northeast')
  })

  it('can’t be changed again while a choice is being saved', async () => {
    const answer = deferred<void>()
    setChannelScope.mockReturnValueOnce(answer.promise)
    await show()
    await press('#test')
    await choose('northeast')
    expect(choice().attributes('aria-disabled')).toBe('true')
    await choice().trigger('click')
    expect(openOptions()).toEqual([])
    answer.resolve()
    await flushPromises()
    expect(choice().attributes('aria-disabled')).toBeUndefined()
  })

  it('stays as it was when it can’t be saved, and says so', async () => {
    setChannelScope.mockRejectedValueOnce(new TypeError('offline'))
    await show()
    await press('#test')
    await choose('northeast')
    expect(wrapper.get('[role="alert"]').text()).toBe('The scope could not be saved.')
    expect(choice().text()).toBe('Default')
  })

  describe('added from the menu', () => {
    async function startAdding(): Promise<void> {
      await show()
      await press('#test')
      await choose('Add a scope…')
    }
    const alertText = () =>
      wrapper
        .findAll('[role="alert"]')
        .map((found) => found.text())
        .join('')

    it('is chosen too, and the keyboard goes back to the menu', async () => {
      addScope.mockImplementationOnce(async () => {
        sending = { ...sending, scopes: [...sending.scopes, 'cumbria'] }
      })
      setChannelScope.mockImplementationOnce(async (index, name, scope) => {
        const channels = [{ index, name, scope }]
        sending = { ...sending, radio: { ...sending.radio!, channels } }
      })
      await startAdding()
      expect(document.activeElement).toBe(field('New scope').element)
      expect(setChannelScope).not.toHaveBeenCalled()
      await field('New scope').setValue(' #Cumbria ')
      await submit()
      expect(addScope).toHaveBeenCalledExactlyOnceWith('#cumbria')
      expect(setChannelScope).toHaveBeenCalledExactlyOnceWith(1, '#test', 'cumbria')
      expect(choice().text()).toBe('cumbria')
      expect(hasField('New scope')).toBe(false)
      expect(document.activeElement).toBe(choice().element)
    })

    it('that can’t be added is not chosen, and what was typed is kept', async () => {
      addScope.mockRejectedValueOnce(new MeshApiError(409, 'x', 'Use letters.'))
      await startAdding()
      await field('New scope').setValue('a b')
      await submit()
      expect(alertText()).toBe('Use letters.')
      expect(setChannelScope).not.toHaveBeenCalled()
      expect(field('New scope').element.value).toBe('a b')
    })

    it('can be given up, leaving everything as it was', async () => {
      addScope.mockRejectedValueOnce(new TypeError('offline'))
      await startAdding()
      await field('New scope').setValue('cumbria')
      await submit()
      expect(alertText()).toBe('The scope could not be added.')
      await press('Cancel')
      expect(hasField('New scope')).toBe(false)
      expect(alertText()).toBe('')
      expect(document.activeElement).toBe(choice().element)
      expect(choice().text()).toBe('Default')
    })

    it('gives way to one chosen from the list instead', async () => {
      await startAdding()
      await choose('northeast')
      expect(hasField('New scope')).toBe(false)
      expect(setChannelScope).toHaveBeenCalledExactlyOnceWith(1, '#test', 'northeast')
    })
  })

  it.each<[string, string, Partial<MeshSending>]>([
    ['a contact', 'Alice', {}],
    ['a browser that hasn’t signed in', '#test', { signedIn: false }],
    ['a channel the radio doesn’t have', '#test', { radio: null }],
  ])('is not offered for %s', async (_label, conversation, fields) => {
    sending = meshSending(fields)
    await show()
    await open(conversation)
    expect(wrapper.find('[role="combobox"]').exists()).toBe(false)
  })
})

describe('writing', () => {
  it.each<[string, Partial<MeshSending>, string]>([
    ['sending is off', { loginSet: false }, 'Sending is off.'],
    ['no radio is connected', { radio: null }, 'isn’t connected'],
    [
      'the radio has no such channel',
      { radio: { ...meshSending().radio!, channels: [] } },
      'This channel isn’t set up',
    ],
  ])('is not offered when %s, and says so', async (_label, fields, reason) => {
    sending = meshSending(fields)
    await show()
    await press('#test')
    expect(wrapper.find('form').exists()).toBe(false)
    expect(wrapper.get('.mesh-composer-obstacle').text()).toContain(reason)
  })

  it('is not offered to a node outside the radio’s contacts, or before the radio is known', async () => {
    messages = [meshMessage(1, { channelName: null, peerPublicKey: 'ee'.repeat(32) })]
    await show()
    await open('Bob')
    expect(wrapper.get('.mesh-composer-obstacle').text()).toContain(
      'No advert has been heard from this node',
    )
    useMeshMessagesStore().sending = null
    await nextTick()
    expect(wrapper.get('.mesh-composer-obstacle').text()).toContain('Checking')
  })

  it('sends to the conversation on show, once, and shows the result', async () => {
    const answer = deferred<MeshMessage>()
    sendMessage.mockReturnValueOnce(answer.promise)
    await openAndWrite('Alice', '  hello ')
    await submit()
    await submit()
    expect(sendMessage).toHaveBeenCalledExactlyOnceWith({ contactKey: ALICE_KEY }, 'hello')
    expect(button('Sending…').attributes()).toHaveProperty('disabled')
    messages = [
      meshMessage(2, {
        channelName: null,
        peerPublicKey: ALICE_KEY,
        direction: 'out',
        status: 'acked',
        text: 'hello',
      }),
    ]
    answer.resolve(messages[0]!)
    await flushPromises()
    expect(wrapper.get('[role="log"]').text()).toMatch(/helloDelivered {2}Route \d\d:\d\d$/)
    expect(field('Message').element.value).toBe('')
  })

  it('keeps what was typed while a message was going', async () => {
    const answer = deferred<MeshMessage>()
    sendMessage.mockReturnValueOnce(answer.promise)
    await openAndWrite('#test', 'first')
    await submit()
    await field('Message').setValue('second')
    answer.resolve(meshMessage(2))
    await flushPromises()
    expect(field('Message').element.value).toBe('second')
    expect(sendMessage).toHaveBeenCalledWith({ channelIndex: 1, channelName: '#test' }, 'first')
  })

  it.each([
    ['#test', 20, '. Everyone on this channel can read it'],
    ['Alice', 30, ''],
  ])('counts the bytes that fit in %s', async (conversation, limit, warning) => {
    await openAndWrite(conversation, 'é'.repeat(limit / 2))
    const count = wrapper.get('.mesh-composer-note')
    expect(count.text()).toBe(`${limit} of ${limit} bytes${warning}`)
    expect(field('Message').attributes('aria-describedby')).toContain(count.attributes('id'))
    expect(button('Send').attributes()).not.toHaveProperty('disabled')
    await field('Message').setValue(`${'é'.repeat(limit / 2)}x`)
    expect(wrapper.text()).toContain('Too long for one message')
    await submit()
    expect(sendMessage).not.toHaveBeenCalled()
  })

  it('does not send spaces', async () => {
    await openAndWrite('Alice', '   ')
    expect(button('Send').attributes()).toHaveProperty('disabled')
    await submit()
    expect(sendMessage).not.toHaveBeenCalled()
  })

  it.each([
    [
      'the API’s reason',
      new MeshApiError(502, 'x', 'The radio refused it.'),
      'The radio refused it.',
    ],
    ['something when there is none', new MeshApiError(500, 'x'), 'The message could not be sent.'],
    ['something when offline', new TypeError('offline'), 'The message could not be sent.'],
  ])('a failure gives %s and keeps the text', async (_label, failure, expected) => {
    sendMessage.mockRejectedValueOnce(failure)
    await openAndWrite('Alice', 'hello')
    const readsBefore = listMessages.mock.calls.length
    await submit()
    expect(wrapper.get('[role="alert"]').text()).toBe(expected)
    expect(field('Message').element.value).toBe('hello')
    // It may have been sent all the same, so the list is read again.
    expect(listMessages.mock.calls.length).toBe(readsBefore + 1)
    await submit()
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  })
})

describe('signing in', () => {
  async function signIn(password: string): Promise<void> {
    await field('Username').setValue('barney')
    await field('Password').setValue(password)
    await submit()
  }

  it('is asked for once, then gives way to writing', async () => {
    sending = meshSending({ signedIn: false })
    await show()
    await open('Alice')
    await press('Sign in to send')
    expect(document.activeElement).toBe(field('Username').element)
    expect(hasField('Message')).toBe(false)
    await signIn('long enough')
    expect(signInToSend).toHaveBeenCalledExactlyOnceWith('barney', 'long enough')
    expect(document.activeElement).toBe(field('Message').element)
    await open('#test')
    expect(hasField('Password')).toBe(false)
  })

  it.each([
    ['', 'long enough'],
    ['  ', 'long enough'],
    ['barney', ''],
  ])('needs both a username and a password, not “%s” and “%s”', async (username, password) => {
    sending = meshSending({ signedIn: false })
    await show()
    await open('Alice')
    await press('Sign in to send')
    await field('Username').setValue(username)
    await field('Password').setValue(password)
    expect(button('Sign in').attributes()).toHaveProperty('disabled')
    await submit()
    expect(signInToSend).not.toHaveBeenCalled()
  })

  it.each([
    [new MeshApiError(403, 'x', 'Wrong username or password.'), 'Wrong username or password.'],
    [new TypeError('offline'), 'Sentinel could not check them.'],
  ])('keeps the username, and asks for the password again, after %s', async (failure, expected) => {
    const answer = deferred<void>()
    signInToSend.mockReturnValueOnce(answer.promise)
    sending = meshSending({ signedIn: false })
    await show()
    await open('Alice')
    await press('Sign in to send')
    await signIn('wrong')
    expect(button('Checking…').attributes()).toHaveProperty('disabled')
    answer.reject(failure)
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toBe(expected)
    expect(field('Username').element.value).toBe('barney')
    expect(field('Password').element.value).toBe('')
    expect(document.activeElement).toBe(field('Password').element)
  })

  it('is asked for again when the password was changed elsewhere, keeping the text', async () => {
    sendMessage.mockImplementationOnce(async () => {
      sending = meshSending({ signedIn: false })
      // The reading that follows fails, so the refusal alone has to be enough.
      listMessages.mockRejectedValueOnce(new Error('down'))
      throw new MeshApiError(403, 'x', 'Sign in to transmit.')
    })
    await openAndWrite('Alice', 'hello')
    await submit()
    await signIn('new password')
    expect(field('Message').element.value).toBe('hello')
  })
})

it('has no accessibility violations, listing, reading or signing in', async () => {
  await show()
  expect(await axe(wrapper.element.parentElement!)).toHaveNoViolations()
  await press('#test')
  expect(await axe(wrapper.element.parentElement!)).toHaveNoViolations()
  useMeshMessagesStore().sending = meshSending({ signedIn: false })
  await nextTick()
  await press('Sign in to send')
  expect(hasField('Password')).toBe(true)
  expect(await axe(wrapper.element.parentElement!)).toHaveNoViolations()
})
