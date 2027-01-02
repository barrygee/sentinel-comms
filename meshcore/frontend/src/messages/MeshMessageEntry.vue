<template>
  <li
    class="mesh-message"
    :class="{
      'mesh-message--own': message.direction === 'out',
      'mesh-message--continued': isContinued,
      'mesh-message--open': isRouteShown,
    }"
  >
    <!-- A click anywhere on it, for the mouse; the button in it is for the keyboard. -->
    <div class="mesh-message-box" @click="toggleByClick">
      <span class="mesh-message-author">{{ author }}</span>
      <span class="mesh-message-body">
        <span class="mesh-message-text"
          ><template v-for="(part, index) in parts" :key="index"
            ><strong v-if="part.isMention" class="mesh-message-mention">{{ part.text }}</strong
            ><template v-else>{{ part.text }}</template></template
          ></span
        >
        <span v-if="delivery || canReply" class="mesh-message-facts">
          {{ delivery }}
          <button
            v-if="canReply"
            type="button"
            class="mesh-message-reply"
            :aria-label="`Reply to ${author}`"
            title="Reply"
            @click="emit('reply')"
          >
            <ReplyIcon />
          </button>
        </span>
      </span>
      <button
        ref="routeButton"
        type="button"
        class="mesh-message-route-button"
        :aria-expanded="isRouteShown"
        :aria-label="`Route of the message from ${author}`"
        @click="emit('toggleRoute')"
      >
        Route
      </button>
      <div v-if="isRouteShown" ref="routeElement" class="mesh-message-route-body">
        <slot name="route" />
      </div>
    </div>
    <time
      class="mesh-message-time"
      :datetime="new Date(message.recordedAt).toISOString()"
      :title="dateAndTime(message.recordedAt)"
      >{{ hoursAndMinutes(message.recordedAt) }}</time
    >
  </li>
</template>

<script setup lang="ts">
/**
 * One message: who wrote it, when, and what became of it if it was sent from here. Choosing it
 * shows the route it took, in the `route` slot.
 */
import { computed, ref, watch } from 'vue'
import ReplyIcon from '@sentinel/ui/icons/ReplyIcon.vue'
import type { MeshMessage } from '../api/meshTypes'
import { useMeshMessagesStore } from '../stores/meshMessagesStore'
import { useMeshStore } from '../stores/meshStore'
import { dateAndTime, hoursAndMinutes } from '../log/packetText'
import { deliveryLabel } from './conversations'
import { messageParts } from './messageText'

const props = defineProps<{
  message: MeshMessage
  /** Whether it follows another by its author, who then isn't shown again. */
  isContinued: boolean
  /** Whether its author can be answered. */
  canReply: boolean
  /** Whether the route it took is on show. */
  isRouteShown: boolean
}>()
const emit = defineEmits<{ reply: []; toggleRoute: [] }>()

const routeElement = ref<HTMLElement | null>(null)
const routeButton = ref<HTMLButtonElement | null>(null)

// Hidden from within, the route would take the keyboard's place in the page with it.
watch(
  () => props.isRouteShown,
  () => {
    if (routeElement.value?.contains(document.activeElement)) routeButton.value!.focus()
  },
)

/** Show or hide the route, unless the click was for something else in the message. */
function toggleByClick({ target }: MouseEvent): void {
  const clicked = target as HTMLElement
  if (clicked.closest('button') || routeElement.value?.contains(clicked)) return
  // The end of selecting text to copy is a click too. A page on screen has a selection, if an empty one.
  if (document.getSelection()!.toString()) return
  emit('toggleRoute')
}

const mesh = useMeshStore()
const store = useMeshMessagesStore()
/** What the operator calls whoever wrote a direct message. In a room, others write under its key. */
const givenName = computed(() => {
  const peerKey = props.message.peerPublicKey
  if (peerKey === null || mesh.nodes.get(peerKey)?.role === 'room') return undefined
  return store.givenNames[peerKey]
})
const author = computed(() =>
  props.message.direction === 'out'
    ? 'You'
    : (givenName.value ?? props.message.senderName ?? 'Unknown sender'),
)
const parts = computed(() => messageParts(props.message.text))
const delivery = computed(() => deliveryLabel(props.message))
</script>

<style scoped>
/* The time stands outside the box, on the side of the chat the message is on. */
.mesh-message {
  display: flex;
  flex-direction: row-reverse;
  align-items: baseline;
  align-self: flex-start;
  gap: 8px;
  max-width: min(94%, 664px);
  margin-top: 8px;
}

.mesh-message-box {
  position: relative;
  display: grid;
  gap: 1px;
  box-sizing: border-box;
  min-width: 0;
  padding: 5px 10px 6px;
  /* Just enough to tell one message from the next. */
  background: color-mix(in srgb, var(--mesh-ink, #ffffff) 1.5%, transparent);
  cursor: pointer;
}

.mesh-message-box:hover {
  background: var(--mesh-row-highlight, rgb(255 255 255 / 4%));
}

/* The route takes the width there is, whatever the length of the message. */
.mesh-message--open {
  width: min(100%, 664px);
  max-width: 100%;
}

.mesh-message--open .mesh-message-box {
  flex: 1;
}

.mesh-message-route-body {
  min-width: 0;
  cursor: auto;
}

/* Out of sight until the keyboard is on it. */
.mesh-message-route-button {
  position: absolute;
  top: 0;
  right: 0;
  padding: 4px 10px;
  border: 0;
  background: var(--mesh-focus-bg, #ffffff);
  color: var(--mesh-focus-ink, #000000);
  font: inherit;
  font-size: 10px;
  letter-spacing: 0.08em;
  opacity: 0;
  pointer-events: none;
}

.mesh-message-route-button:focus-visible {
  outline: none !important;
  opacity: 1;
}

.mesh-message--own {
  flex-direction: row;
  align-self: flex-end;
}

.mesh-message--own .mesh-message-box {
  background: color-mix(in srgb, var(--mesh-accent-ink, #ffffff) 6%, transparent);
}

.mesh-message--own .mesh-message-box:hover {
  background: color-mix(in srgb, var(--mesh-accent-ink, #ffffff) 9%, transparent);
}

.mesh-message--continued {
  margin-top: 2px;
}

.mesh-message-author {
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.08em;
  line-height: 1.4;
  color: var(--mesh-accent-ink, #ffffff);
  overflow-wrap: anywhere;
}

/* Kept for screen readers, which can't see which side a message is on or what it stands with. */
:is(.mesh-message--own, .mesh-message--continued) .mesh-message-author {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

/* What became of it ends the message's last line where it fits, and has its own where it doesn't. */
.mesh-message-body {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0 12px;
}

/* Line breaks as sent; doubled spaces as one, as the conversation list shows them. */
.mesh-message-text {
  min-width: 0;
  font-size: 13px;
  font-weight: 400;
  line-height: 1.35;
  overflow-wrap: anywhere;
  white-space: pre-line;
}

.mesh-message-mention {
  font-weight: 600;
  color: var(--mesh-accent-ink, #ffffff);
}

.mesh-message-facts,
.mesh-message-time {
  font-size: 10px;
  letter-spacing: 0.08em;
  white-space: nowrap;
  color: var(--mesh-muted-ink, rgb(255 255 255 / 70%));
}

.mesh-message-facts {
  margin-left: auto;
}

/* Digits of one width, so that the boxes beside them line up. */
.mesh-message-time {
  flex: none;
  font-variant-numeric: tabular-nums;
}

/* Taller than the line it is on, which it leaves as it is. */
.mesh-message-reply {
  display: inline-grid;
  place-items: center;
  width: 28px;
  height: 24px;
  margin: -6px -8px -6px 2px;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  vertical-align: middle;
  cursor: pointer;
}

.mesh-message-reply:hover {
  color: var(--mesh-accent-ink, #ffffff);
}

.mesh-message-reply:focus-visible {
  outline: none !important;
  background: var(--mesh-focus-bg, #ffffff);
  color: var(--mesh-focus-ink, #000000);
}

/* Fainter ink is too hard to read on the tint, above all in red. */
.mesh-message--own .mesh-message-facts {
  color: var(--mesh-ink, #ffffff);
}
</style>
