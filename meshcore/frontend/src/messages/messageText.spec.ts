import { describe, expect, it } from 'vitest'
import { messageParts, replyingTo } from './messageText'

/** Mentions in a message. What matters: they read as names, and no other text is lost or changed. */

const plain = (text: string) => ({ text, isMention: false })
const mention = (text: string) => ({ text, isMention: true })

describe('replyingTo', () => {
  it.each([
    ['an empty draft', '', '@[Alice] '],
    ['what is already written', 'see you there', '@[Alice] see you there'],
    ['a draft to someone else, in place of them', '@[Bob]  hi', '@[Alice] hi'],
    ['a mention further in, which it keeps', 'ask @[Bob]', '@[Alice] ask @[Bob]'],
  ])('opens with a mention of them, before %s', (_label, draft, expected) => {
    expect(replyingTo('Alice', draft)).toBe(expected)
  })
})

describe('messageParts', () => {
  it.each([
    ['nothing', '', []],
    ['no mention', 'hello', [plain('hello')]],
    ['only a mention', '@[Alice]', [mention('@Alice')]],
    ['one at the start', '@[Alice] hi', [mention('@Alice'), plain(' hi')]],
    ['one at the end', 'hi @[Alice]', [plain('hi '), mention('@Alice')]],
    ['two together', '@[Al ice]@[Bob]', [mention('@Al ice'), mention('@Bob')]],
    ['an empty one', 'hi @[]', [plain('hi @[]')]],
    ['one never closed', 'hi @[Alice', [plain('hi @[Alice')]],
    ['one over two lines', '@[Al\nice]', [plain('@[Al\nice]')]],
    ['an address', 'a@b.test', [plain('a@b.test')]],
  ])('splits a text with %s', (_label, text, parts) => {
    expect(messageParts(text)).toEqual(parts)
  })
})
