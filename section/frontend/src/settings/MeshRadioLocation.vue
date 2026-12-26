<template>
  <form :aria-label="`Location of ${name}`" class="mesh-radio-location" @submit.prevent="save">
    <BaseTextField
      v-model="latitudeText"
      v-bind="COORDINATE_FIELD"
      label="Latitude"
      placeholder="e.g. 54.9783"
      :disabled="!canEdit"
      :error="latitudeError"
    />
    <BaseTextField
      v-model="longitudeText"
      v-bind="COORDINATE_FIELD"
      label="Longitude"
      placeholder="e.g. -1.6178"
      :disabled="!canEdit"
      :error="longitudeError"
    />
    <p class="mesh-radio-location-note">{{ stateText }}</p>
    <p v-if="changeError" class="mesh-radio-location-note" role="alert">{{ changeError }}</p>
    <div class="mesh-radio-location-actions">
      <BaseButton type="submit" variant="ghost" :disabled="!canSave">SAVE TO RADIO</BaseButton>
      <BaseButton v-if="radio.location" variant="ghost" :disabled="!canEdit" @click="remove">
        REMOVE LOCATION
      </BaseButton>
    </div>
    <p class="mesh-radio-location-note" role="status">{{ outcome }}</p>
  </form>
</template>

<script setup lang="ts">
/**
 * Where one mesh radio is. The radio keeps its own location, so it can be changed only while that
 * radio is connected, and is saved at once rather than with APPLY CHANGES: it may have gone by then.
 */
import { computed, ref, watch } from 'vue'
import BaseButton from '@sentinel/ui/base/BaseButton.vue'
import BaseTextField from '@sentinel/ui/base/BaseTextField.vue'
import type { MeshPosition, MeshRadio } from '@sentinel/meshcore/api/meshTypes'
import { useRadioChange } from '@sentinel/meshcore/composables/useRadioChange'
import { coordinateText, parseCoordinate } from '@sentinel/meshcore/radio/radioLocation'
import { commsMeshApi } from '../composables/commsMesh'

const MAX_LATITUDE = 90
const MAX_LONGITUDE = 180
const COORDINATE_FIELD = {
  density: 'settings',
  layout: 'inline',
  // Not "decimal": an iPhone's decimal keyboard has no minus sign.
  inputmode: 'text',
  autocomplete: 'off',
} as const
const props = defineProps<{
  radio: MeshRadio
  /** Whether this browser has signed in to change radios. */
  mayChange: boolean
}>()
const emit = defineEmits<{
  /** What is known of the radios is out of date. */
  changed: []
}>()

const latitudeText = ref('')
const longitudeText = ref('')
const outcome = ref('')
const { isSaving, changeError, change } = useRadioChange()

const name = computed(() => props.radio.name || props.radio.publicKey.slice(0, 8))
const stateText = computed(() => {
  if (!props.radio.connected) return 'The radio keeps its location, so connect it to change this.'
  return props.radio.sharesLocation
    ? 'The radio tells others its location.'
    : 'The radio doesn’t tell others its location.'
})
const canEdit = computed(() => props.radio.connected && props.mayChange && !isSaving.value)
const latitude = computed(() => parseCoordinate(latitudeText.value, MAX_LATITUDE))
const longitude = computed(() => parseCoordinate(longitudeText.value, MAX_LONGITUDE))
const latitudeError = computed(() =>
  latitudeText.value.trim() !== '' && latitude.value === null
    ? 'Enter a number from -90 to 90.'
    : '',
)
const longitudeError = computed(() =>
  longitudeText.value.trim() !== '' && longitude.value === null
    ? 'Enter a number from -180 to 180.'
    : '',
)
/** What SAVE would store, or null while it can't be. */
const entered = computed<MeshPosition | null>(() =>
  latitude.value !== null && longitude.value !== null
    ? { latitude: latitude.value, longitude: longitude.value }
    : null,
)
const canSave = computed(() => canEdit.value && entered.value !== null)

// Only when the radio's own location changes: the regular reads must leave what is being typed.
watch(
  [() => props.radio.location?.latitude, () => props.radio.location?.longitude],
  ([radioLatitude, radioLongitude]) => {
    latitudeText.value = radioLatitude === undefined ? '' : coordinateText(radioLatitude)
    longitudeText.value = radioLongitude === undefined ? '' : coordinateText(radioLongitude)
  },
  { immediate: true },
)

watch(
  () => props.radio.connected,
  () => {
    outcome.value = ''
  },
)

async function changeLocation(location: MeshPosition | null): Promise<void> {
  outcome.value = ''
  const isChanged = await change(
    () => commsMeshApi.setRadioLocation(props.radio.publicKey, location),
    'The location could not be saved.',
  )
  if (isChanged) outcome.value = location ? 'Saved on the radio.' : 'Removed from the radio.'
  // Also when it failed: the radio may have gone, or this browser been signed out.
  emit('changed')
}

async function save(): Promise<void> {
  if (canSave.value) await changeLocation(entered.value)
}

const remove = (): Promise<void> => changeLocation(null)
</script>

<style scoped>
.mesh-radio-location {
  display: grid;
  gap: 12px;
}

.mesh-radio-location-note {
  margin: 0;
  font-family: 'Barlow', 'Helvetica Neue', Arial, sans-serif;
  font-size: var(--settings-text-small);
  color: var(--ink);
}

.mesh-radio-location-note:empty {
  display: none;
}

.mesh-radio-location-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}
</style>
