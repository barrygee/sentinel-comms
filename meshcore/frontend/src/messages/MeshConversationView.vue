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
    <div
      ref="messagesRef"
      class="mesh-conversation-messages"
      role="log"
      tabindex="0"
      :aria-label="`Messages, ${conversation.label}`"
      @scroll="noteWhereReading"
    >
      <p v-if="conversation.messages.length === 0" class="mesh-conversation-empty">
        No messages yet.
      </p>
      <ol v-else class="mesh-conversation-entries">
        <MeshMessageEntry
          v-for="message in conversation.messages"
          :key="message.id"
          :message="message"
        />
      </ol>
    </div>
    <div class="mesh-conversation-composer">
      <MeshMessageComposer :api="api" :conversation="conversation" @changed="emit('changed')" />
    </div>
  </section>
</template>

<script setup lang="ts">
/** One conversation, with the box to write in it. What it shows counts as read. */
import { computed, onMounted, ref, useId, watch } from 'vue'
import { useDocumentEvent } from '@sentinel/ui/composables/useDocumentEvent'
import ChevronIcon from '@sentinel/ui/icons/ChevronIcon.vue'
import type { MeshApi } from '../api/meshApi'
import { useElementSize } from '../composables/useElementSize'
import { useMeshMessagesStore } from '../stores/meshMessagesStore'
import type { MeshConversation } from './conversations'
import MeshChannelScope from './MeshChannelScope.vue'
import MeshMessageComposer from './MeshMessageComposer.vue'
import MeshMessageEntry from './MeshMessageEntry.vue'

const props = defineProps<{
  api: Pick<MeshApi, 'sendMessage' | 'signInToSend' | 'setChannelScope' | 'addScope'>
  conversation: MeshConversation
  /** What the way back is called, when there is one. */
  backLabel?: string | undefined
}>()
const emit = defineEmits<{
  back: []
  /** What the store holds is out of date. */
  changed: []
}>()

const store = useMeshMessagesStore()
const nameId = useId()
const heading = ref<HTMLElement | null>(null)
defineExpose({ focus: (): void => heading.value?.focus() })

/** Count what is here as read, unless the page is in a background tab or window. */
function markRead(): void {
  if (!document.hidden) store.markRead(props.conversation)
}
watch(() => props.conversation.messages.at(-1)?.id, markRead, { immediate: true })
useDocumentEvent('visibilitychange', markRead)

/** The radio's channel this is, when this browser may change it. */
const channel = computed(() => {
  const { target } = props.conversation
  if (!store.sending?.signedIn || target === null || !('channelIndex' in target)) return undefined
  return store.sending.radio?.channels.find(
    ({ index, name }) => index === target.channelIndex && name === target.channelName,
  )
})
const messagesRef = ref<HTMLElement | null>(null)

/** Whether the newest message is on screen. Someone reading further up is left where they are. */
let isAtEnd = true

function noteWhereReading(): void {
  const { scrollHeight, scrollTop, clientHeight } = messagesRef.value!
  isAtEnd = scrollHeight - scrollTop - clientHeight < 60
}

function showLatest(): void {
  const list = messagesRef.value
  if (list && isAtEnd) list.scrollTop = list.scrollHeight
}

onMounted(showLatest)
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
  background: var(--mesh-row-highlight, rgb(255 255 255 / 4%));
}

.mesh-conversation-header {
  display: flex;
  flex: none;
  align-items: center;
  gap: 12px;
  min-height: 44px;
  padding-inline: var(--mesh-panel-gutter, 20px);
}

.mesh-conversation-back {
  display: grid;
  flex: none;
  place-items: center;
  width: 44px;
  height: 44px;
  margin-inline: calc(-1 * var(--mesh-panel-gutter, 20px)) -12px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--mesh-muted-ink, rgb(255 255 255 / 70%));
  cursor: pointer;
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
  flex: 1;
  min-width: 0;
  margin: 0;
  overflow: hidden;
  font-size: 13px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Focused only to say where the keyboard now is; it does nothing itself. */
.mesh-conversation-name:focus {
  outline: none !important;
}

.mesh-conversation-scope {
  flex: 0 1 165px;
  justify-content: flex-end;
}

/* Beside its caption, not under it. */
.mesh-conversation-scope :deep(.mesh-scope-menu-choice) {
  flex-basis: 90px;
}

@container mesh-panel (min-width: 760px) {
  .mesh-conversation-scope {
    flex-basis: 260px;
  }
}

.mesh-conversation-messages {
  flex: 1;
  min-height: 0;
  padding: 4px var(--mesh-panel-gutter, 20px) 12px;
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: var(--mesh-muted-ink, rgb(255 255 255 / 70%)) transparent;
}

.mesh-conversation-messages:focus-visible {
  outline: 2px solid var(--mesh-focus-bg, #ffffff);
  outline-offset: -2px;
}

.mesh-conversation-entries {
  display: flex;
  flex-direction: column;
  gap: 8px;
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
  scrollbar-color: var(--mesh-muted-ink, rgb(255 255 255 / 70%)) transparent;
}

.mesh-conversation-empty {
  margin: 0;
  font-size: 11px;
  font-weight: 500;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--mesh-muted-ink, rgb(255 255 255 / 70%));
}
</style>
