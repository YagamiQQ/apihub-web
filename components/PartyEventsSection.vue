<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  type PartySection,
  formatDateRu,
  formatNumberRu,
  paginate,
  sourceLabel,
} from '~/utils/party-report'
import type { SectionExportColumn } from '~/utils/section-export'

const props = defineProps<{ section: PartySection }>()

const data = computed<Record<string, any>>(() => props.section.data || {})
const items = computed<Array<Record<string, any>>>(() =>
  Array.isArray(data.value.items) ? data.value.items : [],
)

function typeOf(item: Record<string, any>): string {
  return String(item.type || item.kind || item.event_type || 'Событие')
}
function textOf(item: Record<string, any>): string {
  return String(item.title || item.event || item.description || item.message || 'Событие')
}
function dateOf(item: Record<string, any>): string {
  return String(item.date || item.event_date || item.created_at || '')
}
function yearOf(item: Record<string, any>): string {
  const d = dateOf(item)
  return /^\d{4}/.test(d) ? d.slice(0, 4) : ''
}

const type = ref('all')
const year = ref('all')
const page = ref(1)
const PAGE_SIZE = 5
watch([type, year], () => { page.value = 1 })

const types = computed(() => Array.from(new Set(items.value.map(typeOf))))
const years = computed(() => Array.from(new Set(items.value.map(yearOf).filter(Boolean))).sort().reverse())

const filtered = computed(() => {
  const list = items.value.filter((item) => {
    if (type.value !== 'all' && typeOf(item) !== type.value) return false
    if (year.value !== 'all' && yearOf(item) !== year.value) return false
    return true
  })
  return [...list].sort((a, b) => dateOf(b).localeCompare(dateOf(a)))
})
const paged = computed(() => paginate(filtered.value, page.value, PAGE_SIZE))

const exportColumns: SectionExportColumn[] = [
  { label: 'Дата', get: item => formatDateRu(dateOf(item)) },
  { label: 'Тип', get: item => typeOf(item) },
  { label: 'Событие', get: item => textOf(item) },
  { label: 'Источник', get: item => (item.source ? sourceLabel(item.source) : '—') },
]
const exportRows = computed(() => filtered.value)
</script>

<template>
  <div class="pev">
    <template v-if="items.length">
      <div class="b4-filters">
        <label v-if="types.length > 1" class="b4-filter">
          <span class="b4-filter__label">Тип события</span>
          <select v-model="type" class="b4-select">
            <option value="all">Все типы</option>
            <option v-for="t in types" :key="t" :value="t">{{ t }}</option>
          </select>
        </label>
        <label v-if="years.length > 1" class="b4-filter">
          <span class="b4-filter__label">Год</span>
          <select v-model="year" class="b4-select">
            <option value="all">Все годы</option>
            <option v-for="y in years" :key="y" :value="y">{{ y }}</option>
          </select>
        </label>
      </div>
      <div class="pev__toolbar">
        <p class="pev__found" role="status" aria-live="polite">Событий: {{ formatNumberRu(filtered.length) }}</p>
        <SectionExportButton
          section-id="events"
          title="История событий"
          :columns="exportColumns"
          :rows="exportRows"
        />
      </div>

      <div v-if="paged.length" class="b4-table-wrap" tabindex="0">
        <table class="b4-table">
          <caption class="visually-hidden">История событий компании</caption>
          <thead>
            <tr>
              <th scope="col">Дата</th>
              <th scope="col">Тип</th>
              <th scope="col">Событие</th>
              <th scope="col">Источник</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(item, idx) in paged" :key="`${dateOf(item)}-${idx}`">
              <td>{{ formatDateRu(dateOf(item)) }}</td>
              <td>{{ typeOf(item) }}</td>
              <td>
                <a
                  v-if="item.url"
                  :href="item.url"
                  target="_blank"
                  rel="noopener noreferrer"
                >{{ textOf(item) }}</a>
                <strong v-else>{{ textOf(item) }}</strong>
              </td>
              <td>{{ item.source ? sourceLabel(item.source) : '—' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <PartyNoDataNote v-else text="Нет событий" reason="По выбранным фильтрам событий не найдено" />

      <PartyPager
        v-model:page="page"
        :page-size="PAGE_SIZE"
        :total="filtered.length"
        label="Пагинация истории событий"
      />
    </template>
    <PartyNoDataNote v-else text="Событий не найдено" reason="В подключённых источниках события по компании отсутствуют" />
  </div>
</template>

<style scoped>
.pev { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.pev__toolbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px; }
.pev__found { margin: 0; color: var(--text-mute); font-family: var(--font-mono); font-size: 10.5px; font-variant-numeric: tabular-nums; }
</style>
