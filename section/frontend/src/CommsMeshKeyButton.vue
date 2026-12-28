<template>
  <MapRailLayerButton
    :id="MESH_KEY_BUTTON_ID"
    tooltip="KEY"
    accessible-name="Key"
    :active="isShown"
    :aria-expanded="isShown"
    :aria-controls="isShown ? MESH_KEY_ID : undefined"
  >
    <KeyIcon :size="19" />
  </MapRailLayerButton>
</template>

<script setup lang="ts">
/**
 * The switch, in the map rail's MAP LAYERS, for the key to the mesh map's symbols
 * (`CommsMeshWorkspace` shows it). The click falls through to the button.
 */
import MapRailLayerButton from '@sentinel/map-kit/controls/map-rail/MapRailLayerButton.vue'
import KeyIcon from '@sentinel/ui/icons/KeyIcon.vue'
import { MESH_KEY_BUTTON_ID, MESH_KEY_ID } from './constants/meshKey'

defineProps<{
  /** The key is on show. */
  isShown: boolean
}>()
</script>
