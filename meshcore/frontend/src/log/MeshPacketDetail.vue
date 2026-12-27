<template>
  <div class="mesh-packet-detail">
    <MeshDetailSection heading="Packet">
      <MeshFactList :facts="packetFacts" />
      <div class="mesh-packet-detail-replay">
        <MeshLogButton :disabled="!canReplay" @click="emit('replay', detail)">
          Replay on map
        </MeshLogButton>
        <span v-if="!canReplay" class="mesh-packet-detail-note">
          Fewer than two places on its path are known.
        </span>
      </div>
    </MeshDetailSection>
    <MeshHearings class="mesh-packet-detail-hearings" :detail="detail" />
    <div class="mesh-packet-detail-payload">
      <MeshDetailSection v-if="decoded.length > 0" heading="Decoded payload">
        <MeshFactList :facts="decoded" />
      </MeshDetailSection>
      <MeshDetailSection
        v-if="rawBytes.length > 0"
        :heading="wasHeard ? 'Raw bytes, as first heard' : 'Raw bytes, as transmitted'"
      >
        <MeshFactList :facts="rawBytes" />
      </MeshDetailSection>
    </div>
  </div>
</template>

<script setup lang="ts">
/** Everything known about one packet: who heard it, by which paths, what it says and its bytes. */
import { computed } from 'vue'
import type { MeshPacketDetail } from '../api/meshTypes'
import { routeLegs } from '../map/packetAnimation'
import MeshDetailSection from './MeshDetailSection.vue'
import MeshFactList, { type MeshFact } from './MeshFactList.vue'
import MeshHearings from './MeshHearings.vue'
import MeshLogButton from './MeshLogButton.vue'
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
  gap: 32px;
}

.mesh-packet-detail {
  padding-top: 12px;
}

/*
 * Under the columns of the row it opens from (MeshPacketRow): the facts under its time, symbol
 * and kind, who heard it under its text. The last row takes up what is left of the longer side.
 */
@container mesh-panel (min-width: 760px) {
  .mesh-packet-detail {
    grid-template: auto 1fr / 262px minmax(0, 1fr);
    align-items: start;
    gap: 32px 12px;
  }

  .mesh-packet-detail-hearings {
    grid-area: 1 / 2 / -1;
  }
}

/* And the payload under its path, so that a short path leaves no empty half. */
@container mesh-panel (min-width: 1000px) {
  .mesh-packet-detail {
    grid-template: auto / 292px minmax(0, 1fr) minmax(0, 1fr) 210px;
    /* The row's chevron and the gap before it. */
    padding-right: 22px;
  }

  .mesh-packet-detail-hearings {
    padding-right: 8px;
  }

  .mesh-packet-detail-payload {
    grid-area: 1 / 3 / auto / -1;
  }
}

/* A heading stands further from its rows than they do from each other. */
.mesh-packet-detail :deep(.mesh-detail-section) {
  gap: 16px;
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
