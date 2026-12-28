import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount } from '@vue/test-utils'
import { axe } from 'jest-axe'
import type { MeshApi } from '../api/meshApi'
import type { MeshNode, MeshPacket, MeshPacketDetail } from '../api/meshTypes'
import { useMeshLogStore } from '../stores/meshLogStore'
import { useMeshStore } from '../stores/meshStore'
import { deferred } from '../testing/deferred'
import {
  ahead,
  HEARD_AT,
  meshHearing,
  meshNode,
  meshPacket,
  meshPacketDetail,
  meshPacketPage,
  routeStop,
  travelled,
} from '../testing/meshFixtures'
import MeshPacketList from './MeshPacketList.vue'
import { dateAndTime, logTime, timeOfDay } from './packetText'

/**
 * The log's rows. What matters: a row reads as the packet's story (what, who,
 * which way, how sure), and opening it shows every hearing and draws it on the map.
 */

const NOW = Date.now()
const ALICE = routeStop('aa', null, { kind: 'sender', name: 'Alice' })
const HILLTOP = routeStop('bb', [1, 2], { name: 'Hilltop' })
const SHED = routeStop('dd', [3, 4], { kind: 'observer', name: 'Shed' })

/** What a sighted operator reads: without the text meant for screen readers. */
function visibleText(element: Element): string {
  const copy = element.cloneNode(true) as Element
  copy.querySelectorAll('.mesh-hidden-text').forEach((hidden) => hidden.remove())
  return copy.textContent!.replace(/\s+/g, ' ').trim()
}

async function mountList(
  packets: MeshPacket[],
  detail: Partial<MeshPacketDetail> = {},
  nextUntil: number | null = null,
) {
  useMeshLogStore().finishRead(meshPacketPage(packets, nextUntil))
  const getPacket = vi.fn<MeshApi['getPacket']>(async (hash) => meshPacketDetail(hash, detail))
  const list = mount(MeshPacketList, {
    props: { api: { getPacket }, packets: useMeshLogStore().shownPackets, ground: 'bright' },
  })
  const headers = () => list.findAll('.mesh-disclosure-row-header')
  const open = async (index = 0) => {
    await headers()[index]!.trigger('click')
    await flushPromises()
  }
  const button = (name: string) => list.findAll('button').find((found) => found.text() === name)
  /** The value beside each label under `root`. */
  const facts = () =>
    Object.fromEntries(
      list.findAll('.mesh-fact').map((fact) => [fact.get('dt').text(), fact.get('dd').text()]),
    )
  return { list, headers, open, button, facts, getPacket }
}
const heard = (hash: string, fields: Parameters<typeof meshPacket>[1] = {}) =>
  meshPacket(hash, { receivedAt: NOW, ...fields })

describe('MeshPacketList', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  describe('a row', () => {
    it('gives the type, time, message, path and counts', async () => {
      const { headers } = await mountList([
        heard('p', {
          type: 'grp_txt',
          channelName: 'Public',
          message: { senderName: 'Alice', text: 'Hello', senderTimestamp: 0 },
          route: travelled(ALICE, HILLTOP),
          observationCount: 3,
        }),
      ])
      expect(visibleText(headers()[0]!.element)).toBe(
        `${timeOfDay(NOW)}PublicAlice: HelloHilltop1 hop · heard by 3`,
      )
    })

    it('leaves out a channel, message or sender’s name it doesn’t have', async () => {
      const { headers } = await mountList([
        heard('a', { message: { senderName: null, text: 'Anonymous', senderTimestamp: 0 } }),
        heard('b', { receivedAt: NOW - 1 }),
      ])
      expect(headers()[0]!.get('.mesh-packet-row-text').text()).toBe('Anonymous')
      expect(headers()[0]!.get('.mesh-packet-row-kind').text()).toBe('Advert')
      expect(headers()[1]!.get('.mesh-packet-row-text').text()).toBe('Unknown sender')
    })

    it('says in words what kind of packet a channel’s name stands for', async () => {
      const { headers } = await mountList([heard('p', { type: 'grp_txt', channelName: 'Public' })])
      expect(headers()[0]!.get('.mesh-hidden-text').text()).toBe(', Channel message')
    })

    it('colours a symbol so that it can be seen on the panel, which is dark', async () => {
      const { headers } = await mountList([heard('p')])
      const { style } = headers()[0]!.get('.mesh-symbol-icon').element as SVGElement
      expect(style.color).toBe('rgb(77, 210, 255)')
    })

    it('dates a packet not heard today', async () => {
      const { headers } = await mountList([heard('p', { receivedAt: HEARD_AT })])
      expect(headers()[0]!.get('.mesh-packet-row-time').text()).toBe(logTime(HEARD_AT, NOW))
      expect(logTime(HEARD_AT, NOW)).not.toBe(timeOfDay(HEARD_AT))
    })

    it.each([
      ['Sent', { sender: ALICE }],
      ['Passed on', { route: travelled(routeStop('aa', null)) }],
      ['Received', { destination: routeStop('aa', null, { kind: 'destination' }) }],
    ])('says what the node the log is for did: %s', async (part, fields) => {
      useMeshLogStore().filterByNode('node', 'aa')
      const { headers } = await mountList([heard('p', fields)])
      expect(headers()[0]!.get('.mesh-packet-row-part').text()).toBe(`${part} ·`)
    })

    it('says a route is still to come, and marks what is uncertain in words too', async () => {
      const { headers } = await mountList([
        heard('p', {
          route: ahead(
            HILLTOP,
            routeStop('cc', null, { name: 'Dale', ambiguous: true }),
            routeStop(null, null, { namedAs: 'ee' }),
          ),
        }),
      ])
      const path = headers()[0]!.get('.mesh-route-path')
      expect(visibleText(path.element)).toBe('Still to come: Hilltop → Dale ⚠ → ee ⚠')
      expect(path.findAll('.mesh-route-stop-name').map((stop) => stop.attributes('title'))).toEqual(
        [undefined, 'More than one node fits', 'No known node fits'],
      )
      expect(path.findAll('.mesh-hidden-text').map((hidden) => hidden.text())).toEqual([
        'to',
        '(uncertain)',
        'to',
        '(uncertain)',
      ])
    })
  })

  describe('opening', () => {
    it('opens one row at a time, and closes it again', async () => {
      const { headers, open, getPacket, list } = await mountList([
        heard('a'),
        heard('b', { receivedAt: NOW - 1 }),
      ])
      const expanded = () => headers().map((header) => header.attributes('aria-expanded'))
      await open(0)
      expect(expanded()).toEqual(['true', 'false'])
      const bodyId = headers()[0]!.attributes('aria-controls')
      expect(list.get(`[id="${bodyId}"]`).text()).toContain('Replay on map')
      await open(1)
      expect(expanded()).toEqual(['false', 'true'])
      await open(1)
      expect(expanded()).toEqual(['false', 'false'])
      expect(getPacket.mock.calls).toEqual([['a'], ['b']])
    })

    it('says it is reading, then that it couldn’t', async () => {
      const answer = deferred<MeshPacketDetail>()
      const { list, headers, getPacket } = await mountList([heard('a')])
      getPacket.mockReturnValueOnce(answer.promise)
      await headers()[0]!.trigger('click')
      expect(list.get('[role="status"]').text()).toBe('Reading the packet…')
      answer.reject(new Error('gone'))
      await flushPromises()
      expect(list.get('[role="status"]').text()).toBe(
        'This packet can’t be read. It may be too old to be kept.',
      )
    })
  })

  describe('the detail', () => {
    it('gives the packet’s facts, decoded payload and bytes', async () => {
      const { open, facts } = await mountList([heard('a')], {
        firstHeardAt: NOW,
        lastHeardAt: NOW + 250,
        message: { senderName: null, text: 'Hello', senderTimestamp: NOW / 1000 },
        details: { signature_valid: true },
        hearings: [
          meshHearing({ rawHex: '1141aabbff' }),
          meshHearing({ path: ['aabb'], rawHex: '00' }),
        ],
      })
      await open()
      expect(facts()).toEqual({
        'First heard': dateAndTime(NOW),
        'Spread over': '250 ms',
        'Hop names': '2 bytes each',
        'Packet hash': 'a',
        Message: 'Hello',
        Sent: dateAndTime(NOW),
        'Signature valid': 'Yes',
        Header: '11',
        'Path length': '41',
        Path: 'aa bb',
        Payload: 'ff',
      })
    })

    it('leaves out what a packet heard once, directly, doesn’t have', async () => {
      const { list, open, facts } = await mountList([heard('a')])
      await open()
      expect(Object.keys(facts())).toEqual(['First heard', 'Packet hash'])
      expect(list.findAll('h3').map((heading) => heading.text())).toEqual(['Packet', 'Heard by 1'])
    })

    it('copes with a packet whose hearings have gone', async () => {
      const { list, open, facts } = await mountList([heard('a')], { hearings: [] })
      await open()
      expect(Object.keys(facts())).toEqual(['First heard', 'Packet hash'])
      expect(list.findAll('.mesh-hearing')).toHaveLength(0)
    })

    it('gives each hearing’s readings, and not when it was', async () => {
      const { list, open } = await mountList([heard('a')], {
        firstHeardAt: NOW,
        hearings: [
          meshHearing({ observer: SHED, receivedAt: NOW, snr: 0, rssi: -90 }),
          meshHearing({ observer: SHED, receivedAt: NOW + 120, route: travelled(HILLTOP, SHED) }),
        ],
      })
      await open()
      const lines = list
        .findAll('.mesh-hearing')
        .map((hearing) =>
          hearing.findAll('h4, .mesh-hearing-reading').map(({ element }) => visibleText(element)),
        )
      expect(lines).toEqual([
        ['Shed', 'SNR 0 dB · RSSI -90 dBm · Heard directly'],
        ['Shed', 'SNR – · RSSI – · 1 hop'],
      ])
    })

    describe('each step of a route', () => {
      async function stepsOf(route: ReturnType<typeof travelled>, nodes: MeshNode[] = []) {
        useMeshStore().setNodes(nodes)
        const { list, open } = await mountList([heard('a')], { hearings: [meshHearing({ route })] })
        await open()
        const steps = list
          .findAll('.mesh-route-step')
          .map((step) =>
            step
              .findAll('.mesh-route-step-part, .mesh-route-step-name, .mesh-route-step-detail')
              .map(({ element }) => visibleText(element)),
          )
        return { list, steps }
      }

      it('says what each node did, its name, role, key and place, in order', async () => {
        const { list, steps } = await stepsOf(
          travelled(ALICE, HILLTOP, SHED, routeStop('ee', null, { kind: 'destination' })),
          [meshNode('aa', { role: 'companion' }), meshNode('bb')],
        )
        expect(steps).toEqual([
          ['Sent by', 'Alice', 'Companion · key aa · position not known'],
          ['Passed on by', 'Hilltop', 'Repeater · key bb · 2.00000, 1.00000'],
          // Not among the known nodes, so its role isn't known either.
          ['Heard by', 'Shed', 'key dd · 4.00000, 3.00000'],
          ['For', 'ee', 'key ee · position not known'],
        ])
        expect(list.get('.mesh-route-steps ol').element.children).toHaveLength(4)
      })

      it('says how sure it is of a node', async () => {
        const candidates = [
          { publicKey: 'cc', name: 'Dale' },
          { publicKey: 'c0c0c0c0c0', name: null },
        ]
        const { steps } = await stepsOf(
          travelled(
            routeStop('cc', null, { namedAs: 'c', name: 'Dale', ambiguous: true, candidates }),
            routeStop(null, null, { namedAs: 'ee' }),
          ),
        )
        expect(steps).toEqual([
          [
            'Passed on by',
            'Dale ⚠',
            'key cc · position not known',
            'The packet says c: may be Dale, c0c0c0c0, or a node not heard yet',
          ],
          ['Passed on by', 'ee ⚠', 'The packet says ee: no known node fits'],
        ])
      })

      it('says when they are still to come', async () => {
        const { list, steps } = await stepsOf(ahead(HILLTOP))
        expect(steps[0]![0]).toBe('To be passed on by')
        expect(list.get('.mesh-route-steps').text()).toMatch(/^Still to come/)
        const past = await stepsOf(travelled(HILLTOP))
        expect(past.list.get('.mesh-route-steps').text()).not.toContain('Still to come')
      })
    })

    it('lists five hearings, and the rest when asked', async () => {
      const { list, open, button } = await mountList([heard('a')], {
        hearings: Array.from({ length: 6 }, () => meshHearing()),
      })
      await open()
      expect(list.findAll('.mesh-hearing')).toHaveLength(5)
      await button('Show all 6')!.trigger('click')
      expect(list.findAll('.mesh-hearing')).toHaveLength(6)
      expect(button('Show all 6')).toBeUndefined()
    })

    describe('folding', () => {
      const detail = {
        details: { signature_valid: true },
        hearings: [
          meshHearing({ observer: SHED, rawHex: '1141aabbff', route: travelled(HILLTOP, SHED) }),
          meshHearing({ observer: HILLTOP, route: travelled(HILLTOP) }),
        ],
      }
      type MountedList = Awaited<ReturnType<typeof mountList>>['list']
      const toggles = (list: MountedList) => list.findAll('.mesh-detail-accordion-toggle')
      const toggle = (list: MountedList, heading: string) =>
        toggles(list).find(({ element }) => visibleText(element) === heading)!
      const isOpen = (list: MountedList, heading: string) => {
        const button = toggle(list, heading)
        const body = list.get(`[id="${button.attributes('aria-controls')}"]`)
        const isShown = (body.element as HTMLElement).style.display !== 'none'
        // What a screen reader is told is what is on the screen.
        expect(button.attributes('aria-expanded')).toBe(String(isShown))
        return isShown
      }

      it('folds each block away under its heading, and in every packet opened after', async () => {
        const { list, open } = await mountList(
          [heard('a'), heard('b', { receivedAt: NOW - 1 })],
          detail,
        )
        await open(0)
        const blocks = ['Packet', 'Heard by 2', 'Decoded payload', 'Raw bytes, as first heard']
        expect(blocks.map((block) => isOpen(list, block))).toEqual([true, true, true, true])
        await toggle(list, 'Packet').trigger('click')
        await toggle(list, 'Decoded payload').trigger('click')
        expect(blocks.map((block) => isOpen(list, block))).toEqual([false, true, false, true])
        await open(1)
        expect(blocks.map((block) => isOpen(list, block))).toEqual([false, true, false, true])
        await toggle(list, 'Packet').trigger('click')
        expect(blocks.map((block) => isOpen(list, block))).toEqual([true, true, false, true])
      })

      it('shows the steps of the first hearing only, until others are opened', async () => {
        const { list, open } = await mountList([heard('a')], detail)
        await open()
        expect([isOpen(list, 'Shed'), isOpen(list, 'Hilltop')]).toEqual([true, false])
        await toggle(list, 'Hilltop').trigger('click')
        await toggle(list, 'Shed').trigger('click')
        expect([isOpen(list, 'Shed'), isOpen(list, 'Hilltop')]).toEqual([false, true])
        // How well it was heard stays on show.
        const reading = list.get('.mesh-hearing-reading').element
        expect(reading.closest('.mesh-detail-accordion-body')).toBe(
          list.get('.mesh-hearings').element.closest('.mesh-detail-accordion-body'),
        )
      })

      it('has no accessibility violations, open or folded', async () => {
        const { list, open } = await mountList([heard('a')], detail)
        await open()
        const axeRules = { rules: { region: { enabled: false } } }
        expect(await axe(list.element, axeRules)).toHaveNoViolations()
        for (const button of toggles(list)) await button.trigger('click')
        expect(await axe(list.element, axeRules)).toHaveNoViolations()
      })
    })

    it('asks the map to replay the packet', async () => {
      const onRequest = vi.fn()
      useMeshStore().onMapRequest(onRequest)
      const hearings = [meshHearing({ route: travelled(HILLTOP, SHED) })]
      const { open, button } = await mountList([heard('a')], { hearings })
      const replay = { kind: 'replay', packet: meshPacketDetail('a', { hearings }) }
      await open()
      // Opening it draws it once.
      expect(onRequest.mock.calls).toEqual([[replay]])
      await button('Replay on map')!.trigger('click')
      expect(onRequest.mock.calls).toEqual([[replay], [replay]])
      await open()
      expect(onRequest).toHaveBeenCalledTimes(2)
    })

    it('says why a packet can’t be replayed with fewer than two places known', async () => {
      const { list, open, button } = await mountList([heard('a')], {
        hearings: [HILLTOP, SHED].map((stop) => meshHearing({ route: travelled(stop) })),
      })
      await open()
      expect(button('Replay on map')!.attributes('disabled')).toBeDefined()
      expect(list.text()).toContain('Fewer than two places on its path are known.')
    })
  })

  describe('a long log', () => {
    const many = Array.from({ length: 101 }, (_unused, index) =>
      heard(`p${index}`, { receivedAt: NOW - index }),
    )

    it('lists a hundred rows, more on request, then offers older ones', async () => {
      const { headers, button, list } = await mountList(many, {}, NOW - 200)
      expect(headers()).toHaveLength(100)
      expect(button('Show older packets')).toBeUndefined()
      await button('Show more')!.trigger('click')
      expect(headers()).toHaveLength(101)
      expect(button('Show more')).toBeUndefined()
      await button('Show older packets')!.trigger('click')
      expect(list.emitted('olderWanted')).toHaveLength(1)
    })

    it('makes room for the older rows it asked for', async () => {
      const { list, headers, button } = await mountList(many.slice(0, 100), {}, NOW - 200)
      await button('Show older packets')!.trigger('click')
      await list.setProps({ packets: many })
      expect(headers()).toHaveLength(101)
    })

    it('says while older ones are read, and when they can’t be', async () => {
      const { list, button } = await mountList(many.slice(0, 1), {}, NOW - 200)
      const log = useMeshLogStore()
      log.olderState = 'reading'
      await list.vm.$nextTick()
      expect(button('Reading older packets…')!.attributes('disabled')).toBeDefined()
      expect(list.find('[role="alert"]').exists()).toBe(false)
      log.olderState = 'failed'
      await list.vm.$nextTick()
      expect(list.get('[role="alert"]').text()).toBe('Older packets can’t be read. Try again.')
      expect(button('Show older packets')!.attributes('disabled')).toBeUndefined()
    })

    it('shows nothing with nothing listed', async () => {
      const { list } = await mountList([])
      expect(list.text()).toBe('')
      expect(list.find('ul').exists()).toBe(false)
    })
  })

  describe('a message sent from here', () => {
    const sending = meshHearing({ rawHex: '1500aa', route: travelled(ALICE), receivedAt: NOW })
    const heading = (list: Awaited<ReturnType<typeof mountList>>['list'], start: string) =>
      list
        .findAll('h3')
        .find((found) => found.text().startsWith(start))
        ?.text()

    it('says it hasn’t been heard back, and when and what was transmitted', async () => {
      const row = heard('p', { type: 'grp_txt', route: travelled(ALICE), observationCount: 0 })
      const { headers, list, open, facts } = await mountList([row], {
        hearings: [sending],
        firstHeardAt: NOW,
      })
      expect(headers()[0]!.get('.mesh-packet-row-counts').text()).toBe(
        'Transmitted · not heard back',
      )
      await open()
      expect(facts().Transmitted).toBe(dateAndTime(NOW))
      expect(facts()['First heard']).toBeUndefined()
      expect(heading(list, 'Heard by')).toBe('Heard by 0')
      expect(list.findAll('.mesh-hearing')).toHaveLength(0)
      expect(heading(list, 'Raw bytes')).toBe('Raw bytes, as transmitted')
    })

    it('doesn’t count sending it as a hearing, and gives the bytes that were heard', async () => {
      const hearing = meshHearing({
        rawHex: '1501bbaa',
        route: travelled(ALICE, HILLTOP, SHED),
        receivedAt: NOW + 2_000,
      })
      const { list, open } = await mountList([heard('p')], { hearings: [sending, hearing] })
      await open()
      expect(heading(list, 'Heard by')).toBe('Heard by 1')
      expect(list.findAll('.mesh-hearing')).toHaveLength(1)
      expect(heading(list, 'Raw bytes')).toBe('Raw bytes, as first heard')
      expect(list.text()).toContain('bb')
    })
  })
})
