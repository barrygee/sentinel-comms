import type { MeshConversationKind } from '../stores/meshMessagesStore'
import type { MeshConversation } from './conversations'

/** How the operator arranged the lists of channels and contacts, by conversation key. */
export interface MeshArrangement {
  /** Those kept at the top of their list, in their order there. Both kinds are in here. */
  favourites: string[]
  /** The other channels, in the operator's order. One that isn't in here comes after them. */
  channelOrder: string[]
}

export const NOTHING_ARRANGED: MeshArrangement = { favourites: [], channelOrder: [] }

const isListOfKeys = (saved: unknown): saved is string[] =>
  Array.isArray(saved) && saved.every((key) => typeof key === 'string')

/** An arrangement as it was saved, or null when that isn't one: it can be edited by hand. */
export function readArrangement(saved: unknown): MeshArrangement | null {
  if (typeof saved !== 'object' || saved === null) return null
  const { favourites, channelOrder } = saved as Record<string, unknown>
  if (!isListOfKeys(favourites) || !isListOfKeys(channelOrder)) return null
  return { favourites: [...new Set(favourites)], channelOrder: [...new Set(channelOrder)] }
}

/** One kind's conversations as they are listed, in the two groups a conversation stays within. */
export interface ArrangedConversations {
  favourites: MeshConversation[]
  others: MeshConversation[]
}

/**
 * Put one kind's conversations in the operator's order. Contacts that aren't favourites stay as
 * they come, latest first, or a new message could go unseen far down.
 */
export function arrangeConversations(
  conversations: readonly MeshConversation[],
  { favourites, channelOrder }: MeshArrangement,
): ArrangedConversations {
  const inOrder = (keys: readonly string[]): MeshConversation[] =>
    keys.flatMap((key) => conversations.find((conversation) => conversation.key === key) ?? [])
  const favouriteKeys = new Set(favourites)
  const placedKeys = new Set([...favourites, ...channelOrder])
  return {
    favourites: inOrder(favourites),
    others: [
      ...inOrder(channelOrder.filter((key) => !favouriteKeys.has(key))),
      ...conversations.filter(({ key }) => !placedKeys.has(key)),
    ],
  }
}

/** Make a conversation a favourite, below the others, or no longer one. */
export function toggleFavourite(arrangement: MeshArrangement, key: string): MeshArrangement {
  const { favourites } = arrangement
  return {
    ...arrangement,
    favourites: favourites.includes(key)
      ? favourites.filter((favourite) => favourite !== key)
      : [...favourites, key],
  }
}

/** The conversations that `key` can be moved among, in the order they are listed: none if it can't be. */
export function movableAmong(
  { favourites, others }: ArrangedConversations,
  kind: MeshConversationKind,
  key: string,
): string[] {
  const groups = kind === 'channels' ? [favourites, others] : [favourites]
  const group = groups.find((conversations) =>
    conversations.some((conversation) => conversation.key === key),
  )
  return group?.map((conversation) => conversation.key) ?? []
}

/**
 * Move a conversation to another place in its group.
 *
 * @param group the group's keys as they are listed, from {@link movableAmong}
 * @param toIndex its new place among them
 */
export function moveWithin(
  arrangement: MeshArrangement,
  group: readonly string[],
  key: string,
  toIndex: number,
): MeshArrangement {
  const moved = group.filter((other) => other !== key)
  moved.splice(toIndex, 0, key)
  const list = arrangement.favourites.includes(key) ? 'favourites' : 'channelOrder'
  // Those not listed just now, such as another radio's channels, are kept.
  const unlisted = arrangement[list].filter((other) => !group.includes(other))
  return { ...arrangement, [list]: [...moved, ...unlisted] }
}
