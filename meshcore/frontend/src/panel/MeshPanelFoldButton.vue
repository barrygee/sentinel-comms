<template>
  <MeshPanelButton
    :label="log.isPanelOpen ? 'Fold panel' : 'Open panel'"
    :aria-expanded="log.isPanelOpen"
    :aria-controls="log.isPanelOpen ? contentsId : undefined"
    @click="log.isPanelOpen = !log.isPanelOpen"
  >
    <span class="mesh-panel-fold-icon" :class="{ 'mesh-panel-fold-icon--up': !log.isPanelOpen }">
      <ChevronIcon />
    </span>
  </MeshPanelButton>
</template>

<script setup lang="ts">
/** Folds the panel down to its tabs, or opens it again. */
import ChevronIcon from '@sentinel/ui/icons/ChevronIcon.vue'
import { useMeshLogStore } from '../stores/meshLogStore'
import MeshPanelButton from './MeshPanelButton.vue'

defineProps<{
  /** The id of what it folds away. */
  contentsId: string
}>()

const log = useMeshLogStore()
</script>

<style scoped>
.mesh-panel-fold-icon {
  transform: scale(1.3);
}

.mesh-panel-fold-icon--up {
  transform: scale(1.3) rotate(180deg);
}
</style>
