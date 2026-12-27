<template>
  <button type="button" class="mesh-latest-button">
    Jump to latest
    <ChevronIcon />
  </button>
</template>

<script setup lang="ts">
/** Goes back down to the newest message, for someone reading further up. */
import ChevronIcon from '@sentinel/ui/icons/ChevronIcon.vue'
</script>

<style scoped>
.mesh-latest-button {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 32px;
  padding: 0 14px;
  border: 0;
  background: var(--mesh-focus-bg, #ffffff);
  color: var(--mesh-focus-ink, #000000);
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.mesh-latest-button:focus-visible {
  outline: 2px solid var(--mesh-ink, #ffffff) !important;
  outline-offset: 2px;
}

@media (pointer: coarse) {
  .mesh-latest-button {
    min-height: 44px;
  }
}
</style>
