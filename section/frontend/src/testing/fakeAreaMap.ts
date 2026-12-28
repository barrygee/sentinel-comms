import type { Map as MapLibreMap } from 'maplibre-gl'
import { vi } from 'vitest'

/** A switch for one of a map's gestures. */
function gesture() {
  return {
    isEnabled: () => true,
    enable: vi.fn(),
    disable: vi.fn(),
    disableRotation: vi.fn(),
  }
}

type PlaceOnMap = [longitude: number, latitude: number]

/**
 * The parts of a map an area is drawn on and shown by: 900 by 600 px, 100 px to a degree, with
 * 0°, 60° at its top left.
 */
export function fakeAreaMap() {
  const container = document.createElement('div')
  container.className = 'map-container'
  const canvas = container.appendChild(document.createElement('canvas'))
  canvas.setPointerCapture = vi.fn()
  vi.spyOn(container, 'clientWidth', 'get').mockReturnValue(900)
  vi.spyOn(container, 'clientHeight', 'get').mockReturnValue(600)
  container.getBoundingClientRect = () => new DOMRect(44, 68, 900, 600)
  document.body.append(container)

  const listeners = new Map<string, () => void>()
  const shown = { west: 0, south: 54, east: 9, north: 60 }
  const map = {
    getContainer: () => container,
    getCanvas: () => canvas,
    project: ([longitude, latitude]: PlaceOnMap) => ({
      x: longitude * 100,
      y: (60 - latitude) * 100,
    }),
    unproject: ([across, down]: [number, number]) => ({ lng: across / 100, lat: 60 - down / 100 }),
    dragPan: gesture(),
    boxZoom: gesture(),
    dragRotate: gesture(),
    touchZoomRotate: gesture(),
    keyboard: gesture(),
    resize: vi.fn(),
    fitBounds: vi.fn(),
    zoomIn: vi.fn(),
    zoomOut: vi.fn(),
    setStyle: vi.fn(),
    on: vi.fn((type: string, listener: () => void) => listeners.set(type, listener)),
    off: vi.fn((type: string) => listeners.delete(type)),
    getBounds: () => ({
      getWest: () => shown.west,
      getSouth: () => shown.south,
      getEast: () => shown.east,
      getNorth: () => shown.north,
    }),
  }

  /** Press or let go of the mouse on the map, or move it there. */
  function point(type: 'pointerdown' | 'pointermove' | 'pointerup', across: number, down: number) {
    const event = new MouseEvent(type, { clientX: across, clientY: down, bubbles: true })
    Object.defineProperties(event, {
      isPrimary: { value: true },
      pointerId: { value: 1 },
      offsetX: { value: across },
      offsetY: { value: down },
    })
    canvas.dispatchEvent(event)
  }

  return {
    ...map,
    asMap: map as unknown as MapLibreMap,
    container,
    shown,
    point,
    drag(from: [number, number], to: [number, number]): void {
      point('pointerdown', ...from)
      point('pointermove', ...to)
      point('pointerup', ...to)
    },
    fire: (type: string) => listeners.get(type)?.(),
  }
}
