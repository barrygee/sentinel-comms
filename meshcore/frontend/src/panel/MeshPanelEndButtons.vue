<template>
  <div class="mesh-panel-end-buttons">
    <MeshChatButton ref="chatButton" />
    <MeshPanelFoldButton :contents-id="contentsId" />
  </div>
</template>

<script setup lang="ts">
/** The buttons at the end of the panel's header: the chat's, and the one that folds the panel. */
import { ref } from 'vue'
import MeshChatButton from './MeshChatButton.vue'
import MeshPanelFoldButton from './MeshPanelFoldButton.vue'

defineProps<{
  /** The id of what the panel folds away. */
  contentsId: string
}>()

const chatButton = ref<InstanceType<typeof MeshChatButton> | null>(null)
defineExpose({ focusChatButton: (): void => chatButton.value?.focus() })
</script>

<style scoped>
.mesh-panel-end-buttons {
  display: flex;
  flex: none;
}
</style>
