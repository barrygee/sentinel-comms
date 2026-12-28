<template>
  <div class="comms-mesh-area-map">
    <MapLibreMap
      embedded
      :style-url="styleUrl"
      region-label="Zoomed-in map of the area drawn on the Comms map"
      region-description="Shows the same live mesh traffic as the main map, closer up. The packets are listed in the Traffic panel."
      @map-created="onMapCreated"
      @style-loaded="onStyleLoaded"
    />
    <BaseZoomButtons class="comms-mesh-area-map-zoom" @zoom-in="zoomIn" @zoom-out="zoomOut" />
  </div>
</template>

<script setup lang="ts">
/** The second map: the mesh as the main one draws it, over the area it is given to frame. */
import type { Map as MapLibreGlMap } from 'maplibre-gl'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useBasemapLayerSync } from '@sentinel/map-kit/composables/useBasemapLayerSync'
import { useOfflineTierRefresh } from '@sentinel/map-kit/composables/useOfflineTierRefresh'
import { useWorldOutline } from '@sentinel/map-kit/composables/useWorldOutline'
import { addMapDimLayer, setMapDimming } from '@sentinel/map-kit/map-dimming/mapDimming'
import MapLibreMap from '@sentinel/map-kit/MapLibreMap.vue'
import { basemapStyleUrl, setMapStyle } from '@sentinel/map-kit/utils/mapStyle'
import { isBrightBasemap } from '@sentinel/map-kit/utils/mapTheme'
import {
  useMeshMapLayers,
  type MeshMapLayersOptions,
} from '@sentinel/meshcore/composables/useMeshMapLayers'
import type { MeshAreaBounds } from '@sentinel/meshcore/map/MeshAreaLayer'
import { useThemeStore } from '@sentinel/shell-api/stores/theme'
import BaseZoomButtons from '@sentinel/ui/base/BaseZoomButtons.vue'
import { useCommsStore } from '../stores/comms'

/** The closest an area is framed, however small it was drawn. */
const CLOSEST_ZOOM = 17
const DIM_LAYER_ID = 'comms-mesh-area-dim'

const props = defineProps<{
  /** The area to show. Each new one is framed; the operator can move the map from there. */
  area: MeshAreaBounds
  /** How the main map draws the mesh. */
  meshDrawing: Omit<MeshMapLayersOptions, 'visible' | 'coveredEdges' | 'movesToRequests'>
}>()
const emit = defineEmits<{
  /** What the map shows, as it moves. */
  view: [bounds: MeshAreaBounds]
  /** What the map shows, once it has stopped. */
  settled: [bounds: MeshAreaBounds]
}>()

const themeStore = useThemeStore()
const commsStore = useCommsStore()
const styleUrl = computed(() => basemapStyleUrl(themeStore.mapTheme))

// Not reactive: a proxy breaks MapLibre's internals.
let map: MapLibreGlMap | null = null
const worldOutline = useWorldOutline(() => map)
const offlineTierRefresh = useOfflineTierRefresh(() => map)
const basemapLayerSync = useBasemapLayerSync(() => map, ['roads', 'names', 'borders'])
const meshLayers = useMeshMapLayers({
  ...props.meshDrawing,
  visible: ref(true),
  movesToRequests: false,
})

function shownBounds(shownMap: MapLibreGlMap): MeshAreaBounds {
  const bounds = shownMap.getBounds()
  return {
    west: bounds.getWest(),
    south: bounds.getSouth(),
    east: bounds.getEast(),
    north: bounds.getNorth(),
  }
}

function frame({ west, south, east, north }: MeshAreaBounds): void {
  if (!map) return
  // The window may have just changed shape, which the map hears of only later.
  map.resize()
  map.fitBounds([west, south, east, north], { animate: false, maxZoom: CLOSEST_ZOOM })
}
watch(() => props.area, frame, { flush: 'post' })

function zoomIn(): void {
  map?.zoomIn()
}

function zoomOut(): void {
  map?.zoomOut()
}

function onMapCreated(createdMap: MapLibreGlMap): void {
  map = createdMap
  // Turned, it would show an area the outline on the main map couldn't match.
  createdMap.dragRotate.disable()
  createdMap.touchZoomRotate.disableRotation()
  createdMap.keyboard.disableRotation()
  worldOutline.load()
  // As it was left, if this is not the first map of the area.
  frame(commsStore.meshArea.bounds ?? props.area)
  emit('view', shownBounds(createdMap))
  createdMap.on('move', () => emit('view', shownBounds(createdMap)))
  createdMap.on('moveend', () => emit('settled', shownBounds(createdMap)))
}

function onStyleLoaded(loadedMap: MapLibreGlMap): void {
  worldOutline.onStyleLoaded()
  basemapLayerSync.apply()
  // Under the mesh, which is then as bright as on the main map.
  addMapDimLayer(loadedMap, DIM_LAYER_ID)
  setMapDimming(loadedMap, DIM_LAYER_ID, !isBrightBasemap())
  meshLayers.onStyleLoaded(loadedMap)
  offlineTierRefresh.applyCurrentVersion()
}

watch(styleUrl, (changedStyleUrl) => {
  if (!map) return
  worldOutline.onStyleReplaced()
  setMapStyle(map, changedStyleUrl)
})

onBeforeUnmount(() => {
  meshLayers.detach()
  map = null
})
</script>

<style scoped>
.comms-mesh-area-map {
  position: relative;
  min-height: 0;
}

.comms-mesh-area-map-zoom {
  position: absolute;
  z-index: 2;
  /* Under the window's own buttons. */
  top: var(--mesh-area-zoom-top);
  right: 8px;
}
</style>
