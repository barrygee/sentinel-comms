<template>
  <div class="mesh-radio-location-section">
    <p v-if="note" class="mesh-radio-location-obstacle" role="status">{{ note }}</p>
    <MeshSendingSignIn
      v-else-if="known && !known.signedIn"
      class="comms-mesh-theme mesh-radio-location-sign-in"
      :api="commsMeshApi"
      @signed-in="emit('changed')"
    />
    <MeshRadioLocation
      v-if="radio && known"
      :radio="radio"
      :may-change="known.signedIn"
      @changed="emit('changed')"
    />
  </div>
</template>

<script setup lang="ts">
/** The location in one radio's settings, and what has to be done before it can be changed. */
import { computed } from 'vue'
import type { MeshRadio, MeshRadios } from '@sentinel/meshcore/api/meshTypes'
import MeshSendingSignIn from '@sentinel/meshcore/messages/MeshSendingSignIn.vue'
import { commsMeshApi } from '../composables/commsMesh'
import MeshRadioLocation from './MeshRadioLocation.vue'
import '../commsMeshTheme.css'

const props = defineProps<{
  /** The radio, or null before it has first connected. */
  radio: MeshRadio | null
  /** What is known of every radio, or null before the first read. */
  known: MeshRadios | null
}>()
const emit = defineEmits<{
  /** What is known of the radios is out of date. */
  changed: []
}>()

const note = computed(() => {
  if (!props.radio) return 'Its latitude and longitude can be set here once it has connected.'
  return props.known?.loginSet ? '' : 'Turn on Transmit below to change the radio’s location.'
})
</script>

<style scoped>
.mesh-radio-location-section {
  display: grid;
  gap: 16px;
}

.mesh-radio-location-obstacle {
  margin: 0;
  font-family: 'Barlow', 'Helvetica Neue', Arial, sans-serif;
  font-size: var(--settings-text-small);
  color: var(--ink);
}

.mesh-radio-location-section > .mesh-radio-location-sign-in {
  max-width: 420px;
  padding: 0;
}
</style>
