<template>
  <MeshDetailSection :heading="isWhole ? 'Public key' : 'Start of public key'">
    <code ref="keyText" class="mesh-contact-key">{{ publicKey }}</code>
    <div class="mesh-contact-key-copy">
      <MeshLogButton @click="copy">Copy key</MeshLogButton>
      <MeshPaneNote role="status">{{ outcome }}</MeshPaneNote>
    </div>
  </MeshDetailSection>
</template>

<script setup lang="ts">
/** A contact's public key, whole, to copy or compare. */
import { computed, ref } from 'vue'
import { copyElementText } from '../copyElementText'
import MeshDetailSection from '../log/MeshDetailSection.vue'
import MeshLogButton from '../log/MeshLogButton.vue'
import MeshPaneNote from '../radio/MeshPaneNote.vue'
import { isWholeKey } from './conversations'

const props = defineProps<{
  /** Their public key, or the start of it when no more is known. */
  publicKey: string
}>()
const isWhole = computed(() => isWholeKey(props.publicKey))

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
.mesh-contact-key {
  font-family: inherit;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  line-height: 20px;
  letter-spacing: 0.04em;
  color: var(--mesh-muted-ink, rgb(255 255 255 / 70%));
  overflow-wrap: anywhere;
}

.mesh-contact-key-copy {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
}
</style>
