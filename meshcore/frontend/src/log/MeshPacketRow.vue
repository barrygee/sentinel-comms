<template>
  <MeshDisclosureRow class="mesh-packet-row" :open="open" @toggle="emit('toggle')">
    <template #summary>
      <span class="mesh-packet-row-summary">
        <span class="mesh-packet-row-time">{{ heardAt }}</span>
        <MeshSymbolIcon
          :symbol="MESH_PACKET_SYMBOLS[kind]"
          :colour="packetColourOnPanel(ground, kind)"
        />
        <span class="mesh-packet-row-kind"
          >{{ packet.channelName ?? typeLabel
          }}<MeshHiddenText v-if="packet.channelName">, {{ typeLabel }}</MeshHiddenText></span
        >
        <span class="mesh-packet-row-text">{{ packetSummary(packet) }}</span>
        <MeshRoutePath class="mesh-packet-row-path" :route="onward" />
        <span class="mesh-packet-row-counts">
          <strong v-if="part" class="mesh-packet-row-part">{{ PART_LABELS[part] }} · </strong
          >{{ hopsLabel(packet.hearing)
          }}<span class="mesh-packet-row-heard-by">
            · {{ heardByLabel(packet.observationCount) }}</span
          >
        </span>
      </span>
    </template>
    <slot />
  </MeshDisclosureRow>
</template>

<script setup lang="ts">
/** One packet in the log: when, what it is, what it says if readable, and the path it took. */
import { computed } from 'vue'
import type { MeshPacket, MeshRoute } from '../api/meshTypes'
import { packetColourOnPanel, type MeshGround } from '../map/meshPalette'
import { MESH_PACKET_SYMBOLS, MESH_PACKET_TYPE_LABELS, meshPacketKind } from '../map/meshSymbols'
import type { MeshNodePart } from './packetFilter'
import MeshDisclosureRow from './MeshDisclosureRow.vue'
import MeshHiddenText from './MeshHiddenText.vue'
import MeshRoutePath from './MeshRoutePath.vue'
import MeshSymbolIcon from './MeshSymbolIcon.vue'
import { heardByLabel, hopsLabel, logTime, packetSummary } from './packetText'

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
const typeLabel = computed(() => MESH_PACKET_TYPE_LABELS[props.packet.type])
/** The way it went after its sender, whom the text beside it names. */
const onward = computed<MeshRoute>(() => {
  const { route } = props.packet.hearing
  return { ...route, stops: route.stops.filter((stop) => stop.kind !== 'sender') }
})
</script>

<style scoped>
.mesh-packet-row {
  --mesh-row-padding: 6px;

  contain-intrinsic-size: auto 56px;
}

/* Two lines where it is narrow: what it is and when, then what it says. */
.mesh-packet-row-summary {
  display: grid;
  grid-template:
    'symbol kind time' auto
    '. text counts' auto / 12px minmax(0, 1fr) auto;
  align-items: center;
  gap: 2px 10px;
}

.mesh-packet-row-summary > .mesh-symbol-icon {
  grid-area: symbol;
}

.mesh-packet-row-kind,
.mesh-packet-row-text,
.mesh-packet-row-path,
.mesh-packet-row-counts {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mesh-packet-row-time,
.mesh-packet-row-counts,
.mesh-packet-row-path {
  font-size: 10px;
  letter-spacing: 0.08em;
  font-variant-numeric: tabular-nums;
  color: var(--mesh-muted-ink, rgb(255 255 255 / 70%));
}

.mesh-packet-row-time {
  grid-area: time;
  text-align: end;
  white-space: nowrap;
}

.mesh-packet-row-kind {
  grid-area: kind;
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.1em;
}

.mesh-packet-row-text {
  grid-area: text;
  font-size: 13px;
}

.mesh-packet-row-counts {
  grid-area: counts;
  text-align: end;
}

.mesh-packet-row-part {
  font-weight: 600;
  color: var(--mesh-accent-ink, #ffffff);
}

/* The details have both. */
.mesh-packet-row-path,
.mesh-packet-row-heard-by {
  display: none;
}

@container mesh-panel (min-width: 760px) {
  .mesh-packet-row {
    --mesh-row-min-height: 34px;
    --mesh-row-padding: 4px;

    contain-intrinsic-size: auto 34px;
  }

  .mesh-packet-row-time,
  .mesh-packet-row-counts {
    text-align: start;
  }

  .mesh-packet-row-summary {
    grid-template:
      'time symbol kind text path counts' auto / 96px 12px 150px minmax(0, 1.5fr) minmax(0, 1.3fr)
      minmax(90px, max-content);
    gap: 0 12px;
  }

  .mesh-packet-row-path {
    display: block;
    grid-area: path;
  }
}

@container mesh-panel (min-width: 1000px) {
  .mesh-packet-row-summary {
    grid-template-columns: 96px 12px 160px minmax(0, 1.5fr) minmax(0, 1.5fr) 210px;
  }

  .mesh-packet-row-heard-by {
    display: inline;
  }
}
</style>
