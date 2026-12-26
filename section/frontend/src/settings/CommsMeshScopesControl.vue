<template>
  <!-- Only while Settings is open: it reads the radio's settings for as long as it is there. -->
  <MeshScopes
    v-if="settingsStore.open"
    class="comms-mesh-theme comms-mesh-scopes"
    :api="commsMeshApi"
  />
</template>

<script setup lang="ts">
/**
 * Settings › COMMS › MESH › Channels & Scopes — the scopes there are, which one each of the
 * radio's channels uses, and the one the radio falls back on. Saved at once rather than with APPLY
 * CHANGES, because the radio may have gone by then.
 */
import MeshScopes from '@sentinel/meshcore/radio/MeshScopes.vue'
import { useSettingsStore } from '@sentinel/shell-api/stores/settings'
import { commsMeshApi } from '../composables/commsMesh'
import '../commsMeshTheme.css'

const settingsStore = useSettingsStore()
</script>

<style scoped>
.comms-mesh-scopes {
  max-width: 420px;
}

/* The package's text is sized for a side panel; here it takes the settings page's sizes. */
.comms-mesh-scopes
  :deep(:is(.mesh-pane-note, .mesh-radio-pane-obstacle, .mesh-sending-sign-in-note)) {
  font-size: var(--settings-text-body);
}

.comms-mesh-scopes :deep(:is(.mesh-scope-row-name, .mesh-scope-menu-name)) {
  font-size: var(--settings-text-value);
  letter-spacing: 0.04em;
}

.comms-mesh-scopes :deep(:is(.mesh-scope-row-use, .mesh-scope-menu-error)) {
  font-size: var(--settings-text-small);
  letter-spacing: 0;
}

.comms-mesh-scopes
  :deep(:is(.mesh-detail-section-heading, .ba-form-field__label, .mesh-log-button)) {
  font-size: var(--settings-text-caption);
}

.comms-mesh-scopes :deep(input) {
  font-size: var(--settings-text-value);
}

/* Red ink is dark already: any fainter and it is too hard to read on the settings page. */
[data-map-theme='night'] .comms-mesh-scopes {
  --mesh-muted-ink: var(--ink);
}
</style>
