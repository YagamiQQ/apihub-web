<script setup lang="ts">
const { api } = useApi()
const { accessToken, expire } = useAuth()
const items = ref<Array<Record<string, any>>>([])
const loading = ref(true)
const error = ref('')
const showForm = ref(false)
const lastMessage = ref('')
const statusNames: Record<string, string> = {
  RECEIVED: 'Получено', ACCEPTED: 'Принято', APPLIED: 'Применено',
  REJECTED: 'Отклонено', RESTRICTED: 'Ограничено', DELETED: 'Удалено',
}
const fieldNames: Record<string, string> = {
  shortName: 'Краткое наименование', fullName: 'Полное наименование', name: 'Наименование',
  address: 'Адрес', status: 'Статус', statusCode: 'Код статуса', statusDate: 'Дата статуса',
  kpp: 'КПП', okved: 'ОКВЭД', okvedText: 'Вид деятельности', inn: 'ИНН', ogrn: 'ОГРН',
}
let seq = 0
function dateTime(value?: string) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}
async function load() {
  const token = accessToken.value
  if (!token) return
  const current = ++seq
  loading.value = true
  error.value = ''
  try {
    const data = await api<any>('/api/v1/party/corrections', { cache: 'no-store' })
    if (current !== seq || token !== accessToken.value) return
    const list = data?.data?.items ?? data?.items
    if (!Array.isArray(list)) throw new Error()
    items.value = list
  } catch (e: any) {
    if (current !== seq) return
    if (e?.response?.status === 401) { expire(); return }
    error.value = 'Не удалось загрузить обращения.'
  } finally {
    if (current === seq) loading.value = false
  }
}
function onSubmitted(correction: Record<string, any>) {
  showForm.value = false
  lastMessage.value = `Обращение № ${correction?.id || '—'} принято.`
  void load()
}
watch(accessToken, token => {
  seq++
  items.value = []
  if (token) void load()
}, { flush: 'sync' })
onMounted(() => { if (accessToken.value) void load(); else loading.value = false })
</script>

<template>
  <section id="corrections" class="space-y-3">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h3 class="font-semibold">Обращения «Исправить данные»</h3>
      <button type="button" class="btn btn--ghost" @click="showForm = !showForm">
        {{ showForm ? 'Скрыть форму' : 'Новое обращение' }}
      </button>
    </div>
    <p v-if="lastMessage" role="status" class="text-sm">{{ lastMessage }}</p>
    <div v-if="showForm" class="p-4 rounded-lg border border-slate-200">
      <CorrectionRequestForm @submitted="onSubmitted" />
    </div>
    <p class="text-sm text-slate-600">
      Опишите ошибку и основание. Ответ и статус появятся только в вашем кабинете.
    </p>
    <p v-if="loading" role="status">Загружаем обращения…</p>
    <div v-else-if="error" role="alert">{{ error }} <button type="button" class="btn btn--ghost" @click="load">Повторить</button></div>
    <p v-else-if="!items.length">Обращений пока нет.</p>
    <ul v-else class="divide-y divide-slate-200">
      <li v-for="item in items" :key="item.id" class="py-3 space-y-1">
        <div class="flex flex-wrap justify-between gap-2">
          <strong>№ {{ item.id }}</strong>
          <span>{{ statusNames[item.status] || item.status || 'Статус не указан' }}</span>
        </div>
        <p class="text-sm">Поле: {{ fieldNames[item.field] || item.field }} · {{ dateTime(item.createdAt || item.created_at) }}</p>
        <p v-if="item.correctedValue" class="text-sm break-all">Новое значение: {{ item.correctedValue }}</p>
        <p class="text-sm break-all">Основание: {{ item.basis }}</p>
        <p v-if="item.response" class="text-sm">Ответ: {{ item.response }}</p>
        <p v-if="item.temporary" class="text-sm">Временная пометка до {{ dateTime(item.expiresAt || item.expires_at) }}</p>
      </li>
    </ul>
  </section>
</template>
