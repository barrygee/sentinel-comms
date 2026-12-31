<template>
  <li class="mesh-conversation-item" :class="{ 'mesh-conversation-item--open': open }">
    <button
      ref="button"
      type="button"
      class="mesh-conversation-row"
      :aria-current="open || undefined"
      @click="emit('choose')"
    >
      <span class="mesh-conversation-row-title">
        <span class="mesh-conversation-row-name">{{ conversation.label }}</span>
        <span v-if="unread > 0" class="mesh-conversation-row-unread"
          >{{ unread }}<MeshHiddenText> unread</MeshHiddenText></span
        >
      </span>
      <span v-if="latest && !conversation.isChannel" class="mesh-conversation-row-time">{{
        logTime(latest.recordedAt, now)
      }}</span>
      <span class="mesh-conversation-row-latest">{{ latestText }}</span>
    </button>
    <slot />
  </li>
</template>

<script setup lang="ts">
/**
 * One conversation in the list: who with, its latest message, and how many are unread.
 * A direct one also says when that message was; a channel doesn't. The slot is for its buttons.
 */
import { computed, ref } from 'vue'
import MeshHiddenText from '../log/MeshHiddenText.vue'
import { logTime } from '../log/packetText'
import type { MeshConversation } from './conversations'

const props = defineProps<{
  conversation: MeshConversation
  /** How many of its messages are yet to be read. */
  unread: number
  /** Whether it is the one on show. */
  open: boolean
  /** The time now (Unix ms), to tell today's messages from older ones. */
  now: number
}>()
const emit = defineEmits<{ choose: [] }>()

const button = ref<HTMLButtonElement | null>(null)
const latest = computed(() => props.conversation.messages.at(-1))
const latestText = computed(() => {
  if (latest.value === undefined) return 'No messages yet'
  const { direction, senderName, text } = latest.value
  const author = direction === 'out' ? 'You' : senderName
  // In a direct conversation the row's own name already says who.
  const showsAuthor = author !== null && (direction === 'out' || props.conversation.isChannel)
  return showsAuthor ? `${author}: ${text}` : text
})

defineExpose({
  conversationKey: computed(() => props.conversation.key),
  focus: (): void => button.value?.focus(),
})
</script>

<style scoped>
.mesh-conversation-item {
  position: relative;
  display: flex;
  /* Its buttons' symbols end about where the text of other rows does. */
  padding-right: calc(var(--mesh-panel-gutter, 20px) - 9px);
}

.mesh-conversation-item:hover {
  background: var(--mesh-row-highlight, rgb(255 255 255 / 4%));
}

.mesh-conversation-item--open {
  background: var(--mesh-selected-bg, rgb(255 255 255 / 20%));
}

.mesh-conversation-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-content: center;
  align-items: center;
  gap: 4px 14px;
  flex: 1;
  min-width: 0;
  min-height: 60px;
  padding: 13px 8px 13px var(--mesh-panel-gutter, 20px);
  border: 0;
  background: none;
  color: var(--mesh-ink, #ffffff);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.mesh-conversation-row:focus-visible {
  outline: none !important;
  background: var(--mesh-focus-bg, #ffffff);
  color: var(--mesh-focus-ink, #000000);
}

.mesh-conversation-row-title {
  display: flex;
  align-items: baseline;
  gap: 10px;
  min-width: 0;
}

/* The type of a row in the FILTER panes of the host's other sections: 13px, then 10px. */
.mesh-conversation-row-name,
.mesh-conversation-row-latest {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mesh-conversation-row-name {
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.1em;
}

.mesh-conversation-row-time,
.mesh-conversation-row-latest {
  font-size: 10px;
  letter-spacing: 0.08em;
  font-variant-numeric: tabular-nums;
  color: var(--mesh-muted-ink, rgb(255 255 255 / 70%));
}

.mesh-conversation-row-latest {
  grid-column: 1 / -1;
}

/* Plain text after the name it counts for, in the accent the list marks things with. */
.mesh-conversation-row-unread {
  position: relative;
  flex: none;
  color: var(--mesh-accent-ink, #ffffff);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.04em;
  font-variant-numeric: tabular-nums;
}

.mesh-conversation-row:focus-visible > *,
.mesh-conversation-row:focus-visible .mesh-conversation-row-unread {
  color: inherit;
}
</style>
