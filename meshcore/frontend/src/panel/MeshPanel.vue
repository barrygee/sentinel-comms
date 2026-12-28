<template>
  <section
    ref="panel"
    class="mesh-panel"
    aria-label="Mesh nodes"
    :style="{ height: log.isPanelOpen ? `${shownHeight}px` : undefined }"
  >
    <MeshPanelResizer
      v-if="log.isPanelOpen"
      label="Panel height"
      :size="shownHeight"
      :smallest="SMALLEST_HEIGHT_PX"
      :largest="largestHeight"
      @resize="height = $event"
    />
    <div class="mesh-panel-header">
      <h2 class="mesh-panel-title">
        Nodes <span class="mesh-panel-count">{{ mesh.nodeCount.toLocaleString() }}</span>
      </h2>
      <BaseSearchField
        v-if="log.isPanelOpen"
        v-model="searchText"
        class="mesh-panel-search"
        variant="panel"
        label="Search nodes"
        placeholder="NAME OR KEY"
      />
      <MeshPanelFoldButton :contents-id="contentsId" />
    </div>
    <div v-if="log.isPanelOpen" :id="contentsId" class="mesh-panel-contents">
      <MeshNodeList :search-text="searchText" :ground="ground" />
    </div>
  </section>
</template>

<script setup lang="ts">
/**
 * The mesh's nodes, along the bottom of the map and folded down to a bar to begin with. It is the
 * text equivalent of the map's nodes, so whatever the map shows of them can be found here. It fills
 * the width of the host's element around it, and is at most three quarters of its height.
 */
import { computed, ref, useId } from 'vue'
import BaseSearchField from '@sentinel/ui/base/BaseSearchField.vue'
import { useElementSize } from '../composables/useElementSize'
import type { MeshGround } from '../map/meshPalette'
import MeshNodeList from '../nodes/MeshNodeList.vue'
import { useMeshLogStore } from '../stores/meshLogStore'
import { useMeshStore } from '../stores/meshStore'
import MeshPanelFoldButton from './MeshPanelFoldButton.vue'
import MeshPanelResizer from './MeshPanelResizer.vue'

/** From this width the panel is short and wide, and below it taller. */
const WIDE_PX = 760
const SMALLEST_HEIGHT_PX = 150
/** The most of the host's height the panel takes, so the map is never out of sight. */
const LARGEST_SHARE = 0.75

defineProps<{
  /** The basemap on screen, for the nodes' colours. */
  ground: MeshGround
}>()
/** The height the operator chose (px), or null for one that suits the screen. */
const height = defineModel<number | null>('height', { required: true })

const mesh = useMeshStore()
const log = useMeshLogStore()
const contentsId = useId()
const searchText = ref('')

const panel = ref<HTMLElement | null>(null)
const { width } = useElementSize(panel)
const { height: roomHeight } = useElementSize(computed(() => panel.value?.parentElement))
const isWide = computed(() => width.value >= WIDE_PX)
const largestHeight = computed(() =>
  Math.max(SMALLEST_HEIGHT_PX, Math.round(roomHeight.value * LARGEST_SHARE)),
)
const suitableHeight = computed(() =>
  isWide.value
    ? Math.min(360, Math.max(230, roomHeight.value * 0.42))
    : Math.max(230, roomHeight.value * 0.54),
)
const shownHeight = computed(() =>
  Math.round(
    Math.min(
      largestHeight.value,
      Math.max(SMALLEST_HEIGHT_PX, height.value ?? suitableHeight.value),
    ),
  ),
)
</script>

<style scoped>
.mesh-panel {
  /* As tall as a button in the rails beside it. */
  --mesh-panel-bar-height: 40px;
  position: absolute;
  inset: auto 0 0;
  display: flex;
  flex-direction: column;
  container: mesh-panel / inline-size;
  /* A host's panel colour may let a little of the map through, which rows of text can't do with. */
  background:
    linear-gradient(var(--mesh-panel-bg, #1b1d20), var(--mesh-panel-bg, #1b1d20)),
    var(--mesh-header-bg, #141517);
  color: var(--mesh-ink, #ffffff);
}

.mesh-panel-header {
  display: flex;
  flex: none;
  align-items: center;
  min-height: var(--mesh-panel-bar-height);
  background: var(--mesh-header-bg, #141517);
}

.mesh-panel-title {
  flex: 1;
  margin: 0;
  padding: 0 20px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  white-space: nowrap;
}

.mesh-panel-title:has(+ .mesh-panel-search) {
  flex: none;
}

.mesh-panel-count {
  margin-left: 6px;
  color: var(--mesh-muted-ink, rgb(255 255 255 / 70%));
  font-variant-numeric: tabular-nums;
}

.mesh-panel-search {
  flex: 1;
  min-width: 0;
  height: var(--mesh-panel-bar-height);
  padding-inline: 16px 4px;
  background: none;
}

.mesh-panel-contents {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
}
</style>
