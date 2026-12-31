<template>
  <div ref="routeElement" class="mesh-message-route">
    <MeshPaneNote v-if="note" role="status">{{ note }}</MeshPaneNote>
    <template v-else>
      <ol class="mesh-message-route-hearings">
        <MeshHearingEntry
          v-for="(hearing, index) in hearings"
          :key="index"
          :hearing="hearing"
          :opens-first="index === 0"
          :level="3"
        />
      </ol>
    </template>
    <div class="mesh-message-route-actions">
      <MeshLogButton v-if="canReplay" quiet @click="emit('replay', detail!)">
        <ReplayIcon />
        Replay on map
      </MeshLogButton>
      <MeshLogButton quiet class="mesh-message-route-hide" @click="emit('hide')">
        Hide path
      </MeshLogButton>
    </div>
  </div>
</template>

<script setup lang="ts">
/**
 * The way a message took: each time its packet was heard, and which repeaters passed it on before
 * that. For one sent from here that is the operator's own radio hearing repeaters repeat it.
 */
import { computed, onScopeDispose, ref, watch } from 'vue'
import ReplayIcon from '@sentinel/ui/icons/ReplayIcon.vue'
import type { MeshApi } from '../api/meshApi'
import type { MeshMessage, MeshPacketDetail } from '../api/meshTypes'
import { useMeshPacketDetail } from '../composables/useMeshPacketDetail'
import MeshHearingEntry from '../log/MeshHearingEntry.vue'
import MeshLogButton from '../log/MeshLogButton.vue'
import { isTransmission } from '../log/packetFilter'
import { routeLegs } from '../map/packetAnimation'
import MeshPaneNote from '../radio/MeshPaneNote.vue'
import { useMeshStore } from '../stores/meshStore'

const props = defineProps<{
  api: Pick<MeshApi, 'getPacket'>
  message: MeshMessage
}>()
const emit = defineEmits<{ replay: [packet: MeshPacketDetail]; hide: [] }>()

const mesh = useMeshStore()
/** Goes up as more of the packet is heard, to have it read again. */
const observationCount = ref(0)
const packet = computed(() => {
  const { packetHash } = props.message
  return packetHash === null ? null : { hash: packetHash, observationCount: observationCount.value }
})
const { detail, failed } = useMeshPacketDetail(props.api, packet)
onScopeDispose(
  mesh.onLivePacket((livePacket) => {
    if (livePacket.hash === props.message.packetHash) {
      observationCount.value = livePacket.observationCount
    }
  }),
)

const hearings = computed(() =>
  (detail.value?.hearings ?? []).filter((hearing) => !isTransmission(hearing)),
)
const routeElement = ref<HTMLElement | null>(null)
const canReplay = computed(() => hearings.value.some(({ route }) => routeLegs(route).length > 0))

// Opening a message draws its way on the map, once: it is read again as it is heard more.
watch(
  () => detail.value?.hash,
  () => {
    // The steps can be below what is on show of the conversation.
    routeElement.value!.scrollIntoView({ block: 'nearest' })
    if (detail.value && canReplay.value) mesh.requestOnMap({ kind: 'replay', packet: detail.value })
  },
  { flush: 'post' },
)

const note = computed(() => {
  if (hearings.value.length > 0) return ''
  const isOwn = props.message.direction === 'out'
  const nothingHeard = isOwn
    ? 'No repeater was heard passing this on.'
    : 'The route of this message isn’t known.'
  if (packet.value === null) return nothingHeard
  if (failed.value) return 'This route can’t be read. It may be too old to be kept.'
  if (detail.value === null) return 'Reading the route…'
  return nothingHeard
})
</script>

<style scoped>
.mesh-message-route {
  display: grid;
  gap: 10px;
  padding: 10px 0 6px;
}

.mesh-message-route-hearings {
  display: grid;
  gap: 16px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.mesh-message-route-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0 16px;
}

.mesh-message-route-hide {
  margin-left: auto;
}
</style>
