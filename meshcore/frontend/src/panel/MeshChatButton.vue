<template>
  <button
    ref="button"
    type="button"
    class="mesh-chat-button"
    :aria-expanded="store.isChatOpen"
    @click="store.isChatOpen = !store.isChatOpen"
  >
    Chat
    <MeshUnreadCount v-if="store.totalUnread > 0" :count="store.totalUnread" />
  </button>
</template>

<script setup lang="ts">
/** Opens and closes the chat, and says how much in it is unread. */
import { ref } from 'vue'
import MeshUnreadCount from '../messages/MeshUnreadCount.vue'
import { useMeshMessagesStore } from '../stores/meshMessagesStore'

const store = useMeshMessagesStore()
const button = ref<HTMLButtonElement | null>(null)
defineExpose({ focus: (): void => button.value?.focus() })
</script>

<style scoped>
.mesh-chat-button {
  display: flex;
  flex: none;
  align-items: center;
  gap: 8px;
  height: 44px;
  padding: 0 16px;
  border: 0;
  background: none;
  color: var(--mesh-muted-ink, rgb(255 255 255 / 70%));
  font: inherit;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  white-space: nowrap;
  cursor: pointer;
}

.mesh-chat-button:hover {
  color: var(--mesh-accent-ink, #ffffff);
}

.mesh-chat-button[aria-expanded='true'] {
  background: var(--mesh-selected-bg, rgb(255 255 255 / 20%));
  color: var(--mesh-ink, #ffffff);
}

.mesh-chat-button:focus-visible {
  outline: none !important;
  background: var(--mesh-focus-bg, #ffffff);
  color: var(--mesh-focus-ink, #000000);
}
</style>
