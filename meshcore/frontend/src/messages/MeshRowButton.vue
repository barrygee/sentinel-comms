<template>
  <button
    type="button"
    class="mesh-row-button"
    :aria-label="accessibleName"
    :title="accessibleName"
  >
    <slot />
  </button>
</template>

<script setup lang="ts">
/** A small button with only a symbol, beside a conversation's row. Its states and `click` fall through. */
defineProps<{ accessibleName: string }>()
</script>

<style scoped>
.mesh-row-button {
  display: grid;
  flex: none;
  place-items: center;
  align-self: stretch;
  width: 32px;
  min-height: 44px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--mesh-muted-ink, rgb(255 255 255 / 70%));
  cursor: pointer;
}

.mesh-row-button:hover:not([aria-disabled='true']),
.mesh-row-button[aria-pressed='true'] {
  color: var(--mesh-accent-ink, #ffffff);
}

.mesh-row-button[aria-disabled='true'] {
  opacity: 0.35;
  cursor: default;
}

.mesh-row-button:focus-visible {
  outline: none !important;
  background: var(--mesh-focus-bg, #ffffff);
  color: var(--mesh-focus-ink, #000000);
}
</style>
