<template>
  <div ref="pane" class="mesh-radio-pane" role="group" :aria-label="label" tabindex="-1">
    <p v-if="obstacle" class="mesh-radio-pane-obstacle" role="status">{{ obstacle }}</p>
    <MeshSendingSignIn v-else-if="!store.sending?.signedIn" :api="api" @signed-in="signedIn" />
    <div v-else class="mesh-radio-pane-content">
      <slot :read="read" />
    </div>
  </div>
</template>

<script setup lang="ts">
/** A group of the companion radio's settings, for a browser that has signed in to transmit. */
import { computed, nextTick, ref } from 'vue'
import type { MeshApi } from '../api/meshApi'
import { provideSettingsLook } from '../composables/useMeshFormLook'
import { useMeshMessages } from '../composables/useMeshMessages'
import MeshSendingSignIn from '../messages/MeshSendingSignIn.vue'
import { useMeshMessagesStore } from '../stores/meshMessagesStore'

const props = defineProps<{
  api: Pick<MeshApi, 'listMessages' | 'getSending' | 'signInToSend'>
  /** What the group is, for assistive technology: its heading is the host's. */
  label: string
}>()

// A host shows these panes on its settings page.
provideSettingsLook()

const store = useMeshMessagesStore()
const { read } = useMeshMessages(props.api)
const pane = ref<HTMLElement | null>(null)

/** Why nothing can be changed here, or '' when it can. */
const obstacle = computed(() => {
  if (store.sending === null) {
    return store.readState === 'failed'
      ? 'The radio’s settings can’t be read.'
      : 'Reading the radio’s settings…'
  }
  return store.sending.loginSet
    ? ''
    : 'Transmit is off. Set its username and password to turn it on.'
})

async function signedIn(): Promise<void> {
  store.setSignedIn(true)
  // A read already on its way would still ask to sign in; this one replaces it.
  void read()
  // The sign-in fields are gone, and the keyboard would go with them.
  await nextTick()
  pane.value?.focus()
}
</script>

<style scoped>
.mesh-radio-pane {
  color: var(--mesh-ink, #ffffff);
}

/* It takes the focus only when the fields that had it are gone. */
.mesh-radio-pane:focus {
  /* The app-wide ring is !important. */
  outline: none !important;
}

.mesh-radio-pane-obstacle {
  margin: 0;
  font-size: 13px;
  line-height: 1.45;
  color: var(--mesh-muted-ink, rgb(255 255 255 / 70%));
}

.mesh-radio-pane-content {
  display: grid;
  gap: 20px;
}
</style>
