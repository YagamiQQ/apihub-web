<script setup lang="ts">
import { computed, ref } from 'vue'
import { formatCompactRub, formatRubString } from '~/utils/party-report'

export interface FinanceChartPoint {
  year: number
  value: number
}

const props = withDefaults(defineProps<{
  id: string
  title: string
  unit?: string
  points: FinanceChartPoint[]
  compact?: boolean
}>(), {
  unit: 'RUB',
  compact: false,
})

const VIEW_W = 420
const VIEW_H = 220
const MARGIN = { top: 26, right: 16, bottom: 40, left: 58 }
const PLOT_W = VIEW_W - MARGIN.left - MARGIN.right
const PLOT_H = VIEW_H - MARGIN.top - MARGIN.bottom

const hoveredIndex = ref<number | null>(null)

const isRub = computed(() => {
  const unit = String(props.unit || 'RUB').toUpperCase()
  return unit === 'RUB' || unit === '₽' || unit === 'RUR'
})

const unitSuffix = computed(() => {
  if (isRub.value) return '₽'
  return props.unit || ''
})

function finite(value: number): boolean {
  return typeof value === 'number' && Number.isFinite(value)
}

const safePoints = computed(() =>
  props.points
    .filter(p => finite(Number(p.value)) && Number.isFinite(Number(p.year)))
    .map(p => ({ year: Number(p.year), value: Number(p.value) }))
    .sort((a, b) => a.year - b.year),
)

function withMinus(value: string): string {
  return value.replace(/^-/, '−')
}

function compactValue(value: number): string {
  if (isRub.value) return withMinus(formatCompactRub(value))
  const formatted = new Intl.NumberFormat('ru-RU', {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(value)
  return unitSuffix.value ? withMinus(`${formatted} ${unitSuffix.value}`) : withMinus(formatted)
}

function fullValue(value: number): string {
  if (isRub.value) return withMinus(formatRubString(value))
  const formatted = new Intl.NumberFormat('ru-RU').format(value)
  return unitSuffix.value ? withMinus(`${formatted} ${unitSuffix.value}`) : withMinus(formatted)
}

function axisTick(value: number): string {
  if (value === 0) return '0'
  const formatted = new Intl.NumberFormat('ru-RU', {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(value)
  return isRub.value ? `${formatted} ₽` : `${formatted}${unitSuffix.value ? ` ${unitSuffix.value}` : ''}`
}

const domain = computed(() => {
  const values = safePoints.value.map(p => p.value)
  if (!values.length) return { min: 0, max: 1 }
  let min = Math.min(0, ...values)
  let max = Math.max(0, ...values)
  if (min === max) {
    max = max === 0 ? 1 : max * 1.1
    min = min === 0 ? 0 : min * 1.1
  }
  const span = max - min || 1
  const padTop = max > 0 ? span * 0.12 : 0
  const padBottom = min < 0 ? span * 0.12 : 0
  return { min: min - padBottom, max: max + padTop }
})

const ticks = computed(() => {
  const { min, max } = domain.value
  const count = 4
  const step = (max - min) / count
  const out: number[] = []
  for (let i = 0; i <= count; i += 1) out.push(min + step * i)
  return out
})

function yFor(value: number): number {
  const { min, max } = domain.value
  const ratio = (value - min) / (max - min || 1)
  return MARGIN.top + PLOT_H * (1 - ratio)
}

const zeroY = computed(() => yFor(0))

const bars = computed(() => {
  const list = safePoints.value
  if (!list.length) return []
  const slot = PLOT_W / list.length
  const barWidth = Math.max(14, Math.min(54, slot * 0.5))
  return list.map((point, index) => {
    const centerX = MARGIN.left + slot * (index + 0.5)
    const valueY = yFor(point.value)
    const top = Math.min(valueY, zeroY.value)
    const height = Math.max(1, Math.abs(zeroY.value - valueY))
    const isNegative = point.value < 0
    const x = centerX - barWidth / 2
    let labelX = centerX
    let labelAnchor: 'start' | 'middle' | 'end' = 'middle'
    if (list.length > 1 && index === 0) {
      labelAnchor = 'start'
      labelX = Math.max(MARGIN.left, x)
    } else if (list.length > 1 && index === list.length - 1) {
      labelAnchor = 'end'
      labelX = Math.min(VIEW_W - MARGIN.right, x + barWidth)
    }
    return {
      ...point,
      index,
      centerX,
      slotX: MARGIN.left + slot * index,
      slotWidth: slot,
      x,
      y: top,
      width: barWidth,
      height,
      isNegative,
      compact: compactValue(point.value),
      full: fullValue(point.value),
      labelX,
      labelAnchor,
      labelY: isNegative
        ? Math.min(VIEW_H - 24, top + height + 13)
        : Math.max(12, top - 6),
      color: isNegative ? 'var(--coral)' : 'var(--brand)',
    }
  })
})

const latestIndex = computed(() => Math.max(0, bars.value.length - 1))
const activeIndex = computed(() => hoveredIndex.value !== null && bars.value[hoveredIndex.value] ? hoveredIndex.value : latestIndex.value)
const activeBar = computed(() => bars.value[activeIndex.value] || null)

const deltaText = computed(() => {
  const bar = activeBar.value
  if (!bar || bar.index === 0) return ''
  const prev = bars.value[bar.index - 1]
  if (!prev || prev.value === 0) return ''
  const change = ((bar.value - prev.value) / Math.abs(prev.value)) * 100
  const sign = change > 0 ? '+' : ''
  const rounded = `${sign}${change.toFixed(1).replace('.', ',')}%`
  return `${rounded} к ${prev.year} году`
})

const yearsRange = computed(() => {
  const list = bars.value
  if (!list.length) return ''
  return list.length === 1 ? String(list[0].year) : `${list[0].year}–${list[list.length - 1].year}`
})

const summary = computed(() => {
  if (!bars.value.length) return `${props.title}. Нет данных`
  const parts = bars.value.map(b => `${b.year}: ${b.full}`)
  return `${props.title}. ${parts.join('; ')}.`
})

const tooltipStyle = computed(() => {
  const bar = activeBar.value
  if (!bar) return {}
  const leftPct = (bar.centerX / VIEW_W) * 100
  const topPct = (bar.y / VIEW_H) * 100
  return {
    left: `${Math.min(88, Math.max(12, leftPct))}%`,
    top: `${Math.min(72, Math.max(4, topPct))}%`,
  }
})

function setActive(index: number | null) {
  hoveredIndex.value = index
}

function onKeydown(event: KeyboardEvent) {
  if (!bars.value.length) return
  if (event.key === 'ArrowRight') {
    event.preventDefault()
    hoveredIndex.value = Math.min(bars.value.length - 1, activeIndex.value + 1)
  } else if (event.key === 'ArrowLeft') {
    event.preventDefault()
    hoveredIndex.value = Math.max(0, activeIndex.value - 1)
  } else if (event.key === 'Home') {
    event.preventDefault()
    hoveredIndex.value = 0
  } else if (event.key === 'End') {
    event.preventDefault()
    hoveredIndex.value = bars.value.length - 1
  } else if (event.key === 'Escape') {
    hoveredIndex.value = null
  }
}
</script>

<template>
  <figure
    class="pfc"
    :class="{ 'pfc--compact': props.compact }"
    :data-chart="props.id"
    @mouseleave="setActive(null)"
  >
    <figcaption class="pfc__head">
      <span class="pfc__title">{{ props.title }}</span>
      <span v-if="yearsRange" class="pfc__range">{{ yearsRange }}</span>
    </figcaption>

    <template v-if="bars.length">
      <div class="pfc__plot">
        <svg
          class="pfc__svg"
          :class="{ 'pfc__svg--compact': props.compact }"
          :viewBox="`0 0 ${VIEW_W} ${VIEW_H}`"
          role="img"
          :aria-labelledby="`${props.id}-title ${props.id}-desc`"
          tabindex="0"
          @focus="setActive(latestIndex)"
          @blur="setActive(null)"
          @keydown="onKeydown"
        >
          <title :id="`${props.id}-title`">{{ props.title }}</title>
          <desc :id="`${props.id}-desc`">{{ summary }} Единицы: {{ unitSuffix }}. Стрелки влево и вправо переключают год.</desc>

          <g class="pfc__grid" aria-hidden="true">
            <g v-for="tick in ticks" :key="`tick-${tick}`">
              <line
                :x1="MARGIN.left"
                :x2="VIEW_W - MARGIN.right"
                :y1="yFor(tick)"
                :y2="yFor(tick)"
                :class="['pfc__grid-line', { 'pfc__grid-line--zero': Math.abs(tick) < 1e-6 }]"
              />
              <text
                class="pfc__tick-label"
                :x="MARGIN.left - 8"
                :y="yFor(tick) + 3"
                text-anchor="end"
              >{{ axisTick(tick) }}</text>
            </g>
          </g>

          <text
            class="pfc__unit"
            :x="MARGIN.left - 8"
            :y="MARGIN.top - 12"
            text-anchor="end"
          >{{ unitSuffix }}</text>

          <g class="pfc__bars">
            <g
              v-for="bar in bars"
              :key="`${bar.year}-${bar.index}`"
              class="pfc__bar-group"
              :class="{ 'pfc__bar-group--active': activeIndex === bar.index, 'pfc__bar-group--dim': hoveredIndex !== null && activeIndex !== bar.index }"
            >
              <rect
                class="pfc__bar pfc__line"
                :class="{ 'pfc__bar--negative': bar.isNegative }"
                :x="bar.x"
                :y="bar.y"
                :width="bar.width"
                :height="bar.height"
                rx="4"
                :fill="bar.color"
                :style="{ '--bar-i': bar.index, transformOrigin: bar.isNegative ? 'center top' : 'center bottom' }"
                aria-hidden="true"
              />
              <text
                class="pfc__value-label"
                :class="{ 'pfc__value-label--negative': bar.isNegative }"
                :x="bar.labelX"
                :y="bar.labelY"
                :text-anchor="bar.labelAnchor"
                aria-hidden="true"
              >{{ bar.compact }}</text>
              <rect
                class="pfc__hit"
                :x="bar.slotX"
                :y="MARGIN.top"
                :width="bar.slotWidth"
                :height="PLOT_H"
                fill="transparent"
                aria-hidden="true"
                @mouseenter="setActive(bar.index)"
              />
            </g>
          </g>

          <g class="pfc__axis" aria-hidden="true">
            <line
              :x1="MARGIN.left"
              :x2="VIEW_W - MARGIN.right"
              :y1="zeroY"
              :y2="zeroY"
              class="pfc__baseline"
            />
            <text
              v-for="bar in bars"
              :key="`year-${bar.year}-${bar.index}`"
              class="pfc__year-label"
              :x="bar.centerX"
              :y="VIEW_H - 10"
              text-anchor="middle"
            >{{ bar.year }}</text>
          </g>
        </svg>

        <div
          v-if="activeBar"
          class="pfc__tooltip"
          :class="{ 'pfc__tooltip--visible': hoveredIndex !== null }"
          :style="tooltipStyle"
          role="status"
          aria-live="polite"
        >
          <span class="pfc__tooltip-year">{{ activeBar.year }}</span>
          <span class="pfc__tooltip-value">{{ activeBar.full }}</span>
          <span v-if="deltaText" class="pfc__tooltip-delta">{{ deltaText }}</span>
        </div>
      </div>

      <ul class="pfc__legend" :aria-label="`Значения: ${props.title}`">
        <li
          v-for="bar in bars"
          :key="`legend-${bar.year}-${bar.index}`"
          class="pfc__legend-item"
          :class="{ 'pfc__legend-item--active': activeIndex === bar.index }"
          @mouseenter="setActive(bar.index)"
          @mouseleave="setActive(null)"
        >
          <span
            class="pfc__legend-dot"
            :style="{ background: bar.color }"
            aria-hidden="true"
          />
          <span class="pfc__legend-year">{{ bar.year }}</span>
          <span class="pfc__legend-value">{{ bar.compact }}</span>
        </li>
      </ul>
    </template>

    <p v-else class="pfc__empty">Нет данных для построения графика</p>
  </figure>
</template>

<style scoped>
.pfc {
  position: relative;
  margin: 0;
  min-width: 0;
  padding: 16px 18px 12px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--surface);
  box-shadow: none;
  transition: border-color var(--dur-base) ease;
}
.pfc:hover,
.pfc:focus-within {
  border-color: var(--line-strong);
}
.pfc__head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 2px 10px;
  margin-bottom: 4px;
}
.pfc__title {
  color: var(--text);
  font-family: var(--font-sans);
  font-size: 14.5px;
  font-weight: 600;
  line-height: 1.35;
}
.pfc__range {
  color: var(--text-mute);
  font-family: var(--font-mono);
  font-size: 10.5px;
  font-variant-numeric: tabular-nums;
}
.pfc__plot { position: relative; min-width: 0; }
.pfc__svg {
  display: block;
  width: 100%;
  height: auto;
  overflow: visible;
  border-radius: var(--radius-xs);
}
.pfc__svg--compact { max-height: 190px; }
.pfc__svg:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}
.pfc__grid-line {
  stroke: var(--line);
  stroke-width: 1;
  stroke-dasharray: 3 4;
}
.pfc__grid-line--zero {
  stroke: var(--line-strong);
  stroke-dasharray: none;
}
.pfc__tick-label,
.pfc__unit,
.pfc__year-label {
  fill: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 9.5px;
  font-variant-numeric: tabular-nums;
}
.pfc__unit {
  fill: var(--text-mute);
  font-weight: 500;
}
.pfc__baseline {
  stroke: var(--line-strong);
  stroke-width: 1;
}
.pfc__bar {
  cursor: pointer;
  transition: opacity var(--dur-base) ease, filter var(--dur-base) ease;
  transform-box: fill-box;
}
.pfc__bar-group--active .pfc__bar { filter: brightness(1.08); }
.pfc__bar-group--dim .pfc__bar,
.pfc__bar-group--dim .pfc__value-label { opacity: 0.45; }
.pfc__bar--negative { fill: var(--coral); }
.pfc__value-label {
  fill: var(--text);
  font-family: var(--font-mono);
  font-size: 9.5px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  pointer-events: none;
  transition: opacity var(--dur-base) ease;
}
.pfc__value-label--negative { fill: var(--coral); }
.pfc__hit { cursor: pointer; }

.pfc__tooltip {
  position: absolute;
  z-index: 2;
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 118px;
  max-width: 220px;
  padding: 7px 9px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-sm);
  background: var(--surface);
  box-shadow: 0 8px 22px rgba(16, 24, 40, 0.16);
  color: var(--text);
  pointer-events: none;
  opacity: 0;
  transform: translate(-50%, calc(-100% - 8px)) scale(0.96);
  transition: opacity var(--dur-fast) ease, transform var(--dur-fast) var(--ease-out);
}
.pfc__tooltip--visible {
  opacity: 1;
  transform: translate(-50%, calc(-100% - 8px)) scale(1);
}
.pfc__tooltip-year {
  color: var(--text-mute);
  font-family: var(--font-mono);
  font-size: 10px;
}
.pfc__tooltip-value {
  color: var(--text);
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1.3;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.pfc__tooltip-delta {
  color: var(--text-soft);
  font-size: 10.5px;
  line-height: 1.3;
}

.pfc__legend {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 10px;
  margin: 5px 0 0;
  padding: 0;
  list-style: none;
}
.pfc__legend-item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 6px;
  border-radius: var(--radius-xs);
  font-variant-numeric: tabular-nums;
  transition: background var(--dur-fast) ease;
}
.pfc__legend-item--active { background: var(--bg-subtle); }
.pfc__legend-dot { width: 8px; height: 8px; border-radius: 50%; flex: none; }
.pfc__legend-year { color: var(--text-soft); font-family: var(--font-mono); font-size: 10.5px; }
.pfc__legend-value { color: var(--text); font-size: 11.5px; font-weight: 600; white-space: nowrap; }
.pfc__empty {
  margin: 8px 0 2px;
  color: var(--text-soft);
  font-size: var(--text-sm);
}

@keyframes pfc-bar-grow {
  from { transform: scaleY(0); opacity: 0.4; }
  to { transform: scaleY(1); opacity: 1; }
}
@keyframes pfc-fade-in {
  from { opacity: 0; }
  to { opacity: 1; }
}
@media (prefers-reduced-motion: no-preference) {
  .pfc__bar {
    animation: pfc-bar-grow 0.65s var(--ease-out) both;
    animation-delay: calc(var(--bar-i, 0) * 70ms + 60ms);
  }
  .pfc__value-label,
  .pfc__year-label {
    animation: pfc-fade-in 0.45s ease both;
    animation-delay: calc(var(--bar-i, 0) * 70ms + 220ms);
  }
}
@media (prefers-reduced-motion: reduce) {
  .pfc, .pfc__bar, .pfc__tooltip, .pfc__legend-item { transition: none; }
  .pfc__bar, .pfc__value-label, .pfc__year-label { animation: none; }
  .pfc__tooltip { transform: translate(-50%, calc(-100% - 8px)); }
}
.pfc--compact { padding: 12px 14px 10px; }
.pfc--compact .pfc__title { font-size: 12.5px; }
@media (max-width: 640px) {
  .pfc { padding: 12px 10px 10px; }
  .pfc__tick-label { font-size: 13px; }
  .pfc__unit { font-size: 12.5px; }
  .pfc__value-label { font-size: 13px; }
  .pfc__year-label { font-size: 13px; }
  .pfc__legend-item { padding: 4px 5px; }
  .pfc__legend-year { font-size: 11px; }
  .pfc__legend-value { font-size: 12px; }
}
</style>
