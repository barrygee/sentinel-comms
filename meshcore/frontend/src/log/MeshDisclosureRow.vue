<template>
  <li class="mesh-disclosure-row" :class="{ 'mesh-disclosure-row--open': open }">
    <button
      type="button"
      class="mesh-disclosure-row-header"
      :aria-expanded="open"
      :aria-controls="open ? bodyId : undefined"
      @click="emit('toggle')"
    >
      <span class="mesh-disclosure-row-summary"><slot name="summary" /></span>
      <span class="mesh-disclosure-row-chevron"><ChevronIcon /></span>
    </button>
    <div v-if="open" :id="bodyId" class="mesh-disclosure-row-body"><slot /></div>
  </li>
</template>

<script setup lang="ts">
/** One entry of a list, opening beneath itself. The list decides which entry is open. */
import { useId } from 'vue'
import ChevronIcon from '@sentinel/ui/icons/ChevronIcon.vue'

defineProps<{ open: boolean }>()
const emit = defineEmits<{ toggle: [] }>()

const bodyId = useId()
</script>

<style scoped>
/* A row off screen isn't laid out: the log can hold hundreds. */
.mesh-disclosure-row {
  content-visibility: auto;
  contain-intrinsic-size: auto 112px;
}

/* Laid out in full, so that a menu inside can reach past the row's end. */
.mesh-disclosure-row--open {
  content-visibility: visible;
  background: var(--mesh-row-highlight, rgb(255 255 255 / 4%));
}

.mesh-disclosure-row-header {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-height: var(--mesh-row-min-height, 44px);
  padding: var(--mesh-row-padding, 13px) var(--mesh-panel-gutter, 20px);
  border: 0;
  background: none;
  color: var(--mesh-ink, #ffffff);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.mesh-disclosure-row-header:hover {
  background: var(--mesh-row-highlight, rgb(255 255 255 / 4%));
}

.mesh-disclosure-row-header:focus-visible {
  outline: none !important;
  background: var(--mesh-focus-bg, #ffffff);
  color: var(--mesh-focus-ink, #000000);
}

/* A finger needs more room than a mouse. */
@media (pointer: coarse) {
  .mesh-disclosure-row-header {
    min-height: 44px;
  }
}

/* On the focus fill, the quieter text and the chevron take its ink. */
.mesh-disclosure-row-header:focus-visible :deep(*) {
  color: inherit;
}

.mesh-disclosure-row-summary {
  display: grid;
  flex: 1;
  gap: var(--mesh-row-gap, 1px);
  min-width: 0;
}

.mesh-disclosure-row-chevron {
  display: flex;
  flex: none;
  color: var(--mesh-muted-ink, rgb(255 255 255 / 70%));
  transform: rotate(-90deg);
  transition: transform 0.2s ease;
}

.mesh-disclosure-row--open .mesh-disclosure-row-chevron {
  color: var(--mesh-accent-ink, #ffffff);
  transform: none;
}

.mesh-disclosure-row-body {
  /*
   * The type of an opened row in the host's other sections (BaseDataGrid, BaseDataCell). Quieter
   * than the headings of a panel: these divide up a single row.
   */
  --mesh-heading-size: 9px;
  --mesh-heading-spacing: 0.18em;
  --mesh-heading-ink: var(--mesh-ink, #ffffff);

  padding: 8px var(--mesh-panel-gutter, 20px) 24px;
}

@media (prefers-reduced-motion: reduce) {
  .mesh-disclosure-row-chevron {
    transition: none;
  }
}
</style>
