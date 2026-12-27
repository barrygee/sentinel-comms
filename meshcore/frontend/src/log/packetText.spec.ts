import { describe, expect, it } from 'vitest'
import { ahead, HEARD_AT, routeStop, travelled } from '../testing/meshFixtures'
import {
  ageLabel,
  countLabel,
  dateAndTime,
  durationLabel,
  heardByLabel,
  hopsLabel,
  hoursAndMinutes,
  logTime,
  nodeLabel,
  positionLabel,
  readingLabel,
  shortKey,
  stopLabel,
  timeOfDay,
} from './packetText'

/** The log's wording: names where they are known, and units a person would use. */

const KEY = '0123456789abcdef'

describe('names', () => {
  it.each([
    ['its name', 'Hilltop', 'Hilltop'],
    ['the start of its key with no name', null, '01234567'],
    ['the start of its key with a blank name', '  ', '01234567'],
  ])('calls a node by %s', (_label, name, expected) => {
    expect(nodeLabel({ name, publicKey: KEY })).toBe(expected)
  })

  it.each([
    ['its node’s name', { publicKey: KEY, name: 'Hilltop', namedAs: '01' }, 'Hilltop'],
    ['its node’s key', { publicKey: KEY, name: null, namedAs: '01' }, '01234567'],
    ['the key it was given, cut short', { publicKey: null, namedAs: KEY }, '01234567'],
    ['a claimed name, whole', { publicKey: null, namedAs: 'Somebody else' }, 'Somebody else'],
  ])('calls a stop by %s', (_label, fields, expected) => {
    expect(stopLabel(routeStop(null, null, fields))).toBe(expected)
  })
})

describe('places', () => {
  it('gives latitude first, as people do, and the start of a key', () => {
    expect(positionLabel([-1.5, 54])).toBe('54.00000, -1.50000')
    expect(shortKey(KEY)).toBe('01234567')
  })
})

describe('counts', () => {
  it('uses the singular for one only', () => {
    expect([0, 1, 2].map((count) => countLabel(count, 'hop'))).toEqual([
      '0 hops',
      '1 hop',
      '2 hops',
    ])
  })

  it('counts the repeaters, not the ends', () => {
    const sender = routeStop('a', null, { kind: 'sender' })
    const hop = routeStop('b', null)
    const observer = routeStop('c', null, { kind: 'observer' })
    expect(hopsLabel({ route: travelled(sender, observer) })).toBe('Heard directly')
    expect(hopsLabel({ route: travelled(sender, hop, observer) })).toBe('1 hop')
    expect(hopsLabel({ route: ahead(hop, hop) })).toBe('2 hops to go')
    expect(hopsLabel({ route: ahead() })).toBe('0 hops to go')
  })
})

describe('what was sent from here', () => {
  it('says so, not that it was heard', () => {
    const sender = routeStop('a', null, { kind: 'sender' })
    expect(hopsLabel({ route: travelled(sender) })).toBe('Transmitted')
    expect([0, 1, 1_200].map(heardByLabel)).toEqual([
      'not heard back',
      'heard by 1',
      `heard by ${(1_200).toLocaleString()}`,
    ])
  })
})

describe('times', () => {
  it('go to the minute for a message', () => {
    expect(hoursAndMinutes(new Date(2026, 0, 5, 9, 7, 42).getTime())).toBe('09:07')
    expect(hoursAndMinutes(new Date(2026, 0, 5, 21, 30).getTime())).toBe('21:30')
  })

  it('gives the operator’s own clock, without am or pm', () => {
    const options = { hour12: false }
    expect(timeOfDay(HEARD_AT)).toBe(new Date(HEARD_AT).toLocaleTimeString(undefined, options))
    expect(dateAndTime(HEARD_AT)).toBe(new Date(HEARD_AT).toLocaleString(undefined, options))
  })

  it('dates what wasn’t heard today', () => {
    const noon = new Date(2027, 0, 15, 12).getTime()
    const midnight = new Date(2027, 0, 15).getTime()
    expect(logTime(midnight, noon)).toBe(timeOfDay(midnight))
    const dayBefore = new Date(midnight - 1)
    const date = dayBefore.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
    expect(logTime(midnight - 1, noon)).toBe(`${date} ${timeOfDay(midnight - 1)}`)
    // The same day of another year is not today.
    expect(logTime(new Date(2026, 0, 15, 12).getTime(), noon)).toContain(date.replace(/\d+/, '15'))
  })

  it.each([
    [-5, '0 ms'],
    [999, '999 ms'],
    [1_000, '1.0 s'],
    [59_900, '59.9 s'],
    [60_000, '1 min'],
    [3_599_999, '59 min'],
    [3_600_000, '1 h'],
    [86_399_999, '23 h'],
    [86_400_000, '1 d'],
  ])('says %d ms as %s', (durationMs, expected) => {
    expect(durationLabel(durationMs)).toBe(expected)
  })

  it('doesn’t count the seconds of an age', () => {
    expect(ageLabel(59_999)).toBe('just now')
    expect(ageLabel(60_000)).toBe('1 min ago')
  })
})

describe('readingLabel', () => {
  it('tells zero from no reading', () => {
    expect(readingLabel(0, 'dB')).toBe('0 dB')
    expect(readingLabel(null, 'dB')).toBe('–')
  })
})
