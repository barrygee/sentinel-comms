import { afterEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import { fakeElementSize } from '../testing/elementSize'
import { useElementSize } from './useElementSize'

/** An element's size. What matters: it follows the element, and lets go of one that has gone. */
describe('useElementSize', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('is zero until there is an element, then follows its size', async () => {
    const layout = fakeElementSize(300, 200)
    const element = ref<HTMLElement | null>(null)
    const scope = effectScope()
    const { width, height } = scope.run(() => useElementSize(element))!
    expect([width.value, height.value]).toEqual([0, 0])
    element.value = document.createElement('div')
    await nextTick()
    expect([width.value, height.value]).toEqual([300, 200])
    layout.resize({ width: 500 })
    expect([width.value, height.value]).toEqual([500, 200])
    element.value = null
    await nextTick()
    expect([width.value, height.value]).toEqual([0, 0])
    expect(layout.observerCount()).toBe(0)
    scope.stop()
  })

  it('stops watching when its owner goes', () => {
    const layout = fakeElementSize(300, 200)
    const scope = effectScope()
    scope.run(() => useElementSize(ref(document.createElement('div'))))
    expect(layout.observerCount()).toBe(1)
    scope.stop()
    expect(layout.observerCount()).toBe(0)
  })
})
