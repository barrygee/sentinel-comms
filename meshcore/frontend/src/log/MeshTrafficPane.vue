<template>
  <MeshListPane
    v-model:search-text="searchText"
    label="Mesh traffic"
    search-label="Search traffic"
    search-placeholder="NAME, CHANNEL OR MESSAGE"
  >
    <template #actions>
      <MeshPanelButton
        class="mesh-traffic-pane-filter"
        :class="{ 'mesh-traffic-pane-filter--on': log.activeFilterCount > 0 }"
        :label="filterLabel"
        :aria-expanded="areFiltersShown"
        @click="areFiltersShown = !areFiltersShown"
      >
        <FilterFunnelIcon />
      </MeshPanelButton>
    </template>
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
  </MeshListPane>
</template>

<script setup lang="ts">
/**
 * Every packet heard, with the search and the filters over it, as large as its host makes it. It
 * is the text equivalent of what moves on the map. The host keeps the log filled
 * (`useMeshPacketLog`), as the filters govern the map while this is shut too.
 */
import { computed, ref } from 'vue'
import FilterFunnelIcon from '@sentinel/ui/icons/FilterFunnelIcon.vue'
import type { MeshApi } from '../api/meshApi'
import type { MeshStatus } from '../api/meshTypes'
import type { MeshGround } from '../map/meshPalette'
import MeshListPane from '../panel/MeshListPane.vue'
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
.mesh-traffic-pane-filter[aria-expanded='true'] {
  background: var(--mesh-selected-bg, rgb(255 255 255 / 20%));
  color: var(--mesh-accent-ink, #ffffff);
}

.mesh-traffic-pane-filter--on {
  color: var(--mesh-accent-ink, #ffffff);
}
</style>
