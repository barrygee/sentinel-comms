<template>
  <div class="mesh-radio-value-row">
    <div class="mesh-radio-value-row-fields"><slot /></div>
    <div class="mesh-radio-value-row-actions"><slot name="actions" /></div>
  </div>
</template>

<script setup lang="ts">
/** One thing a mesh radio keeps itself: the fields it is typed in, with the buttons that save it at their end. */
</script>

<style scoped>
.mesh-radio-value-row {
  /* Just wide enough for the longest caption, so each stays beside its field. */
  --ba-form-field-label-width: 68px;
  --ba-form-field-align: baseline;

  display: flex;
  flex-wrap: wrap;
  gap: 20px 32px;
  /* A hint or an error under a field must not move what is beside it. */
  align-items: flex-start;
}

/* With less room than this the buttons go underneath. */
.mesh-radio-value-row-fields {
  display: flex;
  flex: 1 1 420px;
  gap: 32px;
  align-items: flex-start;
  min-width: 0;
}

.mesh-radio-value-row-fields > :deep(*) {
  flex: 1 1 0;
  min-width: 0;
}

.mesh-radio-value-row-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

/* Half a phone's width can't show a whole coordinate beside its caption. */
@media (max-width: 600px) {
  .mesh-radio-value-row-fields {
    flex-direction: column;
    align-items: stretch;
  }

  .mesh-radio-value-row-fields > :deep(*) {
    flex: none;
  }
}
</style>
