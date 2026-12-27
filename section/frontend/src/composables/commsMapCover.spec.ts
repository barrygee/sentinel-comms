import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  MAP_FOOT_COVER,
  MAP_SIDE_COVER,
  commsMapCoveredEdges,
  isSidebarBesideMap,
  isSidebarOverMap,
} from './commsMapCover'

/**
 * What covers the COMMS map. What matters: what is shown on the map is framed
 * clear of the sidebar beside it, the mesh's panel along its foot and the chat on its right.
 */

function setWidth(width: 'phone' | 'desktop'): void {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(min-width: 769px)' && width === 'desktop',
  }))
}

describe('commsMapCover', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    document.body.removeAttribute('data-sidebar-open')
    document.documentElement.removeAttribute('style')
  })

  it('knows the sidebar is over the map on a phone, and beside it on a desktop', () => {
    setWidth('phone')
    expect(isSidebarOverMap()).toBe(true)
    setWidth('desktop')
    expect(isSidebarOverMap()).toBe(false)
  })

  it.each([
    ['an open sidebar beside the map', 'desktop', true, 430],
    ['a closed sidebar', 'desktop', false, 0],
    ['a sidebar over the map, which is about to go', 'phone', true, 0],
  ] as const)('counts %s', (_label, width, isOpen, left) => {
    setWidth(width)
    document.body.toggleAttribute('data-sidebar-open', isOpen)
    expect(commsMapCoveredEdges()).toEqual({ top: 60, right: 44, bottom: 60, left })
    expect(isSidebarBesideMap()).toBe(left > 0)
  })

  it('counts the mesh’s panel and chat, at the sizes they have now', () => {
    setWidth('desktop')
    document.documentElement.style.setProperty(MAP_FOOT_COVER, '300px')
    document.documentElement.style.setProperty(MAP_SIDE_COVER, '400px')
    expect(commsMapCoveredEdges()).toEqual({ top: 60, right: 444, bottom: 360, left: 0 })
  })
})
