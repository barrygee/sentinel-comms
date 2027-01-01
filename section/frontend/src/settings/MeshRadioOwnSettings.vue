<template>
  <div class="mesh-radio-own-settings">
    <MeshRadioPublicKey v-if="radio" :radio="radio" />
    <p v-if="note" class="mesh-radio-own-obstacle" role="status">{{ note }}</p>
    <MeshSendingSignIn
      v-else-if="known && !known.signedIn"
      class="comms-mesh-theme mesh-radio-own-sign-in"
      :api="commsMeshApi"
      @signed-in="emit('changed')"
    />
    <MeshRadioName
      v-if="radio?.connected && known"
      :radio="radio"
      :may-change="known.signedIn"
      @changed="emit('changed')"
      @renamed="emit('renamed', $event)"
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
/**
 * What one radio keeps itself: its public key to give out, and its name and location, with what has
 * to be done before those can be changed.
 */
import { computed } from 'vue'
import type { MeshRadio, MeshRadios } from '@sentinel/meshcore/api/meshTypes'
import MeshSendingSignIn from '@sentinel/meshcore/messages/MeshSendingSignIn.vue'
import { commsMeshApi } from '../composables/commsMesh'
import MeshRadioLocation from './MeshRadioLocation.vue'
import MeshRadioName from './MeshRadioName.vue'
import MeshRadioPublicKey from './MeshRadioPublicKey.vue'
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
  /** The radio is now called this. */
  renamed: [name: string]
}>()

const note = computed(() => {
  if (!props.radio)
    return 'Its public key shows here, and its name and location can be set, once it has connected.'
  return props.known?.loginSet
    ? ''
    : 'Turn on Transmit below to change the radio’s name or location.'
})
</script>

<style scoped>
.mesh-radio-own-settings {
  display: grid;
  gap: 32px;
}

.mesh-radio-own-obstacle {
  margin: 0;
  font-family: 'Barlow', 'Helvetica Neue', Arial, sans-serif;
  font-size: var(--settings-text-small);
  color: var(--ink);
}

.mesh-radio-own-settings > .mesh-radio-own-sign-in {
  max-width: 420px;
  padding: 0;
}
</style>
