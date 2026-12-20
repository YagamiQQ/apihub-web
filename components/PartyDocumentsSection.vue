<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { type PartyCheck, formatDateRu, formatDateTimeRu, formatNumberRu } from '~/utils/party-report'

const props = defineProps<{
  report: PartyCheck
  companyId?: string
}>()

const { accessToken, expire } = useAuth()
const { openLogin } = useAuthModal()
const route = useRoute()

const identifier = computed(() => String(props.report.inn || props.report.ogrn || props.companyId || '').trim())
const egrul = computed(() => props.report.sections?.egrul || null)
const publicFields = computed<Record<string, string>>(() => {
  const out: Record<string, string> = {}
  for (const field of egrul.value?.public_fields || []) {
    if (field?.key && field.value !== undefined && field.value !== null) out[field.key] = String(field.value)
  }
  return out
})
const sliceDate = computed(() => String(egrul.value?.as_of || publicFields.value.slice_date || '').trim())
const checkedAt = computed(() => String(props.report.checked_at || '').trim())
const sourceVersion = computed(() => String(egrul.value?.source || 'egrul'))

const formats = [
  { key: 'csv', label: 'CSV', desc: 'Таблица для проверки и сверки' },
  { key: 'xlsx', label: 'XLSX', desc: 'Книга Excel с теми же значениями' },
  { key: 'pdf', label: 'PDF', desc: 'Печатный отчёт ApiHub' },
] as const

const busy = ref('')
const message = ref('')
const error = ref('')
const errorStatus = ref<number | null>(null)
let controller: AbortController | null = null

function fileName(format: string, disposition: string | null): string {
  if (disposition) {
    const utf = disposition.match(/filename\*=UTF-8''([^;]+)/i)
    if (utf?.[1]) {
      try { return decodeURIComponent(utf[1].replace(/["']/g, '')) } catch { /* fall through */ }
    }
    const plain = disposition.match(/filename="?([^";]+)"?/i)
    if (plain?.[1]) return plain[1]
  }
  const datePart = sliceDate.value ? `-${sliceDate.value.slice(0, 10)}` : ''
  return `apihub-party-${identifier.value || 'company'}${datePart}.${format}`
}

async function download(format: typeof formats[number]['key']) {
  if (busy.value || !identifier.value) return
  busy.value = format
  message.value = ''
  error.value = ''
  errorStatus.value = null
  controller?.abort()
  const local = new AbortController()
  controller = local
  const headers: Record<string, string> = { Accept: '*/*' }
  if (accessToken.value) headers.Authorization = `Bearer ${accessToken.value}`
  try {
    const response = await fetch(`/api/v1/party/${encodeURIComponent(identifier.value)}/export?format=${format}`, {
      headers,
      signal: local.signal,
      cache: 'no-store',
    })
    if (local.signal.aborted) return
    if (!response.ok) {
      errorStatus.value = response.status
      if (response.status === 401) {
        if (accessToken.value) expire()
        else openLogin(route.fullPath)
        error.value = 'Войдите в аккаунт, чтобы скачать отчёт.'
        return
      }
      if (response.status === 402) error.value = 'Лимит проверок исчерпан — оформите тариф или пополните баланс.'
      else if (response.status === 403) error.value = 'Выгрузка в этом формате недоступна на текущем тарифе.'
      else if (response.status === 429) error.value = 'Слишком много запросов. Повторите через минуту.'
      else if (response.status === 503) error.value = 'Сервис выгрузки временно недоступен. Повторите попытку позже.'
      else if (response.status === 400) error.value = 'Некорректный формат или параметры выгрузки.'
      else error.value = `Не удалось сформировать файл (ошибка ${response.status}). Повторите попытку.`
      return
    }
    const blob = await response.blob()
    if (local.signal.aborted) return
    if (!blob.size) throw new Error('empty')
    const name = fileName(format, response.headers.get('content-disposition'))
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = name
    document.body.append(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(link.href), 30000)
    message.value = `Файл ${name} сформирован и скачан.`
  } catch (e: any) {
    if (e?.name === 'AbortError') return
    error.value = 'Не удалось скачать файл. Проверьте подключение и повторите попытку.'
  } finally {
    if (controller === local) controller = null
    if (busy.value === format) busy.value = ''
  }
}

onBeforeUnmount(() => {
  controller?.abort()
  controller = null
})
</script>

<template>
  <section id="documents" class="pds" aria-labelledby="pds-title">
    <header class="pds__head">
      <div>
        <h2 id="pds-title" class="pds__title">Документы и выгрузка</h2>
        <p class="pds__lead">
          Собственный отчёт ApiHub по данным на дату среза. Это не официальная выписка из ЕГРЮЛ.
        </p>
      </div>
      <StatusBadge label="Отчёт ApiHub" tone="brand" />
    </header>

    <dl class="pds__meta">
      <div>
        <dt>Идентификатор</dt>
        <dd class="pds__mono">
          {{ report.inn ? `ИНН ${report.inn}` : '' }}<template v-if="report.inn && report.ogrn"> · </template>{{ report.ogrn ? `${report.identity?.type === 'INDIVIDUAL' ? 'ОГРНИП' : 'ОГРН'} ${report.ogrn}` : '' }}
        </dd>
      </div>
      <div>
        <dt>Дата среза</dt>
        <dd>{{ sliceDate ? formatDateRu(sliceDate) : 'Дата не указана' }}</dd>
      </div>
      <div>
        <dt>Момент проверки</dt>
        <dd>{{ checkedAt ? formatDateTimeRu(checkedAt) : 'Не указан' }}</dd>
      </div>
      <div>
        <dt>Правила</dt>
        <dd>{{ report.rules_version || '—' }}</dd>
      </div>
    </dl>

    <ul class="pds__formats">
      <li v-for="fmt in formats" :key="fmt.key" class="pds__format">
        <div class="pds__format-copy">
          <strong>{{ fmt.label }}</strong>
          <span>{{ fmt.desc }}</span>
        </div>
        <button
          type="button"
          class="pds__btn"
          :disabled="!!busy || !identifier"
          :aria-busy="busy === fmt.key ? 'true' : undefined"
          :aria-label="`Скачать отчёт ApiHub в формате ${fmt.label}`"
          @click="download(fmt.key)"
        >
          {{ busy === fmt.key ? 'Формируем…' : `Скачать ${fmt.label}` }}
        </button>
      </li>
    </ul>

    <p v-if="message" class="pds__ok" role="status">{{ message }}</p>
    <p v-if="error" class="pds__error" role="alert">
      {{ error }}
      <NuxtLink v-if="errorStatus === 402 || errorStatus === 403" to="/pricing" class="pds__link">Открыть тарифы</NuxtLink>
    </p>

    <div class="pds__official">
      <h3 class="pds__subtitle">Официальные сведения ФНС</h3>
      <p>
        Официальную выписку из ЕГРЮЛ/ЕГРИП можно запросить на сайте ФНС. Карточка и файл ApiHub
        показывают доступные сведения с источником и датой среза и не заменяют официальный документ.
      </p>
      <a href="https://egrul.nalog.ru/" target="_blank" rel="noopener noreferrer" class="pds__link">
        Открыть сервис выписок ЕГРЮЛ ФНС
      </a>
    </div>

    <p class="pds__note">
      Доступные поля: {{ formatNumberRu((egrul?.public_fields || []).length) }} публичных полей ЕГРЮЛ,
      источник: {{ sourceVersion }}. Закрытые и неопубликованные сведения в файл не попадают.
    </p>
  </section>
</template>

<style scoped>
.pds { display: flex; flex-direction: column; gap: 14px; min-width: 0; padding: 16px; border: 1px solid var(--line); border-radius: var(--radius-lg); background: var(--surface); }
.pds__head { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 10px; align-items: flex-start; }
.pds__title { margin: 0 0 4px; color: var(--text); font-size: 20px; font-weight: 600; line-height: 1.25; }
.pds__lead { margin: 0; color: var(--text-soft); font-size: 13.5px; line-height: 1.5; max-width: 70ch; }
.pds__meta { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 8px 16px; margin: 0; padding: 12px 0; border-block: 1px solid var(--line); }
.pds__meta dt { color: var(--text-mute); font-size: 12px; }
.pds__meta dd { margin: 2px 0 0; color: var(--text); font-size: 14px; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.pds__mono { font-family: var(--font-mono); font-size: 13px; }
.pds__formats { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 10px; margin: 0; padding: 0; list-style: none; }
.pds__format { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; padding: 10px 12px; border: 1px solid var(--line); border-radius: 8px; }
.pds__format-copy { display: flex; flex-direction: column; gap: 2px; min-width: 0; font-size: 13px; }
.pds__format-copy span { color: var(--text-soft); font-size: 12.5px; }
.pds__btn { min-height: 44px; padding: 0 14px; border: 1px solid var(--brand); border-radius: 8px; background: var(--brand); color: var(--on-brand); font: inherit; font-size: 13.5px; font-weight: 600; cursor: pointer; }
.pds__btn:disabled { opacity: .65; cursor: wait; }
.pds__btn:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 2px; }
.pds__ok { margin: 0; color: var(--ok); font-size: 13px; }
.pds__error { margin: 0; color: var(--bad); font-size: 13px; line-height: 1.45; }
.pds__link { color: var(--brand); text-decoration: underline; text-underline-offset: 2px; }
.pds__official { display: flex; flex-direction: column; gap: 6px; padding: 12px; border: 1px solid var(--line); border-radius: 8px; background: var(--bg-subtle); font-size: 13px; line-height: 1.5; color: var(--text-soft); }
.pds__official p { margin: 0; }
.pds__subtitle { margin: 0; color: var(--text); font-size: 14px; font-weight: 600; }
.pds__note { margin: 0; color: var(--text-mute); font-size: 12.5px; line-height: 1.5; }
@media (max-width: 560px) { .pds { padding: 12px; } .pds__formats { grid-template-columns: minmax(0, 1fr); } .pds__format { align-items: stretch; flex-direction: column; } }
</style>
