/** The ids of the map layers the mesh is drawn with. */
export const MESH_LAYER = {
  links: 'mesh-links',
  nodeGroups: 'mesh-node-groups',
  nodeGroupCounts: 'mesh-node-group-counts',
  nodeNames: 'mesh-node-names',
  hoveredNodeName: 'mesh-hovered-node-name',
  nodes: 'mesh-nodes',
  // Labels without a symbol go over the nodes, to cover the one each stands for.
  bareNodeNames: 'mesh-bare-node-names',
  hoveredBareNodeName: 'mesh-hovered-bare-node-name',
} as const

/** Every one of them, for a host that tells them from its own. Not all are drawn at once, and their order varies. */
export const MESH_LAYER_IDS: readonly string[] = Object.values(MESH_LAYER)
