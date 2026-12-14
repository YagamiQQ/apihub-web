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
  gap: 8px;
  padding: 10px 12px;
  font-size: 13px;
  line-height: 1.45;
  color: var(--text-soft);
  background: var(--bg-subtle);
  border: 1px solid var(--line);
  border-radius: 10px;
}

.pc-nodata__dot {
  flex: none;
  width: 7px;
  height: 7px;
  margin-top: 6px;
  background: var(--line-strong);
  border-radius: 50%;
}

.pc-nodata strong {
  font-weight: 700;
  color: var(--text);
}
</style>
