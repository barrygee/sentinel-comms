<template>
  <section class="mesh-live-log" aria-label="Mesh traffic">
    <BaseSearchField
      v-model="searchText"
      class="mesh-live-log-search"
      variant="panel"
      :label="SEARCHES[log.view].label"
      :placeholder="SEARCHES[log.view].placeholder"
    />
    <MeshLegendSection :status="status" :ground="ground" />
    <MeshViewPicker v-model="log.view" />
    <div class="mesh-live-log-list">
      <template v-if="log.view === 'packets'">
        <MeshLogFilters />
        <MeshLogNode />
        <p class="mesh-live-log-message" role="status">{{ message }}</p>
        <MeshLogButton v-if="hasFailed" class="mesh-live-log-retry" @click="read">
          Try again
        </MeshLogButton>
        <MeshPacketList :api="api" :packets="foundPackets" @older-wanted="readOlder" />
      </template>
      <MeshNodeList v-else-if="log.view === 'nodes'" :search-text="searchText" :ground="ground" />
      <MeshMessages v-else :api="api" :search-text="searchText" />
    </div>
  </section>
</template>

<script setup lang="ts">
/**
 * The MeshCore live log: every packet heard, newest first, with the path it
 * took, every node, and the messages, under the map's legend. It is the map's
 * text equivalent, so whatever the map shows can be found here.
 */
import { computed, ref } from 'vue'
import BaseSearchField from '@sentinel/ui/base/BaseSearchField.vue'
import type { MeshApi } from '../api/meshApi'
import type { MeshStatus } from '../api/meshTypes'
import MeshLegendSection from '../legend/MeshLegendSection.vue'
import type { MeshGround } from '../map/meshPalette'
import { useMeshPacketLog } from '../composables/useMeshPacketLog'
import MeshMessages from '../messages/MeshMessages.vue'
import MeshNodeList from '../nodes/MeshNodeList.vue'
import { useMeshLogStore, type MeshLogView } from '../stores/meshLogStore'
import MeshLogButton from './MeshLogButton.vue'
import MeshLogFilters from './MeshLogFilters.vue'
import MeshLogNode from './MeshLogNode.vue'
import MeshPacketList from './MeshPacketList.vue'
import MeshViewPicker from './MeshViewPicker.vue'
import { searchPackets } from './packetSearch'
import { sourceProblem } from './sourceProblem'

/** What the search at the top looks through in each view. */
const SEARCHES: Record<MeshLogView, { label: string; placeholder: string }> = {
  packets: { label: 'Search packets', placeholder: 'NAME, CHANNEL OR MESSAGE' },
  nodes: { label: 'Search nodes', placeholder: 'NAME OR KEY' },
  messages: { label: 'Search conversations', placeholder: 'CHANNEL OR CONTACT' },
}

const props = defineProps<{
  api: Pick<
    MeshApi,
    | 'listPackets'
    | 'getPacket'
    | 'listMessages'
    | 'getSending'
    | 'sendMessage'
    | 'signInToSend'
    | 'setChannelScope'
    | 'addScope'
  >
  /** The sources' status, or null before the first read. */
  status: MeshStatus | null
  /** The basemap on screen, for the legend's symbols. */
  ground: MeshGround
}>()

const log = useMeshLogStore()
/** Each view keeps its own search. */
const searchTexts = ref<Record<MeshLogView, string>>({ packets: '', nodes: '', messages: '' })
const searchText = computed({
  get: () => searchTexts.value[log.view],
  set: (text: string) => {
    searchTexts.value[log.view] = text
  },
})
const foundPackets = computed(() => searchPackets(log.shownPackets, searchTexts.value.packets))
const { read, readOlder } = useMeshPacketLog(
  props.api,
  computed(() => props.status?.configured === true),
)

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
</script>

<style scoped>
.mesh-live-log {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
  color: var(--mesh-ink, #ffffff);
}

.mesh-live-log-search {
  flex: none;
  /* Clears a host's own close button. */
  padding-inline-end: var(--mesh-header-end-inset, 20px);
}

.mesh-live-log-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  scrollbar-width: none;
}

.mesh-live-log-message {
  margin: 0;
  font-size: 11px;
  line-height: 1.45;
  color: var(--mesh-muted-ink, rgb(255 255 255 / 70%));
  font-weight: 500;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

.mesh-live-log-message:not(:empty) {
  padding: 18px 24px;
}

.mesh-live-log-retry {
  margin: 0 24px 16px;
}
</style>
