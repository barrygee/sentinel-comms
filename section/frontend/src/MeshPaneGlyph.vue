<template>
  <!-- Drawn like the rail's other sub-tab glyphs (CommsFilterSubTabIcon). -->
  <svg
    width="19"
    height="19"
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    stroke-width="1.4"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <!-- Packets both ways. -->
    <path v-if="pane === 'traffic'" d="M2 5.2h11.4M10.4 2.2l3 3-3 3M14 10.8H2.6M5.6 7.8l-3 3 3 3" />
    <!-- The hash every channel's name starts with. -->
    <path
      v-else-if="pane === 'channels'"
      d="M6.4 2L4.6 14M11.4 2L9.6 14M2.6 5.6h11.2M2.2 10.4h11.2"
    />
    <!-- One person's words. -->
    <path v-else-if="pane === 'direct'" d="M2 2.6h12v8.6H7.6L4.4 14v-2.8H2zM5 5.6h6M5 8.2h3.8" />
    <!-- The map's dots, one to a line. -->
    <g v-else>
      <circle cx="3.4" cy="3.2" r="1.4" />
      <circle cx="3.4" cy="8" r="1.4" />
      <circle cx="3.4" cy="12.8" r="1.4" />
      <path d="M7.4 3.2H14M7.4 8H14M7.4 12.8H14" />
    </g>
  </svg>
</template>

<script setup lang="ts">
/** The glyph of a sub-tab under MESH. Decorative: its button has the name. */
import type { MeshPane } from '@sentinel/meshcore/stores/meshPaneStore'

defineProps<{ pane: MeshPane }>()
</script>
