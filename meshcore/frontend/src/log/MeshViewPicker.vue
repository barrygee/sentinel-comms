<template>
  <div class="mesh-view-picker">
    <BaseAccordionSection v-model:expanded="expanded" :title="title" :body-id="bodyId">
      <div class="mesh-view-picker-views" role="group" aria-label="List">
        <MeshLogButton
          v-for="(label, choice) in MESH_LOG_VIEW_LABELS"
          :key="choice"
          :aria-pressed="view === choice"
          @click="view = choice"
        >
          {{ label }}
        </MeshLogButton>
      </div>
    </BaseAccordionSection>
  </div>
</template>

<script setup lang="ts">
/** Chooses which list the live log shows. Folded away until wanted, with the choice in its title. */
import { computed, ref, useId } from 'vue'
import BaseAccordionSection from '@sentinel/ui/base/BaseAccordionSection.vue'
import type { MeshLogView } from '../stores/meshLogStore'
import MeshLogButton from './MeshLogButton.vue'

const MESH_LOG_VIEW_LABELS: Record<MeshLogView, string> = {
  packets: 'Packets',
  nodes: 'Nodes',
  messages: 'Channels',
}

const view = defineModel<MeshLogView>({ required: true })

const expanded = ref(false)
const bodyId = useId()
const title = computed(() => `Mesh traffic (${MESH_LOG_VIEW_LABELS[view.value]})`)
</script>

<style scoped>
.mesh-view-picker {
  flex: none;
}

.mesh-view-picker-views {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 8px 24px 16px;
}
</style>
