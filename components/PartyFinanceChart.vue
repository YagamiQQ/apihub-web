<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { formatRubString } from '~/utils/party-report'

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
  bare?: boolean
}>(), {
  unit: '₽',
  compact: false,
  bare: false,
})

/* SVG rendered in CSS pixels: viewBox width tracks the real container width,
   so every font stays at its true readable px size on any screen. */
const plotEl = ref<HTMLElement | null>(null)
const W = ref(520)
let ro: ResizeObserver | null = null

onMounted(() => {
  const el = plotEl.value
  if (el && el.clientWidth > 0) W.value = Math.round(el.clientWidth)
  if (el && typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.round(entry.contentRect.width)
        if (w > 0 && Math.abs(w - W.value) > 1) W.value = w
      }
    })
    ro.observe(el)
  }
})

onBeforeUnmount(() => {
  ro?.disconnect()
  ro = null
})

const H = computed(() => (props.bare ? 220 : (props.compact ? 252 : 304)))

const hoveredIndex = ref<number | null>(null)

const ordered = computed(() =>
  [...props.points].filter(p => Number.isFinite(p.value)).sort((a, b) => a.year - b.year),
)

const values = computed(() => ordered.value.map(p => p.value))

/* Scheme accent: brand blue for revenue, emerald/teal for profit, amber for debt. */
const scheme = computed<'revenue' | 'profit' | 'debt'>(() => {
  const s = `${props.id} ${props.title}`.toLowerCase()
  if (/debt|долг|залог|кредит/.test(s)) return 'debt'
  if (/profit|прибыл/.test(s)) return 'profit'
  if (/tax|налог/.test(s)) return 'debt'
  if (/revenue|выручк/.test(s)) return 'revenue'
  return 'revenue'
})

const iconName = computed(() => {
  if (scheme.value === 'profit') return 'i-lucide-trending-up'
  if (scheme.value === 'debt') return 'i-lucide-landmark'
  return 'i-lucide-chart-column'
})

const unitLabel = computed(() => (props.unit === 'RUB' ? '₽' : props.unit))

/* Compact money: 185 млн ₽ / 1,2 млрд ₽ / 0 ₽ / −6 млн ₽ */
function normalizeMinus(text: string): string {
  return text.replace(/-/g, '−')
}

function formatCompact(value: number): string {
  if (!Number.isFinite(value)) return '—'
  if (value === 0) return '0 ₽'
  const formatted = new Intl.NumberFormat('ru-RU', {
    style: 'currency',
    currency: 'RUB',
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(value)
  return normalizeMinus(formatted)
}

function formatShortTick(value: number): string {
  const abs = Math.abs(value)
  if (abs < 1) return '0'
  const formatted = new Intl.NumberFormat('ru-RU', {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(abs)
  return value < 0 ? `−${formatted}` : formatted
}

function niceStep(raw: number): number {
  if (raw <= 0 || !Number.isFinite(raw)) return 1
  const exp = Math.floor(Math.log10(raw))
  const base = 10 ** exp
  const frac = raw / base
  let nice: number
  if (frac <= 1) nice = 1
  else if (frac <= 2) nice = 2
  else if (frac <= 2.5) nice = 2.5
  else if (frac <= 5) nice = 5
  else nice = 10
  return nice * base
}

const domain = computed(() => {
  const vals = values.value
  if (!vals.length) return { lo: 0, hi: 1, step: 0.25 }
  let max = Math.max(0, ...vals)
  let min = Math.min(0, ...vals)
  if (max === 0 && min === 0) max = 1
  if (max > 0) max *= 1.06
  if (min < 0) min *= 1.06
  const step = niceStep((max - min) / 4)
  const lo = Math.floor(min / step) * step
  const hi = Math.ceil(max / step) * step
  return { lo, hi: hi === lo ? lo + step : hi, step }
})

const ticks = computed(() => {
  const { lo, hi, step } = domain.value
  if (!step) return [lo, hi]
  const out: number[] = []
  const count = Math.round((hi - lo) / step)
  for (let i = 0; i <= count && out.length < 9; i++) {
    out.push(lo + step * i)
  }
  return out
})

const hasNegative = computed(() => values.value.some(v => v < 0))

const padL = 64
const PAD_R2 = 10
const padT = computed(() => (props.bare ? 18 : (props.compact ? 46 : 52)))
const padB = computed(() => (hasNegative.value ? 68 : 42))
const plotW = computed(() => Math.max(60, W.value - padL - PAD_R2))
const plotH = computed(() => Math.max(60, H.value - padT.value - padB.value))

const yOf = (value: number): number => {
  const { lo, hi } = domain.value
  const ratio = (value - lo) / (hi - lo || 1)
  return padT.value + plotH.value * (1 - ratio)
}

const baselineY = computed(() => yOf(0))

const bars = computed(() => {
  const list = ordered.value
  const count = list.length || 1
  const colW = plotW.value / count
  const barW = Math.min(64, Math.max(16, colW * 0.44))
  const latestIndex = list.length - 1
  const labels = list.map(p => formatCompact(p.value))
  const estimate = (text: string) => text.length * 7.9
  const widest = labels.reduce((m, t) => Math.max(m, estimate(t)), 0)
  const stagger = count > 1 && widest > Math.max(36, colW - 8)

  return list.map((point, index) => {
    const cx = padL + colW * index + colW / 2
    const valueY = yOf(point.value)
    const negative = point.value < 0
    const top = Math.min(valueY, baselineY.value)
    const height = Math.max(2, Math.abs(baselineY.value - valueY))
    const bottom = top + height
    const row = stagger ? (index % 2) : 0
    const labelY = negative
      ? bottom + 18 + row * 20
      : top - 9 - row * 20
    return {
      ...point,
      index,
      cx,
      barX: cx - barW / 2,
      barW,
      top,
      bottom,
      height,
      negative,
      latest: index === latestIndex,
      compact: labels[index],
      full: formatRubString(point.value),
      labelY,
    }
  })
})

const activeIndex = computed(() =>
  hoveredIndex.value !== null && hoveredIndex.value >= 0 && hoveredIndex.value < bars.value.length
    ? hoveredIndex.value
    : null,
)

const activeBar = computed(() => (activeIndex.value !== null ? bars.value[activeIndex.value] : null))

const latestBar = computed(() => bars.value[bars.value.length - 1] ?? null)

const maxPoint = computed(() => {
  if (!bars.value.length) return null
  return bars.value.reduce((best, b) => (b.value > best.value ? b : best), bars.value[0])
})

const minPoint = computed(() => {
  if (!bars.value.length) return null
  return bars.value.reduce((best, b) => (b.value < best.value ? b : best), bars.value[0])
})

const yearsRange = computed(() => {
  if (!ordered.value.length) return ''
  const first = ordered.value[0].year
  const last = ordered.value[ordered.value.length - 1].year
  return first === last ? String(first) : `${first}–${last}`
})

type Delta = {
  pctText: string
  absText: string
  tone: 'good' | 'bad' | 'flat'
  toYear: number
  dirText: string
}

function deltaBetween(index: number): Delta | null {
  if (index <= 0) return null
  const prev = bars.value[index - 1]
  const curr = bars.value[index]
  if (!prev || !curr) return null
  const diff = curr.value - prev.value
  const pct = prev.value !== 0 ? (diff / Math.abs(prev.value)) * 100 : null
  const digits = pct !== null && Math.abs(pct) >= 10 ? 0 : 1
  const pctText = pct === null
    ? '—'
    : `${pct > 0 ? '+' : pct < 0 ? '−' : ''}${Math.abs(pct).toFixed(digits).replace('.', ',')}%`
  const absText = `${diff > 0 ? '+' : diff < 0 ? '−' : ''}${formatCompact(Math.abs(diff))}`
  const rising = diff > 0
  const falling = diff < 0
  const good = scheme.value === 'debt' ? falling : rising
  const bad = scheme.value === 'debt' ? rising : falling
  return {
    pctText,
    absText,
    tone: good ? 'good' : bad ? 'bad' : 'flat',
    toYear: prev.year,
    dirText: rising ? 'рост' : falling ? 'снижение' : 'без изменений',
  }
}

const latestDelta = computed(() => deltaBetween(bars.value.length - 1))
const activeDelta = computed(() => (activeIndex.value !== null ? deltaBetween(activeIndex.value) : null))
const activeDeltaText = computed(() => {
  const d = activeDelta.value
  if (!d) return 'нет данных за предыдущий год'
  return `${d.pctText} к ${d.toYear} · ${d.dirText}`
})

const totalAbs = computed(() => values.value.reduce((sum, v) => sum + Math.abs(v), 0))
const activeShare = computed(() => {
  const bar = activeBar.value
  if (!bar || totalAbs.value <= 0) return ''
  const share = Math.round((Math.abs(bar.value) / totalAbs.value) * 100)
  return `${share}% от суммы значений за период`
})

/* Tooltip panel (HTML overlay) positioned over the active column, clamped inside the plot. */
const TIP_HALF = 118
const tipX = computed(() => {
  const bar = activeBar.value
  if (!bar) return 0
  return Math.min(W.value - TIP_HALF, Math.max(TIP_HALF, bar.cx))
})

const linePath = computed(() => {
  if (!bars.value.length) return ''
  return bars.value
    .map((bar, index) => `${index === 0 ? 'M' : 'L'}${bar.cx.toFixed(1)} ${yOf(bar.value).toFixed(1)}`)
    .join(' ')
})

const areaPath = computed(() => {
  if (bars.value.length < 2) return ''
  const first = bars.value[0]
  const last = bars.value[bars.value.length - 1]
  const line = bars.value
    .map(bar => `L${bar.cx.toFixed(1)} ${yOf(bar.value).toFixed(1)}`)
    .join(' ')
  return `M${first.cx.toFixed(1)} ${baselineY.value.toFixed(1)} ${line} L${last.cx.toFixed(1)} ${baselineY.value.toFixed(1)} Z`
})

const explanation = computed(() => {
  if (!ordered.value.length) return 'Нет данных для построения графика'
  const sum = values.value.reduce((acc, v) => acc + v, 0)
  const base = `Сумма за ${yearsRange.value}: ${formatRubString(sum)}`
  return hasNegative.value
    ? `${base} · отрицательные значения отмечены знаком «−» и коралловым цветом`
    : base
})

const summary = computed(() => {
  const parts = ordered.value.map(p => `${p.year}: ${formatRubString(p.value)}`)
  return `${props.title}. ${parts.join('; ')}. ${explanation.value}`
})

const liveText = computed(() => {
  const bar = activeBar.value
  if (!bar) return ''
  const delta = activeDelta.value
  const deltaPart = delta ? `, ${delta.pctText} к ${delta.toYear} (${delta.dirText})` : ''
  return `${bar.year} год: ${bar.full}${deltaPart}. ${bar.negative ? 'Отрицательное значение.' : ''}`
})

function setActive(index: number | null) {
  hoveredIndex.value = index
}

function onKeydown(event: KeyboardEvent) {
  const count = bars.value.length
  if (!count) return
  if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
    event.preventDefault()
    const current = hoveredIndex.value ?? count - 1
    const step = event.key === 'ArrowRight' ? 1 : -1
    hoveredIndex.value = (current + step + count) % count
  } else if (event.key === 'Home') {
    event.preventDefault()
    hoveredIndex.value = 0
  } else if (event.key === 'End') {
    event.preventDefault()
    hoveredIndex.value = count - 1
  } else if (event.key === 'Escape') {
    event.preventDefault()
    hoveredIndex.value = null
  }
}

const gradId = computed(() => `pfc-bar-${props.id.replace(/[^a-zA-Z0-9_-]/g, '')}`)
const negGradId = computed(() => `pfc-neg-${props.id.replace(/[^a-zA-Z0-9_-]/g, '')}`)
const areaGradId = computed(() => `pfc-area-${props.id.replace(/[^a-zA-Z0-9_-]/g, '')}`)
</script>

<template>
  <figure
    class="pfc"
    :class="[`pfc--${scheme}`, { 'pfc--compact': props.compact, 'pfc--bare': props.bare }]"
    :data-chart="props.id"
    :aria-labelledby="`${props.id}-title`"
    @mouseleave="setActive(null)"
  >
    <header v-if="!props.bare" class="pfc__head">
      <div class="pfc__heading">
        <span class="pfc__icon" aria-hidden="true">
          <UIcon :name="iconName" />
        </span>
        <div class="pfc__heading-text">
          <figcaption :id="`${props.id}-title`" class="pfc__title">{{ props.title }}</figcaption>
          <p class="pfc__period">Период: {{ yearsRange || '—' }}</p>
        </div>
      </div>
      <span class="pfc__unit" :aria-label="`Единица измерения: ${unitLabel}`">{{ unitLabel }}</span>
    </header>

    <div v-if="bars.length && !props.bare" class="pfc__kpis">
      <div class="pfc__kpi pfc__kpi--main">
        <span class="pfc__kpi-label">Последний год · {{ latestBar?.year }}</span>
        <strong class="pfc__kpi-value">{{ latestBar?.compact }}</strong>
      </div>
      <div v-if="latestDelta" class="pfc__kpi">
        <span class="pfc__kpi-label">Изменение за год</span>
        <span class="pfc__delta" :class="`pfc__delta--${latestDelta.tone}`">
          <span class="pfc__delta-arrow" aria-hidden="true">{{ latestDelta.tone === 'good' ? '▲' : latestDelta.tone === 'bad' ? '▼' : '■' }}</span>
          {{ latestDelta.pctText }} <span class="pfc__delta-abs">({{ latestDelta.absText }})</span>
        </span>
        <span class="pfc__kpi-caption">к {{ latestDelta.toYear }} · {{ latestDelta.dirText }}</span>
      </div>
      <div v-if="!props.compact && maxPoint && minPoint" class="pfc__kpi">
        <span class="pfc__kpi-label">Максимум / минимум</span>
        <span class="pfc__kpi-range">
          <strong>{{ maxPoint.compact }}</strong> <span class="pfc__kpi-year">({{ maxPoint.year }})</span>
        </span>
        <span class="pfc__kpi-caption">
          мин. <strong>{{ minPoint.compact }}</strong> ({{ minPoint.year }})
        </span>
      </div>
    </div>

    <div ref="plotEl" class="pfc__plot">
      <svg
        class="pfc__svg"
        :viewBox="`0 0 ${W} ${H}`"
        :width="W"
        :height="H"
        role="img"
        :aria-labelledby="`${props.id}-svg-title ${props.id}-svg-desc`"
        tabindex="0"
        @focus="hoveredIndex === null && setActive(bars.length - 1)"
        @blur="setActive(null)"
        @keydown="onKeydown"
      >
        <title :id="`${props.id}-svg-title`">{{ props.title }}</title>
        <desc :id="`${props.id}-svg-desc`">{{ summary }}</desc>

        <defs>
          <linearGradient :id="gradId" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" class="pfc__grad-strong" />
            <stop offset="100%" class="pfc__grad-soft" />
          </linearGradient>
          <linearGradient :id="negGradId" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#E36A6A" />
            <stop offset="100%" stop-color="#C62F2F" />
          </linearGradient>
          <linearGradient :id="areaGradId" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" class="pfc__area-strong" />
            <stop offset="100%" class="pfc__area-soft" />
          </linearGradient>
        </defs>

        <!-- сетка и подписи шкалы Y -->
        <g class="pfc__grid" aria-hidden="true">
          <line
            v-for="tick in ticks"
            :key="`grid-${tick}`"
            :class="{ 'pfc__grid-base': tick === 0 }"
            :x1="padL"
            :x2="W - PAD_R2"
            :y1="yOf(tick)"
            :y2="yOf(tick)"
          />
          <text
            v-for="tick in ticks"
            :key="`tick-${tick}`"
            class="pfc__tick"
            :x="padL - 8"
            :y="yOf(tick) + 4.5"
            text-anchor="end"
          >{{ formatShortTick(tick) }}</text>
        </g>

        <!-- заливка под линией тренда -->
        <path
          v-if="areaPath"
          class="pfc__area"
          :d="areaPath"
          :fill="`url(#${areaGradId})`"
          aria-hidden="true"
        />

        <!-- столбцы -->
        <g class="pfc__bars">
          <g
            v-for="bar in bars"
            :key="`${bar.year}-${bar.index}`"
            class="pfc__col"
            @mouseenter="setActive(bar.index)"
            @pointerdown="setActive(bar.index)"
          >
            <rect
              class="pfc__bar"
              :class="{
                'pfc__bar--latest': bar.latest,
                'pfc__bar--neg': bar.negative,
                'pfc__bar--active': activeIndex === bar.index,
                'pfc__bar--dim': activeIndex !== null && activeIndex !== bar.index,
              }"
              :x="bar.barX"
              :y="bar.top"
              :width="bar.barW"
              :height="bar.height"
              rx="6"
              :fill="bar.negative ? `url(#${negGradId})` : `url(#${gradId})`"
              :style="{ '--bar-index': bar.index }"
            />
            <rect
              class="pfc__hit"
              :x="bar.cx - plotW / (bars.length * 2)"
              :y="padT"
              :width="plotW / bars.length"
              :height="plotH"
            />
          </g>
        </g>

        <!-- вертикаль активного года -->
        <line
          v-if="activeBar"
          class="pfc__active-guide"
          aria-hidden="true"
          :x1="activeBar.cx"
          :x2="activeBar.cx"
          :y1="padT"
          :y2="padT + plotH"
        />

        <!-- линия динамики -->
        <g class="pfc__trend" aria-hidden="true">
          <path
            v-if="linePath && bars.length > 1"
            class="pfc__line"
            :d="linePath"
            pathLength="1"
          />
          <circle
            v-for="bar in bars"
            :key="`dot-${bar.year}-${bar.index}`"
            class="pfc__dot"
            :class="{ 'pfc__dot--active': activeIndex === bar.index, 'pfc__dot--neg': bar.negative }"
            :cx="bar.cx"
            :cy="yOf(bar.value)"
            :r="activeIndex === bar.index ? 6 : 4"
            :style="{ '--bar-index': bar.index }"
          />
        </g>

        <!-- подписи значений и годов -->
        <g class="pfc__labels">
          <text
            v-for="bar in bars"
            :key="`val-${bar.year}`"
            class="pfc__value"
            :class="{
              'pfc__value--active': activeIndex === bar.index,
              'pfc__value--neg': bar.negative,
              'pfc__value--latest': bar.latest,
            }"
            :x="bar.cx"
            :y="bar.labelY"
            text-anchor="middle"
            :style="{ '--bar-index': bar.index }"
          >{{ bar.compact }}</text>
          <text
            v-for="bar in bars"
            :key="`year-${bar.year}`"
            class="pfc__year"
            :class="{ 'pfc__year--active': activeIndex === bar.index }"
            :x="bar.cx"
            :y="H - 12"
            text-anchor="middle"
          >{{ bar.year }}</text>
        </g>
      </svg>

      <div
        v-if="activeBar"
        class="pfc__tip"
        role="tooltip"
        :style="{ left: `${tipX}px`, top: `${props.compact ? 6 : 8}px` }"
      >
        <div class="pfc__tip-head">
          <span class="pfc__tip-year">{{ activeBar.year }}</span>
          <span class="pfc__tip-tag" :class="{ 'pfc__tip-tag--neg': activeBar.negative }">
            {{ activeBar.negative ? '− отрицательное' : activeBar.value === 0 ? '0' : 'положительное' }}
          </span>
        </div>
        <strong class="pfc__tip-value">{{ activeBar.compact }}</strong>
        <span class="pfc__tip-full">{{ activeBar.full }}</span>
        <span v-if="activeDelta" class="pfc__tip-delta" :class="`pfc__delta--${activeDelta.tone}`">
          {{ activeDelta.pctText }} к {{ activeDelta.toYear }} ({{ activeDelta.absText }}) · {{ activeDelta.dirText }}
        </span>
        <span v-else class="pfc__tip-delta pfc__delta--flat">первый год периода</span>
        <span v-if="activeShare" class="pfc__tip-share">{{ activeShare }}</span>
      </div>
    </div>

    <p class="visually-hidden" aria-live="polite">{{ liveText }}</p>

    <div class="pfc__legend">
      <span class="pfc__legend-item">
        <span class="pfc__legend-bar" aria-hidden="true" />
        Значение за год, {{ unitLabel }}
      </span>
      <span class="pfc__legend-item">
        <span class="pfc__legend-line" aria-hidden="true" />
        Динамика
      </span>
      <span v-if="hasNegative" class="pfc__legend-item pfc__legend-item--neg">
        <span class="pfc__legend-neg" aria-hidden="true">−</span>
        Отрицательные значения
      </span>
      <span class="pfc__legend-hint">← → выбрать год</span>
    </div>
  </figure>
</template>

<style scoped>
.pfc {
  --pfc-strong: #245FD8;
  --pfc-mid: #4F86EA;
  --pfc-soft: #A9C6FF;
  --pfc-tint: #EAF1FF;
  --pfc-ink: #1C4FBF;
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 0;
  min-width: 0;
  padding: 16px 18px 14px;
  border: 1px solid var(--line);
  border-radius: 10px;
  container-type: inline-size;
  background:
    linear-gradient(180deg, color-mix(in srgb, var(--pfc-tint) 55%, var(--surface)) 0%, var(--surface) 92px);
}
.pfc--profit {
  --pfc-strong: #0B7A6E;
  --pfc-mid: #18A08F;
  --pfc-soft: #8EDDD2;
  --pfc-tint: #E3F6F2;
  --pfc-ink: #0B6B61;
}
.pfc--debt {
  --pfc-strong: #B45309;
  --pfc-mid: #D98A1F;
  --pfc-soft: #F7D49A;
  --pfc-tint: #FDF1DF;
  --pfc-ink: #8A3F06;
}
.pfc--compact {
  gap: 8px;
  padding: 14px 16px 12px;
}

.pfc__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  min-width: 0;
}
.pfc__heading {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.pfc__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 34px;
  height: 34px;
  border-radius: 8px;
  background: var(--pfc-tint);
  color: var(--pfc-ink);
}
.pfc__icon :deep(svg) { width: 18px; height: 18px; }
.pfc__heading-text { min-width: 0; }
.pfc__title {
  margin: 0;
  color: var(--text);
  font-family: var(--font-sans);
  font-size: 16px;
  font-weight: 600;
  line-height: 1.3;
}
.pfc--compact .pfc__title { font-size: 15px; }
.pfc__period {
  margin: 2px 0 0;
  color: var(--text-mute);
  font-family: var(--font-sans);
  font-size: 12.5px;
  line-height: 1.35;
  font-variant-numeric: tabular-nums;
}
.pfc__unit {
  flex: none;
  padding: 3px 9px;
  border: 1px solid color-mix(in srgb, var(--pfc-strong) 28%, transparent);
  border-radius: 6px;
  background: var(--surface);
  color: var(--pfc-ink);
  font-family: var(--font-sans);
  font-size: 13px;
  font-weight: 600;
  line-height: 1.3;
}

/* KPI row */
.pfc__kpis {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 8px 20px;
  padding: 9px 12px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--surface);
}
.pfc__kpi {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.pfc__kpi--main { padding-right: 16px; border-right: 1px solid var(--line); }
.pfc__kpi-label {
  color: var(--text-mute);
  font-family: var(--font-sans);
  font-size: 12.5px;
  line-height: 1.3;
}
.pfc__kpi-value {
  color: var(--text);
  font-family: var(--font-sans);
  font-size: 22px;
  font-weight: 700;
  line-height: 1.15;
  letter-spacing: -0.01em;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.pfc--compact .pfc__kpi-value { font-size: 20px; }
.pfc__kpi-range {
  color: var(--text);
  font-family: var(--font-sans);
  font-size: 13px;
  line-height: 1.35;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.pfc__kpi-caption {
  color: var(--text-mute);
  font-family: var(--font-sans);
  font-size: 12.5px;
  line-height: 1.35;
  font-variant-numeric: tabular-nums;
}
.pfc__kpi-year { color: var(--text-mute); }
.pfc__delta {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-family: var(--font-sans);
  font-size: 14px;
  font-weight: 600;
  line-height: 1.35;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.pfc__delta-arrow { font-size: 11px; line-height: 1; }
.pfc__delta-abs { font-weight: 500; }
.pfc__delta--good { color: #0B6B61; }
.pfc__delta--bad { color: #A32424; }
.pfc__delta--flat { color: var(--text-mute); }

/* Plot */
.pfc__plot {
  position: relative;
  min-width: 0;
}
.pfc__svg {
  display: block;
  width: 100%;
  height: auto;
  overflow: visible;
  touch-action: manipulation;
}
.pfc__svg:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 3px;
  border-radius: 6px;
}

.pfc__grid line {
  stroke: var(--line);
  stroke-width: 1;
  stroke-dasharray: 3 5;
}
.pfc__grid .pfc__grid-base {
  stroke: var(--line-strong);
  stroke-width: 1.2;
  stroke-dasharray: none;
  opacity: 0.6;
}
.pfc__tick {
  fill: var(--text-mute);
  font-family: var(--font-sans);
  font-size: 13px;
  font-variant-numeric: tabular-nums;
}

.pfc__grad-strong { stop-color: var(--pfc-strong); }
.pfc__grad-soft { stop-color: var(--pfc-mid); }
.pfc__area-strong { stop-color: var(--pfc-mid); stop-opacity: 0.2; }
.pfc__area-soft { stop-color: var(--pfc-mid); stop-opacity: 0.02; }

.pfc__hit { fill: transparent; cursor: pointer; }
.pfc__bar {
  transform-box: fill-box;
  transform-origin: bottom;
  transition: opacity var(--dur-fast) ease, filter var(--dur-fast) ease;
}
.pfc__bar--neg { transform-origin: top; }
.pfc__bar--dim { opacity: 0.55; }
.pfc__bar--active { filter: saturate(1.12) brightness(0.94); }
.pfc__bar--latest { filter: drop-shadow(0 3px 6px color-mix(in srgb, var(--pfc-strong) 28%, transparent)); }
.pfc__bar--latest.pfc__bar--active { filter: saturate(1.12) brightness(0.94) drop-shadow(0 3px 6px color-mix(in srgb, var(--pfc-strong) 32%, transparent)); }
.pfc__col { outline: none; }

.pfc__active-guide {
  stroke: var(--pfc-strong);
  stroke-width: 1;
  stroke-dasharray: 4 4;
  opacity: 0.35;
  pointer-events: none;
}

.pfc__area { pointer-events: none; }
.pfc__line {
  fill: none;
  stroke: var(--pfc-strong);
  stroke-width: 2.2;
  stroke-linecap: round;
  stroke-linejoin: round;
  pointer-events: none;
}
.pfc__dot {
  fill: var(--surface);
  stroke: var(--pfc-strong);
  stroke-width: 2.2;
  transition: r var(--dur-fast) var(--ease-out), fill var(--dur-fast) ease;
  pointer-events: none;
}
.pfc__dot--neg { stroke: #C62F2F; }
.pfc__dot--active { fill: var(--pfc-strong); stroke: #FFFFFF; stroke-width: 2.4; }
.pfc__dot--active.pfc__dot--neg { fill: #C62F2F; }

.pfc__value {
  fill: var(--text-soft);
  font-family: var(--font-sans);
  font-size: 13px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  pointer-events: none;
}
.pfc__value--latest { fill: var(--text); font-weight: 700; }
.pfc__value--neg { fill: #A32424; font-weight: 600; }
.pfc__value--active { fill: var(--pfc-ink); font-weight: 700; }
.pfc__value--active.pfc__value--neg { fill: #8F1D1D; }
.pfc__year {
  fill: var(--text-mute);
  font-family: var(--font-sans);
  font-size: 13px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  pointer-events: none;
}
.pfc__year--active { fill: var(--pfc-ink); font-weight: 700; }

/* Tooltip */
.pfc__tip {
  position: absolute;
  z-index: 2;
  display: flex;
  flex-direction: column;
  gap: 2px;
  width: max-content;
  max-width: 236px;
  padding: 10px 12px 11px;
  border-radius: 8px;
  background: #16202E;
  color: #FFFFFF;
  box-shadow: 0 8px 22px rgba(15, 23, 42, 0.22);
  transform: translateX(-50%);
  pointer-events: none;
  font-family: var(--font-sans);
}
.pfc__tip-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.pfc__tip-year {
  color: #FFFFFF;
  font-family: var(--font-mono);
  font-size: 13px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.pfc__tip-tag {
  padding: 1px 7px;
  border-radius: 5px;
  background: rgba(94, 200, 180, 0.2);
  color: #9BE8D8;
  font-size: 12px;
  font-weight: 500;
  white-space: nowrap;
}
.pfc__tip-tag--neg {
  background: rgba(244, 138, 138, 0.24);
  color: #FFC1C1;
}
.pfc__tip-value {
  color: #FFFFFF;
  font-size: 20px;
  font-weight: 700;
  line-height: 1.2;
  font-variant-numeric: tabular-nums;
}
.pfc__tip-full {
  color: #CBD5E1;
  font-size: 12.5px;
  line-height: 1.35;
  font-variant-numeric: tabular-nums;
}
.pfc__tip-delta {
  margin-top: 3px;
  font-size: 13px;
  font-weight: 600;
  line-height: 1.35;
  font-variant-numeric: tabular-nums;
}
.pfc__tip .pfc__delta--good { color: #9BE8D8; }
.pfc__tip .pfc__delta--bad { color: #FFC1C1; }
.pfc__tip .pfc__delta--flat { color: #CBD5E1; font-weight: 500; }
.pfc__tip-share {
  color: #CBD5E1;
  font-size: 12.5px;
  line-height: 1.35;
}

/* Legend */
.pfc__legend {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 16px;
  color: var(--text-soft);
  font-family: var(--font-sans);
  font-size: 12.5px;
  line-height: 1.4;
}
.pfc__legend-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.pfc__legend-bar {
  width: 12px;
  height: 12px;
  border-radius: 3px;
  background: linear-gradient(180deg, var(--pfc-strong), var(--pfc-mid));
}
.pfc__legend-line {
  width: 18px;
  height: 0;
  border-top: 2.5px solid var(--pfc-strong);
  border-radius: 2px;
}
.pfc__legend-neg {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 14px;
  height: 14px;
  border-radius: 3px;
  background: var(--coral-bg);
  color: #A32424;
  font-size: 12px;
  font-weight: 700;
  line-height: 1;
}
.pfc__legend-hint {
  margin-left: auto;
  color: var(--text-mute);
  font-size: 12.5px;
}
.pfc--compact .pfc__legend-hint { display: none; }

@keyframes pfc-bar-grow {
  from { transform: scaleY(0); }
  to { transform: scaleY(1); }
}
@keyframes pfc-line-draw {
  from { stroke-dasharray: 1; stroke-dashoffset: 1; }
  to { stroke-dasharray: 1; stroke-dashoffset: 0; }
}
@keyframes pfc-fade-in {
  from { opacity: 0; }
  to { opacity: 1; }
}
@keyframes pfc-label-in {
  from { opacity: 0; transform: translateY(4px); }
  to { opacity: 1; transform: translateY(0); }
}
@keyframes pfc-dot-in {
  from { opacity: 0; transform: scale(0.4); }
  to { opacity: 1; transform: scale(1); }
}
@keyframes pfc-tip-in {
  from { opacity: 0; transform: translate(-50%, -3px); }
  to { opacity: 1; transform: translate(-50%, 0); }
}

@media (prefers-reduced-motion: no-preference) {
  .pfc__bar {
    animation: pfc-bar-grow 0.66s var(--ease-out) both;
    animation-delay: calc(0.08s + var(--bar-index, 0) * 0.09s);
  }
  .pfc__area {
    animation: pfc-fade-in 0.5s 0.32s ease both;
  }
  .pfc__line {
    animation: pfc-line-draw 0.85s 0.32s var(--ease-out) both;
  }
  .pfc__dot {
    transform-box: fill-box;
    transform-origin: center;
    animation: pfc-dot-in 0.34s var(--ease-out) both;
    animation-delay: calc(0.52s + var(--bar-index, 0) * 0.09s);
  }
  .pfc__value,
  .pfc__year {
    animation: pfc-label-in 0.32s var(--ease-out) both;
    animation-delay: calc(0.26s + var(--bar-index, 0) * 0.07s);
  }
  .pfc__tip {
    animation: pfc-tip-in 0.14s ease both;
  }
}
@media (prefers-reduced-motion: reduce) {
  .pfc__bar,
  .pfc__dot,
  .pfc__line,
  .pfc__area,
  .pfc__value,
  .pfc__year,
  .pfc__tip {
    animation: none;
    transition: none;
  }
}

@container (max-width: 400px) {
  .pfc__kpi--main { padding-right: 0; border-right: 0; }
}

/* Home «Пример отчёта»: avoid two over-narrow chart cards on tablet/narrow desktop */
@media (max-width: 1120px) {
  :global(.ls-appframe__charts) { grid-template-columns: minmax(0, 1fr) !important; }
}

@media (max-width: 420px) {
  .pfc { padding: 14px 14px 12px; }
  .pfc__kpis { gap: 8px 14px; padding: 8px 10px; }
  .pfc__kpi--main { padding-right: 12px; }
  .pfc__kpi-value { font-size: 20px; }
  .pfc__legend { gap: 5px 12px; }
}
</style>
