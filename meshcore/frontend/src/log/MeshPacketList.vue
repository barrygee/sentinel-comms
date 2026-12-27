<template>
  <div class="mesh-packet-list">
    <ul v-if="listed.length > 0" class="mesh-packet-list-rows" aria-label="Packets, newest first">
      <MeshPacketRow
        v-for="packet in listed"
        :key="packet.hash"
        :packet="packet"
        :part="log.partInPacket(packet)"
        :open="packet.hash === openHash"
        :now="mesh.now"
        @toggle="toggle(packet.hash)"
        @replay="replay(packet)"
      >
        <p v-if="detail === null" class="mesh-packet-list-reading" role="status">
          {{
            failed
              ? 'This packet can’t be read. It may be too old to be kept.'
              : 'Reading the packet…'
          }}
        </p>
        <MeshPacketDetail
          v-else
          :detail="detail"
          @replay="mesh.requestOnMap({ kind: 'replay', packet: $event })"
        />
      </MeshPacketRow>
    </ul>
    <MeshLogButton
      v-if="listed.length < packets.length"
      class="mesh-packet-list-more"
      @click="rowLimit += ROWS_AT_A_TIME"
    >
      Show more
    </MeshLogButton>
    <template v-else-if="log.olderFrom !== null">
      <MeshLogButton
        class="mesh-packet-list-more"
        :disabled="log.olderState === 'reading'"
        @click="showOlder"
      >
        {{ log.olderState === 'reading' ? 'Reading older packets…' : 'Show older packets' }}
      </MeshLogButton>
      <p v-if="log.olderState === 'failed'" class="mesh-packet-list-note" role="alert">
        Older packets can’t be read. Try again.
      </p>
    </template>
  </div>
</template>

<script setup lang="ts">
/** The log's rows, one open at a time. */
import { computed, ref } from 'vue'
import type { MeshApi } from '../api/meshApi'
import type { MeshPacket, MeshPacketDetail as MeshPacketDetails } from '../api/meshTypes'
import { useMeshPacketDetail } from '../composables/useMeshPacketDetail'
import { useMeshLogStore } from '../stores/meshLogStore'
import { useMeshStore } from '../stores/meshStore'
import MeshLogButton from './MeshLogButton.vue'
import MeshPacketDetail from './MeshPacketDetail.vue'
import MeshPacketRow from './MeshPacketRow.vue'

const ROWS_AT_A_TIME = 100

const props = defineProps<{
  api: Pick<MeshApi, 'getPacket'>
  /** The packets to list, newest first. */
  packets: readonly MeshPacket[]
}>()
const emit = defineEmits<{
  /** The operator wants the packets from before those listed. */
  olderWanted: []
}>()

const mesh = useMeshStore()
const log = useMeshLogStore()
const openHash = ref<string | null>(null)
const rowLimit = ref(ROWS_AT_A_TIME)

const listed = computed(() => props.packets.slice(0, rowLimit.value))
const openPacket = computed(
  () => listed.value.find((packet) => packet.hash === openHash.value) ?? null,
)
const { detail, failed } = useMeshPacketDetail(props.api, openPacket)

function toggle(hash: string): void {
  openHash.value = openHash.value === hash ? null : hash
}

function showOlder(): void {
  rowLimit.value += ROWS_AT_A_TIME
  emit('olderWanted')
}

let latestReplay = 0

/** Draw a packet on the map again: along every route it was heard on, or the one listed if those can't be read. */
async function replay(packet: MeshPacket): Promise<void> {
  latestReplay += 1
  const thisReplay = latestReplay
  const whole = await props.api
    .getPacket(packet.hash)
    .catch((): MeshPacketDetails => ({ ...packet, details: {}, hearings: [packet.hearing] }))
  if (thisReplay === latestReplay) mesh.requestOnMap({ kind: 'replay', packet: whole })
}
</script>

<style scoped>
.mesh-packet-list {
  display: grid;
  justify-items: start;
}

.mesh-packet-list-rows {
  justify-self: stretch;
  margin: 0;
  padding: 0;
  list-style: none;
}

.mesh-packet-list-more,
.mesh-packet-list-note {
  margin: 20px 24px;
}

.mesh-packet-list-note {
  font-size: 11px;
  font-weight: 500;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  line-height: 1.45;
  color: var(--mesh-muted-ink, rgb(255 255 255 / 70%));
}

.mesh-packet-list-reading {
  margin: 0;
  font-size: 11px;
  line-height: 1.45;
  color: var(--mesh-muted-ink, rgb(255 255 255 / 70%));
  font-weight: 500;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}
</style>
