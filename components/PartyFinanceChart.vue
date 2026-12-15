<script setup lang="ts">
import { computed } from 'vue'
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

const WIDTH = 640
const HEIGHT = 220
const PAD = { left: 64, right: 20, top: 24, bottom: 38 }

const values = computed(() => props.points.map(p => p.value))

const bounds = computed(() => {
  const vals = [...values.value, 0]
  const min = Math.min(...vals)
  const max = Math.max(...vals)
  if (min === max) return { min: min - 1, max: max + 1 }
  const pad = (max - min) * 0.08
  return { min: min - pad, max: max + pad }
})

const coords = computed(() => {
  const n = props.points.length
  const innerW = WIDTH - PAD.left - PAD.right
  const innerH = HEIGHT - PAD.top - PAD.bottom
  const { min, max } = bounds.value
  return props.points.map((p, index) => {
    const x = n === 1 ? PAD.left + innerW / 2 : PAD.left + (innerW * index) / (n - 1)
    const y = PAD.top + innerH - ((p.value - min) / (max - min)) * innerH
    return { ...p, x, y }
  })
})

const polyline = computed(() => coords.value.map(c => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' '))

const zeroY = computed(() => {
  const { min, max } = bounds.value
  const innerH = HEIGHT - PAD.top - PAD.bottom
  return PAD.top + innerH - ((0 - min) / (max - min)) * innerH
})

const hasNegative = computed(() => props.points.some(p => p.value < 0))

const yTicks = computed(() => {
  const { min, max } = bounds.value
  const mid = (min + max) / 2
  const innerH = HEIGHT - PAD.top - PAD.bottom
  const toY = (v: number) => PAD.top + innerH - ((v - min) / (max - min)) * innerH
  return [
    { value: max, y: toY(max) },
    { value: mid, y: toY(mid) },
    { value: min, y: toY(min) },
  ]
})

const summary = computed(() => {
  const parts = props.points.map(p => `${p.year}: ${formatRubString(p.value)}`)
  return `${props.title}. ${parts.join('; ')}`
})

function compact(v: number): string {
  return formatCompactRub(v)
}
</script>

<template>
  <figure class="pfc" :data-chart="props.id">
    <figcaption class="pfc__title">{{ props.title }}</figcaption>
    <svg
      class="pfc__svg"
      :viewBox="`0 0 ${WIDTH} ${HEIGHT}`"
      role="img"
      :aria-labelledby="`${props.id}-title ${props.id}-desc`"
      tabindex="0"
      preserveAspectRatio="xMidYMid meet"
    >
      <title :id="`${props.id}-title`">{{ props.title }}</title>
      <desc :id="`${props.id}-desc`">{{ summary }}</desc>
      <g aria-hidden="true">
        <line
          v-for="tick in yTicks"
          :key="`tick-${tick.value}`"
          class="pfc__grid"
          :x1="PAD.left"
          :x2="WIDTH - PAD.right"
          :y1="tick.y"
          :y2="tick.y"
        />
        <text
          v-for="tick in yTicks"
          :key="`label-${tick.value}`"
          class="pfc__axis-text"
          :x="PAD.left - 8"
          :y="tick.y + 4"
          text-anchor="end"
        >{{ compact(tick.value) }}</text>
        <line
          v-if="hasNegative"
          class="pfc__zero"
          :x1="PAD.left"
          :x2="WIDTH - PAD.right"
          :y1="zeroY"
          :y2="zeroY"
        />
        <polyline
          class="pfc__line"
          :points="polyline"
          fill="none"
        />
        <g v-for="point in coords" :key="point.year">
          <circle class="pfc__point" :cx="point.x" :cy="point.y" r="4.5" />
          <text
            class="pfc__value"
            :x="point.x"
            :y="point.y < PAD.top + 18 ? point.y + 18 : point.y - 10"
            text-anchor="middle"
          >{{ compact(point.value) }}</text>
          <text
            class="pfc__axis-text"
            :x="point.x"
            :y="HEIGHT - 12"
            text-anchor="middle"
          >{{ point.year }}</text>
        </g>
      </g>
    </svg>
  </figure>
</template>

<style scoped>
.pfc {
  margin: 0;
  min-width: 0;
  padding: 10px 12px 8px;
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  background: var(--surface);
  box-shadow: var(--shadow-xs);
}
.pfc__title {
  margin: 0 0 2px;
  color: var(--text);
  font-family: var(--font-sans);
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1.35;
}
.pfc__svg { display: block; width: 100%; height: auto; max-height: 185px; }
.pfc__svg:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 2px; }
.pfc__grid { stroke: var(--line); stroke-width: 1; stroke-dasharray: 2 4; }
.pfc__zero { stroke: var(--line-strong); stroke-width: 1; stroke-dasharray: 4 3; }
.pfc__line { stroke: var(--brand); stroke-width: 2.25; stroke-linejoin: round; stroke-linecap: round; stroke-dasharray: 2000; stroke-dashoffset: 0; }
.pfc__point { fill: var(--surface); stroke: var(--brand); stroke-width: 2.25; }
.pfc[data-chart="finance-chart-profit"] .pfc__line { stroke: var(--violet); }
.pfc[data-chart="finance-chart-profit"] .pfc__point { stroke: var(--violet); }
.pfc[data-chart="finance-chart-debt"] .pfc__line { stroke: var(--coral); }
.pfc[data-chart="finance-chart-debt"] .pfc__point { stroke: var(--coral); }
.pfc__axis-text { fill: var(--text-mute); font-family: var(--font-sans); font-size: 9.5px; font-variant-numeric: tabular-nums; }
.pfc__value { fill: var(--text); font-family: var(--font-sans); font-size: 9.5px; font-weight: 600; font-variant-numeric: tabular-nums; }
@media (prefers-reduced-motion: no-preference) {
  .pfc__line { animation: pfc-draw var(--dur-slow) var(--ease-out) both; }
  .pfc__point { animation: pfc-fade var(--dur-base) ease both; }
}
@keyframes pfc-draw { from { stroke-dashoffset: 2000; } to { stroke-dashoffset: 0; } }
@keyframes pfc-fade { from { opacity: 0; } to { opacity: 1; } }
</style>
