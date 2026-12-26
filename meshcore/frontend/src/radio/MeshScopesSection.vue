<template>
  <div class="mesh-scopes-section">
    <BaseAccordionSection
      v-model:expanded="expanded"
      title="Scopes"
      :body-id="bodyId"
      body-class="mesh-scopes-section-body"
    >
      <!-- Only while unfolded: it reads the radio's settings for as long as it is there. -->
      <MeshScopes v-if="expanded" :api="api" />
    </BaseAccordionSection>
  </div>
</template>

<script setup lang="ts">
/** The scopes for the radio's channels, folded away until wanted. */
import { ref, useId } from 'vue'
import BaseAccordionSection from '@sentinel/ui/base/BaseAccordionSection.vue'
import MeshScopes, { type MeshScopesApi } from './MeshScopes.vue'

defineProps<{ api: MeshScopesApi }>()

const expanded = ref(false)
const bodyId = useId()
</script>

<style scoped>
.mesh-scopes-section {
  flex: none;
}

.mesh-scopes-section :deep(.mesh-scopes-section-body) {
  /* Scrolls by itself, so the traffic below stays in sight. */
  max-height: 45vh;
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: var(--mesh-muted-ink, rgb(255 255 255 / 70%)) transparent;
  padding-top: 8px;
}
</style>
