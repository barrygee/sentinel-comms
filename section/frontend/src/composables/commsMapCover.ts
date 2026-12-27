import type { MapEdges } from '@sentinel/meshcore/map/mapFraming'

/**
 * How much of the map's foot and right side the mesh's panel and chat cover, as CSS properties on
 * the page: what sits there (the map's credit) moves clear by it.
 */
export const MAP_FOOT_COVER = '--map-foot-cover'
export const MAP_SIDE_COVER = '--map-side-cover'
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

/** A cover set on the page (px), or 0 when there is none. */
function coverOf(property: string): number {
  return parseFloat(document.documentElement.style.getPropertyValue(property)) || 0
}

/** What covers each edge of the COMMS map, so that what is shown on it is clear of that. */
export function commsMapCoveredEdges(): MapEdges {
  return {
    top: TOP_COVER_PX,
    right: RAIL_WIDTH_PX + coverOf(MAP_SIDE_COVER),
    bottom: FOOTER_COVER_PX + coverOf(MAP_FOOT_COVER),
    left: isSidebarBesideMap() ? OPEN_SIDEBAR_WIDTH_PX : 0,
  }
}
