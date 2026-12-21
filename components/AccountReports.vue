<script setup lang="ts">
import { formatDateTimeRu } from '~/utils/party-report'
const { request, run, busy, error, download } = useWorkspace()
const statuses = { QUEUED: 'В очереди', PROCESSING: 'Подготовка', READY: 'Готов', EXPIRED: 'Срок хранения истёк', FAILED: 'Ошибка', CANCELLED: 'Отменён' }
const types = { FREE_CHECK: 'Базовая проверка', PAID_REPORT: 'Расширенная проверка', SELECTION_EXPORT: 'Выгрузка' }
type Report = {
  id: string; type: keyof typeof types; status: keyof typeof statuses; format?: string
  company?: { name?: string; inn?: string; ogrn?: string; count?: number }
  checkDate: string; sliceDate?: string; sliceDateSource?: string; expiresAt?: string
  price?: { amount: number; charged: boolean; refunded: boolean }
  downloadAvailable: boolean; cancelAvailable: boolean; retryAvailable: boolean; newCheckRequired: boolean
}
const result = ref<{ items: Report[]; partial: boolean; totalPages: number; totals: { reports: number; netAmount: number; refundedAmount: number } }>()
const query = reactive({ q: '', type: '', status: '', from: '', to: '', sort: 'checkDate,desc' })
const page = ref(0)
const rub = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB' })
const path = (r: Report) => `account/reports/${encodeURIComponent(r.id)}`
async function load(index = 0) {
  const params = new URLSearchParams({ page: String(index), size: '10' })
  for (const [k,v] of Object.entries(query)) if (v) params.set(k,v)
  result.value = undefined
  const data = await request(`account/reports?${params}`)
  if (!Array.isArray(data?.items)) throw new Error()
  result.value = data
  page.value = index
}
function action(r: Report, op: 'retry' | 'cancel' | 'download' | 'refresh') {
  if (op === 'cancel' && !confirm('Отменить выгрузку? Готовый файл будет отозван.')) return
  run(async () => {
    if (op === 'download') return download(`${path(r)}/download`, `${r.id}.${r.format?.toLowerCase() || 'json'}`)
    if (op === 'refresh') {
      Object.assign(r, await request(path(r)))
      return
    }
    await request(`${path(r)}/${op}`, 'POST', undefined, `${r.id}:${op}`)
    if (op === 'retry') Object.assign(query, { status: '', sort: 'checkDate,desc' })
    await load()
  })
}
onMounted(() => run(() => load()))
</script>

<template>
  <div class="space-y-4 tabular-nums">
    <form class="flex flex-wrap gap-2" @submit.prevent="run(() => load())">
      <input v-model.trim="query.q" aria-label="Поиск по отчётам" placeholder="Компания, ИНН или ОГРН" type="search" class="min-w-0 flex-auto rounded-lg border p-2 min-h-11">
      <select v-model="query.type" aria-label="Вид отчёта" class="rounded-lg border p-2 min-h-11 max-w-full"><option value="">Все виды</option><option v-for="(label,key) in types" :key="key" :value="key">{{ label }}</option></select>
      <select v-model="query.status" aria-label="Статус отчёта" class="rounded-lg border p-2 min-h-11 max-w-full"><option value="">Все статусы</option><option v-for="(label,key) in statuses" :key="key" :value="key">{{ label }}</option></select>
      <select v-model="query.sort" aria-label="Порядок отчётов" class="rounded-lg border p-2 min-h-11"><option value="checkDate,desc">Сначала новые</option><option value="company,asc">По компании</option><option value="expiresAt,asc">По сроку хранения</option></select>
      <label class="inline-flex items-center gap-2"><span class="shrink-0 w-6">С</span><input v-model="query.from" type="date" :max="query.to || undefined" class="border rounded-lg min-h-11 p-2"></label>
      <label class="inline-flex items-center gap-2"><span class="shrink-0 w-6">По</span><input v-model="query.to" type="date" :min="query.from || undefined" class="border rounded-lg min-h-11 p-2"></label>
      <button class="btn btn--primary" :disabled="busy">Показать отчёты</button>
    </form>
    <p v-if="busy" role="status">Загружаем…</p>
    <p v-if="error" role="alert" class="text-red-800">{{ error }}</p>
    <template v-if="result">
      <p v-if="result.partial" role="status">Часть истории недоступна. Итоги включают только полученные записи.</p>
      <p v-if="result.totals">Отчётов: {{ result.totals.reports }} · С учётом возвратов: {{ rub.format(result.totals.netAmount) }} · Возвращено: {{ rub.format(result.totals.refundedAmount) }}</p>
      <p v-if="!result.items.length">Отчётов по этим условиям нет.</p>
      <article v-for="r in result.items" :key="r.id" class="space-y-2 border-t pt-4 break-words">
        <h3 class="font-semibold">{{ r.company?.name || types[r.type] }} · {{ statuses[r.status] }}</h3>
        <p>{{ types[r.type] }} {{ r.format }} · {{ formatDateTimeRu(r.checkDate) }} <span v-if="r.company?.count">· Компаний: {{ r.company.count }}</span></p>
        <p v-if="(r.company?.count ?? 1) <= 1 && (r.company?.inn || r.company?.ogrn)">{{ r.company.inn ? `ИНН ${r.company.inn}` : '' }} {{ r.company.ogrn ? `ОГРН ${r.company.ogrn}` : '' }}</p>
        <p class="text-sm text-slate-600">Срез: {{ r.sliceDateSource === 'party_check_as_of' && r.sliceDate ? r.sliceDate : 'не указан' }}
          <span v-if="r.expiresAt"> · Хранение до {{ formatDateTimeRu(r.expiresAt) }}</span>
        </p>
        <p v-if="r.price">{{ r.price.refunded ? 'Возвращено' : r.price.charged ? 'Списано' : 'Цена' }}: {{ rub.format(r.price.amount) }}</p>
        <p v-if="r.newCheckRequired">Нужна новая проверка. Платная проверка оформляется отдельно.</p>
        <div class="flex flex-wrap gap-2">
          <button v-if="r.downloadAvailable" class="btn btn--primary" :disabled="busy" @click="action(r,'download')">Скачать</button>
          <button v-if="r.retryAvailable" class="btn btn--ghost" :disabled="busy" @click="action(r,'retry')">Повторить выгрузку</button>
          <button v-if="r.cancelAvailable" class="btn btn--ghost" :disabled="busy" @click="action(r,'cancel')">Отменить выгрузку</button>
          <button v-if="['QUEUED','PROCESSING'].includes(r.status)" class="btn btn--ghost" :disabled="busy" @click="action(r,'refresh')">Обновить статус</button>
          <NuxtLink v-if="r.type !== 'SELECTION_EXPORT' && (r.company?.ogrn || r.company?.inn)" no-prefetch class="btn btn--ghost" :to="`/party/${r.company.ogrn || r.company.inn}`">Открыть карточку</NuxtLink>
        </div>
      </article>
      <div v-if="result.totalPages > 1" class="flex flex-wrap items-center gap-2">
        <button class="btn btn--ghost" :disabled="busy || !page" @click="run(() => load(page-1))">Назад</button>
        {{ page+1 }} из {{ result.totalPages }}
        <button class="btn btn--ghost" :disabled="busy || page+1 >= result.totalPages" @click="run(() => load(page+1))">Далее</button>
      </div>
    </template>
  </div>
</template>
