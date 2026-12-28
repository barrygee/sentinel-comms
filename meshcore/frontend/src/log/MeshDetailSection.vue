<template>
  <section class="mesh-detail-section" :aria-labelledby="headingId">
    <h3 :id="headingId" class="mesh-detail-section-heading">{{ heading }}</h3>
    <slot />
  </section>
</template>

<script setup lang="ts">
/** One headed part of an opened row. */
import { useId } from 'vue'

defineProps<{ heading: string }>()

const headingId = useId()
</script>

<style scoped>
.mesh-detail-section {
  display: grid;
  gap: 10px;
}

.mesh-detail-section-heading {
  margin: 0;
  font-size: var(--mesh-heading-size, 13px);
  font-weight: 700;
  letter-spacing: var(--mesh-heading-spacing, 0.1em);
  text-transform: uppercase;
  color: var(--mesh-heading-ink, var(--mesh-accent-ink, #ffffff));
}
</style>
