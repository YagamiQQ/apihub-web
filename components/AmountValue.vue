<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(defineProps<{
  value?: number | string | null
  currency?: string
  unit?: string
  emptyLabel?: string
  maximumFractionDigits?: number
  label?: string
}>(), {
  value: null,
  currency: 'RUB',
  unit: '',
  emptyLabel: 'Нет данных',
  maximumFractionDigits: 0,
  label: '',
})

const isEmpty = computed(() => props.value === null || props.value === undefined || props.value === '')

const numeric = computed<number | null>(() => {
  if (isEmpty.value) return null
  if (typeof props.value === 'number') return Number.isFinite(props.value) ? props.value : null
  const normalized = String(props.value).replace(/\s/g, '').replace(',', '.')
  const parsed = Number(normalized)
  return Number.isFinite(parsed) ? parsed : null
})

const formatted = computed(() => {
  if (isEmpty.value) return ''
  if (numeric.value === null) return String(props.value)
  try {
    return new Intl.NumberFormat('ru-RU', {
      style: 'currency',
      currency: props.currency,
      maximumFractionDigits: props.maximumFractionDigits,
    }).format(numeric.value)
  } catch {
    return `${new Intl.NumberFormat('ru-RU', { maximumFractionDigits: props.maximumFractionDigits }).format(numeric.value)} ₽`
  }
})
</script>

<template>
  <span class="ds-amount">
    <span v-if="props.label" class="ds-amount__label">{{ props.label }}</span>
    <span v-if="isEmpty" class="ds-amount__value ds-amount__empty">{{ props.emptyLabel }}</span>
    <span v-else class="ds-amount__value">
      {{ formatted }}<span v-if="props.unit" class="ds-amount__unit"> {{ props.unit }}</span>
    </span>
  </span>
</template>

<style scoped>
.ds-amount {
  display: inline-flex;
  align-items: baseline;
  gap: 6px;
  font-variant-numeric: tabular-nums;
}

.ds-amount__label {
  color: var(--text-mute);
  font-size: var(--text-xs);
}

.ds-amount__value {
  color: var(--text);
  font-weight: var(--weight-bold);
}

.ds-amount__empty {
  color: var(--text-mute);
  font-weight: var(--weight-medium);
  font-style: normal;
}

.ds-amount__unit {
  color: var(--text-mute);
  font-size: var(--text-xs);
  font-weight: var(--weight-regular);
}
</style>
