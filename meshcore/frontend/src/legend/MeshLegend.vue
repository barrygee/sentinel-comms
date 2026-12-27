<template>
  <div class="mesh-legend">
    <MeshLegendGroup heading="Nodes" :entries="nodeEntries" />
    <MeshLegendGroup heading="Packets" :entries="packetEntries" :ground-colour="palette.ground" />
  </div>
</template>

<script setup lang="ts">
/** What the symbols on the map stand for, in the colours the map draws them in. */
import { computed } from 'vue'
import type { MeshNodeRole } from '../api/meshTypes'
import { MESH_PALETTES, nodeColourOnPanel, type MeshGround } from '../map/meshPalette'
import { MESH_NODE_SYMBOLS, MESH_PACKET_SYMBOLS, type MeshPacketKind } from '../map/meshSymbols'
import MeshLegendGroup, { type MeshLegendEntry } from './MeshLegendGroup.vue'

const props = defineProps<{
  /** The basemap on screen. */
  ground: MeshGround
}>()

const palette = computed(() => MESH_PALETTES[props.ground])

const nodeEntries = computed<MeshLegendEntry[]>(() => [
  ...(Object.keys(MESH_NODE_SYMBOLS) as MeshNodeRole[]).map((role) => ({
    ...MESH_NODE_SYMBOLS[role],
    colour: nodeColourOnPanel(props.ground, role),
  })),
  { ...MESH_NODE_SYMBOLS.companion, label: 'Your radio', colour: palette.value.ownNode },
])
const packetEntries = computed<MeshLegendEntry[]>(() =>
  Object.entries(MESH_PACKET_SYMBOLS).map(([kind, symbol]) => ({
    ...symbol,
    colour: palette.value.packets[kind as MeshPacketKind],
  })),
)
</script>

<style scoped>
.mesh-legend {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  /* The shorter list keeps its own height beside the longer one. */
  align-items: start;
  gap: 16px;
}
</style>
