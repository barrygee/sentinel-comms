<template>
  <Teleport v-if="isShown && isPaneReady" :to="sidebarPaneSelector('search')">
    <MeshTrafficPane
      class="comms-mesh-traffic comms-mesh-theme"
      :api="commsMeshApi"
      :status="status"
      :ground="ground"
      @retry="readPackets"
      @older-wanted="readOlder"
      @replay="uncoverMap"
    />
  </Teleport>
</template>

<script setup lang="ts">
/**
 * The mesh's traffic in the sidebar's FILTER pane, while TRAFFIC under MESH is chosen
 * (`commsSidebarFilter`) or once a node is clicked on the map. It keeps the log filled while the
 * pane is shut too, so the packets are there when it opens.
 */
import { computed, watch } from 'vue'
import type { MeshStatus } from '@sentinel/meshcore/api/meshTypes'
import { useMeshPacketLog } from '@sentinel/meshcore/composables/useMeshPacketLog'
import MeshTrafficPane from '@sentinel/meshcore/log/MeshTrafficPane.vue'
import { useMeshLogStore } from '@sentinel/meshcore/stores/meshLogStore'
import { useMeshPaneStore } from '@sentinel/meshcore/stores/meshPaneStore'
import { shownSidebarPane } from '@sentinel/shell-api/composables/shownSidebarPane'
import { useSidebarPaneTarget } from '@sentinel/shell-api/composables/useSidebarPaneTarget'
import { sidebarPaneSelector } from '@sentinel/shell-api/constants/sidebarPanes'
import { useThemeStore } from '@sentinel/shell-api/stores/theme'
import { commsMeshApi, meshGroundFor } from './composables/commsMesh'
import './commsMeshTheme.css'

/** Asks the shell to open the sidebar on FILTER. */
const TRAFFIC_OPEN_EVENT = 'comms-open-mesh-traffic'
/** Up to this width the sidebar covers the map. */
const COVERS_MAP_QUERY = '(max-width: 768px)'

const props = defineProps<{
  /** The MeshCore sources' status, or null before the first read. */
  status: MeshStatus | null
}>()

const paneStore = useMeshPaneStore()
const logStore = useMeshLogStore()
const themeStore = useThemeStore()
const { ready: isPaneReady } = useSidebarPaneTarget('search')
const ground = computed(() => meshGroundFor(themeStore.mapTheme))
const isShown = computed(
  () => shownSidebarPane.value === 'search' && paneStore.openPane === 'traffic',
)

const { read: readPackets, readOlder } = useMeshPacketLog(
  commsMeshApi,
  computed(() => props.status?.configured === true),
)

// Asking for one node's packets, on the map or in the list of nodes, is asking to see them.
watch(
  () => logStore.chosenNode,
  (chosenNode) => {
    if (chosenNode && !isShown.value) document.dispatchEvent(new CustomEvent(TRAFFIC_OPEN_EVENT))
  },
)

/** A replay is on the map, so on a phone the pane makes way for it. */
function uncoverMap(): void {
  if (window.matchMedia(COVERS_MAP_QUERY).matches) {
    document.dispatchEvent(new CustomEvent('sentinel:hide-sidebar'))
  }
}
</script>

<style scoped>
.comms-mesh-traffic {
  /* Its text starts where the other sections' does (BaseFilterPanel). */
  --mesh-panel-gutter: 24px;

  flex: 1;
  min-height: 0;
}

/* Clear of the sidebar's own close button, which it has from this width down. */
@media (max-width: 768px) {
  .comms-mesh-traffic :deep(.mesh-traffic-pane-header) {
    padding-right: 52px;
  }
}
</style>
