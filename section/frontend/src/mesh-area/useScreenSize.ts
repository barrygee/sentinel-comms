import { useWindowEvent } from '@sentinel/ui/composables/useWindowEvent'
import { ref, type Ref } from 'vue'

/** The size of the page (px). */
export interface ScreenSize {
  width: number
  height: number
}

/** The size of the whole page on screen (px), kept up to date. */
export function useScreenSize(): Ref<ScreenSize> {
  const measure = (): ScreenSize => ({ width: window.innerWidth, height: window.innerHeight })
  const screenSize = ref(measure())
  useWindowEvent('resize', () => {
    screenSize.value = measure()
  })
  return screenSize
}
