<template>
  <MapRailLayerButton
    :id="MESH_AREA_BUTTON_ID"
    tooltip="ZOOM IN ON AREA"
    accessible-name="Zoom in on area"
    :active="isDrawing || isOpen"
    :aria-pressed="isDrawing"
  >
    <svg
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      stroke="currentColor"
      stroke-width="1.5"
      aria-hidden="true"
    >
      <path d="M3 7V3h4M12 3h4M20 3h1v4M3 12v4M3 20v1h4" />
      <circle cx="14.5" cy="14.5" r="5" />
      <path d="M18.2 18.2 L22 22" />
    </svg>
  </MapRailLayerButton>
</template>

<script setup lang="ts">
/** The button, in the map rail's MAP LAYERS, to draw an area for a zoomed-in map. The click falls through to it. */
import MapRailLayerButton from '@sentinel/map-kit/controls/map-rail/MapRailLayerButton.vue'
import { MESH_AREA_BUTTON_ID } from './meshAreaButtonId'

defineProps<{
  /** An area is being drawn. */
  isDrawing: boolean
  /** The zoomed-in map is open. */
  isOpen: boolean
}>()
</script>
