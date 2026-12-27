<template>
  <span class="mesh-unread-count">{{ count }}<MeshHiddenText> unread</MeshHiddenText></span>
</template>

<script setup lang="ts">
/** How many messages are yet to be read, on the button that leads to them. */
import MeshHiddenText from '../log/MeshHiddenText.vue'

defineProps<{ count: number }>()
</script>

<style scoped>
.mesh-unread-count {
  position: relative;
  min-width: 18px;
  padding: 1px 5px;
  box-sizing: border-box;
  background: var(--mesh-focus-bg, #ffffff);
  color: var(--mesh-focus-ink, #000000);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0;
  text-align: center;
}

/* The button takes the count's colour with the focus, so the count takes the button's. */
:focus-visible > .mesh-unread-count {
  background: var(--mesh-focus-ink, #000000);
  color: var(--mesh-focus-bg, #ffffff);
}
</style>
