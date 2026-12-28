import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { useMeshMessagesStore } from '@sentinel/meshcore/stores/meshMessagesStore'
import { ALICE_KEY, meshMessage, meshSending } from '@sentinel/meshcore/testing/meshFixtures'
import { provideFakeRadio } from '@sentinel/shell-api/testing/fakeRadio'
import { commsSidebarFilter } from './commsSidebarFilter'
import { useCommsStore } from './stores/comms'
import CommsFilterSubTabIcon from './CommsFilterSubTabIcon.vue'

vi.mock('@sentinel/shell-api/services/settingsApi', () => ({ put: vi.fn(), getNamespace: vi.fn() }))
import * as settingsApi from '@sentinel/shell-api/services/settingsApi'

/**
 * Comms's FILTER rail: MESH, APRS and REPEATERS as peers. APRS is a parent whose
 * types (ALL first, as Air, Sea and Space have) open beneath it as nested
 * sub-buttons while APRS is the layer. Choosing APRS starts on ALL APRS;
 * choosing it again folds or opens the types. An APRS type both narrows APRS
 * to that type and makes APRS the layer drawn.
 */

const APRS_TAB_IDS = ['aprs:all', 'aprs:station', 'aprs:weather', 'aprs:object', 'aprs:telemetry']
const OPEN_RAIL = ['mesh', 'aprs', ...APRS_TAB_IDS, 'repeaters']
const FOLDED_RAIL = ['mesh', 'aprs', 'repeaters']

const railIds = () => commsSidebarFilter.tabs().map((tab) => tab.id)

describe('commsSidebarFilter', () => {
  let withdrawRadio: (() => void) | null = null

  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
    vi.mocked(settingsApi.put).mockReset().mockResolvedValue(undefined)
  })
  afterEach(() => {
    withdrawRadio?.()
    withdrawRadio = null
  })

  it('shows MESH, APRS with every type nested beneath it, then REPEATERS, while APRS is the layer', () => {
    useCommsStore().selectLayer('aprs')
    expect(commsSidebarFilter.tabs()).toEqual([
      { id: 'mesh', label: 'MESH' },
      { id: 'aprs', label: 'APRS' },
      { id: 'aprs:all', label: 'ALL APRS', nested: true },
      { id: 'aprs:station', label: 'STATIONS', nested: true },
      { id: 'aprs:weather', label: 'WEATHER', nested: true },
      { id: 'aprs:object', label: 'OBJECTS & ITEMS', nested: true },
      { id: 'aprs:telemetry', label: 'TELEMETRY', nested: true },
      { id: 'repeaters', label: 'REPEATERS' },
    ])
    expect(commsSidebarFilter.icon).toBe(CommsFilterSubTabIcon)
  })

  it('shows only MESH, APRS and REPEATERS, none nested, while REPEATERS is the layer', () => {
    useCommsStore().selectLayer('repeaters')
    expect(commsSidebarFilter.tabs()).toEqual([
      { id: 'mesh', label: 'MESH' },
      { id: 'aprs', label: 'APRS' },
      { id: 'repeaters', label: 'REPEATERS' },
    ])
  })

  describe('MESH', () => {
    const MESH_RAIL = ['mesh', 'mesh:channels', 'mesh:direct', 'aprs', 'repeaters']
    const litIds = () => railIds().filter((id) => commsSidebarFilter.isActive(id))

    it('has CHANNELS and DIRECT nested beneath it while it is the layer, with its chat shut', () => {
      commsSidebarFilter.select('mesh')
      expect(useCommsStore().activeLayer).toBe('mesh')
      expect(commsSidebarFilter.tabs().slice(0, 3)).toEqual([
        { id: 'mesh', label: 'MESH' },
        { id: 'mesh:channels', label: 'CHANNELS', nested: true, unread: 0 },
        { id: 'mesh:direct', label: 'DIRECT', nested: true, unread: 0 },
      ])
      expect(railIds()).toEqual(MESH_RAIL)
      expect(litIds()).toEqual(['mesh'])
    })

    it('says how much is unread in each', () => {
      commsSidebarFilter.select('mesh')
      const messages = useMeshMessagesStore()
      messages.receive([meshMessage(1)], meshSending())
      messages.messages = [
        meshMessage(4, { channelName: null, peerPublicKey: ALICE_KEY }),
        meshMessage(3),
        meshMessage(2),
      ]
      expect(commsSidebarFilter.tabs().map(({ unread }) => unread)).toEqual([
        undefined,
        2,
        1,
        undefined,
        undefined,
      ])
    })

    it('opens one kind at a time in the pane, and shuts it when it is chosen again', () => {
      commsSidebarFilter.select('mesh')
      vi.mocked(settingsApi.put).mockClear()
      commsSidebarFilter.select('mesh:channels')
      expect(litIds()).toEqual(['mesh', 'mesh:channels'])
      expect(commsSidebarFilter.hasPane!()).toBe(true)
      commsSidebarFilter.select('mesh:direct')
      expect(litIds()).toEqual(['mesh', 'mesh:direct'])
      commsSidebarFilter.select('mesh:direct')
      expect(litIds()).toEqual(['mesh'])
      expect(commsSidebarFilter.hasPane!()).toBe(false)
      // The layer is the same throughout, so there is nothing to save.
      expect(settingsApi.put).not.toHaveBeenCalled()
    })

    it.each(['mesh', 'repeaters'])('shows the whole map when MESH is chosen from %s', (from) => {
      commsSidebarFilter.select('mesh')
      commsSidebarFilter.select('mesh:channels')
      commsSidebarFilter.select(from)
      commsSidebarFilter.select('mesh')
      expect(commsSidebarFilter.hasPane!()).toBe(false)
    })
  })

  it.each([
    ['mesh', false],
    ['aprs', true],
    ['repeaters', true],
  ] as const)('has a pane for %s: %s', (layer, hasPane) => {
    useCommsStore().selectLayer(layer)
    expect(commsSidebarFilter.hasPane!()).toBe(hasPane)
  })

  it('has a pane on MESH for a zoomed area pinned in it', () => {
    const store = useCommsStore()
    store.selectLayer('mesh')
    store.meshAreaNeedsPane = true
    expect(commsSidebarFilter.hasPane!()).toBe(true)
  })

  it('keeps every APRS button usable with no receiver, as AIR does', () => {
    useCommsStore().selectLayer('aprs')
    // A radio merely decoding is not the designated receiver; the map's
    // notice explains that, so the buttons are neither disabled nor relabelled.
    withdrawRadio = provideFakeRadio({ activeDecoders: { aprs: 2 } }).withdraw
    const tabs = commsSidebarFilter.tabs()
    expect(tabs).toHaveLength(OPEN_RAIL.length)
    expect(tabs.some((tab) => tab.disabled)).toBe(false)
    expect(tabs.map((tab) => tab.label)).not.toContain('APRS — NO SDR SET')
  })

  it('choosing APRS from REPEATERS draws APRS on ALL APRS with the types open, and saves it', () => {
    commsSidebarFilter.select('aprs:weather')
    commsSidebarFilter.select('repeaters')
    vi.mocked(settingsApi.put).mockClear()

    commsSidebarFilter.select('aprs')

    const comms = useCommsStore()
    expect(comms.activeLayer).toBe('aprs')
    // ALL APRS is chosen for the operator, not the type they last left on.
    expect(comms.aprsCategory).toBe('all')
    expect(railIds()).toEqual(OPEN_RAIL)
    expect(settingsApi.put).toHaveBeenLastCalledWith('comms', 'defaultLayers', ['aprs'])
  })

  it('choosing APRS from REPEATERS opens types the operator had folded', () => {
    commsSidebarFilter.select('aprs')
    commsSidebarFilter.select('aprs')
    expect(useCommsStore().aprsTypesExpanded).toBe(false)
    commsSidebarFilter.select('repeaters')

    commsSidebarFilter.select('aprs')
    expect(useCommsStore().aprsTypesExpanded).toBe(true)
    expect(railIds()).toEqual(OPEN_RAIL)
  })

  it('choosing APRS again while it is shown folds the types, then opens them, keeping the chosen type', () => {
    commsSidebarFilter.select('aprs:telemetry')
    vi.mocked(settingsApi.put).mockClear()

    commsSidebarFilter.select('aprs')
    expect(railIds()).toEqual(FOLDED_RAIL)
    // Folding is not deselecting: APRS stays drawn on the same type, and
    // nothing new needs saving.
    const comms = useCommsStore()
    expect(comms.activeLayer).toBe('aprs')
    expect(comms.aprsCategory).toBe('telemetry')
    expect(commsSidebarFilter.isActive('aprs')).toBe(true)
    expect(settingsApi.put).not.toHaveBeenCalled()

    commsSidebarFilter.select('aprs')
    expect(railIds()).toEqual(OPEN_RAIL)
    expect(comms.aprsCategory).toBe('telemetry')
  })

  it('picking ALL APRS while it is already shown leaves the types open', () => {
    commsSidebarFilter.select('aprs:all')
    commsSidebarFilter.select('aprs:all')
    expect(useCommsStore().aprsTypesExpanded).toBe(true)
    expect(railIds()).toEqual(OPEN_RAIL)
  })

  it('picking an APRS type draws APRS narrowed to it, lights it and APRS, and saves the layer', () => {
    commsSidebarFilter.select('aprs:weather')
    const comms = useCommsStore()
    expect(comms.activeLayer).toBe('aprs')
    expect(comms.aprsCategory).toBe('weather')
    expect(APRS_TAB_IDS.filter((id) => commsSidebarFilter.isActive(id))).toEqual(['aprs:weather'])
    expect(commsSidebarFilter.isActive('aprs')).toBe(true)
    expect(commsSidebarFilter.isActive('repeaters')).toBe(false)
    expect(settingsApi.put).toHaveBeenLastCalledWith('comms', 'defaultLayers', ['aprs'])
  })

  it('lights only REPEATERS while repeaters are drawn, and keeps the APRS type for later', () => {
    commsSidebarFilter.select('aprs:object')
    commsSidebarFilter.select('repeaters')
    expect(commsSidebarFilter.isActive('repeaters')).toBe(true)
    expect(commsSidebarFilter.isActive('aprs')).toBe(false)
    expect(APRS_TAB_IDS.some((id) => commsSidebarFilter.isActive(id))).toBe(false)
    expect(useCommsStore().aprsCategory).toBe('object')
    expect(settingsApi.put).toHaveBeenLastCalledWith('comms', 'defaultLayers', ['repeaters'])
  })

  it('treats an unknown APRS type as a plain layer id, changing no type', () => {
    expect(commsSidebarFilter.isActive('aprs:moon')).toBe(false)
    expect(useCommsStore().aprsCategory).toBe('all')
  })
})
