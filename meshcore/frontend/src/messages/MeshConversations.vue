<template>
  <div class="mesh-conversations" :class="{ 'mesh-conversations--side-by-side': isSideBySide }">
    <div v-if="isSideBySide || !openConversation" class="mesh-conversations-list">
      <MeshDirectActions
        v-if="kind === 'direct' && store.sending?.radio"
        :api="api"
        @start="choose(store.startWith($event))"
      />
      <p class="mesh-conversations-note" role="status">{{ note }}</p>
      <ul v-if="listed.length > 0" class="mesh-conversations-rows" :aria-label="KIND_LABELS[kind]">
        <MeshConversationRow
          v-for="conversation in listed"
          ref="rows"
          :key="conversation.key"
          :conversation="conversation"
          :unread="store.unreadIn(conversation)"
          :open="conversation.key === openConversation?.key"
          :now="mesh.now"
          @choose="choose(conversation.key)"
        />
      </ul>
      <MeshLogButton
        v-if="listed.length < matches.length"
        class="mesh-conversations-more"
        @click="rowLimit += ROWS_AT_A_TIME"
      >
        Show more
      </MeshLogButton>
    </div>
    <MeshConversationView
      v-if="openConversation"
      ref="view"
      :key="openConversation.key"
      :api="api"
      :conversation="openConversation"
      :back-label="isSideBySide ? undefined : `All ${KIND_LABELS[kind].toLowerCase()}`"
      @back="goBack"
      @changed="emit('changed')"
    />
  </div>
</template>

<script setup lang="ts">
/**
 * The channels or the direct messages: everyone there is something from or that
 * can be written to, and the conversation that is open, beside the list where
 * there is room and in its place where there isn't.
 */
import { computed, nextTick, ref, watch } from 'vue'
import type { MeshApi } from '../api/meshApi'
import MeshLogButton from '../log/MeshLogButton.vue'
import { useMeshMessagesStore, type MeshConversationKind } from '../stores/meshMessagesStore'
import { useMeshStore } from '../stores/meshStore'
import MeshConversationRow from './MeshConversationRow.vue'
import MeshConversationView from './MeshConversationView.vue'
import MeshDirectActions from './MeshDirectActions.vue'

const ROWS_AT_A_TIME = 100

const KIND_LABELS: Record<MeshConversationKind, string> = {
  channels: 'Channels',
  direct: 'Contacts',
}

const props = defineProps<{
  api: Pick<
    MeshApi,
    'sendMessage' | 'signInToSend' | 'setChannelScope' | 'addScope' | 'announceRadio'
  >
  kind: MeshConversationKind
  /** Lists only the conversations with this in their name. */
  searchText: string
  /** Whether there is room for the list and a conversation together. */
  isSideBySide: boolean
}>()
const emit = defineEmits<{
  /** What the store holds is out of date. */
  changed: []
}>()

const mesh = useMeshStore()
const store = useMeshMessagesStore()
const rowLimit = ref(ROWS_AT_A_TIME)
const rows = ref<InstanceType<typeof MeshConversationRow>[]>([])
const view = ref<InstanceType<typeof MeshConversationView> | null>(null)

const conversations = computed(() => store.conversationsByKind[props.kind])
const matches = computed(() => {
  const wanted = props.searchText.trim().toLowerCase()
  return conversations.value.filter(({ label }) => label.toLowerCase().includes(wanted))
})
const listed = computed(() => matches.value.slice(0, rowLimit.value))
const openConversation = computed(
  () => conversations.value.find(({ key }) => key === store.openKeys[props.kind]) ?? null,
)

// Beside the list there would be nothing to see until one is chosen, so open the latest.
watch(
  () => props.isSideBySide && openConversation.value === null && conversations.value.length > 0,
  (isRoomEmpty) => {
    if (isRoomEmpty) store.openKeys[props.kind] = conversations.value[0]!.key
  },
  { immediate: true },
)

const note = computed(() => {
  if (listed.value.length > 0) return ''
  if (conversations.value.length > 0) {
    return props.kind === 'channels' ? 'No channel matches.' : 'No contact matches.'
  }
  if (store.readState === 'reading') return 'Reading the messages…'
  if (store.readState === 'failed') return 'The messages can’t be read.'
  return 'No messages yet.'
})

/** Open a conversation. One that takes the list's place takes the keyboard's too. */
async function choose(conversationKey: string): Promise<void> {
  store.openKeys[props.kind] = conversationKey
  if (props.isSideBySide) return
  await nextTick()
  view.value?.focus()
}

/** Back to the list, and to the row that was chosen. */
async function goBack(): Promise<void> {
  const leftKey = store.openKeys[props.kind]
  store.openKeys[props.kind] = null
  await nextTick()
  rows.value.find(({ conversationKey }) => conversationKey === leftKey)?.focus()
}
</script>

<style scoped>
.mesh-conversations {
  display: grid;
  flex: 1;
  grid-template-rows: minmax(0, 1fr);
  min-height: 0;
}

.mesh-conversations--side-by-side {
  grid-template-columns: minmax(220px, 320px) minmax(0, 1fr);
}

/* Told apart from the list beside it. */
.mesh-conversations--side-by-side .mesh-conversation {
  background: var(--mesh-row-highlight, rgb(255 255 255 / 4%));
}

.mesh-conversations-list {
  min-height: 0;
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: var(--mesh-muted-ink, rgb(255 255 255 / 70%)) transparent;
}

.mesh-conversations-rows {
  margin: 0;
  /* With the first row's own, as much as there is between two rows. */
  padding: 13px 0 0;
  list-style: none;
}

.mesh-conversations-note {
  margin: 0;
  font-size: 11px;
  font-weight: 500;
  line-height: 1.45;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--mesh-muted-ink, rgb(255 255 255 / 70%));
}

.mesh-conversations-note:not(:empty) {
  padding: 18px var(--mesh-panel-gutter, 20px);
}

.mesh-conversations-more {
  margin: 12px var(--mesh-panel-gutter, 20px);
}
</style>
