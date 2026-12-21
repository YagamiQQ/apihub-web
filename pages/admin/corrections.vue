<script setup lang="ts">
definePageMeta({ middleware: 'admin' })
useHead({ title: 'Обращения «Исправить данные» — ApiHub' })

interface Correction {
  id: string
  subjectKey?: string
  inn?: string
  ogrn?: string
  field?: string
  correctedValue?: string
  previousValue?: string
  previous_value?: string
  basis?: string
  author?: string
  status?: string
  temporary?: boolean
  expiresAt?: string
  response?: string
  createdAt?: string
  updatedAt?: string
}
interface JournalEntry {
  id?: string
  correctionId?: string
  action?: string
  actor?: string
  comment?: string
  createdAt?: string
}

const { api } = useApi()
const { accessToken, expire } = useAuth()
const items = ref<Correction[]>([])
const journal = ref<JournalEntry[]>([])
const detailJournal = ref<JournalEntry[]>([])
const loading = ref(true)
const error = ref('')
const selectedId = ref('')
const selected = ref<Correction | null>(null)
const query = ref('')
const statusFilter = ref('')
const actionBusy = ref('')
const actionMessage = ref('')
const actionError = ref('')
const showCreate = ref(false)

const statusNames: Record<string, string> = {
  RECEIVED: 'Получено', ACCEPTED: 'Принято', APPLIED: 'Применено',
  REJECTED: 'Отклонено', RESTRICTED: 'Ограничено', DELETED: 'Удалено',
}
const fieldNames: Record<string, string> = {
  shortName: 'Краткое наименование', fullName: 'Полное наименование', name: 'Наименование',
  address: 'Адрес', status: 'Статус', statusCode: 'Код статуса', statusDate: 'Дата статуса',
  kpp: 'КПП', okved: 'ОКВЭД', okvedText: 'Вид деятельности', inn: 'ИНН', ogrn: 'ОГРН',
}
const filtered = computed(() => {
  const q = query.value.trim().toLowerCase()
  return items.value.filter(item => {
    if (statusFilter.value && item.status !== statusFilter.value) return false
    if (!q) return true
    return [item.id, item.inn, item.ogrn, item.subjectKey, item.field, item.basis, item.author]
      .some(value => String(value || '').toLowerCase().includes(q))
  })
})

function dateTime(value?: string) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

async function loadList() {
  if (!accessToken.value) return
  loading.value = true
  error.value = ''
  try {
    const data = await api<any>('/api/v1/admin/partycheck/corrections', { cache: 'no-store' })
    const payload = data?.data ?? data
    const list = payload?.items
    if (!Array.isArray(list)) throw new Error()
    items.value = list
    journal.value = Array.isArray(payload?.journal) ? payload.journal : []
    if (selectedId.value) {
      const fresh = list.find((item: Correction) => item.id === selectedId.value)
      if (fresh) selected.value = fresh
    }
  } catch (e: any) {
    if (e?.response?.status === 401) { expire(); return }
    error.value = e?.response?.status === 403 ? 'Недостаточно прав для раздела обращений.' : 'Не удалось загрузить обращения.'
  } finally {
    loading.value = false
  }
}

async function loadDetail(id: string) {
  selectedId.value = id
  actionMessage.value = ''
  actionError.value = ''
  detailJournal.value = []
  try {
    const data = await api<any>(`/api/v1/admin/partycheck/corrections/${encodeURIComponent(id)}`, { cache: 'no-store' })
    const payload = data?.data ?? data
    selected.value = payload?.correction || items.value.find(item => item.id === id) || null
    detailJournal.value = Array.isArray(payload?.journal) ? payload.journal : []
  } catch (e: any) {
    if (e?.response?.status === 401) { expire(); return }
    actionError.value = 'Не удалось загрузить обращение.'
  }
}

const acceptForm = reactive({ basisVerified: false, temporary: false, expiresAt: '' })
const actionComment = ref('')
const respondText = ref('')
const restrictReason = ref('')
const deleteReason = ref('')

function localDateTimeToIso(value: string): string | null {
  if (!value) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return date.toISOString()
}

async function runAction(action: 'accept' | 'apply' | 'respond' | 'restrict' | 'delete' | 'reject') {
  const item = selected.value
  if (!item || actionBusy.value) return
  actionMessage.value = ''
  actionError.value = ''
  const body: Record<string, any> = {}
  if (action === 'accept') {
    if (!acceptForm.basisVerified) {
      actionError.value = 'Подтвердите проверку основания (basisVerified).'
      return
    }
    body.basisVerified = true
    body.temporary = acceptForm.temporary
    if (acceptForm.temporary) {
      const iso = localDateTimeToIso(acceptForm.expiresAt)
      if (!iso) { actionError.value = 'Укажите дату и время окончания временной пометки.'; return }
      body.expiresAt = iso
    }
  } else if (action === 'apply' || action === 'reject') {
    if (actionComment.value.trim()) body.comment = actionComment.value.trim()
  } else if (action === 'respond') {
    if (!respondText.value.trim()) { actionError.value = 'Введите текст ответа пользователю.'; return }
    body.response = respondText.value.trim()
  } else if (action === 'restrict') {
    if (!restrictReason.value.trim()) { actionError.value = 'Укажите причину ограничения.'; return }
    body.reason = restrictReason.value.trim()
  } else if (action === 'delete') {
    if (!deleteReason.value.trim()) { actionError.value = 'Укажите причину удаления.'; return }
    body.reason = deleteReason.value.trim()
  }
  actionBusy.value = action
  try {
    await api(`/api/v1/admin/partycheck/corrections/${encodeURIComponent(item.id)}/${action}`, {
      method: 'POST', body, cache: 'no-store',
    })
    await loadDetail(item.id)
    await loadList()
    actionMessage.value = 'Действие выполнено.'
  } catch (e: any) {
    if (e?.response?.status === 401) { expire(); return }
    const fields = e?.data?.error?.fields
    actionError.value = e?.data?.error?.message || (fields ? Object.values(fields).join('; ') : 'Не удалось выполнить действие.')
  } finally {
    actionBusy.value = ''
  }
}

function onCreated(correction: Record<string, any>) {
  showCreate.value = false
  actionMessage.value = `Обращение № ${correction?.id || '—'} создано.`
  void loadList()
  if (correction?.id) void loadDetail(String(correction.id))
}

onMounted(() => { void loadList() })
</script>

<template>
  <div class="container py-8 space-y-6">
    <header class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 class="text-2xl font-semibold">Обращения «Исправить данные»</h1>
        <p class="text-sm text-slate-600">Приём, проверка основания, ответ, ограничение и удаление. Действия пишутся в журнал.</p>
      </div>
      <div class="flex flex-wrap gap-2">
        <NuxtLink to="/account" class="btn btn--ghost">В кабинет</NuxtLink>
        <button type="button" class="btn btn--primary" @click="showCreate = !showCreate">
          {{ showCreate ? 'Скрыть форму' : 'Новое обращение' }}
        </button>
      </div>
    </header>

    <section v-if="showCreate" class="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
      <h2 class="text-lg font-semibold">Создать обращение от оператора</h2>
      <CorrectionRequestForm endpoint="/api/v1/admin/partycheck/corrections" submit-label="Создать обращение" @submitted="onCreated" />
    </section>

    <div class="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <section class="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div class="flex flex-wrap gap-3 items-end">
          <label class="flex-1 min-w-[180px] text-sm font-semibold">
            Поиск
            <input v-model="query" type="search" class="block mt-1 w-full p-2 border border-slate-300 rounded-lg min-h-11"
              placeholder="Номер, ИНН, ОГРН, поле, основание">
          </label>
          <label class="text-sm font-semibold">
            Статус
            <select v-model="statusFilter" class="block mt-1 p-2 border border-slate-300 rounded-lg min-h-11 bg-white">
              <option value="">Все</option>
              <option v-for="(label, key) in statusNames" :key="key" :value="key">{{ label }}</option>
            </select>
          </label>
          <button type="button" class="btn btn--ghost" @click="loadList">Обновить</button>
        </div>
        <p v-if="loading" role="status">Загружаем обращения…</p>
        <div v-else-if="error" role="alert">{{ error }} <button type="button" class="btn btn--ghost" @click="loadList">Повторить</button></div>
        <p v-else-if="!filtered.length">Обращений нет.</p>
        <ul v-else class="divide-y divide-slate-200">
          <li v-for="item in filtered" :key="item.id">
            <button type="button" class="w-full text-left py-3 min-h-11"
              :aria-pressed="selectedId === item.id"
              :class="{ 'font-semibold': selectedId === item.id }"
              @click="loadDetail(item.id)">
              <span class="block break-all">№ {{ item.id }} · {{ statusNames[item.status || ''] || item.status }}</span>
              <span class="block text-sm text-slate-600 break-all">
                {{ fieldNames[item.field || ''] || item.field }} · {{ item.inn || item.ogrn || item.subjectKey }} · {{ dateTime(item.createdAt) }}
              </span>
            </button>
          </li>
        </ul>
      </section>

      <section class="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <p v-if="actionMessage" role="status" class="text-sm">{{ actionMessage }}</p>
        <p v-if="actionError" role="alert" class="text-sm">{{ actionError }}</p>
        <p v-if="!selected">Выберите обращение слева.</p>
        <template v-else>
          <div class="space-y-1">
            <h2 class="text-lg font-semibold break-all">№ {{ selected.id }}</h2>
            <p class="text-sm">Статус: <strong>{{ statusNames[selected.status || ''] || selected.status }}</strong> · {{ dateTime(selected.createdAt) }}</p>
            <p class="text-sm break-all">Субъект: ИНН {{ selected.inn || '—' }} · ОГРН {{ selected.ogrn || '—' }}<template v-if="selected.subjectKey"> · ключ {{ selected.subjectKey }}</template></p>
            <p class="text-sm break-all">Поле: {{ fieldNames[selected.field || ''] || selected.field }}</p>
            <p v-if="selected.previousValue != null || selected.previous_value != null" class="text-sm break-all">Предыдущее значение: {{ selected.previousValue ?? selected.previous_value }}</p>
            <p class="text-sm break-all">Новое значение: {{ selected.correctedValue || '— (удаление/ограничение)' }}</p>
            <p class="text-sm break-all">Основание: {{ selected.basis || '—' }}</p>
            <p class="text-sm">Автор: {{ selected.author || '—' }}</p>
            <p v-if="selected.response" class="text-sm break-all">Ответ: {{ selected.response }}</p>
            <p v-if="selected.temporary" class="text-sm">Временная пометка до {{ dateTime(selected.expiresAt) }}</p>
          </div>

          <div class="grid gap-4">
            <fieldset class="border border-slate-200 rounded-lg p-3 space-y-2">
              <legend class="font-semibold px-1">Проверка основания (accept)</legend>
              <label class="flex items-center gap-2 min-h-11"><input v-model="acceptForm.basisVerified" type="checkbox"> Основание проверено</label>
              <label class="flex items-center gap-2 min-h-11"><input v-model="acceptForm.temporary" type="checkbox"> Временная пометка</label>
              <label v-if="acceptForm.temporary" class="block text-sm">Действует до
                <input v-model="acceptForm.expiresAt" type="datetime-local" class="block mt-1 p-2 border border-slate-300 rounded-lg min-h-11">
              </label>
              <button type="button" class="btn btn--primary" :disabled="!!actionBusy" @click="runAction('accept')">Принять</button>
            </fieldset>

            <div class="border border-slate-200 rounded-lg p-3 space-y-2">
              <label class="block text-sm font-semibold">Комментарий для apply / reject
                <input v-model="actionComment" type="text" class="block mt-1 w-full p-2 border border-slate-300 rounded-lg min-h-11" maxlength="2000">
              </label>
              <div class="flex flex-wrap gap-2">
                <button type="button" class="btn btn--primary" :disabled="!!actionBusy" @click="runAction('apply')">Применить</button>
                <button type="button" class="btn btn--ghost" :disabled="!!actionBusy" @click="runAction('reject')">Отклонить</button>
              </div>
            </div>

            <div class="border border-slate-200 rounded-lg p-3 space-y-2">
              <label class="block text-sm font-semibold">Ответ пользователю
                <textarea v-model="respondText" rows="2" class="block mt-1 w-full p-2 border border-slate-300 rounded-lg" maxlength="2000" />
              </label>
              <button type="button" class="btn btn--primary" :disabled="!!actionBusy" @click="runAction('respond')">Отправить ответ</button>
            </div>

            <div class="border border-slate-200 rounded-lg p-3 space-y-2">
              <label class="block text-sm font-semibold">Причина ограничения
                <input v-model="restrictReason" type="text" class="block mt-1 w-full p-2 border border-slate-300 rounded-lg min-h-11" maxlength="2000">
              </label>
              <button type="button" class="btn btn--ghost" :disabled="!!actionBusy" @click="runAction('restrict')">Ограничить</button>
            </div>

            <div class="border border-slate-200 rounded-lg p-3 space-y-2">
              <label class="block text-sm font-semibold">Причина удаления
                <input v-model="deleteReason" type="text" class="block mt-1 w-full p-2 border border-slate-300 rounded-lg min-h-11" maxlength="2000">
              </label>
              <button type="button" class="btn btn--ghost" :disabled="!!actionBusy" @click="runAction('delete')">Удалить</button>
            </div>
          </div>

          <div>
            <h3 class="font-semibold">Журнал обращения</h3>
            <p v-if="!detailJournal.length" class="text-sm">Записей нет.</p>
            <ul v-else class="text-sm space-y-1">
              <li v-for="(entry, idx) in detailJournal" :key="entry.id || idx" class="break-all">
                {{ dateTime(entry.createdAt) }} · {{ entry.action }} · {{ entry.actor }}<template v-if="entry.comment"> · {{ entry.comment }}</template>
              </li>
            </ul>
          </div>
        </template>
      </section>
    </div>
  </div>
</template>
