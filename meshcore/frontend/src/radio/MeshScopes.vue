<template>
  <MeshRadioPane v-slot="{ read }" :api="api" label="Scopes">
    <MeshPaneNote>
      A scope limits a channel’s messages to the repeaters set to pass it on. Add the ones used near
      you, then choose one for each channel below.
    </MeshPaneNote>
    <MeshNewScopeForm
      ref="newScopeForm"
      :error="changeError"
      :is-saving="isSaving"
      :add="(name) => add(name, read)"
    />
    <MeshSettingTable
      v-if="scopes.length > 0"
      label="Scopes added"
      name-header="Scope"
      :rows="scopes.map((scope) => ({ key: scope, label: scope }))"
    >
      <template #detail="{ rowKey }">
        <span class="mesh-scopes-use">{{ useOf(rowKey) }}</span>
      </template>
      <!-- Offered for one in use too: the server refuses, and says which channel to change first. -->
      <template #control="{ rowKey }">
        <BaseArmedRemoveAction
          :subject="`scope ${rowKey}`"
          tooltip-side="left"
          @confirm="remove(rowKey, read)"
        />
      </template>
    </MeshSettingTable>
    <MeshPaneNote v-else>No scopes yet.</MeshPaneNote>
    <MeshDetailSection heading="Channels">
      <MeshPaneNote v-if="channels.length === 0">
        Connect the companion radio to choose scopes for its channels.
      </MeshPaneNote>
      <MeshSettingTable
        v-else
        label="Scope of each channel"
        control-header="Scope"
        :rows="channels.map(({ index, name }) => ({ key: String(index), label: name }))"
        wide-control
      >
        <template #control="{ rowKey }">
          <MeshChannelScope
            uncaptioned
            :api="api"
            :channel="channelAt(rowKey)"
            :scopes="scopes"
            @changed="read"
          />
        </template>
      </MeshSettingTable>
    </MeshDetailSection>
    <MeshDefaultScope
      v-if="store.sending?.radio"
      :api="api"
      :default-scope="store.sending.radio.defaultScope"
      :scopes="scopes"
      @changed="read"
    />
  </MeshRadioPane>
</template>

<script lang="ts">
import type { MeshApi } from '../api/meshApi'

/** What the scopes need of the API. */
export type MeshScopesApi = Pick<
  MeshApi,
  | 'listMessages'
  | 'getSending'
  | 'signInToSend'
  | 'addScope'
  | 'removeScope'
  | 'setChannelScope'
  | 'setDefaultScope'
>
</script>

<script setup lang="ts">
/** The scopes a channel can be limited to, which one each of the radio's channels uses, and the radio's own. */
import { computed, ref } from 'vue'
import BaseArmedRemoveAction from '@sentinel/ui/base/BaseArmedRemoveAction.vue'
import type { MeshSendingChannel } from '../api/meshTypes'
import { useRadioChange } from '../composables/useRadioChange'
import MeshDetailSection from '../log/MeshDetailSection.vue'
import MeshChannelScope from '../messages/MeshChannelScope.vue'
import MeshNewScopeForm from '../messages/MeshNewScopeForm.vue'
import { useMeshMessagesStore } from '../stores/meshMessagesStore'
import MeshDefaultScope from './MeshDefaultScope.vue'
import MeshPaneNote from './MeshPaneNote.vue'
import MeshRadioPane from './MeshRadioPane.vue'
import MeshSettingTable from './MeshSettingTable.vue'

const props = defineProps<{ api: MeshScopesApi }>()

const store = useMeshMessagesStore()
const newScopeForm = ref<{ focus: () => void } | null>(null)
const { isSaving, changeError, change } = useRadioChange()

/* v8 ignore start -- the pane shows this list only once `sending` has been read */
const scopes = computed(() => store.sending?.scopes ?? [])
/* v8 ignore stop */

const channels = computed(() => store.sending?.radio?.channels ?? [])

/** The channel of a table row, which is keyed by its index on the radio. */
function channelAt(rowKey: string): MeshSendingChannel {
  return channels.value.find(({ index }) => String(index) === rowKey)!
}

/** Which of the radio's channels are limited to `scope`, in words. */
function useOf(scope: string): string {
  const usedBy = channels.value.filter((channel) => channel.scope === scope)
  return usedBy.length > 0
    ? `Used by ${usedBy.map(({ name }) => name).join(', ')}`
    : 'Not used by a channel'
}

async function add(name: string, read: () => Promise<void>): Promise<boolean> {
  const isAdded = await change(() => props.api.addScope(name), 'The scope could not be added.')
  if (isAdded) await read()
  return isAdded
}

async function remove(scope: string, read: () => Promise<void>): Promise<void> {
  if (await change(() => props.api.removeScope(scope), 'The scope could not be removed.')) {
    await read()
  }
  // The row's buttons have gone, and the keyboard would go with them.
  newScopeForm.value?.focus()
}
</script>

<style scoped>
/* On its own line, below the scope's name. */
.mesh-scopes-use {
  flex-basis: 100%;
  font-size: 10px;
  font-weight: 400;
  letter-spacing: 0.08em;
  overflow-wrap: anywhere;
  color: var(--mesh-muted-ink, rgb(255 255 255 / 70%));
}
</style>
