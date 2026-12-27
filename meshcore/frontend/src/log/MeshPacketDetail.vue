<template>
  <div class="mesh-packet-detail">
    <div class="mesh-packet-detail-replay">
      <MeshLogButton :disabled="!canReplay" @click="emit('replay', detail)">
        Replay on map
      </MeshLogButton>
      <span v-if="!canReplay" class="mesh-packet-detail-note">
        Fewer than two places on its path are known.
      </span>
    </div>
    <MeshFactList :facts="packetFacts" />
    <MeshHearings class="mesh-packet-detail-hearings" :detail="detail" />
    <MeshDetailSection v-if="contents.length > 0" heading="Contents">
      <MeshFactList :facts="contents" />
    </MeshDetailSection>
    <MeshDetailSection
      v-if="rawBytes.length > 0"
      :heading="wasHeard ? 'Raw bytes, as first heard' : 'Raw bytes, as transmitted'"
    >
      <MeshFactList :facts="rawBytes" />
    </MeshDetailSection>
  </div>
</template>

<script setup lang="ts">
/** Everything known about one packet: who heard it, by which paths, its contents and its bytes. */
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
const contents = computed<MeshFact[]>(() => payloadFields(props.detail.details))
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
.mesh-packet-detail {
  display: grid;
  gap: 26px;
}

/* The facts beside who heard it. The last row takes up what is left of the longer side. */
@container mesh-panel (min-width: 760px) {
  .mesh-packet-detail {
    grid-template: repeat(4, auto) 1fr / minmax(0, 340px) minmax(0, 1fr);
    align-items: start;
    gap: 20px 40px;
  }

  .mesh-packet-detail-hearings {
    grid-area: 1 / 2 / -1;
  }
}

.mesh-packet-detail-replay {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 14px;
}

.mesh-packet-detail-note {
  margin: 0;
  font-size: 13px;
  line-height: 1.45;
  color: var(--mesh-muted-ink, rgb(255 255 255 / 70%));
}
</style>
