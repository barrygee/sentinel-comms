<template>
  <p v-if="obstacle" class="mesh-composer-obstacle">{{ obstacle }}</p>
  <MeshSendingSignIn
    v-else-if="!store.sending?.signedIn"
    in-panel
    :api="api"
    @signed-in="startWriting"
  />
  <form v-else class="mesh-composer" @submit.prevent="send">
    <BaseTextField
      ref="textField"
      v-model="draft"
      multiline
      density="settings"
      rows="1"
      class="mesh-composer-text"
      aria-label="Message"
      :placeholder="`Message ${conversation.label}`"
      :described-by="noteId"
      :error="textError"
    />
    <MeshLogButton type="submit" class="mesh-composer-send" :disabled="!canSend">
      {{ isSending ? 'Sending…' : 'Send' }}
    </MeshLogButton>
    <p :id="noteId" class="mesh-composer-note">
      {{ textBytes(draft) }} of {{ byteLimit }} bytes<template v-if="conversation.isChannel"
        >. Everyone on this channel can read it</template
      >
    </p>
    <p v-if="sendError" class="mesh-composer-error" role="alert">{{ sendError }}</p>
  </form>
</template>

<script setup lang="ts">
/** Writing a message, once this browser has signed in to send. */
import { computed, nextTick, ref, useId } from 'vue'
import BaseTextField from '@sentinel/ui/base/BaseTextField.vue'
import { MeshApiError, type MeshApi } from '../api/meshApi'
import type { MeshMessageTarget } from '../api/meshTypes'
import MeshLogButton from '../log/MeshLogButton.vue'
import { useMeshMessagesStore } from '../stores/meshMessagesStore'
import { textBytes, type MeshConversation } from './conversations'
import MeshSendingSignIn from './MeshSendingSignIn.vue'

const SIGN_IN_NEEDED_STATUS = 403

const props = defineProps<{
  api: Pick<MeshApi, 'sendMessage' | 'signInToSend'>
  conversation: MeshConversation
}>()
const emit = defineEmits<{
  /** A message was sent, or may have been, or this browser may now send: read it all again. */
  changed: []
}>()

const store = useMeshMessagesStore()
const noteId = useId()
const sendError = ref('')
const isSending = ref(false)
const textField = ref<{ focus: () => void } | null>(null)
defineExpose({ focus: (): void => textField.value?.focus() })

const draft = computed({
  get: () => store.drafts[props.conversation.key] ?? '',
  set: (text: string) => {
    store.drafts[props.conversation.key] = text
  },
})

/** Why nothing can be written here, or '' when it can. */
const obstacle = computed(() => {
  if (store.sending === null) return 'Checking the companion radio…'
  if (!store.sending.loginSet)
    return 'Sending is off. Set a username and password in Settings to turn it on.'
  if (store.sending.radio === null)
    return 'The companion radio isn’t connected, so you can’t reply.'
  if (props.conversation.target !== null) return ''
  return props.conversation.isChannel
    ? 'This channel isn’t set up on the companion radio, so you can’t reply.'
    : 'This node hasn’t been heard announcing itself, so you can’t reply.'
})
const byteLimit = computed(() => {
  const radio = store.sending?.radio
  /* v8 ignore start -- with no radio there is a reason instead of the box, so nothing asks this */
  if (!radio) return 0
  /* v8 ignore stop */
  return props.conversation.isChannel ? radio.channelTextBytes : radio.directTextBytes
})
const textError = computed(() =>
  textBytes(draft.value) > byteLimit.value ? 'Too long for one message' : '',
)
/** What pressing Send would send, or null while it can't be. */
const outgoing = computed<{ target: MeshMessageTarget; text: string } | null>(() => {
  const { target } = props.conversation
  const isReady = !isSending.value && textBytes(draft.value) > 0 && textError.value === ''
  return target !== null && isReady ? { target, text: draft.value } : null
})
const canSend = computed(() => outgoing.value !== null)

/** The sign-in fields give way to the message's, and the keyboard goes with it. */
async function startWriting(): Promise<void> {
  store.setSignedIn(true)
  // A read already on its way would still ask to sign in; this one replaces it.
  emit('changed')
  await nextTick()
  textField.value?.focus()
}

async function send(): Promise<void> {
  if (outgoing.value === null) return
  const { target, text } = outgoing.value
  const conversationKey = props.conversation.key
  isSending.value = true
  sendError.value = ''
  try {
    await props.api.sendMessage(target, text.trim())
    // Anything typed while it was going stays.
    if (store.drafts[conversationKey] === text) store.drafts[conversationKey] = ''
  } catch (error) {
    showFailure(error)
  } finally {
    isSending.value = false
    emit('changed')
  }
}

function showFailure(error: unknown): void {
  if (error instanceof MeshApiError && error.status === SIGN_IN_NEEDED_STATUS) {
    // The password was changed since: ask for the new one.
    store.setSignedIn(false)
    return
  }
  const reason = error instanceof MeshApiError ? error.reason : null
  sendError.value = reason ?? 'The message could not be sent.'
}
</script>

<style scoped>
.mesh-composer {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: start;
  gap: 6px 8px;
}

/*
 * Written on a line, like the fields in Settings. One line tall to begin with, growing as it is
 * written in. Its text is set as the messages above it are.
 */
.mesh-composer-text {
  --settings-text-small: 13px;
}

.mesh-composer .mesh-composer-text :deep(textarea) {
  min-height: 40px;
  max-height: 96px;
  padding: 10px 0;
  resize: none;
  font-size: 13px;
  letter-spacing: normal;
  line-height: 1.5;
  field-sizing: content;
}

/* The line thickens in the accent colour instead. */
.mesh-composer .mesh-composer-text :deep(textarea:focus-visible) {
  outline: none !important;
}

.mesh-composer .mesh-composer-text :deep(textarea::placeholder) {
  color: var(--mesh-muted-ink, rgb(255 255 255 / 70%));
  letter-spacing: normal;
}

.mesh-composer-note,
.mesh-composer-error,
.mesh-composer-obstacle {
  margin: 0;
  font-size: 13px;
  line-height: 1.45;
  color: var(--mesh-muted-ink, rgb(255 255 255 / 70%));
}

.mesh-composer-note {
  font-size: 10px;
  letter-spacing: 0.08em;
  font-variant-numeric: tabular-nums;
}

.mesh-composer-error {
  color: var(--mesh-ink, #ffffff);
}

.mesh-composer-note,
.mesh-composer-error {
  grid-column: 1 / -1;
}

.mesh-composer .mesh-composer-send {
  min-height: 40px;
}
</style>
