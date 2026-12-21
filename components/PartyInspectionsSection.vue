<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  type PartySection,
  formatDateRu,
  formatNumberRu,
  paginate,
} from '~/utils/party-report'
import type { SectionExportColumn } from '~/utils/section-export'

const props = defineProps<{ section: PartySection }>()

const data = computed<Record<string, any>>(() => props.section.data || {})
const items = computed<Array<Record<string, any>>>(() =>
  Array.isArray(data.value.items) ? data.value.items : [],
)

const kind = ref('all')
const result = ref('all')
const page = ref(1)
const PAGE_SIZE = 5

watch([kind, result], () => { page.value = 1 })

const kinds = computed(() => {
  const set = new Set<string>()
  for (const item of items.value) if (item.kind) set.add(String(item.kind))
  return Array.from(set)
})

const results = computed(() => {
  const set = new Set<string>()
  for (const item of items.value) if (item.result) set.add(String(item.result))
  return Array.from(set)
})

const filtered = computed(() => items.value.filter((item) => {
  if (kind.value !== 'all' && String(item.kind || '') !== kind.value) return false
  if (result.value !== 'all' && String(item.result || '') !== result.value) return false
  return true
}))

const paged = computed(() => paginate(filtered.value, page.value, PAGE_SIZE))

function kindLabel(k: string): string {
  const lower = k.toLowerCase()
  if (lower.includes('внеплан')) return 'Внеплановая'
  if (lower.includes('план')) return 'Плановая'
  if (lower.includes('профилакт')) return 'Профилактическая'
  return k
}

const exportColumns: SectionExportColumn[] = [
  { label: 'Орган', get: item => item.agency || 'Нет данных' },
  { label: 'Вид', get: item => kindLabel(String(item.kind || 'Нет данных')) },
  { label: 'Дата', get: item => formatDateRu(item.date) },
  { label: 'Результат', get: item => item.result || 'Нет данных' },
]
const exportRows = computed(() => filtered.value)
</script>

<template>
  <div class="pis">
    <dl class="b4-summary-grid">
      <div class="b4-summary-card">
        <dt>Проверок всего</dt>
        <dd>{{ formatNumberRu(Number(data.total ?? items.length)) }}</dd>
      </div>
      <div class="b4-summary-card">
        <dt>Плановых</dt>
        <dd>{{ formatNumberRu(Number(data.planned ?? 0)) }}</dd>
      </div>
      <div class="b4-summary-card">
        <dt>Внеплановых</dt>
        <dd>{{ formatNumberRu(Number(data.unplanned ?? 0)) }}</dd>
      </div>
      <div class="b4-summary-card">
        <dt>С нарушениями</dt>
        <dd>{{ formatNumberRu(Number(data.violations ?? 0)) }}</dd>
      </div>
    </dl>

    <template v-if="items.length">
      <div class="b4-filters">
        <label v-if="kinds.length > 1" class="b4-filter">
          <span class="b4-filter__label">Вид проверки</span>
          <select v-model="kind" class="b4-select">
            <option value="all">Все виды</option>
            <option v-for="k in kinds" :key="k" :value="k">{{ kindLabel(k) }}</option>
          </select>
        </label>
        <label v-if="results.length > 1" class="b4-filter">
          <span class="b4-filter__label">Результат</span>
          <select v-model="result" class="b4-select">
            <option value="all">Все результаты</option>
            <option v-for="r in results" :key="r" :value="r">{{ r }}</option>
          </select>
        </label>
      </div>

      <div class="pis__toolbar">
        <p class="pis__found" role="status" aria-live="polite">
          Найдено проверок: {{ formatNumberRu(filtered.length) }}
        </p>
        <SectionExportButton
          section-id="inspections"
          title="Проверки"
          :columns="exportColumns"
          :rows="exportRows"
        />
      </div>

      <div v-if="paged.length" class="b4-table-wrap" tabindex="0">
        <table class="b4-table">
          <caption class="visually-hidden">Проверки компании из ЕРП и ЕРКНМ</caption>
          <thead>
            <tr>
              <th scope="col">Орган</th>
              <th scope="col">Вид</th>
              <th scope="col">Дата</th>
              <th scope="col">Результат</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(item, idx) in paged" :key="`${item.date || idx}-${idx}`">
              <td>
                <a
                  v-if="item.url"
                  :href="item.url"
                  target="_blank"
                  rel="noopener noreferrer"
                >{{ item.agency || 'Проверка' }}<span class="visually-hidden"> — открыть в ЕРП</span></a>
                <strong v-else>{{ item.agency || 'Нет данных' }}</strong>
              </td>
              <td>{{ kindLabel(String(item.kind || 'Нет данных')) }}</td>
              <td>{{ formatDateRu(item.date) }}</td>
              <td>{{ item.result || 'Нет данных' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <PartyNoDataNote v-else text="Нет проверок" reason="По выбранным фильтрам проверок не найдено" />

      <PartyPager
        v-model:page="page"
        :page-size="PAGE_SIZE"
        :total="filtered.length"
        label="Пагинация проверок"
      />
    </template>
    <PartyNoDataNote v-else text="Проверок не найдено" reason="В ЕРП/ЕРКНМ проверки в отношении компании не найдены" />
  </div>
</template>

<style scoped>
.pis { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.pis__toolbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px; }
.pis__found { margin: 0; color: var(--text-mute); font-family: var(--font-mono); font-size: 10.5px; font-variant-numeric: tabular-nums; }
</style>
