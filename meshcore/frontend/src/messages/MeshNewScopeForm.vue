<template>
  <form
    class="mesh-new-scope"
    :class="{ 'mesh-new-scope--inline': fieldLook.layout === 'inline' }"
    @input.capture="lowerCase"
    @submit.prevent="submit"
  >
    <BaseTextField
      ref="nameField"
      v-model="name"
      class="mesh-new-scope-name"
      v-bind="fieldLook"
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
import { useMeshFieldLook } from '../composables/useMeshFormLook'
import MeshLogButton from '../log/MeshLogButton.vue'

const props = defineProps<{
  /** Why the last one could not be added, or ''. */
  error: string
  isSaving: boolean
  /** Caption over field over buttons, where there is little room. */
  stacked?: boolean
  /** Add the scope; true when it was added. */
  add: (name: string) => Promise<boolean>
}>()

const formLook = useMeshFieldLook()
const fieldLook = props.stacked ? { ...formLook, layout: 'stacked' as const } : formLook
const name = ref('')
const nameField = ref<{ focus: () => void } | null>(null)

/** Scopes are lower case, so what is typed is too. Runs before the field reads it. */
function lowerCase(event: Event): void {
  const input = event.target as HTMLInputElement
  const lowered = input.value.toLowerCase()
  // A letter still being composed (an accent, say) is left until it is submitted.
  if (lowered === input.value || (event as InputEvent).isComposing) return
  const { selectionStart, selectionEnd } = input
  input.value = lowered
  // Setting the text moves the cursor to the end.
  input.setSelectionRange(selectionStart, selectionEnd)
}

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

/* The caption on its own line, then the name and its button side by side, then any error. The field's
   own parts are placed on this grid, so the button stays level with the name whatever is under it. */
.mesh-new-scope--inline {
  grid-template-columns: minmax(0, 240px) auto;
  justify-content: start;
  align-items: center;
  gap: 8px 16px;
}

.mesh-new-scope--inline .mesh-new-scope-name {
  display: contents;
}

.mesh-new-scope--inline .mesh-new-scope-name > :deep(*) {
  grid-column: 1 / -1;
}

.mesh-new-scope--inline .mesh-new-scope-name > :deep(input) {
  grid-area: 2 / 1;
}

.mesh-new-scope--inline .mesh-new-scope-actions {
  grid-area: 2 / 2;
}

.mesh-new-scope-actions {
  display: flex;
  gap: 10px;
}
</style>
