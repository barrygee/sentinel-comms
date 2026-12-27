<template>
  <div class="comms-mesh-panel-area">
    <MeshPanel
      :id="COMMS_MESH_PANEL_ID"
      ref="panel"
      v-model:height="height"
      class="comms-mesh-theme"
      :api="commsMeshApi"
      :status="status"
      :ground="ground"
    />
  </div>
</template>

<script setup lang="ts">
/**
 * The MeshCore package's panel along the bottom of the COMMS map, in Sentinel's
 * theme colours: beside the sidebar where there is room, and under it on a phone.
 */
import { computed, onScopeDispose, useTemplateRef, watch } from 'vue'
import type { MeshStatus } from '@sentinel/meshcore/api/meshTypes'
import { useElementSize } from '@sentinel/meshcore/composables/useElementSize'
import MeshPanel from '@sentinel/meshcore/panel/MeshPanel.vue'
import { useThemeStore } from '@sentinel/shell-api/stores/theme'
import { commsMeshApi, meshGroundFor } from './composables/commsMesh'
import { COMMS_MESH_PANEL_ID } from './composables/commsMapCover'
import { useCommsStore } from './stores/comms'
import './commsMeshTheme.css'

/** How much of the map's foot is covered; what sits there (the map's credit) moves up by it. */
const MAP_FOOT_COVER = '--map-foot-cover'

defineProps<{
  /** The MeshCore sources' status, or null before the first read. */
  status: MeshStatus | null
}>()

const themeStore = useThemeStore()
const commsStore = useCommsStore()
const ground = computed(() => meshGroundFor(themeStore.mapTheme))
const height = computed({
  get: () => commsStore.meshPanelHeight || null,
  set: (chosenHeight) => commsStore.setMeshPanelHeight(chosenHeight ?? 0),
})

const panel = useTemplateRef<{ $el: HTMLElement }>('panel')
const { height: coverHeight } = useElementSize(computed(() => panel.value?.$el))
const { style } = document.documentElement
watch(coverHeight, (cover) => style.setProperty(MAP_FOOT_COVER, `${cover}px`), { immediate: true })
onScopeDispose(() => style.removeProperty(MAP_FOOT_COVER))
</script>

<style scoped>
/* The map between the nav, the footer and the rails. Only the panel in it takes clicks. */
.comms-mesh-panel-area {
  position: fixed;
  z-index: 999;
  top: var(--nav-height);
  right: 44px;
  bottom: var(--footer-height);
  left: 44px;
  pointer-events: none;
}

.comms-mesh-panel-area > * {
  pointer-events: auto;
}

/* The sidebar's rail and its open panel. */
@media (min-width: 769px) {
  body[data-sidebar-open] .comms-mesh-panel-area {
    left: 430px;
  }
}

/* Over the map's rail, so a phone's whole width is for the list. */
@media (max-width: 768px) {
  .comms-mesh-panel-area {
    z-index: 1004;
    right: 0;
  }

  /* The sidebar is over all of the map here. */
  body[data-sidebar-open] .comms-mesh-panel-area {
    display: none;
  }
}

/* From this width down the sidebar's rail goes with it. */
@media (max-width: 480px) {
  .comms-mesh-panel-area {
    left: 0;
  }
}
</style>
