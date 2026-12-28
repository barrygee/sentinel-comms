import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { defineComponent, h, nextTick, ref } from 'vue'
import { axe } from 'jest-axe'
import type { MeshMapLayersOptions } from '@sentinel/meshcore/composables/useMeshMapLayers'
import { useThemeStore } from '@sentinel/shell-api/stores/theme'
import { useCommsStore } from '../stores/comms'
import { fakeAreaMap } from '../testing/fakeAreaMap'

const spies = vi.hoisted(() => ({
  meshOptions: null as unknown,
  meshStyleLoaded: vi.fn(),
  meshDetach: vi.fn(),
  outline: { load: vi.fn(), onStyleLoaded: vi.fn(), onStyleReplaced: vi.fn() },
  applyBasemapLayers: vi.fn(),
  applyTileVersion: vi.fn(),
  addMapDimLayer: vi.fn(),
  setMapDimming: vi.fn(),
  /** What each composable is given to find the map with. */
  mapGetters: [] as (() => unknown)[],
}))
vi.mock('@sentinel/meshcore/composables/useMeshMapLayers', () => ({
  useMeshMapLayers: (options: unknown) => {
    spies.meshOptions = options
    return { onStyleLoaded: spies.meshStyleLoaded, detach: spies.meshDetach }
  },
}))
vi.mock('@sentinel/map-kit/composables/useWorldOutline', () => ({
  useWorldOutline: (getMap: () => unknown) => {
    spies.mapGetters.push(getMap)
    return spies.outline
  },
}))
vi.mock('@sentinel/map-kit/composables/useBasemapLayerSync', () => ({
  useBasemapLayerSync: (getMap: () => unknown) => {
    spies.mapGetters.push(getMap)
    return { apply: spies.applyBasemapLayers }
  },
}))
vi.mock('@sentinel/map-kit/composables/useOfflineTierRefresh', () => ({
  useOfflineTierRefresh: (getMap: () => unknown) => {
    spies.mapGetters.push(getMap)
    return { applyCurrentVersion: spies.applyTileVersion }
  },
}))
vi.mock('@sentinel/map-kit/map-dimming/mapDimming', () => ({
  addMapDimLayer: spies.addMapDimLayer,
  setMapDimming: spies.setMapDimming,
}))

import CommsMeshAreaMap from './CommsMeshAreaMap.vue'

const MapLibreMapStub = defineComponent({
  name: 'MapLibreMap',
  props: { embedded: Boolean, regionLabel: { type: String, required: true } },
  emits: ['map-created', 'style-loaded'],
  setup: (props) => () => h('div', { role: 'region', 'aria-label': props.regionLabel }),
})

const AREA = { west: 1, south: 55, east: 2, north: 56 }
const OTHER_AREA = { west: 5, south: 55, east: 6, north: 56 }
const FRAMING = { animate: false, maxZoom: 17 }

function mountMap() {
  const ownKeys = ref(new Set(['a']))
  const wrapper = mount(CommsMeshAreaMap, {
    props: { area: AREA, meshDrawing: { ground: ref('dark'), ownKeys } as never },
    global: { stubs: { MapLibreMap: MapLibreMapStub } },
  })
  const map = fakeAreaMap()
  const mapView = wrapper.findComponent(MapLibreMapStub)
  return { wrapper, map, mapView, ownKeys, create: () => mapView.vm.$emit('map-created', map) }
}

beforeEach(() => {
  setActivePinia(createPinia())
  localStorage.clear()
  vi.clearAllMocks()
  spies.mapGetters.length = 0
})

describe('CommsMeshAreaMap', () => {
  it('draws the mesh as the main map does, without following what is asked of that one', () => {
    const { mapView, ownKeys } = mountMap()
    const options = spies.meshOptions as MeshMapLayersOptions
    expect(options.ownKeys).toBe(ownKeys)
    expect(options.visible.value).toBe(true)
    expect(options.movesToRequests).toBe(false)
    expect(mapView.props('embedded')).toBe(true)
  })

  it('opens on its area, unable to turn', () => {
    const { map, create, wrapper } = mountMap()
    create()
    expect(map.fitBounds).toHaveBeenCalledExactlyOnceWith([1, 55, 2, 56], FRAMING)
    expect(map.dragRotate.disable).toHaveBeenCalled()
    expect(map.touchZoomRotate.disableRotation).toHaveBeenCalled()
    expect(map.keyboard.disableRotation).toHaveBeenCalled()
    expect(spies.outline.load).toHaveBeenCalledOnce()
    expect(wrapper.emitted('view')).toEqual([[map.shown]])
  })

  it('opens where it was left', () => {
    useCommsStore().setMeshArea(OTHER_AREA, null)
    const { map, create } = mountMap()
    create()
    expect(map.fitBounds).toHaveBeenCalledExactlyOnceWith([5, 55, 6, 56], FRAMING)
  })

  it('frames each new area at the window’s new size, once there is a map', async () => {
    const { wrapper, map, create } = mountMap()
    await wrapper.setProps({ area: OTHER_AREA })
    expect(map.fitBounds).not.toHaveBeenCalled()
    create()
    map.fitBounds.mockClear()
    map.resize.mockClear()
    await wrapper.setProps({ area: AREA })
    expect(map.fitBounds).toHaveBeenCalledExactlyOnceWith([1, 55, 2, 56], FRAMING)
    expect(map.resize).toHaveBeenCalledBefore(map.fitBounds)
  })

  it('says what it shows as it moves, and when it stops', () => {
    const { wrapper, map, create } = mountMap()
    create()
    map.shown.east = 8
    map.fire('move')
    expect(wrapper.emitted('view')).toHaveLength(2)
    expect(wrapper.emitted('view')![1]).toEqual([{ ...map.shown }])
    expect(wrapper.emitted('settled')).toBeUndefined()
    map.fire('moveend')
    expect(wrapper.emitted('settled')).toEqual([[{ ...map.shown }]])
  })

  it('zooms with its own buttons, once there is a map', async () => {
    const { wrapper, map, create } = mountMap()
    const [zoomIn, zoomOut] = wrapper.findAll('button')
    await zoomIn!.trigger('click')
    await zoomOut!.trigger('click')
    create()
    expect(map.zoomIn).not.toHaveBeenCalled()
    await zoomIn!.trigger('click')
    expect(map.zoomIn).toHaveBeenCalledOnce()
    expect(map.zoomOut).not.toHaveBeenCalled()
    await zoomOut!.trigger('click')
    expect(map.zoomOut).toHaveBeenCalledOnce()
  })

  it('draws the mesh over a dimmed map after every style load', () => {
    const { map, mapView, create } = mountMap()
    create()
    mapView.vm.$emit('style-loaded', map)
    expect(spies.meshStyleLoaded).toHaveBeenCalledExactlyOnceWith(map)
    expect(spies.addMapDimLayer).toHaveBeenCalledBefore(spies.meshStyleLoaded)
    expect(spies.setMapDimming).toHaveBeenCalledWith(
      map,
      'comms-mesh-area-dim',
      expect.any(Boolean),
    )
    expect(spies.outline.onStyleLoaded).toHaveBeenCalledOnce()
    expect(spies.applyBasemapLayers).toHaveBeenCalledOnce()
    expect(spies.applyTileVersion).toHaveBeenCalledOnce()
  })

  it('changes with the theme, once there is a map', async () => {
    const { map, create } = mountMap()
    useThemeStore().setMapTheme('light')
    await nextTick()
    expect(map.setStyle).not.toHaveBeenCalled()
    create()
    useThemeStore().setMapTheme('night')
    await nextTick()
    expect(map.setStyle).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining('night'),
      expect.anything(),
    )
    expect(spies.outline.onStyleReplaced).toHaveBeenCalledOnce()
  })

  it('lets go of its map when it closes', () => {
    const { wrapper, map, create } = mountMap()
    create()
    expect(spies.mapGetters.map((getMap) => getMap())).toEqual([map, map, map])
    wrapper.unmount()
    expect(spies.meshDetach).toHaveBeenCalledOnce()
    expect(spies.mapGetters.map((getMap) => getMap())).toEqual([null, null, null])
  })

  it('has no accessibility violations', async () => {
    // The window it is always in.
    const zoomedArea = document.createElement('section')
    zoomedArea.setAttribute('aria-label', 'Zoomed area')
    zoomedArea.append(mountMap().wrapper.element)
    expect(await axe(zoomedArea)).toHaveNoViolations()
  })
})
