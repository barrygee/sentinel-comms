<template>
  <div class="mesh-workspace">
    <MeshInformation
      v-if="isKeyShown"
      :id="keyId"
      class="mesh-workspace-key"
      :status="status"
      :ground="ground"
      @keydown.esc="isKeyShown = false"
    />
    <MeshPanel
      ref="panel"
      v-model:height="panelHeight"
      class="mesh-workspace-panel"
      :api="api"
      :status="status"
      :ground="ground"
    />
  </div>
</template>

<script setup lang="ts">
/**
 * All that goes over the mesh's map: the panel of traffic and nodes along the bottom, and the key
 * to its symbols at the top right while the host's button for it is on. The key stays while the map
 * is used, as it is read against the map. It fills the host's element around it, and lets clicks
 * between them through to the map.
 */
import { computed, ref, watch } from 'vue'
import type { MeshApi } from './api/meshApi'
import type { MeshStatus } from './api/meshTypes'
import { useElementSize } from './composables/useElementSize'
import MeshInformation from './legend/MeshInformation.vue'
import type { MeshGround } from './map/meshPalette'
import MeshPanel from './panel/MeshPanel.vue'

defineProps<{
  api: Pick<MeshApi, 'listPackets' | 'getPacket'>
  /** The sources' status, or null before the first read. */
  status: MeshStatus | null
  /** The basemap on screen. */
  ground: MeshGround
  /** The id the key is given, for the button that opens it. */
  keyId: string
}>()
const emit = defineEmits<{
  /** How much of the map's foot is covered (px), whenever that changes. */
  cover: [height: number]
}>()
/** The height the operator chose (px), or null for one that suits the screen. */
const panelHeight = defineModel<number | null>('panelHeight', { required: true })

/** Whether the key is on show. Escape in it puts it away. */
const isKeyShown = defineModel<boolean>('isKeyShown', { required: true })

const panel = ref<InstanceType<typeof MeshPanel> | null>(null)
const { height: panelCover } = useElementSize(computed(() => panel.value?.$el as HTMLElement))
watch(panelCover, (height) => emit('cover', height), { immediate: true })
</script>

<style scoped>
.mesh-workspace {
  position: relative;
  width: 100%;
  height: 100%;
  pointer-events: none;
}

.mesh-workspace-panel,
.mesh-workspace-key {
  pointer-events: auto;
}

/* Over the panel too when it is long, as it is there to be read and closed again. */
.mesh-workspace-key {
  position: absolute;
  z-index: 2;
  top: 12px;
  /* A host with buttons of its own down this side says how much to leave them. */
  right: var(--mesh-key-inset, 12px);
  box-sizing: border-box;
  width: 340px;
  max-width: calc(100% - var(--mesh-key-inset, 12px) - 12px);
  max-height: calc(100% - 24px);
  /* A host's panel colour may let a little of the map through, which text can't do with. */
  background:
    linear-gradient(var(--mesh-panel-bg, #1b1d20), var(--mesh-panel-bg, #1b1d20)),
    var(--mesh-header-bg, #141517);
}
</style>
