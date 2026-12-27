<template>
  <MeshLogButton v-if="isFolded" class="mesh-sending-sign-in-opener" @click="askFor">
    Sign in to send
  </MeshLogButton>
  <form
    class="mesh-sending-sign-in"
    :class="{ 'mesh-sending-sign-in--in-panel': inPanel, 'mesh-sending-sign-in--folded': isFolded }"
    @submit.prevent="signIn"
  >
    <p :id="noteId" class="mesh-sending-sign-in-note">
      Sign in to send from this browser. You’re asked only once.
    </p>
    <BaseTextField
      ref="usernameField"
      v-model="username"
      v-bind="fieldLook"
      label="Username"
      maxlength="32"
      autocomplete="username"
      autocapitalize="none"
      spellcheck="false"
      :described-by="noteId"
    />
    <BaseTextField
      ref="passwordField"
      v-model="password"
      v-bind="fieldLook"
      label="Password"
      input-type="password"
      maxlength="128"
      autocomplete="current-password"
      :error="signInError"
      error-alert
    />
    <MeshLogButton type="submit" class="mesh-sending-sign-in-button" :disabled="!canSignIn">
      {{ isChecking ? 'Checking…' : 'Sign in' }}
    </MeshLogButton>
  </form>
</template>

<script setup lang="ts">
/**
 * Asks for the sending username and password, which let this browser send from
 * then on. In a narrow panel the fields wait behind a button, so that the
 * messages keep the room.
 */
import { computed, nextTick, ref, useId } from 'vue'
import BaseTextField from '@sentinel/ui/base/BaseTextField.vue'
import { MeshApiError, type MeshApi } from '../api/meshApi'
import { useMeshFieldLook } from '../composables/useMeshFormLook'
import MeshLogButton from '../log/MeshLogButton.vue'

const props = defineProps<{
  api: Pick<MeshApi, 'signInToSend'>
  /** Whether it is in the mesh's panel, where room is short, rather than on a page. */
  inPanel?: boolean
}>()
const emit = defineEmits<{
  /** The username and password were right. */
  signedIn: []
}>()

const noteId = useId()
const fieldLook = useMeshFieldLook()
const username = ref('')
const password = ref('')
const signInError = ref('')
const isChecking = ref(false)
const usernameField = ref<{ focus: () => void } | null>(null)
const passwordField = ref<{ focus: () => void } | null>(null)
/** Whether the button for the fields has been pressed. A wide panel shows them without it. */
const isAskedFor = ref(false)
const isFolded = computed(() => props.inPanel && !isAskedFor.value)

async function askFor(): Promise<void> {
  isAskedFor.value = true
  await nextTick()
  usernameField.value?.focus()
}

const canSignIn = computed(
  () => !isChecking.value && username.value.trim() !== '' && password.value !== '',
)

async function signIn(): Promise<void> {
  if (!canSignIn.value) return
  isChecking.value = true
  signInError.value = ''
  try {
    await props.api.signInToSend(username.value, password.value)
    emit('signedIn')
  } catch (error) {
    const reason = error instanceof MeshApiError ? error.reason : null
    signInError.value = reason ?? 'Sentinel could not check them.'
    password.value = ''
    await nextTick()
    passwordField.value?.focus()
  } finally {
    isChecking.value = false
  }
}
</script>

<style scoped>
.mesh-sending-sign-in {
  display: grid;
  gap: 12px;
}

.mesh-sending-sign-in--in-panel {
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-items: start;
  gap: 10px 12px;
}

.mesh-sending-sign-in--folded {
  display: none;
}

.mesh-sending-sign-in-note {
  grid-column: 1 / -1;
  margin: 0;
  font-size: 13px;
  line-height: 1.45;
  color: var(--mesh-muted-ink, rgb(255 255 255 / 70%));
}

.mesh-sending-sign-in-button {
  justify-self: start;
}

/* On one line where there is room, which leaves more of the messages in sight. */
@container mesh-panel (min-width: 560px) {
  .mesh-sending-sign-in-opener.mesh-sending-sign-in-opener {
    display: none;
  }

  .mesh-sending-sign-in--in-panel {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr)) auto;
    align-items: end;
  }

  .mesh-sending-sign-in .mesh-sending-sign-in-button {
    min-height: 36px;
  }
}
</style>
