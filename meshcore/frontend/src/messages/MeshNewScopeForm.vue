<template>
  <form class="mesh-new-scope" @submit.prevent="submit">
    <BaseTextField
      ref="nameField"
      v-model="name"
      class="mesh-new-scope-name"
      label="New scope"
      placeholder="e.g. northeast"
      maxlength="31"
      autocomplete="off"
      autocapitalize="none"
      spellcheck="false"
      :error="error"
      error-alert
    />
    <div class="mesh-new-scope-actions">
      <MeshLogButton type="submit" :disabled="isSaving || name.trim() === ''">Add</MeshLogButton>
      <slot name="actions" />
    </div>
  </form>
</template>

<script setup lang="ts">
/** Asks for the name of a scope to add. */
import { ref } from 'vue'
import BaseTextField from '@sentinel/ui/base/BaseTextField.vue'
import MeshLogButton from '../log/MeshLogButton.vue'

const props = defineProps<{
  /** Why the last one could not be added, or ''. */
  error: string
  isSaving: boolean
  /** Add the scope; true when it was added. */
  add: (name: string) => Promise<boolean>
}>()

const name = ref('')
const nameField = ref<{ focus: () => void } | null>(null)

async function submit(): Promise<void> {
  if (props.isSaving || name.value.trim() === '') return
  if (await props.add(name.value.trim().toLowerCase())) name.value = ''
}

defineExpose({ focus: () => nameField.value?.focus() })
</script>

<style scoped>
.mesh-new-scope {
  display: grid;
  gap: 12px;
}

/* It is saved in lower case, so it is shown so while it is typed. */
.mesh-new-scope-name :deep(input:not(:placeholder-shown)) {
  text-transform: lowercase;
}

.mesh-new-scope-actions {
  display: flex;
  gap: 10px;
}
</style>
