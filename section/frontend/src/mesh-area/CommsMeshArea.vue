<template>
  <div ref="roomElement" class="comms-mesh-area-room comms-mesh-theme">
    <CommsMeshAreaCorners
      v-if="box && area.outlineBox.value"
      :outline="area.outlineBox.value"
      :room="visibleMap"
      @resize="area.previewResize"
      @resized="finishResize"
    />
    <CommsMeshAreaWindow
      v-if="framedArea && box"
      ref="areaWindow"
      v-model:box="box"
      :room="roomFor(box)"
      :is-outline-shown="commsStore.meshArea.isOutlineShown"
      :is-faded="area.isDrawing.value"
      @close="close"
      @toggle-outline="commsStore.setMeshAreaOutlineShown(!commsStore.meshArea.isOutlineShown)"
    >
      <CommsMeshAreaMap
        :area="framedArea"
        :mesh-drawing="meshDrawing"
        @view="area.showView"
        @settled="area.keepView"
      />
    </CommsMeshAreaWindow>
    <CommsMeshAreaHint v-if="area.isDrawing.value" />
  </div>
</template>

<script setup lang="ts">
/**
 * The zoomed-in map of an area drawn on the mesh's map, in a window that opens over that map and
 * stays within what can be seen of it, moving aside while the map's key is open.
 */
import { computed, nextTick, ref, watch } from 'vue'
import { useElementSize } from '@sentinel/meshcore/composables/useElementSize'
import type { MeshMapLayersOptions } from '@sentinel/meshcore/composables/useMeshMapLayers'
import { useCommsStore } from '../stores/comms'
import '../commsMeshTheme.css'
import { MESH_KEY_ID } from '../constants/meshKey'
import CommsMeshAreaCorners from './CommsMeshAreaCorners.vue'
import CommsMeshAreaHint from './CommsMeshAreaHint.vue'
import CommsMeshAreaMap from './CommsMeshAreaMap.vue'
import CommsMeshAreaWindow from './CommsMeshAreaWindow.vue'
import {
  boxShapedAs,
  fitInRoom,
  hasRoomFor,
  openingBox,
  placedIn,
  placeIn,
  roomBeside,
  type FloatingBox,
  type FloatingRoom,
} from './floatingBox'
import { MAP_LAYERS_BUTTON_ID, MESH_AREA_BUTTON_ID } from './meshAreaButtonId'
import type { MeshArea } from './useMeshArea'

const props = defineProps<{
  area: MeshArea
  /** Whether the key to the map's symbols is on show, in the map's top right. */
  isKeyShown: boolean
  /** How the main map draws the mesh. */
  meshDrawing: Omit<MeshMapLayersOptions, 'visible' | 'coveredEdges' | 'movesToRequests'>
}>()

/** Left between the window and the menus round the map. */
const EDGE_MARGIN_PX = 12

const commsStore = useCommsStore()
const framedArea = computed(() => props.area.framed.value)

/** The part of the page the main map can be seen in. */
const roomElement = ref<HTMLElement | null>(null)
const { width, height } = useElementSize(roomElement)
/** Where that is, measured afresh whenever its size changes: its left edge moves with the sidebar. */
const visibleMap = computed<FloatingRoom>(() => {
  /* v8 ignore start -- asked for only once the room has a size, when its element is there */
  const { left = 0, top = 0 } = roomElement.value?.getBoundingClientRect() ?? {}
  /* v8 ignore stop */
  return { left, top, width: width.value, height: height.value }
})
/** The room for the window, or null while there is too little. */
const room = computed<FloatingRoom | null>(() => {
  if (!width.value || !height.value) return null
  const { left, top } = visibleMap.value
  const inset: FloatingRoom = {
    left: left + EDGE_MARGIN_PX,
    top: top + EDGE_MARGIN_PX,
    width: width.value - 2 * EDGE_MARGIN_PX,
    height: height.value - 2 * EDGE_MARGIN_PX,
  }
  return hasRoomFor(inset) ? inset : null
})

const keyElement = ref<HTMLElement | null>(null)
watch(
  () => props.isKeyShown,
  (isShown) => {
    keyElement.value = isShown ? document.getElementById(MESH_KEY_ID) : null
  },
  { immediate: true, flush: 'post' },
)
const { width: keyWidth, height: keyHeight } = useElementSize(keyElement)
/**
 * Where the key is on the page, or null when it is put away. Not a computed: the key keeps to the
 * right of the room, so it is measured afresh whenever the room or the key changes size.
 */
function keyBox(): FloatingBox | null {
  if (!keyElement.value || keyWidth.value * keyHeight.value === 0) return null
  const { left, top, width, height } = keyElement.value.getBoundingClientRect()
  return { left, top, width, height }
}

/** The room the window has where it is, beside the key if that is open. */
function roomFor(windowBox: FloatingBox): FloatingRoom {
  // Asked for only while the window is on show, which takes a room.
  return roomBeside(windowBox, keyBox(), room.value!)
}

/** Where the window opens for the area on show: over the main map, beside the area. */
function boxToOpenIn(openingRoom: FloatingRoom): FloatingBox {
  return openingBox(framedArea.value && props.area.pageBoxOf(framedArea.value), openingRoom)
}

/**
 * The window's place: as it was left, wherever that still fits. On the left of the map it goes with
 * the map's left edge, as the side panel opens and closes. Null until it opens, or with no room for it.
 */
const box = computed<FloatingBox | null>({
  get: () => {
    if (!room.value || !commsStore.meshArea.box) return null
    const kept = placeIn(commsStore.meshArea.box, room.value)
    return fitInRoom(kept, roomFor(kept))
  },
  // Moved only while on show, which takes a room.
  set: (moved) =>
    commsStore.setMeshArea(commsStore.meshArea.bounds, moved && placedIn(moved, room.value!)),
})

const areaWindow = ref<InstanceType<typeof CommsMeshAreaWindow> | null>(null)
// Opened once for each area, or the window would move as the main map does under the area.
watch(
  [framedArea, room],
  () => {
    if (!framedArea.value || !room.value || commsStore.meshArea.box) return
    box.value = boxToOpenIn(room.value)
  },
  { immediate: true },
)
/** The area last resized on the main map, which keeps the keyboard there. */
let resizedArea: typeof framedArea.value = null
function finishResize(): void {
  const outline = props.area.outlineBox.value
  // Both are there while there is a corner to drag.
  if (!outline || !box.value) return
  const reshaped = boxShapedAs(outline, box.value, roomFor(box.value))
  props.area.finishResize(placedIn(reshaped, room.value!))
  resizedArea = framedArea.value
}

// The keyboard follows a newly drawn area into its window.
watch(framedArea, async (drawn) => {
  if (!drawn || drawn === resizedArea) return
  await nextTick()
  areaWindow.value?.focus()
})

function close(): void {
  props.area.close()
  // The button is out of sight while MAP LAYERS is folded, and can't take the keyboard then.
  for (const buttonId of [MESH_AREA_BUTTON_ID, MAP_LAYERS_BUTTON_ID]) {
    const button = document.getElementById(buttonId)
    button?.focus()
    if (button && document.activeElement === button) return
  }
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
