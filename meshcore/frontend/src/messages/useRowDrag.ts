import { computed, onScopeDispose, ref, type ComputedRef } from 'vue'

/** Where a dragged row would land: a line is drawn on that side of this row. */
export interface RowDropPlace {
  key: string
  side: 'before' | 'after'
}

/**
 * Drag a row to another place among its group by a grip on it. The rows stay put until it is let
 * go, or the grip would lose the pointer as its row moved.
 *
 * @param elementOf a row's element by its key
 * @param drop carry out a move to another place in the group
 */
export function useRowDrag(
  elementOf: (key: string) => HTMLElement | undefined,
  drop: (key: string, toIndex: number) => void,
): {
  draggedKey: ComputedRef<string | null>
  dropPlace: ComputedRef<RowDropPlace | null>
  start: (event: PointerEvent, key: string, group: readonly string[]) => void
} {
  const drag = ref<{ key: string; group: readonly string[]; toIndex: number } | null>(null)
  let stopListening: (() => void) | undefined

  function placeAt(pointerY: number, key: string, group: readonly string[]): number {
    return group.filter((other) => {
      if (other === key) return false
      const box = elementOf(other)?.getBoundingClientRect()
      return box !== undefined && box.top + box.height / 2 < pointerY
    }).length
  }

  function start(event: PointerEvent, key: string, group: readonly string[]): void {
    if (event.button !== 0) return
    // Or the text of the rows would be selected.
    event.preventDefault()
    stopListening?.()
    const grip = event.currentTarget as HTMLElement
    grip.setPointerCapture(event.pointerId)
    let toIndex = group.indexOf(key)
    drag.value = { key, group, toIndex }

    function follow({ clientY }: PointerEvent): void {
      toIndex = placeAt(clientY, key, group)
      drag.value = { key, group, toIndex }
      elementOf(group[toIndex]!)?.scrollIntoView({ block: 'nearest' })
    }
    function letGo(): void {
      stopListening?.()
      if (toIndex !== group.indexOf(key)) drop(key, toIndex)
    }
    const cancel = (): void => stopListening?.()
    grip.addEventListener('pointermove', follow)
    grip.addEventListener('pointerup', letGo)
    grip.addEventListener('pointercancel', cancel)
    stopListening = () => {
      grip.removeEventListener('pointermove', follow)
      grip.removeEventListener('pointerup', letGo)
      grip.removeEventListener('pointercancel', cancel)
      stopListening = undefined
      drag.value = null
    }
  }
  onScopeDispose(() => stopListening?.())

  const dropPlace = computed<RowDropPlace | null>(() => {
    if (drag.value === null) return null
    const { key, group, toIndex } = drag.value
    const fromIndex = group.indexOf(key)
    if (toIndex === fromIndex) return null
    return { key: group[toIndex]!, side: toIndex > fromIndex ? 'after' : 'before' }
  })
  return { draggedKey: computed(() => drag.value?.key ?? null), dropPlace, start }
}
