import { onMounted, onUnmounted, shallowRef, watch, type Ref } from 'vue'
import type { Map } from 'maplibre-gl'
import { SdrManagerSitesControl } from '@sentinel/map-kit/controls/sdr-manager-sites/SdrManagerSitesControl'
import { UserLocationMarker } from '@sentinel/map-kit/UserLocationMarker'
import { useSdrManagerSitesStore } from '@sentinel/shell-api/stores/sdrManagerSites'
import { useSettingsStore } from '@sentinel/shell-api/stores/settings'

/**
 * Where Sentinel itself is, on the map: the operator's own ⊙, and every SDR host's. The two go
 * together, as hosts beside the operator share a count with that marker.
 *
 * They are on the map only while `shown`. The hosts are read either way: the range rings and
 * APRS distances may be measured from one.
 */
export function useSentinelLocationMarks(
  shown: Readonly<Ref<boolean>>,
  /** The operator's `[longitude, latitude]`, or null while it isn't known. Reactive. */
  getUserLocation: () => [number, number] | null,
): { attach: (map: Map) => void } {
  const sitesStore = useSdrManagerSitesStore()
  const settingsStore = useSettingsStore()
  const map = shallowRef<Map | null>(null)
  const locationMarker = new UserLocationMarker('user-location-marker')
  let sitesControl: SdrManagerSitesControl | null = null

  function removeMarks(): void {
    sitesControl?.onRemove()
    sitesControl = null
    locationMarker.destroy()
  }

  function drawLocation(): void {
    const location = getUserLocation()
    if (location) locationMarker.update(...location)
    else locationMarker.remove()
  }

  watch([map, shown], () => {
    removeMarks()
    if (!map.value || !shown.value) return
    // First, for a count to hide: one drawn afterwards would show beside the count.
    locationMarker.addTo(map.value)
    drawLocation()
    sitesControl = new SdrManagerSitesControl(sitesStore, settingsStore, {
      getUserLocation,
      userMarker: locationMarker,
    })
    sitesControl.onAdd(map.value)
  })
  watch(getUserLocation, drawLocation)

  onMounted(() => sitesStore.startPolling())
  onUnmounted(() => {
    removeMarks()
    sitesStore.stopPolling()
  })

  return {
    /** Put the marks on this map, once it exists. */
    attach: (createdMap) => {
      map.value = createdMap
    },
  }
}
