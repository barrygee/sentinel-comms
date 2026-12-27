<template>
  <dl class="mesh-fact-list">
    <div v-for="fact in facts" :key="fact.label" class="mesh-fact">
      <dt>{{ fact.label }}</dt>
      <dd :class="{ 'mesh-fact-code': fact.isCode }">{{ fact.value }}</dd>
    </div>
  </dl>
</template>

<script lang="ts">
/** One labelled fact. */
export interface MeshFact {
  label: string
  value: string
  /** Bytes or a key, set with even digits. */
  isCode?: boolean
}
</script>

<script setup lang="ts">
/** Labelled facts about a packet or a node. */
defineProps<{ facts: MeshFact[] }>()
</script>

<style scoped>
.mesh-fact-list {
  display: grid;
  gap: 10px;
  margin: 0;
}

/* One line each, the values lined up down the list. */
.mesh-fact {
  display: grid;
  grid-template-columns: 110px minmax(0, 1fr);
  align-items: baseline;
  gap: 10px;
}

.mesh-fact dt {
  font-size: 11px;
  letter-spacing: 0.04em;
  line-height: 20px;
  color: var(--mesh-muted-ink, rgb(255 255 255 / 70%));
}

.mesh-fact dd {
  margin: 0;
  font-size: 13px;
  line-height: 20px;
  overflow-wrap: anywhere;
}

/* Bytes and keys: even digits, in the app's own face. */
.mesh-fact .mesh-fact-code {
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.04em;
}
</style>
