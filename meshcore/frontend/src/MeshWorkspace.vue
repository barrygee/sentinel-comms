<template>
  <div class="mesh-workspace">
    <MeshInformation
      v-if="isKeyShown"
      :id="keyId"
      class="mesh-workspace-key"
      :status="status"
      :ground="ground"
      @keydown.esc="isKeyShown = false"
    />
  </div>
</template>

<script setup lang="ts">
/**
 * What goes over the mesh's map: the key to its symbols, at the top right while the host's button
 * for it is on. The key stays while the map is used, as it is read against the map. It fills the
 * host's element around it, and lets clicks beside the key through to the map.
 */
import type { MeshStatus } from './api/meshTypes'
import MeshInformation from './legend/MeshInformation.vue'
import type { MeshGround } from './map/meshPalette'

defineProps<{
  /** The sources' status, or null before the first read. */
  status: MeshStatus | null
  /** The basemap on screen. */
  ground: MeshGround
  /** The id the key is given, for the button that opens it. */
  keyId: string
}>()

/** Whether the key is on show. Escape in it puts it away. */
const isKeyShown = defineModel<boolean>('isKeyShown', { required: true })
</script>

<style scoped>
.mesh-workspace {
  position: relative;
  width: 100%;
  height: 100%;
  pointer-events: none;
}

.mesh-workspace-key {
  position: absolute;
  top: 12px;
  right: 12px;
  box-sizing: border-box;
  width: 340px;
  max-width: calc(100% - 24px);
  max-height: calc(100% - 24px);
  pointer-events: auto;
  /* A host's panel colour may let a little of the map through, which text can't do with. */
  background:
    linear-gradient(var(--mesh-panel-bg, #1b1d20), var(--mesh-panel-bg, #1b1d20)),
    var(--mesh-header-bg, #141517);
}
</style>
