<template>
  <div class="mesh-contact-delete">
    <MeshLogButton
      v-if="!isConfirming"
      ref="openButton"
      class="mesh-contact-delete-open"
      @click="ask"
    >
      Delete contact
    </MeshLogButton>
    <div v-else role="group" :aria-labelledby="questionId" class="mesh-contact-delete-question">
      <MeshPaneNote :id="questionId">
        Delete {{ label }}? This takes them off your radio, and deletes your messages with them from
        Sentinel for good. If your radio adds contacts by itself, they come back with their next
        advert.
      </MeshPaneNote>
      <div class="mesh-contact-delete-answers">
        <MeshLogButton :disabled="isSaving" @click="remove">
          {{ isSaving ? 'Deleting…' : 'Delete' }}
        </MeshLogButton>
        <MeshLogButton ref="cancelButton" :disabled="isSaving" @click="cancel">
          Cancel
        </MeshLogButton>
      </div>
    </div>
    <MeshPaneNote v-if="changeError" class="mesh-contact-delete-error" role="alert">
      {{ changeError }}
    </MeshPaneNote>
  </div>
</template>

<script setup lang="ts">
/** Deletes a contact, once the operator has said so twice: their messages can't be brought back. */
import { nextTick, ref, useId, type ComponentPublicInstance } from 'vue'
import type { MeshApi } from '../api/meshApi'
import { useRadioChange } from '../composables/useRadioChange'
import MeshLogButton from '../log/MeshLogButton.vue'
import MeshPaneNote from '../radio/MeshPaneNote.vue'

const props = defineProps<{
  api: Pick<MeshApi, 'deleteContact'>
  /** Their public key, or the start of it when no more is known. */
  peerKey: string
  /** What they are called. */
  label: string
}>()
const emit = defineEmits<{ deleted: [] }>()

const questionId = useId()
const isConfirming = ref(false)
const openButton = ref<ComponentPublicInstance | null>(null)
const cancelButton = ref<ComponentPublicInstance | null>(null)
const { isSaving, changeError, change } = useRadioChange()

/** The button that was pressed goes, so the keyboard moves to its successor: the harmless one. */
async function focusNext(button: typeof openButton): Promise<void> {
  await nextTick()
  ;(button.value!.$el as HTMLElement).focus()
}

function ask(): void {
  changeError.value = ''
  isConfirming.value = true
  void focusNext(cancelButton)
}

function cancel(): void {
  isConfirming.value = false
  void focusNext(openButton)
}

async function remove(): Promise<void> {
  const isDeleted = await change(
    () => props.api.deleteContact(props.peerKey),
    'The contact could not be deleted.',
  )
  if (isDeleted) emit('deleted')
}
</script>

<style scoped>
.mesh-contact-delete,
.mesh-contact-delete-question {
  display: grid;
  gap: 12px;
}

.mesh-contact-delete-open {
  justify-self: start;
}

.mesh-contact-delete-answers {
  display: flex;
  gap: 8px;
}

.mesh-contact-delete-error {
  color: var(--sev-error);
}
</style>
