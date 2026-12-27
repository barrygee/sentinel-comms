import { onScopeDispose, ref, watch, type Ref } from 'vue'

/** An element's inner size (px), kept up to date; zero until it is on the page. */
export function useElementSize(element: Ref<HTMLElement | null | undefined>): {
  width: Ref<number>
  height: Ref<number>
} {
  const width = ref(0)
  const height = ref(0)

  function measure(): void {
    width.value = element.value?.clientWidth ?? 0
    height.value = element.value?.clientHeight ?? 0
  }
  const observer = new ResizeObserver(measure)
  watch(
    element,
    (current) => {
      observer.disconnect()
      if (current) observer.observe(current)
      measure()
    },
    { immediate: true, flush: 'post' },
  )
  onScopeDispose(() => observer.disconnect())
  return { width, height }
}
