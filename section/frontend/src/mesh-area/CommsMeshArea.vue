<template>
  <div ref="roomElement" class="comms-mesh-area-room comms-mesh-theme">
    <!-- Its map is kept as the window moves from one place to another. -->
    <Teleport
      v-if="framedArea && box && placement"
      :to="placement === 'pinned' ? sidebarPaneSelector('search') : 'body'"
    >
      <CommsMeshAreaWindow
        ref="areaWindow"
        v-model:box="box"
        :room="screenSize"
        :placement="placement"
        :can-pin="canPin(screenSize)"
        :is-faded="area.isDrawing.value"
        @close="close"
        @toggle-pin="togglePin"
      >
        <CommsMeshAreaMap
          :area="framedArea"
          :mesh-drawing="meshDrawing"
          @view="area.showView"
          @settled="area.keepView"
        />
      </CommsMeshAreaWindow>
    </Teleport>
    <CommsMeshAreaHint v-if="area.isDrawing.value" />
  </div>
</template>

<script setup lang="ts">
/**
 * The zoomed-in map of an area drawn on the mesh's map, in a window that opens over that map and
 * can be put anywhere on the page, or pinned in the sidebar's FILTER pane.
 */
import { computed, nextTick, onScopeDispose, ref, watch } from 'vue'
import { useElementSize } from '@sentinel/meshcore/composables/useElementSize'
import type { MeshMapLayersOptions } from '@sentinel/meshcore/composables/useMeshMapLayers'
import { shownSidebarPane } from '@sentinel/shell-api/composables/shownSidebarPane'
import { useSidebarPaneTarget } from '@sentinel/shell-api/composables/useSidebarPaneTarget'
import { sidebarPaneSelector } from '@sentinel/shell-api/constants/sidebarPanes'
import { useCommsStore } from '../stores/comms'
import '../commsMeshTheme.css'
import CommsMeshAreaHint from './CommsMeshAreaHint.vue'
import CommsMeshAreaMap from './CommsMeshAreaMap.vue'
import CommsMeshAreaWindow from './CommsMeshAreaWindow.vue'
import { canPin, fitInRoom, openingBox, type FloatingBox, type FloatingRoom } from './floatingBox'
import { MESH_AREA_BUTTON_ID } from './meshAreaButtonId'
import type { MeshAreaPlacement } from './meshAreaPlacement'
import type { MeshArea } from './useMeshArea'
import { useScreenSize } from './useScreenSize'

const props = defineProps<{
  area: MeshArea
  /** How the main map draws the mesh. */
  meshDrawing: Omit<MeshMapLayersOptions, 'visible' | 'coveredEdges' | 'movesToRequests'>
}>()

const commsStore = useCommsStore()
const framedArea = computed(() => props.area.framed.value)

const screenSize = useScreenSize()
const { ready: isPaneReady } = useSidebarPaneTarget('search')
const isPaneShown = computed(() => isPaneReady.value && shownSidebarPane.value === 'search')
/** Pinned, but still where it was until the sidebar's pane is open for it. */
const isPinning = ref(false)
const isPinned = computed(() => commsStore.meshArea.isPinned && canPin(screenSize.value))

/** Where the window is, or null while the pane it is pinned in is shut. */
const placement = computed<MeshAreaPlacement | null>(() => {
  if (!isPinned.value) return 'floating'
  return isPaneShown.value ? 'pinned' : null
})

watch(
  () => framedArea.value !== null && (isPinned.value || isPinning.value),
  (needsPane) => {
    commsStore.meshAreaNeedsPane = needsPane
  },
  { immediate: true },
)
onScopeDispose(() => {
  commsStore.meshAreaNeedsPane = false
})

function showPane(): void {
  document.dispatchEvent(new CustomEvent('sentinel:show-filter-pane'))
}
watch([isPinning, isPaneShown], () => {
  if (!isPinning.value || !isPaneShown.value) return
  isPinning.value = false
  commsStore.setMeshAreaPinned(true)
})

function togglePin(): void {
  if (isPinned.value) {
    commsStore.setMeshAreaPinned(false)
    return
  }
  isPinning.value = true
  showPane()
}

/** The part of the page the main map can be seen in. */
const roomElement = ref<HTMLElement | null>(null)
const { width, height } = useElementSize(roomElement)
const room = computed<FloatingRoom>(() => ({ width: width.value, height: height.value }))
const hasRoom = computed(() => width.value > 0 && height.value > 0)

/** Where on the page the window opens for the area on show: over the main map, beside the area. */
function boxToOpenIn(): FloatingBox {
  const drawn = framedArea.value && props.area.pageBoxOf(framedArea.value)
  // Asked for only once the room has been measured, so it is there.
  const { left, top } = roomElement.value!.getBoundingClientRect()
  const opened = openingBox(
    drawn
      ? { ...drawn, left: drawn.left - left, top: drawn.top - top }
      : { left: 0, top: 0, width: 4, height: 3 },
    room.value,
  )
  return { ...opened, left: opened.left + left, top: opened.top + top }
}

/** The window's place, or null until the room for it is known. */
const box = computed<FloatingBox | null>({
  get: () => {
    if (!hasRoom.value) return null
    return fitInRoom(commsStore.meshArea.box ?? boxToOpenIn(), screenSize.value)
  },
  set: (moved) => commsStore.setMeshArea(commsStore.meshArea.bounds, moved),
})

const areaWindow = ref<InstanceType<typeof CommsMeshAreaWindow> | null>(null)
// Kept from the start, or the window would move as the main map does under the area.
watch(
  [framedArea, hasRoom],
  () => {
    if (!framedArea.value || !box.value || commsStore.meshArea.box) return
    box.value = boxToOpenIn()
  },
  { immediate: true },
)
// The keyboard follows a newly drawn area into its window.
watch(framedArea, async (drawn) => {
  if (!drawn) return
  if (isPinned.value) showPane()
  await nextTick()
  areaWindow.value?.focus()
})

function close(): void {
  props.area.close()
  document.getElementById(MESH_AREA_BUTTON_ID)?.focus()
}
</script>

<style scoped>
/* Only the window in it takes clicks: the rest are for the map underneath. */
.comms-mesh-area-room {
  position: fixed;
  z-index: 1000;
  top: var(--nav-height);
  right: 44px;
  bottom: calc(var(--footer-height) + var(--map-foot-cover, 0px));
  left: 44px;
  pointer-events: none;
}

/* The sidebar's rail and its open panel. */
@media (min-width: 769px) {
  body[data-sidebar-open] .comms-mesh-area-room {
    left: 430px;
  }
}

/* The sidebar is over all of the map here. */
@media (max-width: 768px) {
  body[data-sidebar-open] .comms-mesh-area-room {
    visibility: hidden;
  }
}
</style>

<style>
/* Unscoped: the main map is another component's. Its nodes set a cursor of their own. */
.map-container--drawing .maplibregl-canvas {
  cursor: crosshair !important;
}
</style>
