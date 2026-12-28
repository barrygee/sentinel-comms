<template>
  <section ref="chat" class="mesh-chat" :aria-label="KINDS[kind].label">
    <BaseSearchField
      v-if="isListShown"
      v-model="searchTexts[kind]"
      class="mesh-chat-search"
      variant="panel"
      :landmark="false"
      :label="KINDS[kind].searchLabel"
      :placeholder="KINDS[kind].placeholder"
    />
    <MeshConversations
      :key="kind"
      :api="api"
      :kind="kind"
      :search-text="searchTexts[kind]"
      :is-side-by-side="isWide"
      @changed="emit('changed')"
    />
  </section>
</template>

<script setup lang="ts">
/**
 * The channels or the direct messages, as large as its host makes it. The host has the buttons
 * that choose between them. Its search is no landmark: the panel under the map has the page's.
 */
import { computed, ref } from 'vue'
import BaseSearchField from '@sentinel/ui/base/BaseSearchField.vue'
import type { MeshApi } from '../api/meshApi'
import { useElementSize } from '../composables/useElementSize'
import { useMeshMessagesStore, type MeshConversationKind } from '../stores/meshMessagesStore'
import MeshConversations from './MeshConversations.vue'

/** From this width there is room for the list and a conversation together. */
const WIDE_PX = 640

/** What each kind is called, and what its search looks through. */
const KINDS: Record<
  MeshConversationKind,
  { label: string; searchLabel: string; placeholder: string }
> = {
  channels: { label: 'Mesh channels', searchLabel: 'Search channels', placeholder: 'CHANNEL' },
  direct: {
    label: 'Mesh direct messages',
    searchLabel: 'Search contacts',
    placeholder: 'CONTACT',
  },
}

const props = defineProps<{
  api: Pick<MeshApi, 'sendMessage' | 'signInToSend' | 'setChannelScope' | 'addScope'>
  /** Which of the two it has. */
  kind: MeshConversationKind
}>()
const emit = defineEmits<{
  /** What the store holds is out of date. */
  changed: []
}>()

const store = useMeshMessagesStore()
/** Each kind keeps its own search. */
const searchTexts = ref<Record<MeshConversationKind, string>>({ channels: '', direct: '' })
const chat = ref<HTMLElement | null>(null)
const { width } = useElementSize(chat)
const isWide = computed(() => width.value >= WIDE_PX)
/** A conversation that has taken its list's place leaves nothing to search. */
const isListShown = computed(
  () =>
    isWide.value ||
    !store.conversationsByKind[props.kind].some(({ key }) => key === store.openKeys[props.kind]),
)
</script>

<style scoped>
.mesh-chat {
  display: flex;
  flex-direction: column;
  min-width: 0;
  /* What is in it asks how much room there is under this name, as it does in the panel. */
  container: mesh-panel / inline-size;
  /* A host's panel colour may let a little of the map through, which text can't do with. */
  background:
    linear-gradient(var(--mesh-panel-bg, #1b1d20), var(--mesh-panel-bg, #1b1d20)),
    var(--mesh-header-bg, #141517);
  color: var(--mesh-ink, #ffffff);
}

.mesh-chat-search {
  flex: none;
}
</style>
