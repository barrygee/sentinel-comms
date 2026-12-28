<template>
  <MeshLogNode />
  <div ref="scroller" class="mesh-traffic">
    <MeshLogFilters v-if="areFiltersShown" />
    <p class="mesh-traffic-message" role="status">{{ message }}</p>
    <MeshLogButton v-if="hasFailed" class="mesh-traffic-retry" @click="emit('retry')">
      Try again
    </MeshLogButton>
    <MeshPacketList
      :api="api"
      :packets="foundPackets"
      :ground="ground"
      @older-wanted="emit('olderWanted')"
      @replay="emit('replay')"
    />
  </div>
</template>

<script setup lang="ts">
/** The traffic: every packet heard that meets the filters and the search, newest first. */
import { computed, ref, watch } from 'vue'
import type { MeshApi } from '../api/meshApi'
import type { MeshStatus } from '../api/meshTypes'
import type { MeshGround } from '../map/meshPalette'
import { useMeshLogStore } from '../stores/meshLogStore'
import MeshLogButton from './MeshLogButton.vue'
import MeshLogFilters from './MeshLogFilters.vue'
import MeshLogNode from './MeshLogNode.vue'
import MeshPacketList from './MeshPacketList.vue'
import { searchPackets } from './packetSearch'
import { sourceProblem } from './sourceProblem'

const props = defineProps<{
  api: Pick<MeshApi, 'getPacket'>
  /** The sources' status, or null before the first read. */
  status: MeshStatus | null
  /** The basemap on screen. */
  ground: MeshGround
  /** Lists only the packets that show this somewhere. */
  searchText: string
  areFiltersShown: boolean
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
const scroller = ref<HTMLElement | null>(null)
const foundPackets = computed(() => searchPackets(log.shownPackets, props.searchText))
const hasFailed = computed(() => props.status?.configured === true && log.readState === 'failed')
const message = computed(() => {
  if (hasFailed.value) return 'The packets can’t be read.'
  if (foundPackets.value.length > 0) return ''
  if (log.shownPackets.length > 0) return 'No packet matches the search.'
  const problem = sourceProblem(props.status)
  if (problem !== null) return problem
  if (log.readState === 'reading') return 'Reading the packets…'
  if (log.activeFilterCount > 0) return 'No packets match the filters.'
  return 'No packets heard yet.'
})

// The filters are at the top of what scrolls, so opened from further down they would be out of sight.
watch(
  () => props.areFiltersShown,
  (areShown) => {
    if (areShown && scroller.value) scroller.value.scrollTop = 0
  },
  { flush: 'post' },
)
</script>

<style scoped>
.mesh-traffic {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: var(--mesh-muted-ink, rgb(255 255 255 / 70%)) transparent;
}

.mesh-traffic-message {
  margin: 0;
  font-size: 11px;
  font-weight: 500;
  line-height: 1.45;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--mesh-muted-ink, rgb(255 255 255 / 70%));
}

.mesh-traffic-message:not(:empty) {
  padding: 18px var(--mesh-panel-gutter, 20px);
}

.mesh-traffic-retry {
  margin: 0 var(--mesh-panel-gutter, 20px) 16px;
}
</style>
