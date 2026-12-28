<template>
  <div class="mesh-direct-actions">
    <div class="mesh-direct-actions-new">
      <MeshSelectMenu
        :model-value="null"
        :options="people"
        selected-label="New message"
        accessible-name="New message to"
        :disabled="people.length === 0"
        @update:model-value="start"
      />
    </div>
    <MeshLogButton
      v-if="store.sending?.signedIn"
      :disabled="isAnnouncing"
      title="Tell everyone in reach who your radio is, so they can message you"
      @click="announce"
    >
      Announce
    </MeshLogButton>
    <p class="mesh-direct-actions-outcome" aria-live="polite">{{ outcome }}</p>
  </div>
</template>

<script setup lang="ts">
/**
 * Above the direct messages: writing to someone new, and announcing the radio, as only those who
 * have heard it announced can write to it or read what it sends them.
 */
import { computed, ref } from 'vue'
import { MeshApiError, type MeshApi } from '../api/meshApi'
import MeshLogButton from '../log/MeshLogButton.vue'
import { nodeLabel } from '../log/packetText'
import MeshSelectMenu, { type MeshSelectOption } from '../MeshSelectMenu.vue'
import { useMeshMessagesStore } from '../stores/meshMessagesStore'

const props = defineProps<{ api: Pick<MeshApi, 'announceRadio'> }>()
const emit = defineEmits<{
  /** Write to the node with this public key. */
  start: [publicKey: string]
}>()

const store = useMeshMessagesStore()
const isAnnouncing = ref(false)
const outcome = ref('')
const people = computed<MeshSelectOption<string | null>[]>(() =>
  store.people.map((node) => ({ value: node.publicKey, label: nodeLabel(node) })),
)

function start(publicKey: string | null): void {
  if (publicKey !== null) emit('start', publicKey)
}

async function announce(): Promise<void> {
  isAnnouncing.value = true
  outcome.value = ''
  try {
    await props.api.announceRadio()
    outcome.value = 'Announced.'
  } catch (error) {
    const reason = error instanceof MeshApiError ? error.reason : null
    outcome.value = reason ?? 'The radio could not be announced.'
  } finally {
    isAnnouncing.value = false
  }
}
</script>

<style scoped>
.mesh-direct-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 13px var(--mesh-panel-gutter, 20px) 0;
}

/* Beside each other: the list to choose from takes the room the button leaves. */
.mesh-direct-actions-new {
  flex: 1 1 0;
  min-width: 140px;
}

.mesh-direct-actions-outcome {
  flex-basis: 100%;
  margin: 0;
  font-size: 13px;
  line-height: 1.45;
  color: var(--mesh-muted-ink, rgb(255 255 255 / 70%));
}

/* Kept in the page while empty, or what appears in it isn't read out. */
.mesh-direct-actions-outcome:empty {
  margin-top: -8px;
}
</style>
