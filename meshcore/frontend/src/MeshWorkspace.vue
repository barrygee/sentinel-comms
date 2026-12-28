<template>
  <div ref="workspace" class="mesh-workspace">
    <!-- Out of reach as well as out of sight while the chat is over it. -->
    <div class="mesh-workspace-map" :class="{ 'mesh-workspace-map--covered': isChatAlone }">
      <MeshMapKey class="mesh-workspace-key" :status="status" :ground="ground" />
      <MeshPanel
        ref="panel"
        v-model:height="panelHeight"
        :api="api"
        :status="status"
        :ground="ground"
      />
    </div>
    <div
      v-if="messages.isChatOpen"
      ref="chatColumn"
      class="mesh-workspace-chat"
      :style="{ width: `${shownChatWidth}px` }"
    >
      <MeshPanelResizer
        v-if="!isChatAlone"
        edge="left"
        label="Chat width"
        :size="shownChatWidth"
        :smallest="SMALLEST_CHAT_PX"
        :largest="largestChatWidth"
        @resize="chatWidth = $event"
      />
      <MeshChat
        ref="chat"
        class="mesh-workspace-chat-contents"
        :api="api"
        :width="shownChatWidth"
        :is-closable="isChatAlone"
        @close="messages.isChatOpen = false"
        @changed="readMessages"
      />
    </div>
  </div>
</template>

<script lang="ts">
/** The least the chat is made, and the least of the map it leaves beside it (px). */
const SMALLEST_CHAT_PX = 300
const LEAST_MAP_PX = 340
/** Narrower than this (px), the chat takes the map's place. */
export const MESH_CHAT_BESIDE_MAP_PX = SMALLEST_CHAT_PX + LEAST_MAP_PX

/** How much of a map's right and bottom edges is covered (px). */
export interface MeshMapCover {
  right: number
  bottom: number
}
</script>

<script setup lang="ts">
/**
 * All that goes over the mesh's map: its key at the top left, the panel of traffic and nodes along
 * the bottom, and the chat down the right. It fills the host's element around it, and lets clicks
 * between them through to the map.
 */
import { computed, nextTick, ref, toRef, watch } from 'vue'
import type { MeshApi } from './api/meshApi'
import type { MeshStatus } from './api/meshTypes'
import { useElementSize } from './composables/useElementSize'
import { useMeshMessages } from './composables/useMeshMessages'
import MeshMapKey from './legend/MeshMapKey.vue'
import type { MeshGround } from './map/meshPalette'
import MeshChat from './messages/MeshChat.vue'
import MeshPanel from './panel/MeshPanel.vue'
import MeshPanelResizer from './panel/MeshPanelResizer.vue'
import { useMeshMessagesStore } from './stores/meshMessagesStore'

const SUITABLE_CHAT_PX = 400

const props = defineProps<{
  api: Pick<
    MeshApi,
    | 'listPackets'
    | 'getPacket'
    | 'listMessages'
    | 'getSending'
    | 'sendMessage'
    | 'signInToSend'
    | 'setChannelScope'
    | 'addScope'
  >
  /** The sources' status, or null before the first read. */
  status: MeshStatus | null
  /** The basemap on screen. */
  ground: MeshGround
}>()
const emit = defineEmits<{
  /** How much of the map is covered, whenever that changes. */
  cover: [cover: MeshMapCover]
}>()
/** The sizes the operator chose (px), or null for ones that suit the screen. */
const panelHeight = defineModel<number | null>('panelHeight', { required: true })
const chatWidth = defineModel<number | null>('chatWidth', { required: true })

const messages = useMeshMessagesStore()
// Read while the chat is closed too: its button says how much is unread.
const { read: readMessages } = useMeshMessages(props.api, toRef(messages, 'isChatOpen'))

const workspace = ref<HTMLElement | null>(null)
const { width } = useElementSize(workspace)
const isChatAlone = computed(() => messages.isChatOpen && width.value < MESH_CHAT_BESIDE_MAP_PX)
const largestChatWidth = computed(() => Math.max(SMALLEST_CHAT_PX, width.value - LEAST_MAP_PX))
const shownChatWidth = computed(() =>
  isChatAlone.value
    ? width.value
    : Math.min(
        largestChatWidth.value,
        Math.max(SMALLEST_CHAT_PX, chatWidth.value ?? SUITABLE_CHAT_PX),
      ),
)

const panel = ref<InstanceType<typeof MeshPanel> | null>(null)
const { height: panelCover } = useElementSize(computed(() => panel.value?.$el as HTMLElement))
watch(
  () => ({
    // The chat in the map's place is not beside it: the map is as it was when that closes.
    right: messages.isChatOpen && !isChatAlone.value ? shownChatWidth.value : 0,
    bottom: panelCover.value,
  }),
  (cover) => emit('cover', cover),
  { immediate: true },
)

const chat = ref<InstanceType<typeof MeshChat> | null>(null)
const chatColumn = ref<HTMLElement | null>(null)
// The keyboard goes into the chat with the operator, and back to the button when they leave it.
watch(
  () => messages.isChatOpen,
  async (isOpen) => {
    const wasInChat = chatColumn.value?.contains(document.activeElement) === true
    await nextTick()
    if (isOpen) chat.value?.focus()
    else if (wasInChat) panel.value?.focusChatButton()
  },
)
</script>

<style scoped>
.mesh-workspace {
  display: flex;
  width: 100%;
  height: 100%;
  pointer-events: none;
}

.mesh-workspace-map {
  position: relative;
  flex: 1;
  min-width: 0;
}

.mesh-workspace-map--covered {
  visibility: hidden;
}

.mesh-workspace-map > *,
.mesh-workspace-chat {
  pointer-events: auto;
}

/* Over the panel too when it is long, as it is there to be read and closed again. */
.mesh-workspace-map > .mesh-workspace-key {
  position: absolute;
  z-index: 2;
  top: 12px;
  left: 12px;
  /* Leaves the far edge clear, where a phone's map has its own buttons. */
  max-width: calc(100% - 68px);
  max-height: calc(100% - 24px);
  pointer-events: none;
}

.mesh-workspace-key > :deep(*) {
  pointer-events: auto;
}

.mesh-workspace-chat {
  position: relative;
  flex: none;
}

.mesh-workspace-chat-contents {
  height: 100%;
}

/* In the map's place, not beside it. */
.mesh-workspace:has(.mesh-workspace-map--covered) {
  position: relative;
}

.mesh-workspace-map--covered + .mesh-workspace-chat {
  position: absolute;
  inset: 0;
}
</style>
