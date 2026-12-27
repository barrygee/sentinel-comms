import { afterEach, describe, expect, it, vi } from 'vitest'
import { COMMS_MESH_PANEL_ID, commsMapCoveredEdges, isSidebarOverMap } from './commsMapCover'

/**
 * What covers the COMMS map. What matters: what is shown on the map is framed
 * clear of the sidebar beside it and of the mesh's panel along its foot.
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
    document.body.innerHTML = ''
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
  })

  it('counts the mesh’s panel, at the height it has now', () => {
    setWidth('desktop')
    const panel = document.createElement('section')
    panel.id = COMMS_MESH_PANEL_ID
    Object.defineProperty(panel, 'offsetHeight', { value: 300 })
    document.body.append(panel)
    expect(commsMapCoveredEdges().bottom).toBe(360)
  })
})
