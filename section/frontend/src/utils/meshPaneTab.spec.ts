import { describe, expect, it } from 'vitest'
import { MESH_PANES, meshPaneOfTab } from './meshPaneTab'

describe('meshPaneOfTab', () => {
  it('reads the pane from its rail button’s id', () => {
    expect(MESH_PANES.map((pane) => meshPaneOfTab(`mesh:${pane}`))).toEqual([
      'traffic',
      'channels',
      'direct',
      'nodes',
    ])
  })

  it.each(['mesh', 'mesh:', 'mesh:moon', 'traffic', 'aprs:all', ''])(
    'names no pane for %j',
    (tabId) => {
      expect(meshPaneOfTab(tabId)).toBeNull()
    },
  )
})
