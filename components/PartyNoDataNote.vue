<script setup lang="ts">
defineProps<{
  reason?: string
  text?: string
}>()
</script>

<template>
  <p class="pc-nodata">
    <span class="pc-nodata__dot" aria-hidden="true" />
    <span>
      <strong>{{ text || 'Нет данных' }}</strong>
      <template v-if="reason"> — {{ reason }}</template>
    </span>
  </p>
</template>

<style scoped>
.pc-nodata {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  padding: 11px 13px;
  font-size: 13.5px;
  line-height: 1.5;
  color: var(--text-soft);
  background: var(--bg-subtle);
  border: 1px solid var(--line);
  border-left: 3px solid var(--line-strong);
  border-radius: var(--radius-xs);
}
.pc-nodata__dot { flex: none; width: 6px; height: 6px; margin-top: 6px; background: var(--text-mute); }
.pc-nodata strong { font-weight: 600; color: var(--text); }
</style>
