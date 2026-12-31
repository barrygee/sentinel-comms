<template>
  <div class="sdr-devices-wrap">
    <div class="sdr-devices-list">
      <MeshSourceRow
        v-if="companion"
        :name="meshCompanionPlace(companion) || 'New radio'"
        :status="companionStatus"
        :open="open"
        :is-new="saved === null"
        :edited="hasEdits"
        @toggle="open = !open"
        @remove="remove"
      >
        <MeshCompanionForm
          :companion="companion"
          :saved="saved"
          :pin="typedPin"
          :pin-set="companionStatus?.passwordSet ?? false"
          :pin-entry="status?.bluetoothPinEntry ?? 'sentinel'"
          :errors="errors"
          :scan-for-radios="commsMeshApi.scanForRadios"
          @change="update"
          @pin="setPin"
          @cancel="revert"
        >
          <MeshRadioCondition
            v-if="companionStatus?.condition"
            :condition="companionStatus.condition"
          />
          <MeshRadioOwnSettings
            :radio="companionRadio"
            :known="known"
            @changed="readRadios"
            @renamed="noteRadioName"
          />
        </MeshCompanionForm>
      </MeshSourceRow>
      <p v-else-if="saved" class="sdr-devices-note">Radio removed — APPLY TO SAVE</p>
      <p v-else class="sdr-devices-empty">No companion radio yet.</p>
      <MeshPastRadioRow
        v-for="radio in pastRadios"
        :key="radio.publicKey"
        :radio="radio"
        :known="known!"
        @changed="readRadios"
      />
    </div>
    <p v-if="saveError" class="mesh-companion-save-error" role="alert">{{ saveError }}</p>
    <BaseButton v-if="!companion" variant="ghost" class="sdr-devices-add-btn" @click="add"
      >+ ADD A COMPANION RADIO</BaseButton
    >
  </div>
</template>

<script setup lang="ts">
/**
 * Settings › COMMS › MESHCORE › Companion Radio — the operator's own MeshCore radio,
 * over Bluetooth, USB or the network, with its connection's state. There is at
 * most one in use. Every change waits for APPLY CHANGES (`useMeshCompanionEdits`), but for the
 * radio's name and location, which the radio keeps itself. Radios used before are listed with theirs.
 */
import { computed } from 'vue'
import BaseButton from '@sentinel/ui/base/BaseButton.vue'
import { useSettingsStore } from '@sentinel/shell-api/stores/settings'
import { useMeshRadios } from '@sentinel/meshcore/composables/useMeshRadios'
import { useMeshStatus } from '@sentinel/meshcore/composables/useMeshStatus'
import { COMPANION_SOURCE_ID } from '@sentinel/meshcore/api/meshTypes'
import MeshCompanionForm from './MeshCompanionForm.vue'
import MeshPastRadioRow from './MeshPastRadioRow.vue'
import MeshRadioCondition from './MeshRadioCondition.vue'
import MeshRadioOwnSettings from './MeshRadioOwnSettings.vue'
import MeshSourceRow from './MeshSourceRow.vue'
import { commsMeshApi } from '../composables/commsMesh'
import { useMeshCompanionEdits } from '../composables/useMeshCompanionEdits'
import { knownCompanionRadio, meshCompanionPlace } from '../constants/meshCompanion'
import { MESH_SETTINGS_STATUS_POLL_MS } from '../constants/meshSettings'
import '@sentinel/shell-api/settings/styles/deviceList.css'

const emit = defineEmits<{ stage: [apply: () => Promise<void>] }>()

const settingsStore = useSettingsStore()
const { status } = useMeshStatus(
  commsMeshApi,
  computed(() => settingsStore.open),
  MESH_SETTINGS_STATUS_POLL_MS,
)
const companionStatus = computed(() =>
  status.value?.sources.find((source) => source.id === COMPANION_SOURCE_ID),
)

const {
  companion,
  saved,
  typedPin,
  open,
  errors,
  saveError,
  hasEdits,
  add,
  update,
  setPin,
  revert,
  remove,
  noteRadioName,
} = useMeshCompanionEdits({
  stage: (apply) => emit('stage', apply),
  savePin: commsMeshApi.saveRadioPin,
})

const { known, read: readRadios } = useMeshRadios(
  commsMeshApi,
  computed(() => settingsStore.open),
  MESH_SETTINGS_STATUS_POLL_MS,
)
/** The known radio that the saved companion is, as far as can be told while it is away. */
const companionRadio = computed(() =>
  saved.value ? knownCompanionRadio(saved.value, known.value?.radios ?? []) : null,
)
const pastRadios = computed(() =>
  (known.value?.radios ?? []).filter((radio) => radio !== companionRadio.value),
)
</script>

<style scoped>
.mesh-companion-save-error {
  margin: 0 0 12px;
  font-family: 'Barlow', 'Helvetica Neue', Arial, sans-serif;
  font-size: var(--settings-text-body);
  /* Full ink, not red: see MeshSourceStatusLine. */
  color: var(--ink);
}
</style>
