import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick, ref } from 'vue'
import type { Map } from 'maplibre-gl'
import { useSdrManagerSitesStore } from '@sentinel/shell-api/stores/sdrManagerSites'
import { useSentinelLocationMarks } from './useSentinelLocationMarks'

/**
 * Where Sentinel itself is, on the COMMS map. What matters: the marks are there only while
 * wanted, the hosts are read whether or not they are, and nothing is left behind.
 */

/** What was done to the marks, in order. */
const calls = vi.hoisted((): unknown[][] => [])

vi.mock('@sentinel/map-kit/UserLocationMarker', () => ({
  UserLocationMarker: class {
    addTo = (map: unknown) => calls.push(['marker added', map])
    update = (...position: number[]) => calls.push(['marker at', ...position])
    remove = () => calls.push(['marker cleared'])
    destroy = () => calls.push(['marker off'])
  },
}))
vi.mock('@sentinel/map-kit/controls/sdr-manager-sites/SdrManagerSitesControl', () => ({
  SdrManagerSitesControl: class {
    constructor(_sites: unknown, _settings: unknown, options: { getUserLocation: () => unknown }) {
      calls.push(['hosts made beside', options.getUserLocation()])
    }
    onAdd = (map: unknown) => calls.push(['hosts added', map])
    onRemove = () => calls.push(['hosts off'])
  },
}))

const MAP = { name: 'map' } as unknown as Map
const HERE: [number, number] = [-2, 54]

function mountMarks({ isShown = true, location = HERE as [number, number] | null } = {}) {
  const shown = ref(isShown)
  const userLocation = ref(location)
  let marks!: ReturnType<typeof useSentinelLocationMarks>
  const wrapper = mount({
    setup() {
      marks = useSentinelLocationMarks(shown, () => userLocation.value)
      return () => null
    },
  })
  return { marks, shown, userLocation, wrapper }
}

/** What has been done since last asked. */
const since = () => calls.splice(0)

describe('useSentinelLocationMarks', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    const store = useSdrManagerSitesStore()
    vi.spyOn(store, 'startPolling').mockImplementation(() => {})
    vi.spyOn(store, 'stopPolling').mockImplementation(() => {})
    since()
  })

  it('draws the operator, then the hosts, whose counts may hide that marker', async () => {
    const { marks } = mountMarks()
    marks.attach(MAP)
    await nextTick()
    expect(since()).toEqual([
      ['marker off'],
      ['marker added', MAP],
      ['marker at', ...HERE],
      ['hosts made beside', HERE],
      ['hosts added', MAP],
    ])
  })

  it('follows the operator, and clears the marker when the location is', async () => {
    const { marks, userLocation } = mountMarks({ location: null })
    marks.attach(MAP)
    await nextTick()
    expect(since()).toContainEqual(['marker cleared'])
    userLocation.value = [1, 51]
    await nextTick()
    expect(since()).toEqual([['marker at', 1, 51]])
    userLocation.value = null
    await nextTick()
    expect(since()).toEqual([['marker cleared']])
  })

  it('takes both off while they aren’t wanted, and puts them back where the operator now is', async () => {
    const { marks, shown, userLocation } = mountMarks()
    marks.attach(MAP)
    await nextTick()
    since()
    shown.value = false
    await nextTick()
    expect(since()).toEqual([['hosts off'], ['marker off']])
    userLocation.value = [1, 51]
    await nextTick()
    since()
    shown.value = true
    await nextTick()
    expect(since()).toEqual([
      ['marker off'],
      ['marker added', MAP],
      ['marker at', 1, 51],
      ['hosts made beside', [1, 51]],
      ['hosts added', MAP],
    ])
  })

  it('adds nothing to a map that starts without them', async () => {
    const { marks } = mountMarks({ isShown: false })
    marks.attach(MAP)
    await nextTick()
    expect(since()).toEqual([['marker off']])
  })

  it('reads the hosts even while they aren’t shown, until it is unmounted', () => {
    const store = useSdrManagerSitesStore()
    const { wrapper } = mountMarks({ isShown: false })
    expect(store.startPolling).toHaveBeenCalledOnce()
    expect(store.stopPolling).not.toHaveBeenCalled()
    wrapper.unmount()
    expect(store.stopPolling).toHaveBeenCalledOnce()
  })

  it('leaves nothing behind when unmounted', async () => {
    const { marks, wrapper } = mountMarks()
    marks.attach(MAP)
    await nextTick()
    since()
    wrapper.unmount()
    expect(since()).toEqual([['hosts off'], ['marker off']])
  })
})
