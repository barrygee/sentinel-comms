<template>
  <span class="mesh-move-buttons">
    <MeshRowButton
      ref="upButton"
      :accessible-name="`Move ${label} up`"
      :aria-disabled="isFirst || undefined"
      @click="isFirst || emit('move', -1)"
    >
      <ChevronIcon class="mesh-move-buttons-up" />
    </MeshRowButton>
    <MeshRowButton
      ref="downButton"
      :accessible-name="`Move ${label} down`"
      :aria-disabled="isLast || undefined"
      @click="isLast || emit('move', 1)"
    >
      <ChevronIcon />
    </MeshRowButton>
    <!-- For a pointer alone: the buttons do the same with a keyboard or a screen reader. -->
    <span
      class="mesh-move-buttons-grip"
      aria-hidden="true"
      title="Drag to move"
      @pointerdown="emit('grab', $event)"
    >
      <svg width="10" height="14" viewBox="0 0 10 14" fill="currentColor">
        <path d="M0 3h10v1.2H0zM0 6.4h10v1.2H0zM0 9.8h10V11H0z" />
      </svg>
    </span>
  </span>
</template>

<script setup lang="ts">
/** Moves a row up or down its list, by a step or by dragging. */
import { ref } from 'vue'
import ChevronIcon from '@sentinel/ui/icons/ChevronIcon.vue'
import MeshRowButton from './MeshRowButton.vue'

defineProps<{
  /** What the row is called. */
  label: string
  isFirst: boolean
  isLast: boolean
}>()
const emit = defineEmits<{
  /** One place up (-1) or down (1). */
  move: [step: -1 | 1]
  /** The pointer took hold of the grip. */
  grab: [event: PointerEvent]
}>()

const upButton = ref<InstanceType<typeof MeshRowButton>>()
const downButton = ref<InstanceType<typeof MeshRowButton>>()

defineExpose({
  /** Give the keyboard back to a button that lost it as its row moved. */
  focus: (step: -1 | 1): void => {
    // Both are there for as long as this is.
    const button = step === -1 ? upButton.value! : downButton.value!
    ;(button.$el as HTMLElement).focus()
  },
})
</script>

<style scoped>
.mesh-move-buttons {
  display: flex;
  flex: none;
}

.mesh-move-buttons-up {
  transform: rotate(180deg);
}

.mesh-move-buttons-grip {
  display: grid;
  place-items: center;
  width: 36px;
  color: var(--mesh-muted-ink, rgb(255 255 255 / 70%));
  cursor: grab;
  /* A finger on it drags the row, not the list. */
  touch-action: none;
}

.mesh-move-buttons-grip:hover {
  color: var(--mesh-accent-ink, #ffffff);
}

.mesh-move-buttons-grip:active {
  cursor: grabbing;
}
</style>
