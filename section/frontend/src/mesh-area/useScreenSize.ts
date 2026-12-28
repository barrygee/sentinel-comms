import { useWindowEvent } from '@sentinel/ui/composables/useWindowEvent'
import { ref, type Ref } from 'vue'
import type { FloatingRoom } from './floatingBox'

/** The size of the whole page on screen (px), kept up to date. */
export function useScreenSize(): Ref<FloatingRoom> {
  const measure = (): FloatingRoom => ({ width: window.innerWidth, height: window.innerHeight })
  const screenSize = ref(measure())
  useWindowEvent('resize', () => {
    screenSize.value = measure()
  })
  return screenSize
}
