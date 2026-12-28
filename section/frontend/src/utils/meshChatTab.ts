import type { MeshConversationKind } from '@sentinel/meshcore/stores/meshMessagesStore'

/** The sub-tabs under MESH, in the order the rail shows them. */
export const MESH_CHAT_KINDS: readonly MeshConversationKind[] = ['channels', 'direct']

export const MESH_CHAT_LABELS: Record<MeshConversationKind, string> = {
  channels: 'CHANNELS',
  direct: 'DIRECT',
}

/** Before a kind of conversation in the id of its rail button: `mesh:channels`. */
export const MESH_CHAT_TAB_PREFIX = 'mesh:'

/** The kind of conversation a `mesh:<kind>` rail button id names, or null for any other id. */
export function meshChatKindOfTab(tabId: string): MeshConversationKind | null {
  return MESH_CHAT_KINDS.find((kind) => tabId === `${MESH_CHAT_TAB_PREFIX}${kind}`) ?? null
}
