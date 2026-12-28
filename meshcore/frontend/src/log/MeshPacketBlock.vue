<template>
  <MeshDetailAccordion v-model:open="isOpen" :level="3">
    <template #heading>{{ heading }}</template>
    <slot />
  </MeshDetailAccordion>
</template>

<script setup lang="ts">
/** One block of a packet's details. One that is folded away stays so in every packet opened. */
import { computed } from 'vue'
import { useMeshLogStore, type MeshPacketBlockName } from '../stores/meshLogStore'
import MeshDetailAccordion from './MeshDetailAccordion.vue'

const props = defineProps<{ name: MeshPacketBlockName; heading: string }>()

const log = useMeshLogStore()
const isOpen = computed({
  get: () => !log.foldedBlocks.includes(props.name),
  set: (open: boolean) => log.foldBlock(props.name, !open),
})
</script>
