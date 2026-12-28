<template>
  <BaseSelectMenu
    ref="selectMenu"
    trigger-role="combobox"
    custom-keyboard
    :disabled="disabled"
    :loading="disabled"
    :class="lookClasses"
    :menu-align="large ? 'end' : 'trigger'"
    :menu-class="['mesh-select-menu-popup', ...lookClasses].join(' ')"
    :menu-attrs="{ id: listId, role: 'listbox', 'aria-label': accessibleName }"
    :aria-label="accessibleName"
    :aria-disabled="disabled || undefined"
    :aria-controls="listId"
    :aria-activedescendant="isOpen ? optionId(highlight) : undefined"
    @open="onOpen"
    @close="isOpen = false"
    @trigger-keydown="onKeydown"
  >
    <template #selected>
      <span class="base-select-menu-text base-select-menu-text--chosen">{{ selectedLabel }}</span>
    </template>
    <template #options>
      <div
        v-for="(option, index) in offered"
        :id="optionId(index)"
        ref="rows"
        :key="String(option.value)"
        role="option"
        class="base-select-menu-option"
        :class="{
          'base-select-menu-option--active': index === highlight,
          'base-select-menu-option--selected': option.value === modelValue,
        }"
        :aria-selected="option.value === modelValue"
        @click="choose(option)"
        @mousemove="highlight = index"
      >
        <span class="base-select-menu-option-label"
          >{{ option.label
          }}<span v-if="option.detail" class="base-select-menu-option-detail">{{
            option.detail
          }}</span></span
        >
      </div>
    </template>
  </BaseSelectMenu>
</template>

<script lang="ts">
/** One thing to choose. */
export interface MeshSelectOption<Value> {
  value: Value
  label: string
  /** What else tells it apart, under its label. */
  detail?: string
}
</script>

<script setup lang="ts" generic="Value extends string | null">
/**
 * A list to choose one thing from: the app's own dropdown, with a keyboard. Typing goes to
 * the first option with that text in its label, or whose value starts with it.
 */
import { computed, nextTick, ref, shallowRef, useId } from 'vue'
import BaseSelectMenu from '@sentinel/ui/base/BaseSelectMenu.vue'

/** A pause this long starts a new search. */
const SEARCH_PAUSE_MS = 1_000

const props = defineProps<{
  modelValue: Value
  options: readonly MeshSelectOption<Value>[]
  /** The choice as shown while closed: it needn't be one of the options. */
  selectedLabel: string
  accessibleName: string
  disabled?: boolean
  /** Show the labels as they are written, not in capitals. */
  asWritten?: boolean
  /** Larger text and rows, in a list as wide as its longest option. */
  large?: boolean
}>()
const emit = defineEmits<{ 'update:modelValue': [value: Value] }>()

const selectMenu = ref<InstanceType<typeof BaseSelectMenu> | null>(null)
const rows = ref<HTMLElement[]>([])
const listId = useId()
const isOpen = ref(false)
const highlight = ref(0)
/** The options as they were on opening: they would move under the pointer if they changed. */
const offered = shallowRef<readonly MeshSelectOption<Value>[]>([])

let typed = ''
let lastTypedAt = 0

/** The looks asked for, which the closed menu and its list both take. */
const lookClasses = computed(() => [
  ...(props.asWritten ? ['mesh-select-menu--as-written'] : []),
  ...(props.large ? ['mesh-select-menu--large'] : []),
])

const optionId = (index: number): string => `${listId}-${index}`

function onOpen(): void {
  isOpen.value = true
  offered.value = props.options
  typed = ''
  pointAt(
    Math.max(
      0,
      offered.value.findIndex(({ value }) => value === props.modelValue),
    ),
  )
}

/** Highlight an option and scroll it into view. */
function pointAt(index: number): void {
  highlight.value = index
  void nextTick(() => {
    const option = rows.value[index]
    if (!option) return
    const popup = option.parentElement!
    const lowestTop = option.offsetTop + option.offsetHeight - popup.clientHeight
    popup.scrollTop = Math.min(option.offsetTop, Math.max(popup.scrollTop, lowestTop))
  })
}

function choose({ value }: MeshSelectOption<Value>): void {
  selectMenu.value?.closeMenu()
  emit('update:modelValue', value)
}

function search(character: string): void {
  const now = Date.now()
  typed = now - lastTypedAt > SEARCH_PAUSE_MS ? character : typed + character
  lastTypedAt = now
  const wanted = typed.toLowerCase()
  const found = offered.value.findIndex(
    ({ value, label }) =>
      label.toLowerCase().includes(wanted) || value?.toLowerCase().startsWith(wanted),
  )
  if (found !== -1) pointAt(found)
}

function onKeydown(event: KeyboardEvent): void {
  if (props.disabled) return
  const { key } = event
  if (!isOpen.value) {
    if (!['Enter', ' ', 'ArrowDown', 'ArrowUp'].includes(key)) return
    event.preventDefault()
    selectMenu.value?.openMenu()
    return
  }
  const count = offered.value.length
  const isSearching = typed !== '' && Date.now() - lastTypedAt <= SEARCH_PAUSE_MS
  if (key === 'Tab') {
    selectMenu.value?.closeMenu()
    return
  }
  const isCharacter = key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey
  if (key === 'ArrowDown') pointAt((highlight.value + 1) % count)
  else if (key === 'ArrowUp') pointAt((highlight.value - 1 + count) % count)
  else if (key === 'Home') pointAt(0)
  else if (key === 'End') pointAt(count - 1)
  else if (key === 'Escape') {
    // Only this closes, not the panel it is in.
    event.stopPropagation()
    selectMenu.value?.closeMenu()
  } else if (key === 'Enter' || (key === ' ' && !isSearching))
    choose(offered.value[highlight.value]!)
  else if (isCharacter) search(key)
  else return
  event.preventDefault()
}
</script>

<!-- Unscoped: the popup is drawn outside this component. -->
<style>
.mesh-select-menu--as-written :is(.base-select-menu-text, .base-select-menu-option) {
  text-transform: none;
}

.base-select-menu.mesh-select-menu--large {
  height: 40px;
  border-radius: 0;
}

.mesh-select-menu--large :is(.base-select-menu-text, .base-select-menu-option) {
  font-size: 13px;
  letter-spacing: 0.03em;
}

.mesh-select-menu--large .base-select-menu-option {
  min-height: 40px;
  padding: 0 14px;
}

/* Room for several of the larger rows. */
.base-select-menu-popup.mesh-select-menu--large {
  max-height: 320px;
}

/* The shared muted ink is too faint to read at this size. */
.mesh-select-menu-popup .base-select-menu-option .base-select-menu-option-detail {
  color: inherit;
}
</style>
