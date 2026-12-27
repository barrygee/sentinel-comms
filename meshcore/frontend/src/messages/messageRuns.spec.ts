import { describe, expect, it } from 'vitest'
import type { MeshMessage } from '../api/meshTypes'
import { meshMessage } from '../testing/meshFixtures'
import { placeMessages } from './messageRuns'

/**
 * Where a conversation's days, its new messages and its runs by one author begin. What matters:
 * an author is named whenever it isn't plain who is writing.
 */

const MINUTE = 60_000
const NOON = new Date(2026, 5, 17, 12).getTime()
const at = (id: number, recordedAt: number, fields: Partial<MeshMessage> = {}) =>
  meshMessage(id, { recordedAt, ...fields })
const continued = (messages: MeshMessage[], firstNewId: number | null = null) =>
  placeMessages(messages, NOON, firstNewId).map(({ isContinued }) => isContinued)

describe('placeMessages', () => {
  it('says each day once, by name while it is near', () => {
    const older = new Date(2026, 5, 10, 12)
    const messages = [
      at(1, older.getTime()),
      at(2, new Date(2026, 5, 16, 23, 59).getTime()),
      at(3, new Date(2026, 5, 17, 0, 1).getTime()),
      at(4, NOON),
    ]
    const date = older.toLocaleDateString(undefined, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    })
    const placed = placeMessages(messages, NOON, null)
    expect(placed.map(({ newDay }) => newDay)).toEqual([date, 'Yesterday', 'Today', null])
    expect(placed.map(({ message }) => message)).toEqual(messages)
  })

  it('has nothing to place in an empty conversation', () => {
    expect(placeMessages([], NOON, null)).toEqual([])
  })

  it('continues a run by one author until five minutes have passed', () => {
    expect(
      continued([at(1, NOON), at(2, NOON + 5 * MINUTE - 1), at(3, NOON + 10 * MINUTE - 1)]),
    ).toEqual([false, true, false])
  })

  it.each([
    ['someone else writes', { senderName: 'Alice' }],
    ['the operator writes, by the same name', { direction: 'out' }],
  ] as const)('starts another when %s', (_label, fields) => {
    expect(continued([at(1, NOON), at(2, NOON + 1, fields)])).toEqual([false, false])
  })

  it('starts another on a new day', () => {
    const midnight = new Date(2026, 5, 17).getTime()
    expect(continued([at(1, midnight - 1), at(2, midnight)])).toEqual([false, false])
  })

  it('marks the first new message, whose author is named again', () => {
    const messages = [at(1, NOON), at(2, NOON + 1), at(3, NOON + 2)]
    expect(placeMessages(messages, NOON, 2).map(({ isFirstNew }) => isFirstNew)).toEqual([
      false,
      true,
      false,
    ])
    expect(continued(messages, 2)).toEqual([false, false, true])
  })
})
