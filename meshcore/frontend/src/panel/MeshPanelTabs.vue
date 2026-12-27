<template>
  <div class="mesh-panel-tabs" role="tablist" aria-label="Mesh">
    <button
      v-for="({ tab, label, count, unread }, index) in tabs"
      :id="tabId(tab)"
      :key="tab"
      type="button"
      role="tab"
      class="mesh-panel-tab"
      :aria-selected="tab === selected"
      :aria-controls="tab === selected && isOpen ? panelId : undefined"
      :tabindex="tab === selected ? 0 : -1"
      @click="emit('select', tab)"
      @keydown="onTabKeydown($event, index)"
    >
      {{ label }}
      <span v-if="count" class="mesh-panel-tab-count">{{ count }}</span>
      <span v-if="unread" class="mesh-panel-tab-unread"
        >{{ unread }}<MeshHiddenText> unread</MeshHiddenText></span
      >
    </button>
  </div>
</template>

<script setup lang="ts">
/** The panel's tabs, each with how much is in it or how much of that is unread. */
import { useTabListKeyboard } from '@sentinel/ui/composables/useTabListKeyboard'
import MeshHiddenText from '../log/MeshHiddenText.vue'
import type { MeshPanelTab } from '../stores/meshLogStore'

/** One tab. */
export interface MeshPanelTabEntry {
  tab: MeshPanelTab
  label: string
  /** How many things it lists. */
  count?: string
  /** How many messages in it are yet to be read. */
  unread?: number
}

const props = defineProps<{
  tabs: readonly MeshPanelTabEntry[]
  selected: MeshPanelTab
  /** Whether the selected tab's contents are on show. */
  isOpen: boolean
  /** The id of the element that holds the selected tab's contents. */
  panelId: string
}>()
const emit = defineEmits<{ select: [tab: MeshPanelTab] }>()

/** The id of a tab's button, which names its contents. */
const tabId = (tab: MeshPanelTab): string => `${props.panelId}-${tab}`

const { onTabKeydown } = useTabListKeyboard({
  tabCount: () => props.tabs.length,
  select: (index) => emit('select', props.tabs[index]!.tab),
})
</script>

<style scoped>
.mesh-panel-tabs {
  display: flex;
  /* All of the line but the fold button, so that the search goes to the next one. */
  flex: 1 1 calc(100% - 44px);
  min-width: 0;
}

.mesh-panel-tab {
  display: flex;
  flex: 1 1 auto;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 44px;
  padding: 0 4px;
  border: 0;
  background: none;
  color: var(--mesh-muted-ink, rgb(255 255 255 / 70%));
  font: inherit;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  white-space: nowrap;
  cursor: pointer;
}

.mesh-panel-tab:hover {
  color: var(--mesh-accent-ink, #ffffff);
}

.mesh-panel-tab[aria-selected='true'] {
  background: var(--mesh-selected-bg, rgb(255 255 255 / 20%));
  color: var(--mesh-ink, #ffffff);
}

.mesh-panel-tab:focus-visible {
  outline: none !important;
  background: var(--mesh-focus-bg, #ffffff);
  color: var(--mesh-focus-ink, #000000);
}

.mesh-panel-tab-count {
  display: none;
  font-weight: 500;
  letter-spacing: 0.04em;
  font-variant-numeric: tabular-nums;
}

.mesh-panel-tab-unread {
  position: relative;
  min-width: 18px;
  padding: 1px 5px;
  background: var(--mesh-focus-bg, #ffffff);
  color: var(--mesh-focus-ink, #000000);
  letter-spacing: 0;
  text-align: center;
}

.mesh-panel-tab:focus-visible .mesh-panel-tab-unread {
  background: var(--mesh-focus-ink, #000000);
  color: var(--mesh-focus-bg, #ffffff);
}

@container mesh-panel (min-width: 760px) {
  .mesh-panel-tabs {
    flex: none;
  }

  .mesh-panel-tab {
    gap: 8px;
    padding: 0 20px;
    letter-spacing: 0.16em;
  }

  .mesh-panel-tab-count {
    display: inline;
  }
}
</style>
