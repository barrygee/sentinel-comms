<script setup lang="ts">
/**
 * A length of time from 1 minute to 14 days, for the MESHCORE settings that need minutes at one end and
 * days at the other: a number and its unit, saved in the COMMS setting `settingKey` as minutes.
 */
import { computed, ref, watch } from 'vue'
import BaseTextField from '@sentinel/ui/base/BaseTextField.vue'
import SettingsDropdown from '@sentinel/ui/base/SettingsDropdown.vue'
import * as settingsApi from '@sentinel/shell-api/services/settingsApi'
import { useStagedSetting } from '@sentinel/shell-api/settings/useStagedSetting'
import { isMeshPeriodMinutes } from '../stores/comms'

/** The units on offer, longest first, by their length in minutes. */
const UNITS = [
  { value: '1440', label: 'days' },
  { value: '60', label: 'hours' },
  { value: '1', label: 'minutes' },
]

const props = defineProps<{
  settingKey: string
  /** What the time is, for a screen reader. */
  accessibleName: string
  /** The store's copy of the setting. */
  storedMinutes: number
  mirrorToStore: (minutes: number) => void
}>()
const emit = defineEmits<{
  stage: [fn: () => Promise<unknown> | void]
  commit: []
}>()

const { value: savedMinutes, applyChange } = useStagedSetting<number>({
  namespace: 'comms',
  key: props.settingKey,
  hydrateFromDb: async () => {
    const saved = (await settingsApi.getNamespace('comms'))?.[props.settingKey]
    if (isMeshPeriodMinutes(saved)) props.mirrorToStore(saved)
  },
  readFromStore: () => props.storedMinutes,
  mirrorToStore: (minutes) => props.mirrorToStore(minutes),
  stageWrite: (stagedWriter) => emit('stage', stagedWriter),
})

const amountText = ref('')
const unitMinutes = ref('')
const enteredMinutes = computed(() =>
  /^\d+$/.test(amountText.value) ? Number(amountText.value) * Number(unitMinutes.value) : NaN,
)
const isValid = computed(() => isMeshPeriodMinutes(enteredMinutes.value))

// In the longest unit that gives a whole number, but never rewriting what is being typed:
// 60 minutes stays that, not 1 hour.
watch(
  savedMinutes,
  (minutes) => {
    if (minutes === enteredMinutes.value) return
    const unit = UNITS.find(({ value }) => minutes % Number(value) === 0)!.value
    unitMinutes.value = unit
    amountText.value = String(minutes / Number(unit))
  },
  { immediate: true },
)

function applyEntered(): void {
  if (isValid.value) applyChange(enteredMinutes.value)
}

function setAmount(text: string): void {
  amountText.value = text
  applyEntered()
}

function setUnit(unit: string): void {
  unitMinutes.value = unit
  applyEntered()
}
</script>

<template>
  <div class="mesh-period">
    <BaseTextField
      :model-value="amountText"
      density="settings"
      class="mesh-period-amount"
      :aria-label="accessibleName"
      :invalid="!isValid"
      inputmode="numeric"
      spellcheck="false"
      autocomplete="off"
      @update:model-value="setAmount"
      @keydown.enter="emit('commit')"
    />
    <SettingsDropdown
      class="mesh-period-unit"
      :model-value="unitMinutes"
      :options="UNITS"
      :accessible-name="`Unit of ${accessibleName.charAt(0).toLowerCase()}${accessibleName.slice(1)}`"
      @update:model-value="setUnit"
    />
  </div>
</template>

<style scoped>
.mesh-period {
  display: flex;
  align-items: center;
  gap: 10px;
}

.mesh-period-amount {
  --ba-text-field-width: 60px;
  --ba-text-field-align: center;
}

.mesh-period-unit {
  width: 120px;
}
</style>
