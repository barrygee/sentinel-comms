<template>
  <form class="mesh-contact-name" aria-label="Name of this contact" @submit.prevent="save">
    <BaseTextField
      v-model="name"
      v-bind="fieldLook"
      label="Name"
      maxlength="31"
      autocomplete="off"
      spellcheck="false"
      :placeholder="ownName"
      :described-by="noteId"
      :error="changeError"
      error-alert
    />
    <MeshPaneNote :id="noteId">
      Only Sentinel shows this name. Leave it empty to use the one they give themselves.
    </MeshPaneNote>
    <div class="mesh-contact-name-save">
      <MeshLogButton type="submit" :disabled="isSaving || name.trim() === savedName">
        {{ isSaving ? 'Saving…' : 'Save name' }}
      </MeshLogButton>
      <MeshPaneNote role="status">{{ outcome }}</MeshPaneNote>
    </div>
  </form>
</template>

<script setup lang="ts">
/**
 * What the operator calls a contact. It is kept in Sentinel, as the radio goes back to the name in
 * each advert it hears from them.
 */
import { computed, ref, useId, watch } from 'vue'
import BaseTextField from '@sentinel/ui/base/BaseTextField.vue'
import type { MeshApi } from '../api/meshApi'
import { useMeshFieldLook } from '../composables/useMeshFormLook'
import { useRadioChange } from '../composables/useRadioChange'
import MeshLogButton from '../log/MeshLogButton.vue'
import MeshPaneNote from '../radio/MeshPaneNote.vue'
import { useMeshMessagesStore } from '../stores/meshMessagesStore'

const props = defineProps<{
  api: Pick<MeshApi, 'nameContact'>
  publicKey: string
  /** What they call themselves, or the start of their key. */
  ownName: string
}>()
const emit = defineEmits<{
  /** What the store holds is out of date. */
  changed: []
}>()

const store = useMeshMessagesStore()
const fieldLook = useMeshFieldLook()
const noteId = useId()
const savedName = computed(() => store.givenNames[props.publicKey] ?? '')
const name = ref(savedName.value)
const outcome = ref('')
const { isSaving, changeError, change } = useRadioChange()

watch(name, () => {
  outcome.value = ''
})

async function save(): Promise<void> {
  outcome.value = ''
  const newName = name.value.trim()
  const isSaved = await change(
    () => props.api.nameContact(props.publicKey, newName),
    'The name could not be saved.',
  )
  if (!isSaved) return
  outcome.value = 'Saved.'
  emit('changed')
}
</script>

<style scoped>
.mesh-contact-name {
  display: grid;
  gap: 10px;
}

.mesh-contact-name-save {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
}
</style>
