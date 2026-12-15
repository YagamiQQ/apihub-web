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
  gap: 3px 7px;
  max-width: 100%;
  padding: 2px 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: var(--text-mute);
  font-family: var(--font-mono);
  font-size: 10.5px;
  line-height: 1.5;
  letter-spacing: 0.01em;
}
.ds-source__name {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-weight: 500;
  color: var(--text-soft);
}
.ds-source__dot {
  width: 4px;
  height: 4px;
  flex: none;
  background: currentColor;
  opacity: 0.75;
}
.ds-source__state { font-weight: 500; color: inherit; }
.ds-source__reason { color: var(--text-soft); font-weight: 400; overflow-wrap: anywhere; }
.ds-source--unavailable {
  padding: 2px 7px;
  border: 1px solid var(--bad-border);
  border-radius: var(--radius-xs);
  background: var(--bad-bg);
  color: var(--bad);
}
.ds-source--stale {
  padding: 2px 7px;
  border: 1px solid var(--brass-border);
  border-radius: var(--radius-xs);
  background: var(--brass-bg);
  color: var(--brass);
}
</style>
