import { onScopeDispose, ref, watch, type Ref } from 'vue'
import type { MeshApi } from '../api/meshApi'
import { useMeshMessagesStore } from '../stores/meshMessagesStore'

export const MESH_MESSAGES_POLL_MS = 5_000
/** Often enough for the lists to be up to date when they open, while the messages are out of sight. */
export const MESH_OUT_OF_SIGHT_POLL_MS = 20_000
/** The most the API gives at once. */
const MESSAGE_LIMIT = 500

/**
 * Keep the messages and the radio's channels and contacts up to date for as long as the caller lasts.
 *
 * @param areInView whether the messages are on screen, which they are read more often for
 */
export function useMeshMessages(
  api: Pick<MeshApi, 'listMessages' | 'getSending'>,
  areInView: Ref<boolean> = ref(true),
): {
  read: () => Promise<void>
} {
  const store = useMeshMessagesStore()
  let latestRead = 0

  async function read(): Promise<void> {
    const thisRead = ++latestRead
    try {
      const [messages, sending] = await Promise.all([
        api.listMessages({ limit: MESSAGE_LIMIT }),
        api.getSending(),
      ])
      // An answer overtaken by a later read is out of date.
      if (thisRead === latestRead) store.receive(messages, sending)
    } catch {
      // What was read before stays on show.
      if (thisRead === latestRead && store.readState === 'reading') store.readState = 'failed'
    }
  }

  let pollTimer: ReturnType<typeof setInterval> | undefined
  watch(
    areInView,
    (inView) => {
      void read()
      clearInterval(pollTimer)
      pollTimer = setInterval(
        () => void read(),
        inView ? MESH_MESSAGES_POLL_MS : MESH_OUT_OF_SIGHT_POLL_MS,
      )
    },
    { immediate: true },
  )
  onScopeDispose(() => clearInterval(pollTimer))
  return { read }
}
