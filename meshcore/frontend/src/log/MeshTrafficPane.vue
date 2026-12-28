<template>
  <section class="mesh-traffic-pane" aria-label="Mesh traffic">
    <div class="mesh-traffic-pane-header">
      <BaseSearchField
        v-model="searchText"
        class="mesh-traffic-pane-search"
        variant="panel"
        :landmark="false"
        label="Search traffic"
        placeholder="NAME, CHANNEL OR MESSAGE"
      />
      <MeshPanelButton
        class="mesh-traffic-pane-filter"
        :class="{ 'mesh-traffic-pane-filter--on': log.activeFilterCount > 0 }"
        :label="filterLabel"
        :aria-expanded="areFiltersShown"
        @click="areFiltersShown = !areFiltersShown"
      >
        <FilterFunnelIcon />
      </MeshPanelButton>
    </div>
    <MeshTraffic
      :api="api"
      :status="status"
      :ground="ground"
      :search-text="searchText"
      :are-filters-shown="areFiltersShown"
      @retry="emit('retry')"
      @older-wanted="emit('olderWanted')"
      @replay="emit('replay')"
    />
  </section>
</template>

<script setup lang="ts">
/**
 * Every packet heard, with the search and the filters over it, as large as its host makes it. It
 * is the text equivalent of what moves on the map. The host keeps the log filled
 * (`useMeshPacketLog`), as the filters govern the map while this is shut too. Its search is no
 * landmark: the panel under the map has the page's.
 */
import { computed, ref } from 'vue'
import BaseSearchField from '@sentinel/ui/base/BaseSearchField.vue'
import FilterFunnelIcon from '@sentinel/ui/icons/FilterFunnelIcon.vue'
import type { MeshApi } from '../api/meshApi'
import type { MeshStatus } from '../api/meshTypes'
import type { MeshGround } from '../map/meshPalette'
import MeshPanelButton from '../panel/MeshPanelButton.vue'
import { useMeshLogStore } from '../stores/meshLogStore'
import MeshTraffic from './MeshTraffic.vue'

defineProps<{
  api: Pick<MeshApi, 'getPacket'>
  /** The sources' status, or null before the first read. */
  status: MeshStatus | null
  /** The basemap on screen. */
  ground: MeshGround
}>()
const emit = defineEmits<{
  /** The packets couldn't be read, and the operator wants another go. */
  retry: []
  /** The operator wants the packets from before those listed. */
  olderWanted: []
  /** The operator asked to see a packet's way on the map again. */
  replay: []
}>()

const log = useMeshLogStore()
const searchText = ref('')
const areFiltersShown = ref(false)
const filterLabel = computed(() =>
  log.activeFilterCount > 0 ? `Filter traffic (${log.activeFilterCount} on)` : 'Filter traffic',
)
</script>

<style scoped>
.mesh-traffic-pane {
  display: flex;
  flex-direction: column;
  min-width: 0;
  /* What is in it asks how much room there is under this name, as it does in the panel. */
  container: mesh-panel / inline-size;
  color: var(--mesh-ink, #ffffff);
}

.mesh-traffic-pane-header {
  display: flex;
  flex: none;
  background: var(--mesh-field-bg, #141517);
}

.mesh-traffic-pane-search {
  flex: 1;
  min-width: 0;
  background: none;
}

.mesh-traffic-pane-filter[aria-expanded='true'] {
  background: var(--mesh-selected-bg, rgb(255 255 255 / 20%));
  color: var(--mesh-accent-ink, #ffffff);
}

.mesh-traffic-pane-filter--on {
  color: var(--mesh-accent-ink, #ffffff);
}
</style>
