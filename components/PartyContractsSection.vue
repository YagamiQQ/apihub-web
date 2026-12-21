<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  type PartySection,
  contractRoleLabel,
  formatDateRu,
  formatNumberRu,
  formatRubString,
  paginate,
} from '~/utils/party-report'
import type { SectionExportColumn } from '~/utils/section-export'

const props = defineProps<{ section: PartySection }>()

const data = computed<Record<string, any>>(() => props.section.data || {})
const items = computed<Array<Record<string, any>>>(() =>
  Array.isArray(data.value.items) ? data.value.items : [],
)

const role = ref<'all' | 'supplier' | 'customer'>('all')
const page = ref(1)
const PAGE_SIZE = 5
watch(role, () => { page.value = 1 })

const filtered = computed(() => {
  if (role.value === 'all') return items.value
  return items.value.filter(item => String(item.role || '').toLowerCase() === role.value)
})
const paged = computed(() => paginate(filtered.value, page.value, PAGE_SIZE))

function counterparty(item: Record<string, any>): string {
  const value = item.customer || item.supplier || item.counterparty || item.organization
  return value ? String(value) : 'Нет данных'
}

const exportColumns: SectionExportColumn[] = [
  { label: 'Реестровый номер', get: item => item.reg_number || item.number || 'Нет номера' },
  { label: 'Роль', get: item => contractRoleLabel(item.role) },
  { label: 'Контрагент', get: item => counterparty(item) },
  { label: 'Сумма', get: item => formatRubString(item.amount) },
  { label: 'Дата', get: item => formatDateRu(item.date) },
]
const exportRows = computed(() => filtered.value)
</script>

<template>
  <div class="pct">
    <dl class="b4-summary-grid">
      <div class="b4-summary-card">
        <dt>Контрактов</dt>
        <dd>{{ formatNumberRu(Number(data.total ?? 0)) }}</dd>
      </div>
      <div class="b4-summary-card">
        <dt>Сумма</dt>
        <dd><AmountValue :value="data.amount ?? null" currency="RUB" empty-label="Нет данных" /></dd>
      </div>
      <div class="b4-summary-card">
        <dt>Как поставщик</dt>
        <dd>
          {{ formatNumberRu(Number(data.as_supplier_count ?? 0)) }}
          <span class="pct__sub">на <AmountValue :value="data.as_supplier_amount ?? null" currency="RUB" empty-label="сумма не указана" /></span>
        </dd>
      </div>
      <div class="b4-summary-card">
        <dt>Как заказчик</dt>
        <dd>
          {{ formatNumberRu(Number(data.as_customer_count ?? 0)) }}
          <span class="pct__sub">на <AmountValue :value="data.as_customer_amount ?? null" currency="RUB" empty-label="сумма не указана" /></span>
        </dd>
      </div>
    </dl>

    <template v-if="items.length">
      <div class="b4-chip-row" role="group" aria-label="Фильтр контрактов по роли">
        <button type="button" class="b4-chip" :aria-pressed="role === 'all'" @click="role = 'all'">Все роли</button>
        <button type="button" class="b4-chip" :aria-pressed="role === 'supplier'" @click="role = 'supplier'">Поставщик</button>
        <button type="button" class="b4-chip" :aria-pressed="role === 'customer'" @click="role = 'customer'">Заказчик</button>
      </div>
      <div class="pct__toolbar">
        <p class="pct__found" role="status" aria-live="polite">Найдено контрактов: {{ formatNumberRu(filtered.length) }}</p>
        <SectionExportButton
          section-id="contracts"
          title="Госзакупки"
          :columns="exportColumns"
          :rows="exportRows"
        />
      </div>

      <div v-if="paged.length" class="b4-table-wrap" tabindex="0">
        <table class="b4-table">
          <caption class="visually-hidden">Государственные и муниципальные контракты из ЕИС</caption>
          <thead>
            <tr>
              <th scope="col">Реестровый номер</th>
              <th scope="col">Роль</th>
              <th scope="col">Контрагент</th>
              <th scope="col">Сумма</th>
              <th scope="col">Дата</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(item, idx) in paged" :key="`${item.reg_number || idx}-${idx}`">
              <td>
                <a
                  v-if="item.url"
                  :href="item.url"
                  target="_blank"
                  rel="noopener noreferrer"
                >{{ item.reg_number || 'Контракт' }}<span class="visually-hidden"> — открыть в ЕИС</span></a>
                <strong v-else>{{ item.reg_number || item.number || 'Нет номера' }}</strong>
              </td>
              <td>{{ contractRoleLabel(item.role) }}</td>
              <td>{{ counterparty(item) }}</td>
              <td><AmountValue :value="item.amount ?? null" currency="RUB" empty-label="Нет данных" /></td>
              <td>{{ formatDateRu(item.date) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <PartyNoDataNote v-else text="Нет контрактов" reason="По выбранной роли контракты не найдены" />

      <PartyPager
        v-model:page="page"
        :page-size="PAGE_SIZE"
        :total="filtered.length"
        label="Пагинация контрактов"
      />
    </template>
    <PartyNoDataNote v-else text="Контрактов не найдено" reason="В ЕИС контракты с участием компании не найдены" />
  </div>
</template>

<style scoped>
.pct { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.pct__sub { display: block; color: var(--text-mute); font-size: var(--text-xs); font-weight: 400; }
.pct__toolbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px; }
.pct__found { margin: 0; color: var(--text-mute); font-family: var(--font-mono); font-size: 10.5px; font-variant-numeric: tabular-nums; }
</style>
