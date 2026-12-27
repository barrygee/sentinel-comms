<template>
  <section
    ref="panel"
    class="mesh-panel"
    aria-label="Mesh traffic"
    :style="{ height: log.isPanelOpen ? `${shownHeight}px` : undefined }"
  >
    <MeshPanelResizer
      v-if="log.isPanelOpen"
      :height="shownHeight"
      :smallest="SMALLEST_HEIGHT_PX"
      :largest="largestHeight"
      @resize="height = $event"
    />
    <div class="mesh-panel-header">
      <MeshPanelTabs
        :tabs="tabs"
        :selected="log.panelTab"
        :is-open="log.isPanelOpen"
        :panel-id="contentsId"
        @select="log.showTab"
      />
      <!-- Beside the tabs when the search has a line of its own, so that focus moves as the eye does. -->
      <MeshPanelFoldButton v-if="!isWide" :contents-id="contentsId" />
      <template v-if="log.isPanelOpen">
        <BaseSearchField
          v-if="!isConversationAlone"
          v-model="searchTexts[log.panelTab]"
          class="mesh-panel-search"
          variant="panel"
          :label="SEARCHES[log.panelTab].label"
          :placeholder="SEARCHES[log.panelTab].placeholder"
        />
        <MeshPanelButton
          v-if="log.panelTab === 'traffic'"
          class="mesh-panel-filter-button"
          :class="{ 'mesh-panel-filter-button--on': log.activeFilterCount > 0 }"
          :label="filterLabel"
          :aria-expanded="areFiltersShown"
          @click="areFiltersShown = !areFiltersShown"
        >
          <FilterFunnelIcon />
        </MeshPanelButton>
      </template>
      <p v-else-if="isWide" class="mesh-panel-latest">{{ latestText }}</p>
      <MeshPanelFoldButton v-if="isWide" :contents-id="contentsId" />
    </div>
    <div
      v-if="log.isPanelOpen"
      :id="contentsId"
      class="mesh-panel-contents"
      role="tabpanel"
      :aria-labelledby="`${contentsId}-${log.panelTab}`"
    >
      <MeshTraffic
        v-if="log.panelTab === 'traffic'"
        :api="api"
        :status="status"
        :ground="ground"
        :search-text="searchTexts.traffic"
        :are-filters-shown="areFiltersShown"
        @retry="readPackets"
        @older-wanted="readOlder"
      />
      <MeshNodeList
        v-else-if="log.panelTab === 'nodes'"
        :search-text="searchTexts.nodes"
        :ground="ground"
      />
      <MeshConversations
        v-else
        :key="log.panelTab"
        :api="api"
        :kind="log.panelTab"
        :search-text="searchTexts[log.panelTab]"
        :is-side-by-side="isWide"
        @changed="readMessages"
      />
    </div>
  </section>
</template>

<script setup lang="ts">
/**
 * The mesh's panel, along the bottom of the map: every packet heard, the
 * channels, the direct messages and the nodes, a tab each. It is the map's text
 * equivalent, so whatever the map shows can be found here. It fills the width of
 * the host's element around it, and is at most three quarters of its height.
 */
import { computed, ref, useId } from 'vue'
import BaseSearchField from '@sentinel/ui/base/BaseSearchField.vue'
import FilterFunnelIcon from '@sentinel/ui/icons/FilterFunnelIcon.vue'
import type { MeshApi } from '../api/meshApi'
import type { MeshStatus } from '../api/meshTypes'
import { useElementSize } from '../composables/useElementSize'
import { useMeshMessages } from '../composables/useMeshMessages'
import { useMeshPacketLog } from '../composables/useMeshPacketLog'
import MeshTraffic from '../log/MeshTraffic.vue'
import { logTime, packetSummary } from '../log/packetText'
import type { MeshGround } from '../map/meshPalette'
import MeshConversations from '../messages/MeshConversations.vue'
import MeshNodeList from '../nodes/MeshNodeList.vue'
import { useMeshLogStore, type MeshPanelTab } from '../stores/meshLogStore'
import { useMeshMessagesStore } from '../stores/meshMessagesStore'
import { useMeshStore } from '../stores/meshStore'
import MeshPanelButton from './MeshPanelButton.vue'
import MeshPanelFoldButton from './MeshPanelFoldButton.vue'
import MeshPanelResizer from './MeshPanelResizer.vue'
import MeshPanelTabs, { type MeshPanelTabEntry } from './MeshPanelTabs.vue'

/** From this width everything in the header fits on one line. The styles' container queries say the same. */
const WIDE_PX = 760
const SMALLEST_HEIGHT_PX = 150
/** The most of the host's height the panel takes, so the map is never out of sight. */
const LARGEST_SHARE = 0.75

/** What the search looks through in each tab. */
const SEARCHES: Record<MeshPanelTab, { label: string; placeholder: string }> = {
  traffic: { label: 'Search traffic', placeholder: 'NAME, CHANNEL OR MESSAGE' },
  channels: { label: 'Search channels', placeholder: 'CHANNEL' },
  direct: { label: 'Search contacts', placeholder: 'CONTACT' },
  nodes: { label: 'Search nodes', placeholder: 'NAME OR KEY' },
}

const props = defineProps<{
  api: Pick<
    MeshApi,
    | 'listPackets'
    | 'getPacket'
    | 'listMessages'
    | 'getSending'
    | 'sendMessage'
    | 'signInToSend'
    | 'setChannelScope'
    | 'addScope'
  >
  /** The sources' status, or null before the first read. */
  status: MeshStatus | null
  /** The basemap on screen, for the nodes' colours. */
  ground: MeshGround
}>()
/** The height the operator chose (px), or null for one that suits the screen. */
const height = defineModel<number | null>('height', { required: true })

const mesh = useMeshStore()
const log = useMeshLogStore()
const messages = useMeshMessagesStore()
const contentsId = useId()
const areFiltersShown = ref(false)
/** Each tab keeps its own search. */
const searchTexts = ref<Record<MeshPanelTab, string>>({
  traffic: '',
  channels: '',
  direct: '',
  nodes: '',
})

const { read: readPackets, readOlder } = useMeshPacketLog(
  props.api,
  computed(() => props.status?.configured === true),
)
// Read whichever tab is on show: the others say how much is unread.
const { read: readMessages } = useMeshMessages(
  props.api,
  computed(() => log.isPanelOpen && (log.panelTab === 'channels' || log.panelTab === 'direct')),
)

const panel = ref<HTMLElement | null>(null)
const { width } = useElementSize(panel)
const { height: roomHeight } = useElementSize(computed(() => panel.value?.parentElement))
const isWide = computed(() => width.value >= WIDE_PX)
/** Whether a conversation has taken its list's place, which leaves nothing to search. */
const isConversationAlone = computed(() => {
  const tab = log.panelTab
  if (isWide.value || tab === 'traffic' || tab === 'nodes') return false
  return messages.conversationsByKind[tab].some(({ key }) => key === messages.openKeys[tab])
})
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

const tabs = computed<MeshPanelTabEntry[]>(() => [
  {
    tab: 'traffic',
    label: 'Traffic',
    // More were kept than are listed.
    count: `${log.shownPackets.length.toLocaleString()}${log.olderFrom === null ? '' : '+'}`,
  },
  { tab: 'channels', label: 'Channels', unread: messages.unreadCounts.channels },
  { tab: 'direct', label: 'Direct', unread: messages.unreadCounts.direct },
  { tab: 'nodes', label: 'Nodes', count: mesh.nodeCount.toLocaleString() },
])
const filterLabel = computed(() =>
  log.activeFilterCount > 0 ? `Filter traffic (${log.activeFilterCount} on)` : 'Filter traffic',
)
/** The newest packet, for while the panel is folded. */
const latestText = computed(() => {
  const [latest] = log.shownPackets
  return latest ? `${logTime(latest.firstHeardAt, mesh.now)}  ${packetSummary(latest)}` : ''
})
</script>

<style scoped>
.mesh-panel {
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
  flex-wrap: wrap;
  align-items: center;
  background: var(--mesh-header-bg, #141517);
}

.mesh-panel-search {
  flex: 1;
  min-width: 0;
  height: 44px;
  padding-inline: 16px 4px;
  background: none;
}

/* On a line of its own under the tabs, with the filter button when there is one. */
.mesh-panel-header:not(:has(.mesh-panel-filter-button)) .mesh-panel-search {
  flex-basis: 100%;
}

.mesh-panel-header:has(.mesh-panel-filter-button) .mesh-panel-search {
  flex-basis: calc(100% - 44px);
}

.mesh-panel-filter-button[aria-expanded='true'] {
  background: var(--mesh-selected-bg, rgb(255 255 255 / 20%));
  color: var(--mesh-accent-ink, #ffffff);
}

.mesh-panel-filter-button--on {
  color: var(--mesh-accent-ink, #ffffff);
}

.mesh-panel-latest {
  flex: 1;
  min-width: 0;
  margin: 0;
  padding: 0 20px;
  overflow: hidden;
  font-size: 12px;
  color: var(--mesh-muted-ink, rgb(255 255 255 / 70%));
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mesh-panel-contents {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
}

@container mesh-panel (min-width: 760px) {
  .mesh-panel-header {
    flex-wrap: nowrap;
  }

  .mesh-panel-header .mesh-panel-search.mesh-panel-search {
    flex-basis: 0;
    padding-inline: 20px;
  }
}
</style>
