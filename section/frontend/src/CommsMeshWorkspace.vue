<template>
  <div class="comms-mesh-area">
    <MeshWorkspace
      v-model:panel-height="panelHeight"
      v-model:is-key-shown="isKeyShown"
      :key-id="MESH_KEY_ID"
      class="comms-mesh-theme"
      :api="commsMeshApi"
      :status="status"
      :ground="ground"
      @cover="setFootCover"
    />
  </div>
</template>

<script setup lang="ts">
/**
 * The MeshCore package's key and panel over the COMMS map, in Sentinel's theme
 * colours: beside the sidebar where there is room, and under it on a phone. The
 * map rail's MAP LAYERS has the key's button (`CommsMeshKeyButton`).
 */
import { computed, nextTick, onScopeDispose, watch } from 'vue'
import type { MeshStatus } from '@sentinel/meshcore/api/meshTypes'
import MeshWorkspace from '@sentinel/meshcore/MeshWorkspace.vue'
import { useThemeStore } from '@sentinel/shell-api/stores/theme'
import { commsMeshApi, meshGroundFor } from './composables/commsMesh'
import { MAP_FOOT_COVER } from './composables/commsMapCover'
import { MESH_KEY_BUTTON_ID, MESH_KEY_ID } from './constants/meshKey'
import { useCommsStore } from './stores/comms'
import './commsMeshTheme.css'

defineProps<{
  /** The MeshCore sources' status, or null before the first read. */
  status: MeshStatus | null
}>()

/** Whether the key to the map's symbols is on show. */
const isKeyShown = defineModel<boolean>('isKeyShown', { required: true })

const themeStore = useThemeStore()
const commsStore = useCommsStore()
const ground = computed(() => meshGroundFor(themeStore.mapTheme))
const panelHeight = computed({
  get: () => commsStore.meshPanelHeight || null,
  set: (chosenHeight) => commsStore.setMeshPanelHeight(chosenHeight ?? 0),
})

// Escape in the key puts it away with the keyboard in it, so give that back to the key's button.
watch(isKeyShown, async () => {
  const wasInKey = document.getElementById(MESH_KEY_ID)?.contains(document.activeElement) === true
  await nextTick()
  if (wasInKey) document.getElementById(MESH_KEY_BUTTON_ID)?.focus()
})

const { style } = document.documentElement
function setFootCover(height: number): void {
  style.setProperty(MAP_FOOT_COVER, `${height}px`)
}
onScopeDispose(() => style.removeProperty(MAP_FOOT_COVER))
</script>

<style scoped>
/* The map between the nav, the footer and the rails. Only what is in it takes clicks. */
.comms-mesh-area {
  position: fixed;
  z-index: 999;
  top: var(--nav-height);
  right: 44px;
  bottom: var(--footer-height);
  left: 44px;
  pointer-events: none;
}

/* The sidebar's rail and its open panel. */
@media (min-width: 769px) {
  body[data-sidebar-open] .comms-mesh-area {
    left: 430px;
  }
}

/* Over the map's rail, so a phone's whole width is for the lists. */
@media (max-width: 768px) {
  .comms-mesh-area {
    z-index: 1004;
    right: 0;
  }

  /* The rail's 44px, which the key leaves clear: its button is there. */
  .comms-mesh-theme {
    --mesh-key-inset: 56px;
  }

  /* The sidebar is over all of the map here. */
  body[data-sidebar-open] .comms-mesh-area {
    display: none;
  }
}

/* From this width down the sidebar's rail goes with it. */
@media (max-width: 480px) {
  .comms-mesh-area {
    left: 0;
  }

  body[data-sidebar-rail-open] .comms-mesh-area {
    left: 44px;
  }
}
</style>
