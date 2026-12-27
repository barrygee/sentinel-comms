import { describe, expect, it, vi } from 'vitest'
import { meshMessage } from '../testing/meshFixtures'
import { loadReadMarkers, saveReadMarkers, unreadMessages } from './readMarkers'

/** What has been read. What matters: only new messages from others count, and bad storage does no harm. */

const NOTHING_READ = { countedFrom: null, seenUntil: {} }
const conversation = (...recordedAt: number[]) => ({
  key: 'channel:#test',
  messages: recordedAt.map((at) => meshMessage(at, { recordedAt: at })),
})

describe('the saved markers', () => {
  it('come back as they were saved', () => {
    expect(loadReadMarkers()).toEqual(NOTHING_READ)
    const markers = { countedFrom: 5, seenUntil: { 'channel:#test': 9 } }
    saveReadMarkers(markers)
    expect(loadReadMarkers()).toEqual(markers)
  })

  it.each([
    ['not JSON', '{'],
    ['another kind of value', '"yes"'],
    ['no start', '{"seenUntil":{}}'],
    ['no conversations', '{"countedFrom":5}'],
  ])('count as nothing read when they are %s', (_label, saved) => {
    localStorage.setItem('mesh_readMarkers', saved)
    expect(loadReadMarkers()).toEqual(NOTHING_READ)
  })

  it('needn’t be saved for the page to work', () => {
    const setItem = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('full')
    })
    expect(() => saveReadMarkers({ countedFrom: 5, seenUntil: {} })).not.toThrow()
    expect(setItem).toHaveBeenCalledOnce()
  })
})

describe('unreadMessages', () => {
  const unreadTimes = (...given: Parameters<typeof unreadMessages>) =>
    unreadMessages(...given).map(({ recordedAt }) => recordedAt)

  it('are those that came in since the conversation was last seen, oldest first', () => {
    const { messages, key } = conversation(4, 6, 8)
    expect(unreadTimes({ key, messages }, { countedFrom: 5, seenUntil: {} })).toEqual([6, 8])
    expect(unreadTimes({ key, messages }, { countedFrom: 5, seenUntil: { [key]: 6 } })).toEqual([8])
    // Seen before counting began.
    expect(unreadTimes({ key, messages }, { countedFrom: 5, seenUntil: { [key]: 1 } })).toEqual([
      6, 8,
    ])
  })

  it('are none before the first read, nor what was sent from here', () => {
    expect(unreadTimes(conversation(4), NOTHING_READ)).toEqual([])
    const messages = [meshMessage(1, { recordedAt: 9, direction: 'out' })]
    expect(unreadTimes({ key: 'a', messages }, { countedFrom: 5, seenUntil: {} })).toEqual([])
  })
})
