<template>
  <div ref="area" class="comms-mesh-area">
    <MeshWorkspace
      v-model:panel-height="panelHeight"
      v-model:chat-width="chatWidth"
      class="comms-mesh-theme"
      :api="commsMeshApi"
      :status="status"
      :ground="ground"
      @cover="setCover"
    />
  </div>
</template>

<script setup lang="ts">
/**
 * The MeshCore package's key, panel and chat over the COMMS map, in Sentinel's
 * theme colours: beside the sidebar where there is room, and under it on a phone.
 */
import { computed, onScopeDispose, ref, watch } from 'vue'
import type { MeshStatus } from '@sentinel/meshcore/api/meshTypes'
import { useElementSize } from '@sentinel/meshcore/composables/useElementSize'
import MeshWorkspace, {
  MESH_CHAT_BESIDE_MAP_PX,
  type MeshMapCover,
} from '@sentinel/meshcore/MeshWorkspace.vue'
import { useMeshMessagesStore } from '@sentinel/meshcore/stores/meshMessagesStore'
import { useThemeStore } from '@sentinel/shell-api/stores/theme'
import { commsMeshApi, meshGroundFor } from './composables/commsMesh'
import { MAP_FOOT_COVER, MAP_SIDE_COVER, isSidebarBesideMap } from './composables/commsMapCover'
import { useCommsStore } from './stores/comms'
import './commsMeshTheme.css'

defineProps<{
  /** The MeshCore sources' status, or null before the first read. */
  status: MeshStatus | null
}>()

const themeStore = useThemeStore()
const commsStore = useCommsStore()
const messagesStore = useMeshMessagesStore()
const ground = computed(() => meshGroundFor(themeStore.mapTheme))
const panelHeight = computed({
  get: () => commsStore.meshPanelHeight || null,
  set: (chosenHeight) => commsStore.setMeshPanelHeight(chosenHeight ?? 0),
})
const chatWidth = computed({
  get: () => commsStore.meshChatWidth || null,
  set: (chosenWidth) => commsStore.setMeshChatWidth(chosenWidth ?? 0),
})

const { style } = document.documentElement
function setCover({ right, bottom }: MeshMapCover): void {
  style.setProperty(MAP_FOOT_COVER, `${bottom}px`)
  style.setProperty(MAP_SIDE_COVER, `${right}px`)
}
onScopeDispose(() => {
  style.removeProperty(MAP_FOOT_COVER)
  style.removeProperty(MAP_SIDE_COVER)
})

// With the sidebar's panel open too, a narrow window has no map left to see: the one opened last stays.
const area = ref<HTMLElement | null>(null)
const { width } = useElementSize(area)
const isTooNarrow = computed(() => width.value < MESH_CHAT_BESIDE_MAP_PX)
watch(
  () => messagesStore.isChatOpen,
  (isOpen) => {
    if (isOpen && isTooNarrow.value && isSidebarBesideMap()) {
      document.dispatchEvent(new CustomEvent('sentinel:hide-sidebar'))
    }
  },
)
watch(isTooNarrow, (isNarrow) => {
  if (isNarrow && isSidebarBesideMap()) messagesStore.isChatOpen = false
})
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
