import { computed, type ComputedRef } from 'vue'
import { useMeshPaneStore, type MeshPane } from '@sentinel/meshcore/stores/meshPaneStore'
import { shownSidebarPane } from '@sentinel/shell-api/composables/shownSidebarPane'

/** Whether one of the mesh's panes is the one on screen, in the sidebar's FILTER pane. */
export function useCommsMeshPane(pane: MeshPane): ComputedRef<boolean> {
  const paneStore = useMeshPaneStore()
  return computed(() => shownSidebarPane.value === 'search' && paneStore.openPane === pane)
}
