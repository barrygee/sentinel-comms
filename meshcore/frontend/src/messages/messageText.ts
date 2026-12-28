/** Part of a message: plain text, or someone it mentions. */
export interface MessagePart {
  text: string
  isMention: boolean
}

/** How MeshCore's apps write a mention: `@[Alice]`. */
const MENTION = /@\[([^\]\n]+)\]/g

/** A draft answering someone: it opens with a mention of them, in place of any it opened with. */
export function replyingTo(name: string, draft: string): string {
  return `@[${name}] ${draft.replace(/^@\[[^\]\n]+\]\s*/, '')}`
}

/** A message's text in parts, so that a mention can read `@Alice` and stand out. */
export function messageParts(text: string): MessagePart[] {
  const parts: MessagePart[] = []
  let shownUpTo = 0
  for (const mention of text.matchAll(MENTION)) {
    if (mention.index > shownUpTo) {
      parts.push({ text: text.slice(shownUpTo, mention.index), isMention: false })
    }
    parts.push({ text: `@${mention[1]}`, isMention: true })
    shownUpTo = mention.index + mention[0].length
  }
  if (shownUpTo < text.length) parts.push({ text: text.slice(shownUpTo), isMention: false })
  return parts
}
