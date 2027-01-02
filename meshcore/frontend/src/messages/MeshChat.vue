<template>
  <section ref="chat" class="mesh-chat" :aria-label="KINDS[kind].label">
    <div v-if="isListShown" class="mesh-chat-header">
      <BaseSearchField
        v-model="searchTexts[kind]"
        class="mesh-chat-search"
        variant="panel"
        :label="KINDS[kind].searchLabel"
        :placeholder="KINDS[kind].placeholder"
      />
      <MeshPanelButton
        v-if="list?.canArrange"
        class="mesh-chat-arrange"
        :label="KINDS[kind].arrangeLabel"
        :aria-pressed="isArranging"
        @click="isArranging = !isArranging"
      >
        <ArrangeIcon />
      </MeshPanelButton>
    </div>
    <MeshConversations
      :key="kind"
      ref="list"
      v-model:is-arranging="isArranging"
      :api="api"
      :kind="kind"
      :search-text="searchTexts[kind]"
      :is-side-by-side="isWide"
      @changed="emit('changed')"
      @arranged="emit('arranged', $event)"
      @replay="emit('replay')"
    />
  </section>
</template>

<script setup lang="ts">
/**
 * The channels or the direct messages, as large as its host makes it. The host has the buttons
 * that choose between them, and the ground it is on.
 */
import { computed, ref, watch } from 'vue'
import BaseSearchField from '@sentinel/ui/base/BaseSearchField.vue'
import type { MeshApi } from '../api/meshApi'
import { useElementSize } from '../composables/useElementSize'
import MeshPanelButton from '../panel/MeshPanelButton.vue'
import { useMeshMessagesStore, type MeshConversationKind } from '../stores/meshMessagesStore'
import type { MeshArrangement } from './arrangement'
import ArrangeIcon from './ArrangeIcon.vue'
import MeshConversations from './MeshConversations.vue'

/** From this width there is room for the list and a conversation together. */
const WIDE_PX = 640

/** What each kind is called, and what its search looks through. */
const KINDS: Record<
  MeshConversationKind,
  { label: string; searchLabel: string; placeholder: string; arrangeLabel: string }
> = {
  channels: {
    label: 'Mesh channels',
    searchLabel: 'Search channels',
    placeholder: 'CHANNEL',
    arrangeLabel: 'Arrange channels',
  },
  direct: {
    label: 'Mesh direct messages',
    searchLabel: 'Search contacts',
    placeholder: 'CONTACT',
    arrangeLabel: 'Arrange contacts',
  },
}

const props = defineProps<{
  api: Pick<
    MeshApi,
    | 'sendMessage'
    | 'signInToSend'
    | 'setChannelScope'
    | 'addScope'
    | 'addContact'
    | 'readContact'
    | 'nameContact'
    | 'deleteContact'
    | 'sendAdvert'
    | 'getPacket'
  >
  /** Which of the two it has. */
  kind: MeshConversationKind
}>()
const emit = defineEmits<{
  /** What the store holds is out of date. */
  changed: []
  /** The operator changed the favourites or the order, for the host to save. */
  arranged: [arrangement: MeshArrangement]
  /** The operator asked to see a message's way on the map. */
  replay: []
}>()

const store = useMeshMessagesStore()
/** Each kind keeps its own search. */
const searchTexts = ref<Record<MeshConversationKind, string>>({ channels: '', direct: '' })
const chat = ref<HTMLElement | null>(null)
const list = ref<InstanceType<typeof MeshConversations> | null>(null)
const isArranging = ref(false)
watch(
  () => props.kind,
  () => {
    isArranging.value = false
  },
)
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
  /* What is in it asks how much room there is under this name. */
  container: mesh-panel / inline-size;
  color: var(--mesh-ink, #ffffff);
  /* The sizes of the fields written on a line, which the settings page sets for its own. */
  --settings-text-body: 13px;
  --settings-text-small: 13px;
  --settings-text-caption: 9px;
}

/* A field's line thickens in the accent colour instead. */
.mesh-chat :deep(.ba-text-field__input--settings:focus-visible) {
  outline: none !important;
}

.mesh-chat :deep(.ba-text-field__input--settings::placeholder) {
  color: var(--mesh-muted-ink, rgb(255 255 255 / 70%));
  letter-spacing: normal;
}

/* The settings page's own caption and error colours are too faint on this ground. */
.mesh-chat :deep(.ba-form-field--settings .ba-form-field__label) {
  font-weight: 400;
  color: var(--mesh-ink, #ffffff);
}

.mesh-chat :deep(.ba-form-field--settings .ba-form-field__error) {
  font-weight: 400;
  color: var(--sev-error);
}

.mesh-chat-header {
  display: flex;
  flex: none;
  background: var(--mesh-field-bg, #141517);
}

.mesh-chat-search {
  flex: 1;
  min-width: 0;
  background: none;
}

.mesh-chat-arrange[aria-pressed='true'] {
  background: var(--mesh-selected-bg, rgb(255 255 255 / 20%));
  color: var(--mesh-accent-ink, #ffffff);
}
</style>
