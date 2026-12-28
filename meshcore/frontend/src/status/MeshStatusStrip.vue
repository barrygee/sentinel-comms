<template>
  <dl class="mesh-status-figures">
    <MeshStatusFigure v-for="figure in figures" :key="figure.label" :label="figure.label">
      {{ figure.value }}
    </MeshStatusFigure>
    <MeshStatusFigure label="Connection">
      <span role="status">{{ streamLabel }}</span>
    </MeshStatusFigure>
  </dl>
</template>

<script setup lang="ts">
/** The mesh at a glance: packets heard, their rate, the nodes, how fresh it all is, and whether the feed is live. */
import { computed } from 'vue'
import type { MeshStatus } from '../api/meshTypes'
import type { MeshStreamState } from '../api/meshLiveStream'
import { useMeshLogStore } from '../stores/meshLogStore'
import { useMeshStore } from '../stores/meshStore'
import { ageLabel } from '../log/packetText'
import MeshStatusFigure from './MeshStatusFigure.vue'

const props = defineProps<{
  /** The sources' status, or null before the first read. */
  status: MeshStatus | null
}>()

const store = useMeshStore()
const log = useMeshLogStore()

const UNKNOWN = '–'

const STREAM_LABELS: Record<MeshStreamState, string> = {
  connecting: 'Connecting',
  live: 'Live',
  reconnecting: 'Reconnecting',
}
const streamLabel = computed(() => {
  if (!store.streamState) return UNKNOWN
  // The log that filtered the map may be out of sight, so say so here.
  const label = STREAM_LABELS[store.streamState]
  return log.activeFilterCount > 0 ? `${label}, filtered` : label
})

/** One decimal while it matters, none for a busy mesh. */
function formatRate(rate: number | null): string {
  if (rate === null) return UNKNOWN
  return rate.toLocaleString(undefined, { maximumFractionDigits: rate < 10 ? 1 : 0 })
}

/**
 * How long ago a packet was last heard: on a quiet mesh the other figures stand still for
 * minutes, and without this look stuck. The live feed knows of one before the status does.
 */
const lastPacketAge = computed(() => {
  const heardAt = Math.max(
    ...(props.status?.sources ?? []).map(({ lastPacketAt }) => lastPacketAt ?? 0),
    store.latestPacketAt ?? 0,
  )
  return heardAt === 0 ? UNKNOWN : ageLabel(store.now - heardAt)
})

const figures = computed(() => {
  // Counted by the sources since they started, each hearing on its own.
  const heard = props.status?.sources.reduce((total, source) => total + source.packets, 0)
  return [
    { label: 'Heard', value: heard?.toLocaleString() ?? UNKNOWN },
    { label: 'Per min', value: formatRate(store.packetsPerMinute) },
    { label: 'Last packet', value: lastPacketAge.value },
    { label: 'Nodes', value: store.nodeCount.toLocaleString() },
    { label: 'Active 24h', value: store.activeNodeCount.toLocaleString() },
  ]
})
</script>

<style scoped>
.mesh-status-figures {
  display: grid;
  /* Spaced as the symbols' rows above are. */
  gap: 4px;
  margin: 0;
}
</style>
