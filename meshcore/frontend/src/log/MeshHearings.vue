<template>
  <MeshDetailSection :heading="`Heard by ${hearings.length.toLocaleString()}`">
    <ol class="mesh-hearings">
      <MeshHearingEntry
        v-for="(hearing, index) in listed"
        :key="index"
        :hearing="hearing"
        :first-heard-at="detail.firstHeardAt"
      />
    </ol>
    <MeshLogButton v-if="listed.length < hearings.length" @click="showsAll = true">
      Show all {{ hearings.length.toLocaleString() }}
    </MeshLogButton>
  </MeshDetailSection>
</template>

<script setup lang="ts">
/** Every observer that heard a packet, the first first; the rest on request. */
import { computed, ref } from 'vue'
import type { MeshPacketDetail } from '../api/meshTypes'
import MeshDetailSection from './MeshDetailSection.vue'
import MeshHearingEntry from './MeshHearingEntry.vue'
import MeshLogButton from './MeshLogButton.vue'
import { isTransmission } from './packetFilter'

const HEARINGS_AT_FIRST = 5

const props = defineProps<{ detail: MeshPacketDetail }>()

const showsAll = ref(false)
/** Without the operator's own radio sending it, which is no hearing. */
const hearings = computed(() => props.detail.hearings.filter((hearing) => !isTransmission(hearing)))
const listed = computed(() =>
  showsAll.value ? hearings.value : hearings.value.slice(0, HEARINGS_AT_FIRST),
)
</script>

<style scoped>
.mesh-hearings {
  display: grid;
  gap: 28px;
  margin: 0;
  padding: 0;
  list-style: none;
}
</style>
