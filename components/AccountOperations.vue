<script setup lang="ts">
const { api } = useApi()
const { accessToken } = useAuth()
const route = useRoute()
const router = useRouter()
const statuses = { SUCCESS: 'Успешно', FAILED: 'Ошибка', REFUNDED: 'Возврат' }
type Status = keyof typeof statuses
type Amount = string | number
interface OperationsPage {
  items: { id: number; mobile: { company: string; date: string; amount: Amount; status: Status } }[]
  page: number
  totalPages: number
  totalElements: number
  from: string
  to: string
  totals: { operations: number; chargedAmount: Amount; refundedAmount: Amount; netAmount: Amount }
}
interface BillingDocument {
  documentId: string
  title: string
  number: string
  createdAt: string
  amount: Amount
  filename: string
}
const money = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB' })
function dateTime(value: string) {
  // Gateway возвращает LocalDateTime. Сохраняем дату и часы из проводки без сдвига браузером.
  return value?.replace(/^(\d{4})-(\d\d)-(\d\d)T(\d\d:\d\d)(:\d\d)?.*$/, '$3.$2.$1 $4$5') || 'Дата не указана'
}
const endpoint = '/api/v1/account/operations'
const documentsUrl = '/api/v1/account/documents'
const applied = computed(() => ({
  from: String(route.query.from || ''),
  to: String(route.query.to || ''),
  status: String(route.query.status || 'ALL'),
}))
const draft = reactive({ ...applied.value })
const page = computed(() => Math.max(1, Number.parseInt(String(route.query.page), 10) || 1))
const data = ref<OperationsPage>()
const busy = ref(true)
const error = ref('')
const invalidPeriod = computed(() => draft.from && draft.to && draft.from > draft.to)
const docs = ref<BillingDocument[]>()
const docsError = ref('')
const saving = ref('')
const downloadError = ref('')
let controller: AbortController | undefined
let generation = 0
function query() {
  const { from, to, status } = applied.value
  return { from: from || undefined, to: to || undefined, status }
}
async function load() {
  controller?.abort()
  const request = new AbortController()
  controller = request
  error.value = ''
  data.value = undefined
  busy.value = true
  Object.assign(draft, applied.value)
  try {
    const result = await api<OperationsPage>(endpoint, {
      query: { ...query(), page: page.value - 1, size: 50 }, cache: 'no-store', signal: request.signal,
    })
    if (request.signal.aborted) return
    if (!result.totals || !Array.isArray(result.items) || result.page !== page.value - 1) throw new Error()
    data.value = result
  } catch (e: any) {
    if (!request.signal.aborted) error.value = e?.response?.status === 403 ? 'Нет доступа к операциям.' : 'Не удалось загрузить операции.'
  } finally {
    if (!request.signal.aborted) busy.value = false
  }
}
function navigate(target: number, filters = applied.value) {
  if (busy.value) return
  const { from, to, status } = filters
  const location = { path: '/account', query: {
    tab: 'billing', from: from || undefined, to: to || undefined,
    status: status === 'ALL' ? undefined : status, page: target === 1 ? undefined : String(target),
  } }
  if (route.fullPath === router.resolve(location).fullPath) void load()
  else void router.push(location)
}
async function loadDocuments() {
  const version = generation
  docsError.value = ''
  docs.value = undefined
  try {
    const body = await api<{ documents: BillingDocument[] }>(documentsUrl, { cache: 'no-store' })
    if (!Array.isArray(body.documents)) throw new Error()
    if (version === generation) docs.value = body.documents
  } catch {
    if (version === generation) docsError.value = 'Не удалось загрузить документы.'
  }
}
async function download(doc?: BillingDocument) {
  if (saving.value || !accessToken.value) return
  const version = generation
  saving.value = doc?.documentId || 'operations'
  downloadError.value = ''
  const url = doc ? `${documentsUrl}/${encodeURIComponent(doc.documentId)}/download` : `${endpoint}/export`
  try {
    const blob = await api<Blob>(url, { query: doc ? undefined : query(), responseType: 'blob', cache: 'no-store' })
    if (version !== generation) return
    if (!blob.size || !/^text\/csv\b/i.test(blob.type)) throw new Error()
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = doc?.filename || 'operations.csv'
    document.body.append(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(link.href), 30000)
  } catch {
    if (version === generation) downloadError.value = 'Не удалось скачать файл. Повторите попытку.'
  } finally {
    if (version === generation) saving.value = ''
  }
}
function reset() {
  generation++
  controller?.abort()
  data.value = undefined
  docs.value = undefined
  saving.value = downloadError.value = ''
}
onMounted(() => { void load(); void loadDocuments() })
watch(() => route.fullPath, () => {
  if (route.path === '/account' && route.query.tab === 'billing') void load()
})
watch(accessToken, token => {
  reset()
  if (token) { void load(); void loadDocuments() }
}, { flush: 'sync' })
onBeforeUnmount(reset)
</script>

<template>
  <section class="space-y-4" aria-labelledby="operations-title">
    <h3 id="operations-title" class="font-semibold">Операции</h3>
    <form class="flex flex-wrap gap-3 items-end" @submit.prevent="!invalidPeriod && navigate(1, draft)">
      <label>С <input v-model="draft.from" class="block border p-2 rounded-lg min-h-11" type="date"></label>
      <label>По <input v-model="draft.to" class="block border p-2 rounded-lg min-h-11" type="date"></label>
      <label>Статус
        <select v-model="draft.status" class="block border p-2 rounded-lg min-h-11">
          <option value="ALL">Все</option>
          <option v-for="(label, value) in statuses" :key="value" :value="value">{{ label }}</option>
        </select>
      </label>
      <button class="btn btn--primary" :disabled="busy || !!invalidPeriod">Применить</button>
      <p v-if="invalidPeriod" role="alert">Дата начала должна быть не позже даты окончания.</p>
    </form>
    <p v-if="busy" role="status">Загружаем операции…</p>
    <div v-else-if="error" role="alert">{{ error }} <button class="btn btn--ghost" @click="load">Повторить</button></div>
    <template v-else-if="data">
      <p>Период: с {{ dateTime(data.from) }} до {{ dateTime(data.to) }} (не включая).</p>
      <div class="grid gap-2 sm:grid-cols-2 tabular-nums p-4 bg-slate-50 rounded-lg" role="status" data-totals>
        <span>Операций: {{ data.totals.operations }}</span>
        <span>Начислено: {{ money.format(Number(data.totals.chargedAmount)) }}</span>
        <span>Возвращено: {{ money.format(Number(data.totals.refundedAmount)) }}</span>
        <strong>Итого к оплате: {{ money.format(Number(data.totals.netAmount)) }}</strong>
      </div>
      <button class="btn btn--ghost" :disabled="!!saving" @click="download()">Скачать CSV за период</button>
      <ul v-if="data.items.length" class="divide-y divide-slate-200">
        <li v-for="item in data.items" :key="item.id" class="operation" :data-operation="item.id">
          <strong>{{ item.mobile.company || 'Компания не указана' }}</strong>
          <strong>{{ money.format(Number(item.mobile.amount)) }}</strong>
          <time :datetime="item.mobile.date">{{ dateTime(item.mobile.date) }}</time>
          <span>{{ statuses[item.mobile.status] || 'Статус не указан' }}</span>
        </li>
      </ul>
      <p v-else>За выбранный период операций нет.</p>
      <nav v-if="data.totalPages > 1 || page > 1" class="flex flex-wrap gap-3 items-center" aria-label="Страницы операций">
        <button class="btn btn--ghost" :disabled="page === 1" @click="navigate(page - 1)">Назад</button>
        <span>{{ page }} из {{ data.totalPages }}</span>
        <button class="btn btn--ghost" :disabled="page >= data.totalPages" @click="navigate(page + 1)">Далее</button>
      </nav>
    </template>
  </section>
  <section class="space-y-3">
    <h3 class="font-semibold">Документы</h3>
    <div v-if="docsError" role="alert">{{ docsError }} <button class="btn btn--ghost" @click="loadDocuments">Повторить</button></div>
    <p v-else-if="!docs" role="status">Загружаем документы…</p>
    <p v-else-if="!docs.length">Документов пока нет.</p>
    <ul v-else>
      <li v-for="doc in docs" :key="doc.documentId" class="flex flex-wrap items-center justify-between gap-2 py-2 break-all">
        <span>{{ doc.title }} № {{ doc.number }} · {{ dateTime(doc.createdAt) }} · {{ money.format(Number(doc.amount)) }}</span>
        <button class="btn btn--ghost" :disabled="!!saving" :aria-label="`Скачать ${doc.title} ${doc.number}`" @click="download(doc)">Скачать CSV</button>
      </li>
    </ul>
  </section>
  <p v-if="downloadError" role="alert">{{ downloadError }}</p>
</template>

<style scoped>
.operation { display: grid; gap: 6px 12px; padding: 14px 0; grid-template-columns: minmax(0, 1fr) auto; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.operation > :nth-child(even) { text-align: right; }
@media (min-width: 900px) { .operation { grid-template-columns: minmax(0, 1fr) auto auto auto; } }
@media (max-width: 370px) { .operation { grid-template-columns: 1fr; } .operation > :nth-child(even) { text-align: left; } }
</style>
