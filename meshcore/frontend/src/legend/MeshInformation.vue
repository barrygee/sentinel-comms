<template>
  <!-- Focusable, so the keyboard can scroll it: nothing in it is a control. -->
  <section class="mesh-information" aria-label="Mesh information" tabindex="0">
    <MeshLegend :ground="ground" />
    <MeshDetailSection heading="Status">
      <MeshStatusStrip :status="status" />
    </MeshDetailSection>
  </section>
</template>

<script setup lang="ts">
/** What the mesh's symbols on the map mean, and the mesh at a glance. */
import type { MeshStatus } from '../api/meshTypes'
import MeshDetailSection from '../log/MeshDetailSection.vue'
import type { MeshGround } from '../map/meshPalette'
import MeshStatusStrip from '../status/MeshStatusStrip.vue'
import MeshLegend from './MeshLegend.vue'

defineProps<{
  /** The sources' status, or null before the first read. */
  status: MeshStatus | null
  /** The basemap on screen. */
  ground: MeshGround
}>()
</script>

<style scoped>
.mesh-information {
  display: grid;
  flex: 1;
  align-content: start;
  gap: 36px;
  min-height: 0;
  overflow-y: auto;
  scrollbar-width: none;
  /* Clears a host's own close button. */
  padding: var(--mesh-header-inset, 20px) 24px 24px;
  color: var(--mesh-ink, #ffffff);
}

.mesh-information:focus-visible {
  outline: 2px solid var(--mesh-accent-ink, #ffffff);
  outline-offset: -2px;
}
</style>
