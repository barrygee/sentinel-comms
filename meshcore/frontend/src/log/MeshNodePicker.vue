<template>
  <div class="mesh-node-picker">
    <span class="mesh-node-picker-label" aria-hidden="true">{{ label }}</span>
    <MeshSelectMenu
      v-model="modelValue"
      :options="options"
      :selected-label="chosenLabel"
      :accessible-name="label"
    />
  </div>
</template>

<script setup lang="ts">
/** Chooses one node, latest active first, or any. */
import { computed } from 'vue'
import MeshSelectMenu, { type MeshSelectOption } from '../MeshSelectMenu.vue'
import { MESH_NODE_SYMBOLS } from '../map/meshSymbols'
import { searchNodes } from '../nodes/nodeSearch'
import { useMeshStore } from '../stores/meshStore'
import { nodeLabel } from './packetText'

const ANY_NODE = 'Any node'

defineProps<{ label: string }>()
/** The chosen node's public key, or null for any node. */
const modelValue = defineModel<string | null>({ required: true })

const store = useMeshStore()
const options = computed<MeshSelectOption<string | null>[]>(() => [
  { value: null, label: ANY_NODE },
  ...searchNodes(store.nodes.values(), '').map((node) => ({
    value: node.publicKey,
    label: nodeLabel(node),
    detail: MESH_NODE_SYMBOLS[node.role].label,
  })),
])
const chosenLabel = computed(() => {
  const publicKey = modelValue.value
  if (publicKey === null) return ANY_NODE
  return nodeLabel(store.nodes.get(publicKey) ?? { name: null, publicKey })
})
</script>

<style scoped>
.mesh-node-picker {
  display: grid;
  grid-template-columns: 72px minmax(0, 1fr);
  align-items: center;
}

.mesh-node-picker-label {
  font-size: 9px;
  font-weight: 400;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  color: var(--mesh-ink, #ffffff);
}
</style>
