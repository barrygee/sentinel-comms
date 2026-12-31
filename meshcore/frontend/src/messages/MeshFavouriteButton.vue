<template>
  <MeshRowButton
    :accessible-name="`Favourite ${label}`"
    :title="isFavourite ? 'Remove from favourites' : 'Add to favourites'"
    :aria-pressed="isFavourite"
  >
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
      <path
        d="M7 1.4 8.7 5l3.9.5-2.9 2.7.8 3.9L7 10.2l-3.5 1.9.8-3.9L1.4 5.5 5.3 5z"
        :fill="isFavourite ? 'currentColor' : 'none'"
        stroke="currentColor"
        stroke-width="1"
        stroke-linejoin="round"
      />
    </svg>
  </MeshRowButton>
</template>

<script setup lang="ts">
/** The star that keeps a channel or contact at the top of its list. */
import MeshRowButton from './MeshRowButton.vue'

defineProps<{
  /** What the channel or contact is called. */
  label: string
  isFavourite: boolean
}>()
</script>
