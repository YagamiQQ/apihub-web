<script setup lang="ts">
type RiskLevel = 'low' | 'medium' | 'high' | 'critical' | 'unknown'

const props = withDefaults(defineProps<{
  level?: RiskLevel
  label?: string
  score?: number | null
}>(), {
  level: 'unknown',
  score: null,
})

const LEVEL_META: Record<RiskLevel, { label: string; tone: string }> = {
  low: { label: 'Низкий риск', tone: 'low' },
  medium: { label: 'Средний риск', tone: 'medium' },
  high: { label: 'Высокий риск', tone: 'high' },
  critical: { label: 'Критический риск', tone: 'critical' },
  unknown: { label: 'Риск не оценён', tone: 'unknown' },
}

const meta = computed(() => LEVEL_META[props.level] ?? LEVEL_META.unknown)
const text = computed(() => props.label || meta.value.label)
const scoreText = computed(() =>
  props.score === null || props.score === undefined
    ? ''
    : ` · ${new Intl.NumberFormat('ru-RU').format(props.score)}`,
)
</script>

<template>
  <span class="ds-risk" :class="`ds-risk--${meta.tone}`">
    <svg class="ds-risk__icon" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
      <path d="M8 1.8 14.2 13H1.8L8 1.8Z" stroke-linejoin="round" />
      <path d="M8 6.2v3.4M8 11.2v.2" stroke-linecap="round" />
    </svg>
    <span class="ds-risk__label">{{ text }}{{ scoreText }}</span>
  </span>
</template>

<style scoped>
.ds-risk {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 100%;
  padding: 4px 9px;
  border: 1px solid var(--line);
  border-left-width: 3px;
  border-radius: var(--radius-xs);
  background: var(--risk-unknown-bg);
  color: var(--risk-unknown-fg);
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 500;
  line-height: 1.45;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.ds-risk__icon { flex: none; }
.ds-risk__label { overflow-wrap: anywhere; white-space: normal; }
.ds-risk--low { background: var(--risk-low-bg); border-color: var(--ok-border); border-left-color: var(--ok); color: var(--risk-low-fg); }
.ds-risk--medium { background: var(--risk-medium-bg); border-color: var(--warn-border); border-left-color: var(--warn); color: var(--risk-medium-fg); }
.ds-risk--high { background: var(--risk-high-bg); border-color: var(--bad-border); border-left-color: var(--bad); color: var(--risk-high-fg); }
.ds-risk--critical { background: var(--risk-critical-bg); border-color: var(--bad); border-left-color: var(--bad); color: var(--risk-critical-fg); }
.ds-risk--unknown { background: var(--risk-unknown-bg); border-color: var(--line); border-left-color: var(--text-mute); color: var(--risk-unknown-fg); }
</style>
