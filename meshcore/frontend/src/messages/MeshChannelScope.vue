<template>
  <MeshScopeMenu
    :scope="channel.scope"
    :scopes="scopes"
    none-label="The radio’s own setting"
    none-short-label="Default"
    :caption="uncaptioned ? '' : 'Scope'"
    :accessible-name="`Scope of ${channel.name}`"
    :save="(scope) => api.setChannelScope(channel.index, channel.name, scope)"
    :add-scope="api.addScope"
    @changed="emit('changed')"
  />
</template>

<script setup lang="ts">
/** Which scope a channel's messages are limited to. */
import type { MeshApi } from '../api/meshApi'
import type { MeshSendingChannel } from '../api/meshTypes'
import MeshScopeMenu from './MeshScopeMenu.vue'

defineProps<{
  api: Pick<MeshApi, 'setChannelScope' | 'addScope'>
  channel: MeshSendingChannel
  /** The scopes to choose from. */
  scopes: string[]
  /** For a table, which has the words beside it. */
  uncaptioned?: boolean
}>()
const emit = defineEmits<{
  /** What the store holds is out of date. */
  changed: []
}>()
</script>
