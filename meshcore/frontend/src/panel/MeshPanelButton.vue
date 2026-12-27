<template>
  <button ref="button" type="button" class="mesh-panel-button" :aria-label="label" :title="label">
    <slot />
  </button>
</template>

<script setup lang="ts">
/** An icon button in the panel's header or on the map. `aria-expanded` and `click` fall through to it. */
import { ref } from 'vue'

defineProps<{
  /** What it does, for screen readers and as a tooltip. */
  label: string
}>()

const button = ref<HTMLButtonElement | null>(null)
defineExpose({ focus: (): void => button.value?.focus() })
</script>

<style scoped>
.mesh-panel-button {
  display: grid;
  flex: none;
  place-items: center;
  width: 44px;
  height: 44px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--mesh-muted-ink, rgb(255 255 255 / 70%));
  cursor: pointer;
}

.mesh-panel-button:hover {
  color: var(--mesh-accent-ink, #ffffff);
}

.mesh-panel-button:focus-visible {
  outline: none !important;
  background: var(--mesh-focus-bg, #ffffff);
  color: var(--mesh-focus-ink, #000000);
}
</style>
