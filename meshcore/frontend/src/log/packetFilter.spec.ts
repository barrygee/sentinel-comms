import { describe, expect, it } from 'vitest'
import type { MeshPacket, MeshTransmission } from '../api/meshTypes'
import { meshHearing, meshNode, meshPacket, routeStop, travelled } from '../testing/meshFixtures'
import {
  isTransmission,
  nodePart,
  packetMeets,
  transmissionMeets,
  type MeshPacketCriteria,
} from './packetFilter'

/**
 * Which live packets the log keeps. What matters: the same answer as the API's
 * own filters (`packet_log.py`), and never hiding a packet that may be wanted.
 */

const ALICE = meshNode('aa', { name: 'Alice' })
const HILLTOP = meshNode('bb', { name: 'Hilltop' })

function meets(packet: MeshPacket, criteria: Partial<MeshPacketCriteria>): boolean {
  return packetMeets(packet, {
    node: null,
    sender: null,
    via: null,
    receiver: null,
    ownTraffic: [],
    kinds: [],
    ...criteria,
  })
}
const maybe = (publicKey: string) =>
  routeStop(null, null, { ambiguous: true, candidates: [{ publicKey, name: null }] })

describe('packetMeets', () => {
  it('keeps everything while no filter is set', () => {
    expect(meets(meshPacket('p'), {})).toBe(true)
  })

  it('keeps any of the kinds wanted', () => {
    const packet = meshPacket('p', { type: 'grp_data' })
    expect(meets(packet, { kinds: ['advert', 'channel'] })).toBe(true)
    expect(meets(packet, { kinds: ['advert'] })).toBe(false)
  })

  it.each([
    ['its sender', routeStop('aa', null), true],
    ['one of those its sender may be', maybe('aa'), true],
    ['only named as its sender', routeStop(null, null, { namedAs: 'Alice' }), true],
    ['not its sender', routeStop('cc', null), false],
    ['unknown, the packet giving none', null, false],
  ])('looks for a sender that is %s', (_label, sender, expected) => {
    expect(meets(meshPacket('p', { sender }), { sender: ALICE })).toBe(expected)
  })

  describe('the traffic of the operator’s own radio', () => {
    const RADIO = meshNode('aa', { name: 'Base', role: 'companion' })
    const sender = routeStop('aa', null)
    const destination = routeStop('aa', null, { kind: 'destination' })
    const heardByRadio = meshHearing({ observer: routeStop('aa', null, { kind: 'observer' }) })
    const way = (direction: 'in' | 'out') => ({ ownTraffic: [{ radio: RADIO, direction }] })

    it.each<[string, Partial<MeshPacket>, { in: boolean; out: boolean }]>([
      ['it sent', { sender }, { in: false, out: true }],
      ['addressed to it', { destination }, { in: true, out: false }],
      [
        'on a channel it can read',
        { channelName: 'Public', hearing: heardByRadio },
        { in: true, out: false },
      ],
      [
        'on a channel, that only others heard',
        { channelName: 'Public' },
        { in: false, out: false },
      ],
      ['it heard but can’t read', { hearing: heardByRadio }, { in: false, out: false }],
      [
        'between others',
        { sender: routeStop('bb', null), destination: routeStop('cc', null) },
        { in: false, out: false },
      ],
      [
        'its own, passed on and heard again',
        { sender, channelName: 'Public', hearing: heardByRadio },
        { in: false, out: true },
      ],
    ])('judges a packet %s', (_label, fields, expected) => {
      const packet = meshPacket('p', fields)
      expect({ in: meets(packet, way('in')), out: meets(packet, way('out')) }).toEqual(expected)
    })

    it('keeps what meets any of those asked for, and every other filter', () => {
      const both = { ownTraffic: [...way('in').ownTraffic, ...way('out').ownTraffic] }
      const packet = meshPacket('p', { sender })
      expect(meets(packet, both)).toBe(true)
      expect(meets(packet, { ...both, sender: HILLTOP })).toBe(false)
    })
  })

  it('never matches a nameless node by name', () => {
    const sender = routeStop(null, null, { namedAs: 'null' })
    const nameless = meshNode('aa', { name: null })
    expect(meets(meshPacket('p', { sender }), { sender: nameless })).toBe(false)
  })

  it.each([
    ['a repeater it passed', routeStop('bb', null), true],
    ['one it may have passed', maybe('bb'), true],
    ['its sender, which passes nothing on', routeStop('bb', null, { kind: 'sender' }), false],
    ['nowhere on its path', routeStop('cc', null), false],
  ])('looks for a repeater that is %s', (_label, stop, expected) => {
    expect(meets(meshPacket('p', { route: travelled(stop) }), { via: HILLTOP })).toBe(expected)
  })

  it.each([
    ['the observer', 'bb', null, true],
    ['who it is for', 'cc', routeStop('bb', null), true],
    ['who it may be for', 'cc', maybe('bb'), true],
    ['neither', 'cc', routeStop('dd', null), false],
    ['not the observer of a packet for nobody', 'cc', null, false],
  ])('looks for a receiver that is %s', (_label, observerKey, destination, expected) => {
    const hearing = meshHearing({ observer: routeStop(observerKey, null, { kind: 'observer' }) })
    expect(meets(meshPacket('p', { hearing, destination }), { receiver: HILLTOP })).toBe(expected)
  })

  it.each([
    ['sent it', { sender: routeStop('bb', null) }, 'sent'],
    ['passed it on', { route: travelled(routeStop('bb', null)) }, 'passedOn'],
    ['was to receive it', { destination: maybe('bb') }, 'received'],
    ['only saw it sent by another', { sender: routeStop('aa', null) }, null],
    [
      'sent it and heard it back, which counts as sending',
      { sender: routeStop('bb', null), route: travelled(routeStop('bb', null)) },
      'sent',
    ],
  ])('finds the part of a node that %s', (_label, fields, part) => {
    const packet = meshPacket('p', fields)
    expect(nodePart(packet, HILLTOP)).toBe(part)
    expect(meets(packet, { node: HILLTOP })).toBe(part !== null)
  })

  it('wants every filter met', () => {
    const packet = meshPacket('p', { sender: routeStop('aa', null) })
    expect(meets(packet, { sender: ALICE, via: HILLTOP })).toBe(false)
  })
})

describe('isTransmission', () => {
  const sender = routeStop('aa', null, { kind: 'sender' })
  const observer = routeStop('bb', null, { kind: 'observer' })

  it.each([
    ['only its sender', [sender], true],
    ['only who heard it', [observer], false],
    ['both', [sender, observer], false],
    ['nobody', [], false],
  ])('judges a route with %s', (_label, stops, expected) => {
    expect(isTransmission({ route: travelled(...stops) })).toBe(expected)
  })
})

describe('transmissionMeets', () => {
  const anything: MeshPacketCriteria = {
    node: null,
    sender: null,
    via: null,
    receiver: null,
    ownTraffic: [],
    kinds: [],
  }

  it.each<[string, Partial<MeshPacketCriteria>, boolean]>([
    ['nothing', {}, true],
    ['its own radio', { node: ALICE }, true],
    ['its own radio as sender', { sender: ALICE }, true],
    ['another node', { node: HILLTOP }, false],
    ['another sender', { sender: HILLTOP }, false],
    ['a repeater, which it hasn’t reached', { via: ALICE }, false],
    ['a receiver, which it hasn’t reached', { receiver: ALICE }, false],
    ['what its own radio sends', { ownTraffic: [{ radio: ALICE, direction: 'out' }] }, true],
    ['what comes in to its radio', { ownTraffic: [{ radio: ALICE, direction: 'in' }] }, false],
    ['what another radio sends', { ownTraffic: [{ radio: HILLTOP, direction: 'out' }] }, false],
    ['its kind', { kinds: ['advert', 'channel'] }, true],
    ['another kind', { kinds: ['advert'] }, false],
  ])('answers a filter for %s', (_label, criteria, expected) => {
    const sent: MeshTransmission = { publicKey: 'aa', type: 'grp_txt', expectedHops: [] }
    expect(transmissionMeets(sent, { ...anything, ...criteria })).toBe(expected)
  })
})
