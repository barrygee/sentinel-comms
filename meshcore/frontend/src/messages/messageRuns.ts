import type { MeshMessage } from '../api/meshTypes'

/** Messages by one author further apart than this each say who wrote them. */
const RUN_GAP_MS = 5 * 60_000

/** A message's place in its conversation. */
export interface PlacedMessage {
  message: MeshMessage
  /** The day it was recorded, on the first message of each day. */
  newDay: string | null
  /** Whether it is the first the operator hadn't seen when they opened the conversation. */
  isFirstNew: boolean
  /** Whether it follows another by its author closely enough not to name them again. */
  isContinued: boolean
}

function dayLabel(timeMs: number, now: number): string {
  const day = new Date(timeMs)
  const yesterday = new Date(now)
  yesterday.setDate(yesterday.getDate() - 1)
  if (day.toDateString() === new Date(now).toDateString()) return 'Today'
  if (day.toDateString() === yesterday.toDateString()) return 'Yesterday'
  return day.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })
}

/**
 * Messages in order, with where each day and each run of messages by one author begins.
 *
 * @param firstNewId the message that what is new starts from, or null when nothing is
 */
export function placeMessages(
  messages: readonly MeshMessage[],
  now: number,
  firstNewId: number | null,
): PlacedMessage[] {
  return messages.map((message, index) => {
    const previous = messages[index - 1]
    const isNewDay =
      !previous ||
      new Date(previous.recordedAt).toDateString() !== new Date(message.recordedAt).toDateString()
    return {
      message,
      newDay: isNewDay ? dayLabel(message.recordedAt, now) : null,
      isFirstNew: message.id === firstNewId,
      isContinued:
        !isNewDay &&
        message.id !== firstNewId &&
        previous.direction === message.direction &&
        previous.senderName === message.senderName &&
        message.recordedAt - previous.recordedAt < RUN_GAP_MS,
    }
  })
}
