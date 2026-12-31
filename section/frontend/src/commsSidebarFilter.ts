import { useMeshPaneStore } from '@sentinel/meshcore/stores/meshPaneStore'
import { useCommsStore, type CommsLayer } from './stores/comms'
import type {
  SidebarFilterSubTab,
  SidebarFilterSubTabs,
} from '@sentinel/shell-api/shell/sidebarRegistry'
import CommsFilterSubTabIcon from './CommsFilterSubTabIcon.vue'
import {
  APRS_CATEGORIES,
  APRS_CATEGORY_LABELS,
  APRS_PARENT_TAB_ID,
  APRS_TAB_PREFIX,
  aprsCategoryOfTab,
} from './utils/aprsCategory'
import {
  MESH_PANES,
  MESH_PANE_LABELS,
  MESH_PANE_TAB_PREFIX,
  meshPaneOfTab,
} from './utils/meshPaneTab'

/**
 * Comms's FILTER rail sub-tabs (F2 — moved out of MapSidebar): MESHCORE (the
 * MeshCore live map, ADR 0012), then APRS, then REPEATERS, as three peers. APRS is a parent: choosing it draws the APRS layer
 * with ALL APRS selected and opens its types (ALL APRS, stations, weather,
 * objects, telemetry) beneath it as nested sub-buttons. Any APRS type draws
 * the APRS layer narrowed to that type; REPEATERS draws the repeater layer.
 * One layer at a time (each is hundreds of markers), saved as
 * `comms.defaultLayers` at once.
 *
 * MESHCORE is a parent too: ALL TRAFFIC, CHANNELS, DIRECT MESSAGES and NODES beneath it open
 * their lists in the pane, and choosing it starts on ALL TRAFFIC. Choosing the open
 * one again, or MESHCORE itself, shuts it and leaves the whole map.
 *
 * Clicking APRS again while it is the layer on show folds the types away
 * (and once more opens them), as a group header would; the chosen type stays.
 *
 * The APRS buttons stay usable even before an SDR is designated
 * under Settings › COMMS › APRS SDR: choosing one covers the map with
 * the no-data card, rails still up, saying what is missing (`CommsSourceNotice`).
 */
export const commsSidebarFilter: SidebarFilterSubTabs = {
  tabs() {
    // The types are sub-buttons of APRS: shown only while APRS is the layer on
    // the map, so REPEATERS doesn't sit below a column of APRS types, and only
    // while the operator hasn't folded them away.
    const commsStore = useCommsStore()
    const showAprsTypes = commsStore.activeLayer === 'aprs' && commsStore.aprsTypesExpanded
    const aprsTypeTabs: SidebarFilterSubTab[] = showAprsTypes
      ? APRS_CATEGORIES.map((category) => ({
          id: `${APRS_TAB_PREFIX}${category}`,
          label: APRS_CATEGORY_LABELS[category],
          nested: true,
        }))
      : []
    const meshPaneTabs: SidebarFilterSubTab[] =
      commsStore.activeLayer === 'mesh'
        ? MESH_PANES.map((pane) => ({
            id: `${MESH_PANE_TAB_PREFIX}${pane}`,
            label: MESH_PANE_LABELS[pane],
            nested: true,
          }))
        : []
    return [
      { id: 'mesh', label: 'MESHCORE' },
      ...meshPaneTabs,
      { id: APRS_PARENT_TAB_ID, label: 'APRS' },
      ...aprsTypeTabs,
      { id: 'repeaters', label: 'REPEATERS' },
    ]
  },
  // With none of its lists open, MESHCORE is the whole map.
  hasPane: () => {
    const commsStore = useCommsStore()
    return commsStore.activeLayer !== 'mesh' || useMeshPaneStore().openPane !== null
  },
  isActive(id) {
    const commsStore = useCommsStore()
    const category = aprsCategoryOfTab(id)
    if (category !== null) {
      return commsStore.activeLayer === 'aprs' && commsStore.aprsCategory === category
    }
    const meshPane = meshPaneOfTab(id)
    if (meshPane !== null) return useMeshPaneStore().openPane === meshPane
    // MESHCORE, APRS (the parent) and REPEATERS are lit while their layer is drawn.
    return commsStore.activeLayer === id
  },
  select(id) {
    const commsStore = useCommsStore()
    const paneStore = useMeshPaneStore()
    const meshPane = meshPaneOfTab(id)
    if (meshPane !== null) {
      paneStore.togglePane(meshPane)
      return
    }
    if (id === 'mesh') {
      // Arriving at MESHCORE, or choosing it with no list open, starts on all the traffic.
      const isListOpen = commsStore.activeLayer === 'mesh' && paneStore.openPane !== null
      paneStore.openPane = isListOpen ? null : 'traffic'
    }
    const category = aprsCategoryOfTab(id)
    if (id === APRS_PARENT_TAB_ID) {
      if (commsStore.activeLayer === 'aprs') {
        // Already showing APRS: the parent is a group header, so fold or open.
        commsStore.setAprsTypesExpanded(!commsStore.aprsTypesExpanded)
        return
      }
      // Arriving at APRS starts on everything, with the types in view.
      commsStore.setAprsTypesExpanded(true)
      commsStore.setAprsCategory('all')
    } else if (category !== null) {
      commsStore.setAprsCategory(category)
    }
    const layer: CommsLayer =
      id === APRS_PARENT_TAB_ID || category !== null ? 'aprs' : (id as CommsLayer)
    commsStore.selectLayer(layer)
    void commsStore.persistDefaultLayers()
  },
  icon: CommsFilterSubTabIcon,
}
