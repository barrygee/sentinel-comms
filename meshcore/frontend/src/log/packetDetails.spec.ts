import { describe, expect, it } from 'vitest'
import { payloadFields, type DecodedPayload } from './packetDetails'
import { dateAndTime } from './packetText'

/**
 * The decoded payload as rows, whatever the packet's type. What matters: all
 * that was read is there, in words, and what couldn't be read says why.
 */

const SENT_AT_S = 1_700_000_000

function fieldsOf(payload: Partial<DecodedPayload>) {
  return payloadFields({ channelName: null, message: null, details: {}, ...payload })
}

describe('payloadFields', () => {
  describe('a channel message', () => {
    const details = { channel_hash: 'd9', channel_name: '#test', message: { text: 'Hello' } }

    it('gives its text, sender, time and channel', () => {
      const message = { senderName: 'Alice', text: 'Hello', senderTimestamp: SENT_AT_S }
      expect(fieldsOf({ channelName: '#test', message, details })).toEqual([
        { label: 'Message', value: 'Hello' },
        { label: 'From', value: 'Alice' },
        { label: 'Sent', value: dateAndTime(SENT_AT_S * 1000) },
        { label: 'Channel', value: '#test' },
        { label: 'Channel hash', value: 'd9', isCode: true },
      ])
    })

    it('leaves out a sender who gave no name', () => {
      const message = { senderName: null, text: 'Hello', senderTimestamp: SENT_AT_S }
      expect(fieldsOf({ message, details }).map(({ label }) => label)).not.toContain('From')
    })

    it.each([
      [null, 'Encrypted: no key for this channel'],
      ['#test', 'Not a text message'],
    ])('says why there is no text on channel %s', (channelName, reason) => {
      const fields = fieldsOf({ channelName, details: { channel_hash: 'd9' } })
      expect(fields.at(-1)).toEqual({ label: 'Contents', value: reason })
    })
  })

  it('says that what goes between two nodes is encrypted', () => {
    expect(fieldsOf({ details: { destination_hash: '24', source_hash: '54' } })).toEqual([
      { label: 'To (key starts)', value: '24', isCode: true },
      { label: 'From (key starts)', value: '54', isCode: true },
      { label: 'Contents', value: 'Encrypted: only the two nodes can read it' },
    ])
  })

  it('gives an advert’s time, role and position in words', () => {
    const details = {
      timestamp: SENT_AT_S,
      signature_valid: true,
      role: 2,
      latitude: 1,
      longitude: 2,
      name: 'Hilltop',
    }
    expect(fieldsOf({ details })).toEqual([
      { label: 'Sent', value: dateAndTime(SENT_AT_S * 1000) },
      { label: 'Signature valid', value: 'Yes' },
      { label: 'Role', value: 'Repeater' },
      { label: 'Name', value: 'Hilltop' },
      { label: 'Position', value: '1.00000, 2.00000' },
    ])
  })

  it('gives a role it doesn’t know by its number', () => {
    expect(fieldsOf({ details: { role: 9 } })).toEqual([{ label: 'Role', value: '9' }])
  })

  it('gives readings their unit, and lists on one line', () => {
    const details = {
      route_hops: ['aa', 'bb'],
      hop_snrs: [1.5, -2],
      snr: 0,
      subtype: 9,
      is_room: false,
    }
    expect(fieldsOf({ details })).toEqual([
      { label: 'Route hops', value: 'aa, bb', isCode: true },
      { label: 'SNR at each hop', value: '1.5, -2 dB' },
      { label: 'SNR', value: '0 dB' },
      { label: 'Subtype', value: '9' },
      { label: 'Is room', value: 'No' },
    ])
  })

  it('leaves out what is empty or nested, and half a position', () => {
    const details = { name: '', checksum: null, path: [], nested: { anything: 1 }, latitude: 1 }
    expect(fieldsOf({ details })).toEqual([])
  })
})
