<template>
  <form :aria-label="`Name of ${shownName}`" class="mesh-radio-name" @submit.prevent="save">
    <MeshRadioValueRow>
      <BaseTextField
        v-model="nameText"
        density="settings"
        layout="inline"
        label="Name"
        placeholder="e.g. Base"
        autocomplete="off"
        spellcheck="false"
        hint="Other people on the mesh see this name"
        :disabled="!canEdit"
        :error="nameError"
      />
      <template #actions>
        <BaseButton type="submit" variant="ghost" :disabled="!canSave"
          >SAVE NAME TO RADIO</BaseButton
        >
      </template>
    </MeshRadioValueRow>
    <p v-if="changeError" class="mesh-radio-name-note" role="alert">{{ changeError }}</p>
    <p class="mesh-radio-name-note" role="status">{{ outcome }}</p>
  </form>
</template>

<script setup lang="ts">
/**
 * What the connected mesh radio is called. The radio keeps its own name, so it is saved at once
 * rather than with APPLY CHANGES: the radio may have gone by then.
 */
import { computed, ref, watch } from 'vue'
import BaseButton from '@sentinel/ui/base/BaseButton.vue'
import BaseTextField from '@sentinel/ui/base/BaseTextField.vue'
import type { MeshRadio } from '@sentinel/meshcore/api/meshTypes'
import { useRadioChange } from '@sentinel/meshcore/composables/useRadioChange'
import { commsMeshApi } from '../composables/commsMesh'
import MeshRadioValueRow from './MeshRadioValueRow.vue'

/** What the firmware has room for. */
const MAX_NAME_BYTES = 31
const props = defineProps<{
  radio: MeshRadio
  /** Whether this browser has signed in to change radios. */
  mayChange: boolean
}>()
const emit = defineEmits<{
  /** What is known of the radios is out of date. */
  changed: []
  /** The radio is now called this. */
  renamed: [name: string]
}>()

const nameText = ref('')
const outcome = ref('')
const { isSaving, changeError, change } = useRadioChange()

const shownName = computed(() => props.radio.name || props.radio.publicKey.slice(0, 8))
const canEdit = computed(() => props.mayChange && !isSaving.value)
const entered = computed(() => nameText.value.trim())
const nameError = computed(() =>
  new TextEncoder().encode(entered.value).length > MAX_NAME_BYTES
    ? `Use at most ${MAX_NAME_BYTES} characters. Accents and emoji count as more than one.`
    : '',
)
const canSave = computed(
  () =>
    canEdit.value &&
    entered.value !== '' &&
    entered.value !== props.radio.name &&
    nameError.value === '',
)

// Only when the radio's own name changes: the regular reads must leave what is being typed.
watch(
  () => props.radio.name,
  (radioName) => {
    nameText.value = radioName
  },
  { immediate: true },
)

async function save(): Promise<void> {
  if (!canSave.value) return
  const newName = entered.value
  outcome.value = ''
  const isChanged = await change(
    () => commsMeshApi.setRadioName(props.radio.publicKey, newName),
    'The name could not be saved.',
  )
  if (isChanged) {
    outcome.value = 'Saved on the radio.'
    emit('renamed', newName)
  }
  // Also when it failed: the radio may have gone, or this browser been signed out.
  emit('changed')
}
</script>

<style scoped>
.mesh-radio-name {
  display: grid;
  /* As between the rows of the form it is in (meshForm.css). */
  gap: 32px;
}

.mesh-radio-name-note {
  margin: 0;
  font-family: 'Barlow', 'Helvetica Neue', Arial, sans-serif;
  font-size: var(--settings-text-small);
  color: var(--ink);
}

.mesh-radio-name-note:empty {
  display: none;
}
</style>
