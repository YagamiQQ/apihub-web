<script setup lang="ts">
const props = defineProps<{ ids: string[]; filters?: Record<string,string>; listName?: string; listId?: string }>()
const { accessToken, setReturnTo } = useAuth()
const route = useRoute()
const { request, run, error, busy, download } = useWorkspace()
const name = ref(props.listName || '')
const existing = ref('')
const lists = ref<{ id: string; name: string }[]>([])
const format = ref('csv')
const options = { inn: 'ИНН', ogrn: 'ОГРН', name: 'Название', status: 'Статус', okved: 'ОКВЭД', registration_date: 'Регистрация', finance_year: 'Год отчётности', revenue: 'Выручка', tax: 'Уплаченные налоги', headcount: 'Численность' }
const fields = ref(['inn','ogrn','name','status'])
const saved = ref('')
watch(existing, () => { saved.value = '' })
type ExportJob = {
  id: string; status: string; format: string; selected_count: number; expires_at?: string
  filename?: string; criteria_version?: string; sort?: string; limit?: number
  fields?: string[]; filters?: Record<string, unknown>; error_message?: string
}
const job = ref<ExportJob>()
const downloaded = ref<{ filename: string; expiresAt: string }>()
// Срок может прийти только с первым скачиванием. Таймер относится к одному файлу.
watchEffect(cleanup => {
  const current = job.value
  if (current?.status !== 'COMPLETED' || !current.expires_at) return
  const expires = Date.parse(current.expires_at)
  if (!Number.isFinite(expires)) return
  let timer: ReturnType<typeof setTimeout>
  function check() {
    if (!current || job.value !== current) return
    const remaining = expires - Date.now()
    if (remaining > 0) {
      timer = setTimeout(check, Math.min(remaining, 2147483647))
      return
    }
    downloaded.value = undefined
    job.value = { ...current, status: 'EXPIRED' }
  }
  check()
  cleanup(() => clearTimeout(timer))
})
let attempts = 0
watch(job, (current, previous, cleanup) => {
  if (!current || !['QUEUED','PROCESSING'].includes(current.status)) return
  if (previous?.id !== current.id) attempts = 0
  if (++attempts > 10) return
  const timer = setTimeout(() => update(), Math.min(5000, attempts * 750))
  cleanup(() => clearTimeout(timer))
})
const states: Record<string,string> = { QUEUED: 'В очереди', PROCESSING: 'Формируется', COMPLETED: 'Готово', FAILED: 'Ошибка', CANCELLED: 'Отменено', EXPIRED: 'Срок хранения истёк' }
const filterLabels: Record<string,string> = {
  q: 'Поиск', type: 'Тип', status: 'Статус', region: 'Регион', region_district: 'Район',
  okved: 'ОКВЭД', okved_q: 'Поиск ОКВЭД', okved_scope: 'Область ОКВЭД', category: 'МСП',
  categories: 'МСП', is_msp: 'МСП', revenue_year: 'Год отчётности', revenue_from: 'Выручка от',
  revenue_to: 'Выручка до', profit_from: 'Прибыль от', profit_to: 'Прибыль до',
  employees_from: 'Сотрудников от', employees_to: 'Сотрудников до', date_from: 'Регистрация с',
  date_to: 'Регистрация по', has_phone: 'Телефон', has_email: 'Почта', has_website: 'Сайт',
  sort: 'Сортировка',
}
const jobFilterText = computed(() => Object.entries(job.value?.filters || {})
  .filter(([key, value]) => value !== null && value !== undefined && value !== '' && key !== 'sort')
  .map(([key, value]) => `${filterLabels[key] || key}: ${Array.isArray(value) ? value.join(', ') : String(value)}`)
  .join(' · '))
const jobFieldsText = computed(() => (job.value?.fields || []).map(key => options[key as keyof typeof options] || key).join(', '))
const snapshot = computed(() => ({
  selected_keys: props.ids, name: name.value || 'Подборка', fields: fields.value,
  filters: props.filters || {}, sort: props.filters?.sort, limit: Math.min(props.ids.length,100),
}))
watch(() => JSON.stringify(snapshot.value), () => { saved.value = ''; job.value = undefined; downloaded.value = undefined })
function open(event: Event) {
  if ((event.target as HTMLDetailsElement).open && accessToken.value && !props.listName) {
    run(async () => { lists.value = await request('party/lists') })
  }
}
function save() {
  run(async () => {
    const data = existing.value
      ? await request(`party/lists/${existing.value}/items`, 'POST', { keys: props.ids })
      : await request('party/lists', 'POST', snapshot.value, JSON.stringify(snapshot.value))
    saved.value = data.name || 'Мои компании'
    if (!existing.value && data.id) lists.value.unshift(data)
  })
}
function create() {
  run(async () => {
    downloaded.value = undefined
    const body = props.listId
      ? { list_id: props.listId, fields: fields.value, format: format.value }
      : { ...snapshot.value, format: format.value }
    job.value = await request('party/exports','POST',body,JSON.stringify(body))
  })
}
function update(op = '') {
  const id = job.value?.id
  if (!id || (op === 'cancel' && !confirm('Отозвать файл выгрузки?'))) return
  run(async () => {
    const path = `party/exports/${id}`
    if (op === 'download') {
      const info = await download(`${path}/download`, job.value?.filename || `selection-${id}.${job.value?.format}`)
      if (job.value?.id !== id || job.value.status !== 'COMPLETED') return
      downloaded.value = info
      if (info.expiresAt) job.value.expires_at = info.expiresAt
      return
    }
    job.value = await request(op ? `${path}/${op}` : path, op ? 'POST' : 'GET', undefined, op ? `${op}:${id}` : undefined)
    if (op === 'cancel' || op === 'retry') downloaded.value = undefined
  })
}
</script>

<template>
  <details class="min-w-0 bg-white rounded-lg border px-4 my-3" @toggle.self="open">
    <summary class="cursor-pointer font-semibold py-3">{{ listName ? 'Выгрузить список' : 'Сохранить в список или выгрузить' }} · {{ ids.length }}</summary>
    <NuxtLink v-if="!accessToken" to="/login" class="btn btn--ghost mb-4" @click="setReturnTo(route.fullPath)">Войти для сохранения</NuxtLink>
    <fieldset v-else class="space-y-3 pb-4 min-w-0" :disabled="busy">
      <template v-if="!listName">
        <label v-if="lists.length" class="block">Список
          <select v-model="existing" class="block max-w-full border p-2 rounded-lg min-h-11"><option value="">Новый список</option><option v-for="l in lists" :key="l.id" :value="l.id">{{ l.name }}</option></select>
        </label>
        <label v-if="!existing" class="block">Название списка<input v-model.trim="name" maxlength="100" class="block border p-2 rounded-lg w-full min-h-11"></label>
      </template>
      <div class="flex flex-wrap gap-x-4">
        <label v-for="(label,key) in options" :key="key" class="inline-flex items-center gap-2 min-h-11"><input v-model="fields" type="checkbox" :value="key">{{ label }}</label>
      </div>
      <div class="flex gap-2 flex-wrap">
        <button v-if="!listName" class="btn btn--primary" :disabled="!!saved || (!existing && (!name || !fields.length))" @click="save">{{ existing ? 'Добавить в список' : 'Сохранить список' }}</button>
        <select v-model="format" aria-label="Формат выгрузки" class="border rounded-lg px-2 min-h-11"><option value="csv">CSV</option><option value="xlsx">XLSX</option><option value="pdf">PDF</option></select>
        <button class="btn btn--ghost" :disabled="!fields.length || ids.length > 500 || !!job && ['QUEUED','PROCESSING'].includes(job.status)" @click="create">Выгрузить выбранные · 0 ₽</button>
      </div>
      <p class="text-sm text-slate-600">До 500 компаний и 5 000 строк с учётом сведений об источниках. Файл появится в разделе «Отчёты».</p>
      <p v-if="saved" role="status">Сохранено: <NuxtLink class="underline" to="/account">{{ saved }}</NuxtLink></p>
      <p v-if="busy" role="status">Выполняем запрос…</p>
      <p v-if="error" role="alert" class="text-red-800">{{ error }}</p>
      <div v-if="job" class="space-y-2">
        <p role="status">{{ states[job.status] }} · {{ job.format }} · Выбрано: {{ job.selected_count }} <span v-if="job.expires_at">· Хранение до {{ new Date(job.expires_at).toLocaleString('ru-RU') }}</span></p>
        <p v-if="job.criteria_version || job.fields?.length || job.sort || job.limit" class="text-sm text-slate-600">
          Снимок выгрузки: правила {{ job.criteria_version || '—' }} · полей: {{ job.fields?.length ?? '—' }} ({{ jobFieldsText }}) · сортировка: {{ job.sort || '—' }} · лимит: {{ job.limit ?? '—' }} · ID: {{ job.selected_count }}
        </p>
        <p v-if="jobFilterText" class="text-sm text-slate-600">Сохранённые условия: {{ jobFilterText }}</p>
        <p v-if="job.status === 'FAILED' && job.error_message" role="alert" class="text-red-800">{{ job.error_message }}</p>
        <p v-if="downloaded" role="status" class="text-sm">Файл скачан: {{ downloaded.filename }}<span v-if="downloaded.expiresAt"> · доступен до {{ new Date(downloaded.expiresAt).toLocaleString('ru-RU') }}</span></p>
        <div class="flex flex-wrap gap-2">
          <button v-if="job.status === 'COMPLETED'" class="btn btn--primary" @click="update('download')">Скачать файл</button>
          <button v-else-if="['QUEUED','PROCESSING'].includes(job.status)" class="btn btn--ghost" @click="update()">Обновить статус</button>
          <button v-if="['FAILED','CANCELLED','EXPIRED'].includes(job.status)" class="btn btn--ghost" @click="update('retry')">Повторить выгрузку</button>
          <button v-else class="btn btn--ghost" @click="update('cancel')">Отменить выгрузку</button>
          <NuxtLink class="btn btn--ghost" to="/account?tab=reports">Мои отчёты</NuxtLink>
        </div>
      </div>
    </fieldset>
  </details>
</template>
