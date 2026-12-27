<template>
  <li class="mesh-message-divider" :class="{ 'mesh-message-divider--new': isNew }">{{ label }}</li>
</template>

<script setup lang="ts">
/** A line across a conversation: where a new day begins, or where what is unread does. */
defineProps<{
  label: string
  /** Whether it marks the unread messages, and so stands out. */
  isNew?: boolean
}>()
</script>

<style scoped>
.mesh-message-divider {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 18px 0 4px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;
  color: var(--mesh-muted-ink, rgb(255 255 255 / 70%));
}

.mesh-message-divider::before,
.mesh-message-divider::after {
  content: '';
  flex: 1;
  height: 1px;
  background: var(--mesh-control-hover-bg, rgb(255 255 255 / 12%));
}

.mesh-message-divider--new {
  color: var(--mesh-accent-ink, #ffffff);
}

.mesh-message-divider--new::before,
.mesh-message-divider--new::after {
  background: currentColor;
}
</style>
