import type { Map as MapLibreMap } from 'maplibre-gl'
import { onScopeDispose, ref, shallowRef, type Ref } from 'vue'
import {
  RectangleDrawHandler,
  type LngLatBounds,
} from '@sentinel/map-kit/utils/rectangleDrawHandler'
import type { MapEdges } from '@sentinel/meshcore/map/mapFraming'

/** Put on the map's container while an area is drawn. Its cursor is set in CommsMeshArea. */
export const DRAWING_CLASS = 'map-container--drawing'
/** An area smaller than this on screen was a slip of the hand, not a choice. */
const SMALLEST_AREA_PX = 12
/** Where Enter draws: elsewhere, as in a message being written, it keeps its own meaning. */
const ENTER_DRAWS_IN = '.map-container, .icon-rail'

/** What drawing an area needs from its host. */
export interface MeshAreaDrawingOptions {
  /** What covers each edge of the map, so that Enter takes the middle of what can be seen. */
  coveredEdges: () => MapEdges
  onDrawn: (bounds: LngLatBounds) => void
}

/** Drawing one area on a map: by a drag, by a click on two corners, or with Enter. */
export function useMeshAreaDrawing({ coveredEdges, onDrawn }: MeshAreaDrawingOptions): {
  isDrawing: Ref<boolean>
  /** The area as it is dragged out, or null when none is. */
  preview: Ref<LngLatBounds | null>
  attach: (map: MapLibreMap) => void
  detach: () => void
  start: () => void
  cancel: () => void
} {
  const isDrawing = ref(false)
  const preview = shallowRef<LngLatBounds | null>(null)
  let drawing: { map: MapLibreMap; handler: RectangleDrawHandler } | null = null
  let wasTooSmall = false

  function isTooSmall(map: MapLibreMap, { west, south, east, north }: LngLatBounds): boolean {
    const topLeft = map.project([west, north])
    const bottomRight = map.project([east, south])
    return (
      Math.abs(bottomRight.x - topLeft.x) < SMALLEST_AREA_PX ||
      Math.abs(bottomRight.y - topLeft.y) < SMALLEST_AREA_PX
    )
  }

  function attach(map: MapLibreMap): void {
    const handler = new RectangleDrawHandler(map, {
      onComplete: (bounds) => {
        wasTooSmall = isTooSmall(map, bounds)
        if (!wasTooSmall) onDrawn(bounds)
      },
      onPreview: (bounds) => {
        preview.value = bounds
      },
      onArmedChange: (isArmed) => {
        if (!isArmed && wasTooSmall) {
          wasTooSmall = false
          handler.arm()
          return
        }
        isDrawing.value = isArmed
        map.getContainer().classList.toggle(DRAWING_CLASS, isArmed)
      },
    })
    drawing = { map, handler }
  }

  /** The middle third of what can be seen of the map. */
  function middleOf(map: MapLibreMap): LngLatBounds {
    const { clientWidth, clientHeight } = map.getContainer()
    const { top, right, bottom, left } = coveredEdges()
    const thirdWidth = (clientWidth - left - right) / 3
    const thirdHeight = (clientHeight - top - bottom) / 3
    const southWest = map.unproject([left + thirdWidth, clientHeight - bottom - thirdHeight])
    const northEast = map.unproject([clientWidth - right - thirdWidth, top + thirdHeight])
    return {
      west: southWest.lng,
      south: southWest.lat,
      east: northEast.lng,
      north: northEast.lat,
    }
  }

  function onKeydown(event: KeyboardEvent): void {
    // A held Enter may be the one that pressed the button to start.
    if (event.key !== 'Enter' || event.repeat || !isDrawing.value || !drawing) return
    const target = event.target as Element
    if (target !== document.body && !target.closest(ENTER_DRAWS_IN)) return
    // Before it presses the button again, which would cancel.
    event.preventDefault()
    event.stopPropagation()
    const { map } = drawing
    cancel()
    onDrawn(middleOf(map))
  }
  window.addEventListener('keydown', onKeydown, { capture: true })

  function start(): void {
    drawing?.handler.arm()
  }

  function cancel(): void {
    drawing?.handler.cancel()
  }

  function detach(): void {
    cancel()
    drawing = null
  }

  onScopeDispose(() => {
    window.removeEventListener('keydown', onKeydown, { capture: true })
    detach()
  })

  return { isDrawing, preview, attach, detach, start, cancel }
}
