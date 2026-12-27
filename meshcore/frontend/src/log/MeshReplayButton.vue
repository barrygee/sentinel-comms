<template>
  <button
    type="button"
    class="mesh-replay-button"
    :aria-label="`Replay on map: ${packetName}`"
    title="Replay on map"
  >
    <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2 1L9 5L2 9z" fill="currentColor" /></svg>
  </button>
</template>

<script setup lang="ts">
/** Plays one packet of the log on the map again. `click` falls through to it. */
defineProps<{
  /** Which packet, for a screen reader. */
  packetName: string
}>()
</script>

<style scoped>
.mesh-replay-button {
  display: grid;
  flex: none;
  place-items: center;
  width: 44px;
  border: 0;
  background: none;
  color: var(--mesh-muted-ink, rgb(255 255 255 / 70%));
  cursor: pointer;
}

.mesh-replay-button svg {
  width: 11px;
  height: 11px;
}

.mesh-replay-button:hover {
  background: var(--mesh-control-hover-bg, rgb(255 255 255 / 12%));
  color: var(--mesh-accent-ink, #ffffff);
}

.mesh-replay-button:focus-visible {
  outline: none !important;
  background: var(--mesh-focus-bg, #ffffff);
  color: var(--mesh-focus-ink, #000000);
}
</style>
