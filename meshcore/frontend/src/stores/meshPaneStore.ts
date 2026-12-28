import { ref } from 'vue'
import { defineStore } from 'pinia'
import type { MeshConversationKind } from './meshMessagesStore'

/** What the pane beside the map can show: the traffic, one kind of conversation, or the nodes. */
export type MeshPane = 'traffic' | MeshConversationKind | 'nodes'

/** Which of the mesh's lists the host shows in its pane beside the map. */
export const useMeshPaneStore = defineStore('mesh-pane', () => {
  /** The one on show, or null while the map has the room to itself. */
  const openPane = ref<MeshPane | null>(null)

  /** Open a pane, or shut it when it is the one open. */
  function togglePane(pane: MeshPane): void {
    openPane.value = openPane.value === pane ? null : pane
  }

  return { openPane, togglePane }
})
