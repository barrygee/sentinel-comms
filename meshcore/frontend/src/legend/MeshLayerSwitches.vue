<template>
  <ul class="mesh-layer-switches">
    <li class="mesh-layer-switch">
      <span aria-hidden="true">Links</span>
      <BaseToggleSwitch
        v-if="store.retainedShown"
        v-model="store.linksShown"
        accessible-name="Links"
        :aria-describedby="linksNoteId"
      />
      <span v-else>Off</span>
      <p :id="linksNoteId" class="mesh-layer-switch-note">{{ linksNote }}</p>
    </li>
    <li class="mesh-layer-switch">
      <span aria-hidden="true">Uncertain hops</span>
      <BaseToggleSwitch
        v-model="store.uncertainHopsShown"
        accessible-name="Uncertain hops"
        :aria-describedby="hopsNoteId"
      />
      <p :id="hopsNoteId" class="mesh-layer-switch-note">
        Dashed steps in a moving packet’s path: a best guess, or still to come.
      </p>
    </li>
  </ul>
</template>

<script setup lang="ts">
/** Switches for what the mesh map draws besides nodes and certain hops. */
import { computed, useId } from 'vue'
import BaseToggleSwitch from '@sentinel/ui/base/BaseToggleSwitch.vue'
import { useMeshStore } from '../stores/meshStore'

const store = useMeshStore()
const linksNoteId = useId()
const hopsNoteId = useId()
const linksNote = computed(() =>
  store.retainedShown
    ? 'The lines that stay on the map. Each joins two nodes that packets passed between in the last 24 hours, or for as long as history is kept. The thicker the line, the more packets.'
    : 'Not drawn while only live traffic is shown, because they build up from past packets.',
)
</script>

<style scoped>
.mesh-layer-switches {
  display: grid;
  gap: 14px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.mesh-layer-switch {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 4px 12px;
  min-height: 25px;
  font-size: 13px;
  color: var(--mesh-ink, #ffffff);
}

.mesh-layer-switch-note {
  grid-column: 1 / -1;
  margin: 0;
  line-height: 1.45;
  color: var(--mesh-muted-ink, rgb(255 255 255 / 70%));
}
</style>
