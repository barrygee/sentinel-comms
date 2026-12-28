import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { useScreenSize } from './useScreenSize'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('useScreenSize', () => {
  it('is the page’s size, as it changes', () => {
    vi.stubGlobal('innerWidth', 1280)
    vi.stubGlobal('innerHeight', 720)
    let screenSize!: ReturnType<typeof useScreenSize>
    const wrapper = mount({
      setup() {
        screenSize = useScreenSize()
        return () => null
      },
    })
    expect(screenSize.value).toEqual({ width: 1280, height: 720 })
    vi.stubGlobal('innerWidth', 375)
    window.dispatchEvent(new Event('resize'))
    expect(screenSize.value).toEqual({ width: 375, height: 720 })
    wrapper.unmount()
  })
})
