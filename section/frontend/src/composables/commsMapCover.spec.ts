import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  commsMapCoveredEdges,
  isSidebarBesideMap,
  isSidebarOverMap,
  uncoverMap,
} from './commsMapCover'

/**
 * What covers the COMMS map. What matters: what is shown on the map is framed
 * clear of the sidebar beside it, and a sidebar over it can be put away.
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

  it.each([
    ['puts the sidebar away where it covers the map', 'phone', 1],
    ['leaves the sidebar where it is beside the map', 'desktop', 0],
  ] as const)('%s', (_label, width, expectedRequests) => {
    setWidth(width)
    const hideRequested = vi.fn()
    document.addEventListener('sentinel:hide-sidebar', hideRequested)
    uncoverMap()
    document.removeEventListener('sentinel:hide-sidebar', hideRequested)
    expect(hideRequested).toHaveBeenCalledTimes(expectedRequests)
  })
})
