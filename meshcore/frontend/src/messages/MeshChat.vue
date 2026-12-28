<template>
  <section class="mesh-chat" aria-label="Mesh chat">
    <div class="mesh-chat-header">
      <MeshPanelTabs
        ref="tabList"
        :tabs="tabs"
        :selected="store.chatKind"
        label="Chat"
        is-open
        :panel-id="contentsId"
        @select="store.chatKind = $event"
      />
      <MeshPanelButton
        v-if="isClosable"
        class="mesh-chat-close"
        label="Close chat"
        @click="emit('close')"
      >
        <CloseIcon :size="14" />
      </MeshPanelButton>
    </div>
    <div
      :id="contentsId"
      class="mesh-chat-contents"
      role="tabpanel"
      :aria-labelledby="`${contentsId}-${store.chatKind}`"
    >
      <BaseSearchField
        v-if="isListShown"
        v-model="searchTexts[store.chatKind]"
        class="mesh-chat-search"
        variant="panel"
        :landmark="false"
        :label="SEARCHES[store.chatKind].label"
        :placeholder="SEARCHES[store.chatKind].placeholder"
      />
      <MeshConversations
        :key="store.chatKind"
        :api="api"
        :kind="store.chatKind"
        :search-text="searchTexts[store.chatKind]"
        :is-side-by-side="isWide"
        @changed="emit('changed')"
      />
    </div>
  </section>
</template>

<script setup lang="ts">
/**
 * The channels and the direct messages, a tab each, as tall as its host makes it. Its search is
 * no landmark: the panel under the map has the page's.
 */
import { computed, ref, useId } from 'vue'
import BaseSearchField from '@sentinel/ui/base/BaseSearchField.vue'
import CloseIcon from '@sentinel/ui/icons/CloseIcon.vue'
import type { MeshApi } from '../api/meshApi'
import MeshPanelButton from '../panel/MeshPanelButton.vue'
import MeshPanelTabs, { type MeshPanelTabEntry } from '../panel/MeshPanelTabs.vue'
import { useMeshMessagesStore, type MeshConversationKind } from '../stores/meshMessagesStore'
import MeshConversations from './MeshConversations.vue'

/** From this width there is room for the list and a conversation together. */
const WIDE_PX = 640

/** What the search looks through in each tab. */
const SEARCHES: Record<MeshConversationKind, { label: string; placeholder: string }> = {
  channels: { label: 'Search channels', placeholder: 'CHANNEL' },
  direct: { label: 'Search contacts', placeholder: 'CONTACT' },
}

const props = defineProps<{
  api: Pick<MeshApi, 'sendMessage' | 'signInToSend' | 'setChannelScope' | 'addScope'>
  /** How wide it is (px). */
  width: number
  /** Whether it closes itself, as it must where it covers the button that opened it. */
  isClosable?: boolean
}>()
const emit = defineEmits<{
  close: []
  /** What the store holds is out of date. */
  changed: []
}>()

const store = useMeshMessagesStore()
const contentsId = useId()
/** Each tab keeps its own search. */
const searchTexts = ref<Record<MeshConversationKind, string>>({ channels: '', direct: '' })
const isWide = computed(() => props.width >= WIDE_PX)
/** A conversation that has taken its list's place leaves nothing to search. */
const isListShown = computed(
  () =>
    isWide.value ||
    !store.conversationsByKind[store.chatKind].some(
      ({ key }) => key === store.openKeys[store.chatKind],
    ),
)
const tabs = computed<MeshPanelTabEntry<MeshConversationKind>[]>(() => [
  { tab: 'channels', label: 'Channels', unread: store.unreadCounts.channels },
  { tab: 'direct', label: 'Direct', unread: store.unreadCounts.direct },
])

const tabList = ref<{ focus: () => void } | null>(null)
defineExpose({ focus: (): void => tabList.value?.focus() })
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

.mesh-chat-header {
  display: flex;
  flex: none;
}

.mesh-chat-close {
  margin-left: auto;
}

.mesh-chat-search {
  flex: none;
  height: 44px;
  padding-inline: 20px;
}

.mesh-chat-contents {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
}
</style>
