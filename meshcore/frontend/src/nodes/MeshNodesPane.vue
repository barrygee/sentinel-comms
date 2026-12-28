<template>
  <MeshListPane
    v-model:search-text="searchText"
    label="Mesh nodes"
    search-label="Search nodes"
    search-placeholder="NAME OR KEY"
  >
    <MeshNodeList :search-text="searchText" :ground="ground" @locate="emit('locate')" />
  </MeshListPane>
</template>

<script setup lang="ts">
/**
 * The mesh's nodes with the search over them, as large as its host makes it. It is the text
 * equivalent of the map's nodes, so whatever the map shows of them can be found here.
 */
import { ref } from 'vue'
import type { MeshGround } from '../map/meshPalette'
import MeshListPane from '../panel/MeshListPane.vue'
import MeshNodeList from './MeshNodeList.vue'

defineProps<{
  /** The basemap on screen, for the nodes' colours. */
  ground: MeshGround
}>()
const emit = defineEmits<{
  /** The operator asked to see a node's place on the map. */
  locate: []
}>()

const searchText = ref('')
</script>
