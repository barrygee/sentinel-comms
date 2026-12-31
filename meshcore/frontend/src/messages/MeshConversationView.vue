<template>
  <section class="mesh-conversation" :aria-labelledby="nameId">
    <header class="mesh-conversation-header">
      <button
        v-if="backLabel"
        type="button"
        class="mesh-conversation-back"
        :aria-label="backLabel"
        :title="backLabel"
        @click="emit('back')"
      >
        <ChevronIcon />
      </button>
      <h2 :id="nameId" ref="heading" class="mesh-conversation-name" tabindex="-1">
        {{ conversation.label }}
      </h2>
      <MeshChannelScope
        v-if="channel"
        class="mesh-conversation-scope"
        :api="api"
        :channel="channel"
        :scopes="store.sending!.scopes"
        @changed="emit('changed')"
      />
    </header>
    <!-- A log: a screen reader reads out what is added at its end. -->
    <div class="mesh-conversation-reading">
      <div
        ref="messagesRef"
        class="mesh-conversation-messages"
        role="log"
        tabindex="0"
        :aria-label="`Messages, ${conversation.label}`"
        @scroll="noteWhereReading"
      >
        <MeshPaneNote v-if="conversation.messages.length === 0" class="mesh-conversation-empty">
          No messages yet.
        </MeshPaneNote>
        <ol v-else class="mesh-conversation-entries">
          <template
            v-for="{ message, newDay, isFirstNew, isContinued } in placedMessages"
            :key="message.id"
          >
            <MeshMessageDivider v-if="newDay" :label="newDay" />
            <MeshMessageDivider v-if="isFirstNew" label="New" is-new />
            <MeshMessageEntry
              :message="message"
              :is-continued="isContinued"
              :can-reply="canReplyTo(message)"
              :is-route-shown="message.id === routeOfId"
              @reply="replyTo(message)"
              @toggle-route="toggleRoute(message)"
            >
              <template #route>
                <MeshMessageRoute :api="api" :message="message" @replay="replayRoute" />
              </template>
            </MeshMessageEntry>
          </template>
        </ol>
      </div>
      <MeshLatestButton v-if="!isAtEnd" class="mesh-conversation-latest" @click="goToLatest" />
    </div>
    <div class="mesh-conversation-composer">
      <MeshMessageComposer
        ref="composer"
        :api="api"
        :conversation="conversation"
        @changed="emit('changed')"
      />
    </div>
  </section>
</template>

<script setup lang="ts">
/** One conversation, with the box to write in it. What it shows counts as read. */
import { computed, onMounted, ref, useId, watch } from 'vue'
import { useDocumentEvent } from '@sentinel/ui/composables/useDocumentEvent'
import ChevronIcon from '@sentinel/ui/icons/ChevronIcon.vue'
import type { MeshApi } from '../api/meshApi'
import type { MeshMessage, MeshPacketDetail } from '../api/meshTypes'
import { useElementSize } from '../composables/useElementSize'
import MeshPaneNote from '../radio/MeshPaneNote.vue'
import { useMeshMessagesStore } from '../stores/meshMessagesStore'
import { useMeshStore } from '../stores/meshStore'
import type { MeshConversation } from './conversations'
import MeshChannelScope from './MeshChannelScope.vue'
import { placeMessages } from './messageRuns'
import { replyingTo } from './messageText'
import MeshLatestButton from './MeshLatestButton.vue'
import MeshMessageComposer from './MeshMessageComposer.vue'
import MeshMessageDivider from './MeshMessageDivider.vue'
import MeshMessageEntry from './MeshMessageEntry.vue'
import MeshMessageRoute from './MeshMessageRoute.vue'

const props = defineProps<{
  api: Pick<MeshApi, 'sendMessage' | 'signInToSend' | 'setChannelScope' | 'addScope' | 'getPacket'>
  conversation: MeshConversation
  /** What the way back is called, when there is one. */
  backLabel?: string | undefined
}>()
const emit = defineEmits<{
  back: []
  /** What the store holds is out of date. */
  changed: []
  /** The operator asked to see a message's way on the map. */
  replay: []
}>()

const mesh = useMeshStore()
const store = useMeshMessagesStore()
/** The first message the operator hadn't seen when they came to the conversation. */
const firstNewId = ref<number | null>(null)
const placedMessages = computed(() =>
  placeMessages(props.conversation.messages, mesh.now, firstNewId.value),
)
const nameId = useId()
const heading = ref<HTMLElement | null>(null)
defineExpose({ focus: (): void => heading.value?.focus() })

/** Count what is here as read, unless the page is in a background tab or window. */
function markRead(): void {
  if (!document.hidden) store.markRead(props.conversation)
}
/** Mark where the unread messages start, before they count as read. */
function comeToConversation(): void {
  if (document.hidden) return
  firstNewId.value = store.firstUnreadIn(props.conversation)?.id ?? firstNewId.value
  markRead()
}
comeToConversation()
watch(() => props.conversation.messages.at(-1)?.id, markRead)
useDocumentEvent('visibilitychange', comeToConversation)

/** The radio's channel this is, when this browser may change it. */
const channel = computed(() => {
  const { target } = props.conversation
  if (!store.sending?.signedIn || target === null || !('channelIndex' in target)) return undefined
  return store.sending.radio?.channels.find(
    ({ index, name }) => index === target.channelIndex && name === target.channelName,
  )
})
const composer = ref<InstanceType<typeof MeshMessageComposer> | null>(null)

/** On a channel there is someone to pick out, which needs their name. */
function canReplyTo({ direction, senderName }: MeshMessage): boolean {
  const { isChannel, target } = props.conversation
  return isChannel && target !== null && direction === 'in' && senderName !== null
}

/** Start an answer, keeping what is already written. Before signing in to send, it waits. */
function replyTo({ senderName }: MeshMessage): void {
  const { key } = props.conversation
  store.drafts[key] = replyingTo(senderName!, store.drafts[key] ?? '')
  composer.value?.focus()
}

/** The message whose route is on show, one at a time. */
const routeOfId = ref<number | null>(null)

function toggleRoute({ id }: MeshMessage): void {
  routeOfId.value = routeOfId.value === id ? null : id
}

function replayRoute(packet: MeshPacketDetail): void {
  mesh.requestOnMap({ kind: 'replay', packet })
  emit('replay')
}

const messagesRef = ref<HTMLElement | null>(null)

/** Whether the newest message is on screen. Someone reading further up is left where they are. */
const isAtEnd = ref(true)

function noteWhereReading(): void {
  const { scrollHeight, scrollTop, clientHeight } = messagesRef.value!
  isAtEnd.value = scrollHeight - scrollTop - clientHeight < 60
}

function showLatest(): void {
  const list = messagesRef.value
  if (list && isAtEnd.value) list.scrollTop = list.scrollHeight
}

/** Down to the newest message, with the keyboard, as the button for it goes. */
function goToLatest(): void {
  isAtEnd.value = true
  showLatest()
  messagesRef.value!.focus()
}

onMounted(() => {
  showLatest()
  // With more that is new than fits, start from the first of it.
  const list = messagesRef.value!
  const newFrom = list.querySelector<HTMLElement>('.mesh-message-divider--new')
  if (!newFrom) return
  const above = list.getBoundingClientRect().top - newFrom.getBoundingClientRect().top
  if (above <= 0) return
  list.scrollTop -= above
  noteWhereReading()
})
watch(() => props.conversation.messages.at(-1)?.id, showLatest, { flush: 'post' })
// The panel was resized, or the box to write in took more room or less.
watch(useElementSize(messagesRef).height, showLatest)
</script>

<style scoped>
.mesh-conversation {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}

/* The strip the list's search is in, which it takes the place of. */
.mesh-conversation-header {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  align-items: center;
  gap: 0 6px;
  min-height: 40px;
  padding: 0 var(--mesh-panel-gutter, 20px);
  background: var(--mesh-field-bg, rgb(0 0 0 / 32%));
}

.mesh-conversation-back {
  display: grid;
  flex: none;
  place-items: center;
  width: 28px;
  height: 40px;
  /* The arrow itself starts where the messages do. */
  margin-left: -9px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--mesh-muted-ink, rgb(255 255 255 / 70%));
  cursor: pointer;
}

.mesh-conversation-back:hover {
  color: var(--mesh-accent-ink, #ffffff);
}

.mesh-conversation-back > * {
  transform: rotate(90deg) scale(1.3);
}

.mesh-conversation-back:focus-visible {
  outline: none !important;
  background: var(--mesh-focus-bg, #ffffff);
  color: var(--mesh-focus-ink, #000000);
}

.mesh-conversation-name {
  flex: 1 1 0;
  min-width: 0;
  margin: 0;
  overflow: hidden;
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.1em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Focused only to say where the keyboard now is; it does nothing itself. */
.mesh-conversation-name:focus {
  outline: none !important;
}

.mesh-conversation-scope {
  flex: 0 1 auto;
  max-width: 60%;
  justify-content: flex-end;
}

.mesh-conversation-scope :deep(.mesh-scope-menu-caption) {
  font-weight: 500;
  color: var(--mesh-muted-ink, rgb(255 255 255 / 70%));
}

/* The conversation's name has the rest of the strip. */
.mesh-conversation-scope :deep(.mesh-scope-menu-choice) {
  flex: none;
  width: 132px;
}

.mesh-conversation-scope :deep(.mesh-scope-menu-choice:focus-visible) {
  outline: none !important;
  background: var(--mesh-focus-bg, #ffffff);
}

.mesh-conversation-scope :deep(.mesh-scope-menu-choice:focus-visible .base-select-menu-text) {
  color: var(--mesh-focus-ink, #000000);
}

.mesh-conversation-scope :deep(.mesh-scope-menu-choice:focus-visible .base-select-menu-arrow) {
  background-color: var(--mesh-focus-ink, #000000);
}

/* The form to add a scope, or what went wrong, takes a line of its own. */
.mesh-conversation-scope:has(.mesh-scope-menu-new, .mesh-scope-menu-error) {
  flex-basis: 100%;
  max-width: none;
}

.mesh-conversation-scope :deep(:is(.mesh-scope-menu-new, .mesh-scope-menu-error)) {
  margin-bottom: 12px;
}

/* On a phone the conversation's name needs the room of the caption, which is only for the eye. */
@container mesh-panel (max-width: 370px) {
  .mesh-conversation-scope :deep(.mesh-scope-menu-caption) {
    display: none;
  }
}

.mesh-conversation-reading {
  position: relative;
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
}

.mesh-conversation-latest {
  position: absolute;
  bottom: 12px;
  left: 50%;
  transform: translateX(-50%);
}

.mesh-conversation-messages {
  flex: 1;
  min-height: 0;
  padding: 0 var(--mesh-panel-gutter, 20px) 14px;
  overflow-y: auto;
  scrollbar-width: thin;
}

.mesh-conversation-messages:focus-visible {
  outline: 2px solid var(--mesh-focus-bg, #ffffff);
  outline-offset: -2px;
}

.mesh-conversation-entries {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
}

/* Scrolls by itself when signing in needs more room than there is. */
.mesh-conversation-composer {
  flex: 0 1 auto;
  max-height: 65%;
  padding: 10px var(--mesh-panel-gutter, 20px) 12px;
  overflow-y: auto;
  scrollbar-width: thin;
}

.mesh-conversation-empty {
  /* As far from the bar above as the lists' own notes are. */
  padding-top: 18px;
}
</style>
