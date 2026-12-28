<template>
  <Teleport v-if="shownKind && isPaneReady" :to="sidebarPaneSelector('search')">
    <MeshChat
      class="comms-mesh-chat comms-mesh-theme"
      :api="commsMeshApi"
      :kind="shownKind"
      @changed="readMessages"
    />
  </Teleport>
</template>

<script setup lang="ts">
/**
 * The mesh's channels or direct messages in the sidebar's FILTER pane, whichever of its sub-tabs
 * under MESH is chosen (`commsSidebarFilter`). It reads the messages with neither chosen too, so
 * they are there when one is.
 */
import { computed } from 'vue'
import { useMeshMessages } from '@sentinel/meshcore/composables/useMeshMessages'
import MeshChat from '@sentinel/meshcore/messages/MeshChat.vue'
import { useMeshPaneStore } from '@sentinel/meshcore/stores/meshPaneStore'
import { shownSidebarPane } from '@sentinel/shell-api/composables/shownSidebarPane'
import { useSidebarPaneTarget } from '@sentinel/shell-api/composables/useSidebarPaneTarget'
import { sidebarPaneSelector } from '@sentinel/shell-api/constants/sidebarPanes'
import { commsMeshApi } from './composables/commsMesh'
import './commsMeshTheme.css'

const paneStore = useMeshPaneStore()
const { ready: isPaneReady } = useSidebarPaneTarget('search')

/** What is chosen, while the pane is on screen: what the chat shows counts as read. */
const shownKind = computed(() =>
  shownSidebarPane.value === 'search' && paneStore.openPane !== 'traffic'
    ? paneStore.openPane
    : null,
)
const { read: readMessages } = useMeshMessages(
  commsMeshApi,
  computed(() => shownKind.value !== null),
)
</script>

<style scoped>
.comms-mesh-chat {
  /* Its text starts where the other sections' does (BaseFilterPanel). */
  --mesh-panel-gutter: 24px;

  flex: 1;
  min-height: 0;
}

/* Clear of the sidebar's own close button, which it has from this width down. */
@media (max-width: 768px) {
  .comms-mesh-chat
    :deep(:is(.mesh-chat-search, .mesh-conversation:first-child .mesh-conversation-header)) {
    padding-right: 52px;
  }
}
</style>
