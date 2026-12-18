<script setup lang="ts">
import { computed } from 'vue'
import type { FinanceChartPoint } from './PartyFinanceChart.vue'
import {
  type PartyCheck,
  type PartySection,
  formatDateRu,
  sourceLabel,
} from '~/utils/party-report'

const props = defineProps<{
  section: PartySection
  report: PartyCheck
}>()

/** Free-просмотр (egrul закрыт): финансовые метрики как у Rusprofile под замком. */
const freeView = computed(() => Boolean(
  props.report.sections?.egrul?.locked && props.report.sections?.egrul?.source_available !== false,
))

const data = computed<Record<string, any>>(() => props.section.data || {})

function finite(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null
  const n = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(n) ? n : null
}

const rawYears = computed<Array<Record<string, any>>>(() =>
  Array.isArray(data.value.years) ? data.value.years : [],
)

const years = computed(() =>
  [...rawYears.value]
    .filter(y => y && (typeof y.year === 'number' || /^\d{4}$/.test(String(y.year))))
    .map(y => ({
      ...y,
      year: Number(y.year),
      revenue: finite(y.revenue ?? y.income),
      expenses: finite(y.expenses ?? y.expense),
      profit: finite(y.profit ?? y.net_profit ?? y.netProfit),
      debt: finite(y.debt ?? y.debts ?? y.loans),
    }))
    .sort((a, b) => b.year - a.year),
)

const latestYear = computed(() => {
  const fromData = finite(data.value.latest_year)
  if (fromData !== null && years.value.some(y => y.year === fromData)) return fromData
  return years.value.length ? years.value[0].year : null
})

const currentYear = new Date().getFullYear()

const isStale = computed(() =>
  latestYear.value !== null && latestYear.value < currentYear,
)

const staleText = computed(() => {
  if (!isStale.value || latestYear.value === null) return ''
  const lag = currentYear - latestYear.value
  if (lag > 1) {
    return `Устаревшие данные: последний доступный отчётный год — ${latestYear.value}, отчётность за ${currentYear} год не опубликована.`
  }
  return `Последний доступный отчётный год — ${latestYear.value}; отчётность за ${currentYear} год не опубликована.`
})

const hasDebt = computed(() => years.value.some(y => y.debt !== null))

function chartPoints(metric: 'revenue' | 'profit' | 'debt'): FinanceChartPoint[] {
  return [...years.value]
    .sort((a, b) => a.year - b.year)
    .filter(y => y[metric] !== null && y[metric] !== undefined)
    .map(y => ({ year: y.year, value: Number(y[metric]) }))
}

function deltaFor(row: Record<string, any>, key: 'revenue' | 'profit' | 'debt'): { text: string; up: boolean } | null {
  const index = years.value.findIndex(y => y.year === row.year)
  const prev = years.value[index + 1]
  if (!prev) return null
  const currentValue = row[key]
  const prevValue = prev[key]
  if (currentValue === null || currentValue === undefined || prevValue === null || prevValue === undefined) return null
  const from = Number(prevValue)
  const to = Number(currentValue)
  if (!Number.isFinite(from) || !Number.isFinite(to) || from === 0) return null
  const pct = ((to - from) / Math.abs(from)) * 100
  const rounded = Math.abs(pct) >= 100 ? pct.toFixed(0) : pct.toFixed(1).replace('.', ',')
  return { text: `${pct >= 0 ? '+' : ''}${rounded}%`, up: pct >= 0 }
}

const revenuePoints = computed(() => chartPoints('revenue'))
const profitPoints = computed(() => chartPoints('profit'))
const debtPoints = computed(() => chartPoints('debt'))

const chartCount = computed(() =>
  [revenuePoints.value, profitPoints.value, debtPoints.value].filter(p => p.length).length,
)

function chartClass(metric: 'revenue' | 'profit' | 'debt'): Record<string, boolean> {
  const total = chartCount.value
  const wide = total === 1 || (metric === 'revenue' && total >= 3)
  return { 'pfs__chart--wide': wide }
}

const sourceText = computed(() => {
  const raw = props.section.source || 'bfo'
  return raw.toLowerCase() === 'bfo' ? 'ГИР БО' : sourceLabel(raw)
})
const sourceDate = computed(() => {
  if (props.section.as_of) return `на дату ${formatDateRu(props.section.as_of)}`
  if (props.section.updated_at) return `обновлено ${formatDateRu(props.section.updated_at)}`
  return ''
})
</script>

<template>
  <div class="pfs">
    <template v-if="freeView">
      <div class="pfs__locked">
        <div class="pfs__locked-head">
          <span class="pfs__locked-ico" aria-hidden="true">
            <UIcon name="i-lucide-lock-keyhole" />
          </span>
          <div>
            <p class="pfs__locked-title">Доступ к полной информации ограничен</p>
            <p class="pfs__locked-text">Для просмотра оформите профессиональный доступ</p>
          </div>
          <NuxtLink to="/pricing" class="pfs__locked-cta">Подключить доступ</NuxtLink>
        </div>
        <p class="pfs__locked-sub">Основные показатели деятельности за {{ latestYear ?? '—' }} год</p>
        <dl class="pfs__locked-grid">
          <div v-for="label in ['Выручка', 'Чистая прибыль', 'Чистые активы', 'Дебиторская задолженность', 'Кредиторская задолженность']" :key="label" class="pfs__locked-card">
            <dt>{{ label }}</dt>
            <dd>░░░ руб. <span class="pfs__locked-pct">░░%</span></dd>
          </div>
        </dl>
        <div class="pfs__locked-chart" aria-hidden="true">
          <span class="pfs__locked-bar" style="height: 34%" />
          <span class="pfs__locked-bar" style="height: 52%" />
          <span class="pfs__locked-bar" style="height: 41%" />
          <span class="pfs__locked-bar" style="height: 64%" />
          <span class="pfs__locked-bar" style="height: 47%" />
          <span class="pfs__locked-chart-lock">
            <UIcon name="i-lucide-lock-keyhole" />
          </span>
        </div>
        <p class="pfs__note">Показатели финансового анализа рассчитываются по данным бухгалтерской отчётности и доступны в PRO.</p>
      </div>
    </template>
    <template v-else>
    <p v-if="isStale" class="b4-warn" role="note">
      <StatusBadge label="Актуальность" tone="warn" />
      <span class="b4-warn__text">{{ staleText }}</span>
    </p>

    <p v-if="data.reporting_note" class="b4-note">{{ data.reporting_note }}</p>

    <div class="pfs__charts" aria-label="Графики динамики финансовых показателей">
      <PartyFinanceChart
        v-if="revenuePoints.length"
        id="finance-chart-revenue"
        class="pfs__chart"
        :class="chartClass('revenue')"
        title="Выручка по годам, ₽"
        unit="RUB"
        :points="revenuePoints"
      />
      <PartyFinanceChart
        v-if="profitPoints.length"
        id="finance-chart-profit"
        class="pfs__chart"
        :class="chartClass('profit')"
        title="Прибыль по годам, ₽"
        unit="RUB"
        :points="profitPoints"
      />
      <PartyFinanceChart
        v-if="debtPoints.length"
        id="finance-chart-debt"
        class="pfs__chart"
        :class="chartClass('debt')"
        title="Долги по годам, ₽"
        unit="RUB"
        :points="debtPoints"
      />
    </div>

    <div class="b4-table-wrap" tabindex="0">
      <table class="b4-table">
        <caption class="visually-hidden">
          Бухгалтерская отчётность по годам — доступная таблица-альтернатива графикам
        </caption>
        <thead>
          <tr>
            <th scope="col">Год</th>
            <th scope="col">Выручка</th>
            <th scope="col">Расходы</th>
            <th scope="col">Прибыль</th>
            <th v-if="hasDebt" scope="col">Долги</th>
            <th scope="col">Источник</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="y in years" :key="y.year">
            <th scope="row">
              {{ y.year }}
              <StatusBadge
                v-if="y.year === latestYear"
                label="последний доступный"
                tone="neutral"
              />
            </th>
            <td>
              <AmountValue :value="y.revenue" currency="RUB" empty-label="Нет данных" />
              <span v-if="deltaFor(y, 'revenue')" class="pfs__delta" :class="deltaFor(y, 'revenue')!.up ? 'pfs__delta--up' : 'pfs__delta--down'">
                {{ deltaFor(y, 'revenue')!.text }}
              </span>
            </td>
            <td>
              <AmountValue :value="y.expenses" currency="RUB" empty-label="Нет данных" />
            </td>
            <td>
              <AmountValue :value="y.profit" currency="RUB" empty-label="Нет данных" />
              <span v-if="deltaFor(y, 'profit')" class="pfs__delta" :class="deltaFor(y, 'profit')!.up ? 'pfs__delta--up' : 'pfs__delta--down'">
                {{ deltaFor(y, 'profit')!.text }}
              </span>
            </td>
            <td v-if="hasDebt">
              <AmountValue :value="y.debt" currency="RUB" empty-label="Нет данных" />
            </td>
            <td>
              {{ sourceText }}<template v-if="sourceDate"> · {{ sourceDate }}</template>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <p class="pfs__note">
      Диаграммы построены только по фактическим значениям БФО за указанные годы, без прогнозов и сглаживания.
      Таблица содержит те же значения и является доступной альтернативой графикам.
    </p>
    </template>
  </div>
</template>

<style scoped>
.pfs__locked { display: flex; flex-direction: column; gap: 14px; }
.pfs__locked-head { display: flex; align-items: center; gap: 12px; padding: 12px 14px; border: 1px solid #dce4f7; border-radius: 8px; background: #f7f9ff; }
.pfs__locked-ico { display: inline-grid; place-items: center; width: 36px; height: 36px; flex: none; border-radius: 50%; background: #fff; color: #6c7aa5; font-size: 20px; border: 1px solid #dce4f7; }
.pfs__locked-title { margin: 0; color: #0c0e31; font-size: 14px; font-weight: 600; line-height: 19px; }
.pfs__locked-text { margin: 2px 0 0; color: #666; font-size: 12.5px; line-height: 17px; }
.pfs__locked-cta { margin-left: auto; display: inline-flex; align-items: center; justify-content: center; min-height: 34px; padding: 0 14px; border-radius: 4px; background: #346df1; color: #fff; font-size: 13px; font-weight: 500; text-decoration: none; white-space: nowrap; }
.pfs__locked-cta:hover { background: #2459d0; }
.pfs__locked-sub { margin: 0; color: #35383b; font-size: 14px; line-height: 19px; }
.pfs__locked-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; margin: 0; }
.pfs__locked-card { padding: 10px 12px; border: 1px solid #ececec; border-radius: 4px; background: #fff; }
.pfs__locked-card dt { margin: 0 0 4px; color: #666; font-size: 12px; line-height: 16px; }
.pfs__locked-card dd { margin: 0; color: #346df1; font-size: 15px; font-weight: 300; line-height: 20px; font-variant-numeric: tabular-nums; }
.pfs__locked-pct { margin-left: 6px; font-size: 12px; color: #346df1; }
.pfs__locked-chart { position: relative; display: flex; align-items: flex-end; gap: 14px; height: 150px; padding: 16px 18px; border: 1px solid #ececec; border-radius: 4px; background: #fff; overflow: hidden; }
.pfs__locked-bar { flex: 1; border-radius: 3px 3px 0 0; background: linear-gradient(180deg, #e7edff, #cdd9ff); filter: blur(6px); }
.pfs__locked-chart-lock { position: absolute; top: 50%; left: 50%; display: inline-grid; place-items: center; width: 42px; height: 42px; border-radius: 50%; border: 1px solid #cbd5f5; background: #fff; color: #6c7aa5; font-size: 22px; box-shadow: 0 2px 10px rgba(15,23,42,.12); transform: translate(-50%,-50%); }
.pfs { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
.pfs__charts { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; min-width: 0; align-items: start; }
.pfs__chart { min-width: 0; }
.pfs__chart--wide { grid-column: 1 / -1; }
.pfs__note { margin: 0; color: var(--text-mute); font-size: 12.5px; line-height: 1.55; max-width: 92ch; }
.pfs__delta { display: inline-block; margin-left: 6px; padding: 0 4px; border-radius: 3px; font-family: var(--font-sans); font-size: 11px; font-weight: 500; line-height: 16px; font-variant-numeric: tabular-nums; white-space: nowrap; }
.pfs__delta--up { background: #eaf7ef; color: #1f7a45; }
.pfs__delta--down { background: #fdeeee; color: #b42318; }
.pfs :deep(th[scope="row"]) { color: var(--text); font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; }
.pfs :deep(.b4-table) { min-width: 680px; }
.pfs :deep(.b4-table td:last-child) { white-space: nowrap; }
.pfs :deep(.b4-table th[scope="row"]) { white-space: nowrap; }
@media (max-width: 760px) { .pfs__charts { grid-template-columns: minmax(0, 1fr); } .pfs__locked-head { flex-wrap: wrap; } .pfs__locked-cta { width: 100%; } .pfs__locked-grid { grid-template-columns: minmax(0, 1fr); } }
</style>
