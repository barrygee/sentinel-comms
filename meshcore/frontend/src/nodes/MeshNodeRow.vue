<template>
  <MeshDisclosureRow class="mesh-node-row" :open="open" @toggle="emit('toggle')">
    <template #summary>
      <span class="mesh-node-row-summary">
        <MeshSymbolIcon :symbol="symbol" :colour="MESH_PALETTES[ground].nodes[node.role]" />
        <span class="mesh-node-row-name">{{ nodeLabel(node) }}</span>
        <span class="mesh-node-row-fact">{{ symbol.label }}</span>
        <span class="mesh-node-row-fact mesh-node-row-activity"
          >active {{ ageLabel(now - node.lastActiveAt) }}</span
        >
        <span class="mesh-node-row-fact mesh-node-row-place">{{
          position ? positionLabel(position) : ''
        }}</span>
      </span>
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
.mesh-node-row {
  --mesh-row-padding: 6px;

  contain-intrinsic-size: auto 52px;
}

.mesh-node-row-summary {
  display: grid;
  grid-template-columns: 12px minmax(0, 1fr) auto;
  align-items: center;
  gap: 2px 10px;
}

.mesh-node-row-name {
  overflow: hidden;
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.1em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mesh-node-row-fact {
  font-size: 10px;
  letter-spacing: 0.08em;
  font-variant-numeric: tabular-nums;
  color: var(--mesh-muted-ink, rgb(255 255 255 / 70%));
}

.mesh-node-row-activity {
  grid-column: 2 / -1;
}

/* The details have it. */
.mesh-node-row-place {
  display: none;
}

@container mesh-panel (min-width: 760px) {
  .mesh-node-row {
    --mesh-row-min-height: 34px;
    --mesh-row-padding: 4px;

    contain-intrinsic-size: auto 34px;
  }

  .mesh-node-row-summary {
    grid-template-columns: 12px minmax(0, 1.4fr) minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1.2fr);
  }

  .mesh-node-row-activity {
    grid-column: auto;
  }

  .mesh-node-row-place {
    display: inline;
  }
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
