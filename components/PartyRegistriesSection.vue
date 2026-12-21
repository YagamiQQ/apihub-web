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

function registryOf(item: Record<string, any>): string {
  return String(item.registry || item.registry_name || item.source || item.authority || item.kind || 'Реестр')
}
function titleOf(item: Record<string, any>): string {
  return String(item.name || item.title || item.subject || item.activity || 'Запись')
}
function numberText(item: Record<string, any>): string {
  return String(item.number || item.reg_number || item.license_number || item.id || '—')
}

const registry = ref('all')
const status = ref('all')
const page = ref(1)
const PAGE_SIZE = 5
watch([registry, status], () => { page.value = 1 })

const registries = computed(() => Array.from(new Set(items.value.map(registryOf))))
const statuses = computed(() => {
  const set = new Set<string>()
  for (const item of items.value) if (item.status) set.add(String(item.status))
  return Array.from(set)
})

const filtered = computed(() => items.value.filter((item) => {
  if (registry.value !== 'all' && registryOf(item) !== registry.value) return false
  if (status.value !== 'all' && String(item.status || '') !== status.value) return false
  return true
}))
const paged = computed(() => paginate(filtered.value, page.value, PAGE_SIZE))

const exportColumns: SectionExportColumn[] = [
  { label: 'Реестр', get: item => registryOf(item) },
  { label: 'Запись', get: item => titleOf(item) },
  { label: 'Номер', get: item => numberText(item) },
  { label: 'Дата', get: item => formatDateRu(item.date || item.valid_from || item.included_date) },
  { label: 'Статус', get: item => item.status || 'Нет данных' },
]
const exportRows = computed(() => filtered.value)
</script>

<template>
  <div class="prg">
    <template v-if="items.length">
      <div class="b4-filters">
        <label v-if="registries.length > 1" class="b4-filter">
          <span class="b4-filter__label">Реестр</span>
          <select v-model="registry" class="b4-select">
            <option value="all">Все реестры</option>
            <option v-for="r in registries" :key="r" :value="r">{{ r }}</option>
          </select>
        </label>
        <label v-if="statuses.length > 1" class="b4-filter">
          <span class="b4-filter__label">Статус</span>
          <select v-model="status" class="b4-select">
            <option value="all">Все статусы</option>
            <option v-for="s in statuses" :key="s" :value="s">{{ s }}</option>
          </select>
        </label>
      </div>
      <div class="prg__toolbar">
        <p class="prg__found" role="status" aria-live="polite">Записей: {{ formatNumberRu(filtered.length) }}</p>
        <SectionExportButton
          section-id="registries"
          title="Реестры"
          :columns="exportColumns"
          :rows="exportRows"
        />
      </div>

      <div v-if="paged.length" class="b4-table-wrap" tabindex="0">
        <table class="b4-table">
          <caption class="visually-hidden">Записи в прочих официальных реестрах</caption>
          <thead>
            <tr>
              <th scope="col">Реестр</th>
              <th scope="col">Запись</th>
              <th scope="col">Номер</th>
              <th scope="col">Дата</th>
              <th scope="col">Статус</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(item, idx) in paged" :key="`${numberText(item)}-${idx}`">
              <td>{{ registryOf(item) }}</td>
              <td>
                <a
                  v-if="item.url"
                  :href="item.url"
                  target="_blank"
                  rel="noopener noreferrer"
                >{{ titleOf(item) }}<span class="visually-hidden"> — открыть в реестре</span></a>
                <strong v-else>{{ titleOf(item) }}</strong>
              </td>
              <td>{{ numberText(item) }}</td>
              <td>{{ formatDateRu(item.date || item.valid_from || item.included_date) }}</td>
              <td>{{ item.status || 'Нет данных' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <PartyNoDataNote v-else text="Нет записей" reason="По выбранным фильтрам записей в реестрах не найдено" />

      <PartyPager
        v-model:page="page"
        :page-size="PAGE_SIZE"
        :total="filtered.length"
        label="Пагинация прочих реестров"
      />
    </template>
    <PartyNoDataNote v-else text="Записей в прочих реестрах не найдено" reason="Организация не найдена в подключённых официальных реестрах" />
  </div>
</template>

<style scoped>
.prg { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.prg__toolbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px; }
.prg__found { margin: 0; color: var(--text-mute); font-family: var(--font-mono); font-size: 10.5px; font-variant-numeric: tabular-nums; }
</style>
