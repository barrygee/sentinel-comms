<template>
  <section class="mesh-list-pane" :aria-label="label">
    <div class="mesh-list-pane-header">
      <slot name="heading">
        <BaseSearchField
          v-model="searchText"
          class="mesh-list-pane-search"
          variant="panel"
          :label="searchLabel"
          :placeholder="searchPlaceholder"
        />
      </slot>
      <slot name="actions" />
    </div>
    <slot />
  </section>
</template>

<script setup lang="ts">
/**
 * The frame of a list beside the map: its search, or a heading in its place, any buttons after
 * that, and the list under them.
 */
import BaseSearchField from '@sentinel/ui/base/BaseSearchField.vue'

defineProps<{
  /** What the list is, for screen readers. */
  label: string
  searchLabel: string
  searchPlaceholder: string
}>()
const searchText = defineModel<string>('searchText', { required: true })
</script>

<style scoped>
.mesh-list-pane {
  display: flex;
  flex-direction: column;
  min-width: 0;
  /* What is in it asks how much room there is under this name. */
  container: mesh-panel / inline-size;
  color: var(--mesh-ink, #ffffff);
}

.mesh-list-pane-header {
  display: flex;
  flex: none;
  background: var(--mesh-field-bg, #141517);
}

.mesh-list-pane-search {
  flex: 1;
  min-width: 0;
  background: none;
}
</style>
