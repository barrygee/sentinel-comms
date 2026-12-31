<template>
  <Teleport v-if="isShown && isPaneReady" :to="sidebarPaneSelector('search')">
    <MeshNodesPane class="comms-mesh-pane comms-mesh-theme" :ground="ground" @locate="uncoverMap" />
  </Teleport>
</template>

<script setup lang="ts">
/** The mesh's nodes in the sidebar's FILTER pane, while NODES under MESHCORE is chosen (`commsSidebarFilter`). */
import { computed } from 'vue'
import MeshNodesPane from '@sentinel/meshcore/nodes/MeshNodesPane.vue'
import { useSidebarPaneTarget } from '@sentinel/shell-api/composables/useSidebarPaneTarget'
import { sidebarPaneSelector } from '@sentinel/shell-api/constants/sidebarPanes'
import { useThemeStore } from '@sentinel/shell-api/stores/theme'
import { uncoverMap } from './composables/commsMapCover'
import { meshGroundFor } from './composables/commsMesh'
import { useCommsMeshPane } from './composables/useCommsMeshPane'
import './commsMeshTheme.css'

const themeStore = useThemeStore()
const { ready: isPaneReady } = useSidebarPaneTarget('search')
const ground = computed(() => meshGroundFor(themeStore.mapTheme))
const isShown = useCommsMeshPane('nodes')
</script>
