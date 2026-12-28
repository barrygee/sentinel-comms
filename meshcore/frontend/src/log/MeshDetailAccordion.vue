<template>
  <section class="mesh-detail-accordion" :aria-labelledby="headingId">
    <component :is="`h${level}`" :id="headingId" class="mesh-detail-accordion-heading">
      <button
        type="button"
        class="mesh-detail-accordion-toggle"
        :aria-expanded="open"
        :aria-controls="bodyId"
        @click="open = !open"
      >
        <slot name="heading" />
        <span
          class="mesh-detail-accordion-chevron"
          :class="{ 'mesh-detail-accordion-chevron--open': open }"
          ><ChevronIcon
        /></span>
      </button>
    </component>
    <slot name="summary" />
    <div v-show="open" :id="bodyId" class="mesh-detail-accordion-body"><slot /></div>
  </section>
</template>

<script setup lang="ts">
/**
 * A part of an opened row that folds away under its heading. What is in `summary` stays on show.
 * The heading is set as its host sets it, by level: 3 for a block, 4 for an entry in one.
 */
import { useId } from 'vue'
import ChevronIcon from '@sentinel/ui/icons/ChevronIcon.vue'

defineProps<{ level: 3 | 4 }>()
const open = defineModel<boolean>('open', { required: true })

const headingId = useId()
const bodyId = useId()
</script>

<style scoped>
.mesh-detail-accordion {
  min-width: 0;
}

.mesh-detail-accordion-heading {
  margin: 0;
  font: inherit;
}

/*
 * As wide as the row, so its arrow is under the row's own. It reaches a little past the text on both
 * sides, for the focus fill.
 */
.mesh-detail-accordion-toggle {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: calc(100% + 16px);
  min-height: 32px;
  margin-inline: -8px;
  padding: 0 8px;
  border: 0;
  background: none;
  color: var(--mesh-ink, #ffffff);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

h3 > .mesh-detail-accordion-toggle {
  font-size: var(--mesh-heading-size, 13px);
  font-weight: 700;
  letter-spacing: var(--mesh-heading-spacing, 0.1em);
  text-transform: uppercase;
}

h4 > .mesh-detail-accordion-toggle {
  font-size: 13px;
  font-weight: 600;
}

.mesh-detail-accordion-toggle:focus-visible {
  outline: none !important;
  background: var(--mesh-focus-bg, #ffffff);
  color: var(--mesh-focus-ink, #000000);
}

.mesh-detail-accordion-toggle:focus-visible :deep(*) {
  color: inherit;
}

.mesh-detail-accordion-chevron {
  display: flex;
  flex: none;
  color: var(--mesh-muted-ink, rgb(255 255 255 / 70%));
  transform: rotate(-90deg);
  transition: transform 0.2s ease;
}

.mesh-detail-accordion-toggle:hover .mesh-detail-accordion-chevron,
.mesh-detail-accordion-chevron--open {
  color: var(--mesh-accent-ink, #ffffff);
}

.mesh-detail-accordion-chevron--open {
  transform: none;
}

.mesh-detail-accordion-body {
  padding: 6px 0 14px;
}

@media (pointer: coarse) {
  .mesh-detail-accordion-toggle {
    min-height: 44px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .mesh-detail-accordion-chevron {
    transition: none;
  }
}
</style>
