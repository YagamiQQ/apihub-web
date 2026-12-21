<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  type PartyDictionaries,
  type PartySection,
  dictionaryLabel,
  formatDateRu,
  formatNumberRu,
  paginate,
} from '~/utils/party-report'
import type { SectionExportColumn } from '~/utils/section-export'

const props = defineProps<{
  kind: string
  section: PartySection
  dictionaries?: PartyDictionaries
}>()

const data = computed<Record<string, any>>(() => props.section.data || {})

const bank = computed<Record<string, any>>(() => data.value.bank || {})
const bankName = computed(() => {
  const bankValue = bank.value
  if (!bankValue) return ''
  return bankValue.name
    || dictionaryLabel(props.dictionaries, 'bik', bankValue.bik)
    || ''
})

const licenses = computed<Array<Record<string, any>>>(() =>
  Array.isArray(data.value.items) ? data.value.items : [],
)
const status = ref('all')
const statuses = computed(() => {
  const set = new Set<string>()
  for (const item of licenses.value) if (item.status) set.add(String(item.status))
  return Array.from(set)
})
const filtered = computed(() => status.value === 'all'
  ? licenses.value
  : licenses.value.filter(item => String(item.status || '') === status.value))
const page = ref(1)
const PAGE_SIZE = 5
watch(status, () => { page.value = 1 })
const paged = computed(() => paginate(filtered.value, page.value, PAGE_SIZE))

const exportColumns: SectionExportColumn[] = [
  { label: 'Номер', get: item => item.number || 'Нет номера' },
  { label: 'Ведомство', get: item => item.authority || item.agency || 'Нет данных' },
  { label: 'Деятельность', get: item => item.activity || item.type || 'Нет данных' },
  { label: 'Действует с', get: item => formatDateRu(item.valid_from) },
  { label: 'Действует до', get: item => formatDateRu(item.valid_to) },
  { label: 'Статус', get: item => item.status || 'Нет данных' },
]
const exportRows = computed(() => filtered.value)
</script>

<template>
  <div v-if="props.kind === 'cbr'" class="pcl">
    <dl class="b4-summary-grid">
      <div class="b4-summary-card">
        <dt>Банк обслуживания</dt>
        <dd>
          <template v-if="bankName">
            {{ bankName }}
            <span v-if="bank.bik" class="pcl__sub">БИК {{ bank.bik }}</span>
          </template>
          <template v-else>Нет данных</template>
        </dd>
      </div>
      <div class="b4-summary-card">
        <dt>Warning-list ЦБ РФ</dt>
        <dd>
          <StatusBadge
            :label="data.warning_list ? 'Обнаружено в warning-list' : 'Не обнаружено'"
            :tone="data.warning_list ? 'bad' : 'ok'"
          />
        </dd>
      </div>
    </dl>
    <p class="pcl__note">
      Сведения ЦБ РФ: справочник БИК, банки и лицензии, перечень признаков нелегальной деятельности (warning-list).
    </p>
  </div>

  <div v-else class="pcl">
    <template v-if="licenses.length">
      <div v-if="statuses.length > 1" class="b4-filters">
        <label class="b4-filter">
          <span class="b4-filter__label">Статус лицензии</span>
          <select v-model="status" class="b4-select">
            <option value="all">Все статусы</option>
            <option v-for="s in statuses" :key="s" :value="s">{{ s }}</option>
          </select>
        </label>
      </div>
      <div class="pcl__toolbar">
        <p class="pcl__found" role="status" aria-live="polite">Лицензий: {{ formatNumberRu(filtered.length) }}</p>
        <SectionExportButton
          section-id="licenses"
          title="Лицензии"
          :columns="exportColumns"
          :rows="exportRows"
        />
      </div>

      <div v-if="paged.length" class="b4-table-wrap" tabindex="0">
        <table class="b4-table">
          <caption class="visually-hidden">Лицензии компании с ведомством, сроком и статусом</caption>
          <thead>
            <tr>
              <th scope="col">Номер</th>
              <th scope="col">Ведомство</th>
              <th scope="col">Деятельность</th>
              <th scope="col">Действует с</th>
              <th scope="col">Действует до</th>
              <th scope="col">Статус</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(item, idx) in paged" :key="`${item.number || idx}-${idx}`">
              <td>
                <a
                  v-if="item.url"
                  :href="item.url"
                  target="_blank"
                  rel="noopener noreferrer"
                >{{ item.number || 'Лицензия' }}<span class="visually-hidden"> — открыть в реестре лицензий</span></a>
                <strong v-else>{{ item.number || 'Нет номера' }}</strong>
              </td>
              <td>{{ item.authority || item.agency || 'Нет данных' }}</td>
              <td>{{ item.activity || item.type || 'Нет данных' }}</td>
              <td>{{ formatDateRu(item.valid_from) }}</td>
              <td>{{ formatDateRu(item.valid_to) }}</td>
              <td>{{ item.status || 'Нет данных' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <PartyNoDataNote v-else text="Нет лицензий" reason="По выбранному статусу лицензии не найдены" />

      <PartyPager
        v-model:page="page"
        :page-size="PAGE_SIZE"
        :total="filtered.length"
        label="Пагинация лицензий"
      />
    </template>
    <PartyNoDataNote v-else text="Лицензий не найдено" reason="Действующие и архивные лицензии в реестрах не найдены" />
  </div>
</template>

<style scoped>
.pcl { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.pcl__sub { display: block; color: var(--text-mute); font-family: var(--font-mono); font-size: 10.5px; font-weight: 400; font-variant-numeric: tabular-nums; }
.pcl__note, .pcl__found { margin: 0; color: var(--text-mute); font-size: 12px; line-height: 1.55; }
.pcl__toolbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px; }
.pcl__found { font-family: var(--font-mono); font-size: 10.5px; font-variant-numeric: tabular-nums; }
</style>
