<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  type PartySection,
  formatDateRu,
  formatNumberRu,
  taxModeLabel,
} from '~/utils/party-report'

const props = defineProps<{
  kind: string
  section: PartySection
  locked?: boolean
}>()

const data = computed<Record<string, any>>(() => props.section.data || {})

/** Доступные отчётные годы (если backend отдаёт историю: years / by_year). */
const years = computed<Array<Record<string, any>>>(() => {
  const list = Array.isArray(data.value.years)
    ? data.value.years
    : (Array.isArray(data.value.by_year) ? data.value.by_year : [])
  return list
    .filter((y: any) => y && y.year !== null && y.year !== undefined && y.year !== '')
    .map((y: any) => ({ ...y, year: Number(y.year) }))
    .filter((y: any) => Number.isFinite(y.year))
    .sort((a: any, b: any) => b.year - a.year)
})

const selectedYear = ref<number | null>(null)
watch(() => props.section, () => {
  selectedYear.value = null
})

const current = computed<Record<string, any>>(() => {
  if (!years.value.length) return data.value
  const picked = years.value.find(y => y.year === selectedYear.value)
    || years.value.find(y => y.year === Number(data.value.year))
    || years.value[0]
  return {
    ...data.value,
    ...picked,
    by_type: picked.by_type ?? picked.byType ?? data.value.by_type,
    tax_modes: picked.tax_modes ?? picked.taxModes ?? data.value.tax_modes,
  }
})

const byType = computed<Array<Record<string, any>>>(() =>
  Array.isArray(current.value.by_type) ? current.value.by_type : [],
)

const debtItems = computed<Array<Record<string, any>>>(() =>
  Array.isArray(data.value.items) ? data.value.items : [],
)

const taxModes = computed<string[]>(() =>
  Array.isArray(current.value.tax_modes) ? current.value.tax_modes.map((m: any) => String(m)) : [],
)

const headcount = computed(() => {
  const count = data.value.count
  if (count === null || count === undefined || count === '') return null
  const n = Number(count)
  return Number.isFinite(n) ? n : null
})

const availableYears = computed<number[]>(() => {
  const explicit = Array.isArray(data.value.available_years)
    ? data.value.available_years.map((y: any) => Number(y)).filter((y: number) => Number.isFinite(y))
    : []
  const fromRows = years.value.map(y => y.year)
  const merged = Array.from(new Set([...explicit, ...fromRows]))
  if (current.value.year && !merged.includes(Number(current.value.year))) merged.push(Number(current.value.year))
  return merged.sort((a, b) => b - a)
})
</script>

<template>
  <div v-if="props.kind === 'taxes'" class="ptx">
    <div v-if="years.length > 1 || availableYears.length > 1" class="ptx__years">
      <label class="ptx__year-label" for="tax-year-select">Отчётный год</label>
      <select
        id="tax-year-select"
        class="ptx__year-select"
        :value="current.year ?? availableYears[0]"
        @change="selectedYear = Number(($event.target as HTMLSelectElement).value)"
      >
        <option v-for="year in availableYears" :key="year" :value="year">{{ year }}</option>
      </select>
      <span class="ptx__years-hint">показаны только доступные отчётные годы</span>
    </div>

    <dl class="b4-summary-grid">
      <div v-if="current.year" class="b4-summary-card">
        <dt>Отчётный год</dt>
        <dd>{{ current.year }}</dd>
      </div>
      <div class="b4-summary-card">
        <dt>Уплачено налогов и взносов{{ current.year ? ` за ${current.year} год` : '' }}</dt>
        <dd>
          <template v-if="props.locked">░░░ руб.</template>
          <AmountValue v-else :value="current.total ?? null" currency="RUB" empty-label="Нет данных" />
        </dd>
      </div>
      <div v-if="taxModes.length" class="b4-summary-card">
        <dt>Налоговые режимы</dt>
        <dd>{{ props.locked ? '░░░░░░░░░░' : taxModes.map(taxModeLabel).join(', ') }}</dd>
      </div>
    </dl>

    <div v-if="byType.length" class="b4-table-wrap" tabindex="0">
      <table class="b4-table">
        <caption class="visually-hidden">Уплаченные налоги по видам платежей</caption>
        <thead>
          <tr>
            <th scope="col">Вид платежа</th>
            <th scope="col">Сумма</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(item, idx) in byType" :key="`${item.type || idx}`">
            <td>{{ item.type || item.name || 'Нет данных' }}</td>
            <td>
              <template v-if="props.locked">░░░ руб.</template>
              <AmountValue v-else :value="item.amount ?? null" currency="RUB" empty-label="Нет данных" />
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <PartyNoDataNote v-else text="Нет данных" reason="Разбивка по видам платежей не передана" />
  </div>

  <div v-else-if="props.kind === 'headcount'" class="ptx">
    <dl class="b4-summary-grid">
      <div v-if="data.year" class="b4-summary-card">
        <dt>Отчётный год</dt>
        <dd>{{ data.year }}</dd>
      </div>
      <div class="b4-summary-card">
        <dt>Среднесписочная численность</dt>
        <dd>
          <template v-if="props.locked"><span class="ptx__mask-text">░░░ сотрудников в ░░░░</span></template>
          <template v-else-if="headcount !== null">{{ formatNumberRu(headcount) }} чел.</template>
          <template v-else>Нет данных</template>
        </dd>
      </div>
      <div v-if="data.avg_salary !== null && data.avg_salary !== undefined" class="b4-summary-card">
        <dt>Средняя заработная плата</dt>
        <dd>
          <template v-if="props.locked"><span class="ptx__mask-text">░░░░░░░ руб в ░░░░ году</span></template>
          <AmountValue v-else :value="data.avg_salary ?? null" currency="RUB" empty-label="Нет данных" />
        </dd>
      </div>
    </dl>
  </div>

  <div v-else class="ptx">
    <dl class="b4-summary-grid">
      <div class="b4-summary-card">
        <dt>Задолженность</dt>
        <dd>
          <template v-if="props.locked"><span class="ptx__mask-text">░░░ руб.</span></template>
          <AmountValue v-else :value="data.amount ?? null" currency="RUB" empty-label="Нет данных" />
        </dd>
      </div>
      <div v-if="debtItems.length" class="b4-summary-card">
        <dt>Записей</dt>
        <dd>{{ debtItems.length }}</dd>
      </div>
    </dl>
    <div v-if="debtItems.length" class="b4-table-wrap" tabindex="0">
      <table class="b4-table">
        <caption class="visually-hidden">Записи о налоговой задолженности</caption>
        <thead>
          <tr>
            <th scope="col">Вид</th>
            <th scope="col">Сумма</th>
            <th scope="col">На дату</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(item, idx) in debtItems" :key="idx">
            <td>{{ item.kind || item.type || 'Задолженность' }}</td>
            <td>
              <template v-if="props.locked">░░░ руб.</template>
              <AmountValue v-else :value="item.amount ?? null" currency="RUB" empty-label="Нет данных" />
            </td>
            <td>{{ formatDateRu(item.as_of || item.date) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-else-if="Number(data.amount) === 0" class="ptx__note">Задолженность по налогам и сборам отсутствует.</p>
    <PartyNoDataNote
      v-else
      text="Нет детализации"
      reason="Записей о задолженности в открытых данных ФНС нет"
    />
  </div>
</template>

<style scoped>
.ptx__mask-text { color: #346df1; font-weight: 300; }
.ptx { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.ptx__note { margin: 0; color: var(--text-mute); font-size: 12px; line-height: 1.55; }
.ptx__years { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px; }
.ptx__year-label { color: #666; font-size: 12px; line-height: 16px; }
.ptx__year-select {
  min-height: 44px;
  padding: 0 10px;
  border: 1px solid var(--line-strong, #ccc);
  border-radius: 4px;
  background: #fff;
  color: #35383b;
  font: inherit;
  font-size: 13px;
}
.ptx__year-select:focus-visible { outline: 2px solid var(--focus-ring, #346df1); outline-offset: 2px; }
.ptx__years-hint { color: #666; font-size: 12px; line-height: 16px; }
</style>
