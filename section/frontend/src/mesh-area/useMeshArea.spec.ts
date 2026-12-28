import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { effectScope, nextTick, ref, type EffectScope } from 'vue'
import { MeshAreaLayer } from '@sentinel/meshcore/map/MeshAreaLayer'
import { MESH_PALETTES, type MeshGround } from '@sentinel/meshcore/map/meshPalette'
import { useCommsStore } from '../stores/comms'
import { fakeAreaMap } from '../testing/fakeAreaMap'
import { useMeshArea, type MeshArea } from './useMeshArea'

/** The area on the main map: its outline, and what is kept of it. */

const SAVED = { west: 1, south: 55, east: 2, north: 56 }
const MOVED = { west: 3, south: 55, east: 4, north: 56 }
const BOX = { left: 1, top: 2, width: 300, height: 250 }

let scope: EffectScope
let map: ReturnType<typeof fakeAreaMap>
const isShown = ref(true)
/** The outline's layer, which the fake map can't hold. */
let setArea: MockInstance<MeshAreaLayer['setArea']>
let setVisible: MockInstance<MeshAreaLayer['setVisible']>
let draw: MockInstance<MeshAreaLayer['draw']>
let frames: Map<number, () => void>

function useArea(): MeshArea {
  return scope.run(() => useMeshArea({ isShown, ground: ref<MeshGround>('night') }))!
}
function runFrames(): void {
  const waiting = [...frames.values()]
  frames.clear()
  waiting.forEach((runFrame) => runFrame())
}
/** The outline drawn last. */
const outline = () => setArea.mock.lastCall?.[0]

beforeEach(() => {
  setActivePinia(createPinia())
  localStorage.clear()
  isShown.value = true
  setArea = vi.spyOn(MeshAreaLayer.prototype, 'setArea').mockReturnValue(undefined)
  setVisible = vi.spyOn(MeshAreaLayer.prototype, 'setVisible').mockReturnValue(undefined)
  draw = vi.spyOn(MeshAreaLayer.prototype, 'draw').mockReturnValue(undefined)
  frames = new Map()
  let lastFrame = 0
  vi.stubGlobal('requestAnimationFrame', (runFrame: () => void) => {
    frames.set(++lastFrame, runFrame)
    return lastFrame
  })
  vi.stubGlobal('cancelAnimationFrame', (frame: number) => frames.delete(frame))
  map = fakeAreaMap()
  scope = effectScope()
})
afterEach(() => {
  scope.stop()
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
})

describe('useMeshArea', () => {
  it('opens an area that is drawn, letting go of where the last one’s window was', () => {
    const store = useCommsStore()
    store.setMeshArea(SAVED, BOX)
    const area = useArea()
    expect(area.framed.value).toEqual(SAVED)
    area.attach(map.asMap)
    area.toggleDrawing()
    expect(area.isDrawing.value).toBe(true)
    map.drag([300, 100], [500, 200])
    const drawn = { west: 3, south: 58, east: 5, north: 59 }
    expect(area.framed.value).toEqual(drawn)
    expect(store.meshArea).toMatchObject({ bounds: drawn, box: null })
    expect(area.isDrawing.value).toBe(false)
  })

  it('gives up drawing when asked to draw again', () => {
    const area = useArea()
    area.attach(map.asMap)
    area.start()
    area.toggleDrawing()
    expect(area.isDrawing.value).toBe(false)
    expect(area.isOpen.value).toBe(false)
  })

  it('outlines only what is being drawn, until asked for what the window shows', async () => {
    const store = useCommsStore()
    store.setMeshArea(SAVED, BOX)
    const area = useArea()
    area.attach(map.asMap)
    area.onStyleLoaded(map.asMap)
    runFrames()
    expect(outline()).toBeNull()
    area.start()
    map.point('pointerdown', 100, 100)
    map.point('pointermove', 200, 200)
    await nextTick()
    runFrames()
    expect(outline()).toEqual({ west: 1, south: 58, east: 2, north: 59 })
    area.toggleDrawing()
    await nextTick()
    runFrames()
    expect(outline()).toBeNull()

    store.setMeshAreaOutlineShown(true)
    await nextTick()
    runFrames()
    expect(outline()).toEqual(SAVED)
    store.setMeshAreaOutlineShown(false)
    await nextTick()
    runFrames()
    expect(outline()).toBeNull()
  })

  it('outlines what the window shows, or what is being drawn, once a frame', async () => {
    useCommsStore().setMeshArea(SAVED, BOX)
    useCommsStore().setMeshAreaOutlineShown(true)
    const area = useArea()
    area.attach(map.asMap)
    area.onStyleLoaded(map.asMap)
    expect(draw).toHaveBeenCalledExactlyOnceWith(MESH_PALETTES.night)
    runFrames()
    expect(outline()).toEqual(SAVED)

    area.showView(SAVED)
    await nextTick()
    area.showView(MOVED)
    await nextTick()
    expect(frames.size).toBe(1)
    runFrames()
    expect(outline()).toEqual(MOVED)

    area.start()
    map.point('pointerdown', 100, 100)
    map.point('pointermove', 200, 200)
    await nextTick()
    runFrames()
    expect(outline()).toEqual({ west: 1, south: 58, east: 2, north: 59 })
  })

  it('keeps where the map was left, and forgets it all when closed', async () => {
    const store = useCommsStore()
    store.setMeshArea(SAVED, BOX)
    store.setMeshAreaOutlineShown(true)
    const area = useArea()
    area.onStyleLoaded(map.asMap)
    area.showView(MOVED)
    area.keepView(MOVED)
    expect(store.meshArea).toMatchObject({ bounds: MOVED, box: BOX })
    // The map in the window is only framed afresh for a new area.
    expect(area.framed.value).toEqual(SAVED)
    area.close()
    await nextTick()
    runFrames()
    expect(store.meshArea).toMatchObject({ bounds: null, box: null })
    expect(area.isOpen.value).toBe(false)
    expect(outline()).toBeNull()
  })

  it('hides with the mesh, and comes back as it was left', async () => {
    useCommsStore().setMeshArea(SAVED, BOX)
    const area = useArea()
    area.attach(map.asMap)
    area.onStyleLoaded(map.asMap)
    area.keepView(MOVED)
    area.start()
    isShown.value = false
    await nextTick()
    expect(area.isDrawing.value).toBe(false)
    expect(area.isOpen.value).toBe(false)
    expect(setVisible).toHaveBeenLastCalledWith(false)
    isShown.value = true
    await nextTick()
    expect(area.isOpen.value).toBe(true)
    expect(area.framed.value).toEqual(MOVED)
    expect(setVisible).toHaveBeenLastCalledWith(true)
  })

  it('hears of the mesh being hidden before the map has loaded', async () => {
    useArea()
    isShown.value = false
    await nextTick()
    expect(setVisible).not.toHaveBeenCalled()
  })

  it('says where on the page an area is, once there is a map', () => {
    const area = useArea()
    expect(area.pageBoxOf(SAVED)).toBeNull()
    area.attach(map.asMap)
    expect(area.pageBoxOf(SAVED)).toEqual({ left: 144, top: 468, width: 100, height: 100 })
  })

  describe('resizing it on the main map', () => {
    /** Of {@link SAVED}, on the page. */
    const SAVED_BOX = { left: 144, top: 468, width: 100, height: 100 }

    function showOutline(): MeshArea {
      const store = useCommsStore()
      store.setMeshArea(SAVED, BOX)
      store.setMeshAreaOutlineShown(true)
      const area = useArea()
      area.attach(map.asMap)
      area.onStyleLoaded(map.asMap)
      return area
    }

    it('says where the outline is, only while there is one to resize', async () => {
      const area = showOutline()
      expect(area.outlineBox.value).toEqual(SAVED_BOX)
      area.start()
      await nextTick()
      expect(area.outlineBox.value).toBeNull()
      area.toggleDrawing()
      await nextTick()
      expect(area.outlineBox.value).toEqual(SAVED_BOX)
      isShown.value = false
      await nextTick()
      expect(area.outlineBox.value).toBeNull()
      isShown.value = true
      await nextTick()
      useCommsStore().setMeshAreaOutlineShown(false)
      await nextTick()
      expect(area.outlineBox.value).toBeNull()
    })

    it('follows the main map as it moves', () => {
      const area = showOutline()
      map.container.getBoundingClientRect = () => new DOMRect(0, 68, 900, 600)
      map.fire('move')
      expect(area.outlineBox.value).toEqual({ ...SAVED_BOX, left: 100 })
      area.detach()
      expect(area.outlineBox.value).toBeNull()
    })

    it('outlines the area as it is resized, and shows it in the window once let go', async () => {
      const store = useCommsStore()
      const area = showOutline()
      area.showView(MOVED)
      const larger = { left: 144, top: 368, width: 300, height: 200 }
      const resized = { west: 1, south: 55, east: 4, north: 57 }
      area.previewResize(larger)
      // At once, for a corner let go of in the same moment.
      expect(area.outlineBox.value).toEqual(larger)
      await nextTick()
      runFrames()
      expect(outline()).toEqual(resized)
      expect(area.framed.value).toEqual(SAVED)
      expect(store.meshArea.bounds).toEqual(SAVED)

      const windowBox = { ...BOX, fromLeftEdge: 12 }
      area.finishResize(windowBox)
      expect(area.framed.value).toEqual(resized)
      expect(store.meshArea).toMatchObject({ bounds: resized, box: windowBox })
      // The outline then follows the window's map again.
      area.showView(MOVED)
      await nextTick()
      runFrames()
      expect(outline()).toEqual(MOVED)
    })

    it('changes nothing when a corner is let go of without being moved', () => {
      const area = showOutline()
      area.finishResize({ ...BOX, left: 500 })
      expect(area.framed.value).toEqual(SAVED)
      expect(useCommsStore().meshArea).toMatchObject({ bounds: SAVED, box: BOX })
    })

    it('can’t be resized without a map', () => {
      const area = useArea()
      area.previewResize(SAVED_BOX)
      area.finishResize(BOX)
      expect(area.framed.value).toBeNull()
    })
  })

  it('draws no more once its map has gone', async () => {
    const area = useArea()
    area.attach(map.asMap)
    area.onStyleLoaded(map.asMap)
    area.detach()
    expect(frames.size).toBe(0)
    area.showView(MOVED)
    await nextTick()
    runFrames()
    expect(setArea).not.toHaveBeenCalled()
    expect(area.pageBoxOf(SAVED)).toBeNull()
  })
})
