<template>
  <div class="mesh-status-figure">
    <dt class="mesh-status-figure-label">{{ label }}</dt>
    <dd class="mesh-status-figure-value"><slot /></dd>
  </div>
</template>

<script setup lang="ts">
/** One figure of the mesh’s status, in its slot. Its parent is a `<dl>`. */
defineProps<{ label: string }>()
</script>

<style scoped>
/*
 * As a packet's facts are (MeshFactList): a line each, what it is standing out more than the
 * value. The columns are those of the symbols above (MeshLegend).
 */
.mesh-status-figure {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-items: baseline;
  gap: 16px;
}

.mesh-status-figure-label {
  font-size: 13px;
  font-weight: 500;
  line-height: 20px;
  color: var(--mesh-ink, #ffffff);
}

.mesh-status-figure-value {
  margin: 0;
  font-size: 12px;
  font-weight: 400;
  line-height: 20px;
  /* Digits of one width, so a changing figure doesn't nudge the rest. */
  font-variant-numeric: tabular-nums;
  color: var(--mesh-muted-ink, rgb(255 255 255 / 70%));
}
</style>
