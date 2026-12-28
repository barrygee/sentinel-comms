<template>
  <div class="mesh-own-traffic" role="group" aria-label="Your radios’ traffic">
    <div
      v-for="radio in mesh.ownRadios"
      :key="radio.publicKey"
      class="mesh-own-traffic-radio"
      role="group"
      :aria-labelledby="`${id}-${radio.publicKey}`"
    >
      <span :id="`${id}-${radio.publicKey}`" class="mesh-own-traffic-name">{{ radio.name }}</span>
      <div class="mesh-own-traffic-ways">
        <MeshLogButton
          v-for="(label, direction) in DIRECTION_LABELS"
          :key="direction"
          :aria-pressed="log.wantsOwnTraffic(radio.publicKey, direction)"
          @click="log.toggleOwnTraffic(radio.publicKey, direction)"
        >
          {{ label }}
        </MeshLogButton>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
/** Narrows the traffic to the operator's own: in to, or out from, each of their radios. */
import { useId } from 'vue'
import { useMeshLogStore } from '../stores/meshLogStore'
import { useMeshStore } from '../stores/meshStore'
import MeshLogButton from './MeshLogButton.vue'
import type { MeshTrafficDirection } from './packetFilter'

const DIRECTION_LABELS: Record<MeshTrafficDirection, string> = { in: 'In', out: 'Out' }

const mesh = useMeshStore()
const log = useMeshLogStore()
const id = useId()
</script>

<style scoped>
.mesh-own-traffic {
  display: flex;
  flex-wrap: wrap;
  gap: 12px 24px;
}

.mesh-own-traffic-radio {
  display: grid;
  gap: 6px;
  min-width: 0;
}

/* As the node filters' labels, but a radio's name is kept as its owner wrote it. */
.mesh-own-traffic-name {
  font-size: 11px;
  font-weight: 500;
  letter-spacing: 0.08em;
  color: var(--mesh-ink, #ffffff);
  overflow-wrap: anywhere;
}

.mesh-own-traffic-ways {
  display: flex;
  gap: 6px;
}
</style>
