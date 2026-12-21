<script setup lang="ts">
useHead({
  title: 'Мониторинг организаций — ApiHub',
  meta: [
    {
      name: 'description',
      content: 'Мониторинг изменений организаций: подписки на контрагентов по ИНН, события изменений ЕГРЮЛ и ручная проверка.',
    },
  ],
})

interface MonitoringSubscription {
  id?: string
  user_id?: string
  inn?: string | null
  ogrn?: string | null
  name?: string | null
  email?: string | null
  created_at?: string | null
  active?: boolean
  paused?: boolean
  status?: 'ACTIVE' | 'PAUSED' | 'INACTIVE' | string
  last_checked_at?: string | null
  last_event_at?: string | null
  last_successful_at?: string | null
  source_available?: boolean | null
  source_error?: string | null
  event_types?: string[] | null
  effective_event_types?: string[] | null
  supported_event_types?: string[] | null
  limit?: number | null
}

interface MonitoringEvent {
  version?: string
  id?: string
  subscription_id?: string
  inn?: string
  type?: string
  title?: string
  description?: string
  date?: string
  source?: string
  before?: string | null
  after?: string | null
  details?: Record<string, unknown> | null
  created_at?: string | null
  notified?: boolean
  notification_status?: string | null
  skip_reason?: string | null
  subscription_status?: string | null
  subscription_paused?: boolean | null
  event_types?: string[] | null
  limit?: number | null
  last_successful_at?: string | null
  source_available?: boolean | null
  source_error?: string | null
}

interface MonitoringPollResult {
  polled_at?: string
  subscriptions_checked?: number
  events_created?: number
  errors?: Record<string, string> | null
}

const { accessToken, user, fetchMe, isAdmin, expire } = useAuth()
const route = useRoute()
const { openLogin } = useAuthModal()

type PageState = 'idle' | 'loading' | 'ready' | 'unauth' | 'forbidden' | 'error'

const pageState = ref<PageState>('idle')
const pageError = ref('')
const subscriptions = ref<MonitoringSubscription[]>([])
const search = ref('')
const filtered = computed(() => {
  const q = search.value.trim().toLocaleLowerCase('ru')
  return subscriptions.value.filter(sub => [sub.name, sub.inn, sub.ogrn].some(v => v?.toLocaleLowerCase('ru').includes(q)) || !q)
})
const actionBusy = ref<string | null>(null)
const actionMessage = ref('')
const actionError = ref('')
const checkingKey = ref<string | null>(null)
const listLimit = ref<number | null>(null)
const settingsOpen = ref<Record<string, boolean>>({})
const typeDrafts = ref<Record<string, string[]>>({})
const typesBusy = ref<string | null>(null)
const typesMessage = ref<Record<string, string>>({})
const typesError = ref<Record<string, string>>({})
const eventsOpen = ref<Record<string, boolean>>({})
const eventsByKey = ref<Record<string, MonitoringEvent[]>>({})
const eventsState = ref<Record<string, 'idle' | 'loading' | 'ready' | 'error'>>({})
const eventsError = ref<Record<string, string>>({})
let loadSeq = 0

const EVENT_TYPE_LABELS: Record<string, string> = {
  MANAGER_CHANGED: 'Смена руководителя',
  ADDRESS_CHANGED: 'Смена адреса',
  CAPITAL_CHANGED: 'Изменение уставного капитала',
  FOUNDER_CHANGED: 'Изменение состава учредителей',
  OKVED_CHANGED: 'Изменение ОКВЭД',
  STATUS_CHANGED: 'Изменение статуса',
  NAME_CHANGED: 'Смена наименования',
  LICENSES_CHANGED: 'Изменение лицензий',
  EGRUL_CHANGE: 'Изменение ЕГРЮЛ',
  CORRECTION: 'Исправление данных',
  DELETION: 'Исключение из ЕГРЮЛ',
  CHANGES: 'Изменение организации',
}

const SOURCE_ERROR_LABELS: Record<string, string> = {
  NOT_CONFIGURED: 'организация не найдена в ЕГРЮЛ или источник не настроен',
  PROVIDER_UNAVAILABLE: 'провайдер временно недоступен',
  UNAVAILABLE: 'сервис-источник недоступен',
  TIMEOUT: 'превышено время ожидания ответа источника',
}

const monitoringLimit = computed<number | null>(() => {
  if (typeof listLimit.value === 'number' && listLimit.value > 0) return listLimit.value
  const values = subscriptions.value
    .map(sub => (typeof sub.limit === 'number' ? sub.limit : Number(sub.limit)))
    .filter(value => Number.isFinite(value) && value > 0)
  return values.length ? Math.max(...values) : null
})

function subKey(sub: MonitoringSubscription): string {
  return String(sub.inn || sub.ogrn || sub.id || '')
}

function subTitle(sub: MonitoringSubscription): string {
  return sub.name || (sub.inn ? `Организация ИНН ${sub.inn}` : sub.ogrn ? `Организация ОГРН ${sub.ogrn}` : 'Организация')
}

function statusOf(sub: MonitoringSubscription): 'ACTIVE' | 'PAUSED' | 'INACTIVE' {
  const raw = String(sub.status || '').toUpperCase()
  if (raw === 'ACTIVE' || raw === 'PAUSED' || raw === 'INACTIVE') return raw
  if (sub.active === false) return 'INACTIVE'
  if (sub.paused) return 'PAUSED'
  return 'ACTIVE'
}
function isPaused(sub: MonitoringSubscription): boolean {
  return statusOf(sub) === 'PAUSED'
}
function statusLabel(sub: MonitoringSubscription): string {
  const status = statusOf(sub)
  if (status === 'PAUSED') return 'на паузе'
  if (status === 'INACTIVE') return 'неактивна'
  return 'активна'
}
function statusBadgeClass(sub: MonitoringSubscription): string {
  const status = statusOf(sub)
  if (status === 'ACTIVE') return 'mon-badge--ok'
  if (status === 'PAUSED') return 'mon-badge--warn'
  return 'mon-badge--muted'
}
function sourceErrorText(error?: string | null): string {
  const raw = String(error || '').trim()
  if (!raw) return 'данные не подтверждены источником'
  const upper = raw.toUpperCase()
  const label = SOURCE_ERROR_LABELS[upper]
  if (label) return label
  for (const [key, value] of Object.entries(SOURCE_ERROR_LABELS)) {
    if (upper.includes(key)) return value
  }
  return 'данные не подтверждены источником'
}
function subscriptionStatusText(value?: string | null): string {
  const raw = String(value || '').toUpperCase()
  if (raw === 'PAUSED') return 'на паузе'
  if (raw === 'INACTIVE') return 'неактивна'
  if (raw === 'ACTIVE') return 'активна'
  return String(value || '')
}
function notificationLabel(ev: MonitoringEvent): string {
  const status = String(ev.notification_status || '').toUpperCase()
  if (status === 'SKIPPED') {
    const reasonRaw = String(ev.skip_reason || '').toUpperCase()
    const reason = reasonRaw === 'SUBSCRIPTION_PAUSED'
      ? 'подписка на паузе'
      : reasonRaw === 'EVENT_TYPE_DISABLED'
        ? 'тип события отключён'
        : String(ev.skip_reason || '')
    return `уведомление не отправлено${reason ? ` (${reason})` : ''}`
  }
  if (status === 'DELIVERED' || status === 'SENT' || status === 'SUCCESS') return 'уведомление отправлено'
  if (status === 'PENDING') return 'уведомление ожидает отправки'
  if (status === 'FAILED' || status === 'ERROR') return 'ошибка отправки уведомления'
  if (typeof ev.notified === 'boolean') return ev.notified ? 'уведомление отправлено' : 'уведомление ожидает отправки'
  return ''
}

function supportedTypes(sub: MonitoringSubscription): string[] {
  const raw = Array.isArray(sub.supported_event_types) ? sub.supported_event_types : []
  const list = raw
    .map(type => String(type || '').trim().toUpperCase())
    .filter((type, index, arr) => Boolean(type) && arr.indexOf(type) === index)
  return list.length ? list : Object.keys(EVENT_TYPE_LABELS)
}
function effectiveTypes(sub: MonitoringSubscription): string[] {
  const supported = supportedTypes(sub)
  if (Array.isArray(sub.event_types) && sub.event_types.length) {
    const selected = sub.event_types.map(type => String(type || '').trim().toUpperCase())
    const result = supported.filter(type => selected.includes(type))
    return result.length ? result : selected
  }
  if (Array.isArray(sub.effective_event_types) && sub.effective_event_types.length) {
    const effective = sub.effective_event_types.map(type => String(type || '').trim().toUpperCase())
    const result = supported.filter(type => effective.includes(type))
    if (result.length) return result
  }
  return [...supported]
}
function draftTypes(sub: MonitoringSubscription): string[] {
  return typeDrafts.value[subKey(sub)] || effectiveTypes(sub)
}
function isTypeChecked(sub: MonitoringSubscription, type: string): boolean {
  return draftTypes(sub).includes(type)
}
function toggleDraftType(sub: MonitoringSubscription, type: string) {
  const key = subKey(sub)
  if (!key) return
  const current = draftTypes(sub)
  const next = current.includes(type) ? current.filter(item => item !== type) : [...current, type]
  const order = supportedTypes(sub)
  typeDrafts.value = {
    ...typeDrafts.value,
    [key]: [...order.filter(item => next.includes(item)), ...next.filter(item => !order.includes(item))],
  }
  typesMessage.value = { ...typesMessage.value, [key]: '' }
  typesError.value = { ...typesError.value, [key]: '' }
}
function selectAllTypes(sub: MonitoringSubscription) {
  const key = subKey(sub)
  if (!key) return
  typeDrafts.value = { ...typeDrafts.value, [key]: [...supportedTypes(sub)] }
  typesMessage.value = { ...typesMessage.value, [key]: '' }
  typesError.value = { ...typesError.value, [key]: '' }
}
function toggleSettings(sub: MonitoringSubscription) {
  const key = subKey(sub)
  if (!key) return
  const open = !settingsOpen.value[key]
  settingsOpen.value = { ...settingsOpen.value, [key]: open }
  if (open) {
    typeDrafts.value = { ...typeDrafts.value, [key]: effectiveTypes(sub) }
    typesMessage.value = { ...typesMessage.value, [key]: '' }
    typesError.value = { ...typesError.value, [key]: '' }
  }
}
function eventTypeLabel(type?: string): string {
  const key = String(type || '').toUpperCase()
  return EVENT_TYPE_LABELS[key] || type || 'Событие'
}

interface EventDiffRow {
  field: string
  before: string
  after: string
}

const DIFF_FIELD_LABELS: Record<string, string> = {
  address: 'Адрес',
  manager: 'Руководитель',
  director: 'Руководитель',
  founder: 'Учредитель',
  founders: 'Учредители',
  status: 'Статус',
  name: 'Наименование',
  shortname: 'Наименование',
  capital: 'Уставный капитал',
  okved: 'ОКВЭД',
  position: 'Должность',
  role: 'Должность',
  license: 'Лицензия',
  licenses: 'Лицензии',
  phone: 'Телефон',
  email: 'Email',
  site: 'Сайт',
  website: 'Сайт',
  value: 'Значение',
}

function diffFieldLabel(key: string): string {
  const raw = String(key || '').trim()
  if (!raw) return 'Значение'
  if (/[а-яё]/i.test(raw)) return raw
  const normalized = raw.replace(/[_\-\s]/g, '').toLowerCase()
  return DIFF_FIELD_LABELS[normalized] || raw
}

function parseMaybeJson(value: unknown): unknown {
  if (typeof value !== 'string') return value
  const text = value.trim()
  if (!text || !/^[\[{]/.test(text)) return value
  try { return JSON.parse(text) } catch { return value }
}

function diffScalar(value: unknown): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  try { return JSON.stringify(value) } catch { return String(value) }
}

function normalizeDiffRows(beforeRaw: unknown, afterRaw: unknown): EventDiffRow[] {
  const before = parseMaybeJson(beforeRaw)
  const after = parseMaybeJson(afterRaw)
  if (
    before && after
    && typeof before === 'object' && typeof after === 'object'
    && !Array.isArray(before) && !Array.isArray(after)
  ) {
    const keys = Array.from(new Set([...Object.keys(before as object), ...Object.keys(after as object)]))
    return keys
      .map(key => ({
        field: diffFieldLabel(key),
        before: diffScalar((before as Record<string, unknown>)[key]),
        after: diffScalar((after as Record<string, unknown>)[key]),
      }))
      .filter(row => row.before || row.after)
  }
  const beforeText = diffScalar(before)
  const afterText = diffScalar(after)
  if (!beforeText && !afterText) return []
  return [{ field: 'Значение', before: beforeText, after: afterText }]
}

function parseDescriptionDiff(text: string): EventDiffRow[] {
  const raw = String(text || '').trim()
  if (!raw) return []
  const arrow = raw.match(/^(.+?)\s*(?:→|->|=>)\s*(.+)$/)
  if (arrow) return [{ field: 'Значение', before: arrow[1].trim(), after: arrow[2].trim() }]
  const wasBecame = raw.match(/было\s*[:—-]?\s*(.+?)[;,]\s*стало\s*[:—-]?\s*(.+)$/i)
  if (wasBecame) return [{ field: 'Значение', before: wasBecame[1].trim(), after: wasBecame[2].trim() }]
  return []
}

function eventDiffRows(ev: MonitoringEvent): EventDiffRow[] {
  const details = ev.details && typeof ev.details === 'object' ? ev.details as Record<string, any> : {}
  const raw = ev as unknown as Record<string, any>
  const before = raw.before ?? details.before ?? details.old ?? details.oldValue ?? details.old_value
    ?? details.previous ?? details.previousValue ?? details.previous_value ?? details.from
  const after = raw.after ?? details.after ?? details.new ?? details.newValue ?? details.new_value
    ?? details.current ?? details.currentValue ?? details.current_value ?? details.to
  if (before !== undefined || after !== undefined) {
    const rows = normalizeDiffRows(before, after)
    if (rows.length) return rows
  }
  const changes = details.changes ?? details.fieldChanges ?? details.field_changes ?? details.diff
  if (Array.isArray(changes)) {
    const rows = changes
      .map((item: any) => {
        if (!item || typeof item !== 'object') return null
        const field = diffFieldLabel(String(item.field ?? item.label ?? item.name ?? item.key ?? 'Значение'))
        const beforeText = diffScalar(item.before ?? item.old ?? item.from ?? item.previous ?? item.old_value ?? '')
        const afterText = diffScalar(item.after ?? item.new ?? item.to ?? item.current ?? item.new_value ?? '')
        if (!beforeText && !afterText) return null
        return { field, before: beforeText, after: afterText }
      })
      .filter((row): row is EventDiffRow => Boolean(row))
    if (rows.length) return rows
  }
  return parseDescriptionDiff(ev.description || details.original_description || '')
}

function formatDateTime(value?: string | null): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function authHeaders(json = false): Record<string, string> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (accessToken.value) headers.Authorization = `Bearer ${accessToken.value}`
  if (json) headers['Content-Type'] = 'application/json'
  return headers
}

async function parseError(response: Response): Promise<{ raw: string; code?: string }> {
  try {
    const json: any = await response.json()
    const err = json?.error && typeof json.error === 'object' ? json.error : json
    const code = err?.code ?? json?.code
    const messages: Record<string,string> = {
      '-3316': 'Проверьте выбранные типы событий.',
      '-3317': 'Подписка не найдена или уже отключена.',
      '-3314': 'Достигнут лимит подписок.',
    }
    return {
      raw: messages[String(code)] || '',
      code: code != null ? String(code) : undefined,
    }
  } catch {
    return { raw: '' }
  }
}

function extractSubscription(json: any): Partial<MonitoringSubscription> | null {
  const payload = json?.data ?? json
  const sub = payload?.subscription ?? payload
  return sub && typeof sub === 'object' && !Array.isArray(sub) ? sub : null
}

async function loadSubscriptions(silent = false) {
  if (!accessToken.value) {
    pageState.value = 'unauth'
    subscriptions.value = []
    listLimit.value = null
    return
  }
  const seq = ++loadSeq
  if (!silent) {
    pageState.value = 'loading'
    pageError.value = ''
  }
  const fail = (message: string) => {
    if (silent) actionError.value = message
    else {
      pageState.value = 'error'
      pageError.value = message
    }
  }
  try {
    const response = await fetch('/api/v1/party/monitoring', {
      headers: authHeaders(),
    })
    if (seq !== loadSeq) return
    if (response.status === 401) {
      expire()
      pageState.value = 'unauth'
      subscriptions.value = []
      return
    }
    if (response.status === 402) {
      fail('Лимит мониторинга исчерпан. Проверьте условия тарифа в кабинете.')
      return
    }
    if (response.status === 403) {
      if (silent) actionError.value = 'Мониторинг доступен только в PRO.'
      else {
        pageState.value = 'forbidden'
        subscriptions.value = []
      }
      return
    }
    if (response.status === 429) {
      fail('Слишком много запросов. Повторите попытку позже.')
      return
    }
    if (response.status === 503) {
      fail('Сервис мониторинга временно недоступен. Повторите попытку позже.')
      return
    }
    if (!response.ok) {
      const detail = await parseError(response)
      if (seq !== loadSeq) return
      fail(`Не удалось загрузить подписки: сервис вернул ошибку ${response.status}${detail.raw ? ` (${detail.raw})` : ''}. Повторите попытку.`)
      return
    }
    const json = await response.json().catch(() => null)
    const payload = json?.data ?? json
    if (seq !== loadSeq) return
    const list = Array.isArray(payload) ? payload : payload?.subscriptions
    if (!Array.isArray(list)) throw new Error()
    subscriptions.value = list as MonitoringSubscription[]
    const payloadLimit = payload && !Array.isArray(payload) ? Number(payload.limit) : NaN
    if (Number.isFinite(payloadLimit) && payloadLimit > 0) listLimit.value = payloadLimit
    else {
      const values = subscriptions.value
        .map(sub => (typeof sub.limit === 'number' ? sub.limit : Number(sub.limit)))
        .filter(value => Number.isFinite(value) && value > 0)
      listLimit.value = values.length ? Math.max(...values) : null
    }
    typeDrafts.value = {}
    pageState.value = 'ready'
    const subject = route.query.subject
    if (typeof subject === 'string' && /^\d{10,15}$/.test(subject)) {
      const match = subscriptions.value.find(s => s.inn === subject || s.ogrn === subject)
      if (match && !eventsOpen.value[subKey(match)]) {
        search.value = subject
        toggleEvents(match)
      }
    }
  } catch {
    if (seq !== loadSeq) return
    fail('Не удалось загрузить подписки. Проверьте подключение к интернету и повторите попытку.')
  }
}

async function loadEvents(sub: MonitoringSubscription) {
  const owner = accessToken.value
  const key = subKey(sub)
  if (!key) return
  eventsState.value = { ...eventsState.value, [key]: 'loading' }
  eventsError.value = { ...eventsError.value, [key]: '' }
  const identifier = sub.inn || sub.ogrn || key
  try {
    const response = await fetch(`/api/v1/party/monitoring/${encodeURIComponent(identifier)}/events`, {
      headers: authHeaders(),
    })
    if (owner !== accessToken.value) return
    if (response.status === 401) {
      expire()
      pageState.value = 'unauth'
      return
    }
    if (response.status === 403 || response.status === 402) {
      eventsState.value = { ...eventsState.value, [key]: 'error' }
      eventsError.value = { ...eventsError.value, [key]: response.status === 402 ? 'Лимит мониторинга исчерпан.' : 'События мониторинга доступны в PRO.' }
      return
    }
    if (response.status === 404) {
      eventsState.value = { ...eventsState.value, [key]: 'error' }
      eventsError.value = { ...eventsError.value, [key]: 'Подписка не найдена или уже отключена.' }
      return
    }
    if (response.status === 429 || response.status === 503) {
      eventsState.value = { ...eventsState.value, [key]: 'error' }
      eventsError.value = {
        ...eventsError.value,
        [key]: response.status === 429
          ? 'Слишком много запросов. Повторите попытку позже.'
          : 'Сервис мониторинга временно недоступен. Повторите попытку позже.',
      }
      return
    }
    if (!response.ok) {
      eventsState.value = { ...eventsState.value, [key]: 'error' }
      eventsError.value = { ...eventsError.value, [key]: 'Не удалось загрузить события. Повторите попытку.' }
      return
    }
    const json = await response.json().catch(() => null)
    const payload = json?.data ?? json
    if (owner !== accessToken.value) return
    const list = Array.isArray(payload) ? payload : payload?.events
    if (!Array.isArray(list)) throw new Error()
    eventsByKey.value = { ...eventsByKey.value, [key]: list as MonitoringEvent[] }
    eventsState.value = { ...eventsState.value, [key]: 'ready' }
  } catch {
    if (owner !== accessToken.value) return
    eventsState.value = { ...eventsState.value, [key]: 'error' }
    eventsError.value = { ...eventsError.value, [key]: 'Не удалось загрузить события. Проверьте подключение и повторите.' }
  }
}

function toggleEvents(sub: MonitoringSubscription) {
  const key = subKey(sub)
  if (!key) return
  const open = !eventsOpen.value[key]
  eventsOpen.value = { ...eventsOpen.value, [key]: open }
  if (open && eventsState.value[key] !== 'ready' && eventsState.value[key] !== 'loading') {
    void loadEvents(sub)
  }
}

async function togglePause(sub: MonitoringSubscription) {
  const owner = accessToken.value
  const key = subKey(sub)
  if (!key || actionBusy.value) return
  const identifier = sub.inn || sub.ogrn || key
  const nextPaused = !isPaused(sub)
  actionBusy.value = `pause:${key}`
  actionMessage.value = ''
  actionError.value = ''
  try {
    const response = await fetch(`/api/v1/party/monitoring/${encodeURIComponent(identifier)}`, {
      method: 'PATCH',
      headers: authHeaders(true),
      body: JSON.stringify({ paused: nextPaused }),
    })
    if (owner !== accessToken.value) return
    if (response.status === 401) {
      expire()
      pageState.value = 'unauth'
      return
    }
    if (!response.ok) {
      const detail = await parseError(response)
      if (response.status === 402) actionError.value = 'Лимит мониторинга исчерпан. Проверьте условия тарифа в кабинете.'
      else if (response.status === 403) actionError.value = 'Управление подпиской доступно только в PRO.'
      else if (response.status === 404) actionError.value = 'Подписка не найдена или уже отключена.'
      else if (response.status === 409) actionError.value = 'Достигнут лимит подписок на текущем тарифе.'
      else if (response.status === 429) actionError.value = 'Слишком много запросов. Повторите попытку позже.'
      else if (response.status === 503) actionError.value = 'Сервис мониторинга временно недоступен. Повторите попытку позже.'
      else if (response.status === 400) actionError.value = detail.raw ? `Некорректные настройки подписки: ${detail.raw}` : 'Некорректные настройки подписки.'
      else actionError.value = `Не удалось изменить состояние подписки: сервис вернул ошибку ${response.status}${detail.raw ? ` (${detail.raw})` : ''}.`
      return
    }
    const json = await response.json().catch(() => null)
    if (owner !== accessToken.value) return
    const patch = extractSubscription(json) || {}
    const item = subscriptions.value.find(candidate => subKey(candidate) === key)
    let updatedSub: MonitoringSubscription | null = null
    if (item) {
      const merged: MonitoringSubscription = { ...item, ...patch }
      if (typeof patch.paused !== 'boolean' && !patch.status) {
        merged.paused = nextPaused
        merged.status = nextPaused ? 'PAUSED' : 'ACTIVE'
      }
      if (merged.status === 'PAUSED') merged.paused = true
      else if (merged.status === 'ACTIVE' && typeof merged.paused !== 'boolean') merged.paused = false
      updatedSub = merged
      subscriptions.value = subscriptions.value.map(candidate => subKey(candidate) === key ? merged : candidate)
    }
    actionMessage.value = nextPaused
      ? `Подписка на «${subTitle(sub)}» поставлена на паузу.`
      : `Подписка на «${subTitle(sub)}» возобновлена.`
    if (updatedSub && eventsOpen.value[key]) await loadEvents(updatedSub)
  } catch {
    if (owner !== accessToken.value) return
    actionError.value = 'Не удалось изменить состояние подписки. Проверьте подключение и повторите попытку.'
  } finally {
    if (owner === accessToken.value) actionBusy.value = null
  }
}

async function saveEventTypes(sub: MonitoringSubscription) {
  const owner = accessToken.value
  const key = subKey(sub)
  if (!key || typesBusy.value) return
  const identifier = sub.inn || sub.ogrn || key
  const supported = supportedTypes(sub)
  const draft = draftTypes(sub).filter(type => supported.includes(type))
  typesMessage.value = { ...typesMessage.value, [key]: '' }
  if (!draft.length) {
    typesError.value = {
      ...typesError.value,
      [key]: 'Выберите хотя бы один тип события. Чтобы получать все типы, нажмите «Все типы».',
    }
    return
  }
  typesError.value = { ...typesError.value, [key]: '' }
  const bodyTypes = supported.every(type => draft.includes(type)) ? [] : draft
  typesBusy.value = key
  try {
    const response = await fetch(`/api/v1/party/monitoring/${encodeURIComponent(identifier)}`, {
      method: 'PATCH',
      headers: authHeaders(true),
      body: JSON.stringify({ eventTypes: bodyTypes }),
    })
    if (owner !== accessToken.value) return
    if (response.status === 401) {
      expire()
      pageState.value = 'unauth'
      return
    }
    if (!response.ok) {
      const detail = await parseError(response)
      let message: string
      if (response.status === 400 && detail.code === '-3316') {
        message = `Некорректный набор типов событий${detail.raw ? `: ${detail.raw}` : '.'}`
      } else if (response.status === 400) {
        message = detail.raw ? `Некорректные типы событий: ${detail.raw}` : 'Некорректный набор типов событий.'
      } else if (response.status === 404 || detail.code === '-3317') {
        message = 'Подписка не найдена или уже отключена.'
      } else if (response.status === 402) {
        message = 'Лимит мониторинга исчерпан. Проверьте условия тарифа в кабинете.'
      } else if (response.status === 403) {
        message = 'Настройка типов событий доступна только в PRO.'
      } else if (response.status === 409) {
        message = 'Достигнут лимит подписок на текущем тарифе.'
      } else if (response.status === 429) {
        message = 'Слишком много запросов. Повторите попытку позже.'
      } else if (response.status === 503) {
        message = 'Сервис мониторинга временно недоступен. Повторите попытку позже.'
      } else {
        message = `Не удалось сохранить типы событий: сервис вернул ошибку ${response.status}${detail.raw ? ` (${detail.raw})` : ''}.`
      }
      typesError.value = { ...typesError.value, [key]: message }
      return
    }
    const json = await response.json().catch(() => null)
    if (owner !== accessToken.value) return
    const patch = extractSubscription(json) || {}
    const savedTypes = bodyTypes.length ? [...bodyTypes] : []
    const item = subscriptions.value.find(candidate => subKey(candidate) === key)
    let updatedSub: MonitoringSubscription | null = null
    if (item) {
      const merged: MonitoringSubscription = { ...item, ...patch }
      if (!patch || !('event_types' in patch)) merged.event_types = savedTypes
      else if (!Array.isArray(merged.event_types)) merged.event_types = []
      if (!patch || !('effective_event_types' in patch)) {
        merged.effective_event_types = savedTypes.length
          ? supported.filter(type => savedTypes.includes(type))
          : [...supported]
      }
      updatedSub = merged
      subscriptions.value = subscriptions.value.map(candidate => subKey(candidate) === key ? merged : candidate)
    }
    typeDrafts.value = {
      ...typeDrafts.value,
      [key]: savedTypes.length ? supported.filter(type => savedTypes.includes(type)) : [...supported],
    }
    typesMessage.value = { ...typesMessage.value, [key]: 'Типы событий сохранены.' }
    if (updatedSub && eventsOpen.value[key]) await loadEvents(updatedSub)
  } catch {
    if (owner !== accessToken.value) return
    typesError.value = {
      ...typesError.value,
      [key]: 'Не удалось сохранить типы событий. Проверьте подключение и повторите попытку.',
    }
  } finally {
    if (owner === accessToken.value) typesBusy.value = null
  }
}

async function unsubscribe(sub: MonitoringSubscription) {
  const owner = accessToken.value
  const key = subKey(sub)
  if (!key || actionBusy.value) return
  const identifier = sub.inn || sub.ogrn || key
  actionBusy.value = `unsubscribe:${key}`
  actionMessage.value = ''
  actionError.value = ''
  try {
    const response = await fetch(`/api/v1/party/monitoring/${encodeURIComponent(identifier)}`, {
      method: 'DELETE',
      headers: authHeaders(),
    })
    if (owner !== accessToken.value) return
    if (response.status === 401) {
      expire()
      pageState.value = 'unauth'
      return
    }
    if (response.status === 404) {
      subscriptions.value = subscriptions.value.filter(item => subKey(item) !== key)
      actionMessage.value = `Подписка на «${subTitle(sub)}» уже отключена.`
      return
    }
    if (!response.ok) {
      const detail = await parseError(response)
      if (response.status === 402) actionError.value = 'Лимит мониторинга исчерпан. Проверьте условия тарифа в кабинете.'
      else if (response.status === 403) actionError.value = 'Отписка доступна только в PRO.'
      else if (response.status === 409) actionError.value = 'Достигнут лимит подписок на текущем тарифе.'
      else if (response.status === 429) actionError.value = 'Слишком много запросов. Повторите попытку позже.'
      else if (response.status === 503) actionError.value = 'Сервис мониторинга временно недоступен. Повторите попытку позже.'
      else if (response.status === 400) actionError.value = detail.raw ? `Не удалось отписаться: ${detail.raw}` : 'Не удалось отписаться: проверьте ИНН или ОГРН.'
      else actionError.value = `Не удалось отписаться: сервис вернул ошибку ${response.status}${detail.raw ? ` (${detail.raw})` : ''}.`
      return
    }
    subscriptions.value = subscriptions.value.filter(item => subKey(item) !== key)
    actionMessage.value = `Подписка на «${subTitle(sub)}» отключена.`
  } catch {
    if (owner !== accessToken.value) return
    actionError.value = 'Не удалось отписаться. Проверьте подключение и повторите попытку.'
  } finally {
    if (owner === accessToken.value) actionBusy.value = null
  }
}

async function runCheck(sub?: MonitoringSubscription) {
  const owner = accessToken.value
  if (checkingKey.value) return
  const key = sub ? subKey(sub) : '__all__'
  checkingKey.value = key
  actionMessage.value = ''
  actionError.value = ''
  const body: Record<string, string> = {}
  if (sub) {
    if (sub.inn) body.inn = sub.inn
    else if (sub.ogrn) body.ogrn = sub.ogrn
  }
  try {
    const response = await fetch('/api/v1/party/monitoring/check', {
      method: 'POST',
      headers: authHeaders(true),
      body: JSON.stringify(body),
    })
    if (owner !== accessToken.value) return
    if (response.status === 402 || response.status === 429) {
      actionError.value = response.status === 402 ? 'Лимит проверок исчерпан. Проверьте тариф в кабинете.' : 'Слишком много проверок. Повторите позже.'
      return
    }
    if (response.status === 401) {
      expire()
      pageState.value = 'unauth'
      return
    }
    if (response.status === 403) {
      actionError.value = sub
        ? 'Ручная проверка доступна владельцу подписки в PRO.'
        : 'Проверка всех подписок доступна только администратору.'
      return
    }
    if (response.status === 400) {
      actionError.value = 'Проверьте ИНН или ОГРН подписки.'
      return
    }
    if (response.status === 404) {
      actionError.value = 'Подписка не найдена или уже отключена.'
      return
    }
    if (response.status === 503) {
      actionError.value = 'Сервис мониторинга временно недоступен. Повторите попытку позже.'
      return
    }
    if (response.status === 409) {
      const detail = await parseError(response)
      actionError.value = `Не удалось запустить проверку${detail.raw ? `: ${detail.raw}` : ': достигнут лимит'}.`
      return
    }
    if (!response.ok) {
      const detail = await parseError(response)
      actionError.value = `Не удалось запустить проверку: ошибка ${response.status}${detail.raw ? ` (${detail.raw})` : ''}.`
      return
    }
    const json = await response.json().catch(() => null)
    const result = (json?.data ?? json) as MonitoringPollResult | null
    if (owner !== accessToken.value) return
    const checked = result?.subscriptions_checked
    const errorsMap = result?.errors && typeof result.errors === 'object' ? result.errors : {}
    const errorEntries = Object.entries(errorsMap).filter(([, reason]) => reason != null && String(reason).trim())
    if (errorEntries.length || (typeof checked === 'number' && checked === 0)) {
      const details = errorEntries
        .map(([identifier, reason]) => `${identifier}: ${sourceErrorText(String(reason))}`)
        .join('; ')
      actionError.value = details
        ? `Источник недоступен или данные не подтверждены — ${details}. Остальные подписки не затронуты.`
        : 'Источник недоступен или данные не подтверждены. Повторите проверку позже.'
      await loadSubscriptions(true)
      return
    }
    if (typeof checked !== 'number') {
      actionError.value = 'Не удалось подтвердить обновление данных: сервис не вернул результат проверки. Повторите проверку позже.'
      return
    }
    const created = result?.events_created
    const parts: string[] = ['Ручная проверка выполнена.']
    parts.push(`Проверено подписок: ${checked}.`)
    if (typeof created === 'number') parts.push(`Новых событий: ${created}.`)
    actionMessage.value = parts.join(' ')
    await loadSubscriptions(true)
    if (owner !== accessToken.value) return
    if (sub) {
      const fresh = subscriptions.value.find(item => subKey(item) === key) || sub
      if (eventsOpen.value[key]) await loadEvents(fresh)
      else eventsState.value = { ...eventsState.value, [key]: 'idle' }
    } else {
      for (const item of subscriptions.value) {
        if (eventsOpen.value[subKey(item)]) await loadEvents(item)
      }
    }
  } catch {
    if (owner !== accessToken.value) return
    actionError.value = 'Не удалось запустить проверку. Проверьте подключение и повторите попытку.'
  } finally {
    if (owner === accessToken.value) checkingKey.value = null
  }
}

watch(accessToken, (token) => {
  actionBusy.value = checkingKey.value = typesBusy.value = null
  loadSeq++
  search.value = ''
  subscriptions.value = []
  listLimit.value = null
  settingsOpen.value = {}
  typeDrafts.value = {}
  typesMessage.value = {}
  typesError.value = {}
  eventsByKey.value = {}
  eventsOpen.value = {}
  eventsState.value = {}
  eventsError.value = {}
  actionError.value = actionMessage.value = ''
  if (token) void loadSubscriptions()
  if (!token) {
    pageState.value = 'unauth'
    subscriptions.value = []
  }
})

onMounted(async () => {
  if (!accessToken.value) {
    pageState.value = 'unauth'
    return
  }
  if (!user.value) await fetchMe()
  void loadSubscriptions()
})
</script>

<template>
  <section class="mon">
    <div class="container">
      <header class="mon-hero">
        <p class="mon-hero__eyebrow">Мониторинг</p>
        <h1 class="mon-hero__title">Мониторинг изменений организаций</h1>
        <p class="mon-hero__lead">
          Подписки на контрагентов по ИНН/ОГРН: события смены руководителя, адреса,
          учредителей и другие изменения ЕГРЮЛ с уведомлениями на email.
        </p>
      </header>

      <!-- Требуется вход -->
      <div v-if="pageState === 'unauth'" class="mon-state">
        <h2 class="mon-state__title">Войдите, чтобы управлять мониторингом</h2>
        <p class="mon-state__text">
          Список подписок и события привязаны к вашему аккаунту. Войдите или
          зарегистрируйтесь — после входа подписки станут доступны.
        </p>
        <div class="mon-state__actions">
          <button type="button" class="mon-btn mon-btn--primary" @click="openLogin(route.fullPath)">Войти</button>
          <NuxtLink to="/#ls-title" class="mon-btn mon-btn--secondary">Проверить контрагента</NuxtLink>
        </div>
      </div>

      <!-- Загрузка -->
      <div v-else-if="pageState === 'loading'" class="mon-state" role="status">
        <span class="mon-spinner" aria-hidden="true" />
        <h2 class="mon-state__title">Загружаем подписки</h2>
        <p class="mon-state__text">Получаем список организаций, за которыми вы следите.</p>
      </div>

      <!-- PRO paywall -->
      <div v-else-if="pageState === 'forbidden'" class="mon-state mon-state--paywall">
        <span class="mon-lock" aria-hidden="true">PRO</span>
        <h2 class="mon-state__title">Мониторинг доступен в PRO</h2>
        <p class="mon-state__text">
          Доступ к мониторингу ограничен. Сравните условия подписок.
        </p>
        <div class="mon-state__actions">
          <NuxtLink to="/pricing#pro" class="mon-btn mon-btn--primary">Открыть тарифы PRO</NuxtLink>
          <NuxtLink to="/#ls-title" class="mon-btn mon-btn--secondary">К проверке контрагента</NuxtLink>
        </div>
      </div>

      <!-- Ошибка -->
      <div v-else-if="pageState === 'error'" class="mon-state mon-state--error" role="alert">
        <h2 class="mon-state__title">Не удалось загрузить мониторинг</h2>
        <p class="mon-state__text">{{ pageError }}</p>
        <div class="mon-state__actions">
          <button type="button" class="mon-btn mon-btn--primary" @click="loadSubscriptions">Повторить</button>
        </div>
      </div>

      <!-- Список подписок -->
      <div v-else-if="pageState === 'ready'" class="mon-body">
        <div class="mon-toolbar">
          <div class="mon-toolbar__title">
            <h2>Ваши подписки</h2>
            <span class="mon-count">{{ subscriptions.length }}</span>
            <span v-if="monitoringLimit != null" class="mon-limit">
              из {{ monitoringLimit }}
            </span>
          </div>
          <div class="mon-toolbar__actions">
            <button type="button" class="mon-btn mon-btn--secondary mon-btn--sm" @click="loadSubscriptions">Обновить</button>
            <button
              v-if="isAdmin"
              type="button"
              class="mon-btn mon-btn--secondary mon-btn--sm"
              :disabled="!!checkingKey"
              @click="runCheck()"
            >
              {{ checkingKey === '__all__' ? 'Проверяем…' : 'Проверить все подписки' }}
            </button>
          </div>
        </div>

        <p v-if="subscriptions.length && monitoringLimit != null" class="mon-limit-line">
          Используется подписок: {{ subscriptions.length }} из {{ monitoringLimit }}.
        </p>
        <p v-if="actionMessage" class="mon-alert mon-alert--ok" role="status">{{ actionMessage }}</p>
        <p v-if="actionError" class="mon-alert mon-alert--error" role="alert">{{ actionError }}</p>

        <label v-if="subscriptions.length" class="block mb-3">Поиск по подпискам
          <input v-model="search" type="search" class="block p-3 border rounded-lg w-full min-h-11" placeholder="Название, ИНН или ОГРН">
        </label>
        <div v-if="!subscriptions.length" class="mon-state mon-state--empty">
          <h2 class="mon-state__title">Подписок пока нет</h2>
          <p class="mon-state__text">
            Откройте карточку контрагента и нажмите «Отслеживать» —
            мы будем отслеживать изменения организации.
          </p>
          <div class="mon-state__actions">
            <NuxtLink to="/#ls-title" class="mon-btn mon-btn--primary">Проверить контрагента</NuxtLink>
          </div>
        </div>

        <p v-else-if="!filtered.length" role="status">Подписки не найдены.</p>
        <ul v-else class="mon-list">
          <li v-for="sub in filtered" :key="sub.id || subKey(sub)" class="mon-card">
            <div class="mon-card__head">
              <div class="mon-card__identity">
                <h3 class="mon-card__name">{{ subTitle(sub) }}</h3>
                <p class="mon-card__idents">
                  <span v-if="sub.inn">ИНН <strong>{{ sub.inn }}</strong></span>
                  <span v-if="sub.ogrn">ОГРН <strong>{{ sub.ogrn }}</strong></span>
                  <span v-if="sub.email" class="mon-card__email">{{ sub.email }}</span>
                </p>
              </div>
              <span class="mon-badge" :class="statusBadgeClass(sub)">
                {{ statusLabel(sub) }}
              </span>
            </div>

            <p
              v-if="sub.source_available === false"
              class="mon-card__source"
              role="status"
              data-testid="mon-source-unavailable"
            >
              Источник недоступен: {{ sourceErrorText(sub.source_error) }}.
              Остальные данные подписки сохраняются.
            </p>

            <dl class="mon-card__meta">
              <div>
                <dt>Подписка создана</dt>
                <dd>{{ formatDateTime(sub.created_at) }}</dd>
              </div>
              <div>
                <dt>Последняя проверка</dt>
                <dd>{{ formatDateTime(sub.last_checked_at) }}</dd>
              </div>
              <div>
                <dt>Последнее успешное обновление</dt>
                <dd data-testid="mon-last-successful">{{ formatDateTime(sub.last_successful_at) }}</dd>
              </div>
              <div>
                <dt>Последнее событие</dt>
                <dd>{{ formatDateTime(sub.last_event_at) }}</dd>
              </div>
            </dl>

            <div class="mon-card__actions">
              <button
                type="button"
                class="mon-btn mon-btn--secondary mon-btn--sm"
                :aria-expanded="!!eventsOpen[subKey(sub)]"
                :aria-controls="`mon-events-${subKey(sub)}`"
                @click="toggleEvents(sub)"
              >
                {{ eventsOpen[subKey(sub)] ? 'Скрыть события' : 'События' }}
              </button>
              <button
                type="button"
                class="mon-btn mon-btn--secondary mon-btn--sm"
                :disabled="checkingKey === subKey(sub)"
                @click="runCheck(sub)"
              >
                {{ checkingKey === subKey(sub) ? 'Проверяем…' : 'Проверить сейчас' }}
              </button>
              <button
                type="button"
                class="mon-btn mon-btn--secondary mon-btn--sm"
                :aria-pressed="isPaused(sub)"
                :disabled="actionBusy === `pause:${subKey(sub)}`"
                @click="togglePause(sub)"
              >
                {{
                  actionBusy === `pause:${subKey(sub)}`
                    ? 'Сохраняем…'
                    : isPaused(sub)
                      ? 'Возобновить'
                      : 'Поставить на паузу'
                }}
              </button>
              <button
                type="button"
                class="mon-btn mon-btn--secondary mon-btn--sm"
                :aria-expanded="!!settingsOpen[subKey(sub)]"
                :aria-controls="`mon-settings-${subKey(sub)}`"
                @click="toggleSettings(sub)"
              >
                {{ settingsOpen[subKey(sub)] ? 'Скрыть типы событий' : 'Типы событий' }}
              </button>
              <NuxtLink
                v-if="sub.inn"
                :to="`/party/${encodeURIComponent(sub.inn)}`"
                class="mon-btn mon-btn--ghost mon-btn--sm"
              >Открыть карточку</NuxtLink>
              <button
                type="button"
                class="mon-btn mon-btn--danger mon-btn--sm"
                :disabled="actionBusy === `unsubscribe:${subKey(sub)}`"
                @click="unsubscribe(sub)"
              >
                {{ actionBusy === `unsubscribe:${subKey(sub)}` ? 'Отписываем…' : 'Отписаться' }}
              </button>
            </div>

            <div
              v-if="settingsOpen[subKey(sub)]"
              :id="`mon-settings-${subKey(sub)}`"
              class="mon-settings"
            >
              <fieldset class="mon-settings__types">
                <legend>Уведомления по типам событий</legend>
                <p class="mon-settings__hint">
                  События всегда сохраняются в истории. Выберите типы, по которым присылать письма;
                  «Все типы» включает все поддерживаемые, включая будущие.
                </p>
                <div class="mon-settings__grid">
                  <label
                    v-for="type in supportedTypes(sub)"
                    :key="type"
                    class="mon-check"
                  >
                    <input
                      type="checkbox"
                      :checked="isTypeChecked(sub, type)"
                      @change="toggleDraftType(sub, type)"
                    >
                    <span>{{ eventTypeLabel(type) }}</span>
                  </label>
                </div>
                <div class="mon-settings__actions">
                  <button
                    type="button"
                    class="mon-btn mon-btn--secondary mon-btn--sm"
                    @click="selectAllTypes(sub)"
                  >Все типы</button>
                  <button
                    type="button"
                    class="mon-btn mon-btn--primary mon-btn--sm"
                    :disabled="typesBusy === subKey(sub)"
                    @click="saveEventTypes(sub)"
                  >
                    {{ typesBusy === subKey(sub) ? 'Сохраняем…' : 'Сохранить типы' }}
                  </button>
                </div>
                <p
                  v-if="typesMessage[subKey(sub)]"
                  class="mon-alert mon-alert--ok"
                  role="status"
                >{{ typesMessage[subKey(sub)] }}</p>
                <p
                  v-if="typesError[subKey(sub)]"
                  class="mon-alert mon-alert--error"
                  role="alert"
                >{{ typesError[subKey(sub)] }}</p>
              </fieldset>
            </div>

            <div
              v-if="eventsOpen[subKey(sub)]"
              :id="`mon-events-${subKey(sub)}`"
              class="mon-events"
            >
              <p v-if="eventsState[subKey(sub)] === 'loading'" class="mon-events__state" role="status">
                Загружаем события…
              </p>
              <p v-else-if="eventsState[subKey(sub)] === 'error'" class="mon-events__state mon-events__state--error" role="alert">
                {{ eventsError[subKey(sub)] || 'Не удалось загрузить события.' }}
                <button type="button" class="mon-link-btn" @click="loadEvents(sub)">Повторить</button>
              </p>
              <p v-else-if="!(eventsByKey[subKey(sub)] || []).length" class="mon-events__state">
                С момента подписки сервис не зарегистрировал событий.
              </p>
              <ul v-else class="mon-events__list">
                <li v-for="(ev, idx) in (eventsByKey[subKey(sub)] || [])" :key="ev.id || idx" class="mon-event">
                  <div class="mon-event__head">
                    <span class="mon-event__type">{{ eventTypeLabel(ev.type) }}</span>
                    <span class="mon-event__date">{{ formatDateTime(ev.date || ev.created_at) }}</span>
                  </div>
                  <p v-if="ev.title" class="mon-event__title">{{ ev.title }}</p>
                  <p v-if="ev.description" class="mon-event__desc">{{ ev.description }}</p>
                  <p v-if="ev.version" class="mon-event__desc">Версия записи: {{ ev.version }}</p>
                  <p v-if="ev.details?.correction_grn" class="mon-event__desc">ГРН исправления: {{ ev.details.correction_grn }}</p>
                  <p v-if="ev.details?.invalid_grn" class="mon-event__desc">ГРН аннулирования: {{ ev.details.invalid_grn }}</p>
                  <dl
                    v-if="eventDiffRows(ev).length"
                    class="mon-event__diff"
                    data-testid="mon-event-diff"
                  >
                    <div
                      v-for="(row, rIdx) in eventDiffRows(ev)"
                      :key="`${ev.id || idx}-diff-${rIdx}`"
                      class="mon-event__diff-row"
                    >
                      <dt>{{ row.field }}</dt>
                      <dd>
                        <span class="mon-diff__before" data-diff="before">До: {{ row.before || '—' }}</span>
                        <span class="mon-diff__after" data-diff="after">После: {{ row.after || '—' }}</span>
                      </dd>
                    </div>
                  </dl>
                  <p v-else-if="!ev.description" class="mon-event__desc">Детали изменения источником не переданы.</p>
                  <p class="mon-event__meta">
                    <span v-if="ev.source">Источник: {{ ev.source }}</span>
                    <span v-if="notificationLabel(ev)">{{ notificationLabel(ev) }}</span>
                    <span v-if="ev.subscription_status">
                      Статус подписки: {{ subscriptionStatusText(ev.subscription_status) }}
                    </span>
                    <span v-if="ev.source_available === false">
                      Источник недоступен{{ ev.source_error ? `: ${sourceErrorText(ev.source_error)}` : '' }}
                    </span>
                    <NuxtLink
                      v-if="sub.inn || sub.ogrn"
                      :to="`/party/${sub.inn || sub.ogrn}?tab=history`"
                      class="underline"
                    >Открыть изменение</NuxtLink>
                  </p>
                </li>
              </ul>
            </div>
          </li>
        </ul>
      </div>
    </div>
  </section>
</template>

<style scoped>
.mon-limit { font-size: 13px; color: var(--text-soft); }
.mon-limit-line { margin: 0; font-size: 13px; color: var(--text-soft); }
.mon-card__source {
  margin: 0;
  padding: 8px 10px;
  font-size: 12.5px;
  line-height: 1.45;
  color: var(--bad);
  background: var(--bad-bg);
  border: 1px solid var(--bad);
  border-radius: 8px;
}
.mon-badge--warn {
  color: #8a5a00;
  background: #fff4d6;
  border-color: #d99a00;
}
.mon-settings {
  padding: 12px;
  background: var(--bg-subtle);
  border: 1px solid var(--line);
  border-radius: 10px;
}
.mon-settings__types {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 0;
  border: 0;
}
.mon-settings__types legend {
  padding: 0;
  font-size: 13px;
  font-weight: 800;
  color: var(--text);
}
.mon-settings__hint {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.45;
  color: var(--text-soft);
}
.mon-settings__grid {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 16px;
}
.mon-check {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-height: 36px;
  font-size: 13px;
  color: var(--text);
  cursor: pointer;
}
.mon-check input { width: 18px; height: 18px; flex: none; }
.mon-settings__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.mon {
  padding: 28px 0 64px;
}

.mon-hero {
  max-width: 820px;
  margin: 0 auto 24px;
  text-align: center;
}

.mon-hero__eyebrow {
  margin-bottom: 8px;
  font-size: 12px;
  font-weight: 800;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--brand);
}

.mon-hero__title {
  font-size: clamp(1.9rem, 4vw, 2.7rem);
  line-height: 1.1;
  letter-spacing: -0.03em;
  font-weight: 800;
  color: var(--text);
  text-wrap: balance;
}

.mon-hero__lead {
  margin-top: 10px;
  font-size: 16px;
  line-height: 1.55;
  color: var(--text-soft);
  text-wrap: balance;
}

.mon-state {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  max-width: 760px;
  margin: 0 auto;
  padding: 26px;
  background: var(--bg);
  border: 1px solid var(--line);
  border-radius: 16px;
}

.mon-state--paywall {
  border-style: dashed;
  border-color: var(--line-strong);
}

.mon-state--error {
  border-color: var(--bad);
}

.mon-state__title {
  font-size: 20px;
  font-weight: 800;
  line-height: 1.25;
  color: var(--text);
}

.mon-state__text {
  max-width: 62ch;
  font-size: 14px;
  line-height: 1.55;
  color: var(--text-soft);
}

.mon-state__text code {
  font-family: var(--font-mono);
  font-size: 12.5px;
  color: var(--text);
}

.mon-state__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 4px;
}

.mon-lock {
  display: inline-grid;
  place-items: center;
  min-width: 38px;
  height: 28px;
  padding: 0 8px;
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.04em;
  color: var(--brand-hover);
  background: var(--brand-bg);
  border: 1px solid var(--brand-soft);
  border-radius: 8px;
}

.mon-spinner {
  width: 24px;
  height: 24px;
  border: 2.5px solid var(--line);
  border-top-color: var(--brand);
  border-radius: 50%;
  animation: mon-spin 0.7s linear infinite;
}

.mon-body {
  display: grid;
  gap: 14px;
  max-width: 1040px;
  margin: 0 auto;
  min-width: 0;
}

.mon-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.mon-toolbar__title {
  display: flex;
  align-items: center;
  gap: 8px;
}

.mon-toolbar__title h2 {
  font-size: 18px;
  font-weight: 800;
  color: var(--text);
}

.mon-count {
  display: inline-grid;
  place-items: center;
  min-width: 24px;
  height: 22px;
  padding: 0 7px;
  font-size: 12px;
  font-weight: 800;
  color: var(--text-soft);
  background: var(--bg-muted);
  border: 1px solid var(--line);
  border-radius: 999px;
}

.mon-toolbar__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.mon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 42px;
  padding: 0 16px;
  font-family: inherit;
  font-size: 14px;
  font-weight: 700;
  white-space: nowrap;
  text-decoration: none;
  border: 1px solid transparent;
  border-radius: 10px;
  cursor: pointer;
  transition: background var(--dur-fast) ease, border-color var(--dur-fast) ease, color var(--dur-fast) ease;
}

.mon-btn--sm {
  min-height: 34px;
  padding: 0 11px;
  font-size: 12.5px;
  border-radius: 8px;
}

.mon-btn--primary {
  color: var(--on-brand);
  background: var(--brand);
  border-color: var(--brand-hover);
}

.mon-btn--primary:hover {
  background: var(--brand-hover);
}

.mon-btn--secondary {
  color: var(--text);
  background: var(--bg);
  border-color: var(--line-strong);
}

.mon-btn--secondary:hover {
  color: var(--brand);
  background: var(--bg-subtle);
  border-color: var(--brand);
}

.mon-btn--ghost {
  color: var(--brand);
  background: var(--brand-bg);
  border-color: var(--brand-soft);
}

.mon-btn--ghost:hover {
  background: var(--brand-soft);
}

.mon-btn--danger {
  color: var(--bad);
  background: var(--bad-bg);
  border-color: var(--bad);
}

.mon-btn--danger:hover {
  background: var(--bad-bg);
}

.mon-btn:disabled {
  opacity: 0.65;
  cursor: not-allowed;
}

.mon-alert {
  padding: 9px 12px;
  font-size: 13px;
  line-height: 1.45;
  border: 1px solid var(--line);
  border-radius: 10px;
}

.mon-alert--ok {
  font-weight: 600;
  color: var(--ok);
  background: var(--ok-bg);
  border-color: var(--ok);
}

.mon-alert--error {
  font-weight: 600;
  color: var(--bad);
  background: var(--bad-bg);
  border-color: var(--bad);
}

.mon-list {
  display: grid;
  gap: 12px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.mon-card {
  display: grid;
  gap: 10px;
  padding: 16px;
  background: var(--bg);
  border: 1px solid var(--line);
  border-radius: 14px;
  min-width: 0;
}

.mon-card__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}

.mon-card__identity {
  min-width: 0;
}

.mon-card__name {
  font-size: 16px;
  font-weight: 800;
  line-height: 1.3;
  color: var(--text);
  overflow-wrap: anywhere;
}

.mon-card__idents {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 12px;
  margin-top: 3px;
  font-size: 13px;
  color: var(--text-soft);
}

.mon-card__idents strong {
  font-weight: 700;
  color: var(--text);
}

.mon-card__email {
  color: var(--text-mute);
}

.mon-badge {
  display: inline-flex;
  align-items: center;
  min-height: 24px;
  padding: 2px 9px;
  font-size: 11px;
  font-weight: 800;
  border: 1px solid transparent;
  border-radius: 999px;
}

.mon-badge--ok {
  color: var(--ok);
  background: var(--ok-bg);
  border-color: var(--ok);
}

.mon-badge--muted {
  color: var(--text-soft);
  background: var(--bg-muted);
  border-color: var(--line);
}

.mon-card__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 20px;
  margin: 0;
}

.mon-card__meta > div {
  display: grid;
  gap: 1px;
}

.mon-card__meta dt {
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  color: var(--text-mute);
}

.mon-card__meta dd {
  font-size: 13px;
  color: var(--text);
}

.mon-card__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.mon-events {
  display: grid;
  gap: 8px;
  padding: 12px;
  background: var(--bg-subtle);
  border: 1px solid var(--line);
  border-radius: 10px;
  min-width: 0;
}

.mon-events__state {
  font-size: 13px;
  color: var(--text-soft);
}

.mon-events__state--error {
  color: var(--bad);
}

.mon-link-btn {
  display: inline;
  padding: 0;
  font-family: inherit;
  font-size: inherit;
  font-weight: 700;
  color: var(--brand);
  text-decoration: underline;
  text-underline-offset: 2px;
  background: none;
  border: none;
  cursor: pointer;
}

.mon-events__list {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.mon-event {
  padding: 10px 12px;
  background: var(--bg);
  border: 1px solid var(--line);
  border-radius: 9px;
  min-width: 0;
}

.mon-event__head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px 12px;
}

.mon-event__type {
  font-size: 13px;
  font-weight: 800;
  color: var(--text);
}

.mon-event__date {
  font-size: 12px;
  color: var(--text-mute);
}

.mon-event__title {
  margin-top: 3px;
  font-size: 13px;
  font-weight: 700;
  color: var(--text);
  overflow-wrap: anywhere;
}

.mon-event__desc {
  margin-top: 2px;
  font-size: 13px;
  line-height: 1.45;
  color: var(--text-soft);
  overflow-wrap: anywhere;
}

.mon-event__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 12px;
  margin-top: 5px;
  font-size: 11.5px;
  color: var(--text-mute);
}
.mon-event__diff {
  display: grid;
  gap: 4px;
  margin: 6px 0 0;
  padding: 8px 10px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--bg-subtle);
}
.mon-event__diff-row {
  display: grid;
  grid-template-columns: minmax(80px, 160px) minmax(0, 1fr);
  gap: 4px 10px;
  min-width: 0;
}
.mon-event__diff-row dt {
  color: var(--text-mute);
  font-size: 11.5px;
  font-weight: 700;
  overflow-wrap: anywhere;
}
.mon-event__diff-row dd {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 12px;
  margin: 0;
  min-width: 0;
  overflow-wrap: anywhere;
  font-size: 12.5px;
}
.mon-diff__before { color: var(--text-soft); }
.mon-diff__after { color: var(--text); font-weight: 600; }

@media (max-width: 600px) {
  .mon {
    padding: 20px 0 48px;
  }

  .mon-state {
    padding: 18px 16px;
  }

  .mon-card {
    padding: 14px 12px;
  }

  .mon-card__actions .mon-btn {
    flex: 1 1 auto;
  }
  .mon-event__diff-row {
    grid-template-columns: minmax(0, 1fr);
  }
}

@keyframes mon-spin {
  to { transform: rotate(360deg); }
}

@media (prefers-reduced-motion: reduce) {
  .mon-spinner {
    animation: none;
  }

  .mon-btn {
    transition: none;
  }
}
</style>
