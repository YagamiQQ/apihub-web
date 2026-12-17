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
}>(), {
  unit: '₽',
})

const W = 360
const H = 176
const PAD_L = 14
const PAD_R = 14
const PAD_T = 34
const PAD_B = 28
const PLOT_W = W - PAD_L - PAD_R
const PLOT_H = H - PAD_T - PAD_B

const hoveredIndex = ref<number | null>(null)

const ordered = computed(() =>
  [...props.points].filter(p => Number.isFinite(p.value)).sort((a, b) => a.year - b.year),
)

const values = computed(() => ordered.value.map(p => p.value))

const maxValue = computed(() => {
  const max = Math.max(0, ...values.value)
  return max > 0 ? max : 1
})

const minValue = computed(() => Math.min(0, ...values.value))

const span = computed(() => {
  const range = maxValue.value - minValue.value
  return range > 0 ? range : 1
})

function yOf(value: number): number {
  const ratio = (value - minValue.value) / span.value
  return PAD_T + PLOT_H * (1 - ratio)
}

const baselineY = computed(() => yOf(0))

const bars = computed(() => {
  const list = ordered.value
  const count = list.length || 1
  const colW = PLOT_W / count
  const barW = Math.min(58, Math.max(18, colW * 0.46))
  const latestIndex = list.length - 1
  return list.map((point, index) => {
    const cx = PAD_L + colW * index + colW / 2
    const valueY = yOf(point.value)
    const top = Math.min(valueY, baselineY.value)
    const height = Math.max(2, Math.abs(baselineY.value - valueY))
    const negative = point.value < 0
    return {
      ...point,
      index,
      cx,
      barX: cx - barW / 2,
      barW,
      top,
      height,
      negative,
      latest: index === latestIndex,
      compact: formatCompactRub(point.value),
      full: formatRubString(point.value),
      labelY: negative ? top + height + 12 : top - 6,
    }
  })
})

const linePath = computed(() => {
  if (!bars.value.length) return ''
  return bars.value
    .map((bar, index) => `${index === 0 ? 'M' : 'L'}${bar.cx.toFixed(1)} ${yOf(bar.value).toFixed(1)}`)
    .join(' ')
})

const activeIndex = computed(() =>
  hoveredIndex.value !== null && hoveredIndex.value < bars.value.length ? hoveredIndex.value : null,
)

const activeBar = computed(() => (activeIndex.value !== null ? bars.value[activeIndex.value] : null))

const tooltipX = computed(() => {
  const bar = activeBar.value
  if (!bar) return 0
  const half = 58
  return Math.min(W - half - 2, Math.max(half + 2, bar.cx))
})

const activeDelta = computed(() => {
  const idx = activeIndex.value
  if (idx === null || idx <= 0) return null
  const prev = bars.value[idx - 1]
  const curr = bars.value[idx]
  if (!prev || !curr || prev.value === 0) return null
  const pct = ((curr.value - prev.value) / Math.abs(prev.value)) * 100
  const digits = Math.abs(pct) >= 10 ? 0 : 1
  const sign = pct > 0 ? '+' : pct < 0 ? '−' : ''
  return `${sign}${Math.abs(pct).toFixed(digits).replace('.', ',')}% к ${prev.year}`
})

const hasNegative = computed(() => values.value.some(v => v < 0))
const totalCompact = computed(() => formatCompactRub(values.value.reduce((sum, v) => sum + v, 0)))
const yearsRange = computed(() => {
  if (!ordered.value.length) return ''
  const first = ordered.value[0].year
  const last = ordered.value[ordered.value.length - 1].year
  return first === last ? String(first) : `${first}–${last}`
})

const explanation = computed(() => {
  if (!ordered.value.length) return 'Нет данных для построения графика'
  const base = `Сумма за ${yearsRange.value}: ${totalCompact.value}`
  return hasNegative.value
    ? `${base} · отрицательные значения показаны красным`
    : base
})

const summary = computed(() => {
  const parts = ordered.value.map(p => `${p.year}: ${formatRubString(p.value)}`)
  return `${props.title}. ${parts.join('; ')}. ${explanation.value}`
})

function setActive(index: number | null) {
  hoveredIndex.value = index
}

function onKeydown(event: KeyboardEvent) {
  if (!bars.value.length) return
  if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
    event.preventDefault()
    const current = hoveredIndex.value ?? bars.value.length - 1
    const step = event.key === 'ArrowRight' ? 1 : -1
    hoveredIndex.value = (current + step + bars.value.length) % bars.value.length
  } else if (event.key === 'Escape') {
    hoveredIndex.value = null
  }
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
      <svg
        class="pfc__svg"
        :viewBox="`0 0 ${W} ${H}`"
        role="img"
        :aria-labelledby="`${props.id}-title ${props.id}-desc`"
        tabindex="0"
        @focus="hoveredIndex === null && setActive(bars.length - 1)"
        @blur="setActive(null)"
        @keydown="onKeydown"
      >
        <title :id="`${props.id}-title`">{{ props.title }}</title>
        <desc :id="`${props.id}-desc`">{{ summary }}</desc>

        <!-- сетка -->
        <g class="pfc__grid" aria-hidden="true">
          <line :x1="PAD_L" :x2="W - PAD_R" :y1="PAD_T" :y2="PAD_T" />
          <line :x1="PAD_L" :x2="W - PAD_R" :y1="PAD_T + PLOT_H / 2" :y2="PAD_T + PLOT_H / 2" />
          <line
            class="pfc__grid-base"
            :x1="PAD_L"
            :x2="W - PAD_R"
            :y1="baselineY"
            :y2="baselineY"
          />
        </g>

        <!-- столбцы -->
        <g class="pfc__bars" aria-hidden="true">
          <g
            v-for="bar in bars"
            :key="`${bar.year}-${bar.index}`"
            class="pfc__col"
            @mouseenter="setActive(bar.index)"
          >
            <rect
              class="pfc__bar"
              :class="{
                'pfc__bar--latest': bar.latest,
                'pfc__bar--neg': bar.negative,
                'pfc__bar--active': activeIndex === bar.index,
              }"
              :x="bar.barX"
              :y="bar.top"
              :width="bar.barW"
              :height="bar.height"
              rx="5"
              :style="{ '--bar-index': bar.index }"
            />
            <rect
              class="pfc__hit"
              :x="bar.cx - PLOT_W / (bars.length * 2)"
              :y="PAD_T"
              :width="PLOT_W / bars.length"
              :height="PLOT_H"
            />
          </g>
        </g>

        <!-- линия динамики -->
        <g class="pfc__trend" aria-hidden="true">
          <path
            v-if="linePath"
            class="pfc__line"
            :d="linePath"
            pathLength="1"
          />
          <circle
            v-for="bar in bars"
            :key="`dot-${bar.year}-${bar.index}`"
            class="pfc__dot"
            :class="{ 'pfc__dot--active': activeIndex === bar.index }"
            :cx="bar.cx"
            :cy="yOf(bar.value)"
            :r="activeIndex === bar.index ? 4.5 : 3"
            :style="{ '--bar-index': bar.index }"
          />
        </g>

        <!-- подписи значений и годов -->
        <g class="pfc__labels" aria-hidden="true">
          <text
            v-for="bar in bars"
            :key="`val-${bar.year}`"
            class="pfc__value"
            :class="{ 'pfc__value--active': activeIndex === bar.index }"
            :x="bar.cx"
            :y="bar.labelY"
            text-anchor="middle"
          >{{ bar.compact }}</text>
          <text
            v-for="bar in bars"
            :key="`year-${bar.year}`"
            class="pfc__year"
            :class="{ 'pfc__year--active': activeIndex === bar.index }"
            :x="bar.cx"
            :y="H - 9"
            text-anchor="middle"
          >{{ bar.year }}</text>
        </g>

        <!-- подсказка при наведении/фокусе -->
        <g
          v-if="activeBar"
          class="pfc__tip"
          aria-hidden="true"
          :transform="`translate(${tooltipX} 4)`"
        >
          <rect class="pfc__tip-box" x="-58" y="0" width="116" height="22" rx="6" />
          <text class="pfc__tip-text" x="0" y="15" text-anchor="middle">
            {{ activeBar.year }} · {{ activeBar.full }}
          </text>
        </g>
      </svg>
    </div>
    <p class="pfc__foot">
      <span class="pfc__foot-item pfc__foot-item--key" aria-hidden="true" />
      <span>{{ activeDelta || `Последний год: ${bars[bars.length - 1]?.compact ?? '—'}` }}</span>
    </p>
  </figure>
</template>

<style scoped>
.pfc {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
  min-width: 0;
  padding: 10px 12px 9px;
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  background: var(--surface);
  box-shadow: var(--shadow-xs);
  transition: transform var(--dur-base) var(--ease-out), box-shadow var(--dur-base) ease, border-color var(--dur-base) ease;
}
.pfc:hover {
  transform: translateY(-2px);
  border-color: var(--brand-200);
  box-shadow: 0 6px 18px var(--overlay-soft);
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
  margin: 0 0 2px;
  color: var(--text-mute);
  font-size: 10.5px;
  line-height: 1.4;
}
.pfc__body { min-width: 0; }
.pfc__svg {
  display: block;
  width: 100%;
  height: auto;
  max-height: 190px;
  overflow: visible;
}
.pfc__svg:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 3px;
  border-radius: var(--radius-sm);
}
.pfc__grid line {
  stroke: var(--line);
  stroke-width: 1;
  stroke-dasharray: 3 4;
}
.pfc__grid .pfc__grid-base {
  stroke: var(--line-strong);
  stroke-dasharray: none;
  opacity: 0.55;
}
.pfc__hit { fill: transparent; cursor: pointer; }
.pfc__bar {
  fill: var(--brand-300);
  transform-box: fill-box;
  transform-origin: bottom;
  transition: fill var(--dur-fast) ease, opacity var(--dur-fast) ease;
}
.pfc__bar--latest { fill: var(--brand); }
.pfc__bar--neg { fill: var(--coral); transform-origin: top; }
.pfc__bar--active { fill: var(--brand-hover); }
.pfc__bar--neg.pfc__bar--active { fill: var(--coral); opacity: 0.85; }
.pfc__line {
  fill: none;
  stroke: var(--teal);
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
  pointer-events: none;
}
.pfc__dot {
  fill: var(--surface);
  stroke: var(--teal);
  stroke-width: 1.8;
  transition: r var(--dur-fast) var(--ease-out);
}
.pfc__dot--active { fill: var(--surface); stroke-width: 2.4; }
.pfc__value {
  fill: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 9.5px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  pointer-events: none;
}
.pfc__value--active { fill: var(--text); font-weight: 600; }
.pfc__year {
  fill: var(--text-mute);
  font-family: var(--font-mono);
  font-size: 9.5px;
  font-variant-numeric: tabular-nums;
}
.pfc__year--active { fill: var(--brand); font-weight: 500; }
.pfc__tip { pointer-events: none; }
.pfc__tip-box { fill: var(--text); }
.pfc__tip-text {
  fill: var(--on-brand);
  font-family: var(--font-mono);
  font-size: 9.5px;
  font-variant-numeric: tabular-nums;
}
.pfc__foot {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  color: var(--text-mute);
  font-family: var(--font-mono);
  font-size: 10px;
  line-height: 1.4;
  font-variant-numeric: tabular-nums;
}
.pfc__foot-item--key {
  width: 14px;
  height: 2px;
  border-radius: 1px;
  background: var(--teal);
}

@keyframes pfc-line-draw {
  from { stroke-dasharray: 1; stroke-dashoffset: 1; }
  to { stroke-dasharray: 1; stroke-dashoffset: 0; }
}
@keyframes pfc-dot-in {
  from { opacity: 0; transform: scale(0.4); }
  to { opacity: 1; transform: scale(1); }
}
@keyframes pfc-tip-in {
  from { opacity: 0; }
  to { opacity: 1; }
}
@media (prefers-reduced-motion: no-preference) {
  .pfc__bar {
    animation: ls-bar-grow 0.62s var(--ease-out) both;
    animation-delay: calc(0.12s + var(--bar-index, 0) * 0.09s);
  }
  .pfc__line {
    animation: pfc-line-draw 0.9s 0.35s var(--ease-out) both;
  }
  .pfc__dot {
    transform-box: fill-box;
    transform-origin: center;
    animation: pfc-dot-in 0.35s var(--ease-out) both;
    animation-delay: calc(0.55s + var(--bar-index, 0) * 0.09s);
  }
  .pfc__tip { animation: pfc-tip-in 0.14s ease both; }
}
@media (prefers-reduced-motion: reduce) {
  .pfc, .pfc__bar, .pfc__dot { transition: none; }
  .pfc:hover { transform: none; }
  .pfc__bar, .pfc__line, .pfc__dot, .pfc__tip { animation: none; }
}
</style>
