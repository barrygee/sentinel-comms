<template>
  <div v-if="log.chosenNode" class="mesh-log-node" role="group" aria-label="Which of its packets">
    <button
      v-for="(label, filter) in PART_LABELS"
      :key="filter"
      type="button"
      class="mesh-log-node-part"
      :aria-pressed="filter === log.chosenNode.filter"
      @click="log.placeChosenNode(filter)"
    >
      {{ label }}
    </button>
  </div>
</template>

<script setup lang="ts">
/** Which packets of the one node the log is for: all of them, or by what it did with them. */
import { useMeshLogStore, type MeshNodeFilter } from '../stores/meshLogStore'

const PART_LABELS: Record<MeshNodeFilter, string> = {
  node: 'All',
  sender: 'Sent',
  via: 'Passed on',
  receiver: 'Received',
}

const log = useMeshLogStore()
</script>

<style scoped>
/* One strip across the pane, so that the choices read as parts of the list under them. */
.mesh-log-node {
  display: flex;
  flex: none;
  background: var(--mesh-row-highlight, rgb(255 255 255 / 4%));
}

.mesh-log-node-part {
  flex: 1 1 auto;
  min-height: 36px;
  padding: 0 6px;
  border: 0;
  background: none;
  color: var(--mesh-muted-ink, rgb(255 255 255 / 70%));
  font: inherit;
  font-size: 10px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  white-space: nowrap;
  cursor: pointer;
}

.mesh-log-node-part:hover {
  color: var(--mesh-accent-ink, #ffffff);
}

.mesh-log-node-part[aria-pressed='true'] {
  background: var(--mesh-selected-bg, rgb(255 255 255 / 20%));
  color: var(--mesh-accent-ink, #ffffff);
}

.mesh-log-node-part:focus-visible {
  outline: none !important;
  background: var(--mesh-focus-bg, #ffffff);
  color: var(--mesh-focus-ink, #000000);
}

@media (pointer: coarse) {
  .mesh-log-node-part {
    min-height: 44px;
  }
}
</style>
