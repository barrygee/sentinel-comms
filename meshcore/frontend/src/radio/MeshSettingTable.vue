<template>
  <LabelFieldsTable
    class="mesh-setting-table"
    :class="{ 'mesh-setting-table--wide-control': wideControl }"
    role="group"
    :aria-label="label"
    :field-header="nameHeader ?? ''"
    :columns="[{ key: 'control', label: controlHeader ?? '' }]"
    :rows="tableRows"
    :is-checked="isTicked"
  >
    <template #row-extra="{ row }">
      <slot name="detail" :row-key="row.key" />
    </template>
    <template #row-control="{ row }">
      <slot name="control" :row-key="row.key" />
    </template>
  </LabelFieldsTable>
</template>

<script setup lang="ts">
/**
 * Named rows with a control at the end of each, laid out like the map label tables in the other
 * sections' settings. Names are shown as they are written.
 */
import { computed } from 'vue'
import LabelFieldsTable from '@sentinel/ui/base/LabelFieldsTable.vue'

const props = defineProps<{
  /** What the table is, for assistive technology. */
  label: string
  /** Column headings, left out where the rows speak for themselves. */
  nameHeader?: string
  controlHeader?: string
  rows: { key: string; label: string }[]
  /** Room for a drop-down in each row rather than a button. */
  wideControl?: boolean
}>()

/* v8 ignore start -- the table needs it, but asks only of rows without a control of their own */
const isTicked = () => false
/* v8 ignore stop */

const tableRows = computed(() => props.rows.map((row) => ({ ...row, control: 'custom' as const })))
</script>

<style scoped>
.mesh-setting-table--wide-control {
  --lft-col-width: min(240px, 58%);
}

.mesh-setting-table :deep(.lft-row-label) {
  flex-wrap: wrap;
  row-gap: 4px;
  min-width: 0;
}

.mesh-setting-table :deep(.lft-row-name) {
  min-width: 0;
  overflow-wrap: anywhere;
  text-transform: none;
}

/* Its heading starts where the drop-downs do. */
.mesh-setting-table--wide-control :deep(.lft-header-col) {
  padding-left: 0;
  text-align: left;
}

.mesh-setting-table--wide-control :deep(.lft-cell) {
  justify-content: stretch;
  min-width: 0;
  padding-right: 16px;
}
</style>
