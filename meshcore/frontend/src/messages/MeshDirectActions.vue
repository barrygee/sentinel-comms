<template>
  <div class="mesh-direct-actions">
    <MeshSelectMenu
      class="mesh-direct-actions-new"
      :model-value="null"
      :options="people"
      selected-label="New message"
      accessible-name="New message to"
      :disabled="people.length === 0"
      @update:model-value="start"
    />
    <template v-if="store.sending?.loginSet">
      <div class="mesh-direct-actions-buttons">
        <MeshLogButton
          ref="addButton"
          :aria-expanded="isAdding"
          :aria-pressed="isAdding"
          title="Add someone to your radio’s contacts by their public key"
          @click="isAdding ? stopAdding() : startAdding()"
        >
          Add contact
        </MeshLogButton>
        <MeshLogButton
          v-if="store.sending.signedIn"
          :disabled="isSendingAdvert"
          title="Tell everyone in reach who your radio is, so they can message you"
          @click="sendAdvert"
        >
          Advert
        </MeshLogButton>
      </div>
      <template v-if="isAdding">
        <MeshNewContactForm
          v-if="store.sending.signedIn"
          ref="contactForm"
          :api="api"
          @added="finishAdding"
          @cancel="stopAdding"
        />
        <MeshSendingSignIn v-else :api="api" @signed-in="continueSignedIn" />
      </template>
    </template>
    <p class="mesh-direct-actions-outcome" aria-live="polite">{{ outcome }}</p>
  </div>
</template>

<script setup lang="ts">
/**
 * Above the direct messages: writing to someone new, adding a contact by their public key, and
 * sending the radio's advert, as only those who have heard it can write to it or read what it
 * sends them.
 */
import { computed, nextTick, ref, type ComponentPublicInstance } from 'vue'
import { MeshApiError, type MeshApi } from '../api/meshApi'
import MeshLogButton from '../log/MeshLogButton.vue'
import { shortKey } from '../log/packetText'
import MeshSelectMenu, { type MeshSelectOption } from '../MeshSelectMenu.vue'
import { useMeshMessagesStore } from '../stores/meshMessagesStore'
import MeshNewContactForm from './MeshNewContactForm.vue'
import MeshSendingSignIn from './MeshSendingSignIn.vue'

const props = defineProps<{ api: Pick<MeshApi, 'addContact' | 'sendAdvert' | 'signInToSend'> }>()
const emit = defineEmits<{
  /** Write to the node with this public key. */
  start: [publicKey: string]
  /** What the store holds is out of date. */
  changed: []
}>()

const store = useMeshMessagesStore()
const isSendingAdvert = ref(false)
const isAdding = ref(false)
const outcome = ref('')
const addButton = ref<ComponentPublicInstance | null>(null)
const contactForm = ref<InstanceType<typeof MeshNewContactForm> | null>(null)
const people = computed<MeshSelectOption<string | null>[]>(() =>
  store.people.map((node) => ({
    value: node.publicKey,
    label: store.nameOf(node.publicKey)?.trim() || shortKey(node.publicKey),
  })),
)

function start(publicKey: string | null): void {
  if (publicKey !== null) emit('start', publicKey)
}

async function startAdding(): Promise<void> {
  outcome.value = ''
  isAdding.value = true
  await nextTick()
  contactForm.value?.focus()
}

/** Close the form, and give the keyboard back to the button that opened it. */
function stopAdding(): void {
  isAdding.value = false
  const { $el: opener } = addButton.value!
  ;(opener as HTMLElement).focus()
}

async function continueSignedIn(): Promise<void> {
  store.setSignedIn(true)
  emit('changed')
  await nextTick()
  contactForm.value!.focus()
}

/** The radio has them now, so open their conversation. */
function finishAdding(publicKey: string): void {
  isAdding.value = false
  emit('changed')
  emit('start', publicKey)
}

async function sendAdvert(): Promise<void> {
  isSendingAdvert.value = true
  outcome.value = ''
  try {
    await props.api.sendAdvert()
    outcome.value = 'Advert sent.'
  } catch (error) {
    const reason = error instanceof MeshApiError ? error.reason : null
    outcome.value = reason ?? 'The advert could not be sent.'
  } finally {
    isSendingAdvert.value = false
  }
}
</script>

<style scoped>
.mesh-direct-actions {
  display: grid;
  gap: 8px;
  padding: 16px var(--mesh-panel-gutter, 20px) 0;
}

.mesh-direct-actions-new {
  border-radius: 0;
}

/* Side by side in equal shares, under the list to choose from and as wide as it. */
.mesh-direct-actions-buttons {
  display: grid;
  grid-auto-columns: minmax(0, 1fr);
  grid-auto-flow: column;
  gap: 8px;
}

/* The list's own height and type, so that the three read as one set. */
.mesh-direct-actions-buttons > * {
  min-height: 34px;
  font-size: 10px;
  letter-spacing: 0.1em;
}

@media (pointer: coarse) {
  .mesh-direct-actions-buttons > * {
    min-height: 44px;
  }
}

/* What Add contact opens stands apart from the buttons. */
.mesh-direct-actions-buttons + form {
  margin-top: 10px;
}

.mesh-direct-actions-outcome {
  margin: 0;
  font-size: 13px;
  line-height: 1.45;
  color: var(--mesh-muted-ink, rgb(255 255 255 / 70%));
}

/* Kept in the page while empty, or what appears in it isn't read out. */
.mesh-direct-actions-outcome:empty {
  margin-top: -8px;
}
</style>
