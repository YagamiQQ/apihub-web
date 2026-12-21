<script setup lang="ts">
import { computed } from 'vue'
import {
  type PartyCheck,
  type PartySection,
  getMaskedFields,
  getPublicFields,
  getSection,
  noDataReason,
  sectionState,
  stateBadgeLabel,
  stateTone,
} from '~/utils/party-report'
import type { SectionExportColumn } from '~/utils/section-export'

const props = defineProps<{
  id: string
  title: string
  sectionKeys: string[]
  report: PartyCheck
  icon?: string
  noDataText?: string
  noDataReasonText?: string
}>()

const sectionKey = computed(() => {
  for (const key of props.sectionKeys) {
    const section = getSection(props.report, key)
    if (section && sectionState(key, section) !== 'no-data') return key
  }
  for (const key of props.sectionKeys) {
    const section = getSection(props.report, key)
    if (section) return key
  }
  return props.sectionKeys[0] || props.id
})

const section = computed<PartySection | null>(() => {
  for (const key of props.sectionKeys) {
    const found = getSection(props.report, key)
    if (found) return found
  }
  return null
})

const state = computed(() => sectionState(sectionKey.value, section.value))
const maskedFields = computed(() => getMaskedFields(section.value))
const publicFields = computed(() => getPublicFields(section.value))

const data = computed<Record<string, any> | null>(() => {
  const value = section.value?.data
  if (!value || typeof value !== 'object') return null
  return value as Record<string, any>
})

const listKeys = ['items', 'records', 'matches', 'events', 'entries', 'results', 'messages', 'rows', 'trademarks']

const items = computed<Array<Record<string, any>>>(() => {
  const d = data.value
  if (!d) return []
  for (const key of listKeys) {
    if (Array.isArray(d[key])) return d[key].filter((v: any) => v && typeof v === 'object')
  }
  return []
})

const scalars = computed<Array<{ label: string; value: string }>>(() => {
  const d = data.value
  if (!d) return []
  const LABELS: Record<string, string> = {
    count: 'Количество',
    total: 'Всего',
    total_amount: 'Общая сумма',
    amount: 'Сумма',
    in_rnp: 'В РНП',
    has_bankruptcy: 'Банкротство',
    source: 'Источник',
    updated_at: 'Обновлено',
    error: 'Ошибка источника',
  }
  const out: Array<{ label: string; value: string }> = []
  for (const [key, value] of Object.entries(d)) {
    if (value === null || value === undefined || value === '' || typeof value === 'object') continue
    if (key === 'available' || key === 'locked') continue
    const label = LABELS[key] || key
    const text = typeof value === 'boolean' ? (value ? 'Да' : 'Нет') : String(value)
    out.push({ label, value: text })
  }
  return out.slice(0, 8)
})

const columns = computed<string[]>(() => {
  const sample = items.value.slice(0, 5)
  const keys: string[] = []
  for (const item of sample) {
    for (const key of Object.keys(item)) {
      if (typeof item[key] === 'object' && item[key] !== null) continue
      if (!keys.includes(key)) keys.push(key)
      if (keys.length >= 6) break
    }
    if (keys.length >= 6) break
  }
  return keys
})

function cellText(item: Record<string, any>, key: string): string {
  const value = item[key]
  if (value === null || value === undefined || value === '') return '—'
  if (typeof value === 'boolean') return value ? 'Да' : 'Нет'
  if (Array.isArray(value)) return value.join(', ')
  return String(value)
}

function cellUrl(item: Record<string, any>): string {
  const url = item.url || item.link || item.source_url
  return typeof url === 'string' ? url : ''
}

function columnLabel(key: string): string {
  const LABELS: Record<string, string> = {
    number: 'Номер',
    reg_number: 'Реестровый номер',
    name: 'Наименование',
    title: 'Название',
    status: 'Статус',
    date: 'Дата',
    valid_from: 'Действует с',
    valid_to: 'Действует до',
    authority: 'Ведомство',
    kind: 'Вид',
    type: 'Тип',
    description: 'Описание',
    subject: 'Предмет',
    amount: 'Сумма',
    url: 'Ссылка',
  }
  return LABELS[key] || key
}

function displayValue(value: unknown): string {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)) {
    const date = new Date(value)
    if (!Number.isNaN(date.getTime())) {
      return new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(date)
    }
  }
  return String(value)
}

const exportColumns = computed<SectionExportColumn[]>(() =>
  columns.value.map(key => ({ label: columnLabel(key), get: (item: Record<string, any>) => cellText(item, key) })),
)

const reasonText = computed(() => {
  if (section.value?.error) return section.value.error
  return props.noDataReasonText || noDataReason(sectionKey.value, section.value)
})
</script>

<template>
  <section
    :id="props.id"
    class="pss"
    tabindex="-1"
    :aria-labelledby="`${props.id}-title`"
  >
    <header class="pss__head">
      <h2 :id="`${props.id}-title`" class="pss__title">
        <UIcon :name="props.icon || 'i-lucide-file-text'" class="pss__icon" aria-hidden="true" />
        {{ props.title }}
      </h2>
      <StatusBadge :label="stateBadgeLabel(state)" :tone="stateTone(state)" />
    </header>

    <template v-if="state === 'pro'">
      <PartyMaskedFields
        v-if="maskedFields.length"
        :fields="maskedFields"
        :public-fields="publicFields"
        :section-title="props.title"
        :preview="section?.preview"
      />
      <PartyPaywallCard
        v-else
        :title="props.title"
        :preview="section?.preview || 'Раздел доступен в тарифе PRO.'"
        upgrade-url="/pricing"
        variant="table"
        compact
      />
    </template>

    <template v-else-if="state === 'unavailable'">
      <PartyNoDataNote text="Источник недоступен" :reason="reasonText || 'повторите проверку позже'" />
    </template>

    <template v-else-if="state === 'no-data'">
      <PartyNoDataNote
        :text="props.noDataText || 'Нет данных по источнику'"
        :reason="reasonText"
      />
    </template>

    <template v-else>
      <dl v-if="scalars.length" class="pss__kv">
        <div v-for="item in scalars" :key="item.label" class="pss__kv-row">
          <dt>{{ item.label }}</dt>
          <dd>{{ displayValue(item.value) }}</dd>
        </div>
      </dl>

      <SectionExportButton
        v-if="items.length"
        :section-id="props.id"
        :title="props.title"
        :columns="exportColumns"
        :rows="items"
      />
      <div v-if="items.length" class="b4-table-wrap" tabindex="0">
        <table class="b4-table">
          <caption class="visually-hidden">{{ props.title }} — данные источника</caption>
          <thead>
            <tr>
              <th v-for="col in columns" :key="col" scope="col">{{ columnLabel(col) }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(item, idx) in items.slice(0, 50)" :key="idx">
              <td v-for="(col, colIdx) in columns" :key="col">
                <a
                  v-if="colIdx === 0 && cellUrl(item)"
                  :href="cellUrl(item)"
                  target="_blank"
                  rel="noopener noreferrer"
                >{{ cellText(item, col) }}</a>
                <template v-else>{{ cellText(item, col) }}</template>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <PartyNoDataNote
        v-else-if="!scalars.length"
        :text="props.noDataText || 'Нет данных по источнику'"
        :reason="reasonText"
      />
      <p v-if="section?.source" class="pss__source">
        <SourceBadge
          :source="section.source"
          :updated-at="section.updated_at"
          :as-of="section.as_of"
          :available="section.available !== false"
          :reason="section.error || ''"
        />
      </p>
    </template>
  </section>
</template>

<style scoped>
.pss {
  min-width: 0;
  padding: 14px 15px 16px;
  border: 0;
  border-radius: 0;
  background: #fff;
  box-shadow: none;
  scroll-margin-top: calc(var(--header-h) + 120px);
}
.pss:focus { outline: none; }
.pss:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 2px; }
.pss__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 10px;
  margin-bottom: 12px;
  padding-bottom: 10px;
  border-bottom: 1px solid #ececec;
}
.pss__title {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  color: #0c0e31;
  font-family: var(--font-sans);
  font-size: 20px;
  font-weight: 500;
  line-height: 24px;
}
.pss__icon { width: 18px; height: 18px; flex: none; color: #346df1; }
.pss { display: flex; flex-direction: column; gap: 14px; }
.pss__kv {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 0 24px;
  margin: 0;
  border-top: 1px solid #ececec;
}
.pss__kv-row { min-width: 0; padding: 9px 0; border-bottom: 1px solid #ececec; }
.pss__kv-row dt { color: #77767a; font-family: var(--font-sans); font-size: 12px; line-height: 16px; }
.pss__kv-row dd { margin: 2px 0 0; color: #35383b; font-size: 14px; font-weight: 400; line-height: 19px; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
.pss__source { margin: 0; }
@media (max-width: 640px) {
  .pss { padding: 12px; }
  .pss__title { font-size: 18px; line-height: 24px; }
}
</style>
