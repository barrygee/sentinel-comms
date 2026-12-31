<template>
  <Teleport v-if="shownKind && isPaneReady" :to="sidebarPaneSelector('search')">
    <MeshChat
      class="comms-mesh-pane comms-mesh-theme"
      :api="commsMeshApi"
      :kind="shownKind"
      @changed="readMessages"
      @arranged="commsStore.saveMeshArrangement"
      @replay="uncoverMap"
    />
  </Teleport>
</template>

<script setup lang="ts">
/**
 * The mesh's channels or direct messages in the sidebar's FILTER pane, whichever of its sub-tabs
 * under MESHCORE is chosen (`commsSidebarFilter`). It reads the messages with neither chosen too, so
 * they are there when one is.
 */
import { computed, watch } from 'vue'
import { useMeshMessages } from '@sentinel/meshcore/composables/useMeshMessages'
import MeshChat from '@sentinel/meshcore/messages/MeshChat.vue'
import {
  useMeshMessagesStore,
  type MeshConversationKind,
} from '@sentinel/meshcore/stores/meshMessagesStore'
import { useSidebarPaneTarget } from '@sentinel/shell-api/composables/useSidebarPaneTarget'
import { sidebarPaneSelector } from '@sentinel/shell-api/constants/sidebarPanes'
import { uncoverMap } from './composables/commsMapCover'
import { commsMeshApi } from './composables/commsMesh'
import { useCommsMeshPane } from './composables/useCommsMeshPane'
import { useCommsStore } from './stores/comms'
import './commsMeshTheme.css'

const commsStore = useCommsStore()
const messagesStore = useMeshMessagesStore()
watch(
  () => commsStore.meshArrangement,
  (arrangement) => {
    messagesStore.arrangement = arrangement
  },
  { immediate: true },
)

const areChannelsShown = useCommsMeshPane('channels')
const isDirectShown = useCommsMeshPane('direct')
const { ready: isPaneReady } = useSidebarPaneTarget('search')

/** What is chosen, while the pane is on screen: what the chat shows counts as read. */
const shownKind = computed<MeshConversationKind | null>(() => {
  if (areChannelsShown.value) return 'channels'
  return isDirectShown.value ? 'direct' : null
})
const { read: readMessages } = useMeshMessages(
  commsMeshApi,
  computed(() => shownKind.value !== null),
)
</script>
