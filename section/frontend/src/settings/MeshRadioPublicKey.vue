<template>
  <div class="mesh-radio-public-key">
    <MeshRadioValueRow>
      <BaseFormField
        v-slot="{ labelId }"
        label="Public key"
        label-kind="group"
        density="settings"
        layout="inline"
        hint="Give this to people so they can add your radio as a contact"
      >
        <code
          ref="keyText"
          :aria-labelledby="labelId"
          role="group"
          class="mesh-radio-public-key-text"
          >{{ radio.publicKey }}</code
        >
      </BaseFormField>
      <template #actions>
        <BaseButton variant="ghost" @click="copy">COPY PUBLIC KEY</BaseButton>
      </template>
    </MeshRadioValueRow>
    <p class="mesh-radio-public-key-note" role="status">{{ outcome }}</p>
  </div>
</template>

<script setup lang="ts">
/** A mesh radio's public key, to give to someone who wants to add it. It is no secret: the radio's adverts carry it. */
import { ref } from 'vue'
import BaseButton from '@sentinel/ui/base/BaseButton.vue'
import BaseFormField from '@sentinel/ui/base/BaseFormField.vue'
import type { MeshRadio } from '@sentinel/meshcore/api/meshTypes'
import { copyElementText } from '@sentinel/meshcore/copyElementText'
import MeshRadioValueRow from './MeshRadioValueRow.vue'

defineProps<{ radio: MeshRadio }>()

const keyText = ref<HTMLElement | null>(null)
const outcome = ref('')

async function copy(): Promise<void> {
  outcome.value = ''
  outcome.value = (await copyElementText(keyText.value!))
    ? 'Copied.'
    : 'It could not be copied. It is selected, so copy it from there.'
}
</script>

<style scoped>
.mesh-radio-public-key {
  display: grid;
  /* As between the rows of the form it is in (meshForm.css). */
  gap: 32px;
}

.mesh-radio-public-key-text {
  font-family: inherit;
  font-size: var(--settings-text-value);
  line-height: 1.5;
  color: var(--ink);
  overflow-wrap: anywhere;
  user-select: all;
}

.mesh-radio-public-key-note {
  margin: 0;
  font-family: 'Barlow', 'Helvetica Neue', Arial, sans-serif;
  font-size: var(--settings-text-small);
  color: var(--ink);
}

.mesh-radio-public-key-note:empty {
  display: none;
}
</style>
