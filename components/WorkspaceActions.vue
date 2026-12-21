<script setup lang="ts">
const props = defineProps<{ ids: string[]; filters?: Record<string,string>; listName?: string; listId?: string }>()
const { accessToken, setReturnTo } = useAuth()
const route = useRoute()
const { request, run, error, busy, download } = useWorkspace()
const { isPro, ready: planReady, loading: planLoading, planLabel } = usePartyPlan()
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
function loadLists() {
  if (!accessToken.value || props.listName || lists.value.length) return
  run(async () => { lists.value = await request('party/lists') })
}
onMounted(() => { if (accessToken.value && !props.listName) loadLists() })
watch(accessToken, token => { if (token && !props.listName) loadLists() })
function open(event: Event) {
  if ((event.target as HTMLDetailsElement).open && accessToken.value && !props.listName) loadLists()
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
  if (!isPro.value) return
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
const exportButtonLabel = computed(() => props.listName ? 'Выгрузить список' : 'Выгрузить выборку')
const jobActive = computed(() => !!job.value && ['QUEUED','PROCESSING'].includes(job.value.status))
const canStartExport = computed(() => isPro.value && fields.value.length > 0 && props.ids.length > 0
  && props.ids.length <= 500 && !jobActive.value)
</script>

<template>
  <section v-if="!listName" class="wa wa--selection" aria-labelledby="wa-selection-title">
    <header class="wa__head">
      <div>
        <h2 id="wa-selection-title" class="wa__title">Выгрузка выборки</h2>
        <p class="wa__lead">
          Доступно для выгрузки: <strong>{{ ids.length }}</strong> компаний · выгрузка подборки на тарифе PRO
        </p>
      </div>
      <StatusBadge
        v-if="accessToken && planReady && isPro"
        :label="`PRO${planLabel ? ' · ' + planLabel : ''}`"
        tone="brand"
      />
      <StatusBadge v-else-if="accessToken && planReady" label="Требуется PRO" tone="neutral" />
    </header>

    <div v-if="!accessToken" class="wa__login">
      <p>Войдите в аккаунт, чтобы сохранить выборку в список или выгрузить её на тарифе PRO (Excel/CSV).</p>
      <NuxtLink to="/login" class="btn btn--primary" @click="setReturnTo(route.fullPath)">Войти</NuxtLink>
    </div>

    <fieldset v-else class="wa__body" :disabled="busy">
      <div class="wa__fields">
        <span class="wa__label">Поля выгрузки</span>
        <div class="wa__checks">
          <label v-for="(label, key) in options" :key="key" class="wa__check">
            <input v-model="fields" type="checkbox" :value="key">
            <span>{{ label }}</span>
          </label>
        </div>
      </div>

      <div class="wa__grid">
        <section class="wa__box" aria-labelledby="wa-save-title">
          <h3 id="wa-save-title" class="wa__subtitle">Сохранить в список</h3>
          <template v-if="lists.length">
            <label class="wa__field">Список
              <select v-model="existing" class="wa__input">
                <option value="">Новый список</option>
                <option v-for="l in lists" :key="l.id" :value="l.id">{{ l.name }}</option>
              </select>
            </label>
          </template>
          <label v-if="!existing" class="wa__field">Название списка
            <input v-model.trim="name" maxlength="100" class="wa__input">
          </label>
          <button
            type="button"
            class="btn btn--ghost wa__action"
            :disabled="!!saved || (!existing && (!name || !fields.length))"
            @click="save"
          >{{ existing ? 'Добавить в список' : 'Сохранить список' }}</button>
          <p v-if="saved" class="wa__ok" role="status">
            Сохранено: <NuxtLink class="underline" to="/account">{{ saved }}</NuxtLink>
          </p>
        </section>

        <section class="wa__box" aria-labelledby="wa-export-title">
          <h3 id="wa-export-title" class="wa__subtitle">Выгрузка подборки · Excel/CSV</h3>
          <p v-if="planLoading || !planReady" class="wa__hint" role="status">Проверяем тариф…</p>
          <div v-else-if="!isPro" class="wa__lock">
            <p><strong>Выгрузка доступна на тарифе PRO</strong></p>
            <p>PRO Start или PRO Business: CSV и XLSX (Excel), а также PDF. До 500 компаний и 5 000 строк с учётом сведений об источниках. Файл появится в разделе «Мои отчёты».</p>
            <NuxtLink to="/pricing#pro" class="btn btn--primary wa__action">Открыть PRO</NuxtLink>
          </div>
          <template v-else>
            <div class="wa__formats">
              <label class="wa__field">Формат
                <select v-model="format" aria-label="Формат выгрузки" class="wa__input">
                  <option value="csv">CSV (Excel)</option>
                  <option value="xlsx">XLSX (Excel)</option>
                  <option value="pdf">PDF</option>
                </select>
              </label>
              <button
                type="button"
                class="btn btn--primary wa__action"
                :disabled="!canStartExport"
                @click="create"
              >{{ exportButtonLabel }}</button>
            </div>
            <p class="wa__hint">
              До 500 компаний и до 5 000 строк с учётом сведений об источниках. CSV/XLSX открываются в Excel.
              Готовый файл появится в разделе «Мои отчёты» и будет доступен до указанной даты.
            </p>
          </template>
        </section>
      </div>
    </fieldset>

    <div class="wa__status">
      <p v-if="busy" role="status" class="wa__hint">Выполняем запрос…</p>
      <p v-if="error" role="alert" class="wa__error">{{ error }}</p>
      <div v-if="job" class="wa__job">
        <p role="status">{{ states[job.status] }} · {{ job.format }} · Выбрано: {{ job.selected_count }} <span v-if="job.expires_at">· Хранение до {{ new Date(job.expires_at).toLocaleString('ru-RU') }}</span></p>
        <p v-if="job.criteria_version || job.fields?.length || job.sort || job.limit" class="wa__hint">
          Снимок выгрузки: правила {{ job.criteria_version || '—' }} · полей: {{ job.fields?.length ?? '—' }} ({{ jobFieldsText }}) · сортировка: {{ job.sort || '—' }} · лимит: {{ job.limit ?? '—' }} · ID: {{ job.selected_count }}
        </p>
        <p v-if="jobFilterText" class="wa__hint">Сохранённые условия: {{ jobFilterText }}</p>
        <p v-if="job.status === 'FAILED' && job.error_message" role="alert" class="wa__error">{{ job.error_message }}</p>
        <p v-if="downloaded" role="status" class="wa__hint">Файл скачан: {{ downloaded.filename }}<span v-if="downloaded.expiresAt"> · доступен до {{ new Date(downloaded.expiresAt).toLocaleString('ru-RU') }}</span></p>
        <div class="wa__job-actions">
          <button v-if="job.status === 'COMPLETED'" class="btn btn--primary" @click="update('download')">Скачать файл</button>
          <button v-else-if="['QUEUED','PROCESSING'].includes(job.status)" class="btn btn--ghost" @click="update()">Обновить статус</button>
          <button v-if="['FAILED','CANCELLED','EXPIRED'].includes(job.status)" class="btn btn--ghost" @click="update('retry')">Повторить выгрузку</button>
          <button v-else class="btn btn--ghost" @click="update('cancel')">Отменить выгрузку</button>
          <NuxtLink class="btn btn--ghost" to="/account?tab=reports">Мои отчёты</NuxtLink>
        </div>
      </div>
    </div>
  </section>

  <details v-else class="wa wa--list" @toggle.self="open">
    <summary class="wa__summary">{{ exportButtonLabel }} · {{ ids.length }}</summary>
    <div v-if="!accessToken" class="wa__login">
      <NuxtLink to="/login" class="btn btn--ghost" @click="setReturnTo(route.fullPath)">Войти для выгрузки</NuxtLink>
    </div>
    <fieldset v-else class="wa__body" :disabled="busy">
      <p v-if="planLoading || !planReady" class="wa__hint" role="status">Проверяем тариф…</p>
      <div v-else-if="!isPro" class="wa__lock">
        <p><strong>Выгрузка списка доступна на тарифе PRO</strong></p>
        <p>PRO Start или PRO Business: CSV/XLSX (Excel) и PDF, до 500 компаний и 5 000 строк. Файл появится в разделе «Мои отчёты».</p>
        <NuxtLink to="/pricing#pro" class="btn btn--primary wa__action">Открыть PRO</NuxtLink>
      </div>
      <template v-else>
        <div class="wa__fields">
          <span class="wa__label">Поля выгрузки</span>
          <div class="wa__checks">
            <label v-for="(label, key) in options" :key="key" class="wa__check">
              <input v-model="fields" type="checkbox" :value="key">
              <span>{{ label }}</span>
            </label>
          </div>
        </div>
        <div class="wa__formats">
          <label class="wa__field">Формат
            <select v-model="format" aria-label="Формат выгрузки" class="wa__input">
              <option value="csv">CSV (Excel)</option>
              <option value="xlsx">XLSX (Excel)</option>
              <option value="pdf">PDF</option>
            </select>
          </label>
          <button
            type="button"
            class="btn btn--primary wa__action"
            :disabled="!canStartExport"
            @click="create"
          >{{ exportButtonLabel }}</button>
        </div>
        <p class="wa__hint">
          До 500 компаний и до 5 000 строк с учётом сведений об источниках.
          CSV/XLSX открываются в Excel. Файл появится в разделе «Мои отчёты».
        </p>
      </template>
    </fieldset>
    <div class="wa__status">
      <p v-if="busy" role="status" class="wa__hint">Выполняем запрос…</p>
      <p v-if="error" role="alert" class="wa__error">{{ error }}</p>
      <div v-if="job" class="wa__job">
        <p role="status">{{ states[job.status] }} · {{ job.format }} · Выбрано: {{ job.selected_count }} <span v-if="job.expires_at">· Хранение до {{ new Date(job.expires_at).toLocaleString('ru-RU') }}</span></p>
        <p v-if="job.criteria_version || job.fields?.length || job.sort || job.limit" class="wa__hint">
          Снимок выгрузки: правила {{ job.criteria_version || '—' }} · полей: {{ job.fields?.length ?? '—' }} ({{ jobFieldsText }}) · сортировка: {{ job.sort || '—' }} · лимит: {{ job.limit ?? '—' }} · ID: {{ job.selected_count }}
        </p>
        <p v-if="jobFilterText" class="wa__hint">Сохранённые условия: {{ jobFilterText }}</p>
        <p v-if="job.status === 'FAILED' && job.error_message" role="alert" class="wa__error">{{ job.error_message }}</p>
        <p v-if="downloaded" role="status" class="wa__hint">Файл скачан: {{ downloaded.filename }}<span v-if="downloaded.expiresAt"> · доступен до {{ new Date(downloaded.expiresAt).toLocaleString('ru-RU') }}</span></p>
        <div class="wa__job-actions">
          <button v-if="job.status === 'COMPLETED'" class="btn btn--primary" @click="update('download')">Скачать файл</button>
          <button v-else-if="['QUEUED','PROCESSING'].includes(job.status)" class="btn btn--ghost" @click="update()">Обновить статус</button>
          <button v-if="['FAILED','CANCELLED','EXPIRED'].includes(job.status)" class="btn btn--ghost" @click="update('retry')">Повторить выгрузку</button>
          <button v-else class="btn btn--ghost" @click="update('cancel')">Отменить выгрузку</button>
          <NuxtLink class="btn btn--ghost" to="/account?tab=reports">Мои отчёты</NuxtLink>
        </div>
      </div>
    </div>
  </details>
</template>

<style scoped>
.wa {
  min-width: 0;
  margin: 12px 0;
  padding: 16px;
  border: 1px solid var(--desk-field, var(--line, #e2e8f0));
  border-radius: var(--desk-radius, 12px);
  background: #fff;
  color: var(--text, #1e293b);
}
.wa--list { padding: 0 16px; }
.wa__summary { cursor: pointer; padding: 12px 0; font-weight: 600; }
.wa__head { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 8px 12px; margin-bottom: 12px; }
.wa__title { margin: 0; font-family: var(--font-sans); font-size: 18px; font-weight: 600; line-height: 1.3; color: var(--text, #0f172a); }
.wa__lead { margin: 4px 0 0; font-size: 13px; line-height: 1.45; color: var(--text-soft, #475569); }
.wa__body { display: flex; flex-direction: column; gap: 12px; margin: 0; padding: 0; border: 0; min-width: 0; }
.wa__login { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; padding: 12px; border: 1px solid var(--line, #e2e8f0); border-radius: 8px; background: var(--bg-subtle, #f8fafc); }
.wa__login p { margin: 0; font-size: 13.5px; line-height: 1.45; color: var(--text-soft, #475569); }
.wa__fields { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.wa__label { font-size: 12.5px; font-weight: 600; color: var(--text, #334155); }
.wa__checks { display: flex; flex-wrap: wrap; gap: 4px 14px; }
.wa__check { display: inline-flex; align-items: center; gap: 6px; min-height: 36px; font-size: 13px; cursor: pointer; }
.wa__grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px; }
.wa__box { display: flex; flex-direction: column; gap: 8px; min-width: 0; padding: 12px; border: 1px solid var(--line, #e2e8f0); border-radius: 10px; background: var(--surface, #fff); }
.wa__subtitle { margin: 0; font-size: 14px; font-weight: 600; color: var(--text, #0f172a); }
.wa__field { display: flex; flex-direction: column; gap: 4px; font-size: 12.5px; color: var(--text-soft, #475569); min-width: 0; }
.wa__input { min-height: 44px; padding: 0 10px; border: 1px solid var(--line-strong, #cbd5e1); border-radius: 8px; background: #fff; color: var(--text, #0f172a); font: inherit; font-size: 14px; max-width: 100%; }
.wa__formats { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 8px; }
.wa__action { align-self: flex-start; min-height: 44px; }
.wa__hint { margin: 0; font-size: 12.5px; line-height: 1.45; color: var(--text-soft, #475569); }
.wa__ok { margin: 0; font-size: 13px; color: var(--ok, #15803d); }
.wa__error { margin: 0; font-size: 13px; color: var(--bad, #b91c1c); }
.wa__lock { display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; border: 1px solid var(--line, #e2e8f0); border-left: 3px solid var(--brand, #2c63e6); border-radius: 8px; background: var(--bg-subtle, #f8fafc); font-size: 13px; line-height: 1.45; color: var(--text-soft, #475569); }
.wa__lock p { margin: 0; }
.wa__lock strong { color: var(--text, #0f172a); }
.wa__status { display: flex; flex-direction: column; gap: 8px; margin-top: 10px; }
.wa__status:empty { display: none; }
.wa__job { display: flex; flex-direction: column; gap: 6px; padding: 10px 12px; border: 1px solid var(--line, #e2e8f0); border-radius: 8px; background: var(--bg-subtle, #f8fafc); font-size: 13px; }
.wa__job p { margin: 0; }
.wa__job-actions { display: flex; flex-wrap: wrap; gap: 8px; }
@media (max-width: 640px) {
  .wa { padding: 12px; }
  .wa__grid { grid-template-columns: minmax(0, 1fr); }
}
</style>
