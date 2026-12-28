<template>
  <div ref="tabList" class="mesh-panel-tabs" role="tablist" :aria-label="label">
    <button
      v-for="({ tab, label: tabLabel, count, unread }, index) in tabs"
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
      {{ tabLabel }}
      <span v-if="count" class="mesh-panel-tab-count">{{ count }}</span>
      <MeshUnreadCount v-if="unread" :count="unread" />
    </button>
  </div>
</template>

<script lang="ts">
/** One tab. */
export interface MeshPanelTabEntry<Tab extends string> {
  tab: Tab
  label: string
  /** How many things it lists. */
  count?: string
  /** How many messages in it are yet to be read. */
  unread?: number
}
</script>

<script setup lang="ts" generic="Tab extends string">
/** A row of tabs, each with how much is in it or how much of that is unread. */
import { ref } from 'vue'
import { useTabListKeyboard } from '@sentinel/ui/composables/useTabListKeyboard'
import MeshUnreadCount from '../messages/MeshUnreadCount.vue'

const props = defineProps<{
  tabs: readonly MeshPanelTabEntry<Tab>[]
  selected: Tab
  /** What the tabs are of, for screen readers. */
  label: string
  /** Whether the selected tab's contents are on show. */
  isOpen: boolean
  /** The id of the element that holds the selected tab's contents. */
  panelId: string
}>()
const emit = defineEmits<{ select: [tab: Tab] }>()

/** The id of a tab's button, which names its contents. */
const tabId = (tab: Tab): string => `${props.panelId}-${tab}`

const tabList = ref<HTMLElement | null>(null)
defineExpose({
  focus: (): void => tabList.value?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus(),
})

const { onTabKeydown } = useTabListKeyboard({
  tabCount: () => props.tabs.length,
  select: (index) => emit('select', props.tabs[index]!.tab),
})
</script>

<style scoped>
.mesh-panel-tabs {
  display: flex;
  flex: 1 1 auto;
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
  /* The chat button's type (MeshChatButton), which stands in the same row. */
  font: inherit;
  font-size: 11px;
  font-weight: 600;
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
  font-variant-numeric: tabular-nums;
}

@container mesh-panel (min-width: 760px) {
  .mesh-panel-tabs {
    flex: none;
  }

  .mesh-panel-tab {
    gap: 8px;
    padding: 0 20px;
  }

  .mesh-panel-tab-count {
    display: inline;
  }
}
</style>
