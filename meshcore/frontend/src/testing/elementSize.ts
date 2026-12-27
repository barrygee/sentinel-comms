import { vi } from 'vitest'

/** Stands in for the layout jsdom hasn't got: every element is this size (px), and observers hear of changes. */
export function fakeElementSize(width: number, height: number) {
  const size = { width, height }
  const observers = new Set<() => void>()
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(() => size.width)
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(() => size.height)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private readonly onResize: () => void) {}
      observe(): void {
        observers.add(this.onResize)
      }
      disconnect(): void {
        observers.delete(this.onResize)
      }
    },
  )
  return {
    resize(changed: Partial<typeof size>): void {
      Object.assign(size, changed)
      observers.forEach((onResize) => onResize())
    },
    observerCount: () => observers.size,
  }
}
