<template>
  <div class="mesh-node-list">
    <p class="mesh-node-list-note" role="status">{{ emptyMessage }}</p>
    <ul v-if="listed.length > 0" class="mesh-node-list-rows" aria-label="Nodes, by name">
      <MeshNodeRow
        v-for="node in listed"
        :key="node.publicKey"
        :node="node"
        :open="node.publicKey === openKey"
        :now="mesh.now"
        :ground="ground"
        @toggle="openKey = openKey === node.publicKey ? null : node.publicKey"
        @filter="log.showPacketsOf($event, node.publicKey)"
        @locate="showOnMap"
      />
    </ul>
    <MeshLogButton
      v-if="listed.length < matches.length"
      class="mesh-node-list-more"
      @click="rowLimit += ROWS_AT_A_TIME"
    >
      Show more
    </MeshLogButton>
  </div>
</template>

<script setup lang="ts">
/** Every node known, with or without a place on the map: the map's nodes as a list. */
import { computed, ref } from 'vue'
import MeshLogButton from '../log/MeshLogButton.vue'
import { nodeLabel } from '../log/packetText'
import type { MeshGround } from '../map/meshPalette'
import type { MeshPosition } from '../map/meshPositions'
import { useMeshLogStore } from '../stores/meshLogStore'
import { useMeshStore } from '../stores/meshStore'
import MeshNodeRow from './MeshNodeRow.vue'
import { searchNodes } from './nodeSearch'

const ROWS_AT_A_TIME = 100

const props = defineProps<{
  searchText: string
  /** The basemap on screen. */
  ground: MeshGround
}>()
const emit = defineEmits<{
  /** The operator asked to see a node's place on the map. */
  locate: []
}>()
const mesh = useMeshStore()
const log = useMeshLogStore()
const openKey = ref<string | null>(null)
const rowLimit = ref(ROWS_AT_A_TIME)

// By name, not activity: on a busy mesh the rows would keep changing places.
const matches = computed(() =>
  searchNodes(mesh.nodes.values(), props.searchText).sort((first, second) =>
    nodeLabel(first).localeCompare(nodeLabel(second)),
  ),
)
const listed = computed(() => matches.value.slice(0, rowLimit.value))
const emptyMessage = computed(() => {
  if (listed.value.length > 0) return ''
  return mesh.nodeCount === 0 ? 'No nodes heard yet.' : 'No node matches.'
})

function showOnMap(position: MeshPosition): void {
  mesh.requestOnMap({ kind: 'locate', position })
  emit('locate')
}
</script>

<style scoped>
.mesh-node-list {
  display: grid;
  flex: 1;
  align-content: start;
  justify-items: start;
  min-height: 0;
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: var(--mesh-muted-ink, rgb(255 255 255 / 70%)) transparent;
}

.mesh-node-list > * {
  justify-self: stretch;
}

.mesh-node-list-rows {
  margin: 0;
  padding: 13px 0 0;
  list-style: none;
}

.mesh-node-list-note {
  margin: 0;
  font-size: 11px;
  line-height: 1.45;
  color: var(--mesh-muted-ink, rgb(255 255 255 / 70%));
  font-weight: 500;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

.mesh-node-list-note:not(:empty) {
  padding: 18px var(--mesh-panel-gutter, 20px);
}

.mesh-node-list > .mesh-node-list-more {
  justify-self: start;
  margin: 12px var(--mesh-panel-gutter, 20px);
}
</style>
