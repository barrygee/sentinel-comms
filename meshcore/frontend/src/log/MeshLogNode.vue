<template>
  <div class="mesh-log-node" :class="{ 'mesh-log-node--shown': publicKey !== null }">
    <p class="mesh-log-node-text" role="status">
      <template v-if="publicKey !== null">
        <strong class="mesh-log-node-name">{{ nameOf(publicKey) }}</strong>
        <span class="mesh-log-node-scope">Sent, passed on and received</span>
      </template>
    </p>
    <MeshLogButton v-if="publicKey !== null" @click="log.filterByNode('node', null)">
      Show all
    </MeshLogButton>
  </div>
</template>

<script setup lang="ts">
/** The one node the log is for, once it is clicked on the map or chosen, and the way back to all. */
import { computed } from 'vue'
import { useMeshLogStore } from '../stores/meshLogStore'
import { useMeshStore } from '../stores/meshStore'
import MeshLogButton from './MeshLogButton.vue'
import { nodeLabel } from './packetText'

const mesh = useMeshStore()
const log = useMeshLogStore()
const publicKey = computed(() => log.nodeFilters.node)

function nameOf(nodeKey: string): string {
  return nodeLabel(mesh.nodes.get(nodeKey) ?? { name: null, publicKey: nodeKey })
}
</script>

<style scoped>
.mesh-log-node--shown {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 24px;
  background: var(--mesh-row-highlight, rgb(255 255 255 / 4%));
}

.mesh-log-node-text {
  display: grid;
  gap: 6px;
  min-width: 0;
  margin: 0;
}

.mesh-log-node-name {
  overflow-wrap: anywhere;
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.1em;
}

.mesh-log-node-scope {
  font-size: 10px;
  font-weight: 400;
  letter-spacing: 0.08em;
  color: var(--mesh-muted-ink, rgb(255 255 255 / 70%));
}
</style>
