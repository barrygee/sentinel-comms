<template>
  <p class="comms-mesh-area-hint" role="status">
    Drag over an area, or click two corners. Enter takes the middle of the map, Esc cancels.
  </p>
</template>

<script setup lang="ts">
/** How to draw an area, shown over the map while one is being drawn. */
</script>

<style scoped>
.comms-mesh-area-hint {
  position: absolute;
  top: 12px;
  left: 50%;
  box-sizing: border-box;
  width: max-content;
  max-width: calc(100% - 24px);
  margin: 0;
  padding: 10px 16px;
  transform: translateX(-50%);
  background: linear-gradient(var(--mesh-panel-bg), var(--mesh-panel-bg)), var(--mesh-header-bg);
  color: var(--mesh-ink);
  font-size: 13px;
  text-align: center;
}
</style>
