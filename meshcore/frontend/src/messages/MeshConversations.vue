<template>
  <div class="mesh-conversations" :class="{ 'mesh-conversations--side-by-side': isSideBySide }">
    <div v-if="isSideBySide || !openConversation" class="mesh-conversations-list">
      <MeshDirectActions
        v-if="kind === 'direct' && store.sending?.radio"
        :api="api"
        @start="choose(store.startWith($event))"
        @changed="emit('changed')"
      />
      <MeshPaneNote class="mesh-conversations-note" role="status">{{ note }}</MeshPaneNote>
      <MeshHiddenText role="status">{{ listOutcome }}</MeshHiddenText>
      <ul v-if="listed.length > 0" class="mesh-conversations-rows" :aria-label="KIND_LABELS[kind]">
        <MeshConversationRow
          v-for="conversation in listed"
          ref="rows"
          :key="conversation.key"
          :conversation="conversation"
          :unread="store.unreadIn(conversation)"
          :open="conversation.key === openConversation?.key"
          :now="mesh.now"
          :class="{
            'mesh-conversations-row--dragged': conversation.key === draggedKey,
            [`mesh-conversations-row--drop-${dropPlace?.side}`]:
              conversation.key === dropPlace?.key,
          }"
          @choose="choose(conversation.key)"
        >
          <template v-if="isArranging && canArrange">
            <MeshMoveButtons
              v-if="groupOf(conversation.key).length > 1"
              :ref="(buttons) => keepMoveButtons(conversation.key, buttons)"
              :label="conversation.label"
              :is-first="groupOf(conversation.key)[0] === conversation.key"
              :is-last="groupOf(conversation.key).at(-1) === conversation.key"
              @move="step(conversation.key, $event)"
              @grab="startDrag($event, conversation.key, groupOf(conversation.key))"
            />
          </template>
          <MeshFavouriteButton
            v-else
            :label="conversation.label"
            :is-favourite="isFavourite(conversation.key)"
            @click="toggle(conversation.key, $event)"
          />
        </MeshConversationRow>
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
      @replay="emit('replay')"
      @deleted="finishDeleting(openConversation)"
    />
  </div>
</template>

<script setup lang="ts">
/**
 * The channels or the direct messages: everyone there is something from or that
 * can be written to, and the conversation that is open, beside the list where
 * there is room and in its place where there isn't. A star keeps one at the top, and Arrange
 * changes the order.
 */
import { computed, nextTick, ref, watch, type ComponentPublicInstance } from 'vue'
import type { MeshApi } from '../api/meshApi'
import MeshHiddenText from '../log/MeshHiddenText.vue'
import MeshLogButton from '../log/MeshLogButton.vue'
import MeshPaneNote from '../radio/MeshPaneNote.vue'
import { useMeshMessagesStore, type MeshConversationKind } from '../stores/meshMessagesStore'
import { useMeshStore } from '../stores/meshStore'
import { movableAmong, moveWithin, toggleFavourite, type MeshArrangement } from './arrangement'
import type { MeshConversation } from './conversations'
import MeshConversationRow from './MeshConversationRow.vue'
import MeshConversationView from './MeshConversationView.vue'
import MeshDirectActions from './MeshDirectActions.vue'
import MeshFavouriteButton from './MeshFavouriteButton.vue'
import MeshMoveButtons from './MeshMoveButtons.vue'
import { useRowDrag } from './useRowDrag'

const ROWS_AT_A_TIME = 100

const KIND_LABELS: Record<MeshConversationKind, string> = {
  channels: 'Channels',
  direct: 'Contacts',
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
  kind: MeshConversationKind
  /** Lists only the conversations with this in their name. */
  searchText: string
  /** Whether there is room for the list and a conversation together. */
  isSideBySide: boolean
}>()
const emit = defineEmits<{
  /** What the store holds is out of date. */
  changed: []
  /** The operator changed the favourites or the order, for the host to save. */
  arranged: [arrangement: MeshArrangement]
  /** The operator asked to see a message's way on the map. */
  replay: []
}>()

/** Whether the rows have what moves them in place of their stars. */
const isArranging = defineModel<boolean>('isArranging', { required: true })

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

// Beside the list there would be nothing to see until one is chosen, so open the first.
watch(
  () => props.isSideBySide && openConversation.value === null && conversations.value.length > 0,
  (isRoomEmpty) => {
    if (isRoomEmpty) store.openKeys[props.kind] = conversations.value[0]!.key
  },
  { immediate: true },
)

const arranged = computed(() => store.arrangedByKind[props.kind])
/** The conversations this one can be moved among, itself included. */
const groupOf = (key: string): string[] => movableAmong(arranged.value, props.kind, key)
/** A search leaves only some of the rows, among which a move would have no clear meaning. */
const canArrange = computed(
  () => props.searchText.trim() === '' && matches.value.some(({ key }) => groupOf(key).length > 1),
)
defineExpose({ canArrange })
const isFavourite = (key: string): boolean => store.arrangement.favourites.includes(key)
const listOutcome = ref('')

function arrange(arrangement: MeshArrangement): void {
  store.arrangement = arrangement
  emit('arranged', arrangement)
}

async function toggle(key: string, { currentTarget }: Event): Promise<void> {
  arrange(toggleFavourite(store.arrangement, key))
  await nextTick()
  // The star loses the keyboard as its row moves.
  ;(currentTarget as HTMLElement).focus()
}

function moveTo(key: string, toIndex: number): void {
  const group = groupOf(key)
  arrange(moveWithin(store.arrangement, group, key, toIndex))
  // It is in its own group, which is taken from these.
  const { label } = conversations.value.find((conversation) => conversation.key === key)!
  listOutcome.value = `${label}, ${toIndex + 1} of ${group.length}`
}

const moveButtons = new Map<string, InstanceType<typeof MeshMoveButtons>>()
function keepMoveButtons(key: string, buttons: Element | ComponentPublicInstance | null): void {
  if (buttons === null) moveButtons.delete(key)
  else moveButtons.set(key, buttons as InstanceType<typeof MeshMoveButtons>)
}

/** Move a row one place, and keep the keyboard on the button that did it. */
async function step(key: string, places: -1 | 1): Promise<void> {
  moveTo(key, groupOf(key).indexOf(key) + places)
  await nextTick()
  moveButtons.get(key)!.focus(places)
}

const rowElement = (key: string): HTMLElement | undefined =>
  rows.value.find(({ conversationKey }) => conversationKey === key)?.$el as HTMLElement | undefined
const { draggedKey, dropPlace, start: startDrag } = useRowDrag(rowElement, moveTo)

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
  isArranging.value = false
  if (props.isSideBySide) return
  await nextTick()
  view.value?.focus()
}

/** They are gone from the radio: take them off the list and out of the favourites. */
async function finishDeleting(conversation: MeshConversation): Promise<void> {
  store.forgetContact(conversation)
  if (isFavourite(conversation.key)) arrange(toggleFavourite(store.arrangement, conversation.key))
  emit('changed')
  await nextTick()
  listOutcome.value = `${conversation.label} deleted`
  rows.value[0]?.focus()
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
}

.mesh-conversations-rows {
  margin: 0;
  /* With the first row's own, as much as there is between two rows. */
  padding: 13px 0 0;
  list-style: none;
}

.mesh-conversations-note:not(:empty) {
  padding: 18px var(--mesh-panel-gutter, 20px);
}

.mesh-conversations-row--dragged {
  opacity: 0.45;
}

/* Where the dragged row would go. */
:is(.mesh-conversations-row--drop-before, .mesh-conversations-row--drop-after)::after {
  content: '';
  position: absolute;
  right: 0;
  left: 0;
  height: 2px;
  background: var(--mesh-accent-ink, #ffffff);
}

.mesh-conversations-row--drop-before::after {
  top: -1px;
}

.mesh-conversations-row--drop-after::after {
  bottom: -1px;
}

.mesh-conversations-more {
  margin: 12px var(--mesh-panel-gutter, 20px);
}
</style>
