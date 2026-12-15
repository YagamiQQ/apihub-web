<script setup lang="ts">
import { computed } from 'vue'
import {
  type PartySection,
  formatDateRu,
  formatNumberRu,
  taxModeLabel,
} from '~/utils/party-report'

const props = defineProps<{
  kind: string
  section: PartySection
}>()

const data = computed<Record<string, any>>(() => props.section.data || {})

const byType = computed<Array<Record<string, any>>>(() =>
  Array.isArray(data.value.by_type) ? data.value.by_type : [],
)

const debtItems = computed<Array<Record<string, any>>>(() =>
  Array.isArray(data.value.items) ? data.value.items : [],
)

const taxModes = computed<string[]>(() =>
  Array.isArray(data.value.tax_modes) ? data.value.tax_modes.map((m: any) => String(m)) : [],
)

const headcount = computed(() => {
  const count = data.value.count
  if (count === null || count === undefined || count === '') return null
  const n = Number(count)
  return Number.isFinite(n) ? n : null
})
</script>

<template>
  <div v-if="props.kind === 'taxes'" class="ptx">
    <dl class="b4-summary-grid">
      <div v-if="data.year" class="b4-summary-card">
        <dt>Отчётный год</dt>
        <dd>{{ data.year }}</dd>
      </div>
      <div class="b4-summary-card">
        <dt>Начислено налогов</dt>
        <dd><AmountValue :value="data.total ?? null" currency="RUB" empty-label="Нет данных" /></dd>
      </div>
      <div v-if="taxModes.length" class="b4-summary-card">
        <dt>Налоговые режимы</dt>
        <dd>{{ taxModes.map(taxModeLabel).join(', ') }}</dd>
      </div>
    </dl>

    <div v-if="byType.length" class="b4-table-wrap" tabindex="0">
      <table class="b4-table">
        <caption class="visually-hidden">Начисленные налоги по видам платежей</caption>
        <thead>
          <tr>
            <th scope="col">Вид платежа</th>
            <th scope="col">Сумма</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(item, idx) in byType" :key="`${item.type || idx}`">
            <td>{{ item.type || item.name || 'Нет данных' }}</td>
            <td><AmountValue :value="item.amount ?? null" currency="RUB" empty-label="Нет данных" /></td>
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
          <template v-if="headcount !== null">{{ formatNumberRu(headcount) }} чел.</template>
          <template v-else>Нет данных</template>
        </dd>
      </div>
      <div class="b4-summary-card">
        <dt>Средняя заработная плата</dt>
        <dd><AmountValue :value="data.avg_salary ?? null" currency="RUB" empty-label="Нет данных" /></dd>
      </div>
    </dl>
    <p class="ptx__note">Численность и средняя заработная плата показаны раздельно за {{ data.year || 'отчётный год' }} год.</p>
  </div>

  <div v-else class="ptx">
    <dl class="b4-summary-grid">
      <div class="b4-summary-card">
        <dt>Задолженность</dt>
        <dd><AmountValue :value="data.amount ?? null" currency="RUB" empty-label="Нет данных" /></dd>
      </div>
      <div class="b4-summary-card">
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
            <td><AmountValue :value="item.amount ?? null" currency="RUB" empty-label="Нет данных" /></td>
            <td>{{ formatDateRu(item.as_of || item.date) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <PartyNoDataNote
      v-else
      :text="Number(data.amount) === 0 ? 'Задолженность отсутствует' : 'Нет детализации'"
      reason="Записей о задолженности в открытых данных ФНС нет"
    />
  </div>
</template>

<style scoped>
.ptx {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}

.ptx__note {
  margin: 0;
  color: var(--text-mute);
  font-size: var(--text-xs);
  line-height: 1.5;
}
</style>
