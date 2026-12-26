<template>
  <MeshSourceRow
    :name="name"
    :detail="`Last connected ${new Date(radio.lastConnectedAt).toLocaleString()}`"
    :status="undefined"
    :open="open"
    :is-new="false"
    :edited="false"
    @toggle="open = !open"
    @remove="forget"
  >
    <div class="sdr-devices-accordion mesh-form">
      <MeshRadioLocationSection :radio="radio" :known="known" @changed="emit('changed')" />
    </div>
  </MeshSourceRow>
  <p v-if="changeError" class="mesh-past-radio-error" role="alert">{{ changeError }}</p>
</template>

<script setup lang="ts">
/** A mesh radio used before, with its own settings: they show, and can be changed when it is back. */
import { computed, ref } from 'vue'
import type { MeshRadio, MeshRadios } from '@sentinel/meshcore/api/meshTypes'
import { useRadioChange } from '@sentinel/meshcore/composables/useRadioChange'
import { commsMeshApi } from '../composables/commsMesh'
import MeshRadioLocationSection from './MeshRadioLocationSection.vue'
import MeshSourceRow from './MeshSourceRow.vue'
import '@sentinel/shell-api/settings/styles/deviceList.css'
import './meshForm.css'

const props = defineProps<{ radio: MeshRadio; known: MeshRadios }>()
const emit = defineEmits<{
  /** What is known of the radios is out of date. */
  changed: []
}>()

const open = ref(false)
const { changeError, change } = useRadioChange()
const name = computed(() => props.radio.name || props.radio.publicKey.slice(0, 8))

async function forget(): Promise<void> {
  const isForgotten = await change(
    () => commsMeshApi.forgetRadio(props.radio.publicKey),
    'The radio could not be removed.',
  )
  // Its settings say what is needed first: to sign in, or to turn on Transmit.
  if (!isForgotten && !props.known.signedIn) open.value = true
  emit('changed')
}
</script>

<style scoped>
.mesh-past-radio-error {
  margin: 0;
  font-family: 'Barlow', 'Helvetica Neue', Arial, sans-serif;
  font-size: var(--settings-text-small);
  color: var(--ink);
}
</style>
