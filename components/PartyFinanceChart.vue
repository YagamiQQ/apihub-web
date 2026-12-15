<script setup lang="ts">
import { computed, ref } from 'vue'
import { formatCompactRub, formatRubString } from '~/utils/party-report'

export interface FinanceChartPoint {
  year: number
  value: number
}

const props = defineProps<{
  id: string
  title: string
  unit?: string
  points: FinanceChartPoint[]
}>()

const PALETTE = [
  'var(--brand)',
  'var(--teal)',
  'var(--brass-bright)',
  'var(--violet)',
  'var(--coral)',
]

const SIZE = 220
const CX = 110
const CY = 110
const RADIUS = 76
const STROKE = 24
const CIRCUMFERENCE = 2 * Math.PI * RADIUS

const hoveredIndex = ref<number | null>(null)

const weights = computed(() => props.points.map(p => Math.abs(p.value)))
const total = computed(() => weights.value.reduce((sum, v) => sum + v, 0))

const segments = computed(() => {
  const sum = total.value
  if (!props.points.length) return []
  let offset = 0
  return props.points.map((point, index) => {
    const weight = Math.abs(point.value)
    const fraction = sum > 0 ? weight / sum : 0
    const length = Math.max(0, fraction * CIRCUMFERENCE - 2)
    const dashOffset = -offset
    offset += fraction * CIRCUMFERENCE
    return {
      ...point,
      index,
      weight,
      fraction,
      percent: sum > 0 ? (weight / sum) * 100 : 0,
      length,
      dashOffset,
      color: point.value < 0 ? 'var(--coral)' : PALETTE[index % PALETTE.length],
      compact: formatCompactRub(point.value),
      full: formatRubString(point.value),
    }
  })
})

const latestIndex = computed(() => Math.max(0, props.points.length - 1))
const activeIndex = computed(() => hoveredIndex.value !== null ? hoveredIndex.value : latestIndex.value)
const activeSegment = computed(() => segments.value[activeIndex.value] || null)

const hasNegative = computed(() => props.points.some(p => p.value < 0))
const totalCompact = computed(() => formatCompactRub(total.value))
const yearsRange = computed(() => {
  if (!props.points.length) return ''
  const years = props.points.map(p => p.year).sort((a, b) => a - b)
  return years.length === 1 ? String(years[0]) : `${years[0]}–${years[years.length - 1]}`
})
const explanation = computed(() => {
  if (!props.points.length || total.value === 0) return 'Нет данных для расчёта долей'
  const base = `Сумма за ${yearsRange.value}: ${totalCompact.value}`
  return hasNegative.value
    ? `${base}. Доли считаются по модулю значения; отрицательные значения показаны красным.`
    : `${base}. Доля года — какую часть этой суммы он составил.`
})

const summary = computed(() => {
  const parts = props.points.map(p => `${p.year}: ${formatRubString(p.value)}`)
  return `${props.title}. ${parts.join('; ')}. ${explanation.value}`
})

function setActive(index: number | null) {
  hoveredIndex.value = index
}

function percentText(value: number): string {
  if (!Number.isFinite(value)) return '0%'
  const digits = value > 0 && value < 10 ? 1 : 0
  return `${value.toFixed(digits).replace('.', ',')}%`
}
</script>

<template>
  <figure
    class="pfc"
    :data-chart="props.id"
    @mouseleave="setActive(null)"
  >
    <figcaption class="pfc__title">{{ props.title }}</figcaption>
    <p class="pfc__hint">{{ explanation }}</p>
    <div class="pfc__body">
      <div class="pfc__donut">
        <svg
          class="pfc__svg"
          :viewBox="`0 0 ${SIZE} ${SIZE}`"
          role="img"
          :aria-labelledby="`${props.id}-title ${props.id}-desc`"
          tabindex="0"
          @focus="setActive(latestIndex)"
          @blur="setActive(null)"
        >
          <title :id="`${props.id}-title`">{{ props.title }}</title>
          <desc :id="`${props.id}-desc`">{{ summary }}</desc>
          <circle
            class="pfc__track"
            :cx="CX"
            :cy="CY"
            :r="RADIUS"
            fill="none"
          />
          <g
            class="pfc__segments"
            :transform="`rotate(-90 ${CX} ${CY})`"
            aria-hidden="true"
          >
            <circle
              v-for="segment in segments"
              :key="`${segment.year}-${segment.index}`"
              class="pfc__arc pfc__line"
              :class="{ 'pfc__arc--active': activeIndex === segment.index, 'pfc__arc--dim': hoveredIndex !== null && activeIndex !== segment.index }"
              :cx="CX"
              :cy="CY"
              :r="RADIUS"
              fill="none"
              :stroke="segment.color"
              :stroke-dasharray="`${segment.length} ${Math.max(CIRCUMFERENCE - segment.length, 0)}`"
              :stroke-dashoffset="segment.dashOffset"
              :style="{ transitionDelay: `${segment.index * 25}ms` }"
              @mouseenter="setActive(segment.index)"
            />
          </g>
          <text class="pfc__center-year" :x="CX" :y="CY - 16" text-anchor="middle">
            {{ activeSegment?.year ?? '—' }}
          </text>
          <text class="pfc__center-value" :x="CX" :y="CY + 6" text-anchor="middle">
            {{ activeSegment?.compact ?? 'Нет данных' }}
          </text>
          <text class="pfc__center-caption" :x="CX" :y="CY + 24" text-anchor="middle">
            {{ activeSegment ? `${percentText(activeSegment.percent)} от суммы` : '—' }}
          </text>
        </svg>
      </div>

      <div class="pfc__legend-wrap">
        <div class="pfc__legend-head" aria-hidden="true">
          <span>Год</span>
          <span>Значение</span>
          <span>Доля в сумме</span>
        </div>
        <ul class="pfc__legend" aria-label="Значения по годам и их доля в сумме за выбранный период">
          <li
          v-for="segment in segments"
          :key="`legend-${segment.year}-${segment.index}`"
          class="pfc__legend-item"
          :class="{ 'pfc__legend-item--active': activeIndex === segment.index }"
          @mouseenter="setActive(segment.index)"
          @mouseleave="setActive(null)"
        >
          <span class="pfc__legend-dot" :style="{ background: segment.color }" aria-hidden="true" />
          <span class="pfc__legend-year">{{ segment.year }}</span>
          <span class="pfc__legend-value">{{ segment.compact }}</span>
          <span class="pfc__legend-percent">{{ percentText(segment.percent) }}</span>
          </li>
        </ul>
      </div>
    </div>
  </figure>
</template>

<style scoped>
.pfc {
  margin: 0;
  min-width: 0;
  padding: 10px 12px 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  background: var(--surface);
  box-shadow: var(--shadow-xs);
  transition: transform var(--dur-base) var(--ease-out), box-shadow var(--dur-base) ease, border-color var(--dur-base) ease;
}
.pfc:hover {
  transform: translateY(-2px);
  border-color: var(--brand-200);
  box-shadow: 0 6px 18px rgba(31, 41, 55, 0.10);
}
.pfc__title {
  margin: 0 0 2px;
  color: var(--text);
  font-family: var(--font-sans);
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1.35;
}
.pfc__hint {
  margin: 0 0 4px;
  color: var(--text-mute);
  font-size: 10.5px;
  line-height: 1.4;
}
.pfc__body {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.pfc__donut {
  flex: 0 0 150px;
  min-width: 0;
}
.pfc__svg {
  display: block;
  width: 100%;
  height: auto;
  max-height: 170px;
  overflow: visible;
}
.pfc__svg:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
  border-radius: 50%;
}
.pfc__track {
  stroke: var(--bg-subtle);
  stroke-width: 24;
}
.pfc__arc {
  stroke-width: 24;
  stroke-linecap: butt;
  cursor: pointer;
  transform-box: fill-box;
  transform-origin: center;
  transition: stroke-width var(--dur-base) var(--ease-out), opacity var(--dur-base) ease, transform var(--dur-base) var(--ease-out);
}
.pfc__arc--active {
  stroke-width: 31;
}
.pfc__arc--dim {
  opacity: 0.35;
}
.pfc__center-year {
  fill: var(--text-mute);
  font-family: var(--font-mono);
  font-size: 10px;
}
.pfc__center-value {
  fill: var(--text);
  font-family: var(--font-sans);
  font-size: 20px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
.pfc__center-caption {
  fill: var(--text-mute);
  font-family: var(--font-sans);
  font-size: 9.5px;
}
.pfc__legend-wrap {
  flex: 1;
  min-width: 0;
}
.pfc__legend-head {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  gap: 6px;
  padding: 0 6px 3px 22px;
  color: var(--text-mute);
  font-size: 9.5px;
  border-bottom: 1px solid var(--line);
  margin-bottom: 3px;
}
.pfc__legend-head span:last-child { text-align: right; }
.pfc__legend {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.pfc__legend-item {
  display: grid;
  grid-template-columns: 10px minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 6px;
  padding: 5px 6px;
  border-radius: var(--radius-xs);
  font-variant-numeric: tabular-nums;
  transition: background var(--dur-fast) ease, transform var(--dur-fast) var(--ease-out);
}
.pfc__legend-item--active {
  background: var(--bg-subtle);
  transform: translateX(2px);
}
.pfc__legend-dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
}
.pfc__legend-year {
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 11px;
}
.pfc__legend-value {
  color: var(--text);
  font-size: 12.5px;
  font-weight: 600;
  white-space: nowrap;
}
.pfc__legend-percent {
  color: var(--text-mute);
  font-size: 10.5px;
  min-width: 36px;
  text-align: right;
}

@keyframes pfc-pop {
  from { opacity: 0; transform: scale(0.94); }
  to { opacity: 1; transform: scale(1); }
}
@media (prefers-reduced-motion: no-preference) {
  .pfc__segments { animation: pfc-pop 0.45s var(--ease-out) both; }
}
@media (prefers-reduced-motion: reduce) {
  .pfc, .pfc__arc, .pfc__legend-item { transition: none; }
  .pfc:hover { transform: none; }
  .pfc__legend-item--active { transform: none; }
  .pfc__segments { animation: none; }
}
@media (max-width: 520px) {
  .pfc__body { flex-direction: column; align-items: stretch; }
  .pfc__donut { flex: none; width: 170px; max-width: 100%; margin: 0 auto; }
  .pfc__legend-item { grid-template-columns: 10px minmax(0, 1fr) auto auto; }
}
</style>
