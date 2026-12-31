<template>
  <button type="button" class="mesh-back-button" :aria-label="label" :title="label">
    <ChevronIcon />
  </button>
</template>

<script setup lang="ts">
/** The arrow at the start of a pane's top strip, back to what was there before. `click` falls through. */
import ChevronIcon from '@sentinel/ui/icons/ChevronIcon.vue'

defineProps<{
  /** Where it goes, for screen readers and as a tooltip. */
  label: string
}>()
</script>

<style scoped>
.mesh-back-button {
  display: grid;
  flex: none;
  place-items: center;
  width: 28px;
  height: 40px;
  /* The arrow itself starts where what is under the strip does. */
  margin-left: -9px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--mesh-muted-ink, rgb(255 255 255 / 70%));
  cursor: pointer;
}

.mesh-back-button:hover {
  color: var(--mesh-accent-ink, #ffffff);
}

.mesh-back-button > * {
  transform: rotate(90deg) scale(1.3);
}

.mesh-back-button:focus-visible {
  outline: none !important;
  background: var(--mesh-focus-bg, #ffffff);
  color: var(--mesh-focus-ink, #000000);
}
</style>
