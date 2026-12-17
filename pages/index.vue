<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'

useHead({
  title: 'Проверка контрагента по ИНН, ОГРН или названию — ApiHub',
  meta: [
    {
      name: 'description',
      content:
        'Проверка компаний (ЮЛ) по ИНН, ОГРН или названию: реквизиты ЕГРЮЛ, риски, финансы, суды и проверки с источником и датой. Бесплатно без регистрации.',
    },
  ],
})

interface SearchItem {
  inn: string
  ogrn?: string | null
  name: string
  short_name?: string | null
  type?: 'LEGAL' | 'INDIVIDUAL'
  status?: string | null
  region?: string | null
  region_name?: string | null
  okved?: string | null
  is_msp: boolean
  source?: string | null
}

const OPF_SHORT_UI: Record<string, string> = {
  'ОБЩЕСТВО С ОГРАНИЧЕННОЙ ОТВЕТСТВЕННОСТЬЮ': 'ООО',
  'ОТКРЫТОЕ АКЦИОНЕРНОЕ ОБЩЕСТВО': 'ОАО',
  'ЗАКРЫТОЕ АКЦИОНЕРНОЕ ОБЩЕСТВО': 'ЗАО',
  'ПУБЛИЧНОЕ АКЦИОНЕРНОЕ ОБЩЕСТВО': 'ПАО',
  'АКЦИОНЕРНОЕ ОБЩЕСТВО': 'АО',
  'ИНДИВИДУАЛЬНЫЙ ПРЕДПРИНИМАТЕЛЬ': 'ИП',
  'ИНДИВИДУАЛЬНОЕ ЧАСТНОЕ ПРЕДПРИЯТИЕ': 'ИЧП',
  'ТОВАРИЩЕСТВО С ОГРАНИЧЕННОЙ ОТВЕТСТВЕННОСТЬЮ': 'ТОО',
  'ТОВАРИЩЕСТВО НА ВЕРЕ': 'ТНВ',
  'ГОСУДАРСТВЕННОЕ УНИТАРНОЕ ПРЕДПРИЯТИЕ': 'ГУП',
  'МУНИЦИПАЛЬНОЕ УНИТАРНОЕ ПРЕДПРИЯТИЕ': 'МУП',
  'КРЕСТЬЯНСКОЕ (ФЕРМЕРСКОЕ) ХОЗЯЙСТВО': 'КФХ',
}

function searchDisplayName(item: SearchItem): string {
  const raw = String(item.name || '').trim()
  if (!raw) return item.inn || ''
  if (item.type === 'INDIVIDUAL' || (item.inn || '').length === 12) {
    return /^ИП\s/i.test(raw) ? raw : `ИП ${raw}`
  }
  const upper = raw.toUpperCase()
  for (const [full, short] of Object.entries(OPF_SHORT_UI).sort((a, b) => b[0].length - a[0].length)) {
    if (upper === full) return short
    if (upper.startsWith(`${full} `)) {
      const rest = raw.slice(full.length).trim()
      return rest ? `${short} ${rest}` : short
    }
  }
  return raw
}

function searchRegionName(item: SearchItem): string {
  return String(item.region_name || '').trim()
}

function searchSecondLine(item: SearchItem): string {
  const id = item.inn ? `ИНН ${item.inn}` : (item.ogrn ? `ОГРН ${item.ogrn}` : '')
  const region = searchRegionName(item)
  return [id, region].filter(Boolean).join(' · ')
}

interface RecentItem {
  inn: string
  ogrn?: string
  name: string
  status?: string
  savedAt: string
}

interface SubmitError {
  title: string
  message: string
  hint: string
}

type ParsedQuery =
  | { kind: 'inn'; value: string }
  | { kind: 'ogrn'; value: string }
  | { kind: 'text'; value: string }
  | { kind: 'invalid'; message: string }

type ResultState = 'idle' | 'loading' | 'results' | 'empty' | 'not-found' | 'error' | 'degraded'

const RECENT_KEY = 'apihub-recent-checks-v1'
const POPULAR_QUERIES = ['Газпром', 'Сбербанк', 'РЖД', 'Лукойл', 'Иванов', 'Ромашка', 'Вектор', 'Строй']
const REQUEST_TIMEOUT_MS = 12000
const SLOW_HINT_MS = 2500
const SEARCH_LIMIT_INITIAL = 10
const SEARCH_LIMIT_STEP = 10
const SEARCH_LIMIT_MAX = 50

const EXAMPLES: Array<{ label: string; hint: string; query: string }> = [
  { label: 'ООО «Северный Ветер»', hint: 'ИНН 7017097811', query: '7017097811' },
  { label: 'ООО «ДЕЙТА КЬЮ»', hint: 'ИНН 7721581040', query: '7721581040' },
  { label: 'ООО «АгроТрейд»', hint: 'ИНН 7017099865', query: '7017099865' },
  { label: 'Поиск по названию: Агро', hint: 'подсказки и список результатов', query: 'Агро' },
]

const FEATURES = [
  {
    label: 'Оценка рисков',
    icon: 'i-lucide-shield-check',
    to: '/party/7017097811?tab=reliability&demo=1',
    ink: '#08793A',
    tint: '#E3F7EA',
    border: '#A9E3C0',
  },
  {
    label: 'Реквизиты ЕГРЮЛ',
    icon: 'i-lucide-building-2',
    to: '/party/7017097811?tab=requisites&demo=1',
    ink: '#245FD8',
    tint: '#EAF1FF',
    border: '#B9D0FF',
  },
  {
    label: 'Финансы и налоги',
    icon: 'i-lucide-chart-column',
    to: '/party/7017097811?tab=finance&demo=1',
    ink: '#8A4B00',
    tint: '#FFF3D9',
    border: '#F0D08A',
  },
  {
    label: 'Суды и ФССП',
    icon: 'i-lucide-gavel',
    to: '/party/7017097811?tab=arbitration&demo=1',
    ink: '#C62F2F',
    tint: '#FDECEC',
    border: '#F2B8B8',
  },
  {
    label: 'Госзакупки и РНП',
    icon: 'i-lucide-file-signature',
    to: '/party/7017097811?tab=procurement&demo=1',
    ink: '#0B6770',
    tint: '#E1F4F6',
    border: '#A9DCE2',
  },
  {
    label: 'Связи и граф',
    icon: 'i-lucide-network',
    to: '/party/7017097811?tab=relations&demo=1',
    ink: '#143B8F',
    tint: '#E6EEFF',
    border: '#B9D0FF',
  },
]

const AGENCIES = [
  { id: 'fns', label: 'ФНС', short: 'Налоговая служба', href: 'https://www.nalog.gov.ru/', icon: 'i-lucide-landmark' },
  { id: 'egrul', label: 'ЕГРЮЛ · ЕГРИП', short: 'Реестр юрлиц и ИП', href: 'https://egrul.nalog.ru/', icon: 'i-lucide-file-search' },
  { id: 'vsrf', label: 'Верховный суд', short: 'Арбитражные дела', href: 'https://vsrf.ru/', icon: 'i-lucide-scale' },
  { id: 'roskazna', label: 'Казначейство', short: 'Госорганы и закупки', href: 'https://roskazna.gov.ru/', icon: 'i-lucide-building-2' },
  { id: 'fssp', label: 'ФССП', short: 'Исполнительные производства', href: 'https://fssp.gov.ru/', icon: 'i-lucide-gavel' },
  { id: 'fas', label: 'ФАС', short: 'Недобросовестные поставщики', href: 'https://fas.gov.ru/', icon: 'i-lucide-shopping-basket' },
  { id: 'genproc', label: 'Генпрокуратура', short: 'Проверки', href: 'https://epp.genproc.gov.ru/', icon: 'i-lucide-shield' },
  { id: 'rosstat', label: 'Росстат', short: 'Отчётность и коды', href: 'https://rosstat.gov.ru/', icon: 'i-lucide-bar-chart-3' },
  { id: 'fedresurs', label: 'ЕФРСБ · Федресурс', short: 'Банкротства и факты', href: 'https://fedresurs.ru/', icon: 'i-lucide-newspaper' },
  { id: 'cbr', label: 'Банк России', short: 'Лицензии и финансы', href: 'https://www.cbr.ru/', icon: 'i-lucide-banknote' },
  { id: 'rospatent', label: 'Роспатент', short: 'Товарные знаки', href: 'https://www.fips.ru/', icon: 'i-lucide-badge-check' },
  { id: 'eis', label: 'ЕИС', short: 'Госзакупки 44/223/94-ФЗ', href: 'https://zakupki.gov.ru/', icon: 'i-lucide-shopping-cart' },
]

const OFFICIAL_DAILY = [
  { what: 'Арбитражные дела', source: 'Верховный суд' },
  { what: 'Недобросовестные поставщики', source: 'ФАС' },
  { what: 'Проверки', source: 'Генеральная прокуратура' },
  { what: 'Государственные и муниципальные организации', source: 'Федеральное казначейство' },
  { what: 'Открытые и завершенные исполнительные производства', source: 'ФССП' },
  { what: 'Госзакупки по 223, 44 и 94 ФЗ', source: 'Федеральное казначейство' },
  { what: 'Связи между организациями', source: 'ЕГРЮЛ, ЕГРИП' },
  { what: 'Основные сведения по ЮЛ и ИП', source: 'ЕГРЮЛ, ЕГРИП' },
  { what: 'Банкротства', source: 'ЕФРСБ' },
]

const OFFICIAL_CHANGES = [
  { what: 'Дисквалифицированные лица, массовые адреса', source: 'Специальные реестры ФНС' },
  { what: 'Открытые и завершенные исполнительные производства', source: 'Специальные реестры ФНС' },
  { what: 'Реестр малых и средних предприятий', source: 'Специальные реестры ФНС' },
  { what: 'Численность сотрудников организаций', source: 'Специальные реестры ФНС' },
  { what: 'Специальные налоговые режимы', source: 'Специальные реестры ФНС' },
  { what: 'Уплаченные налоги и взносы, недоимки и задолженности', source: 'Специальные реестры ФНС' },
  { what: 'Доходы и расходы организаций', source: 'Специальные реестры ФНС' },
  { what: 'Бухгалтерская отчетность', source: 'ФНС, Росстат' },
  { what: 'Лицензии', source: 'ФНС, профильные ведомства' },
]

const TRUST_STATS = [
  { value: '15', label: 'официальных источников', icon: 'i-lucide-database' },
  { value: '19', label: 'разделов в досье', icon: 'i-lucide-layers' },
  { value: '2026.12', label: 'версия правил риска', icon: 'i-lucide-shield-check' },
  { value: '0 ₽', label: 'старт без регистрации', icon: 'i-lucide-sparkles' },
]

const MINI_FINANCE = [
  { year: '2023', revenue: 140, profit: 15 },
  { year: '2024', revenue: 162, profit: 24 },
  { year: '2025', revenue: 185, profit: 35 },
]

const MINI_RISKS = [
  { label: 'Статус ЕГРЮЛ', value: 'Действующая', tone: 'ok' },
  { label: 'Недоимка', value: '0 ₽', tone: 'ok' },
  { label: 'Арбитраж', value: '0 дел', tone: 'ok' },
]

const MINI_REGISTRIES = [
  { icon: 'i-lucide-gavel', label: 'Арбитраж', value: '0 дел' },
  { icon: 'i-lucide-file-text', label: 'ФССП', value: '0' },
  { icon: 'i-lucide-scale', label: 'Банкротство', value: 'нет' },
  { icon: 'i-lucide-search-check', label: 'Проверки', value: '0' },
  { icon: 'i-lucide-file-signature', label: 'Госзакупки', value: '0' },
  { icon: 'i-lucide-badge-check', label: 'Лицензии', value: '0' },
]

const NEWS_ITEMS = [
  {
    tag: 'Правила',
    date: '15.12.2026',
    title: 'Правила оценки рисков 2026.12',
    text: '19 разделов досье и 15 источников — с датой и провенансом у каждого факта.',
    image: '/img/home/news-rules.svg',
    to: '/docs/find-party',
  },
  {
    tag: 'Данные',
    date: '15.12.2026',
    title: 'Финансы 2024–2025 в ГИР БО',
    text: 'Выручка, прибыль и долги по годам — на графиках и в таблице отчёта.',
    image: '/img/home/news-finance.svg',
    to: '/party/7017097811?demo=1',
  },
  {
    tag: 'Сервис',
    date: '15.12.2026',
    title: 'Мониторинг изменений',
    text: 'ЕГРЮЛ, суды, ФССП и банкротство — короткие уведомления по компании.',
    image: '/img/home/news-monitoring.svg',
    to: '/monitoring',
  },
]

const EXAMPLE_REVENUE = [
  { year: 2023, value: 140_000_000 },
  { year: 2024, value: 162_000_000 },
  { year: 2025, value: 185_000_000 },
]

const EXAMPLE_PROFIT = [
  { year: 2023, value: 15_000_000 },
  { year: 2024, value: 24_000_000 },
  { year: 2025, value: 35_000_000 },
]

const SAMPLE_RELATIONS = [
  { name: 'Учредитель · 60%', kind: 'Учредитель', role: 'доля 60%' },
  { name: 'Дочерняя компания', kind: 'Дочерняя', role: 'доля 100%' },
  { name: 'Руководитель', kind: 'Руководитель', role: 'генеральный директор' },
  { name: 'Совладелец', kind: 'Учредитель', role: 'доля 40%' },
  { name: 'Связанная компания', kind: 'Связь', role: 'общий директор' },
]

const { accessToken } = useAuth()
const router = useRouter()

const query = ref('')
const inputRef = ref<HTMLInputElement | null>(null)
const formRef = ref<HTMLFormElement | null>(null)

const fieldError = ref('')

const suggestions = ref<SearchItem[]>([])
const suggestionsOpen = ref(false)
const suggestionsLoading = ref(false)
const suggestionsError = ref('')
const activeIndex = ref(-1)

const resultState = ref<ResultState>('idle')
const results = ref<SearchItem[]>([])
const resultTotal = ref(0)
const searchLimit = ref(SEARCH_LIMIT_INITIAL)
const loadMoreBusy = ref(false)
const loadMoreError = ref('')
const submitError = ref<SubmitError | null>(null)
const slowHint = ref(false)
const lastSubmitted = ref('')
const notFoundQuery = ref('')
const emptyQuery = ref('')

const recent = ref<RecentItem[]>([])

let suggestTimer: ReturnType<typeof setTimeout> | null = null
let blurTimer: ReturnType<typeof setTimeout> | null = null
let suggestController: AbortController | null = null
let submitController: AbortController | null = null
let loadMoreController: AbortController | null = null
let suggestSeq = 0
let submitSeq = 0

class SearchRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message)
  }
}

function abortError(): Error {
  const error = new Error('Aborted')
  error.name = 'AbortError'
  return error
}

function normalizeDigits(value: string): string {
  return value.replace(/\D/g, '')
}

function isValidInn10(inn: string): boolean {
  if (!/^\d{10}$/.test(inn)) return false
  const digits = inn.split('').map(Number)
  const weights = [2, 4, 10, 3, 5, 9, 4, 6, 8]
  const sum = weights.reduce((acc, weight, index) => acc + weight * digits[index], 0)
  return (sum % 11) % 10 === digits[9]
}

function isValidInn12(inn: string): boolean {
  if (!/^\d{12}$/.test(inn)) return false
  const digits = inn.split('').map(Number)
  const weights11 = [7, 2, 4, 10, 3, 5, 9, 4, 6, 8]
  const weights12 = [3, 7, 2, 4, 10, 3, 5, 9, 4, 6, 8]
  const sum11 = weights11.reduce((acc, weight, index) => acc + weight * digits[index], 0)
  const sum12 = weights12.reduce((acc, weight, index) => acc + weight * digits[index], 0)
  return (sum11 % 11) % 10 === digits[10] && (sum12 % 11) % 10 === digits[11]
}

function isValidOgrn(ogrn: string, length: 13 | 15): boolean {
  const pattern = length === 13 ? /^\d{13}$/ : /^\d{15}$/
  if (!pattern.test(ogrn)) return false
  const control = Number(ogrn.slice(-1))
  const body = BigInt(ogrn.slice(0, -1))
  const divisor = length === 13 ? BigInt(11) : BigInt(13)
  return Number(body % divisor) % 10 === control
}

function isValidOgrn13(ogrn: string): boolean {
  return isValidOgrn(ogrn, 13)
}

function isValidOgrn15(ogrn: string): boolean {
  return isValidOgrn(ogrn, 15)
}

function parseQuery(raw: string): ParsedQuery {
  const value = raw.trim()
  if (!value) {
    return { kind: 'invalid', message: 'Введите ИНН, ОГРН, ОГРНИП или название компании.' }
  }
  if (/^[\d\s-]+$/.test(value)) {
    const digits = normalizeDigits(value)
    if (digits.length === 10) {
      if (!isValidInn10(digits)) {
        return {
          kind: 'invalid',
          message: 'Некорректный ИНН: проверьте 10 или 12 цифр и контрольную сумму.',
        }
      }
      return { kind: 'inn', value: digits }
    }
    if (digits.length === 12) {
      if (!isValidInn12(digits)) {
        return {
          kind: 'invalid',
          message: 'Некорректный ИНН ИП: проверьте 12 цифр и контрольную сумму.',
        }
      }
      return { kind: 'inn', value: digits }
    }
    if (digits.length === 13) {
      if (!isValidOgrn13(digits)) {
        return {
          kind: 'invalid',
          message: 'Некорректный ОГРН/ОГРНИП: проверьте 13 или 15 цифр и контрольную сумму.',
        }
      }
      return { kind: 'ogrn', value: digits }
    }
    if (digits.length === 15) {
      if (!isValidOgrn15(digits)) {
        return {
          kind: 'invalid',
          message: 'Некорректный ОГРНИП: проверьте 15 цифр и контрольную сумму.',
        }
      }
      return { kind: 'ogrn', value: digits }
    }
    return {
      kind: 'invalid',
      message: 'ИНН содержит 10 или 12 цифр, ОГРН/ОГРНИП — 13 или 15. Проверьте номер.',
    }
  }
  if (value.length < 2) {
    return { kind: 'invalid', message: 'Введите минимум 2 символа названия компании.' }
  }
  return { kind: 'text', value }
}

function sourceLabel(source?: string | null): string {
  if (!source) return 'ЕГРЮЛ'
  const map: Record<string, string> = {
    egrul: 'ЕГРЮЛ',
    egrul_msp: 'ЕГРЮЛ',
    msp: 'Реестр МСП',
    bfo: 'БФО',
  }
  return map[source.toLowerCase()] ?? source
}

function statusLabel(status?: string | null): string {
  const value = (status ?? '').toUpperCase()
  if (['ACTIVE', 'ДЕЙСТВУЮЩАЯ', 'ДЕЙСТВУЮЩЕЕ', 'ДЕЙСТВУЕТ'].includes(value)) return 'Действующая'
  if (['LIQUIDATED', 'CLOSED', 'ЛИКВИДИРОВАНА'].includes(value)) return 'Ликвидирована'
  if (['LIQUIDATING', 'В ПРОЦЕССЕ ЛИКВИДАЦИИ'].includes(value)) return 'В процессе ликвидации'
  if (['BANKRUPT', 'БАНКРОТ'].includes(value)) return 'Банкрот'
  return status?.trim() || 'Статус не указан'
}

function statusTone(status?: string | null): 'ok' | 'bad' | 'neutral' {
  const value = statusLabel(status)
  if (value === 'Действующая') return 'ok'
  if (value === 'Ликвидирована' || value === 'В процессе ликвидации' || value === 'Банкрот') return 'bad'
  return 'neutral'
}

function reportPath(item: { inn?: string | null; ogrn?: string | null }): string {
  const id = item.inn || item.ogrn
  return id ? `/party/${encodeURIComponent(id)}` : '/'
}

function isSearchItem(value: unknown): value is SearchItem {
  if (!value || typeof value !== 'object') return false
  const item = value as Record<string, unknown>
  return typeof item.inn === 'string' && item.inn.length > 0 && typeof item.name === 'string' && item.name.length > 0
}

function loadRecent() {
  if (!import.meta.client) return
  try {
    const raw = window.localStorage.getItem(RECENT_KEY)
    if (!raw) return
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return
    recent.value = parsed
      .filter(
        (item: unknown): item is RecentItem =>
          !!item &&
          typeof item === 'object' &&
          typeof (item as RecentItem).inn === 'string' &&
          typeof (item as RecentItem).name === 'string',
      )
      .slice(0, 5)
  } catch {
    recent.value = []
  }
}

function saveRecent() {
  if (!import.meta.client) return
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(recent.value))
  } catch {
    // localStorage может быть недоступен — недавние проверки просто не сохранятся
  }
}

function rememberRecent(item: { inn?: string | null; ogrn?: string | null; name?: string | null; status?: string | null }) {
  if (!item?.inn) return
  const entry: RecentItem = {
    inn: item.inn,
    ogrn: item.ogrn ?? '',
    name: item.name || item.inn,
    status: item.status ?? '',
    savedAt: new Date().toISOString(),
  }
  const rest = recent.value.filter(existing => existing.inn !== entry.inn)
  recent.value = [entry, ...rest].slice(0, 5)
  saveRecent()
}

function clearRecent() {
  recent.value = []
  saveRecent()
}

function headers(): Record<string, string> {
  const result: Record<string, string> = { Accept: 'application/json' }
  if (accessToken.value) result.Authorization = `Bearer ${accessToken.value}`
  return result
}

async function requestSearch(
  raw: string,
  options: { limit?: number; autocomplete?: boolean; signal?: AbortSignal } = {},
): Promise<{ items: SearchItem[]; total: number; degraded: boolean }> {
  const q = raw.trim()
  const params = new URLSearchParams({
    q,
    limit: String(options.limit ?? 10),
  })
  if (options.autocomplete) params.set('autocomplete', 'true')

  const controller = new AbortController()
  let timedOut = false
  const timeout = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, REQUEST_TIMEOUT_MS)
  const abortListener = () => controller.abort()
  if (options.signal) {
    if (options.signal.aborted) {
      clearTimeout(timeout)
      throw abortError()
    }
    options.signal.addEventListener('abort', abortListener, { once: true })
  }

  try {
    const response = await fetch(`/api/v1/party/search?${params.toString()}`, {
      headers: headers(),
      signal: controller.signal,
    })
    if (!response.ok) {
      let payload: any = null
      try {
        payload = await response.json()
      } catch {
        payload = null
      }
      const code = typeof payload?.error?.code === 'string' ? payload.error.code : `HTTP_${response.status}`
      const message =
        typeof payload?.error?.message === 'string'
          ? payload.error.message
          : response.status === 404
            ? 'По запросу ничего не найдено.'
            : response.status === 400
              ? 'Некорректный поисковый запрос.'
              : `Сервис вернул ошибку ${response.status}.`
      throw new SearchRequestError(response.status, code, message)
    }
    const json = await response.json().catch(() => null)
    if (!json || json.success !== true || !json.data) {
      throw new SearchRequestError(502, 'BAD_RESPONSE', 'Не удалось разобрать ответ сервиса.')
    }
    const items = Array.isArray(json.data.items) ? json.data.items.filter(isSearchItem) : []
    const total = Number.isInteger(json.data.total) ? json.data.total : items.length
    return { items, total, degraded: json.data.degraded === true }
  } catch (error) {
    if (error instanceof SearchRequestError) throw error
    if (timedOut) {
      throw new SearchRequestError(0, 'TIMEOUT', 'Сервис отвечает слишком долго. Попробуйте ещё раз.')
    }
    if (options.signal?.aborted) throw abortError()
    throw new SearchRequestError(0, 'NETWORK', 'Не удалось связаться с сервисом. Проверьте подключение и повторите запрос.')
  } finally {
    clearTimeout(timeout)
    options.signal?.removeEventListener('abort', abortListener)
  }
}

function resetSuggestions() {
  suggestions.value = []
  suggestionsOpen.value = false
  suggestionsLoading.value = false
  suggestionsError.value = ''
  activeIndex.value = -1
}

function stopSuggestions(close = true) {
  if (suggestTimer) {
    clearTimeout(suggestTimer)
    suggestTimer = null
  }
  suggestController?.abort()
  suggestController = null
  suggestSeq += 1
  suggestionsLoading.value = false
  if (close) {
    suggestionsOpen.value = false
    activeIndex.value = -1
  }
}

async function loadSuggestions(raw: string) {
  const q = raw.trim()
  if (q.length < 1) return
  const seq = ++suggestSeq
  suggestController?.abort()
  const local = new AbortController()
  suggestController = local
  suggestionsLoading.value = true
  suggestionsError.value = ''
  try {
    const response = await requestSearch(q, { limit: 6, autocomplete: true, signal: local.signal })
    if (seq !== suggestSeq || local.signal.aborted) return
    suggestions.value = response.items
    if (response.degraded && !response.items.length) {
      suggestionsError.value = 'Поиск подсказок временно ограничен. Введите ИНН или ОГРН и нажмите «Проверить».'
    } else {
      suggestionsError.value = ''
    }
    suggestionsOpen.value = true
    activeIndex.value = -1
  } catch (error) {
    if (seq !== suggestSeq || local.signal.aborted || (error as Error)?.name === 'AbortError') return
    suggestions.value = []
    if (error instanceof SearchRequestError && error.status === 400) {
      suggestionsError.value = 'Введите запрос для поиска.'
    } else if (error instanceof SearchRequestError && error.status === 404) {
      suggestionsError.value = ''
    } else {
      suggestionsError.value = 'Поиск подсказок временно недоступен. Проверьте ИНН/ОГРН или повторите позже.'
    }
    suggestionsOpen.value = true
    activeIndex.value = -1
  } finally {
    if (seq === suggestSeq && !local.signal.aborted) suggestionsLoading.value = false
  }
}

function scheduleSuggestions(raw: string) {
  if (suggestTimer) {
    clearTimeout(suggestTimer)
    suggestTimer = null
  }
  suggestController?.abort()
  suggestController = null
  suggestSeq += 1
  suggestionsLoading.value = false

  const q = raw.trim()
  if (q.length < 1) {
    resetSuggestions()
    suggestionsOpen.value = true
    return
  }
  const isNumeric = /^[\d\s-]+$/.test(q)
  if (isNumeric && normalizeDigits(q).length >= 10) {
    suggestionsOpen.value = false
    suggestions.value = []
    suggestionsError.value = ''
    activeIndex.value = -1
    return
  }

  suggestTimer = setTimeout(() => {
    suggestTimer = null
    void loadSuggestions(q)
  }, 220)
}

function resetResult() {
  submitController?.abort()
  submitController = null
  loadMoreController?.abort()
  loadMoreController = null
  submitSeq += 1
  resultState.value = 'idle'
  results.value = []
  resultTotal.value = 0
  searchLimit.value = SEARCH_LIMIT_INITIAL
  loadMoreBusy.value = false
  loadMoreError.value = ''
  submitError.value = null
  slowHint.value = false
  notFoundQuery.value = ''
  emptyQuery.value = ''
}

function onInput(event: Event) {
  const target = event.target as HTMLInputElement | null
  if (!target) return
  query.value = target.value.slice(0, 100)
  fieldError.value = ''
  if (resultState.value !== 'idle') resetResult()
  scheduleSuggestions(query.value)
}

function onInputKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    if (suggestionsOpen.value || suggestionsLoading.value) {
      event.preventDefault()
      stopSuggestions(true)
    }
    return
  }
  if (!suggestionsOpen.value || !suggestions.value.length) return
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    activeIndex.value = (activeIndex.value + 1) % suggestions.value.length
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    activeIndex.value = activeIndex.value <= 0 ? suggestions.value.length - 1 : activeIndex.value - 1
  } else if (event.key === 'Enter' && activeIndex.value >= 0) {
    event.preventDefault()
    const item = suggestions.value[activeIndex.value]
    if (item) selectSuggestion(item)
  }
}

function onInputFocus() {
  if (blurTimer) {
    clearTimeout(blurTimer)
    blurTimer = null
  }
  const q = query.value.trim()
  if (!q) {
    suggestions.value = []
    suggestionsError.value = ''
    activeIndex.value = -1
    suggestionsOpen.value = true
    return
  }
  if (q.length >= 1 && (suggestions.value.length || suggestionsError.value)) {
    suggestionsOpen.value = true
    return
  }
  if (q.length >= 1) {
    void loadSuggestions(q)
  }
}

function selectPopular(value: string) {
  query.value = value
  fieldError.value = ''
  stopSuggestions(true)
  void runSubmit(value)
}

function onInputBlur() {
  if (blurTimer) clearTimeout(blurTimer)
  blurTimer = setTimeout(() => {
    suggestionsOpen.value = false
    activeIndex.value = -1
  }, 160)
}

function selectSuggestion(item: SearchItem) {
  stopSuggestions(true)
  query.value = item.inn || item.name
  fieldError.value = ''
  rememberRecent(item)
  void router.push(reportPath(item))
}

async function runSubmit(rawQuery: string) {
  const raw = rawQuery.trim()
  stopSuggestions(true)
  if (resultState.value === 'loading') {
    submitController?.abort()
    submitController = null
  }
  const parsed = parseQuery(raw)
  if (parsed.kind === 'invalid') {
    fieldError.value = parsed.message
    resetResult()
    await nextTick()
    inputRef.value?.focus()
    return
  }

  fieldError.value = ''
  lastSubmitted.value = raw
  submitController?.abort()
  loadMoreController?.abort()
  loadMoreController = null
  loadMoreBusy.value = false
  loadMoreError.value = ''
  const local = new AbortController()
  submitController = local
  const seq = ++submitSeq

  resultState.value = 'loading'
  results.value = []
  resultTotal.value = 0
  searchLimit.value = SEARCH_LIMIT_INITIAL
  submitError.value = null
  slowHint.value = false
  notFoundQuery.value = ''
  emptyQuery.value = ''

  const slowTimer = setTimeout(() => {
    if (seq === submitSeq && resultState.value === 'loading') slowHint.value = true
  }, SLOW_HINT_MS)

  try {
    const response = await requestSearch(raw, { limit: SEARCH_LIMIT_INITIAL, signal: local.signal })
    if (seq !== submitSeq || local.signal.aborted) return

    if (response.degraded && !response.items.length) {
      resultState.value = 'degraded'
      submitError.value = {
        title: 'Поиск временно ограничен',
        message: 'Сервис вернул неполный ответ: результаты могут быть неполными. Попробуйте повторить запрос.',
        hint: 'Также можно ввести ИНН или ОГРН и проверить компанию напрямую.',
      }
      return
    }

    if (parsed.kind === 'inn' || parsed.kind === 'ogrn') {
      const match = response.items.find(item =>
        parsed.kind === 'inn' ? item.inn === parsed.value : item.ogrn === parsed.value,
      )
      if (match) {
        rememberRecent(match)
        await router.push(`/party/${encodeURIComponent(parsed.value)}`)
        return
      }
      notFoundQuery.value = raw
      resultState.value = 'not-found'
      return
    }

    if (response.items.length) {
      results.value = response.items
      resultTotal.value = Math.max(response.total, response.items.length)
      resultState.value = 'results'
      return
    }
    emptyQuery.value = raw
    resultState.value = 'empty'
  } catch (error) {
    if (seq !== submitSeq || local.signal.aborted || (error as Error)?.name === 'AbortError') return
    if (error instanceof SearchRequestError) {
      if (error.status === 404) {
        notFoundQuery.value = raw
        resultState.value = 'not-found'
        return
      }
      if (error.status === 400 && parsed.kind !== 'text') {
        fieldError.value = error.message
        resultState.value = 'idle'
        await nextTick()
        inputRef.value?.focus()
        return
      }
      if (error.code === 'TIMEOUT') {
        submitError.value = {
          title: 'Сервис отвечает слишком долго',
          message: error.message,
          hint: 'Попробуйте повторить запрос через несколько секунд.',
        }
        resultState.value = 'error'
        return
      }
      if (error.status === 400) {
        submitError.value = {
          title: 'Проверьте запрос',
          message: error.message,
          hint: 'Укажите минимум 2 символа названия, 10/12-значный ИНН или 13/15-значный ОГРН/ОГРНИП.',
        }
        resultState.value = 'error'
        return
      }
      submitError.value = {
        title: error.status >= 500 ? 'Сервис временно недоступен' : 'Не удалось выполнить поиск',
        message: error.message,
        hint: 'Попробуйте повторить запрос или введите ИНН/ОГРН.',
      }
      resultState.value = 'error'
      return
    }
    submitError.value = {
      title: 'Нет связи с сервисом',
      message: 'Не удалось получить ответ от сервиса поиска.',
      hint: 'Проверьте подключение к интернету и повторите запрос.',
    }
    resultState.value = 'error'
  } finally {
    clearTimeout(slowTimer)
  }
}

function submit() {
  void runSubmit(query.value)
}

const hasMoreResults = computed(() =>
  resultState.value === 'results' && results.value.length < resultTotal.value,
)
const showResultsFooter = computed(() =>
  resultState.value === 'results' && resultTotal.value > SEARCH_LIMIT_INITIAL,
)
const canLoadMore = computed(() =>
  hasMoreResults.value && searchLimit.value < SEARCH_LIMIT_MAX,
)
const companiesSearchPath = computed(() => ({
  path: '/companies',
  query: { q: (lastSubmitted.value || query.value).trim() },
}))

async function loadMore() {
  if (loadMoreBusy.value || resultState.value !== 'results') return
  if (!canLoadMore.value) return
  const raw = lastSubmitted.value.trim()
  if (!raw) return
  const nextLimit = Math.min(SEARCH_LIMIT_MAX, searchLimit.value + SEARCH_LIMIT_STEP)
  loadMoreController?.abort()
  const local = new AbortController()
  loadMoreController = local
  const seq = submitSeq
  loadMoreBusy.value = true
  loadMoreError.value = ''
  try {
    const response = await requestSearch(raw, { limit: nextLimit, signal: local.signal })
    if (seq !== submitSeq || local.signal.aborted) return
    if (response.degraded && !response.items.length) {
      loadMoreError.value = 'Не удалось загрузить дополнительные результаты: поиск временно ограничен.'
      return
    }
    const previousCount = results.value.length
    const seen = new Set(results.value.map(item => `${item.inn}|${item.ogrn || ''}`))
    const merged = [...results.value]
    for (const item of response.items) {
      const key = `${item.inn}|${item.ogrn || ''}`
      if (!seen.has(key)) {
        seen.add(key)
        merged.push(item)
      }
    }
    results.value = merged
    resultTotal.value = Math.max(response.total, merged.length)
    if (merged.length === previousCount && nextLimit < SEARCH_LIMIT_MAX) {
      // API вернул тот же срез — дальнейшее увеличение limit не даст новых записей.
      searchLimit.value = SEARCH_LIMIT_MAX
    } else {
      searchLimit.value = nextLimit
    }
  } catch (error) {
    if (seq !== submitSeq || local.signal.aborted || (error as Error)?.name === 'AbortError') return
    loadMoreError.value = error instanceof SearchRequestError
      ? error.message
      : 'Не удалось загрузить дополнительные результаты. Проверьте подключение и повторите попытку.'
  } finally {
    if (seq === submitSeq) loadMoreBusy.value = false
  }
}

function retry() {
  const raw = lastSubmitted.value || query.value
  if (!raw.trim()) return
  void runSubmit(raw)
}

function clearQuery() {
  resetResult()
  stopSuggestions(true)
  query.value = ''
  fieldError.value = ''
  void nextTick(() => inputRef.value?.focus())
}

function editQuery() {
  resetResult()
  fieldError.value = ''
  void nextTick(() => {
    inputRef.value?.focus()
    inputRef.value?.select()
  })
}

function applyExample(example: { query: string }) {
  resetResult()
  fieldError.value = ''
  query.value = example.query
  void nextTick(() => inputRef.value?.focus())
  void runSubmit(example.query)
}

const activeOptionId = computed(() =>
  suggestionsOpen.value && activeIndex.value >= 0 ? `ls-opt-${activeIndex.value}` : undefined,
)

const describedBy = computed(() => {
  if (fieldError.value) return 'ls-field-error'
  return 'ls-hint'
})

const isSubmitting = computed(() => resultState.value === 'loading')

onMounted(() => {
  loadRecent()
})

onBeforeUnmount(() => {
  if (suggestTimer) clearTimeout(suggestTimer)
  if (blurTimer) clearTimeout(blurTimer)
  suggestController?.abort()
  submitController?.abort()
  loadMoreController?.abort()
})
</script>

<template>
  <div class="ls">
    <!-- 1. Hero: поиск, примеры и декоративная графика -->
    <section class="ls-hero" aria-labelledby="ls-title">
      <img class="ls-hero__decor ls-hero__decor--left" src="/img/hero/hero-left.svg" alt="" aria-hidden="true" />
      <img class="ls-hero__decor ls-hero__decor--right" src="/img/hero/hero-right.svg" alt="" aria-hidden="true" />
      <div class="container ls-hero__inner">
        <p class="ls-eyebrow"><UIcon name="i-lucide-shield-check" aria-hidden="true" />Проверка контрагентов</p>
        <h1 id="ls-title" class="ls-title">Проверка контрагента по ИНН, ОГРН или названию</h1>
        <div class="ls-hero__intro">
          <p class="ls-lead">
            Помогаем быстро оценить надёжность контрагента: реквизиты ЕГРЮЛ,
            риски, финансы, суды и проверки — с источником и датой у каждого факта.
          </p>
        </div>

        <form ref="formRef" class="ls-form" role="search" novalidate @submit.prevent="submit">
          <label class="ls-label visually-hidden" for="ls-query">ИНН, ОГРН или название компании</label>
          <div class="ls-row">
            <div class="ls-field">
              <UIcon name="i-lucide-search" class="ls-field__icon" aria-hidden="true" />
              <input
                id="ls-query"
                ref="inputRef"
                :value="query"
                class="ls-input"
                type="text"
                name="q"
                autocomplete="off"
                autocapitalize="off"
                spellcheck="false"
                maxlength="100"
                placeholder="Название, ИНН или ОГРН"
                role="combobox"
                aria-autocomplete="list"
                aria-haspopup="listbox"
                aria-controls="ls-suggestions"
                :aria-expanded="suggestionsOpen && !suggestionsLoading"
                :aria-activedescendant="activeOptionId"
                :aria-invalid="fieldError ? 'true' : undefined"
                :aria-describedby="describedBy"
                :disabled="false"
                @input="onInput"
                @keydown="onInputKeydown"
                @focus="onInputFocus"
                @blur="onInputBlur"
              />
              <span v-if="suggestionsLoading" class="ls-spinner" aria-hidden="true"></span>
              <button
                v-else-if="query"
                type="button"
                class="ls-clear"
                aria-label="Очистить запрос"
                @mousedown.prevent
                @click="clearQuery"
              >
                <UIcon name="i-lucide-x" aria-hidden="true" />
              </button>

              <div
                v-show="suggestionsOpen && !suggestionsLoading"
                id="ls-suggestions"
                class="ls-suggest"
              >
                <div
                  v-if="suggestionsOpen && !suggestionsLoading && !query.trim()"
                  class="ls-suggest__popular"
                  role="listbox"
                  aria-label="Популярные запросы"
                >
                  <p class="ls-suggest__popular-title">Популярные запросы</p>
                  <ul class="ls-suggest__popular-list">
                    <li v-for="(name, index) in POPULAR_QUERIES" :key="name">
                      <button
                        :id="`ls-pop-${index}`"
                        type="button"
                        class="ls-suggest__popular-item"
                        @mousedown.prevent
                        @click="selectPopular(name)"
                      >
                        <UIcon name="i-lucide-trending-up" aria-hidden="true" />
                        <span>{{ name }}</span>
                      </button>
                    </li>
                  </ul>
                </div>
                <ul
                  v-else-if="suggestionsOpen && !suggestionsLoading && suggestions.length"
                  class="ls-suggest__list"
                  role="listbox"
                  aria-label="Найденные компании"
                >
                  <li
                    v-for="(item, index) in suggestions"
                    :id="`ls-opt-${index}`"
                    :key="`${item.inn}-${index}`"
                    class="ls-suggest__item"
                    :class="{ 'ls-suggest__item--active': activeIndex === index }"
                    role="option"
                    :aria-selected="activeIndex === index"
                    @mousedown.prevent
                    @click="selectSuggestion(item)"
                    @mouseenter="activeIndex = index"
                  >
                    <span class="ls-suggest__name">{{ searchDisplayName(item) }}</span>
                    <span class="ls-suggest__meta ls-suggest__meta--cell">
                      <span>{{ searchSecondLine(item) }}</span>
                    </span>
                  </li>
                </ul>
                <p
                  v-else-if="suggestionsOpen && !suggestionsLoading"
                  class="ls-suggest__note"
                  role="status"
                >
                  {{ suggestionsError || 'Ничего не найдено — уточните запрос или введите ИНН/ОГРН.' }}
                </p>
              </div>
            </div>

            <button type="submit" class="ls-btn ls-btn--primary ls-submit" :disabled="isSubmitting">
              <span v-if="isSubmitting" class="ls-btn__spinner" aria-hidden="true"></span>
              <UIcon v-else name="i-lucide-search" aria-hidden="true" />
              {{ isSubmitting ? 'Ищем…' : 'Проверить' }}
            </button>
          </div>

          <p v-if="fieldError" id="ls-field-error" class="ls-field-error" role="alert">
            <UIcon name="i-lucide-circle-alert" aria-hidden="true" />
            {{ fieldError }}
          </p>
          <p v-else id="ls-hint" class="ls-hint visually-hidden">
            ИНН — 10 или 12 цифр, ОГРН/ОГРНИП — 13 или 15 цифр. Для поиска по названию начните
            вводить — покажем подсказки из реестра.
          </p>
        </form>

        <div class="ls-examples" aria-label="Примеры запросов">
          <span class="ls-examples__label">Примеры:</span>
          <button
            v-for="example in EXAMPLES"
            :key="example.query"
            type="button"
            class="ls-example"
            :title="example.hint"
            @click="applyExample(example)"
          >
            <UIcon name="i-lucide-building-2" aria-hidden="true" />
            {{ example.label }}
          </button>
        </div>

        <ul class="ls-features" aria-label="Разделы проверки в примере отчёта">
          <li v-for="feature in FEATURES" :key="feature.label">
            <NuxtLink
              :to="feature.to"
              class="ls-feature"
              :style="{
                '--feature-ink': feature.ink,
                '--feature-tint': feature.tint,
                '--feature-border': feature.border,
              }"
            >
              <span class="ls-feature__ico" aria-hidden="true"><UIcon :name="feature.icon" /></span>
              <span class="ls-feature__label">{{ feature.label }}</span>
            </NuxtLink>
          </li>
        </ul>
      </div>
    </section>

    <!-- Результаты поиска / недавние проверки -->
    <section class="ls-search-panel" aria-label="Результаты проверки">
      <div class="container ls-layout">
        <section class="ls-result" aria-label="Результаты проверки" :aria-busy="isSubmitting">
          <p class="visually-hidden" role="status" aria-live="polite">
            <template v-if="resultState === 'loading'">Ищем компанию…</template>
            <template v-else-if="resultState === 'results'">Найдено компаний: {{ resultTotal }}</template>
            <template v-else-if="resultState === 'not-found'">Компания не найдена</template>
            <template v-else-if="resultState === 'empty'">Ничего не найдено</template>
            <template v-else-if="resultState === 'error' || resultState === 'degraded'">
              {{ submitError?.title || 'Ошибка поиска' }}
            </template>
          </p>

          <div v-if="resultState === 'loading'" class="ls-state ls-loading">
            <LoadingSkeleton variant="card" :rows="4" label="Ищем компанию…" />
            <p class="ls-loading__text" role="status" aria-live="polite">
              {{ slowHint
                ? 'Запрос занимает больше времени, чем обычно. Продолжаем искать…'
                : 'Ищем компанию по официальным реестрам…' }}
            </p>
          </div>

          <ErrorState
            v-else-if="resultState === 'error' || resultState === 'degraded'"
            :title="submitError?.title || 'Не удалось выполнить поиск'"
            :message="submitError?.message || 'Попробуйте повторить запрос.'"
            :hint="submitError?.hint || ''"
            retry-label="Повторить"
            :show-retry="true"
            @retry="retry"
          />

          <EmptyState
            v-else-if="resultState === 'not-found'"
            title="Компания не найдена"
            :description="`По запросу «${notFoundQuery}» компания не найдена в официальных реестрах. Проверьте ИНН/ОГРН или уточните название.`"
            icon="i-lucide-building-2"
          >
            <button type="button" class="ls-btn ls-btn--secondary" @click="editQuery">Изменить запрос</button>
            <button type="button" class="ls-btn ls-btn--ghost" @click="retry">Повторить</button>
          </EmptyState>

          <EmptyState
            v-else-if="resultState === 'empty'"
            title="Ничего не найдено"
            :description="`По запросу «${emptyQuery}» компании не найдены. Уточните название или введите ИНН/ОГРН.`"
            icon="i-lucide-search"
          >
            <button type="button" class="ls-btn ls-btn--secondary" @click="editQuery">Изменить запрос</button>
            <button type="button" class="ls-btn ls-btn--ghost" @click="retry">Повторить</button>
          </EmptyState>

          <div v-else-if="resultState === 'results'" class="ls-results">
            <div class="ls-results__head">
              <h2 class="ls-results__title">Результаты поиска</h2>
              <p class="ls-results__count">Найдено компаний: {{ resultTotal }}</p>
            </div>
            <ul class="ls-results__list">
              <li v-for="item in results" :key="item.inn">
                <NuxtLink :to="reportPath(item)" class="ls-card" @click="rememberRecent(item)">
                  <span class="ls-card__top">
                    <span class="ls-card__name">{{ searchDisplayName(item) }}</span>
                    <StatusBadge :label="statusLabel(item.status)" :tone="statusTone(item.status)" />
                  </span>
                  <span class="ls-card__meta">
                    <span>{{ item.inn ? `ИНН ${item.inn}` : (item.ogrn ? `ОГРН ${item.ogrn}` : '') }}</span>
                    <template v-if="searchRegionName(item)"><span>{{ searchRegionName(item) }}</span></template>
                    <template v-if="item.okved"><span>ОКВЭД {{ item.okved }}</span></template>
                  </span>
                  <span class="ls-card__badges">
                    <span class="ls-chip" :class="{ 'ls-chip--muted': !item.is_msp }">
                      {{ item.is_msp ? 'В реестре МСП' : 'Не входит в МСП' }}
                    </span>
                    <SourceBadge v-if="item.source" :source="sourceLabel(item.source)" />
                  </span>
                  <span class="ls-card__go">
                    Открыть отчёт
                    <UIcon name="i-lucide-arrow-right" aria-hidden="true" />
                  </span>
                </NuxtLink>
              </li>
            </ul>
            <div v-if="showResultsFooter" class="ls-results__more">
              <button
                v-if="canLoadMore"
                type="button"
                class="ls-btn ls-btn--secondary"
                :disabled="loadMoreBusy"
                :aria-busy="loadMoreBusy ? 'true' : undefined"
                @click="loadMore"
              >
                <UIcon v-if="loadMoreBusy" name="i-lucide-loader-circle" class="ls-results__spin" aria-hidden="true" />
                {{ loadMoreBusy ? 'Загружаем…' : 'Показать ещё' }}
              </button>
              <p v-if="loadMoreError" class="ls-results__more-error" role="alert">{{ loadMoreError }}</p>
              <NuxtLink :to="companiesSearchPath" class="ls-results__all-link">
                Все результаты{{ resultTotal ? ` (${resultTotal})` : '' }}
                <UIcon name="i-lucide-arrow-right" aria-hidden="true" />
              </NuxtLink>
            </div>
          </div>

          <div v-else class="ls-idle">
            <div class="ls-idle__head">
              <div>
                <p class="ls-kicker">Что внутри досье</p>
                <h2 class="ls-idle__title">
                  <UIcon name="i-lucide-layers" class="ls-h2__ico" aria-hidden="true" />
                  <span>Что показывает проверка</span>
                </h2>
              </div>
              <a href="#ls-title" class="ls-idle__cta">
                Проверить компанию
                <UIcon name="i-lucide-arrow-up-right" aria-hidden="true" />
              </a>
            </div>

            <div class="ls-idle__grid">
              <article class="ls-idle__card ls-idle__card--company">
                <header class="ls-idle__card-head">
                  <span class="ls-idle__num" aria-hidden="true">01</span>
                  <h3 class="ls-idle__card-title">
                    <UIcon name="i-lucide-building-2" aria-hidden="true" />
                    <span>Реквизиты и статус</span>
                  </h3>
                  <p class="ls-idle__card-sub">ЕГРЮЛ, ИНН, ОГРН, КПП, ОКВЭД, руководитель</p>
                </header>
                <div class="ls-mock ls-mock--company">
                  <div class="ls-mock-company__top">
                    <span class="ls-mock-company__logo" aria-hidden="true"><UIcon name="i-lucide-building-2" /></span>
                    <div class="ls-mock-company__id">
                      <p class="ls-mock-company__name">ООО «Северный Ветер»</p>
                      <p class="ls-mock-company__meta">ИНН 7017097811 · КПП 701701001</p>
                    </div>
                    <span class="ls-pill ls-pill--ok"><span class="ls-pill__dot" aria-hidden="true" />Действующая</span>
                  </div>
                  <dl class="ls-mock-company__rows">
                    <div>
                      <dt>ОГРН</dt>
                      <dd>1187017000001</dd>
                    </div>
                    <div>
                      <dt>ОКВЭД</dt>
                      <dd>63.11</dd>
                    </div>
                    <div>
                      <dt>Адрес</dt>
                      <dd>Томская область, г. Томск</dd>
                    </div>
                    <div>
                      <dt>Руководитель</dt>
                      <dd>Иванов И. И.</dd>
                    </div>
                  </dl>
                </div>
              </article>

              <article class="ls-idle__card ls-idle__card--finance">
                <header class="ls-idle__card-head">
                  <span class="ls-idle__num" aria-hidden="true">02</span>
                  <h3 class="ls-idle__card-title">
                    <UIcon name="i-lucide-chart-column" aria-hidden="true" />
                    <span>Финансы и налоги</span>
                  </h3>
                  <p class="ls-idle__card-sub">Выручка, прибыль и налоги по годам</p>
                </header>
                <div class="ls-mock ls-mock--finance">
                  <div class="ls-mock-finance__head">
                    <div>
                      <span class="ls-mock-finance__label">Выручка · 2025</span>
                      <strong class="ls-mock-finance__value">185 млн ₽</strong>
                    </div>
                    <span class="ls-mock-trend">
                      <UIcon name="i-lucide-trending-up" aria-hidden="true" />
                      +14%
                    </span>
                  </div>
                  <div class="ls-mock-chart" role="img" aria-label="Выручка 140, 162 и 185 млн рублей и прибыль 15, 24 и 35 млн рублей за 2023–2025 годы">
                    <div
                      v-for="(row, index) in MINI_FINANCE"
                      :key="row.year"
                      class="ls-mock-chart__group"
                      aria-hidden="true"
                    >
                      <div class="ls-mock-chart__pair">
                        <span
                          class="ls-mock-chart__bar ls-mock-chart__bar--rev"
                          :style="{ '--h': `${Math.round((row.revenue / 185) * 100)}%`, '--d': `${index * 90}ms` }"
                        />
                        <span
                          class="ls-mock-chart__bar ls-mock-chart__bar--profit"
                          :style="{ '--h': `${Math.round((row.profit / 35) * 100)}%`, '--d': `${index * 90 + 70}ms` }"
                        />
                      </div>
                      <span class="ls-mock-chart__year">{{ row.year }}</span>
                    </div>
                  </div>
                  <ul class="ls-mock-finance__stats">
                    <li><span>Прибыль</span><strong>35 млн ₽</strong></li>
                    <li><span>Налоги</span><strong>9,3 млн ₽</strong></li>
                    <li><span>Штат</span><strong>14</strong></li>
                  </ul>
                </div>
              </article>

              <article class="ls-idle__card ls-idle__card--risk">
                <header class="ls-idle__card-head">
                  <span class="ls-idle__num" aria-hidden="true">03</span>
                  <h3 class="ls-idle__card-title">
                    <UIcon name="i-lucide-shield-check" aria-hidden="true" />
                    <span>Риски и надёжность</span>
                  </h3>
                  <p class="ls-idle__card-sub">Скоринг и факторы риска с источником</p>
                </header>
                <div class="ls-mock ls-mock--risk">
                  <div class="ls-mock-risk__score-row">
                    <div class="ls-mock-risk__gauge" role="img" aria-label="Скоринг надёжности 78 из 100, низкий риск">
                      <svg viewBox="0 0 120 68" aria-hidden="true" focusable="false">
                        <path class="ls-mock-risk__track" d="M10 60 A50 50 0 0 1 110 60" pathLength="100" />
                        <path class="ls-mock-risk__arc" d="M10 60 A50 50 0 0 1 110 60" pathLength="100" />
                      </svg>
                      <div class="ls-mock-risk__score"><strong>78</strong><span>из 100</span></div>
                    </div>
                    <div class="ls-mock-risk__verdict">
                      <span class="ls-pill ls-pill--ok"><span class="ls-pill__dot" aria-hidden="true" />Низкий риск</span>
                      <span class="ls-mock-risk__rules">правила 2026.12</span>
                    </div>
                  </div>
                  <ul class="ls-mock-risk__factors">
                    <li v-for="risk in MINI_RISKS" :key="risk.label">
                      <span class="ls-mock-dot" :class="`ls-mock-dot--${risk.tone}`" aria-hidden="true" />
                      <span>{{ risk.label }}</span>
                      <strong>{{ risk.value }}</strong>
                    </li>
                  </ul>
                </div>
              </article>

              <article class="ls-idle__card ls-idle__card--registries">
                <header class="ls-idle__card-head">
                  <span class="ls-idle__num" aria-hidden="true">04</span>
                  <h3 class="ls-idle__card-title">
                    <UIcon name="i-lucide-gavel" aria-hidden="true" />
                    <span>Суды и реестры</span>
                  </h3>
                  <p class="ls-idle__card-sub">Арбитраж, ФССП, банкротство, проверки, закупки, лицензии</p>
                </header>
                <div class="ls-mock ls-mock--registries">
                  <ul class="ls-mock-reg">
                    <li v-for="item in MINI_REGISTRIES" :key="item.label" class="ls-mock-reg__item">
                      <span class="ls-mock-reg__ico" aria-hidden="true"><UIcon :name="item.icon" /></span>
                      <span class="ls-mock-reg__label">{{ item.label }}</span>
                      <strong class="ls-mock-reg__val">{{ item.value }}</strong>
                    </li>
                  </ul>
                </div>
              </article>
            </div>
          </div>
        </section>

        <aside v-if="recent.length" class="ls-side" aria-labelledby="ls-recent-title">
          <div class="ls-recent">
            <div class="ls-recent__head">
              <h2 id="ls-recent-title" class="ls-recent__title">Недавние проверки</h2>
              <button type="button" class="ls-link-btn" @click="clearRecent">Очистить</button>
            </div>
            <ul class="ls-recent__list">
              <li v-for="item in recent" :key="item.inn">
                <NuxtLink
                  :to="reportPath({ inn: item.inn })"
                  class="ls-recent__link"
                  @click="rememberRecent(item)"
                >
                  <span class="ls-recent__name">{{ item.name }}</span>
                  <span class="ls-recent__meta">
                    ИНН {{ item.inn }}<template v-if="item.ogrn"> · ОГРН {{ item.ogrn }}</template>
                  </span>
                </NuxtLink>
              </li>
            </ul>
          </div>
        </aside>
      </div>
    </section>

    <!-- Полоса цифр / доверия -->
    <section class="ls-trust" aria-label="Коротко о сервисе">
      <div class="container">
        <ul class="ls-trust__grid">
          <li v-for="stat in TRUST_STATS" :key="stat.label" class="ls-trust__item">
            <span class="ls-trust__value">{{ stat.value }}</span>
            <span class="ls-trust__label">
              <UIcon :name="stat.icon" class="ls-trust__ico" aria-hidden="true" />
              <span>{{ stat.label }}</span>
            </span>
          </li>
        </ul>
      </div>
    </section>

    <!-- Пример отчёта (app-frame) -->
    <section id="report-example" class="ls-preview" aria-labelledby="ls-preview-title">
      <div class="container ls-preview__grid">
        <div class="ls-preview__copy">
          <p class="ls-kicker">Отчёт по компании</p>
          <h2 id="ls-preview-title" class="ls-h2">
            <UIcon name="i-lucide-file-text" class="ls-h2__ico" aria-hidden="true" />
            <span>Пример отчёта</span>
          </h2>
          <p class="ls-body">
            Реквизиты и статус, риски с источниками, финансы и графики, суды, ФССП,
            банкротство, проверки, госзакупки, лицензии и связи — в одном отчёте.
          </p>
          <ul class="ls-preview__points">
            <li>
              <span class="ls-preview__point-icon" aria-hidden="true"><UIcon name="i-lucide-building-2" /></span>
              <span class="ls-preview__point-body">
                <span class="ls-preview__point-label">Реквизиты и статус</span>
                <span class="ls-preview__point-value">ЕГРЮЛ, реестр МСП, Росстат — с датой обновления</span>
              </span>
            </li>
            <li>
              <span class="ls-preview__point-icon" aria-hidden="true"><UIcon name="i-lucide-chart-column" /></span>
              <span class="ls-preview__point-body">
                <span class="ls-preview__point-label">Финансы и налоги</span>
                <span class="ls-preview__point-value">Все годы БФО: выручка, прибыль, долги — графиком и таблицей</span>
              </span>
            </li>
            <li>
              <span class="ls-preview__point-icon" aria-hidden="true"><UIcon name="i-lucide-shield-check" /></span>
              <span class="ls-preview__point-body">
                <span class="ls-preview__point-label">Риски и суды</span>
                <span class="ls-preview__point-value">Факторы риска, арбитраж, ФССП и банкротство с провенансом</span>
              </span>
            </li>
            <li>
              <span class="ls-preview__point-icon" aria-hidden="true"><UIcon name="i-lucide-network" /></span>
              <span class="ls-preview__point-body">
                <span class="ls-preview__point-label">Связи и лицензии</span>
                <span class="ls-preview__point-value">Учредители, руководители, дочерние компании, ЦБ и Роспатент</span>
              </span>
            </li>
          </ul>
          <a href="#ls-title" class="ls-text-link">
            Подробнее о проверке контрагента
            <UIcon name="i-lucide-arrow-right" aria-hidden="true" />
          </a>
        </div>

        <!-- app-frame: реальный фрагмент отчёта по фикстуре 7017097811 -->
        <aside class="ls-appframe" aria-label="Пример отчёта: ООО «Северный Ветер»">
          <div class="ls-appframe__bar">
            <span class="ls-appframe__path">
              <UIcon name="i-lucide-file-text" aria-hidden="true" />
              Досье компании
            </span>
            <span class="ls-appframe__tabs" aria-hidden="true">
              <span class="is-active">Сводка</span>
              <span>Финансы</span>
              <span>Суды</span>
              <span>Связи</span>
            </span>
            <span class="ls-appframe__id">ИНН 7017097811</span>
          </div>
          <div class="ls-appframe__body">
            <div class="ls-appframe__head">
              <div>
                <p class="ls-appframe__kicker">Сводка · ЕГРЮЛ</p>
                <p class="ls-appframe__name">ООО «Северный Ветер»</p>
                <p class="ls-appframe__meta">Томская область · ОГРН 1187017000001</p>
              </div>
              <div class="ls-appframe__badges">
                <StatusBadge label="Действующая" tone="ok" />
                <RiskBadge level="low" label="Низкий риск" :score="78" />
              </div>
            </div>

            <div class="ls-appframe__verdict">
              <span class="ls-appframe__verdict-label">Вердикт риска</span>
              <span class="ls-appframe__verdict-value">Рисков не выявлено</span>
              <span class="ls-appframe__verdict-meta">Правил: 2026.12 · 15 источников · 15.12.2026</span>
            </div>

            <dl class="ls-appframe__facts">
              <div>
                <dt>Выручка · 2025</dt>
                <dd>185 000 000 ₽</dd>
              </div>
              <div>
                <dt>Прибыль · 2025</dt>
                <dd>35 000 000 ₽</dd>
              </div>
              <div>
                <dt>Суды</dt>
                <dd>0 дел</dd>
              </div>
              <div>
                <dt>Реестр МСП</dt>
                <dd>Микропредприятие</dd>
              </div>
            </dl>

            <div class="ls-appframe__chart" aria-label="Графики динамики: выручка и прибыль">
              <div class="ls-appframe__charts">
                <PartyFinanceChart
                  id="home-example-revenue"
                  title="Выручка по годам, ₽"
                  :points="EXAMPLE_REVENUE"
                />
                <PartyFinanceChart
                  id="home-example-profit"
                  title="Прибыль по годам, ₽"
                  :points="EXAMPLE_PROFIT"
                />
              </div>
            </div>

            <div class="ls-appframe__sources">
              <SourceBadge source="ЕГРЮЛ / ЕГРИП" updated-at="2026-12-14T18:00:00Z" />
              <SourceBadge source="ГИР БО" as-of="2026-12-15" />
              <SourceBadge source="Реестр МСП" updated-at="2026-12-12T23:00:00Z" />
            </div>

            <NuxtLink to="/party/7017097811?demo=1" class="ls-appframe__open">
              Открыть пример отчёта
              <UIcon name="i-lucide-arrow-right" aria-hidden="true" />
            </NuxtLink>
          </div>
        </aside>
      </div>
    </section>

    <!-- 2b. Граф связей и аффилированных компаний -->
    <section class="ls-graph" aria-labelledby="ls-graph-title">
      <div class="container ls-graph__grid">
        <div class="ls-graph__copy">
          <p class="ls-kicker">Связи и аффилированность</p>
          <h2 id="ls-graph-title" class="ls-h2">
            <UIcon name="i-lucide-network" class="ls-h2__ico" aria-hidden="true" />
            <span>Граф связей компаний</span>
          </h2>
          <p class="ls-body">
            Учредители, руководители, дочерние и связанные компании — на одной
            схеме. Узлы раскрашены по типу связи, доли и роли подписаны рядом,
            а полный перечень с периодами и ИНН дублируется таблицей.
          </p>
          <ul class="ls-graph__list">
            <li>
              <span class="ls-graph__label"><UIcon name="i-lucide-users" aria-hidden="true" />Учредители</span>
              <span class="ls-graph__desc">доли в капитале и совместное владение</span>
            </li>
            <li>
              <span class="ls-graph__label"><UIcon name="i-lucide-user-round" aria-hidden="true" />Руководители</span>
              <span class="ls-graph__desc">органы управления и периоды полномочий</span>
            </li>
            <li>
              <span class="ls-graph__label"><UIcon name="i-lucide-building" aria-hidden="true" />Дочерние компании</span>
              <span class="ls-graph__desc">зависимые общества и дочерние организации</span>
            </li>
            <li>
              <span class="ls-graph__label"><UIcon name="i-lucide-link-2" aria-hidden="true" />Связанные лица</span>
              <span class="ls-graph__desc">общие директора и совладельцы</span>
            </li>
          </ul>
          <a href="#ls-title" class="ls-text-link">
            Посмотреть пример отчёта
            <UIcon name="i-lucide-arrow-right" aria-hidden="true" />
          </a>
        </div>
        <div class="ls-graph__visual">
          <PartyRelationsGraph
            title="Схема: как читается граф связей"
            company-name="Карточка компании"
            :items="SAMPLE_RELATIONS"
          />
        </div>
      </div>
    </section>

    <!-- Новости и обновления -->
    <section class="ls-news" aria-labelledby="ls-news-title">
      <div class="container">
        <div class="ls-section-head">
          <div>
            <p class="ls-kicker">Блог и обновления</p>
            <h2 id="ls-news-title" class="ls-h2">
              <UIcon name="i-lucide-newspaper" class="ls-h2__ico" aria-hidden="true" />
              <span>Новости и статьи</span>
            </h2>
          </div>
          <NuxtLink to="/docs/find-party" class="ls-text-link">
            Документация API
            <UIcon name="i-lucide-arrow-right" aria-hidden="true" />
          </NuxtLink>
        </div>
        <ul class="ls-news__grid">
          <li v-for="item in NEWS_ITEMS" :key="item.title">
            <NuxtLink :to="item.to" class="ls-newscard">
              <span class="ls-newscard__media">
                <img :src="item.image" alt="" aria-hidden="true" width="320" height="160" loading="lazy" />
              </span>
              <span class="ls-newscard__body">
                <span class="ls-newscard__meta">
                  <span class="ls-newscard__tag">{{ item.tag }}</span>
                  <span>{{ item.date }}</span>
                </span>
                <span class="ls-newscard__title">{{ item.title }}</span>
                <span class="ls-newscard__text">{{ item.text }}</span>
                <span class="ls-newscard__go">
                  Читать
                  <UIcon name="i-lucide-arrow-right" aria-hidden="true" />
                </span>
              </span>
            </NuxtLink>
          </li>
        </ul>
      </div>
    </section>

    <!-- 3. Официальная информация -->
    <section id="methodology" class="ls-official" aria-labelledby="ls-method-title">
      <div class="container">
        <div class="ls-official__head">
          <div>
            <p class="ls-kicker">Источники и методология</p>
            <h2 id="ls-method-title" class="ls-h2">
              <UIcon name="i-lucide-landmark" class="ls-h2__ico" aria-hidden="true" />
              <span>Официальная информация</span>
            </h2>
          </div>
          <p class="ls-official__lead">
            Только официальные реестры и открытые данные. У каждого факта — источник и дата;
            «нет данных» не приравнивается к нулю.
          </p>
        </div>

        <ul class="ls-official__agencies" aria-label="Ведомства и реестры">
          <li v-for="agency in AGENCIES" :key="agency.id">
            <a
              :href="agency.href"
              class="ls-official__agency"
              target="_blank"
              rel="noopener noreferrer"
            >
              <span class="ls-official__agency-ico" aria-hidden="true"><UIcon :name="agency.icon" /></span>
              <span class="ls-official__agency-body">
                <span class="ls-official__agency-name">{{ agency.label }}</span>
                <span class="ls-official__agency-short">{{ agency.short }}</span>
              </span>
              <UIcon name="i-lucide-external-link" class="ls-official__agency-ext" aria-hidden="true" />
            </a>
          </li>
        </ul>

        <div class="ls-official__lists">
          <div class="ls-official__col">
            <h3 class="ls-official__subtitle">
              <UIcon name="i-lucide-refresh-cw" aria-hidden="true" />
              <span>Обновляются ежедневно</span>
            </h3>
            <ul class="ls-official__rows">
              <li v-for="item in OFFICIAL_DAILY" :key="item.what">
                <span class="ls-official__what">{{ item.what }}</span>
                <span class="ls-official__src">{{ item.source }}</span>
              </li>
            </ul>
          </div>
          <div class="ls-official__col">
            <h3 class="ls-official__subtitle">
              <UIcon name="i-lucide-clock-3" aria-hidden="true" />
              <span>Обновляются по мере появления изменений</span>
            </h3>
            <ul class="ls-official__rows">
              <li v-for="item in OFFICIAL_CHANGES" :key="item.what">
                <span class="ls-official__what">{{ item.what }}</span>
                <span class="ls-official__src">{{ item.source }}</span>
              </li>
            </ul>
          </div>
        </div>

        <div class="ls-official__footer">
          <p class="ls-official__disclaimer">
            Сервис не является официальной выпиской из ЕГРЮЛ/ЕГРИП и не заменяет
            первоисточники. Проверяйте актуальность данных в реестрах.
          </p>
          <p class="ls-official__links">
            <NuxtLink to="/docs/find-party">Документация API</NuxtLink>
            <NuxtLink to="/faq">Вопросы и ответы</NuxtLink>
            <NuxtLink to="/legal#policy">Политика обработки ПД (152-ФЗ)</NuxtLink>
            <NuxtLink to="/pricing">Тарифы и доступ</NuxtLink>
          </p>
        </div>
      </div>
    </section>

    <!-- 5. Close -->
    <section class="ls-close" aria-labelledby="ls-close-title">
      <div class="container ls-close__inner">
        <div class="ls-close__copy">
          <p class="ls-kicker">Начать проверку</p>
          <h2 id="ls-close-title" class="ls-h2 ls-close__title">
            <UIcon name="i-lucide-search" class="ls-h2__ico" aria-hidden="true" />
            <span>Проверьте контрагента по ИНН или названию</span>
          </h2>
          <p class="ls-close__lead">Реквизиты, риски, финансы, суды и связи — один отчёт за секунды.</p>
        </div>
        <div class="ls-close__actions">
          <a href="#ls-title" class="ls-btn ls-btn--primary ls-close__btn">
            Перейти к поиску
            <UIcon name="i-lucide-arrow-up-right" aria-hidden="true" />
          </a>
          <NuxtLink to="/pricing" class="ls-close__link">Тарифы и доступ</NuxtLink>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.ls { background: var(--surface); color: var(--text); }

.container {
  width: 100%;
  max-width: 1280px;
  margin: 0 auto;
  padding: 0 24px;
}

/* ===== Hero ===== */
.ls-hero {
  position: relative;
  z-index: 20;
  isolation: isolate;
  display: flex;
  align-items: center;
  min-height: calc(100svh - 64px);
  overflow: visible;
  padding: 64px 0 56px;
  background: var(--surface);
}
.ls-hero::before {
  content: "";
  position: absolute;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  background:
    radial-gradient(52% 48% at 16% 24%, rgba(36, 95, 216, 0.11), transparent 70%),
    radial-gradient(40% 42% at 84% 16%, rgba(14, 124, 134, 0.08), transparent 72%),
    radial-gradient(36% 36% at 62% 82%, rgba(138, 75, 0, 0.055), transparent 75%);
}
.ls-hero__decor {
  position: absolute;
  z-index: 0;
  pointer-events: none;
  user-select: none;
}
.ls-hero__decor--left {
  left: 0;
  top: 128px;
  width: 230px;
  height: auto;
}
.ls-hero__decor--right {
  right: 0;
  top: 0;
  width: 380px;
  height: auto;
}
.ls-hero__inner {
  position: relative;
  z-index: 1;
  max-width: 1010px;
  margin: 0 auto;
  padding: 0 24px;
}
.ls-eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  margin: 0 0 16px;
  color: var(--brand);
  font-family: var(--font-sans);
  font-size: 13px;
  font-weight: 500;
  letter-spacing: 0;
}
.ls-eyebrow .iconify, .ls-eyebrow :deep(svg) { width: 16px; height: 16px; }

.ls-title {
  margin: 0 0 18px;
  max-width: 20ch;
  color: var(--text);
  font-family: var(--font-sans);
  font-size: clamp(30px, 3.4vw, 44px);
  font-weight: 600;
  line-height: 1.12;
  letter-spacing: -0.022em;
  text-wrap: balance;
}

.ls-hero__intro { max-width: 660px; margin: 0 0 26px; }
.ls-lead {
  max-width: 62ch;
  margin: 0;
  color: var(--text-soft);
  font-size: 16px;
  line-height: 1.55;
  font-weight: 400;
}
.ls-lead--muted { color: var(--text-soft); }

.ls-form { position: relative; z-index: 30; margin: 0; max-width: 960px; }
.ls-label {
  display: block;
  margin-bottom: 8px;
  color: var(--text);
  font-size: 12px;
  font-weight: 500;
}
.ls-row {
  position: relative;
  isolation: isolate;
  display: flex;
  align-items: stretch;
  gap: 0;
  background: linear-gradient(155deg, rgba(255, 255, 255, 0.84), rgba(255, 255, 255, 0.58));
  -webkit-backdrop-filter: blur(20px) saturate(155%);
  backdrop-filter: blur(20px) saturate(155%);
  border: 1px solid rgba(36, 95, 216, 0.42);
  border-radius: 8px;
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.92),
    inset 0 0 0 1px rgba(255, 255, 255, 0.34),
    0 12px 32px rgba(20, 40, 80, 0.10);
  transition: border-color 280ms var(--ease-out), box-shadow 280ms var(--ease-out);
}
.ls-row::after {
  content: "";
  position: absolute;
  inset: 0;
  z-index: -1;
  border-radius: inherit;
  pointer-events: none;
  background: radial-gradient(280px 120px at 14% 0%, rgba(255, 255, 255, 0.95), transparent 68%);
  opacity: 0.7;
  transform: translate3d(0, 0, 0);
}
.ls-row:focus-within {
  border-color: var(--brand);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.95),
    inset 0 0 0 1px rgba(255, 255, 255, 0.4),
    0 14px 36px rgba(20, 40, 80, 0.13);
}
.ls-field { position: relative; flex: 1; min-width: 0; }
.ls-field__icon {
  position: absolute;
  top: 50%;
  left: 16px;
  z-index: 1;
  width: 20px;
  height: 20px;
  color: var(--text-mute);
  transform: translateY(-50%);
  pointer-events: none;
  transition: color 280ms var(--ease-out);
}
.ls-row:focus-within .ls-field__icon { color: var(--brand); }
.ls-input {
  width: 100%;
  min-height: 56px;
  padding: 0 52px 0 46px;
  border: 0;
  border-radius: 7px 0 0 7px;
  background: transparent;
  color: var(--text);
  font-family: var(--font-sans);
  font-size: 16px;
  line-height: 1.4;
  transition: background 280ms ease;
}
.ls-input::placeholder { color: var(--text-mute); opacity: 1; }
.ls-input:hover { background: rgba(255, 255, 255, 0.36); }
.ls-input:focus-visible { outline: 2px solid var(--brand); outline-offset: -2px; border-radius: 7px; }
.ls-input[aria-invalid='true'] { color: var(--bad); }

.ls-spinner {
  position: absolute;
  top: 50%;
  right: 18px;
  width: 18px;
  height: 18px;
  margin-top: -9px;
  border: 2px solid var(--line);
  border-top-color: var(--brand);
  border-radius: 50%;
  animation: ls-spin 0.8s linear infinite;
}
.ls-btn__spinner {
  display: inline-block;
  width: 16px;
  height: 16px;
  margin-right: 8px;
  vertical-align: -2px;
  border: 2px solid rgba(255, 255, 255, 0.45);
  border-top-color: var(--on-brand);
  border-radius: 50%;
  animation: ls-spin 0.8s linear infinite;
}
.ls-clear {
  position: absolute;
  top: 50%;
  right: 6px;
  display: inline-grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-mute);
  cursor: pointer;
  transform: translateY(-50%);
}
.ls-clear:hover { background: var(--bg-subtle); color: var(--text); }

.ls-suggest {
  position: absolute;
  top: calc(100% + 4px);
  left: 0;
  right: 0;
  z-index: 40;
  overflow: hidden;
  border: 1px solid var(--line-strong);
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.95);
  -webkit-backdrop-filter: blur(18px) saturate(140%);
  backdrop-filter: blur(18px) saturate(140%);
  color: var(--text);
  box-shadow: 0 12px 30px rgba(20, 40, 80, 0.14);
}
.ls-suggest__list { margin: 0; padding: 4px; list-style: none; }
.ls-suggest__item {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 10px 12px;
  border-left: 2px solid transparent;
  border-radius: 4px;
  cursor: pointer;
}
.ls-suggest__item--active, .ls-suggest__item:hover { background: var(--brand-bg); border-left-color: var(--brand); }
.ls-suggest__name { color: var(--text); font-size: 14px; font-weight: 600; line-height: 1.35; overflow-wrap: anywhere; }
.ls-suggest__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 10px;
  color: var(--text-mute);
  font-family: var(--font-mono);
  font-size: 11.5px;
  line-height: 1.4;
  font-variant-numeric: tabular-nums;
}
.ls-suggest__popular { padding: 10px 8px 8px; }
.ls-suggest__popular-title { margin: 0 8px 6px; color: var(--text-mute); font-size: 12px; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; }
.ls-suggest__popular-list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px; margin: 0; padding: 0; list-style: none; }
.ls-suggest__popular-item { display: flex; align-items: center; gap: 6px; width: 100%; min-height: 36px; padding: 6px 10px; border: 0; border-radius: 5px; background: transparent; color: var(--text); font-family: var(--font-sans); font-size: 14px; font-weight: 500; text-align: left; cursor: pointer; }
.ls-suggest__popular-item:hover, .ls-suggest__popular-item:focus-visible { background: var(--brand-bg); color: var(--brand); outline: none; }
.ls-suggest__popular-item .iconify { color: var(--brand); flex: 0 0 auto; }
@media (max-width: 640px) { .ls-suggest__popular-list { grid-template-columns: minmax(0, 1fr); } }
.ls-suggest__meta--cell { font-family: var(--font-sans); font-size: 13px; line-height: 18px; color: var(--text-soft); }
.ls-suggest__note { margin: 0; padding: 14px 16px; color: var(--text-soft); font-size: 14px; line-height: 1.5; }

.ls-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-height: 44px;
  padding: 0 20px;
  border: 1px solid transparent;
  border-radius: 6px;
  font-family: var(--font-sans);
  font-size: 15px;
  font-weight: 500;
  line-height: 1.2;
  white-space: nowrap;
  cursor: pointer;
  transition: background var(--dur-fast) ease, border-color var(--dur-fast) ease, color var(--dur-fast) ease, transform var(--dur-fast) var(--ease-out);
}
.ls-btn:active { transform: translateY(1px); }
.ls-btn:disabled { cursor: wait; opacity: 0.72; }
.ls-btn--primary { border-color: var(--brand); background: var(--brand); color: var(--on-brand); }
.ls-btn--primary:hover:not(:disabled) { border-color: var(--brand-hover); background: var(--brand-hover); }
.ls-btn--secondary { border-color: var(--line-strong); background: var(--surface); color: var(--text); }
.ls-btn--secondary:hover { border-color: var(--brand); background: var(--brand-bg); color: var(--brand); }
.ls-btn--ghost { border-color: var(--line); background: transparent; color: var(--text-soft); }
.ls-btn--ghost:hover { border-color: var(--line-strong); background: var(--bg-subtle); color: var(--text); }

.ls-submit {
  flex: none;
  min-height: 56px;
  padding: 0 30px;
  border-radius: 0 7px 7px 0;
  border-left: 0;
  font-size: 16px;
  font-weight: 500;
}
.ls-submit .iconify, .ls-submit :deep(svg) { width: 17px; height: 17px; }

.ls-hint, .ls-field-error {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin: 8px 0 0;
  font-size: 13px;
  line-height: 1.45;
}
.ls-hint { color: var(--text-mute); }
.ls-field-error { color: var(--bad); font-weight: 500; }
.ls-field-error :deep(svg), .ls-field-error .iconify { flex: none; margin-top: 1px; }

.ls-examples { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; margin-top: 14px; }
.ls-examples__label { color: var(--text-mute); font-size: 13px; margin-right: 2px; }
.ls-example {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 34px;
  padding: 4px 10px;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: var(--surface);
  color: var(--text-soft);
  font-family: var(--font-sans);
  font-size: 13px;
  font-weight: 500;
  line-height: 1.3;
  cursor: pointer;
  transition: border-color var(--dur-fast) ease, background var(--dur-fast) ease, color var(--dur-fast) ease;
}
.ls-example .iconify, .ls-example :deep(svg) { width: 13px; height: 13px; color: var(--text-mute); }
.ls-example:hover { border-color: var(--brand); background: var(--brand-bg); color: var(--brand); }
.ls-example:hover .iconify, .ls-example:hover :deep(svg) { color: var(--brand); }

.ls-features {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 10px;
  max-width: 960px;
  margin: 32px 0 0;
  padding: 0;
  list-style: none;
}
.ls-features > li { min-width: 0; }
.ls-feature {
  position: relative;
  isolation: isolate;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: 100%;
  height: 100%;
  min-height: 96px;
  padding: 12px 9px;
  overflow: hidden;
  border: 1px solid rgba(213, 221, 232, 0.9);
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.62);
  -webkit-backdrop-filter: blur(14px) saturate(145%);
  backdrop-filter: blur(14px) saturate(145%);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.9),
    0 4px 14px rgba(20, 40, 80, 0.05);
  color: var(--text-soft);
  font-size: 13px;
  font-weight: 500;
  line-height: 1.3;
  text-align: center;
  text-decoration: none;
  transition:
    color 300ms var(--ease-out),
    border-color 300ms var(--ease-out),
    transform 300ms var(--ease-out),
    box-shadow 300ms var(--ease-out);
}
.ls-feature::before {
  content: "";
  position: absolute;
  inset: 0;
  z-index: -1;
  pointer-events: none;
  background: linear-gradient(155deg, rgba(255, 255, 255, 0.96), var(--feature-tint));
  opacity: 0;
  transition: opacity 300ms var(--ease-out);
}
.ls-feature::after {
  content: "";
  position: absolute;
  inset: -30% -20%;
  z-index: -1;
  pointer-events: none;
  background: radial-gradient(120px circle at 30% 20%, rgba(255, 255, 255, 0.9), transparent 65%);
  opacity: 0;
  transform: translate3d(-10%, -8%, 0);
  transition: opacity 320ms var(--ease-out), transform 420ms var(--ease-out);
}
.ls-feature__ico {
  position: relative;
  z-index: 1;
  display: inline-grid;
  place-items: center;
  width: 40px;
  height: 40px;
  flex: none;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: rgba(245, 248, 251, 0.86);
  color: var(--text-soft);
  transition:
    color 280ms var(--ease-out),
    background-color 280ms var(--ease-out),
    border-color 280ms var(--ease-out),
    transform 300ms var(--ease-out);
}
.ls-feature__ico :deep(svg), .ls-feature__ico .iconify { width: 20px; height: 20px; stroke-width: 1.65; }
.ls-feature__label { position: relative; z-index: 1; overflow-wrap: anywhere; }
.ls-feature:hover,
.ls-feature:focus-visible {
  color: var(--feature-ink);
  border-color: var(--feature-border);
  transform: translateY(-2px);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.95),
    0 10px 24px rgba(20, 40, 80, 0.10);
}
.ls-feature:hover::before,
.ls-feature:focus-visible::before { opacity: 1; }
.ls-feature:hover::after,
.ls-feature:focus-visible::after { opacity: 0.8; transform: translate3d(10%, 6%, 0); }
.ls-feature:hover .ls-feature__ico,
.ls-feature:focus-visible .ls-feature__ico {
  color: var(--feature-ink);
  border-color: var(--feature-border);
  background: rgba(255, 255, 255, 0.92);
  transform: translateY(-1px) scale(1.04);
}
.ls-feature:focus-visible { outline: 2px solid var(--feature-ink); outline-offset: 2px; }
.ls-feature:active { transform: translateY(0); }

/* ===== Результаты под hero и пример отчёта ===== */
.ls-search-panel {
  padding: 56px 0 24px;
  background:
    radial-gradient(42% 360px at 10% 40px, rgba(36, 95, 216, 0.065), transparent 72%),
    radial-gradient(36% 320px at 90% 120px, rgba(14, 124, 134, 0.05), transparent 74%),
    var(--bg-page);
}
.ls-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 18px;
  align-items: start;
}
.ls-result { min-width: 0; }
.ls-state { min-width: 0; }
.ls-loading { display: flex; flex-direction: column; gap: 12px; }
.ls-loading__text { margin: 0; color: var(--text-soft); font-size: 14px; line-height: 1.5; }
.ls-result :deep(.ds-error__retry) { min-height: 44px; min-width: 44px; padding: 0 16px; border-radius: 6px; }

.ls-results__head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px 16px;
  margin-bottom: 12px;
}
.ls-results__title { margin: 0; color: var(--text); font-family: var(--font-sans); font-size: 22px; font-weight: 600; line-height: 1.25; letter-spacing: -0.01em; }
.ls-results__count { margin: 0; color: var(--text-mute); font-family: var(--font-mono); font-size: 12px; font-variant-numeric: tabular-nums; }
.ls-results__list {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--surface);
  overflow: hidden;
}
.ls-results__list > li + li { border-top: 1px solid var(--line); }
.ls-results__more {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 16px;
  margin-top: 14px;
}
.ls-results__more :deep(.ls-btn) { display: inline-flex; align-items: center; gap: 8px; }
.ls-results__more .ls-btn:disabled { cursor: wait; opacity: 0.72; }
.ls-results__spin { animation: ls-more-spin 0.9s linear infinite; }
@keyframes ls-more-spin { to { transform: rotate(360deg); } }
.ls-results__more-error { flex-basis: 100%; margin: 0; color: #b42318; font-size: 13px; line-height: 1.4; }
.ls-results__all-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-left: auto;
  color: var(--brand);
  font-size: 13px;
  font-weight: 500;
  text-decoration: underline;
  text-underline-offset: 2px;
}
.ls-results__all-link :deep(.iconify) { width: 15px; height: 15px; }
.ls-results__all-link:focus-visible { outline: 2px solid var(--brand); outline-offset: 2px; border-radius: 3px; }
@media (prefers-reduced-motion: reduce) {
  .ls-results__spin { animation: none; }
}
.ls-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 16px 20px;
  background: var(--surface);
  transition: background var(--dur-fast) ease;
}
.ls-card:hover { background: var(--bg-subtle); }
.ls-card__top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
.ls-card__name { color: var(--text); font-family: var(--font-sans); font-size: 17px; font-weight: 600; line-height: 1.3; overflow-wrap: anywhere; }
.ls-card:hover .ls-card__name { color: var(--brand); }
.ls-card__meta { display: flex; flex-wrap: wrap; gap: 4px 14px; color: var(--text-soft); font-family: var(--font-mono); font-size: 12px; line-height: 1.45; font-variant-numeric: tabular-nums; }
.ls-card__badges { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.ls-chip {
  display: inline-flex;
  align-items: center;
  min-height: 22px;
  padding: 2px 8px;
  border: 1px solid var(--ok-border);
  border-radius: 4px;
  background: var(--ok-bg);
  color: var(--ok);
  font-family: var(--font-sans);
  font-size: 12px;
  font-weight: 500;
  line-height: 1.4;
}
.ls-chip--muted { border-color: var(--line); background: var(--bg-subtle); color: var(--text-soft); }
.ls-card__go { display: inline-flex; align-items: center; gap: 4px; color: var(--brand); font-size: 13.5px; font-weight: 600; }
.ls-card__go .iconify, .ls-card__go :deep(svg) { transition: transform var(--dur-fast) var(--ease-out); }
.ls-card:hover .ls-card__go .iconify, .ls-card:hover .ls-card__go :deep(svg) { transform: translateX(3px); }

/* ===== Что показывает проверка ===== */
.ls-idle { padding: 0; border: 0; border-radius: 0; background: transparent; box-shadow: none; }
.ls-idle__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px 24px;
  margin-bottom: 22px;
}
.ls-idle__head .ls-kicker { margin-bottom: 6px; }
.ls-idle__title {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0;
  color: var(--text);
  font-family: var(--font-sans);
  font-size: clamp(26px, 2.4vw, 32px);
  font-weight: 600;
  line-height: 1.2;
  letter-spacing: -0.018em;
}
.ls-idle__cta {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 44px;
  color: var(--brand);
  font-size: 14px;
  font-weight: 600;
  text-decoration: underline;
  text-decoration-color: transparent;
  text-underline-offset: 3px;
  transition: text-decoration-color var(--dur-fast) ease;
}
.ls-idle__cta:hover { text-decoration-color: currentColor; }
.ls-idle__cta .iconify, .ls-idle__cta :deep(svg) { width: 15px; height: 15px; transition: transform var(--dur-fast) var(--ease-out); }
.ls-idle__cta:hover .iconify, .ls-idle__cta:hover :deep(svg) { transform: translate(2px, -2px); }
.ls-idle__grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 16px;
  margin: 0;
}
.ls-idle__card {
  position: relative;
  isolation: isolate;
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
  padding: 16px;
  overflow: hidden;
  border: 1px solid rgba(213, 221, 232, 0.9);
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.68);
  -webkit-backdrop-filter: blur(16px) saturate(145%);
  backdrop-filter: blur(16px) saturate(145%);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.92),
    0 6px 18px rgba(20, 40, 80, 0.055);
  transition:
    border-color 300ms var(--ease-out),
    transform 300ms var(--ease-out),
    box-shadow 300ms var(--ease-out);
}
.ls-idle__card::after {
  content: "";
  position: absolute;
  inset: -20% -30% auto -30%;
  z-index: -1;
  height: 70%;
  pointer-events: none;
  background: radial-gradient(220px circle at 30% 20%, rgba(255, 255, 255, 0.92), transparent 68%);
  opacity: 0;
  transform: translate3d(-10%, 0, 0);
  transition: opacity 360ms var(--ease-out), transform 480ms var(--ease-out);
}
.ls-idle__card:hover {
  border-color: var(--brand-200);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.95),
    0 12px 28px rgba(20, 40, 80, 0.10);
}
.ls-idle__card:hover::after { opacity: 0.7; transform: translate3d(12%, 0, 0); }
.ls-idle__card-head { min-width: 0; }
.ls-idle__num {
  display: inline-block;
  margin-bottom: 6px;
  color: var(--text-mute);
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 500;
  letter-spacing: 0.04em;
  line-height: 1.2;
}
.ls-idle__card-title {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  color: var(--text);
  font-family: var(--font-sans);
  font-size: 15.5px;
  font-weight: 600;
  line-height: 1.3;
}
.ls-idle__card-title .iconify, .ls-idle__card-title :deep(svg) {
  width: 17px;
  height: 17px;
  flex: none;
  color: var(--brand);
  stroke-width: 1.7;
}
.ls-idle__card-sub {
  margin: 5px 0 0;
  color: var(--text-soft);
  font-size: 12.5px;
  line-height: 1.45;
}
.ls-mock {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-width: 0;
  margin-top: 0;
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: var(--bg-page);
}
.ls-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 7px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--surface);
  color: var(--text-soft);
  font-size: 10.5px;
  font-weight: 600;
  line-height: 1.4;
  white-space: nowrap;
}
.ls-pill--ok { border-color: var(--ok-border); background: var(--ok-bg); color: var(--ok); }
.ls-pill__dot { width: 5px; height: 5px; flex: none; border-radius: 50%; background: currentColor; }

/* 01 — мини-карточка компании */
.ls-mock--company { gap: 10px; justify-content: space-between; }
.ls-mock-company__top { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.ls-mock-company__logo {
  display: inline-grid;
  place-items: center;
  width: 28px;
  height: 28px;
  flex: none;
  border: 1px solid var(--brand-200);
  border-radius: 6px;
  background: var(--brand-bg);
  color: var(--brand);
}
.ls-mock-company__logo :deep(svg) { width: 16px; height: 16px; stroke-width: 1.7; }
.ls-mock-company__id { flex: 1 1 110px; min-width: 0; }
.ls-mock-company__name { margin: 0; color: var(--text); font-size: 13px; font-weight: 600; line-height: 1.3; overflow-wrap: anywhere; }
.ls-mock-company__meta {
  margin: 2px 0 0;
  color: var(--text-mute);
  font-family: var(--font-mono);
  font-size: 10px;
  line-height: 1.4;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
.ls-mock-company__rows { display: flex; flex-direction: column; margin: 0; border-top: 1px solid var(--line); }
.ls-mock-company__rows > div {
  display: grid;
  grid-template-columns: 80px minmax(0, 1fr);
  gap: 8px;
  padding: 5px 0;
  border-bottom: 1px solid var(--line);
}
.ls-mock-company__rows > div:last-child { padding-bottom: 0; border-bottom: 0; }
.ls-mock-company__rows dt { color: var(--text-mute); font-size: 10.5px; line-height: 1.4; }
.ls-mock-company__rows dd {
  margin: 0;
  color: var(--text);
  font-size: 11px;
  font-weight: 500;
  line-height: 1.4;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}

/* 02 — мини-график финансов */
.ls-mock--finance { gap: 10px; justify-content: space-between; }
.ls-mock-finance__head { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; }
.ls-mock-finance__label { display: block; color: var(--text-mute); font-size: 10.5px; line-height: 1.35; }
.ls-mock-finance__value {
  display: block;
  margin-top: 2px;
  color: var(--text);
  font-size: 17px;
  font-weight: 600;
  line-height: 1.15;
  letter-spacing: -0.01em;
  font-variant-numeric: tabular-nums;
}
.ls-mock-trend {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 2px 6px;
  border: 1px solid var(--ok-border);
  border-radius: 4px;
  background: var(--ok-bg);
  color: var(--ok);
  font-family: var(--font-mono);
  font-size: 10.5px;
  font-weight: 600;
  white-space: nowrap;
}
.ls-mock-trend :deep(svg) { width: 12px; height: 12px; }
.ls-mock-chart {
  display: flex;
  align-items: stretch;
  height: 102px;
  padding: 8px 8px 6px;
  border: 1px solid var(--line);
  border-radius: 5px;
  background: var(--surface);
}
.ls-mock-chart__group {
  display: flex;
  flex: 1 1 0;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  gap: 4px;
  min-width: 0;
  height: 100%;
}
.ls-mock-chart__pair {
  display: flex;
  align-items: flex-end;
  justify-content: center;
  gap: 4px;
  width: 100%;
  height: 66px;
  flex: none;
}
.ls-mock-chart__bar {
  display: block;
  width: 12px;
  max-width: 30%;
  height: var(--h);
  min-height: 2px;
  border-radius: 2px 2px 0 0;
  transform-origin: bottom;
}
.ls-mock-chart__bar--rev { background: var(--brand); opacity: 0.82; }
.ls-mock-chart__bar--profit { background: var(--ok); opacity: 0.78; }
.ls-mock-chart__year {
  color: var(--text-mute);
  font-family: var(--font-mono);
  font-size: 9.5px;
  line-height: 1.2;
  font-variant-numeric: tabular-nums;
}
.ls-mock-finance__stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.ls-mock-finance__stats li {
  min-width: 0;
  padding: 6px 7px;
  border: 1px solid var(--line);
  border-radius: 5px;
  background: var(--surface);
}
.ls-mock-finance__stats span { display: block; color: var(--text-mute); font-size: 10px; line-height: 1.3; }
.ls-mock-finance__stats strong {
  display: block;
  margin-top: 2px;
  color: var(--text);
  font-size: 11px;
  font-weight: 600;
  line-height: 1.25;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

/* 03 — скоринг и факторы риска */
.ls-mock--risk { gap: 10px; justify-content: space-between; }
.ls-mock-risk__score-row { display: flex; align-items: center; gap: 12px; }
.ls-mock-risk__gauge { position: relative; width: 106px; flex: none; }
.ls-mock-risk__gauge svg { display: block; width: 100%; height: auto; }
.ls-mock-risk__track { fill: none; stroke: var(--line); stroke-width: 10; stroke-linecap: round; }
.ls-mock-risk__arc {
  fill: none;
  stroke: var(--ok);
  stroke-width: 10;
  stroke-linecap: round;
  stroke-dasharray: 100;
  stroke-dashoffset: 22;
}
.ls-mock-risk__score { position: absolute; left: 0; right: 0; bottom: 0; text-align: center; }
.ls-mock-risk__score strong {
  display: block;
  color: var(--text);
  font-size: 20px;
  font-weight: 600;
  line-height: 1;
  font-variant-numeric: tabular-nums;
}
.ls-mock-risk__score span { display: block; margin-top: 2px; color: var(--text-mute); font-size: 9.5px; line-height: 1.2; }
.ls-mock-risk__verdict { display: flex; flex-direction: column; align-items: flex-start; gap: 5px; min-width: 0; }
.ls-mock-risk__rules { color: var(--text-mute); font-family: var(--font-mono); font-size: 10px; line-height: 1.35; }
.ls-mock-risk__factors { margin: 0; padding: 0; list-style: none; border-top: 1px solid var(--line); }
.ls-mock-risk__factors li {
  display: grid;
  grid-template-columns: 6px minmax(0, 1fr) auto;
  gap: 7px;
  align-items: center;
  padding: 5px 0;
  border-bottom: 1px solid var(--line);
  color: var(--text-soft);
  font-size: 11px;
  line-height: 1.35;
}
.ls-mock-risk__factors li:last-child { padding-bottom: 0; border-bottom: 0; }
.ls-mock-risk__factors strong { color: var(--text); font-size: 11px; font-weight: 600; white-space: nowrap; }
.ls-mock-dot { width: 6px; height: 6px; flex: none; border-radius: 50%; background: var(--text-mute); }
.ls-mock-dot--ok { background: var(--ok); }

/* 04 — счётчики судов и реестров */
.ls-mock--registries { padding: 10px; }
.ls-mock--registries .ls-mock-reg { flex: 1 1 auto; grid-auto-rows: 1fr; }
.ls-mock-reg {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.ls-mock-reg__item {
  display: grid;
  grid-template-columns: 24px minmax(0, 1fr);
  grid-template-areas:
    "ico label"
    "ico val";
  align-items: center;
  column-gap: 7px;
  row-gap: 1px;
  min-width: 0;
  padding: 6px 7px;
  border: 1px solid var(--line);
  border-radius: 5px;
  background: var(--surface);
}
.ls-mock-reg__ico {
  grid-area: ico;
  display: inline-grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border-radius: 4px;
  background: var(--bg-subtle);
  color: var(--text-mute);
}
.ls-mock-reg__ico :deep(svg) { width: 14px; height: 14px; stroke-width: 1.6; }
.ls-mock-reg__label { grid-area: label; color: var(--text-soft); font-size: 10.5px; line-height: 1.3; overflow-wrap: anywhere; }
.ls-mock-reg__val {
  grid-area: val;
  color: var(--ok);
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 600;
  line-height: 1.3;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

@keyframes ls-mini-bar { from { transform: scaleY(0); opacity: 0.35; } to { transform: scaleY(1); opacity: 1; } }
@keyframes ls-gauge-draw { from { stroke-dashoffset: 100; } to { stroke-dashoffset: 22; } }
@media (prefers-reduced-motion: no-preference) {
  .ls-idle__card:hover { transform: translateY(-2px); }
  .ls-mock-chart__bar { animation: ls-mini-bar 0.55s var(--ease-out) var(--d, 0ms) both; }
  .ls-mock-risk__arc { animation: ls-gauge-draw 0.9s 0.15s var(--ease-out) both; }
}

.ls-side { min-width: 0; order: 2; }
.ls-recent { padding: 14px 18px 16px; border: 1px solid var(--line); border-radius: 8px; background: var(--surface); }
.ls-recent__head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 6px; }
.ls-recent__title { margin: 0; color: var(--text); font-family: var(--font-sans); font-size: 16px; font-weight: 600; line-height: 1.3; }
.ls-link-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 0 8px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--brand);
  font-family: var(--font-sans);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}
.ls-link-btn:hover { background: var(--brand-bg); color: var(--brand-hover); }
.ls-recent__list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 0 20px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.ls-recent__link { display: flex; flex-direction: column; gap: 2px; min-height: 44px; padding: 8px 0; border-top: 1px solid var(--line); }
.ls-recent__link:hover { background: var(--bg-subtle); }
.ls-recent__name { color: var(--text); font-size: 13.5px; font-weight: 600; line-height: 1.35; overflow-wrap: anywhere; }
.ls-recent__meta { color: var(--text-mute); font-family: var(--font-mono); font-size: 11.5px; line-height: 1.4; font-variant-numeric: tabular-nums; }

/* ===== Общие заголовки ===== */
.ls-kicker {
  margin: 0 0 8px;
  color: var(--brand);
  font-family: var(--font-sans);
  font-size: 13px;
  font-weight: 500;
  letter-spacing: 0;
}
.ls-h2 {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0;
  color: var(--text);
  font-family: var(--font-sans);
  font-size: clamp(26px, 2.6vw, 34px);
  font-weight: 600;
  line-height: 1.18;
  letter-spacing: -0.02em;
  text-wrap: balance;
}
.ls-h2 > span { min-width: 0; }
.ls-h2__ico {
  width: 22px;
  height: 22px;
  flex: none;
  color: var(--brand);
  stroke-width: 1.6;
}
.ls-body { max-width: 52ch; margin: 16px 0 0; color: var(--text-soft); font-size: 15.5px; line-height: 1.6; }
.ls-text-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 44px;
  margin-top: 14px;
  color: var(--brand);
  font-size: 14px;
  font-weight: 600;
  text-decoration: underline;
  text-decoration-color: transparent;
  text-underline-offset: 3px;
  transition: text-decoration-color var(--dur-fast) ease;
}
.ls-text-link:hover { text-decoration-color: currentColor; }
.ls-text-link .iconify, .ls-text-link :deep(svg) { width: 15px; height: 15px; transition: transform var(--dur-fast) var(--ease-out); }
.ls-text-link:hover .iconify, .ls-text-link:hover :deep(svg) { transform: translateX(3px); }

.ls-section-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 8px 24px;
  margin-bottom: 24px;
}
.ls-section-head .ls-kicker { margin-bottom: 6px; }
.ls-section-head .ls-text-link { margin-top: 0; }

/* ===== Полоса цифр ===== */
.ls-trust { padding: 0 0 48px; background: var(--bg-page); }
.ls-trust__grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0;
  margin: 0;
  padding: 0;
  list-style: none;
}
.ls-trust__item {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
  padding: 4px 24px;
  border-left: 1px solid var(--line);
}
.ls-trust__item:first-child { padding-left: 0; border-left: 0; }
.ls-trust__value {
  color: var(--text);
  font-family: var(--font-sans);
  font-size: clamp(24px, 2.4vw, 32px);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  line-height: 1.1;
  letter-spacing: -0.02em;
}
.ls-trust__label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--text-mute);
  font-size: 13px;
  line-height: 1.4;
}
.ls-trust__ico { width: 15px; height: 15px; flex: none; color: var(--text-mute); stroke-width: 1.6; }

/* ===== Пример отчёта ===== */
.ls-preview { padding: 76px 0 84px; background: var(--surface); }
.ls-preview__grid {
  display: grid;
  grid-template-columns: minmax(0, 0.72fr) minmax(0, 1.28fr);
  gap: 48px;
  align-items: start;
}
.ls-preview__copy { min-width: 0; }
.ls-preview__points {
  display: flex;
  flex-direction: column;
  gap: 0;
  margin: 24px 0 0;
  padding: 0;
  list-style: none;
  border-top: 1px solid var(--line);
}
.ls-preview__points li {
  display: grid;
  grid-template-columns: 16px minmax(0, 1fr);
  gap: 9px;
  align-items: start;
  padding: 10px 0;
  border-bottom: 1px solid var(--line);
}
.ls-preview__point-icon {
  display: inline-grid;
  place-items: center;
  width: 16px;
  height: 18px;
  color: var(--text-mute);
}
.ls-preview__point-icon :deep(svg) { width: 15px; height: 15px; stroke-width: 1.6; }
.ls-preview__point-body { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.ls-preview__point-label { color: var(--text); font-size: 14px; font-weight: 600; line-height: 1.4; }
.ls-preview__point-value { color: var(--text-soft); font-size: 13.5px; line-height: 1.45; }

.ls-appframe {
  min-width: 0;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--surface);
}
.ls-appframe__bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 42px;
  padding: 0 18px;
  border-bottom: 1px solid var(--line);
  background: var(--bg-subtle);
  color: var(--text-soft);
  font-family: var(--font-sans);
  font-size: 12px;
}
.ls-appframe__path { display: inline-flex; align-items: center; gap: 6px; color: var(--text); font-weight: 500; white-space: nowrap; }
.ls-appframe__path .iconify, .ls-appframe__path :deep(svg) { width: 14px; height: 14px; color: var(--text-mute); }
.ls-appframe__tabs { display: inline-flex; align-items: center; gap: 14px; color: var(--text-mute); font-size: 12px; }
.ls-appframe__tabs .is-active {
  color: var(--brand);
  font-weight: 600;
  box-shadow: inset 0 -2px 0 var(--brand);
  padding: 4px 0 3px;
}
.ls-appframe__id { color: var(--text-mute); font-family: var(--font-mono); font-size: 12px; font-variant-numeric: tabular-nums; white-space: nowrap; }
.ls-appframe__body { padding: 18px 20px 20px; }
.ls-appframe__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px 16px;
  padding-bottom: 14px;
  border-bottom: 1px solid var(--line);
}
.ls-appframe__kicker { margin: 0 0 4px; color: var(--text-mute); font-family: var(--font-sans); font-size: 12px; }
.ls-appframe__name {
  margin: 0;
  color: var(--text);
  font-family: var(--font-sans);
  font-size: clamp(20px, 2vw, 24px);
  font-weight: 600;
  line-height: 1.15;
  letter-spacing: -0.015em;
}
.ls-appframe__meta { margin: 5px 0 0; color: var(--text-mute); font-size: 12.5px; line-height: 1.5; }
.ls-appframe__badges { display: flex; flex-wrap: wrap; gap: 6px; }

.ls-appframe__verdict {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 10px;
  margin-top: 14px;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-left: 3px solid var(--ok);
  border-radius: 4px;
  background: var(--bg-subtle);
}
.ls-appframe__verdict-label { color: var(--text-mute); font-family: var(--font-sans); font-size: 12px; }
.ls-appframe__verdict-value { color: var(--ok); font-family: var(--font-sans); font-size: 15px; font-weight: 600; }
.ls-appframe__verdict-meta { flex-basis: 100%; color: var(--text-mute); font-size: 12px; }

.ls-appframe__facts {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  margin: 14px 0 0;
  border-top: 1px solid var(--line);
  border-bottom: 1px solid var(--line);
}
.ls-appframe__facts > div { min-width: 0; padding: 10px 10px 10px 0; }
.ls-appframe__facts > div + div { padding-left: 10px; border-left: 1px solid var(--line); }
.ls-appframe__facts dt { color: var(--text-mute); font-family: var(--font-sans); font-size: 12px; line-height: 1.35; }
.ls-appframe__facts dd { margin: 4px 0 0; color: var(--text); font-size: 14px; font-weight: 600; font-variant-numeric: tabular-nums; line-height: 1.3; overflow-wrap: anywhere; }

.ls-appframe__chart { margin: 14px 0 0; }
.ls-appframe__charts { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.ls-appframe__sources { display: flex; flex-wrap: wrap; gap: 6px 12px; margin-top: 12px; }
.ls-appframe__open {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 44px;
  margin-top: 8px;
  color: var(--brand);
  font-size: 14px;
  font-weight: 600;
  text-decoration: underline;
  text-decoration-color: transparent;
  text-underline-offset: 3px;
  transition: text-decoration-color var(--dur-fast) ease;
}
.ls-appframe__open:hover { text-decoration-color: currentColor; }
.ls-appframe__open .iconify, .ls-appframe__open :deep(svg) { width: 15px; height: 15px; transition: transform var(--dur-fast) var(--ease-out); }
.ls-appframe__open:hover .iconify, .ls-appframe__open:hover :deep(svg) { transform: translateX(3px); }

/* ===== Граф связей ===== */
.ls-graph { padding: 76px 0 84px; background: var(--surface); }
.ls-graph__grid { display: grid; grid-template-columns: minmax(0, 0.72fr) minmax(0, 1.28fr); gap: 48px; align-items: center; }
.ls-graph__copy { min-width: 0; }
.ls-graph__visual { min-width: 0; }
.ls-graph__list { margin: 24px 0 0; padding: 0; list-style: none; border-top: 1px solid var(--line); }
.ls-graph__list li {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px 16px;
  padding: 10px 0;
  border-bottom: 1px solid var(--line);
}
.ls-graph__label { display: inline-flex; align-items: center; gap: 8px; color: var(--text); font-size: 14px; font-weight: 600; line-height: 1.4; }
.ls-graph__label :deep(svg) { width: 15px; height: 15px; flex: none; color: var(--brand); stroke-width: 1.6; }
.ls-graph__desc { color: var(--text-soft); font-size: 13.5px; line-height: 1.45; }

/* ===== Новости ===== */
.ls-news { padding: 72px 0 80px; background: var(--surface); }
.ls-news__grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 32px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.ls-news__grid > li { min-width: 0; }
.ls-newscard {
  display: flex;
  flex-direction: column;
  width: 100%;
  min-width: 0;
  color: inherit;
}
.ls-newscard__media {
  display: block;
  aspect-ratio: 16 / 8;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: var(--bg-subtle);
}
.ls-newscard__media img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 0.45s var(--ease-out);
}
.ls-newscard:hover .ls-newscard__media img { transform: scale(1.03); }
.ls-newscard__body { display: flex; flex-direction: column; gap: 7px; padding: 16px 0 0; flex: 1; }
.ls-newscard__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  color: var(--text-mute);
  font-family: var(--font-sans);
  font-size: 12px;
  line-height: 1.4;
}
.ls-newscard__tag { color: var(--brand); font-weight: 600; }
.ls-newscard__title { color: var(--text); font-size: 17px; font-weight: 600; line-height: 1.3; transition: color var(--dur-fast) ease; }
.ls-newscard:hover .ls-newscard__title { color: var(--brand); }
.ls-newscard__text { color: var(--text-soft); font-size: 14.5px; line-height: 1.55; }
.ls-newscard__go { display: inline-flex; align-items: center; gap: 4px; margin-top: auto; padding-top: 8px; color: var(--brand); font-size: 13.5px; font-weight: 600; }
.ls-newscard__go .iconify, .ls-newscard__go :deep(svg) { width: 15px; height: 15px; transition: transform var(--dur-fast) var(--ease-out); }
.ls-newscard:hover .ls-newscard__go .iconify, .ls-newscard:hover .ls-newscard__go :deep(svg) { transform: translateX(3px); }

/* ===== Официальная информация ===== */
.ls-official {
  padding: 72px 0 80px;
  background:
    radial-gradient(38% 320px at 86% 60px, rgba(36, 95, 216, 0.055), transparent 72%),
    radial-gradient(34% 300px at 12% 220px, rgba(14, 124, 134, 0.045), transparent 74%),
    var(--bg-page);
  color: var(--text);
}
.ls-official__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px 40px;
  margin-bottom: 26px;
}
.ls-official__head .ls-kicker { margin-bottom: 6px; }
.ls-official__lead { max-width: 48ch; margin: 0; color: var(--text-soft); font-size: 14.5px; line-height: 1.55; }
.ls-official__agencies {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.ls-official__agencies > li { min-width: 0; }
.ls-official__agency {
  display: grid;
  grid-template-columns: 40px minmax(0, 1fr) 14px;
  align-items: center;
  gap: 10px;
  width: 100%;
  height: 100%;
  min-height: 72px;
  padding: 12px 12px 12px 14px;
  border: 1px solid rgba(213, 221, 232, 0.9);
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.68);
  -webkit-backdrop-filter: blur(12px) saturate(140%);
  backdrop-filter: blur(12px) saturate(140%);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.9),
    0 3px 10px rgba(20, 40, 80, 0.04);
  color: var(--text);
  transition:
    border-color 280ms var(--ease-out),
    background-color 280ms var(--ease-out),
    transform 280ms var(--ease-out),
    box-shadow 280ms var(--ease-out);
}
.ls-official__agency:hover,
.ls-official__agency:focus-visible {
  border-color: var(--brand-200);
  background: rgba(234, 241, 255, 0.78);
  transform: translateY(-2px);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.95),
    0 8px 20px rgba(20, 40, 80, 0.09);
}
.ls-official__agency-ico {
  display: inline-grid;
  place-items: center;
  width: 40px;
  height: 40px;
  flex: none;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: rgba(245, 248, 251, 0.9);
  color: var(--brand);
  transition:
    border-color 280ms var(--ease-out),
    background-color 280ms var(--ease-out),
    transform 280ms var(--ease-out);
}
.ls-official__agency:hover .ls-official__agency-ico,
.ls-official__agency:focus-visible .ls-official__agency-ico {
  border-color: var(--brand-200);
  background: var(--surface);
  transform: scale(1.04);
}
.ls-official__agency-ico :deep(svg) { width: 20px; height: 20px; stroke-width: 1.6; }
.ls-official__agency-body { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.ls-official__agency-name { color: var(--text); font-size: 13.5px; font-weight: 600; line-height: 1.3; overflow-wrap: anywhere; transition: color var(--dur-fast) ease; }
.ls-official__agency:hover .ls-official__agency-name { color: var(--brand); }
.ls-official__agency-short { color: var(--text-mute); font-size: 11.5px; line-height: 1.35; overflow-wrap: anywhere; }
.ls-official__agency-ext {
  width: 13px;
  height: 13px;
  color: var(--text-mute);
  opacity: 0.7;
  transition: transform var(--dur-fast) var(--ease-out), color var(--dur-fast) ease, opacity var(--dur-fast) ease;
}
.ls-official__agency:hover .ls-official__agency-ext { color: var(--brand); opacity: 1; transform: translate(2px, -2px); }

.ls-official__lists {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 24px 40px;
  margin-top: 24px;
  padding-top: 24px;
  border-top: 1px solid var(--line);
}
.ls-official__col { min-width: 0; }
.ls-official__subtitle {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 10px;
  color: var(--text);
  font-family: var(--font-sans);
  font-size: 15.5px;
  font-weight: 600;
  line-height: 1.3;
}
.ls-official__subtitle :deep(svg) { width: 16px; height: 16px; flex: none; color: var(--brand); stroke-width: 1.7; }
.ls-official__rows { margin: 0; padding: 0; list-style: none; border-top: 1px solid var(--line); }
.ls-official__rows li {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 44%);
  gap: 4px 16px;
  align-items: baseline;
  padding: 8px 0;
  border-bottom: 1px solid var(--line);
}
.ls-official__what { color: var(--text); font-size: 13.5px; line-height: 1.4; overflow-wrap: anywhere; }
.ls-official__src { color: var(--text-mute); font-size: 12px; line-height: 1.4; text-align: right; overflow-wrap: anywhere; }

.ls-official__footer {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px 32px;
  margin-top: 22px;
  padding-top: 16px;
  border-top: 1px solid var(--line);
}
.ls-official__disclaimer { max-width: 62ch; margin: 0; color: var(--text-mute); font-size: 12.5px; line-height: 1.55; }
.ls-official__links { display: flex; flex-wrap: wrap; gap: 2px 18px; margin: 0; }
.ls-official__links a {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  color: var(--brand);
  font-size: 13.5px;
  font-weight: 500;
  text-decoration: underline;
  text-decoration-color: transparent;
  text-underline-offset: 3px;
  transition: text-decoration-color var(--dur-fast) ease;
}
.ls-official__links a:hover { text-decoration-color: currentColor; color: var(--brand-hover); }

/* ===== Финальный CTA ===== */
.ls-close {
  position: relative;
  padding: 64px 0;
  background: var(--text);
  color: var(--on-brand);
}
.ls-close .ls-kicker { color: rgba(255, 255, 255, 0.72); }
.ls-close .ls-h2 { color: var(--on-brand); }
.ls-close .ls-h2__ico { color: rgba(255, 255, 255, 0.78); }
.ls-close__inner { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 24px 40px; }
.ls-close__copy { min-width: 0; }
.ls-close__title { max-width: 24ch; }
.ls-close__lead { margin: 10px 0 0; max-width: 52ch; color: rgba(255, 255, 255, 0.78); font-size: 15px; line-height: 1.55; }
.ls-close__actions { display: flex; flex-wrap: wrap; align-items: center; gap: 12px 20px; }
.ls-close .ls-btn--primary { border-color: var(--surface); background: var(--surface); color: var(--text); }
.ls-close .ls-btn--primary:hover { border-color: var(--bg-subtle); background: var(--bg-subtle); }
.ls-close__btn { min-height: 48px; padding: 0 22px; text-decoration: none; }
.ls-close__btn .iconify, .ls-close__btn :deep(svg) { width: 17px; height: 17px; }
.ls-close__link {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  padding: 0 4px;
  color: var(--on-brand);
  font-size: 14px;
  font-weight: 500;
  text-decoration: underline;
  text-underline-offset: 3px;
}
.ls-close__link:hover { text-decoration-thickness: 2px; }

/* ===== Motion: hero entrance, decor drift, hovers ===== */
@keyframes ls-rise { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: translateY(0); } }
@keyframes ls-frame-in { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: translateY(0); } }
@keyframes ls-decor-in { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: translateY(0); } }
@keyframes ls-decor-drift { from { transform: translateY(0); } to { transform: translateY(-8px); } }
@keyframes ls-row-liquid {
  from { opacity: 0.55; transform: translate3d(-2%, 0, 0); }
  to { opacity: 0.82; transform: translate3d(8%, 0, 0); }
}
@media (prefers-reduced-motion: no-preference) {
  .ls-row::after { animation: ls-row-liquid 14s ease-in-out infinite alternate; }
  .ls-hero__decor--left { animation: ls-decor-in 0.7s 0.05s var(--ease-out) both, ls-decor-drift 9s ease-in-out infinite alternate; }
  .ls-hero__decor--right { animation: ls-decor-in 0.7s 0.15s var(--ease-out) both, ls-decor-drift 11s 0.6s ease-in-out infinite alternate-reverse; }
  .ls-eyebrow { animation: ls-rise 0.5s var(--ease-out) both; }
  .ls-title { animation: ls-rise 0.65s 0.05s var(--ease-out) both; }
  .ls-hero__intro { animation: ls-rise 0.6s 0.12s var(--ease-out) both; }
  .ls-form { animation: ls-rise 0.6s 0.2s var(--ease-out) both; }
  .ls-examples { animation: ls-rise 0.6s 0.28s var(--ease-out) both; }
  .ls-features { animation: ls-rise 0.6s 0.36s var(--ease-out) both; }
  .ls-appframe { animation: ls-frame-in 0.7s 0.1s var(--ease-out) both; }
  .ls-btn:hover:not(:disabled) { transform: translateY(-1px); }
  .ls-btn:hover:not(:disabled) .iconify { transform: translate(2px, -2px); }
  .ls-btn .iconify { transition: transform var(--dur-fast) var(--ease-out); }
}

@keyframes ls-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) {
  .ls-spinner, .ls-btn__spinner { animation: none; }
  .ls-eyebrow, .ls-title, .ls-lead, .ls-hero__intro, .ls-form, .ls-examples,
  .ls-features, .ls-hero__decor, .ls-appframe,
  .ls-btn, .ls-card, .ls-example,
  .ls-text-link .iconify, .ls-idle__cta, .ls-idle__cta .iconify,
  .ls-newscard__media img, .ls-newscard__go .iconify, .ls-newscard__title,
  .ls-official__agency-ico, .ls-official__agency-name, .ls-official__agency-ext,
  .ls-features__ico, .ls-feature, .ls-feature::before, .ls-feature::after,
  .ls-feature__ico, .ls-row, .ls-row::after, .ls-input, .ls-field__icon,
  .ls-official__agency, .ls-card__go .iconify,
  .ls-appframe__open .iconify, .ls-idle__card, .ls-idle__card::after,
  .ls-mock-chart__bar, .ls-mock-risk__arc { animation: none; transition: none; }
  .ls-btn:active, .ls-btn:hover, .ls-card:hover, .ls-example:hover,
  .ls-idle__cta:hover, .ls-newscard:hover .ls-newscard__media img,
  .ls-official:hover .ls-official__agency-ext, .ls-official__agency:hover .ls-official__agency-ext,
  .ls-newscard:hover .ls-newscard__go .iconify, .ls-card:hover .ls-card__go .iconify,
  .ls-appframe__open:hover .iconify, .ls-idle__cta:hover .iconify, .ls-idle__card:hover,
  .ls-feature:hover, .ls-feature:focus-visible, .ls-feature:active,
  .ls-official__agency:hover, .ls-official__agency:focus-visible { transform: none; box-shadow: none; }
  .ls-feature:hover .ls-feature__ico, .ls-feature:focus-visible .ls-feature__ico,
  .ls-official__agency:hover .ls-official__agency-ico,
  .ls-official__agency:focus-visible .ls-official__agency-ico { transform: none; }
  .ls-feature:hover::after, .ls-feature:focus-visible::after,
  .ls-idle__card:hover::after { transform: none; }
  .ls-text-link:hover .iconify, .ls-text-link:hover :deep(svg) { transform: none; }
}

@supports not (backdrop-filter: blur(1px)) {
  .ls-row { background: var(--surface); }
  .ls-suggest { background: var(--surface); }
  .ls-feature { background: var(--surface); }
  .ls-idle__card { background: var(--surface); }
  .ls-official__agency { background: var(--surface); }
  .ls-official__agency:hover, .ls-official__agency:focus-visible { background: var(--brand-bg); }
}

@media (max-width: 1420px) {
  .ls-hero__decor--left { display: none; }
}
@media (max-width: 1180px) {
  .ls-hero__decor--right { width: 320px; opacity: 0.9; }
}

@media (max-width: 1100px) {
  .ls-idle__grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 960px) {
  .ls-hero { min-height: 0; padding: 40px 0 36px; }
  .ls-hero__decor { display: none; }
  .ls-hero__intro { max-width: 640px; }
  .ls-features { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px 16px; }
  .ls-title { max-width: 22ch; }
  .ls-preview__grid { grid-template-columns: minmax(0, 1fr); gap: 28px; }
  .ls-trust__grid { grid-template-columns: repeat(2, minmax(0, 1fr)); row-gap: 22px; }
  .ls-trust__item:nth-child(3) { padding-left: 0; border-left: 0; }
  .ls-graph, .ls-official, .ls-preview, .ls-news { padding: 56px 0 60px; }
  .ls-graph__grid { grid-template-columns: minmax(0, 1fr); gap: 32px; }
  .ls-official__agencies { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .ls-official__lists { grid-template-columns: minmax(0, 1fr); gap: 24px; }
  .ls-news__grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 28px 24px; }
  .ls-news__grid > li:last-child { grid-column: 1 / -1; max-width: calc(50% - 12px); }
  .ls-appframe__tabs { display: none; }
}

@media (max-width: 640px) {
  .container { padding: 0 16px; }
  .ls-hero { padding: 28px 0 28px; }
  .ls-hero__inner { padding: 0 16px; }
  .ls-title { font-size: clamp(28px, 8.2vw, 36px); margin-bottom: 14px; }
  .ls-lead { font-size: 15px; }
  .ls-hero__intro { margin-bottom: 20px; }
  .ls-row { flex-direction: column; gap: 8px; border: 0; background: transparent; box-shadow: none; -webkit-backdrop-filter: none; backdrop-filter: none; }
  .ls-row::after { display: none; }
  .ls-input {
    min-height: 52px;
    border: 1px solid rgba(36, 95, 216, 0.45);
    border-radius: 8px;
    background: rgba(255, 255, 255, 0.72);
    -webkit-backdrop-filter: blur(16px) saturate(145%);
    backdrop-filter: blur(16px) saturate(145%);
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.9), 0 8px 22px rgba(20, 40, 80, 0.08);
    padding-left: 44px;
    font-size: 15px;
  }
  .ls-input:focus-visible { outline-offset: 2px; border-color: var(--brand); }
  .ls-submit { width: 100%; min-height: 50px; border-radius: 8px; border-left: 1px solid var(--brand); }
  .ls-example { min-height: 40px; }
  .ls-features { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; margin-top: 28px; }
  .ls-feature { min-height: 88px; padding: 10px 8px; font-size: 12.5px; }
  .ls-search-panel { padding: 36px 0 20px; }
  .ls-card { padding: 14px; }
  .ls-idle__head { margin-bottom: 20px; }
  .ls-idle__cta { min-height: 40px; padding: 0; }
  .ls-idle__grid { grid-template-columns: minmax(0, 1fr); gap: 12px; }
  .ls-idle__card { padding: 14px; }
  .ls-trust { padding: 0 0 36px; }
  .ls-trust__grid { grid-template-columns: minmax(0, 1fr); row-gap: 16px; }
  .ls-trust__item,
  .ls-trust__item + .ls-trust__item { padding: 0 0 16px; border-left: 0; border-bottom: 1px solid var(--line); }
  .ls-trust__item:last-child { padding-bottom: 0; border-bottom: 0; }
  .ls-preview__grid, .ls-graph__grid { gap: 24px; }
  .ls-appframe__bar { padding: 0 12px; }
  .ls-appframe__body { padding: 14px; }
  .ls-appframe__facts { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .ls-appframe__facts > div { padding: 10px 10px 10px 0; }
  .ls-appframe__facts > div:nth-child(3) { padding-left: 0; border-left: 0; }
  .ls-appframe__facts > div:nth-child(n + 3) { border-top: 1px solid var(--line); }
  .ls-appframe__charts { grid-template-columns: minmax(0, 1fr); }
  .ls-news__grid { grid-template-columns: minmax(0, 1fr); gap: 28px; }
  .ls-news__grid > li:last-child { grid-column: auto; max-width: none; }
  .ls-official__agencies { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
  .ls-official__agency { grid-template-columns: 34px minmax(0, 1fr); min-height: 64px; padding: 10px; gap: 8px; }
  .ls-official__agency-ico { width: 34px; height: 34px; border-radius: 6px; }
  .ls-official__agency-ico :deep(svg) { width: 18px; height: 18px; }
  .ls-official__agency-ext { display: none; }
  .ls-official__rows li { grid-template-columns: minmax(0, 1fr); gap: 2px; }
  .ls-official__src { text-align: left; }
  .ls-official__links { gap: 0 16px; }
  .ls-close { padding: 44px 0; }
  .ls-close__actions { width: 100%; }
  .ls-close__btn { width: 100%; }
}

@supports not (backdrop-filter: blur(1px)) {
  .ls-input { background: var(--surface); }
}
</style>
