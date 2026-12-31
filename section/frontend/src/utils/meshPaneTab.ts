import type { MeshPane } from '@sentinel/meshcore/stores/meshPaneStore'

/** The sub-tabs under MESHCORE, in the order the rail shows them. */
export const MESH_PANES: readonly MeshPane[] = ['traffic', 'channels', 'direct', 'nodes']

export const MESH_PANE_LABELS: Record<MeshPane, string> = {
  traffic: 'ALL TRAFFIC',
  channels: 'CHANNELS',
  direct: 'DIRECT MESSAGES',
  nodes: 'NODES',
}

/** Before a pane's name in the id of its rail button: `mesh:traffic`. */
export const MESH_PANE_TAB_PREFIX = 'mesh:'

/** The pane a `mesh:<pane>` rail button id names, or null for any other id. */
export function meshPaneOfTab(tabId: string): MeshPane | null {
  return MESH_PANES.find((pane) => tabId === `${MESH_PANE_TAB_PREFIX}${pane}`) ?? null
}
