<script setup lang="ts">
import { computed } from 'vue'
import DateValue from './DateValue.vue'

const props = withDefaults(defineProps<{
  source: string
  updatedAt?: string | null
  asOf?: string | null
  available?: boolean
  stale?: boolean
  reason?: string
}>(), {
  updatedAt: null,
  asOf: null,
  available: true,
  stale: false,
  reason: '',
})

const dateValue = computed(() => props.updatedAt || props.asOf || null)
const dateLabel = computed(() => (props.updatedAt ? 'обновлено' : props.asOf ? 'на дату' : ''))
const title = computed(() => {
  if (!props.available) {
    return props.reason ? `Источник недоступен: ${props.reason}` : 'Источник недоступен'
  }
  return props.stale ? 'Данные устарели' : undefined
})
</script>

<template>
  <span
    class="ds-source"
    :class="{
      'ds-source--unavailable': !props.available,
      'ds-source--stale': props.available && props.stale,
    }"
    :title="title"
  >
    <span class="ds-source__name">
      <span class="ds-source__dot" aria-hidden="true" />
      {{ props.source }}
    </span>
    <template v-if="!props.available">
      <span class="ds-source__state">источник недоступен</span>
      <span v-if="props.reason" class="ds-source__reason">{{ props.reason }}</span>
    </template>
    <template v-else>
      <span v-if="props.stale" class="ds-source__state">устаревшие данные</span>
      <DateValue v-if="dateValue" :value="dateValue" :label="dateLabel" />
    </template>
  </span>
</template>

<style scoped>
.ds-source {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  max-width: 100%;
  padding: 3px 9px;
  border: 1px solid var(--source-border);
  border-radius: var(--radius-sm);
  background: var(--source-bg);
  color: var(--source-fg);
  font-size: var(--text-xs);
  line-height: 1.5;
}

.ds-source__name {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-weight: var(--weight-semibold);
  color: var(--text-soft);
}

.ds-source__dot {
  width: 6px;
  height: 6px;
  flex: none;
  border-radius: 50%;
  background: currentColor;
  opacity: 0.65;
}

.ds-source__state {
  font-weight: var(--weight-bold);
  color: inherit;
}

.ds-source__reason {
  color: var(--text-soft);
  font-weight: var(--weight-regular);
  overflow-wrap: anywhere;
}

.ds-source--unavailable {
  border-color: var(--bad-border);
  background: var(--bad-bg);
  color: var(--bad);
}

.ds-source--stale {
  border-color: var(--warn-border);
  background: var(--warn-bg);
  color: var(--warn);
}
</style>
