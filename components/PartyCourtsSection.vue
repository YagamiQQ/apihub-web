<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  type PartySection,
  courtRoleLabel,
  formatDateRu,
  formatNumberRu,
  formatRubString,
  paginate,
} from '~/utils/party-report'
import type { SectionExportColumn } from '~/utils/section-export'

const props = defineProps<{ section: PartySection }>()

const data = computed<Record<string, any>>(() => props.section.data || {})
const summary = computed<Record<string, any>>(() => data.value.summary || {})
const items = computed<Array<Record<string, any>>>(() =>
  Array.isArray(data.value.items) ? data.value.items : [],
)

const role = ref<'all' | 'defendant' | 'plaintiff' | 'other'>('all')
const page = ref(1)
const PAGE_SIZE = 5

watch(role, () => { page.value = 1 })

const filtered = computed(() => {
  if (role.value === 'all') return items.value
  return items.value.filter(item => String(item.role || '').toLowerCase() === role.value)
})

const paged = computed(() => paginate(filtered.value, page.value, PAGE_SIZE))

function setRole(next: string) {
  role.value = next as 'all' | 'defendant' | 'plaintiff' | 'other'
}

const exportColumns: SectionExportColumn[] = [
  { label: 'Номер дела', get: item => item.case_no || 'Нет номера' },
  { label: 'Роль', get: item => courtRoleLabel(item.role) },
  { label: 'Сумма', get: item => formatRubString(item.amount) },
  { label: 'Дата', get: item => formatDateRu(item.date) },
  { label: 'Статус', get: item => item.status || 'Нет данных' },
  { label: 'Результат', get: item => item.result || 'Нет данных' },
]
const exportRows = computed(() => filtered.value)

function plural(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10
  const mod100 = n % 100
  if (mod10 === 1 && mod100 !== 11) return one
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few
  return many
}
</script>

<template>
  <div class="pcs">
    <dl class="b4-summary-grid">
      <div class="b4-summary-card">
        <dt>Дел всего</dt>
        <dd>{{ formatNumberRu(Number(summary.total ?? 0)) }}</dd>
      </div>
      <div class="b4-summary-card">
        <dt>Ответчик</dt>
        <dd>{{ formatNumberRu(Number(summary.as_defendant ?? 0)) }}</dd>
      </div>
      <div class="b4-summary-card">
        <dt>Истец</dt>
        <dd>{{ formatNumberRu(Number(summary.as_plaintiff ?? 0)) }}</dd>
      </div>
      <div class="b4-summary-card">
        <dt>Иные роли</dt>
        <dd>{{ formatNumberRu(Number(summary.as_other ?? 0)) }}</dd>
      </div>
      <div class="b4-summary-card">
        <dt>Сумма исков</dt>
        <dd><AmountValue :value="summary.total_amount ?? null" currency="RUB" empty-label="Нет данных" /></dd>
      </div>
    </dl>

    <template v-if="items.length">
      <div class="b4-chip-row" role="group" aria-label="Фильтр арбитражных дел по роли">
        <button
          v-for="r in ['all', 'defendant', 'plaintiff', 'other']"
          :key="r"
          type="button"
          class="b4-chip"
          :aria-pressed="role === r"
          @click="setRole(r)"
        >
          {{ courtRoleLabel(r) }}
        </button>
      </div>

      <div class="pcs__toolbar">
        <p class="pcs__found" role="status" aria-live="polite">
          Найдено: {{ formatNumberRu(filtered.length) }} {{ plural(filtered.length, 'дело', 'дела', 'дел') }}
        </p>
        <SectionExportButton
          section-id="courts"
          title="Арбитражные дела"
          :columns="exportColumns"
          :rows="exportRows"
        />
      </div>

      <div v-if="paged.length" class="b4-table-wrap" tabindex="0">
        <table class="b4-table">
          <caption class="visually-hidden">Арбитражные дела с фильтром по роли</caption>
          <thead>
            <tr>
              <th scope="col">Номер дела</th>
              <th scope="col">Роль</th>
              <th scope="col">Сумма</th>
              <th scope="col">Дата</th>
              <th scope="col">Статус</th>
              <th scope="col">Результат</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(item, idx) in paged" :key="`${item.case_no || idx}-${idx}`">
              <td>
                <a
                  v-if="item.url"
                  :href="item.url"
                  target="_blank"
                  rel="noopener noreferrer"
                >{{ item.case_no || 'Дело' }}<span class="visually-hidden"> — открыть в КАД.Арбитр</span></a>
                <strong v-else>{{ item.case_no || 'Нет номера' }}</strong>
              </td>
              <td>{{ courtRoleLabel(item.role) }}</td>
              <td><AmountValue :value="item.amount ?? null" currency="RUB" empty-label="Нет данных" /></td>
              <td>{{ formatDateRu(item.date) }}</td>
              <td>{{ item.status || 'Нет данных' }}</td>
              <td>{{ item.result || 'Нет данных' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <PartyNoDataNote v-else text="Нет дел" reason="По выбранной роли арбитражных дел не найдено" />

      <PartyPager
        v-model:page="page"
        :page-size="PAGE_SIZE"
        :total="filtered.length"
        label="Пагинация арбитражных дел"
      />
    </template>
    <PartyNoDataNote v-else text="Арбитражных дел не найдено" reason="В КАД.Арбитр дела с участием компании не найдены" />
  </div>
</template>

<style scoped>
.pcs { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.pcs__toolbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px; }
.pcs__found { margin: 0; color: var(--text-mute); font-family: var(--font-mono); font-size: 10.5px; font-variant-numeric: tabular-nums; }
</style>
