<template>
  <MeshDisclosureRow class="mesh-packet-row" :open="open" @toggle="emit('toggle')">
    <template #summary>
      <span class="mesh-packet-row-heading">
        <MeshSymbolIcon :symbol="MESH_PACKET_SYMBOLS[meshPacketKind(packet.type)]" />
        <span class="mesh-packet-row-type">{{ typeLabel }}</span>
        <span class="mesh-packet-row-time">{{ heardAt }}</span>
      </span>
      <span v-if="packet.message" class="mesh-packet-row-message">
        <strong v-if="packet.message.senderName">{{ packet.message.senderName }}: </strong
        >{{ packet.message.text }}
      </span>
      <MeshRoutePath class="mesh-packet-row-path" :route="packet.hearing.route" />
      <span class="mesh-packet-row-counts">
        <strong v-if="part" class="mesh-packet-row-part">{{ PART_LABELS[part] }}</strong>
        {{ hopsLabel(packet.hearing) }} · {{ heardByLabel(packet.observationCount) }}
      </span>
    </template>
    <template v-if="canReplay" #action>
      <MeshReplayButton :packet-name="`${typeLabel}, ${heardAt}`" @click="emit('replay')" />
    </template>
    <slot />
  </MeshDisclosureRow>
</template>

<script setup lang="ts">
/** One packet in the log: what it is, what it says if readable, and the path it took. */
import { computed } from 'vue'
import type { MeshPacket } from '../api/meshTypes'
import { routeLegs } from '../map/packetAnimation'
import { MESH_PACKET_SYMBOLS, MESH_PACKET_TYPE_LABELS, meshPacketKind } from '../map/meshSymbols'
import type { MeshNodePart } from './packetFilter'
import MeshDisclosureRow from './MeshDisclosureRow.vue'
import MeshReplayButton from './MeshReplayButton.vue'
import MeshRoutePath from './MeshRoutePath.vue'
import MeshSymbolIcon from './MeshSymbolIcon.vue'
import { heardByLabel, hopsLabel, logTime } from './packetText'

const PART_LABELS: Record<MeshNodePart, string> = {
  sent: 'Sent',
  passedOn: 'Passed on',
  received: 'Received',
}

const props = defineProps<{
  packet: MeshPacket
  open: boolean
  /** What the node the log is for did with it, when it is for one. */
  part?: MeshNodePart | null
  /** The time now (Unix ms), to tell today's packets from older ones. */
  now: number
}>()
const emit = defineEmits<{ toggle: []; replay: [] }>()

const heardAt = computed(() => logTime(props.packet.firstHeardAt, props.now))
const canReplay = computed(() => routeLegs(props.packet.hearing.route).length > 0)
const typeLabel = computed(() => {
  const label = MESH_PACKET_TYPE_LABELS[props.packet.type]
  return props.packet.channelName ? `${label} · ${props.packet.channelName}` : label
})
</script>

<style scoped>
/* Four parts, two of which can wrap, need more air than a title and its second line. */
.mesh-packet-row {
  --mesh-row-gap: 10px;
  --mesh-row-padding: 18px;

  contain-intrinsic-size: auto 160px;
}

.mesh-packet-row-heading {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.1em;
}

.mesh-packet-row-type {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mesh-packet-row-time {
  flex: none;
  margin-left: auto;
  padding-left: 8px;
  font-size: 10px;
  font-weight: 400;
  letter-spacing: 0.08em;
  font-variant-numeric: tabular-nums;
  color: var(--mesh-muted-ink, rgb(255 255 255 / 70%));
}

.mesh-packet-row-message {
  font-size: 13px;
  font-weight: 400;
  line-height: 1.45;
  overflow-wrap: anywhere;
}

.mesh-packet-row-message strong {
  font-weight: 600;
}

/* Quieter than the message, and open enough to follow over several lines. */
.mesh-packet-row-path {
  font-size: 11px;
  font-weight: 400;
  letter-spacing: 0.04em;
  line-height: 1.8;
  color: var(--mesh-muted-ink, rgb(255 255 255 / 70%));
}

.mesh-packet-row-part {
  margin-right: 8px;
  font-weight: 600;
  color: var(--mesh-accent-ink, #ffffff);
}

.mesh-packet-row-counts {
  font-size: 10px;
  letter-spacing: 0.08em;
  color: var(--mesh-muted-ink, rgb(255 255 255 / 70%));
  font-weight: 400;
}
</style>
