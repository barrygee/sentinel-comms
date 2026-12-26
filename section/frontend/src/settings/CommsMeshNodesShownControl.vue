<script setup lang="ts">
/**
 * Settings-panel control for how long a repeater, companion or other mesh node stays on the map
 * after it was last heard (`comms.meshNodesShownMinutes`): a number and its unit, as it can be
 * minutes or days. The node is only hidden: the node list keeps it, and it is back on the map as
 * soon as it is heard again.
 */
import { computed, ref, watch } from 'vue'
import BaseTextField from '@sentinel/ui/base/BaseTextField.vue'
import SettingsDropdown from '@sentinel/ui/base/SettingsDropdown.vue'
import * as settingsApi from '@sentinel/shell-api/services/settingsApi'
import { useStagedSetting } from '@sentinel/shell-api/settings/useStagedSetting'
import { isMeshNodesShownMinutes, useCommsStore } from '../stores/comms'

/** The units on offer, longest first, by their length in minutes. */
const UNITS = [
  { value: '1440', label: 'days' },
  { value: '60', label: 'hours' },
  { value: '1', label: 'minutes' },
]

const commsStore = useCommsStore()
const emit = defineEmits<{
  stage: [fn: () => Promise<unknown> | void]
  commit: []
}>()

const { value: savedMinutes, applyChange } = useStagedSetting<number>({
  namespace: 'comms',
  key: 'meshNodesShownMinutes',
  hydrateFromDb: async () => {
    const saved = (await settingsApi.getNamespace('comms'))?.meshNodesShownMinutes
    if (isMeshNodesShownMinutes(saved)) commsStore.setMeshNodesShownMinutes(saved)
  },
  readFromStore: () => commsStore.meshNodesShownMinutes,
  mirrorToStore: commsStore.setMeshNodesShownMinutes,
  stageWrite: (stagedWriter) => emit('stage', stagedWriter),
})

const amountText = ref('')
const unitMinutes = ref('')
const enteredMinutes = computed(() =>
  /^\d+$/.test(amountText.value) ? Number(amountText.value) * Number(unitMinutes.value) : NaN,
)
const isValid = computed(() => isMeshNodesShownMinutes(enteredMinutes.value))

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
  <div class="comms-mesh-nodes-shown">
    <BaseTextField
      :model-value="amountText"
      density="settings"
      class="comms-mesh-nodes-shown-amount"
      aria-label="How long mesh nodes stay on the map"
      :invalid="!isValid"
      inputmode="numeric"
      spellcheck="false"
      autocomplete="off"
      @update:model-value="setAmount"
      @keydown.enter="emit('commit')"
    />
    <SettingsDropdown
      class="comms-mesh-nodes-shown-unit"
      :model-value="unitMinutes"
      :options="UNITS"
      accessible-name="Unit of how long mesh nodes stay on the map"
      @update:model-value="setUnit"
    />
  </div>
</template>

<style scoped>
.comms-mesh-nodes-shown {
  display: flex;
  align-items: center;
  gap: 10px;
}

.comms-mesh-nodes-shown-amount {
  --ba-text-field-width: 60px;
  --ba-text-field-align: center;
}

.comms-mesh-nodes-shown-unit {
  width: 120px;
}
</style>
