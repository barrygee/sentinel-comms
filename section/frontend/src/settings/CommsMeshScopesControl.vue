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
 * Settings › COMMS › MESHCORE › Channels & Scopes — the scopes there are, which one each of the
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
/* The package's text is sized for a side panel; here it takes the settings page's sizes. */
.comms-mesh-scopes
  :deep(:is(.mesh-pane-note, .mesh-radio-pane-obstacle, .mesh-sending-sign-in-note)) {
  font-size: var(--settings-text-body);
}

.comms-mesh-scopes :deep(:is(.mesh-scopes-use, .mesh-scope-menu-error)) {
  font-size: var(--settings-text-small);
  letter-spacing: 0;
}

/* More above a heading than below it, so it reads with its own table. */
.comms-mesh-scopes :deep(.mesh-radio-pane-content) {
  gap: 40px;
}

.comms-mesh-scopes :deep(.mesh-detail-section) {
  gap: 28px;
}

/* The page's caption column would leave a phone's field too narrow to read a name in. */
@media (max-width: 600px) {
  .comms-mesh-scopes {
    --ba-form-field-label-width: 84px;
  }
}

.comms-mesh-scopes :deep(.mesh-detail-section-heading) {
  font-size: var(--settings-text-caption);
}

/* Red ink is dark already: any fainter and it is too hard to read on the settings page. */
[data-map-theme='night'] .comms-mesh-scopes {
  --mesh-muted-ink: var(--ink);
}
</style>
