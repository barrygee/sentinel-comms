import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { mount } from '@vue/test-utils'
import { axe } from 'jest-axe'
import type { MeshNodeRole, MeshStatus } from '../api/meshTypes'
import { MESH_PALETTES, type MeshGround } from '../map/meshPalette'
import { MESH_NODE_SYMBOLS, MESH_PACKET_SYMBOLS } from '../map/meshSymbols'
import MeshInformation from './MeshInformation.vue'
import { useMeshLogStore } from '../stores/meshLogStore'
import { useMeshStore } from '../stores/meshStore'
import { meshNode, meshPacket, meshPacketPage, meshSource } from '../testing/meshFixtures'

/**
 * The symbols, and the mesh's figures. What matters: the figures and the feed's
 * state read right, the key shows what the map shows, and the keyboard can scroll it.
 */

function mountLegend(status: MeshStatus | null = null, ground: MeshGround = 'dark') {
  return mount(MeshInformation, { props: { status, ground }, attachTo: document.body })
}

type Legend = ReturnType<typeof mountLegend>

/** The status strip's figures by label. */
function figuresOf(legend: Legend): Record<string, string> {
  const texts = (selector: string) => legend.findAll(selector).map((element) => element.text())
  const values = texts('dd')
  return Object.fromEntries(texts('dt').map((label, index) => [label, values[index]!]))
}

const listening = (...packets: number[]): MeshStatus => ({
  configured: true,
  configError: null,
  bluetoothPinEntry: 'sentinel',
  sources: packets.map((count) => meshSource({ packets: count })),
})

describe('MeshInformation', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    document.body.innerHTML = ''
  })

  describe('status', () => {
    it('shows a dash for what isn’t known yet', () => {
      expect(figuresOf(mountLegend())).toEqual({
        Heard: '–',
        'Per min': '–',
        'Last packet': '–',
        Nodes: '0',
        'Active 24h': '0',
        Connection: '–',
      })
    })

    it('adds up what every source heard, and counts the nodes', () => {
      const store = useMeshStore()
      store.setNodes([
        meshNode('a', { lastActiveAt: Date.now() }),
        meshNode('b', { lastActiveAt: 0 }),
      ])
      expect(figuresOf(mountLegend(listening(1_000, 234)))).toMatchObject({
        Heard: (1_234).toLocaleString(),
        Nodes: '2',
        'Active 24h': '1',
      })
    })

    it('says how long ago a packet was last heard, moving on while none is', async () => {
      const store = useMeshStore()
      const openedAt = Date.now()
      const clock = vi.spyOn(Date, 'now').mockReturnValue(openedAt)
      store.tick()
      const status = listening(3, 4, 0)
      status.sources[0]!.lastPacketAt = openedAt - 5 * 60_000
      status.sources[1]!.lastPacketAt = openedAt - 2 * 60_000
      status.sources[2]!.lastPacketAt = null
      const legend = mountLegend(status)
      expect(figuresOf(legend)['Last packet']).toBe('2 min ago')

      clock.mockReturnValue(openedAt + 60_000)
      store.tick()
      await nextTick()
      expect(figuresOf(legend)['Last packet']).toBe('3 min ago')

      // One the live feed brings, before the status is read again.
      const packet = meshPacket('aa')
      store.receivePacket({
        ...packet,
        hearing: { ...packet.hearing, receivedAt: openedAt + 59_000 },
      })
      await nextTick()
      expect(figuresOf(legend)['Last packet']).toBe('just now')
      clock.mockRestore()
    })

    it.each([
      ['one decimal for a quiet mesh', 11, (2.2).toLocaleString()],
      ['none for a busy one', 52, '10'],
    ])('gives the rate %s', async (_label, count, shown) => {
      const store = useMeshStore()
      const receivedAt = Date.now()
      vi.spyOn(Date, 'now').mockReturnValue(receivedAt)
      store.setRecentPackets(
        meshPacketPage(
          Array.from({ length: count }, (_unused, index) =>
            meshPacket(`p${index}`, { receivedAt }),
          ),
        ),
      )
      expect(figuresOf(mountLegend())['Per min']).toBe(shown)
    })

    it('announces the feed’s state politely', async () => {
      const store = useMeshStore()
      const legend = mountLegend()
      const state = legend.get('[role="status"]')
      expect(state.text()).toBe('–')
      for (const [streamState, label] of [
        ['connecting', 'Connecting'],
        ['live', 'Live'],
        ['reconnecting', 'Reconnecting'],
      ] as const) {
        store.streamState = streamState
        await legend.vm.$nextTick()
        expect(state.text()).toBe(label)
        expect(figuresOf(legend).Connection).toBe(label)
      }
    })
  })

  it('says when the log has filtered the map', async () => {
    const log = useMeshLogStore()
    useMeshStore().streamState = 'live'
    const legend = mountLegend()
    const state = legend.get('[role="status"]')
    log.toggleKind('trace')
    await legend.vm.$nextTick()
    expect(state.text()).toBe('Live, filtered')
    log.clearFilters()
    await legend.vm.$nextTick()
    expect(state.text()).toBe('Live')
  })

  describe('legend', () => {
    it.each(['dark', 'bright', 'night', 'mint'] as const)(
      'shows every symbol as the %s map draws it',
      (ground) => {
        const palette = MESH_PALETTES[ground]
        const groups = mountLegend(null, ground)
          .findAll('section section')
          .filter((group) => group.find('svg').exists())
        const [nodes, packets] = groups.map((group) =>
          group.findAll('li').map((entry) => ({
            label: entry.text(),
            path: entry.get('path').attributes('d'),
            style: (entry.get('svg').element as SVGElement).style,
          })),
        )
        // The browser writes colours as rgb(); a throwaway style says how.
        const written = (colour: string) => {
          const { style } = document.createElement('i')
          style.color = colour
          return style.color
        }
        expect(groups.map((group) => group.get('h3').text())).toEqual(['Nodes', 'Packets'])
        expect(nodes!.map(({ label, path }) => ({ label, path }))).toEqual([
          ...Object.values(MESH_NODE_SYMBOLS),
          { label: 'Your radio', path: MESH_NODE_SYMBOLS.companion.path },
        ])
        expect(packets!.map(({ label, path }) => ({ label, path }))).toEqual(
          Object.values(MESH_PACKET_SYMBOLS),
        )
        const nodeColours = nodes!.map(({ style }) => style.color)
        expect(nodeColours.pop()).toBe(written(palette.ownNode))
        expect(nodeColours).toEqual(
          (Object.keys(MESH_NODE_SYMBOLS) as MeshNodeRole[]).map((role) =>
            written(palette.nodes[role]),
          ),
        )
        expect(nodes!.map(({ style }) => style.backgroundColor).join('')).toBe('')
        expect(packets!.map(({ style }) => style.color)).toEqual(
          Object.values(palette.packets).map(written),
        )
        expect(packets![0]!.style.backgroundColor).toBe(written(palette.ground))
      },
    )
  })

  it('can be scrolled from the keyboard, having no control to focus', () => {
    const legend = mountLegend()
    expect(legend.get('.mesh-information').attributes('tabindex')).toBe('0')
    expect(legend.findAll('button, input, a')).toHaveLength(0)
  })

  it('has no accessibility violations', async () => {
    expect(await axe(mountLegend(listening(1)).element)).toHaveNoViolations()
  })
})
