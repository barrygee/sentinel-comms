import type { MeshMessage } from '../api/meshTypes'
import type { MeshConversation } from './conversations'

const STORAGE_KEY = 'mesh_readMarkers'

/** How far this browser's operator has read. Times are the messages' own, so a wrong clock is no matter. */
export interface MeshReadMarkers {
  /** Everything up to here was there before anything was counted (Unix ms), or null before the first read. */
  countedFrom: number | null
  /** The latest message seen, by conversation (Unix ms). */
  seenUntil: Record<string, number>
}

/** What was read the last time this browser was open, if it says. */
export function loadReadMarkers(): MeshReadMarkers {
  const nothingRead: MeshReadMarkers = { countedFrom: null, seenUntil: {} }
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as MeshReadMarkers | null
    if (typeof saved?.countedFrom !== 'number' || typeof saved.seenUntil !== 'object') {
      return nothingRead
    }
    return { countedFrom: saved.countedFrom, seenUntil: { ...saved.seenUntil } }
  } catch {
    return nothingRead
  }
}

export function saveReadMarkers(markers: MeshReadMarkers): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(markers))
  } catch {
    // Storage is full or switched off: the counts then last only as long as the page.
  }
}

/** A conversation's messages that came in since it was last seen, oldest first. */
export function unreadMessages(
  { key, messages }: Pick<MeshConversation, 'key' | 'messages'>,
  { countedFrom, seenUntil }: MeshReadMarkers,
): MeshMessage[] {
  if (countedFrom === null) return []
  const readUntil = Math.max(countedFrom, seenUntil[key] ?? 0)
  return messages.filter(
    ({ direction, recordedAt }) => direction === 'in' && recordedAt > readUntil,
  )
}
