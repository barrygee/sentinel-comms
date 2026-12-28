import type { MapEdges } from '@sentinel/meshcore/map/mapFraming'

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

/** Whether the sidebar's panel is open with the map beside it. */
export function isSidebarBesideMap(): boolean {
  return !isSidebarOverMap() && document.body.hasAttribute('data-sidebar-open')
}

/** Something was asked to be shown on the map: where the sidebar is over it, put that away. */
export function uncoverMap(): void {
  if (isSidebarOverMap()) document.dispatchEvent(new CustomEvent('sentinel:hide-sidebar'))
}

/** What covers each edge of the COMMS map, so that what is shown on it is clear of that. */
export function commsMapCoveredEdges(): MapEdges {
  return {
    top: TOP_COVER_PX,
    right: RAIL_WIDTH_PX,
    bottom: FOOTER_COVER_PX,
    left: isSidebarBesideMap() ? OPEN_SIDEBAR_WIDTH_PX : 0,
  }
}
