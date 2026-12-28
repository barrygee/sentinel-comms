<template>
  <MeshDisclosureRow class="mesh-node-row" :open="open" @toggle="emit('toggle')">
    <template #summary>
      <span class="mesh-node-row-title">
        <MeshSymbolIcon :symbol="symbol" :colour="MESH_PALETTES[ground].nodes[node.role]" />
        <span class="mesh-node-row-name">{{ nodeLabel(node) }}</span>
      </span>
      <span class="mesh-node-row-activity"
        >{{ symbol.label }} · active {{ ageLabel(now - node.lastActiveAt) }}</span
      >
    </template>
    <div class="mesh-node-row-detail">
      <MeshFactList :facts="facts" />
      <MeshDetailSection heading="Show packets">
        <div class="mesh-node-row-actions">
          <MeshLogButton @click="emit('filter', 'node')">All</MeshLogButton>
          <MeshLogButton @click="emit('filter', 'sender')">Sent</MeshLogButton>
          <MeshLogButton @click="emit('filter', 'via')">Passed on</MeshLogButton>
          <MeshLogButton @click="emit('filter', 'receiver')">Received</MeshLogButton>
        </div></MeshDetailSection
      >
      <MeshLogButton v-if="position" class="mesh-node-row-locate" @click="emit('locate', position)">
        Show on map
      </MeshLogButton>
    </div>
  </MeshDisclosureRow>
</template>

<script setup lang="ts">
/** One node: its role and activity, and ways to see its packets and its place. */
import { computed } from 'vue'
import type { MeshNode } from '../api/meshTypes'
import { MESH_PALETTES, type MeshGround } from '../map/meshPalette'
import { nodePosition, type MeshPosition } from '../map/meshPositions'
import { MESH_NODE_SYMBOLS } from '../map/meshSymbols'
import type { MeshNodeFilter } from '../stores/meshLogStore'
import MeshDetailSection from '../log/MeshDetailSection.vue'
import MeshDisclosureRow from '../log/MeshDisclosureRow.vue'
import MeshFactList, { type MeshFact } from '../log/MeshFactList.vue'
import MeshLogButton from '../log/MeshLogButton.vue'
import MeshSymbolIcon from '../log/MeshSymbolIcon.vue'
import { ageLabel, dateAndTime, nodeLabel, positionLabel } from '../log/packetText'

const props = defineProps<{
  node: MeshNode
  open: boolean
  /** The basemap on screen, for the colour of the node's dot there. */
  ground: MeshGround
  /** The time ages are worked out for (Unix ms). */
  now: number
}>()
const emit = defineEmits<{
  toggle: []
  filter: [filter: MeshNodeFilter]
  locate: [position: MeshPosition]
}>()

const symbol = computed(() => MESH_NODE_SYMBOLS[props.node.role])
const position = computed(() => nodePosition(props.node))
const facts = computed<MeshFact[]>(() => [
  {
    label: 'Position',
    value: position.value ? positionLabel(position.value) : 'Not given',
  },
  { label: 'Last advert', value: dateAndTime(props.node.lastHeardAt) },
  { label: 'First heard', value: dateAndTime(props.node.firstHeardAt) },
  { label: 'Public key', value: props.node.publicKey, isCode: true },
])
</script>

<style scoped>
/* The type and spacing of a row in the FILTER panes of the host's other sections. */
.mesh-node-row {
  --mesh-row-gap: 3px;

  contain-intrinsic-size: auto 61px;
}

.mesh-node-row-title {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
}

/* A set height, as an emoji in a name would make its row taller. */
.mesh-node-row-name {
  height: 18px;
  overflow: hidden;
  font-size: 13px;
  font-weight: 600;
  line-height: 18px;
  letter-spacing: 0.1em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mesh-node-row-activity {
  font-size: 10px;
  letter-spacing: 0.08em;
  font-variant-numeric: tabular-nums;
  color: var(--mesh-muted-ink, rgb(255 255 255 / 70%));
}

.mesh-node-row-detail {
  display: grid;
  gap: 24px;
}

.mesh-node-row-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.mesh-node-row-locate {
  justify-self: start;
}
</style>
