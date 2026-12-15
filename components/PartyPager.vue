<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  page: number
  pageSize: number
  total: number
  label?: string
}>()

const emit = defineEmits<{ 'update:page': [page: number] }>()

const totalPages = computed(() => Math.max(1, Math.ceil(props.total / props.pageSize)))
const from = computed(() => (props.total === 0 ? 0 : (props.page - 1) * props.pageSize + 1))
const to = computed(() => Math.min(props.total, props.page * props.pageSize))

function go(page: number) {
  const next = Math.max(1, Math.min(totalPages.value, page))
  if (next !== props.page) emit('update:page', next)
}
</script>

<template>
  <nav v-if="props.total > props.pageSize" class="pp" :aria-label="props.label || 'Пагинация'">
    <p class="pp__info">Показано {{ from }}–{{ to }} из {{ props.total }}</p>
    <div class="pp__controls">
      <button
        type="button"
        class="pp__btn"
        :disabled="props.page <= 1"
        @click="go(props.page - 1)"
      >
        Назад
      </button>
      <span class="pp__page" aria-current="page">Страница {{ props.page }} из {{ totalPages }}</span>
      <button
        type="button"
        class="pp__btn"
        :disabled="props.page >= totalPages"
        @click="go(props.page + 1)"
      >
        Вперёд
      </button>
    </div>
  </nav>
</template>

<style scoped>
.pp { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px; margin-top: 12px; padding-top: 10px; border-top: 1px solid var(--line); }
.pp__info { margin: 0; color: var(--text-mute); font-family: var(--font-mono); font-size: 11px; font-variant-numeric: tabular-nums; }
.pp__controls { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.pp__page { color: var(--text-soft); font-family: var(--font-mono); font-size: 11px; font-weight: 500; font-variant-numeric: tabular-nums; }
.pp__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 0 13px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-xs);
  background: var(--surface);
  color: var(--text);
  font-family: var(--font-sans);
  font-size: var(--text-sm);
  font-weight: 600;
  cursor: pointer;
  transition: background var(--dur-fast) ease, border-color var(--dur-fast) ease, color var(--dur-fast) ease;
}
.pp__btn:hover:not(:disabled) { border-color: var(--brand); background: var(--brand-bg); color: var(--brand); }
.pp__btn:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 2px; }
.pp__btn:disabled { color: var(--text-mute); border-color: var(--line); background: var(--bg-subtle); cursor: not-allowed; }
</style>
