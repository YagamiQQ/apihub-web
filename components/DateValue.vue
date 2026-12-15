<script setup lang="ts">
const props = withDefaults(defineProps<{
  value?: string | number | Date | null
  mode?: 'date' | 'datetime' | 'year'
  emptyLabel?: string
  label?: string
}>(), {
  value: null,
  mode: 'date',
  emptyLabel: '—',
  label: '',
})

const parsed = computed<Date | null>(() => {
  const raw = props.value
  if (raw === null || raw === undefined || raw === '') return null
  if (raw instanceof Date) return Number.isNaN(raw.getTime()) ? null : raw
  if (props.mode === 'year' && /^\d{4}$/.test(String(raw))) {
    return new Date(Number(raw), 0, 1)
  }
  const date = new Date(raw)
  return Number.isNaN(date.getTime()) ? null : date
})

const formatted = computed(() => {
  const date = parsed.value
  if (!date) return ''
  if (props.mode === 'year') {
    return new Intl.DateTimeFormat('ru-RU', { year: 'numeric' }).format(date)
  }
  if (props.mode === 'datetime') {
    return new Intl.DateTimeFormat('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date)
  }
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date)
})

const iso = computed(() => parsed.value ? parsed.value.toISOString() : undefined)
</script>

<template>
  <span class="ds-date">
    <span v-if="props.label" class="ds-date__label">{{ props.label }}</span>
    <time v-if="parsed" class="ds-date__value" :datetime="iso">{{ formatted }}</time>
    <span v-else class="ds-date__value ds-date__value--empty">{{ props.emptyLabel }}</span>
  </span>
</template>

<style scoped>
.ds-date {
  display: inline-flex;
  align-items: baseline;
  gap: 5px;
  color: var(--text-mute);
  font-size: var(--text-xs);
  line-height: 1.5;
  font-variant-numeric: tabular-nums;
}

.ds-date__label {
  color: var(--text-mute);
}

.ds-date__value {
  color: var(--text-soft);
  font-weight: var(--weight-medium);
}

.ds-date__value--empty {
  color: var(--text-mute);
}
</style>
