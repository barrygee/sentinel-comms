import type { Map as MapLibreMap } from 'maplibre-gl'
import { computed, onScopeDispose, shallowRef, watch, type ComputedRef, type Ref } from 'vue'
import { MeshAreaLayer, type MeshAreaBounds } from '@sentinel/meshcore/map/MeshAreaLayer'
import { MESH_PALETTES, type MeshGround } from '@sentinel/meshcore/map/meshPalette'
import { commsMapCoveredEdges } from '../composables/commsMapCover'
import { useCommsStore } from '../stores/comms'
import type { FloatingBox, PlacedBox } from './floatingBox'
import { useMeshAreaDrawing } from './useMeshAreaDrawing'

/** What the area on the mesh's map needs from its host. */
export interface MeshAreaOptions {
  /** Whether the mesh is on show, and with it the area. */
  isShown: Ref<boolean>
  ground: Ref<MeshGround>
}

/** An area of the mesh's map that a second, live map shows closer up. */
export interface MeshArea {
  /** The area the second map is to show, or null when there is none. New each time one is drawn. */
  framed: Ref<MeshAreaBounds | null>
  isDrawing: Ref<boolean>
  isOpen: ComputedRef<boolean>
  start: () => void
  /** Start drawing, or give up. */
  toggleDrawing: () => void
  /** Take in what the second map shows now, for its outline: it can be moved. */
  showView: (bounds: MeshAreaBounds) => void
  /** Keep what the second map shows, now that it has stopped moving. */
  keepView: (bounds: MeshAreaBounds) => void
  close: () => void
  /** Where the outline on the main map is on the page (px), or null while there is none to resize. */
  outlineBox: Ref<FloatingBox | null>
  /** Outline this part of the page instead, while the area is resized on the main map. */
  previewResize: (outline: FloatingBox) => void
  /** Show the area as resized, in a window now at `windowBox`. */
  finishResize: (windowBox: PlacedBox) => void
  /** Where an area is on the page (px), or null before the map is there. */
  pageBoxOf: (bounds: MeshAreaBounds) => FloatingBox | null
  attach: (map: MapLibreMap) => void
  /** Call after every style load, which drops the outline. */
  onStyleLoaded: (map: MapLibreMap) => void
  detach: () => void
}

export function useMeshArea({ isShown, ground }: MeshAreaOptions): MeshArea {
  const commsStore = useCommsStore()
  const framed = shallowRef<MeshAreaBounds | null>(commsStore.meshArea.bounds)
  const view = shallowRef<MeshAreaBounds | null>(null)
  /** The area as its corner is dragged, or null when none is. */
  const resized = shallowRef<MeshAreaBounds | null>(null)
  const outlineBox = shallowRef<FloatingBox | null>(null)
  let map: MapLibreMap | null = null
  let layer: MeshAreaLayer | null = null

  const drawing = useMeshAreaDrawing({
    coveredEdges: commsMapCoveredEdges,
    onDrawn: (bounds) => {
      // The window opens in the new area's shape, wherever the last one was.
      commsStore.setMeshArea(bounds, null)
      view.value = null
      framed.value = bounds
    },
  })
  /** The area being drawn, or the one the second map shows when its outline is wanted. */
  const outlined = computed(() => {
    if (drawing.preview.value) return drawing.preview.value
    if (!commsStore.meshArea.isOutlineShown) return null
    return resized.value ?? view.value ?? framed.value
  })

  let outlineFrame: number | null = null
  function drawOutline(): void {
    outlineFrame ??= requestAnimationFrame(() => {
      outlineFrame = null
      layer?.setArea(outlined.value)
    })
  }
  /** Follow the outline over the page, as the area or the map under it moves. */
  function measureOutline(): void {
    const canResize = isShown.value && outlined.value && !drawing.isDrawing.value
    outlineBox.value = canResize ? pageBoxOf(outlined.value!) : null
  }
  watch(outlined, drawOutline)
  watch([outlined, isShown, drawing.isDrawing], measureOutline)

  watch(isShown, (shown) => {
    layer?.setVisible(shown)
    if (shown) framed.value = commsStore.meshArea.bounds
    else drawing.cancel()
  })

  function attach(createdMap: MapLibreMap): void {
    map = createdMap
    drawing.attach(createdMap)
    createdMap.on('move', measureOutline)
    measureOutline()
  }

  function onStyleLoaded(loadedMap: MapLibreMap): void {
    layer ??= new MeshAreaLayer(loadedMap)
    layer.draw(MESH_PALETTES[ground.value])
    layer.setVisible(isShown.value)
    drawOutline()
  }

  function detach(): void {
    if (outlineFrame !== null) cancelAnimationFrame(outlineFrame)
    outlineFrame = null
    drawing.detach()
    layer = null
    map?.off('move', measureOutline)
    map = null
    outlineBox.value = null
  }
  onScopeDispose(detach)

  function pageBoxOf({ west, south, east, north }: MeshAreaBounds): FloatingBox | null {
    if (!map) return null
    const { left, top } = map.getContainer().getBoundingClientRect()
    const topLeft = map.project([west, north])
    const bottomRight = map.project([east, south])
    return {
      left: left + topLeft.x,
      top: top + topLeft.y,
      width: Math.abs(bottomRight.x - topLeft.x),
      height: Math.abs(bottomRight.y - topLeft.y),
    }
  }

  function boundsAt({ left, top, width, height }: FloatingBox): MeshAreaBounds | null {
    if (!map) return null
    const container = map.getContainer().getBoundingClientRect()
    const northWest = map.unproject([left - container.left, top - container.top])
    const southEast = map.unproject([left + width - container.left, top + height - container.top])
    return { west: northWest.lng, south: southEast.lat, east: southEast.lng, north: northWest.lat }
  }

  function finishResize(windowBox: PlacedBox): void {
    if (!resized.value) return
    commsStore.setMeshArea(resized.value, windowBox)
    view.value = null
    framed.value = resized.value
    resized.value = null
  }

  return {
    framed,
    isDrawing: drawing.isDrawing,
    isOpen: computed(() => isShown.value && framed.value !== null),
    start: drawing.start,
    toggleDrawing: () => (drawing.isDrawing.value ? drawing.cancel() : drawing.start()),
    showView: (bounds) => {
      view.value = bounds
    },
    keepView: (bounds) => commsStore.setMeshArea(bounds, commsStore.meshArea.box),
    close: () => {
      commsStore.setMeshArea(null, null)
      framed.value = null
      view.value = null
    },
    outlineBox,
    previewResize: (outline) => {
      resized.value = boundsAt(outline)
      // Now, for a corner that is let go of at once.
      measureOutline()
    },
    finishResize,
    pageBoxOf,
    attach,
    onStyleLoaded,
    detach,
  }
}
