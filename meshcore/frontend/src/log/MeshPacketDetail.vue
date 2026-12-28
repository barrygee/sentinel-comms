<template>
  <div class="mesh-packet-detail">
    <MeshPacketBlock name="packet" heading="Packet">
      <MeshFactList :facts="packetFacts" />
      <div class="mesh-packet-detail-replay">
        <MeshLogButton :disabled="!canReplay" @click="emit('replay', detail)">
          <ReplayIcon />
          Replay on map
        </MeshLogButton>
        <span v-if="!canReplay" class="mesh-packet-detail-note">
          Fewer than two places on its path are known.
        </span>
      </div>
    </MeshPacketBlock>
    <MeshHearings class="mesh-packet-detail-hearings" :detail="detail" />
    <div class="mesh-packet-detail-payload">
      <MeshPacketBlock v-if="decoded.length > 0" name="payload" heading="Decoded payload">
        <MeshFactList :facts="decoded" />
      </MeshPacketBlock>
      <MeshPacketBlock
        v-if="rawBytes.length > 0"
        name="bytes"
        :heading="wasHeard ? 'Raw bytes, as first heard' : 'Raw bytes, as transmitted'"
      >
        <MeshFactList :facts="rawBytes" />
      </MeshPacketBlock>
    </div>
  </div>
</template>

<script setup lang="ts">
/** Everything known about one packet: who heard it, by which paths, what it says and its bytes. */
import { computed } from 'vue'
import ReplayIcon from '@sentinel/ui/icons/ReplayIcon.vue'
import type { MeshPacketDetail } from '../api/meshTypes'
import { routeLegs } from '../map/packetAnimation'
import MeshFactList, { type MeshFact } from './MeshFactList.vue'
import MeshHearings from './MeshHearings.vue'
import MeshLogButton from './MeshLogButton.vue'
import MeshPacketBlock from './MeshPacketBlock.vue'
import { packetBytes } from './packetBytes'
import { payloadFields } from './packetDetails'
import { isTransmission } from './packetFilter'
import { countLabel, dateAndTime, durationLabel } from './packetText'

const props = defineProps<{ detail: MeshPacketDetail }>()
const emit = defineEmits<{ replay: [packet: MeshPacketDetail] }>()

const canReplay = computed(() =>
  props.detail.hearings.some(({ route }) => routeLegs(route).length > 0),
)

const wasHeard = computed(() => props.detail.hearings.some((hearing) => !isTransmission(hearing)))

const packetFacts = computed<MeshFact[]>(() => {
  const { hash, firstHeardAt, lastHeardAt, hearings } = props.detail
  const facts: MeshFact[] = [
    {
      label: hearings.some(isTransmission) ? 'Transmitted' : 'First heard',
      value: dateAndTime(firstHeardAt),
    },
  ]
  if (hearings.length > 1) {
    facts.push({ label: 'Spread over', value: durationLabel(lastHeardAt - firstHeardAt) })
  }
  const firstHop = hearings.flatMap(({ path }) => path)[0]
  if (firstHop) {
    facts.push({ label: 'Hop names', value: `${countLabel(firstHop.length / 2, 'byte')} each` })
  }
  facts.push({ label: 'Packet hash', value: hash, isCode: true })
  return facts
})
const decoded = computed<MeshFact[]>(() => payloadFields(props.detail))
const rawBytes = computed<MeshFact[]>(() => {
  const { hearings } = props.detail
  const firstHearing = hearings.find((hearing) => !isTransmission(hearing)) ?? hearings[0]
  if (!firstHearing) return []
  return packetBytes(firstHearing.rawHex, firstHearing.routeType).map(({ label, hex }) => ({
    label,
    value: hex,
    isCode: true,
  }))
})
</script>

<style scoped>
.mesh-packet-detail,
.mesh-packet-detail-payload {
  display: grid;
  gap: 20px;
}

.mesh-packet-detail {
  padding-top: 12px;
}

/*
 * Columns only as wide as what they hold, side by side from the left, and the same for every
 * packet. The last row takes up what is left of the longer side.
 */
@container mesh-panel (min-width: 760px) {
  .mesh-packet-detail {
    grid-template: auto 1fr / 240px minmax(0, 1fr);
    align-items: start;
    gap: 20px 40px;
  }

  .mesh-packet-detail-hearings {
    grid-area: 1 / 2 / -1;
  }
}

/* And the payload beside them, where there is room. */
@container mesh-panel (min-width: 1100px) {
  .mesh-packet-detail {
    grid-template: auto / 240px 400px minmax(0, 1fr);
  }

  .mesh-packet-detail-payload {
    grid-area: 1 / 3;
  }
}

.mesh-packet-detail-replay {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 14px;
  margin-top: 10px;
}

.mesh-packet-detail-note {
  margin: 0;
  font-size: 13px;
  line-height: 1.45;
  color: var(--mesh-muted-ink, rgb(255 255 255 / 70%));
}
</style>
