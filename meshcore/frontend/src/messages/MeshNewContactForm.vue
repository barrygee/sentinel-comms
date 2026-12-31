<template>
  <form class="mesh-new-contact" aria-label="Add a contact" @submit.prevent="submit">
    <BaseTextField
      ref="keyField"
      v-model="typedKey"
      v-bind="fieldLook"
      label="Public key"
      placeholder="64 characters, 0–9 and a–f"
      autocomplete="off"
      autocapitalize="none"
      spellcheck="false"
      :error="keyError"
      error-alert
    />
    <BaseTextField
      v-model="name"
      v-bind="fieldLook"
      label="Name (optional)"
      maxlength="31"
      autocomplete="off"
      spellcheck="false"
      :error="saveError"
      error-alert
    />
    <div class="mesh-new-contact-actions">
      <MeshLogButton type="submit" :disabled="isSaving || typedKey.trim() === ''">
        {{ isSaving ? 'Adding…' : 'Add' }}
      </MeshLogButton>
      <MeshLogButton @click="emit('cancel')">Cancel</MeshLogButton>
    </div>
  </form>
</template>

<script setup lang="ts">
/**
 * Asks for the public key of someone to add to the radio's contacts, for those whose advert hasn't
 * been heard. Their name is only until their own advert gives it.
 */
import { ref, watch } from 'vue'
import BaseTextField from '@sentinel/ui/base/BaseTextField.vue'
import { MeshApiError, SIGN_IN_NEEDED_STATUS, type MeshApi } from '../api/meshApi'
import { useMeshFieldLook } from '../composables/useMeshFormLook'
import MeshLogButton from '../log/MeshLogButton.vue'
import { useMeshMessagesStore } from '../stores/meshMessagesStore'

const PUBLIC_KEY = /^[0-9a-f]{64}$/

const props = defineProps<{ api: Pick<MeshApi, 'addContact'> }>()
const emit = defineEmits<{
  /** The radio has the contact with this public key. */
  added: [publicKey: string]
  cancel: []
}>()

const store = useMeshMessagesStore()
const fieldLook = useMeshFieldLook()
const typedKey = ref('')
const name = ref('')
const keyError = ref('')
const saveError = ref('')
const isSaving = ref(false)
const keyField = ref<{ focus: () => void } | null>(null)

watch(typedKey, () => {
  keyError.value = ''
})

async function submit(): Promise<void> {
  if (isSaving.value) return
  // Keys are copied from elsewhere, in capitals or broken over lines.
  const publicKey = typedKey.value.replace(/\s/g, '').toLowerCase()
  if (!PUBLIC_KEY.test(publicKey)) {
    keyError.value = 'A public key is 64 characters, 0–9 and a–f.'
    keyField.value?.focus()
    return
  }
  isSaving.value = true
  saveError.value = ''
  try {
    await props.api.addContact(publicKey, name.value.trim())
    emit('added', publicKey)
  } catch (error) {
    const isSignedOut = error instanceof MeshApiError && error.status === SIGN_IN_NEEDED_STATUS
    // The password was changed since: the sign-in takes this form's place.
    if (isSignedOut) store.setSignedIn(false)
    const reason = error instanceof MeshApiError ? error.reason : null
    saveError.value = reason ?? 'The contact could not be added.'
  } finally {
    isSaving.value = false
  }
}

defineExpose({ focus: (): void => keyField.value?.focus() })
</script>

<style scoped>
.mesh-new-contact {
  display: grid;
  gap: 16px;
}

.mesh-new-contact-actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}
</style>
