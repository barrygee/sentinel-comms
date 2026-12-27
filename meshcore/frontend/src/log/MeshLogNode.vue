<template>
  <div class="mesh-log-node" :class="{ 'mesh-log-node--shown': chosen !== null }">
    <p class="mesh-log-node-name" role="status">
      {{ chosen ? nameOf(chosen.publicKey) : '' }}
    </p>
    <div v-if="chosen" class="mesh-log-node-parts">
      <MeshLogButton
        v-for="(label, filter) in PART_LABELS"
        :key="filter"
        :aria-pressed="filter === chosen.filter"
        @click="log.placeChosenNode(filter)"
      >
        {{ label }}
      </MeshLogButton>
      <MeshLogButton @click="log.filterByNode(chosen.filter, null)">Show all traffic</MeshLogButton>
    </div>
  </div>
</template>

<script setup lang="ts">
/** The one node the log is for, once it is clicked on the map or chosen, what it did, and the way back to all. */
import { computed } from 'vue'
import { useMeshLogStore, type MeshNodeFilter } from '../stores/meshLogStore'
import { useMeshStore } from '../stores/meshStore'
import MeshLogButton from './MeshLogButton.vue'
import { nodeLabel } from './packetText'

const PART_LABELS: Record<MeshNodeFilter, string> = {
  node: 'All',
  sender: 'Sent',
  via: 'Passed on',
  receiver: 'Received',
}

const mesh = useMeshStore()
const log = useMeshLogStore()
const chosen = computed(() => log.chosenNode)

function nameOf(publicKey: string): string {
  return nodeLabel(mesh.nodes.get(publicKey) ?? { name: null, publicKey })
}
</script>

<style scoped>
.mesh-log-node {
  flex: none;
}

/* One line, which slides sideways on a phone. */
.mesh-log-node--shown {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 8px var(--mesh-panel-gutter, 20px);
  overflow-x: auto;
  scrollbar-width: none;
  background: var(--mesh-row-highlight, rgb(255 255 255 / 4%));
}

.mesh-log-node-name {
  flex: none;
  margin: 0;
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.04em;
}

.mesh-log-node-parts {
  display: flex;
  flex: none;
  gap: 6px;
}
</style>
