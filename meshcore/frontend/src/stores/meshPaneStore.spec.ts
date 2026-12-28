import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useMeshPaneStore } from './meshPaneStore'

/** Which list is beside the map. What matters: one at a time, and its button shuts it again. */

describe('useMeshPaneStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('leaves the map the room to begin with', () => {
    expect(useMeshPaneStore().openPane).toBeNull()
  })

  it('opens one pane in another’s place, and shuts the one that is open', () => {
    const pane = useMeshPaneStore()
    pane.togglePane('traffic')
    expect(pane.openPane).toBe('traffic')
    pane.togglePane('direct')
    expect(pane.openPane).toBe('direct')
    pane.togglePane('direct')
    expect(pane.openPane).toBeNull()
  })
})
