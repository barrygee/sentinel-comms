<template>
  <div class="mesh-contact-details" role="region" :aria-label="`Details of ${conversation.label}`">
    <MeshFactList :facts="facts" />
    <MeshLogButton v-if="position" class="mesh-contact-details-locate" @click="locate(position)">
      Show on map
    </MeshLogButton>
    <MeshContactKey :public-key="peerKey" />
    <MeshDetailSection heading="Edit">
      <MeshPaneNote v-if="!store.sending?.loginSet">
        To rename or delete contacts, set a transmit username and password in Settings.
      </MeshPaneNote>
      <template v-else-if="!store.sending.signedIn">
        <MeshPaneNote>Sign in to rename or delete this contact.</MeshPaneNote>
        <MeshSendingSignIn in-panel :api="api" @signed-in="continueSignedIn" />
      </template>
      <div v-else class="mesh-contact-details-changes">
        <MeshContactNameForm
          v-if="isKeyWhole"
          :api="api"
          :public-key="peerKey"
          :own-name="ownName"
          @changed="emit('changed')"
        />
        <MeshPaneNote v-if="store.sending.radio === null">
          Connect the companion radio to delete this contact.
        </MeshPaneNote>
        <MeshContactDelete
          v-else
          :api="api"
          :peer-key="peerKey"
          :label="conversation.label"
          @deleted="emit('deleted')"
        />
      </div>
    </MeshDetailSection>
  </div>
</template>

<script setup lang="ts">
/** Everything known of a contact, by the radio and from what was heard, with ways to rename and delete them. */
import { computed, onMounted, ref } from 'vue'
import { MeshApiError, type MeshApi } from '../api/meshApi'
import type { MeshRadioContact } from '../api/meshTypes'
import MeshDetailSection from '../log/MeshDetailSection.vue'
import MeshFactList, { type MeshFact } from '../log/MeshFactList.vue'
import MeshLogButton from '../log/MeshLogButton.vue'
import { dateAndTime, positionLabel, shortKey } from '../log/packetText'
import { nodePosition, type MeshPosition } from '../map/meshPositions'
import { MESH_NODE_SYMBOLS } from '../map/meshSymbols'
import MeshPaneNote from '../radio/MeshPaneNote.vue'
import { useMeshMessagesStore } from '../stores/meshMessagesStore'
import { useMeshStore } from '../stores/meshStore'
import { isWholeKey, peerKeyOf, type MeshConversation } from './conversations'
import MeshContactDelete from './MeshContactDelete.vue'
import MeshContactKey from './MeshContactKey.vue'
import MeshContactNameForm from './MeshContactNameForm.vue'
import MeshSendingSignIn from './MeshSendingSignIn.vue'

const props = defineProps<{
  api: Pick<MeshApi, 'readContact' | 'nameContact' | 'deleteContact' | 'signInToSend'>
  /** The direct messages with them. */
  conversation: MeshConversation
}>()
const emit = defineEmits<{
  /** What the store holds is out of date. */
  changed: []
  deleted: []
  /** The operator asked to see where they are on the map. */
  locate: []
}>()

const mesh = useMeshStore()
const store = useMeshMessagesStore()
const peerKey = computed(() => peerKeyOf(props.conversation))
/** Messages from someone unknown have only the start of their key. */
const isKeyWhole = computed(() => isWholeKey(peerKey.value))
const node = computed(() => mesh.nodes.get(peerKey.value))

/** What the radio has on them: null when they aren't in its contacts, undefined while that isn't known. */
const radioContact = ref<MeshRadioContact | null | undefined>(undefined)
/** Shown in place of what the radio has, until it answers. */
const radioNote = ref('Checking…')

onMounted(async () => {
  if (!isKeyWhole.value) {
    radioNote.value = 'Not known'
    return
  }
  try {
    radioContact.value = await props.api.readContact(peerKey.value)
  } catch (error) {
    const reason = error instanceof MeshApiError ? error.reason : null
    radioNote.value = reason ?? 'The radio could not be asked.'
  }
})

const ownName = computed(
  () => node.value?.name ?? radioContact.value?.name ?? shortKey(peerKey.value),
)
const position = computed(
  () => nodePosition(node.value) ?? nodePosition(radioContact.value ?? undefined),
)
const lastAdvertAt = computed(() => node.value?.lastHeardAt ?? radioContact.value?.lastAdvertAt)

function routeLabel({ route }: MeshRadioContact): string {
  if (route === null) return 'None known yet, so messages go by every repeater'
  return route.length === 0 ? 'Direct, with no repeaters' : `By repeaters ${route.join(', ')}`
}

const facts = computed<MeshFact[]>(() => [
  { label: 'Own name', value: node.value?.name ?? radioContact.value?.name ?? 'Not given' },
  ...(node.value ? [{ label: 'Type', value: MESH_NODE_SYMBOLS[node.value.role].label }] : []),
  {
    label: 'On your radio',
    value: radioContact.value === undefined ? radioNote.value : radioContact.value ? 'Yes' : 'No',
  },
  ...(radioContact.value ? [{ label: 'Route', value: routeLabel(radioContact.value) }] : []),
  {
    label: 'Position',
    value: position.value ? positionLabel(position.value) : 'Not given',
  },
  {
    label: 'Last advert',
    value: lastAdvertAt.value ? dateAndTime(lastAdvertAt.value) : 'None heard',
  },
  ...(node.value
    ? [
        { label: 'Last active', value: dateAndTime(node.value.lastActiveAt) },
        { label: 'First heard', value: dateAndTime(node.value.firstHeardAt) },
      ]
    : []),
  { label: 'Messages', value: props.conversation.messages.length.toLocaleString() },
])

function locate(place: MeshPosition): void {
  mesh.requestOnMap({ kind: 'locate', position: place })
  emit('locate')
}

function continueSignedIn(): void {
  store.setSignedIn(true)
  emit('changed')
}
</script>

<style scoped>
.mesh-contact-details {
  display: grid;
  flex: 1;
  align-content: start;
  gap: 24px;
  min-height: 0;
  padding: 18px var(--mesh-panel-gutter, 20px) 24px;
  overflow-y: auto;
  scrollbar-width: thin;
}

.mesh-contact-details-locate {
  justify-self: start;
}

.mesh-contact-details-changes {
  display: grid;
  gap: 28px;
}
</style>
