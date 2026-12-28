<template>
  <MeshDisclosureRow class="mesh-packet-row" :open="open" @toggle="emit('toggle')">
    <template #summary>
      <span class="mesh-packet-row-title">
        <span class="mesh-packet-row-time">{{ heardAt }}</span>
        <MeshSymbolIcon
          :symbol="MESH_PACKET_SYMBOLS[kind]"
          :colour="packetColourOnPanel(ground, kind)"
        />
        <span class="mesh-packet-row-kind">{{ MESH_PACKET_TYPE_LABELS[packet.type] }}</span>
      </span>
      <span class="mesh-packet-row-sender">{{ packetSender(packet) }}</span>
      <span class="mesh-packet-row-counts">
        <strong v-if="part" class="mesh-packet-row-part">{{ PART_LABELS[part] }} · </strong
        >{{ hopsLabel(packet.hearing) }} · {{ heardByLabel(packet.observationCount) }}
      </span>
    </template>
    <slot />
  </MeshDisclosureRow>
</template>

<script setup lang="ts">
/** One packet in the log: when it was heard, what it is, who sent it, and how far it came. */
import { computed } from 'vue'
import type { MeshPacket } from '../api/meshTypes'
import { packetColourOnPanel, type MeshGround } from '../map/meshPalette'
import { MESH_PACKET_SYMBOLS, MESH_PACKET_TYPE_LABELS, meshPacketKind } from '../map/meshSymbols'
import type { MeshNodePart } from './packetFilter'
import MeshDisclosureRow from './MeshDisclosureRow.vue'
import MeshSymbolIcon from './MeshSymbolIcon.vue'
import { heardByLabel, hopsLabel, logTime, packetSender } from './packetText'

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
  /** The basemap on screen, for the colour of the packet's symbol there. */
  ground: MeshGround
  /** The time now (Unix ms), to tell today's packets from older ones. */
  now: number
}>()
const emit = defineEmits<{ toggle: [] }>()

const kind = computed(() => meshPacketKind(props.packet.type))
const heardAt = computed(() => logTime(props.packet.firstHeardAt, props.now))
</script>

<style scoped>
/* The type and spacing of a row in the FILTER panes of the host's other sections. */
.mesh-packet-row {
  --mesh-row-gap: 3px;

  contain-intrinsic-size: auto 82px;
}

.mesh-packet-row-title {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.1em;
}

.mesh-packet-row-time {
  flex: none;
  letter-spacing: 0.04em;
  font-variant-numeric: tabular-nums;
}

.mesh-packet-row-kind,
.mesh-packet-row-sender,
.mesh-packet-row-counts {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* A set height, as an emoji in a name would make its row taller. */
.mesh-packet-row-sender {
  height: 18px;
  font-size: 13px;
  line-height: 18px;
}

.mesh-packet-row-counts {
  font-size: 10px;
  letter-spacing: 0.08em;
  font-variant-numeric: tabular-nums;
  color: var(--mesh-muted-ink, rgb(255 255 255 / 70%));
}

.mesh-packet-row-part {
  font-weight: 600;
  color: var(--mesh-accent-ink, #ffffff);
}
</style>
