import type { MapEdges } from '@sentinel/meshcore/map/mapFraming'

/** The id of the mesh's panel along the bottom of the map. */
export const COMMS_MESH_PANEL_ID = 'comms-mesh-panel'
/** From this width the sidebar sits beside the map; below it, over all of it. */
const SIDEBAR_BESIDE_MAP = '(min-width: 769px)'

const RAIL_WIDTH_PX = 44
/** The sidebar's own rail and its open panel. */
const OPEN_SIDEBAR_WIDTH_PX = 430
/** The nav above the map, and the footer below it. */
const TOP_COVER_PX = 60
const FOOTER_COVER_PX = 60

/** Whether the sidebar covers the whole map when it is open, as on a phone. */
export function isSidebarOverMap(): boolean {
  return !matchMedia(SIDEBAR_BESIDE_MAP).matches
}

/** What covers each edge of the COMMS map, so that what is shown on it is clear of that. */
export function commsMapCoveredEdges(): MapEdges {
  const isSidebarBeside = !isSidebarOverMap() && document.body.hasAttribute('data-sidebar-open')
  const panelHeight = document.getElementById(COMMS_MESH_PANEL_ID)?.offsetHeight ?? 0
  return {
    top: TOP_COVER_PX,
    right: RAIL_WIDTH_PX,
    bottom: FOOTER_COVER_PX + panelHeight,
    left: isSidebarBeside ? OPEN_SIDEBAR_WIDTH_PX : 0,
  }
}
