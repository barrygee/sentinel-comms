<template>
  <div class="mesh-log-node-heading">
    <MeshBackButton :label="`Unselect ${name}`" @click="emit('back')" />
    <h2 class="mesh-log-node-heading-name" :title="name">{{ name }}</h2>
  </div>
</template>

<script setup lang="ts">
/** The one node the traffic is for, in the place of the search, and the way back from it. */
import MeshBackButton from '../MeshBackButton.vue'

defineProps<{ name: string }>()
const emit = defineEmits<{ back: [] }>()
</script>

<style scoped>
.mesh-log-node-heading {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 6px;
  min-width: 0;
  padding-left: var(--mesh-panel-gutter, 20px);
}

.mesh-log-node-heading-name {
  min-width: 0;
  margin: 0;
  overflow: hidden;
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.1em;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
