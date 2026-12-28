import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { axe } from 'jest-axe'
import type { MeshApi } from './api/meshApi'
import MeshMapKey from './legend/MeshMapKey.vue'
import MeshWorkspace, { MESH_CHAT_BESIDE_MAP_PX } from './MeshWorkspace.vue'
import MeshPanel from './panel/MeshPanel.vue'
import { useMeshMessagesStore } from './stores/meshMessagesStore'
import { fakeElementSize } from './testing/elementSize'
import { meshMessage, meshPacketPage, meshSending } from './testing/meshFixtures'

/**
 * What goes over the mesh's map, together. What matters: the chat leaves some of the map in sight
 * or takes its place whole, the host hears what is covered, and the keyboard follows the chat.
 */

const HEIGHT = 700
let workspace: VueWrapper
let layout: ReturnType<typeof fakeElementSize>
const listMessages = vi.fn<MeshApi['listMessages']>()
const sendMessage = vi.fn<MeshApi['sendMessage']>()

async function mountWorkspace(width = 1_200, chatWidth: number | null = null): Promise<void> {
  layout = fakeElementSize(width, HEIGHT)
  const api = {
    listPackets: async () => meshPacketPage(),
    getPacket: vi.fn(),
    listMessages,
    getSending: async () => meshSending(),
    sendMessage,
    signInToSend: vi.fn(),
    setChannelScope: vi.fn(),
    addScope: vi.fn(),
  }
  workspace = mount(MeshWorkspace, {
    props: { api, status: null, ground: 'mint', panelHeight: null, chatWidth },
    attachTo: document.body,
  })
  await flushPromises()
}

beforeEach(() => {
  setActivePinia(createPinia())
  listMessages.mockReset().mockResolvedValue([meshMessage(1)])
  sendMessage.mockReset().mockResolvedValue(meshMessage(2))
})
afterEach(() => {
  workspace.unmount()
  vi.unstubAllGlobals()
})

const chatButton = () => workspace.get<HTMLElement>('.mesh-chat-button')
async function openChat(): Promise<void> {
  await chatButton().trigger('click')
  await flushPromises()
}
const column = () => workspace.find<HTMLElement>('.mesh-workspace-chat')
const edge = () => workspace.find('[role="separator"][aria-label="Chat width"]')
const isMapCovered = () => workspace.find('.mesh-workspace-map--covered').exists()
const lastCover = () => workspace.emitted('cover')!.at(-1)

describe('the map’s part', () => {
  it('has the key and the panel, for the map on screen', async () => {
    await mountWorkspace()
    for (const part of [MeshMapKey, MeshPanel]) {
      expect(workspace.getComponent(part).props()).toMatchObject({ status: null, ground: 'mint' })
    }
  })

  it('asks the host for the height the panel is given', async () => {
    await mountWorkspace()
    workspace.getComponent(MeshPanel).vm.$emit('update:height', 280)
    expect(workspace.emitted('update:panelHeight')).toEqual([[280]])
  })
})

describe('the chat', () => {
  it.each([
    ['suits itself', 1_200, null, '400px'],
    ['is as wide as the operator made it', 1_200, 500, '500px'],
    ['is never too narrow to read', 1_200, 20, '300px'],
    ['leaves some of the map', 1_200, 5_000, '860px'],
    ['makes way for the map in a narrow window', 660, null, '320px'],
    ['stays beside the map while there is just room', MESH_CHAT_BESIDE_MAP_PX, null, '300px'],
  ])('%s', async (_label, width, chatWidth, expected) => {
    await mountWorkspace(width, chatWidth)
    expect(column().exists()).toBe(false)
    await openChat()
    expect(column().element.style.width).toBe(expected)
    expect(isMapCovered()).toBe(false)
    expect(edge().exists()).toBe(true)
  })

  it('takes the map’s place where there is no room for both', async () => {
    await mountWorkspace(MESH_CHAT_BESIDE_MAP_PX - 1)
    await openChat()
    expect(isMapCovered()).toBe(true)
    expect(column().element.style.width).toBe(`${MESH_CHAT_BESIDE_MAP_PX - 1}px`)
    expect(edge().exists()).toBe(false)
    layout.resize({ width: 1_200 })
    await flushPromises()
    expect(isMapCovered()).toBe(false)
  })

  it('asks the host for the width its edge is moved to', async () => {
    await mountWorkspace(1_200, 500)
    await openChat()
    await edge().trigger('keydown', { key: 'ArrowLeft' })
    expect(workspace.emitted('update:chatWidth')).toEqual([[530]])
  })

  it('has the keyboard when it opens, and gives it back when it closes', async () => {
    await mountWorkspace(MESH_CHAT_BESIDE_MAP_PX - 1)
    await openChat()
    expect(document.activeElement!.textContent).toContain('Channels')
    await workspace.get('button[aria-label="Close chat"]').trigger('click')
    await flushPromises()
    expect(column().exists()).toBe(false)
    expect(document.activeElement).toBe(chatButton().element)
  })

  it('is closed by the button that opened it, and no other, while that is beside it', async () => {
    await mountWorkspace()
    await openChat()
    expect(workspace.find('button[aria-label="Close chat"]').exists()).toBe(false)
    await chatButton().trigger('click')
    await flushPromises()
    expect(column().exists()).toBe(false)
  })

  it('leaves the keyboard alone when it closes without it', async () => {
    await mountWorkspace()
    await openChat()
    const key = workspace.get<HTMLElement>('.mesh-map-key-button').element
    key.focus()
    useMeshMessagesStore().isChatOpen = false
    await flushPromises()
    expect(document.activeElement).toBe(key)
  })

  it('reads the messages again once one is sent', async () => {
    await mountWorkspace()
    await openChat()
    await workspace.get('.mesh-conversation-row').trigger('click')
    const readsBefore = listMessages.mock.calls.length
    await workspace.get('textarea').setValue('hello')
    await workspace.get('.mesh-chat form').trigger('submit')
    await flushPromises()
    expect(sendMessage).toHaveBeenCalledOnce()
    expect(listMessages.mock.calls.length).toBe(readsBefore + 1)
  })
})

describe('what is covered', () => {
  it('is the panel’s height, and the chat’s width while that is beside the map', async () => {
    await mountWorkspace()
    expect(lastCover()).toEqual([{ right: 0, bottom: HEIGHT }])
    await openChat()
    expect(lastCover()).toEqual([{ right: 400, bottom: HEIGHT }])
    layout.resize({ height: 44 })
    await flushPromises()
    expect(lastCover()).toEqual([{ right: 400, bottom: 44 }])
    layout.resize({ width: 375 })
    await flushPromises()
    expect(lastCover()).toEqual([{ right: 0, bottom: 44 }])
  })
})

it('has no accessibility violations with the chat open', async () => {
  await mountWorkspace()
  await openChat()
  expect(await axe(workspace.element)).toHaveNoViolations()
})
