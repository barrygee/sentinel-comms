<template>
  <MeshInformation class="comms-mesh-theme" :status="status" :ground="ground" />
</template>

<script setup lang="ts">
/** The key to the mesh's map symbols, with its figures, in the COMMS FILTER pane, in Sentinel's theme colours. */
import { computed } from 'vue'
import type { MeshStatus } from '@sentinel/meshcore/api/meshTypes'
import MeshInformation from '@sentinel/meshcore/legend/MeshInformation.vue'
import { useThemeStore } from '@sentinel/shell-api/stores/theme'
import { meshGroundFor } from './composables/commsMesh'
import './commsMeshTheme.css'

defineProps<{
  /** The MeshCore sources' status, or null before the first read. */
  status: MeshStatus | null
}>()

const themeStore = useThemeStore()
const ground = computed(() => meshGroundFor(themeStore.mapTheme))
</script>
