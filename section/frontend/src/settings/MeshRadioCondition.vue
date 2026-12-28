<template>
  <BaseDataGrid
    v-if="facts.length > 0"
    class="mesh-radio-condition"
    title="Radio"
    collapse-on-narrow
  >
    <BaseDataCell v-for="fact in facts" :key="fact.label" :label="fact.label" :value="fact.value" />
  </BaseDataGrid>
</template>

<script setup lang="ts">
/** What the connected companion radio says of itself: its battery, storage, firmware and the like. */
import { computed } from 'vue'
import type { MeshRadioCondition } from '@sentinel/meshcore/api/meshTypes'
import { radioConditionFacts } from '@sentinel/meshcore/radio/radioCondition'
import BaseDataCell from '@sentinel/ui/base/BaseDataCell.vue'
import BaseDataGrid from '@sentinel/ui/base/BaseDataGrid.vue'

const props = defineProps<{ condition: MeshRadioCondition }>()

const facts = computed(() => radioConditionFacts(props.condition))
</script>

<style scoped>
.mesh-radio-condition {
  --ba-grid-section-padding-top: 0;
  --ba-grid-section-padding-bottom: 0;
  --ba-grid-section-padding-x: 0;
  --ba-grid-section-gap: 28px;
  --ba-grid-row-gap: 32px;
  --ba-grid-title-color: var(--ink);
  --ba-cell-label-color: var(--ink-secondary);
  --ba-cell-value-font-size: var(--settings-text-value);
  --ba-cell-value-font-weight: 400;
  --ba-cell-value-white-space: normal;
  --ba-grid-column-gap: 24px;
  --ba-cell-gap: 12px;
  --ba-grid-title-font-size: var(--settings-text-title);
  --ba-grid-title-font-weight: 600;
  --ba-grid-title-letter-spacing: 0.08em;
  --ba-cell-label-font-size: var(--settings-text-caption);
  --ba-cell-label-font-weight: 600;
  --ba-cell-label-letter-spacing: 0.16em;
  --ba-cell-value-letter-spacing: 0.02em;
  --ba-cell-value-color: var(--ink);
  --ba-cell-value-emphasis-color: var(--danger-strong);
  --ba-cell-value-word-break: break-word;
}
</style>
