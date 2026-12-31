import { describe, expect, it } from 'vitest'
import {
  arrangeConversations,
  movableAmong,
  moveWithin,
  NOTHING_ARRANGED,
  readArrangement,
  toggleFavourite,
} from './arrangement'
import type { MeshConversation } from './conversations'

const listOf = (...keys: string[]): MeshConversation[] =>
  keys.map((key) => ({ key, label: key }) as MeshConversation)
const keysOf = (conversations: MeshConversation[]): string[] => conversations.map(({ key }) => key)

describe('readArrangement', () => {
  it('takes what was saved, with each key once', () => {
    const saved = { favourites: ['a', 'b', 'a'], channelOrder: ['c', 'c'], colour: 'red' }
    expect(readArrangement(saved)).toEqual({ favourites: ['a', 'b'], channelOrder: ['c'] })
  })

  it.each([
    ['nothing', null],
    ['nothing at all', undefined],
    ['words', 'favourites'],
    ['a list missing', { favourites: [] }],
    ['a list that isn’t one', { favourites: 'a', channelOrder: [] }],
    ['a key that isn’t text', { favourites: [], channelOrder: ['a', 1] }],
  ])('refuses %s', (_what, saved) => {
    expect(readArrangement(saved)).toBeNull()
  })
})

describe('arrangeConversations', () => {
  it('puts the favourites first in their order, then the ordered, then the rest as they come', () => {
    const { favourites, others } = arrangeConversations(listOf('a', 'b', 'c', 'd', 'e'), {
      favourites: ['d', 'b'],
      channelOrder: ['e', 'b', 'a'],
    })
    expect(keysOf(favourites)).toEqual(['d', 'b'])
    expect(keysOf(others)).toEqual(['e', 'a', 'c'])
  })

  it('leaves out keys there is no conversation for', () => {
    const arranged = arrangeConversations(listOf('a'), { favourites: ['x'], channelOrder: ['y'] })
    expect(keysOf(arranged.favourites)).toEqual([])
    expect(keysOf(arranged.others)).toEqual(['a'])
  })
})

describe('toggleFavourite', () => {
  it('adds one below the others, and takes it out again', () => {
    const before = { favourites: ['a'], channelOrder: ['b'] }
    const added = toggleFavourite(before, 'b')
    expect(added).toEqual({ favourites: ['a', 'b'], channelOrder: ['b'] })
    expect(toggleFavourite(added, 'a')).toEqual({ favourites: ['b'], channelOrder: ['b'] })
    expect(before.favourites).toEqual(['a'])
  })
})

describe('movableAmong', () => {
  const arranged = { favourites: listOf('a', 'b'), others: listOf('c', 'd') }

  it('keeps a channel within the favourites or within the others', () => {
    expect(movableAmong(arranged, 'channels', 'b')).toEqual(['a', 'b'])
    expect(movableAmong(arranged, 'channels', 'c')).toEqual(['c', 'd'])
  })

  it('moves a contact only among the favourites', () => {
    expect(movableAmong(arranged, 'direct', 'a')).toEqual(['a', 'b'])
    expect(movableAmong(arranged, 'direct', 'c')).toEqual([])
  })
})

describe('moveWithin', () => {
  it.each([
    [0, ['c', 'a', 'b']],
    [1, ['a', 'c', 'b']],
    [2, ['a', 'b', 'c']],
  ])('puts a channel at place %i', (toIndex, channelOrder) => {
    expect(moveWithin(NOTHING_ARRANGED, ['a', 'b', 'c'], 'c', toIndex)).toEqual({
      favourites: [],
      channelOrder,
    })
  })

  it('orders the favourites on their own, and keeps those not listed just now', () => {
    const before = { favourites: ['a', 'elsewhere', 'b'], channelOrder: ['c'] }
    expect(moveWithin(before, ['a', 'b'], 'b', 0)).toEqual({
      favourites: ['b', 'a', 'elsewhere'],
      channelOrder: ['c'],
    })
  })
})
