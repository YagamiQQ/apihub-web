<script setup lang="ts">
import { formatDateRu, formatDateTimeRu, sourceLabel, STATUS_FALLBACK_LABELS } from '~/utils/party-report'
const props = defineProps<{ ids: string[] }>()
const { request, run, error, busy } = useWorkspace()
const fields = { name: 'Название', inn: 'ИНН', ogrn: 'ОГРН', status: 'Статус', registration_date: 'Регистрация', okved: 'ОКВЭД', finance_measure: 'Единица отчётности', finance_year: 'Год отчётности', revenue: 'Выручка', tax_year: 'Год уплаты', tax: 'Уплаченные налоги', headcount_year: 'Год ССЧ', headcount: 'Среднесписочная численность' }
type Cell = { value?: string | number; unit?: string; source?: string; period?: string; as_of?: string; available: boolean; limitation?: string }
const rows = ref<{input_id: string; fields: Record<string,Cell>}[]>([])
function origin(cell?: Cell) {
  const date = cell?.as_of
  return [cell?.source && sourceLabel(cell.source),cell?.period,date && (date.includes('T') ? formatDateTimeRu(date) : formatDateRu(date))].filter(Boolean).join(' · ')
}
function value(key: string, cell?: Cell) {
  if (!cell?.available || cell.value == null || cell.value === '') {
    const code = cell?.limitation?.split(':')[0] || ''
    const reasons: Record<string,string> = { INN_UNAVAILABLE: 'Нет ИНН', PRO_RESTRICTED: 'Ограничено тарифом', NOT_FOUND: 'Не найдено', SOURCES_UNAVAILABLE: 'Источник недоступен', SOURCE_ERROR: 'Ошибка источника', FINANCE_NO_DATA: 'Нет отчётности' }
    return reasons[code] || 'Нет данных'
  }
  if (key === 'status') return STATUS_FALLBACK_LABELS[String(cell.value)] || cell.value
  if (key === 'registration_date') return formatDateRu(String(cell.value))
  const amount = typeof cell.value === 'number' && cell.unit ? cell.value.toLocaleString('ru-RU',{maximumFractionDigits: 10}) : cell.value
  return `${amount} ${cell.unit === 'RUB' ? '₽' : cell.unit === 'PERSON' ? 'чел.' : cell.unit || ''}`
}
function load() {
  run(async () => {
    const data = await request('party/compare','POST',{ ids: props.ids, fields: Object.keys(fields) })
    if (!Array.isArray(data?.items) || data.items.length !== props.ids.length) throw new Error()
    rows.value = data.items
  })
}
onMounted(load)
</script>
<template>
  <p v-if="busy" role="status">Сравниваем компании…</p>
  <p v-else-if="error" role="alert">{{ error }} <button class="btn btn--ghost" @click="load">Повторить</button></p>
  <div v-else tabindex="0" role="region" aria-label="Таблица сравнения компаний" class="overflow-auto">
    <table class="w-full text-left tabular-nums">
      <thead><tr><th scope="col">Показатель</th><th v-for="r in rows" :key="r.input_id" scope="col"><NuxtLink no-prefetch class="underline" :to="`/party/${r.input_id}`">{{ r.input_id }}</NuxtLink></th></tr></thead>
      <tbody>
        <tr v-for="(label,key) in fields" :key="key">
          <th scope="row">{{ label }}</th>
          <td v-for="r in rows" :key="r.input_id">
            {{ value(key,r.fields?.[key]) }}
            <span class="block text-sm text-slate-600">{{ origin(r.fields?.[key]) }}</span>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
<style scoped>
th,td { min-width: 11rem; padding: 12px; vertical-align: top; border-bottom: 1px solid #dfe5ec; overflow-wrap: anywhere }
th { font-weight: 600 }
</style>
