<template>
  <Teleport v-if="isShown && isPaneReady" :to="sidebarPaneSelector('search')">
    <MeshTrafficPane
      class="comms-mesh-pane comms-mesh-theme"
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
 * The mesh's traffic in the sidebar's FILTER pane, while ALL TRAFFIC under MESHCORE is chosen
 * (`commsSidebarFilter`) or once a node is clicked on the map. It keeps the log filled while the
 * pane is shut too, so the packets are there when it opens.
 */
import { computed, watch } from 'vue'
import type { MeshStatus } from '@sentinel/meshcore/api/meshTypes'
import { useMeshPacketLog } from '@sentinel/meshcore/composables/useMeshPacketLog'
import MeshTrafficPane from '@sentinel/meshcore/log/MeshTrafficPane.vue'
import { useMeshLogStore } from '@sentinel/meshcore/stores/meshLogStore'
import { useSidebarPaneTarget } from '@sentinel/shell-api/composables/useSidebarPaneTarget'
import { sidebarPaneSelector } from '@sentinel/shell-api/constants/sidebarPanes'
import { useThemeStore } from '@sentinel/shell-api/stores/theme'
import { uncoverMap } from './composables/commsMapCover'
import { commsMeshApi, meshGroundFor } from './composables/commsMesh'
import { useCommsMeshPane } from './composables/useCommsMeshPane'
import './commsMeshTheme.css'

/** Asks the shell to open the sidebar on FILTER. */
const TRAFFIC_OPEN_EVENT = 'comms-open-mesh-traffic'

const props = defineProps<{
  /** The MeshCore sources' status, or null before the first read. */
  status: MeshStatus | null
}>()

const logStore = useMeshLogStore()
const themeStore = useThemeStore()
const { ready: isPaneReady } = useSidebarPaneTarget('search')
const ground = computed(() => meshGroundFor(themeStore.mapTheme))
const isShown = useCommsMeshPane('traffic')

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
</script>
