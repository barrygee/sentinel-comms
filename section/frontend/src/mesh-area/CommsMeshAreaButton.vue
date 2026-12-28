<template>
  <BaseIconButton
    :id="MESH_AREA_BUTTON_ID"
    class="sm-btn"
    style="--ba-rail-transition: color 0.15s ease"
    :class="{ active: isDrawing || isOpen }"
    :active="isDrawing || isOpen"
    tooltip-side="left"
    tooltip="ZOOM IN ON AREA"
    accessible-name="Zoom in on area"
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
  </BaseIconButton>
</template>

<script setup lang="ts">
/** The map rail's button to draw an area for a zoomed-in map. The click falls through to it. */
import BaseIconButton from '@sentinel/ui/base/BaseIconButton.vue'
import { MESH_AREA_BUTTON_ID } from './meshAreaButtonId'

defineProps<{
  /** An area is being drawn. */
  isDrawing: boolean
  /** The zoomed-in map is open. */
  isOpen: boolean
}>()
</script>
