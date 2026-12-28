<template>
  <div class="mesh-log-filters" role="group" aria-label="Filter traffic">
    <div class="mesh-log-filters-nodes">
      <MeshNodePicker
        v-for="(label, filter) in NODE_FILTER_LABELS"
        :key="filter"
        :label="label"
        :model-value="log.nodeFilters[filter]"
        @update:model-value="log.filterByNode(filter, $event)"
      />
    </div>
    <MeshOwnTrafficFilter v-if="mesh.ownRadios.length > 0" />
    <MeshKindFilter />
    <MeshLogButton v-if="log.activeFilterCount > 0" @click="log.clearFilters">
      Clear filters
    </MeshLogButton>
  </div>
</template>

<script setup lang="ts">
/** The filters. They narrow the log and the map's live packets. */
import { useMeshLogStore, type MeshNodeFilter } from '../stores/meshLogStore'
import { useMeshStore } from '../stores/meshStore'
import MeshKindFilter from './MeshKindFilter.vue'
import MeshLogButton from './MeshLogButton.vue'
import MeshNodePicker from './MeshNodePicker.vue'
import MeshOwnTrafficFilter from './MeshOwnTrafficFilter.vue'

const NODE_FILTER_LABELS: Record<MeshNodeFilter, string> = {
  node: 'Node',
  sender: 'Sender',
  via: 'Via',
  receiver: 'Receiver',
}

const mesh = useMeshStore()
const log = useMeshLogStore()
</script>

<style scoped>
.mesh-log-filters {
  display: grid;
  gap: 12px;
  justify-items: start;
  padding: 12px var(--mesh-panel-gutter, 20px) 16px;
}

.mesh-log-filters > * {
  min-width: 0;
  max-width: 100%;
}

.mesh-log-filters-nodes {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  gap: 12px 16px;
  justify-self: stretch;
}
</style>
