import { useMeshMessagesStore } from '@sentinel/meshcore/stores/meshMessagesStore'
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
  MESH_CHAT_KINDS,
  MESH_CHAT_LABELS,
  MESH_CHAT_TAB_PREFIX,
  meshChatKindOfTab,
} from './utils/meshChatTab'

/**
 * Comms's FILTER rail sub-tabs (F2 — moved out of MapSidebar): MESH (the
 * MeshCore live map, ADR 0012), then APRS, then REPEATERS, as three peers. APRS is a parent: choosing it draws the APRS layer
 * with ALL APRS selected and opens its types (ALL APRS, stations, weather,
 * objects, telemetry) beneath it as nested sub-buttons. Any APRS type draws
 * the APRS layer narrowed to that type; REPEATERS draws the repeater layer.
 * One layer at a time (each is hundreds of markers), saved as
 * `comms.defaultLayers` at once.
 *
 * MESH is a parent too: CHANNELS and DIRECT beneath it open the chat in the pane,
 * and choosing the open one again, or MESH itself, shuts it.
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
    const messagesStore = useMeshMessagesStore()
    const meshChatTabs: SidebarFilterSubTab[] =
      commsStore.activeLayer === 'mesh'
        ? MESH_CHAT_KINDS.map((kind) => ({
            id: `${MESH_CHAT_TAB_PREFIX}${kind}`,
            label: MESH_CHAT_LABELS[kind],
            nested: true,
            unread: messagesStore.unreadCounts[kind],
          }))
        : []
    return [
      { id: 'mesh', label: 'MESH' },
      ...meshChatTabs,
      { id: APRS_PARENT_TAB_ID, label: 'APRS' },
      ...aprsTypeTabs,
      { id: 'repeaters', label: 'REPEATERS' },
    ]
  },
  // MESH has its key and lists over the map, so only its chat and a pinned zoomed area go beside it.
  hasPane: () => {
    const commsStore = useCommsStore()
    return (
      commsStore.activeLayer !== 'mesh' ||
      commsStore.meshAreaNeedsPane ||
      useMeshMessagesStore().openKind !== null
    )
  },
  isActive(id) {
    const commsStore = useCommsStore()
    const category = aprsCategoryOfTab(id)
    if (category !== null) {
      return commsStore.activeLayer === 'aprs' && commsStore.aprsCategory === category
    }
    const chatKind = meshChatKindOfTab(id)
    if (chatKind !== null) return useMeshMessagesStore().openKind === chatKind
    // MESH, APRS (the parent) and REPEATERS are lit while their layer is drawn.
    return commsStore.activeLayer === id
  },
  select(id) {
    const commsStore = useCommsStore()
    const messagesStore = useMeshMessagesStore()
    const chatKind = meshChatKindOfTab(id)
    if (chatKind !== null) {
      messagesStore.openKind = messagesStore.openKind === chatKind ? null : chatKind
      return
    }
    // MESH on its own is the whole map.
    if (id === 'mesh') messagesStore.openKind = null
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
