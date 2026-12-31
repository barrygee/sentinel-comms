<template>
  <div class="mesh-route-steps">
    <p v-if="route.meaning === 'ahead'" class="mesh-route-steps-note">Still to come</p>
    <ol class="mesh-route-steps-list">
      <li v-for="(step, index) in steps" :key="index" class="mesh-route-step">
        <span class="mesh-route-step-number" aria-hidden="true">{{ index + 1 }}</span>
        <div class="mesh-route-step-text">
          <span class="mesh-route-step-part">{{ step.part }}</span>
          <strong class="mesh-route-step-name"><MeshRouteStopName :stop="step.stop" /></strong>
          <span v-if="step.known" class="mesh-route-step-detail">{{ step.known }}</span>
          <span v-if="step.uncertainty" class="mesh-route-step-detail">{{ step.uncertainty }}</span>
        </div>
      </li>
    </ol>
  </div>
</template>

<script setup lang="ts">
/** A packet's way through the mesh, one step to a line: each node, its part, and what is known of it. */
import { computed } from 'vue'
import type { MeshRoute, MeshRouteStop } from '../api/meshTypes'
import { nodePosition } from '../map/meshPositions'
import { MESH_NODE_SYMBOLS } from '../map/meshSymbols'
import { useMeshStore } from '../stores/meshStore'
import MeshRouteStopName from './MeshRouteStopName.vue'
import { nodeLabel, positionLabel, shortKey } from './packetText'

const PART_LABELS: Record<MeshRoute['meaning'], Record<MeshRouteStop['kind'], string>> = {
  travelled: {
    sender: 'Sent by',
    hop: 'Passed on by',
    observer: 'Heard by',
    destination: 'For',
  },
  ahead: {
    sender: 'Sent by',
    hop: 'To be passed on by',
    observer: 'Heard by',
    destination: 'For',
  },
}

const props = defineProps<{ route: MeshRoute }>()

const mesh = useMeshStore()
const steps = computed(() =>
  props.route.stops.map((stop) => ({
    stop,
    part: PART_LABELS[props.route.meaning][stop.kind],
    known: knownOf(stop),
    uncertainty: stop.ambiguous || stop.publicKey === null ? uncertaintyOf(stop) : null,
  })),
)

/** The role, key and position of the node at a stop, or null when no known node fits. */
function knownOf(stop: MeshRouteStop): string | null {
  if (stop.publicKey === null) return null
  const node = mesh.nodes.get(stop.publicKey)
  const position = nodePosition(stop)
  return (
    [
      ...(node ? [MESH_NODE_SYMBOLS[node.role].label] : []),
      `key ${shortKey(stop.publicKey)}`,
      position ? positionLabel(position) : 'position not known',
    ]
      // Where it takes two lines it breaks between facts, never within one or before a dot.
      .map((fact) => fact.replaceAll(' ', '\u00a0'))
      .join('\u00a0· ')
  )
}

function uncertaintyOf({ namedAs, candidates }: MeshRouteStop): string {
  if (candidates.length === 0) return `The packet says ${namedAs}: no known node fits`
  const names = candidates.map(nodeLabel).join(', ')
  return `The packet says ${namedAs}: may be ${names}, or a node not heard yet`
}
</script>

<style scoped>
.mesh-route-steps {
  display: grid;
  gap: 8px;
}

.mesh-route-steps-note,
.mesh-route-steps-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.mesh-route-steps-note,
.mesh-route-step-detail,
.mesh-route-step-number {
  font-size: 10px;
  font-weight: 400;
  letter-spacing: 0.08em;
  line-height: 20px;
  color: var(--mesh-muted-ink, rgb(255 255 255 / 70%));
}

.mesh-route-step {
  position: relative;
  display: grid;
  grid-template-columns: 18px minmax(0, 1fr);
  align-items: baseline;
  gap: 10px;
  padding-bottom: 16px;
}

/* The way on to the next step. */
.mesh-route-step:not(:last-child)::before {
  content: '';
  position: absolute;
  top: 24px;
  bottom: 4px;
  left: 8px;
  width: 1px;
  background: currentcolor;
  opacity: 0.25;
}

.mesh-route-step:last-child {
  padding-bottom: 0;
}

.mesh-route-step-number {
  text-align: center;
  font-variant-numeric: tabular-nums;
}

.mesh-route-step-text {
  display: grid;
  overflow-wrap: anywhere;
}

/* Its part stands out more than the node's name, as a fact's label does. */
.mesh-route-step-part {
  font-size: 9px;
  font-weight: 700;
  line-height: 20px;
  letter-spacing: 0.14em;
  text-transform: uppercase;
}

.mesh-route-step-name {
  font-size: 13px;
  font-weight: 500;
  line-height: 20px;
}
</style>
