<template>
  <BaseButton v-if="look === 'settings'" variant="ghost">
    <slot />
  </BaseButton>
  <button v-else type="button" class="mesh-log-button" :class="{ 'mesh-log-button--quiet': quiet }">
    <slot />
  </button>
</template>

<script setup lang="ts">
/**
 * A small text button in the log, or the settings page's own button on that page.
 * `aria-pressed`, `disabled` and `click` fall through to it.
 */
import BaseButton from '@sentinel/ui/base/BaseButton.vue'
import { useMeshFormLook } from '../composables/useMeshFormLook'

defineProps<{
  /** Text alone, for something to do that shouldn't draw the eye. */
  quiet?: boolean
}>()

const look = useMeshFormLook()
</script>

<style scoped>
/* The app's filter chip (BaseChip): flat, with colour alone for its states. */
.mesh-log-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 32px;
  padding: 0 14px;
  border: 0;
  background: var(--mesh-control-bg, rgb(255 255 255 / 6%));
  color: var(--mesh-muted-ink, rgb(255 255 255 / 70%));
  font: inherit;
  font-size: 9px;
  font-weight: 400;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  cursor: pointer;
  transition:
    color 0.15s,
    background 0.15s;
}

.mesh-log-button--quiet {
  gap: 6px;
  min-height: 24px;
  /* Room for the keyboard's fill, with the words still in line with what is above them. */
  margin: 0 -6px;
  padding: 0 6px;
  background: none;
  letter-spacing: 0.1em;
}

.mesh-log-button:hover:not(:disabled) {
  background: var(--mesh-control-hover-bg, rgb(255 255 255 / 12%));
  color: var(--mesh-accent-ink, #ffffff);
}

.mesh-log-button--quiet:hover:not(:disabled) {
  background: none;
}

.mesh-log-button[aria-pressed='true'] {
  background: var(--mesh-selected-bg, rgb(255 255 255 / 20%));
  color: var(--mesh-accent-ink, #ffffff);
}

/* Keyboard focus fills the button (the app-wide ring is !important). */
.mesh-log-button:focus-visible {
  outline: none !important;
  background: var(--mesh-focus-bg, #ffffff);
  color: var(--mesh-focus-ink, #000000);
}

.mesh-log-button:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

@media (pointer: coarse) {
  .mesh-log-button {
    min-height: 44px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .mesh-log-button {
    transition: none;
  }
}
</style>
