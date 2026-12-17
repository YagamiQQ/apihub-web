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
  type?: 'LEGAL' | 'INDIVIDUAL'
  status?: string | null
  region?: string | null
  okved?: string | null
  is_msp: boolean
  source?: string | null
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
const REQUEST_TIMEOUT_MS = 12000
const SLOW_HINT_MS = 2500

const EXAMPLES: Array<{ label: string; hint: string; query: string }> = [
  { label: 'ООО «Северный Ветер»', hint: 'ИНН 7017097811', query: '7017097811' },
  { label: 'ООО «ДЕЙТА КЬЮ»', hint: 'ИНН 7721581040', query: '7721581040' },
  { label: 'ООО «АгроТрейд»', hint: 'ИНН 7017099865', query: '7017099865' },
  { label: 'Поиск по названию: Агро', hint: 'подсказки и список результатов', query: 'Агро' },
]

const AGENCY_LINKS = [
  { id: 'fns', label: 'ФНС · ЕГРЮЛ', short: 'Реестр юрлиц и ИП', href: 'https://egrul.nalog.ru/', icon: 'i-lucide-landmark' },
  { id: 'rosstat', label: 'Росстат', short: 'Коды и отчётность', href: 'https://rosstat.gov.ru/', icon: 'i-lucide-bar-chart-3' },
  { id: 'girbo', label: 'ГИР БО', short: 'Бухотчётность', href: 'https://bo.nalog.ru/', icon: 'i-lucide-file-spreadsheet' },
  { id: 'eis', label: 'ЕИС', short: 'Госзакупки', href: 'https://zakupki.gov.ru/', icon: 'i-lucide-shopping-cart' },
  { id: 'fssp', label: 'ФССП', short: 'Исполнительные производства', href: 'https://fssp.gov.ru/', icon: 'i-lucide-gavel' },
  { id: 'fedresurs', label: 'Федресурс · ЕФРСБ', short: 'Банкротство и факты', href: 'https://fedresurs.ru/', icon: 'i-lucide-newspaper' },
  { id: 'erp', label: 'ЕРП · ЕРКНМ', short: 'Проверки и надзор', href: 'https://proverki.gov.ru/', icon: 'i-lucide-shield-check' },
  { id: 'cbr', label: 'ЦБ РФ', short: 'Лицензии и финансы', href: 'https://www.cbr.ru/', icon: 'i-lucide-banknote' },
  { id: 'rospatent', label: 'Роспатент', short: 'Товарные знаки', href: 'https://www.fips.ru/', icon: 'i-lucide-badge-check' },
  { id: 'fas', label: 'ФАС · РНП', short: 'Недобросовестные поставщики', href: 'https://fas.gov.ru/', icon: 'i-lucide-scale' },
]

const TRUST_STATS = [
  { value: '15', label: 'официальных источников', icon: 'i-lucide-database' },
  { value: '19', label: 'разделов в досье', icon: 'i-lucide-layers' },
  { value: '2026.12', label: 'версия правил риска', icon: 'i-lucide-shield-check' },
  { value: '0 ₽', label: 'старт без регистрации', icon: 'i-lucide-sparkles' },
]

const POPULAR_COMPANIES = [
  {
    inn: '7017097811',
    name: 'ООО «Северный Ветер»',
    region: 'Томская область',
    riskLevel: 'low' as const,
    score: 78,
    metric: '185 млн ₽',
    metricLabel: 'выручка · 2025',
    bars: [76, 88, 100],
  },
  {
    inn: '7721581040',
    name: 'ООО «ДЕЙТА КЬЮ»',
    region: 'г. Москва',
    riskLevel: 'medium' as const,
    score: 68,
    metric: '273,6 млн ₽',
    metricLabel: 'выручка · 2025',
    bars: [75, 100],
  },
  {
    inn: '7017098759',
    name: 'ООО «Волга-Логистик»',
    region: 'Нижегородская область',
    riskLevel: 'medium' as const,
    score: 78,
    metric: '98 млн ₽',
    metricLabel: 'выручка · 2025',
    bars: [87, 100, 56],
  },
  {
    inn: '7017099270',
    name: 'ООО «ТехноПарк-Инвест»',
    region: 'Республика Татарстан',
    riskLevel: 'high' as const,
    score: 32,
    metric: '74 млн ₽',
    metricLabel: 'выручка · 2025',
    bars: [100, 91],
  },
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
    to: '/party/7017097811',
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

const revealRoot = ref<HTMLElement | null>(null)
const revealReady = ref(false)
let revealObserver: IntersectionObserver | null = null

function setupReveal() {
  if (!import.meta.client) return
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  revealReady.value = true
  void nextTick(() => {
    const nodes = revealRoot.value?.querySelectorAll<HTMLElement>('[data-reveal]') ?? []
    if (!nodes.length) return
    if (!('IntersectionObserver' in window)) {
      nodes.forEach(node => node.classList.add('is-visible'))
      return
    }
    revealObserver = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        entry.target.classList.add('is-visible')
        revealObserver?.unobserve(entry.target)
      }
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.1 })
    nodes.forEach(node => revealObserver?.observe(node))
  })
}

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

function isValidOgrn13(ogrn: string): boolean {
  if (!/^\d{13}$/.test(ogrn)) return false
  const control = Number(ogrn.slice(-1))
  const body = BigInt(ogrn.slice(0, -1))
  return Number(body % 11n) % 10 === control
}

function parseQuery(raw: string): ParsedQuery {
  const value = raw.trim()
  if (!value) {
    return { kind: 'invalid', message: 'Введите ИНН, ОГРН или название компании.' }
  }
  if (/^[\d\s-]+$/.test(value)) {
    const digits = normalizeDigits(value)
    if (digits.length === 10) {
      if (!isValidInn10(digits)) {
        return {
          kind: 'invalid',
          message: 'Некорректный ИНН: проверьте 10 цифр и контрольную сумму.',
        }
      }
      return { kind: 'inn', value: digits }
    }
    if (digits.length === 13) {
      if (!isValidOgrn13(digits)) {
        return {
          kind: 'invalid',
          message: 'Некорректный ОГРН: проверьте 13 цифр и контрольную сумму.',
        }
      }
      return { kind: 'ogrn', value: digits }
    }
    if (digits.length === 12 || digits.length === 15) {
      return {
        kind: 'invalid',
        message: 'В v1 проверяются только компании (ЮЛ): укажите 10-значный ИНН или 13-значный ОГРН.',
      }
    }
    return {
      kind: 'invalid',
      message: 'ИНН компании содержит 10 цифр, ОГРН — 13. Проверьте номер.',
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
    type: 'LEGAL',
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
  if (q.length < 2) return
  const seq = ++suggestSeq
  suggestController?.abort()
  const local = new AbortController()
  suggestController = local
  suggestionsLoading.value = true
  suggestionsError.value = ''
  try {
    const response = await requestSearch(q, { limit: 6, autocomplete: true, signal: local.signal })
    if (seq !== suggestSeq || local.signal.aborted) return
    if (response.degraded) {
      suggestions.value = []
      suggestionsError.value = 'Поиск подсказок временно ограничен. Введите ИНН или ОГРН и нажмите «Проверить».'
      suggestionsOpen.value = true
      activeIndex.value = -1
      return
    }
    suggestions.value = response.items
    suggestionsOpen.value = true
    activeIndex.value = -1
  } catch (error) {
    if (seq !== suggestSeq || local.signal.aborted || (error as Error)?.name === 'AbortError') return
    suggestions.value = []
    if (error instanceof SearchRequestError && error.status === 400) {
      suggestionsError.value = 'Уточните запрос: минимум 2 символа.'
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
  if (q.length < 2) {
    resetSuggestions()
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
  submitSeq += 1
  resultState.value = 'idle'
  results.value = []
  resultTotal.value = 0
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
  if (query.value.trim().length >= 2 && (suggestions.value.length || suggestionsError.value)) {
    suggestionsOpen.value = true
  }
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
  const local = new AbortController()
  submitController = local
  const seq = ++submitSeq

  resultState.value = 'loading'
  results.value = []
  resultTotal.value = 0
  submitError.value = null
  slowHint.value = false
  notFoundQuery.value = ''
  emptyQuery.value = ''

  const slowTimer = setTimeout(() => {
    if (seq === submitSeq && resultState.value === 'loading') slowHint.value = true
  }, SLOW_HINT_MS)

  try {
    const response = await requestSearch(raw, { limit: 10, signal: local.signal })
    if (seq !== submitSeq || local.signal.aborted) return

    if (response.degraded) {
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
      resultTotal.value = response.total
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
          hint: 'Укажите минимум 2 символа названия или 10-значный ИНН / 13-значный ОГРН.',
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
  setupReveal()
})

onBeforeUnmount(() => {
  revealObserver?.disconnect()
  revealObserver = null
  if (suggestTimer) clearTimeout(suggestTimer)
  if (blurTimer) clearTimeout(blurTimer)
  suggestController?.abort()
  submitController?.abort()
})
</script>

<template>
  <div ref="revealRoot" class="ls" :class="{ 'reveal-ready': revealReady }">
    <!-- 1. Hero как у Rusprofile: деловой фон, заголовок, форма проверки, иконки -->
    <section class="ls-hero" aria-labelledby="ls-title">
      <HomeHeroDecor />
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
                placeholder="Название компании, ИНН или ОГРН"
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
                <ul
                  v-if="suggestionsOpen && !suggestionsLoading && suggestions.length"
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
                    <span class="ls-suggest__name">{{ item.name }}</span>
                    <span class="ls-suggest__meta">
                      <span>ИНН {{ item.inn }}</span>
                      <template v-if="item.ogrn"><span>ОГРН {{ item.ogrn }}</span></template>
                      <template v-if="item.region"><span>{{ item.region }}</span></template>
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
            ИНН компании — 10 цифр, ОГРН — 13 цифр. Для поиска по названию начните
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

        <ul class="ls-features" aria-label="Что входит в проверку">
          <li><span class="ls-features__ico" aria-hidden="true"><UIcon name="i-lucide-shield-check" /></span><span>Оценка рисков</span></li>
          <li><span class="ls-features__ico" aria-hidden="true"><UIcon name="i-lucide-building-2" /></span><span>Реквизиты ЕГРЮЛ</span></li>
          <li><span class="ls-features__ico" aria-hidden="true"><UIcon name="i-lucide-chart-column" /></span><span>Финансы и налоги</span></li>
          <li><span class="ls-features__ico" aria-hidden="true"><UIcon name="i-lucide-gavel" /></span><span>Суды и ФССП</span></li>
          <li><span class="ls-features__ico" aria-hidden="true"><UIcon name="i-lucide-file-signature" /></span><span>Госзакупки и РНП</span></li>
          <li><span class="ls-features__ico" aria-hidden="true"><UIcon name="i-lucide-network" /></span><span>Связи и граф</span></li>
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
                    <span class="ls-card__name">{{ item.name }}</span>
                    <StatusBadge :label="statusLabel(item.status)" :tone="statusTone(item.status)" />
                  </span>
                  <span class="ls-card__meta">
                    <span>ИНН {{ item.inn }}</span>
                    <template v-if="item.ogrn"><span>ОГРН {{ item.ogrn }}</span></template>
                    <template v-if="item.region"><span>{{ item.region }}</span></template>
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
          </div>

          <div v-else class="ls-idle">
            <div class="ls-idle__head">
              <div>
                <p class="ls-kicker">Что внутри досье</p>
                <h2 class="ls-idle__title">Что показывает проверка</h2>
              </div>
              <a href="#ls-title" class="ls-idle__cta">
                Проверить компанию
                <UIcon name="i-lucide-arrow-up-right" aria-hidden="true" />
              </a>
            </div>
            <dl class="ls-idle__grid">
              <div class="ls-idle__item">
                <span class="ls-idle__ico" aria-hidden="true"><UIcon name="i-lucide-building-2" /></span>
                <dt><span aria-hidden="true">01</span> Реквизиты и статус</dt>
                <dd>ЕГРЮЛ/ЕГРИП, ИНН, ОГРН, КПП, ОКВЭД, адрес, руководитель и учредители.</dd>
              </div>
              <div class="ls-idle__item">
                <span class="ls-idle__ico ls-idle__ico--teal" aria-hidden="true"><UIcon name="i-lucide-chart-column" /></span>
                <dt><span aria-hidden="true">02</span> Финансы и налоги</dt>
                <dd>Бухгалтерская отчётность по годам, налоги, численность и задолженность.</dd>
              </div>
              <div class="ls-idle__item">
                <span class="ls-idle__ico ls-idle__ico--brass" aria-hidden="true"><UIcon name="i-lucide-shield-check" /></span>
                <dt><span aria-hidden="true">03</span> Риски и надёжность</dt>
                <dd>Факторы риска с severity, источником и evidence — без ИИ-оценок.</dd>
              </div>
              <div class="ls-idle__item">
                <span class="ls-idle__ico ls-idle__ico--violet" aria-hidden="true"><UIcon name="i-lucide-gavel" /></span>
                <dt><span aria-hidden="true">04</span> Суды и реестры</dt>
                <dd>Арбитраж, ФССП, банкротство, проверки, госзакупки, РНП и лицензии.</dd>
              </div>
            </dl>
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
        <ul class="ls-trust__grid" data-reveal>
          <li v-for="stat in TRUST_STATS" :key="stat.label" class="ls-trust__item">
            <span class="ls-trust__ico" aria-hidden="true"><UIcon :name="stat.icon" /></span>
            <span class="ls-trust__value">{{ stat.value }}</span>
            <span class="ls-trust__label">{{ stat.label }}</span>
          </li>
        </ul>
      </div>
    </section>

    <!-- Пример отчёта (app-frame) -->
    <section id="report-example" class="ls-preview" aria-labelledby="ls-preview-title">
      <div class="container ls-preview__grid">
        <div class="ls-preview__copy" data-reveal>
          <p class="ls-kicker">Отчёт по компании</p>
          <h2 id="ls-preview-title" class="ls-h2">Пример отчёта</h2>
          <p class="ls-body">
            Реквизиты и статус, риски с источниками, финансы и графики, суды, ФССП,
            банкротство, проверки, госзакупки, лицензии и связи — в одном отчёте.
          </p>
          <ul class="ls-preview__points">
            <li><UIcon name="i-lucide-check" aria-hidden="true" />Все годы БФО: выручка, прибыль, долги</li>
            <li><UIcon name="i-lucide-check" aria-hidden="true" />Источник и дата у каждого факта</li>
            <li><UIcon name="i-lucide-check" aria-hidden="true" />19 разделов без простыни</li>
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

            <NuxtLink to="/party/7017097811" class="ls-appframe__open">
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
        <div class="ls-graph__copy" data-reveal>
          <p class="ls-kicker">Связи и аффилированность</p>
          <h2 id="ls-graph-title" class="ls-h2">Граф связей компаний</h2>
          <p class="ls-body">
            Учредители, руководители, дочерние и связанные компании — на одной
            схеме. Узлы раскрашены по типу связи, доли и роли подписаны рядом,
            а полный перечень с периодами и ИНН дублируется таблицей.
          </p>
          <ul class="ls-graph__list">
            <li><span class="ls-graph__ico ls-graph__ico--brand" aria-hidden="true"><UIcon name="i-lucide-users" /></span>Учредители и доли в капитале</li>
            <li><span class="ls-graph__ico ls-graph__ico--teal" aria-hidden="true"><UIcon name="i-lucide-user-cog" /></span>Руководители и органы управления</li>
            <li><span class="ls-graph__ico ls-graph__ico--brass" aria-hidden="true"><UIcon name="i-lucide-building" /></span>Дочерние и зависимые компании</li>
            <li><span class="ls-graph__ico ls-graph__ico--coral" aria-hidden="true"><UIcon name="i-lucide-link" /></span>Связи через общих лиц и директоров</li>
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

    <!-- Частые проверки / примеры компаний -->
    <section class="ls-popular" aria-labelledby="ls-popular-title">
      <div class="container">
        <div class="ls-section-head" data-reveal>
          <div>
            <p class="ls-kicker">Демо-данные</p>
            <h2 id="ls-popular-title" class="ls-h2">Частые проверки</h2>
          </div>
          <a href="#ls-title" class="ls-text-link">
            Проверить свою компанию
            <UIcon name="i-lucide-arrow-right" aria-hidden="true" />
          </a>
        </div>
        <ul class="ls-popular__grid">
          <li
            v-for="(company, index) in POPULAR_COMPANIES"
            :key="company.inn"
            data-reveal
            :style="{ '--reveal-delay': `${index * 70}ms` }"
          >
            <NuxtLink
              :to="`/party/${company.inn}`"
              class="ls-pop"
              @click="rememberRecent({ inn: company.inn, name: company.name, status: 'ACTIVE' })"
            >
              <span class="ls-pop__top">
                <span class="ls-pop__logo" aria-hidden="true"><UIcon name="i-lucide-building-2" /></span>
                <RiskBadge :level="company.riskLevel" :score="company.score" />
              </span>
              <span class="ls-pop__name">{{ company.name }}</span>
              <span class="ls-pop__meta">ИНН {{ company.inn }} · {{ company.region }}</span>
              <span class="ls-pop__stats">
                <span class="ls-pop__bars" aria-hidden="true">
                  <span
                    v-for="(bar, barIndex) in company.bars"
                    :key="barIndex"
                    :style="{ height: `${bar}%` }"
                  />
                </span>
                <span class="ls-pop__metric">
                  <strong>{{ company.metric }}</strong>
                  <span>{{ company.metricLabel }}</span>
                </span>
              </span>
              <span class="ls-pop__go">
                Открыть карточку
                <UIcon name="i-lucide-arrow-right" aria-hidden="true" />
              </span>
            </NuxtLink>
          </li>
        </ul>
      </div>
    </section>

    <!-- Новости и обновления -->
    <section class="ls-news" aria-labelledby="ls-news-title">
      <div class="container">
        <div class="ls-section-head" data-reveal>
          <div>
            <p class="ls-kicker">Блог и обновления</p>
            <h2 id="ls-news-title" class="ls-h2">Новости и статьи</h2>
          </div>
          <NuxtLink to="/docs/find-party" class="ls-text-link">
            Документация API
            <UIcon name="i-lucide-arrow-right" aria-hidden="true" />
          </NuxtLink>
        </div>
        <ul class="ls-news__grid">
          <li
            v-for="(item, index) in NEWS_ITEMS"
            :key="item.title"
            data-reveal
            :style="{ '--reveal-delay': `${index * 80}ms` }"
          >
            <NuxtLink :to="item.to" class="ls-newscard">
              <span class="ls-newscard__media">
                <img :src="item.image" alt="" aria-hidden="true" width="320" height="180" loading="lazy" />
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

    <!-- 3. Источники и методология: крупные плитки ведомств -->
    <section id="methodology" class="ls-method" aria-labelledby="ls-method-title">
      <div class="container ls-method__grid">
        <div class="ls-method__copy" data-reveal>
          <p class="ls-kicker ls-kicker--dark">Провенанс</p>
          <h2 id="ls-method-title" class="ls-h2 ls-h2--light">Источники и методология</h2>
          <p class="ls-method__lead">
            Только официальные реестры и открытые данные. У каждого факта —
            источник и дата; «нет данных» не приравнивается к нулю.
          </p>
          <dl class="ls-principles">
            <div>
              <dt>Провенанс</dt>
              <dd>source, updated_at / as_of у каждого значения и блока.</dd>
            </div>
            <div>
              <dt>Честные пустоты</dt>
              <dd>«Нет данных» и «источник недоступен» — разные состояния, а не 0.</dd>
            </div>
            <div>
              <dt>Без ИИ-пересказов</dt>
              <dd>Только факты и версионируемые правила с evidence.</dd>
            </div>
          </dl>
          <p class="ls-method__links">
            <NuxtLink to="/docs/find-party">Документация API</NuxtLink>
            <NuxtLink to="/faq">Вопросы и ответы</NuxtLink>
            <NuxtLink to="/legal#policy">Политика обработки ПД (152-ФЗ)</NuxtLink>
            <NuxtLink to="/pricing">Тарифы и доступ</NuxtLink>
          </p>
        </div>
        <div class="ls-method__sources" data-reveal style="--reveal-delay: 80ms">
          <h3 class="ls-method__subtitle">Официальные источники</h3>
          <ul class="ls-agencies">
            <li v-for="source in AGENCY_LINKS" :key="source.id">
              <a
                :href="source.href"
                class="ls-agency"
                target="_blank"
                rel="noopener noreferrer"
              >
                <span class="ls-agency__ico" aria-hidden="true"><UIcon :name="source.icon" /></span>
                <span class="ls-agency__body">
                  <span class="ls-agency__name">{{ source.label }}</span>
                  <span class="ls-agency__short">{{ source.short }}</span>
                </span>
                <UIcon name="i-lucide-external-link" class="ls-agency__ext" aria-hidden="true" />
              </a>
            </li>
          </ul>
          <p class="ls-method__disclaimer">
            Сервис не является официальной выпиской из ЕГРЮЛ/ЕГРИП и не заменяет
            первоисточники. Проверяйте актуальность данных в реестрах.
          </p>
        </div>
      </div>
    </section>

    <!-- 5. Close -->
    <section class="ls-close" aria-labelledby="ls-close-title">
      <div class="container ls-close__inner">
        <div class="ls-close__copy">
          <p class="ls-kicker">Начать проверку</p>
          <h2 id="ls-close-title" class="ls-h2 ls-close__title">Проверьте контрагента по ИНН или названию</h2>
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
.ls { background: var(--bg-page); }

.container { width: 100%; max-width: 1280px; margin: 0 auto; padding: 0 24px; }

/* ===== Hero как у Rusprofile: деловой фон, заголовок, форма, иконки ===== */
.ls-hero {
  position: relative;
  z-index: 20;
  isolation: isolate;
  overflow: visible;
  padding: 58px 0 26px;
  background: var(--bg-page);
  border-bottom: 1px solid var(--line);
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
  margin: 0 0 14px;
  color: var(--brand);
  font-family: var(--font-sans);
  font-size: 12px;
  font-weight: 500;
  letter-spacing: 0.01em;
}
.ls-eyebrow .iconify, .ls-eyebrow :deep(svg) { width: 15px; height: 15px; }

.ls-title {
  margin: 0 0 22px;
  max-width: 840px;
  color: var(--text);
  font-family: var(--font-sans);
  font-size: clamp(28px, 3vw, 38px);
  font-weight: 500;
  line-height: 1.2;
  letter-spacing: -0.012em;
  text-wrap: balance;
}

.ls-hero__intro {
  max-width: 700px;
  margin: 0 0 20px;
}
.ls-lead {
  max-width: 660px;
  margin: 0;
  color: var(--text);
  font-size: 15.5px;
  line-height: 1.55;
  font-weight: 500;
}
.ls-lead--muted { color: var(--text-soft); font-weight: 400; }

.ls-form { position: relative; z-index: 30; margin: 0; max-width: 960px; }
.ls-label {
  display: block;
  margin-bottom: 8px;
  color: var(--text);
  font-size: 12px;
  font-weight: 500;
}
.ls-row {
  display: flex;
  align-items: stretch;
  gap: 0;
  background: var(--surface);
  border: 1px solid var(--brand);
  border-radius: 6px;
  box-shadow: 0 2px 8px var(--overlay-soft);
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
}
.ls-input {
  width: 100%;
  min-height: 56px;
  padding: 0 52px 0 46px;
  border: 0;
  border-radius: 6px 0 0 6px;
  background: transparent;
  color: var(--text);
  font-family: var(--font-sans);
  font-size: 16px;
  line-height: 1.4;
  transition: background var(--dur-fast) ease;
}
.ls-input::placeholder { color: var(--text-mute); opacity: 1; }
.ls-input:hover { background: var(--surface); }
.ls-input:focus-visible { outline: 2px solid var(--brand); outline-offset: 2px; border-radius: 6px; }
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
  top: calc(100% + 6px);
  left: 0;
  right: 0;
  z-index: 40;
  overflow: hidden;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-md);
  background: var(--surface);
  background-image: none;
  color: var(--text);
  box-shadow: 0 12px 28px var(--overlay-soft), 0 2px 6px var(--overlay-soft);
}
.ls-suggest__list { margin: 0; padding: 4px; list-style: none; }
.ls-suggest__item {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 10px 12px;
  border-left: 2px solid transparent;
  border-radius: var(--radius-xs);
  cursor: pointer;
}
.ls-suggest__item--active, .ls-suggest__item:hover { background: var(--brand-bg); border-left-color: var(--brand); }
.ls-suggest__name { color: var(--text); font-size: var(--text-sm); font-weight: 600; line-height: 1.35; overflow-wrap: anywhere; }
.ls-suggest__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 10px;
  color: var(--text-mute);
  font-family: var(--font-mono);
  font-size: 10.5px;
  line-height: 1.4;
  font-variant-numeric: tabular-nums;
}
.ls-suggest__note { margin: 0; padding: 14px 16px; color: var(--text-soft); font-size: var(--text-sm); line-height: 1.5; }

.ls-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-height: 48px;
  padding: 0 20px;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  font-family: var(--font-sans);
  font-size: var(--text-md);
  font-weight: 500;
  line-height: 1.2;
  white-space: nowrap;
  cursor: pointer;
  transition: background var(--dur-fast) ease, border-color var(--dur-fast) ease, color var(--dur-fast) ease, transform var(--dur-fast) var(--ease-out), box-shadow var(--dur-fast) ease;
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
  min-height: 54px;
  padding: 0 28px;
  border-radius: 0 5px 5px 0;
  border-left: 0;
  font-size: 16px;
}
.ls-submit .iconify, .ls-submit :deep(svg) { width: 17px; height: 17px; }

.ls-hint, .ls-field-error {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin: 8px 0 0;
  font-size: 12px;
  line-height: 1.45;
}
.ls-hint { color: var(--text-mute); }
.ls-field-error { color: var(--bad); font-weight: 500; }
.ls-field-error :deep(svg), .ls-field-error .iconify { flex: none; margin-top: 1px; }

.ls-examples { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 12px; }
.ls-examples__label { color: var(--text-mute); font-size: 12px; }
.ls-example {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 34px;
  padding: 4px 10px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--surface);
  color: var(--brand);
  font-family: var(--font-sans);
  font-size: 12.5px;
  font-weight: 500;
  line-height: 1.3;
  cursor: pointer;
  transition: border-color var(--dur-fast) ease, background var(--dur-fast) ease, color var(--dur-fast) ease, transform var(--dur-fast) var(--ease-out), box-shadow var(--dur-fast) ease;
}
.ls-example .iconify, .ls-example :deep(svg) { width: 13px; height: 13px; color: var(--brand); }
.ls-example:hover { border-color: var(--brand); background: var(--brand-bg); color: var(--brand); transform: translateY(-2px); box-shadow: 0 4px 12px var(--brand-glow); }

.ls-features {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 12px;
  margin: 34px 0 0;
  padding: 0;
  list-style: none;
  max-width: 960px;
}
.ls-features li {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  color: var(--text);
  font-size: 13px;
  font-weight: 400;
  line-height: 1.35;
  text-align: center;
  transition: transform var(--dur-base) var(--ease-out), color var(--dur-fast) ease;
}
.ls-features li:hover { transform: translateY(-3px); color: var(--brand); }
.ls-features__ico {
  display: inline-grid;
  place-items: center;
  width: 44px;
  height: 44px;
  color: var(--brand);
  font-size: 30px;
  transition: transform var(--dur-base) var(--ease-out);
}
.ls-features__ico :deep(svg), .ls-features__ico .iconify { width: 30px; height: 30px; stroke-width: 1.35; }
.ls-features li:hover .ls-features__ico { transform: scale(1.08) translateY(-1px); }

/* ===== Scroll reveal ===== */
.reveal-ready [data-reveal] {
  opacity: 0;
  transform: translateY(22px);
  transition: opacity 0.6s var(--ease-out), transform 0.6s var(--ease-out);
  transition-delay: var(--reveal-delay, 0ms);
}
.reveal-ready [data-reveal].is-visible {
  opacity: 1;
  transform: none;
}

/* ===== Результаты под hero и пример отчёта ===== */
.ls-search-panel {
  padding: 24px 0 8px;
  background: var(--bg-page);
}
.ls-preview {
  padding: 38px 0 46px;
  background: var(--bg-page);
  border-bottom: 1px solid var(--line);
}
.ls-preview__grid {
  display: grid;
  grid-template-columns: minmax(0, 0.72fr) minmax(0, 1.28fr);
  gap: 36px;
  align-items: center;
}
.ls-preview__copy { min-width: 0; }
.ls-preview__points {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 18px 0 0;
  padding: 0;
  list-style: none;
}
.ls-preview__points li {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  color: var(--text-soft);
  font-size: 14px;
  line-height: 1.45;
}
.ls-preview__points .iconify, .ls-preview__points :deep(svg) {
  flex: none;
  width: 16px;
  height: 16px;
  margin-top: 2px;
  color: var(--ok);
}

.ls-appframe {
  min-width: 0;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 12px;
  overflow: hidden;
  box-shadow: var(--shadow-md);
}
.ls-appframe__bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-height: 42px;
  padding: 0 16px;
  background: var(--brand-dark);
  color: var(--code-text);
  font-family: var(--font-mono);
  font-size: 10.5px;
  letter-spacing: 0.03em;
}
.ls-appframe__path { display: inline-flex; align-items: center; gap: 6px; color: var(--code-text); white-space: nowrap; }
.ls-appframe__tabs {
  display: inline-flex;
  align-items: center;
  gap: 12px;
  color: var(--brand-200);
  font-size: 10px;
}
.ls-appframe__tabs .is-active {
  color: var(--on-brand);
  box-shadow: inset 0 -2px 0 var(--brand-300);
  padding-bottom: 2px;
}
.ls-appframe__id { color: var(--brass-border); white-space: nowrap; }
.ls-appframe__body { padding: 16px 18px 18px; }
.ls-appframe__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px 16px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--line);
}
.ls-appframe__kicker {
  margin: 0 0 4px;
  color: var(--text-mute);
  font-family: var(--font-mono);
  font-size: 9.5px;
  letter-spacing: 0.06em;
}
.ls-appframe__name {
  margin: 0;
  color: var(--text);
  font-family: var(--font-sans);
  font-size: clamp(18px, 2vw, 23px);
  font-weight: 600;
  line-height: 1.15;
  letter-spacing: -0.01em;
}
.ls-appframe__meta { margin: 5px 0 0; color: var(--text-mute); font-family: var(--font-mono); font-size: 10px; line-height: 1.5; }
.ls-appframe__badges { display: flex; flex-wrap: wrap; gap: 5px; }

.ls-appframe__verdict {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 10px;
  margin-top: 12px;
  padding: 9px 12px;
  background: var(--ok-bg);
  border-left: 4px solid var(--ok);
  border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
}
.ls-appframe__verdict-label { color: var(--text-mute); font-family: var(--font-mono); font-size: 9.5px; letter-spacing: 0.05em; }
.ls-appframe__verdict-value { color: var(--ok); font-family: var(--font-display); font-size: 17px; font-weight: 600; }
.ls-appframe__verdict-meta { flex-basis: 100%; color: var(--text-mute); font-family: var(--font-mono); font-size: 10px; }

.ls-appframe__facts {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  margin: 12px 0 0;
  border-top: 1px solid var(--line);
  border-bottom: 1px solid var(--line);
}
.ls-appframe__facts > div { min-width: 0; padding: 9px 9px 9px 0; }
.ls-appframe__facts > div + div { padding-left: 9px; border-left: 1px solid var(--line); }
.ls-appframe__facts dt { color: var(--text-mute); font-family: var(--font-mono); font-size: 8.5px; letter-spacing: 0.03em; line-height: 1.35; }
.ls-appframe__facts dd { margin: 3px 0 0; color: var(--text); font-size: 12px; font-weight: 600; font-variant-numeric: tabular-nums; line-height: 1.3; overflow-wrap: anywhere; }

.ls-appframe__chart { margin: 12px 0 0; }
.ls-appframe__charts {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.ls-appframe__sources { display: flex; flex-wrap: wrap; gap: 4px 12px; margin-top: 10px; }
.ls-appframe__open {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 44px;
  margin-top: 8px;
  color: var(--brand);
  font-size: 13px;
  font-weight: 600;
  text-decoration: underline;
  text-decoration-color: transparent;
  text-underline-offset: 3px;
  transition: text-decoration-color var(--dur-fast) ease;
}
.ls-appframe__open:hover { text-decoration-color: currentColor; }
.ls-appframe__open .iconify, .ls-appframe__open :deep(svg) { transition: transform var(--dur-fast) var(--ease-out); }
.ls-appframe__open:hover .iconify, .ls-appframe__open:hover :deep(svg) { transform: translateX(3px); }

/* ===== Result / recent ===== */
.ls-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 18px;
  align-items: start;
  margin-top: 8px;
}
.ls-result { min-width: 0; }
.ls-state { min-width: 0; }
.ls-loading { display: flex; flex-direction: column; gap: 12px; }
.ls-loading__text { margin: 0; color: var(--text-soft); font-size: var(--text-sm); line-height: 1.5; }
.ls-result :deep(.ds-error__retry) { min-height: 44px; min-width: 44px; padding: 0 16px; border-radius: var(--radius-sm); }

.ls-results__head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px 16px;
  margin-bottom: 10px;
}
.ls-results__title { margin: 0; color: var(--text); font-family: var(--font-display); font-size: var(--text-xl); font-weight: 600; line-height: 1.25; }
.ls-results__count { margin: 0; color: var(--text-mute); font-family: var(--font-mono); font-size: 11px; font-variant-numeric: tabular-nums; }
.ls-results__list { display: flex; flex-direction: column; gap: 0; margin: 0; padding: 0; list-style: none; border-top: 2px solid var(--text); }
.ls-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 16px 14px;
  border-bottom: 1px solid var(--line);
  background: var(--surface);
  transition: background var(--dur-fast) ease, transform var(--dur-fast) var(--ease-out);
}
.ls-card:hover { background: var(--brand-bg); transform: translateX(4px); box-shadow: -3px 0 0 var(--brand); }
.ls-card__top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
.ls-card__name { color: var(--text); font-family: var(--font-display); font-size: var(--text-lg); font-weight: 600; line-height: 1.3; overflow-wrap: anywhere; }
.ls-card__meta { display: flex; flex-wrap: wrap; gap: 4px 12px; color: var(--text-soft); font-family: var(--font-mono); font-size: 10.5px; line-height: 1.45; font-variant-numeric: tabular-nums; }
.ls-card__badges { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.ls-chip {
  display: inline-flex;
  align-items: center;
  min-height: 22px;
  padding: 2px 8px;
  border: 1px solid var(--ok-border);
  border-radius: var(--radius-xs);
  background: var(--ok-bg);
  color: var(--ok);
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 500;
  line-height: 1.4;
}
.ls-chip--muted { border-color: var(--line); background: var(--bg-muted); color: var(--text-soft); }
.ls-card__go { display: inline-flex; align-items: center; gap: 4px; color: var(--brand); font-size: 13px; font-weight: 600; }

/* ===== Что показывает проверка — на всю ширину контейнера ===== */
.ls-idle {
  padding: 20px 22px 22px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--surface);
  box-shadow: var(--shadow-sm);
}
.ls-idle__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 10px 20px;
  margin-bottom: 16px;
}
.ls-idle__head .ls-kicker { margin-bottom: 6px; }
.ls-idle__title { margin: 0; color: var(--text); font-family: var(--font-sans); font-size: clamp(20px, 2vw, 26px); font-weight: 500; line-height: 1.25; }
.ls-idle__cta {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 44px;
  padding: 0 14px;
  border: 1px solid var(--brand-200);
  border-radius: var(--radius-sm);
  background: var(--brand-bg);
  color: var(--brand);
  font-size: 13px;
  font-weight: 600;
  transition: background var(--dur-fast) ease, border-color var(--dur-fast) ease, transform var(--dur-fast) var(--ease-out);
}
.ls-idle__cta:hover { background: var(--brand-soft); border-color: var(--brand); transform: translateY(-1px); }
.ls-idle__grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
  margin: 0;
}
.ls-idle__item {
  position: relative;
  min-width: 0;
  padding: 16px 16px 15px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--bg-subtle);
  transition: transform var(--dur-base) var(--ease-out), border-color var(--dur-base) ease, box-shadow var(--dur-base) ease, background var(--dur-base) ease;
}
.ls-idle__item:hover {
  transform: translateY(-3px);
  border-color: var(--brand-200);
  background: var(--surface);
  box-shadow: 0 10px 24px var(--overlay-soft);
}
.ls-idle__ico {
  display: inline-grid;
  place-items: center;
  width: 40px;
  height: 40px;
  margin-bottom: 12px;
  border-radius: 9px;
  background: var(--brand-bg);
  color: var(--brand);
  font-size: 22px;
}
.ls-idle__ico :deep(svg), .ls-idle__ico .iconify { width: 22px; height: 22px; }
.ls-idle__ico--teal { background: var(--teal-bg); color: var(--teal); }
.ls-idle__ico--brass { background: var(--brass-bg); color: var(--brass); }
.ls-idle__ico--violet { background: var(--violet-bg); color: var(--violet); }
.ls-idle__item dt { color: var(--text); font-size: var(--text-sm); font-weight: 600; line-height: 1.35; }
.ls-idle__item dt span { display: block; margin-bottom: 4px; color: var(--text-mute); font-family: var(--font-mono); font-size: 10px; font-weight: 500; letter-spacing: 0.04em; }
.ls-idle__item dd { margin: 5px 0 0; color: var(--text-soft); font-size: 12.5px; line-height: 1.5; }

.ls-side { min-width: 0; order: 2; }
.ls-recent { padding: 12px 16px 14px; border: 1px solid var(--line); border-radius: 10px; background: var(--surface); box-shadow: var(--shadow-sm); }
.ls-recent__head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 6px; }
.ls-recent__title { margin: 0; color: var(--text); font-family: var(--font-display); font-size: var(--text-md); font-weight: 600; line-height: 1.3; }
.ls-link-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 0 8px;
  border: 0;
  border-radius: var(--radius-xs);
  background: transparent;
  color: var(--brand);
  font-family: var(--font-sans);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}
.ls-link-btn:hover { background: var(--brand-bg); color: var(--brand-hover); }
.ls-recent__list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 2px 14px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.ls-recent__link { display: flex; flex-direction: column; gap: 2px; min-height: 44px; padding: 7px 6px; border-bottom: 1px solid var(--line); border-radius: var(--radius-xs); }
.ls-recent__link:hover { background: var(--bg-subtle); }
.ls-recent__name { color: var(--text); font-size: 13px; font-weight: 600; line-height: 1.35; overflow-wrap: anywhere; }
.ls-recent__meta { color: var(--text-mute); font-family: var(--font-mono); font-size: 10px; line-height: 1.4; font-variant-numeric: tabular-nums; }

/* ===== Sections shared ===== */
.ls-kicker {
  display: flex;
  align-items: center;
  gap: 9px;
  margin: 0 0 12px;
  color: var(--brand);
  font-family: var(--font-mono);
  font-size: 10.5px;
  font-weight: 500;
  letter-spacing: 0.09em;
}
.ls-kicker::before { content: ""; width: 20px; height: 1px; background: var(--brass); }
.ls-kicker--dark { color: var(--brand); }
.ls-h2 {
  margin: 0;
  color: var(--text);
  font-family: var(--font-sans);
  font-size: clamp(22px, 2.2vw, 28px);
  font-weight: 500;
  line-height: 1.25;
  letter-spacing: -0.01em;
  text-wrap: balance;
}
.ls-h2--light { color: var(--text); }
.ls-body { max-width: 52ch; margin: 16px 0 0; color: var(--text-soft); font-size: 15.5px; line-height: 1.6; }
.ls-text-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 44px;
  margin-top: 14px;
  color: var(--brand);
  font-size: var(--text-sm);
  font-weight: 600;
  text-decoration: underline;
  text-decoration-color: transparent;
  text-underline-offset: 3px;
  transition: text-decoration-color var(--dur-fast) ease;
}
.ls-text-link:hover { text-decoration-color: currentColor; }
.ls-text-link .iconify, .ls-text-link :deep(svg) { transition: transform var(--dur-fast) var(--ease-out); }
.ls-text-link:hover .iconify, .ls-text-link:hover :deep(svg) { transform: translateX(3px); }

.ls-section-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 8px 24px;
  margin-bottom: 18px;
}
.ls-section-head .ls-kicker { margin-bottom: 6px; }
.ls-section-head .ls-text-link { margin-top: 0; }

/* ===== Trust strip ===== */
.ls-trust {
  padding: 22px 0;
  background: var(--brand-dark);
  color: var(--on-brand);
}
.ls-trust__grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.ls-trust__item {
  display: grid;
  grid-template-columns: 42px minmax(0, 1fr);
  grid-template-rows: auto auto;
  column-gap: 12px;
  align-items: center;
  min-width: 0;
  padding: 10px 14px;
  border: 1px solid rgba(255, 255, 255, 0.18);
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.06);
}
.ls-trust__ico {
  grid-row: 1 / 3;
  display: inline-grid;
  place-items: center;
  width: 42px;
  height: 42px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.12);
  color: var(--on-brand);
  font-size: 22px;
}
.ls-trust__ico :deep(svg), .ls-trust__ico .iconify { width: 22px; height: 22px; }
.ls-trust__value {
  color: var(--on-brand);
  font-family: var(--font-sans);
  font-size: clamp(20px, 2vw, 26px);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  line-height: 1.1;
}
.ls-trust__label { color: var(--brand-200); font-size: 12px; line-height: 1.35; }

/* ===== 2b. Graph ===== */
.ls-graph { padding: 44px 0; background: var(--bg-page); }
.ls-graph__grid { display: grid; grid-template-columns: minmax(0, 0.7fr) minmax(0, 1.3fr); gap: 36px; align-items: center; }
.ls-graph__copy { min-width: 0; }
.ls-graph__visual { min-width: 0; }
.ls-graph__list { display: flex; flex-direction: column; gap: 8px; margin: 20px 0 0; padding: 0; list-style: none; }
.ls-graph__list li { display: flex; align-items: center; gap: 9px; color: var(--text-soft); font-size: 14px; line-height: 1.5; }
.ls-graph__ico { display: inline-grid; place-items: center; width: 24px; height: 24px; flex: none; border-radius: 6px; background: var(--bg-subtle); font-size: 14px; }
.ls-graph__ico .iconify, .ls-graph__ico :deep(svg) { width: 14px; height: 14px; }
.ls-graph__ico--brand { color: var(--brand); background: var(--brand-bg); }
.ls-graph__ico--teal { color: var(--teal); background: var(--teal-bg); }
.ls-graph__ico--brass { color: var(--brass); background: var(--brass-bg); }
.ls-graph__ico--coral { color: var(--coral); background: var(--coral-bg); }

/* ===== Popular companies ===== */
.ls-popular { padding: 40px 0 44px; background: var(--surface); border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); }
.ls-popular__grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.ls-popular__grid > li { display: flex; min-width: 0; }
.ls-pop {
  display: flex;
  flex-direction: column;
  gap: 7px;
  width: 100%;
  min-width: 0;
  padding: 14px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--bg-page);
  color: inherit;
  transition: transform var(--dur-base) var(--ease-out), border-color var(--dur-base) ease, box-shadow var(--dur-base) ease, background var(--dur-base) ease;
}
.ls-pop:hover {
  transform: translateY(-4px);
  border-color: var(--brand-200);
  background: var(--surface);
  box-shadow: 0 12px 28px var(--overlay-soft);
}
.ls-pop__top { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; }
.ls-pop__logo {
  display: inline-grid;
  place-items: center;
  width: 38px;
  height: 38px;
  flex: none;
  border-radius: 9px;
  background: var(--brand-bg);
  color: var(--brand);
  font-size: 20px;
}
.ls-pop__logo :deep(svg), .ls-pop__logo .iconify { width: 20px; height: 20px; }
.ls-pop__name {
  color: var(--text);
  font-size: 14px;
  font-weight: 600;
  line-height: 1.3;
  overflow-wrap: anywhere;
}
.ls-pop__meta { color: var(--text-mute); font-family: var(--font-mono); font-size: 10px; line-height: 1.45; overflow-wrap: anywhere; }
.ls-pop__stats { display: flex; align-items: flex-end; justify-content: space-between; gap: 10px; margin-top: 2px; }
.ls-pop__bars { display: flex; align-items: flex-end; gap: 4px; width: 68px; height: 36px; padding-bottom: 2px; border-bottom: 1px solid var(--line); }
.ls-pop__bars span { flex: 1; min-height: 4px; border-radius: 2px 2px 0 0; background: var(--brand-300); }
.ls-pop__bars span:last-child { background: var(--brand); }
.ls-pop__metric { display: flex; flex-direction: column; text-align: right; min-width: 0; }
.ls-pop__metric strong { color: var(--text); font-size: 14px; font-weight: 600; font-variant-numeric: tabular-nums; line-height: 1.2; }
.ls-pop__metric span { color: var(--text-mute); font-size: 10.5px; line-height: 1.35; }
.ls-pop__go {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-top: auto;
  padding-top: 6px;
  color: var(--brand);
  font-size: 12.5px;
  font-weight: 600;
}
.ls-pop__go .iconify, .ls-pop__go :deep(svg) { transition: transform var(--dur-fast) var(--ease-out); }
.ls-pop:hover .ls-pop__go .iconify, .ls-pop:hover .ls-pop__go :deep(svg) { transform: translateX(3px); }

/* ===== News ===== */
.ls-news { padding: 40px 0 44px; background: var(--bg-subtle); }
.ls-news__grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.ls-news__grid > li { display: flex; min-width: 0; }
.ls-newscard {
  display: flex;
  flex-direction: column;
  width: 100%;
  min-width: 0;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--surface);
  color: inherit;
  transition: transform var(--dur-base) var(--ease-out), border-color var(--dur-base) ease, box-shadow var(--dur-base) ease;
}
.ls-newscard:hover {
  transform: translateY(-4px);
  border-color: var(--brand-200);
  box-shadow: 0 12px 28px var(--overlay-soft);
}
.ls-newscard__media { display: block; aspect-ratio: 16 / 9; overflow: hidden; background: var(--brand-bg); }
.ls-newscard__media img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 0.5s var(--ease-out);
}
.ls-newscard:hover .ls-newscard__media img { transform: scale(1.04); }
.ls-newscard__body { display: flex; flex-direction: column; gap: 6px; padding: 14px 16px 16px; flex: 1; }
.ls-newscard__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  color: var(--text-mute);
  font-family: var(--font-mono);
  font-size: 10px;
  line-height: 1.4;
}
.ls-newscard__tag {
  padding: 2px 7px;
  border-radius: 3px;
  background: var(--brand-bg);
  color: var(--brand);
  font-weight: 500;
}
.ls-newscard__title { color: var(--text); font-size: 16px; font-weight: 600; line-height: 1.3; }
.ls-newscard__text { color: var(--text-soft); font-size: 13px; line-height: 1.5; }
.ls-newscard__go { display: inline-flex; align-items: center; gap: 4px; margin-top: auto; padding-top: 8px; color: var(--brand); font-size: 12.5px; font-weight: 600; }
.ls-newscard__go .iconify, .ls-newscard__go :deep(svg) { transition: transform var(--dur-fast) var(--ease-out); }
.ls-newscard:hover .ls-newscard__go .iconify, .ls-newscard:hover .ls-newscard__go :deep(svg) { transform: translateX(3px); }

/* ===== 3. Methodology ===== */
.ls-method { padding: 44px 0; background: var(--bg-page); color: var(--text); }
.ls-method__grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 26px;
  padding: 24px 28px 28px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 12px;
  box-shadow: var(--shadow-sm);
}
.ls-method__copy { min-width: 0; max-width: 860px; }
.ls-method__lead { max-width: 68ch; margin: 14px 0 0; color: var(--text-soft); font-size: 15px; line-height: 1.6; }
.ls-principles { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0; margin: 20px 0 0; border-top: 1px solid var(--line); }
.ls-principles > div { padding: 12px 16px 0 0; }
.ls-principles > div + div { padding-left: 16px; border-left: 1px solid var(--line); }
.ls-principles > div:nth-child(2) dt { color: var(--teal); }
.ls-principles > div:nth-child(3) dt { color: var(--coral); }
.ls-principles dt { color: var(--brand); font-family: var(--font-mono); font-size: 10px; font-weight: 500; letter-spacing: 0.05em; }
.ls-principles dd { margin: 5px 0 0; color: var(--text-soft); font-size: 12.5px; line-height: 1.55; }
.ls-method__links { display: flex; flex-wrap: wrap; gap: 2px 18px; margin: 16px 0 0; }
.ls-method__links a {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  color: var(--brand);
  font-size: var(--text-sm);
  font-weight: 500;
  text-decoration: underline;
  text-underline-offset: 3px;
  text-decoration-color: transparent;
  transition: text-decoration-color var(--dur-fast) ease;
}
.ls-method__links a:hover { text-decoration-color: currentColor; color: var(--brand-hover); }
.ls-method__sources { min-width: 0; }
.ls-method__subtitle { margin: 0 0 12px; color: var(--text); font-family: var(--font-sans); font-size: var(--text-lg); font-weight: 600; }
.ls-agencies {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.ls-agencies > li { min-width: 0; display: flex; }
.ls-agency {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 10px;
  width: 100%;
  min-width: 0;
  min-height: 118px;
  padding: 13px 12px 12px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--bg-subtle);
  color: var(--text);
  transition: transform var(--dur-base) var(--ease-out), border-color var(--dur-base) ease, box-shadow var(--dur-base) ease, background var(--dur-base) ease;
}
.ls-agency:hover {
  transform: translateY(-3px);
  border-color: var(--brand-200);
  background: var(--surface);
  box-shadow: 0 8px 20px var(--overlay-soft);
}
.ls-agency__ico {
  display: inline-grid;
  place-items: center;
  width: 44px;
  height: 44px;
  flex: none;
  border-radius: 10px;
  background: var(--brand-bg);
  color: var(--brand);
  font-size: 26px;
  transition: transform var(--dur-base) var(--ease-out), background var(--dur-base) ease;
}
.ls-agency__ico :deep(svg), .ls-agency__ico .iconify { width: 26px; height: 26px; stroke-width: 1.6; }
.ls-agency:hover .ls-agency__ico { transform: scale(1.06); background: var(--brand-soft); }
.ls-agency__body { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.ls-agency__name { color: var(--text); font-size: 12.5px; font-weight: 600; line-height: 1.3; overflow-wrap: anywhere; }
.ls-agency__short { color: var(--text-mute); font-size: 11px; line-height: 1.35; overflow-wrap: anywhere; }
.ls-agency__ext {
  position: absolute;
  top: 12px;
  right: 10px;
  width: 14px;
  height: 14px;
  color: var(--text-mute);
  transition: transform var(--dur-fast) var(--ease-out), color var(--dur-fast) ease;
}
.ls-agency:hover .ls-agency__ext { color: var(--brand); transform: translate(2px, -2px); }
.ls-method__disclaimer { margin: 14px 0 0; padding-top: 12px; border-top: 1px solid var(--line); color: var(--text-soft); font-size: 12px; line-height: 1.6; }

/* ===== 5. Close ===== */
.ls-close {
  position: relative;
  overflow: hidden;
  padding: 42px 0;
  background: var(--brand);
  background-image: radial-gradient(circle at 12% 20%, rgba(255, 255, 255, 0.14), transparent 42%), radial-gradient(circle at 88% 80%, rgba(255, 255, 255, 0.1), transparent 40%);
}
.ls-close .ls-kicker { color: var(--on-brand); }
.ls-close .ls-h2 { color: var(--on-brand); }
.ls-close .ls-btn--primary { background: var(--surface); border-color: var(--surface); color: var(--brand-dark); }
.ls-close .ls-btn--primary:hover { background: var(--brass-bg); border-color: var(--brass-bg); }
.ls-close__inner { position: relative; display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 20px 32px; }
.ls-close__copy { min-width: 0; }
.ls-close__title { max-width: 22ch; }
.ls-close__lead { margin: 10px 0 0; max-width: 52ch; color: var(--on-brand); font-size: 14.5px; line-height: 1.5; }
.ls-close__actions { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 18px; }
.ls-close__btn { min-height: 50px; padding: 0 22px; text-decoration: none; }
.ls-close__btn .iconify, .ls-close__btn :deep(svg) { width: 17px; height: 17px; }
.ls-close__link {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  padding: 0 4px;
  color: var(--on-brand);
  font-size: 13.5px;
  font-weight: 500;
  text-decoration: underline;
  text-underline-offset: 3px;
}
.ls-close__link:hover { text-decoration-thickness: 2px; }

/* ===== Motion: hero entrance, app-frame float, bars, hovers ===== */
@keyframes ls-rise { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: translateY(0); } }
@keyframes ls-frame-in { from { opacity: 0; transform: translateY(20px) scale(0.985); } to { opacity: 1; transform: translateY(0) scale(1); } }
@keyframes ls-float { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-6px); } }
@keyframes ls-bar-grow { from { transform: scaleY(0); } to { transform: scaleY(1); } }
@media (prefers-reduced-motion: no-preference) {
  .ls-eyebrow { animation: ls-rise 0.5s var(--ease-out) both; }
  .ls-title { animation: ls-rise 0.65s 0.05s var(--ease-out) both; }
  .ls-hero__intro { animation: ls-rise 0.6s 0.12s var(--ease-out) both; }
  .ls-form { animation: ls-rise 0.6s 0.2s var(--ease-out) both; }
  .ls-examples { animation: ls-rise 0.6s 0.28s var(--ease-out) both; }
  .ls-features { animation: ls-rise 0.6s 0.36s var(--ease-out) both; }
  .ls-appframe { animation: ls-frame-in 0.75s 0.16s var(--ease-out) both, ls-float 7s 1.1s ease-in-out infinite; }
  .ls-btn:hover:not(:disabled) { transform: translateY(-2px); box-shadow: 0 6px 16px var(--brand-glow); }
  .ls-btn:hover:not(:disabled) .iconify { transform: translate(2px, -2px); }
  .ls-btn .iconify { transition: transform var(--dur-fast) var(--ease-out); }
}

@keyframes ls-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) {
  .ls-spinner, .ls-btn__spinner { animation: none; }
  .reveal-ready [data-reveal] {
    opacity: 1 !important;
    transform: none !important;
    transition: none !important;
  }
  .ls-eyebrow, .ls-title, .ls-lead, .ls-hero__intro, .ls-form, .ls-examples,
  .ls-features, .ls-appframe, .ls-appframe__chart rect,
  .ls-btn, .ls-card, .ls-example, .ls-idle__item, .ls-idle__ico,
  .ls-text-link .iconify, .ls-idle__cta, .ls-pop, .ls-pop__logo,
  .ls-newscard, .ls-newscard__media img, .ls-newscard__go .iconify,
  .ls-agency, .ls-agency__ico, .ls-agency__ext, .ls-pop__go .iconify,
  .ls-agency__ico .iconify, .ls-features__ico, .ls-features li,
  .ls-appframe__open .iconify { animation: none; transition: none; }
  .ls-btn:active, .ls-btn:hover, .ls-card:hover, .ls-example:hover,
  .ls-idle__item:hover, .ls-idle__cta:hover, .ls-pop:hover,
  .ls-newscard:hover, .ls-newscard:hover .ls-newscard__media img,
  .ls-agency:hover, .ls-agency:hover .ls-agency__ico,
  .ls-agency:hover .ls-agency__ext, .ls-features li:hover,
  .ls-features li:hover .ls-features__ico,
  .ls-pop:hover .ls-pop__go .iconify, .ls-newscard:hover .ls-newscard__go .iconify,
  .ls-appframe__open:hover .iconify { transform: none; box-shadow: none; }
  .ls-text-link:hover .iconify, .ls-text-link:hover :deep(svg) { transform: none; }
}

@media (max-width: 1180px) {
  .ls-agencies { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .ls-popular__grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}

@media (max-width: 960px) {
  .ls-hero { padding: 28px 0 24px; }
  .ls-hero__intro { max-width: 640px; }
  .ls-features { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px 8px; }
  .ls-preview__grid { grid-template-columns: minmax(0, 1fr); gap: 20px; }
  .ls-title { max-width: 20ch; }
  .ls-idle__grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .ls-trust__grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .ls-graph, .ls-method, .ls-popular, .ls-news { padding: 32px 0; }
  .ls-method__grid { padding: 18px 16px 20px; }
  .ls-graph__grid { grid-template-columns: minmax(0, 1fr); gap: 32px; }
  .ls-news__grid { grid-template-columns: minmax(0, 1fr); }
  .ls-appframe__tabs { display: none; }
}

@media (max-width: 640px) {
  .container { padding: 0 16px; }
  .ls-hero { padding: 22px 0 20px; }
  .ls-hero__inner { padding: 0 2px; }
  .ls-title { font-size: clamp(1.75rem, 8vw, 2.2rem); margin-bottom: 14px; }
  .ls-lead { font-size: 14.5px; }
  .ls-hero__intro { gap: 8px; margin-bottom: 18px; }
  .ls-row { flex-direction: column; gap: 8px; border: 0; background: transparent; box-shadow: none; }
  .ls-input { min-height: 54px; border: 1px solid var(--brand); border-radius: 6px; background: var(--surface); padding-left: 44px; }
  .ls-submit { width: 100%; min-height: 50px; border-radius: 6px; border-left: 1px solid var(--brand); }
  .ls-example { min-height: 40px; }
  .ls-features { grid-template-columns: repeat(2, minmax(0, 1fr)); margin-top: 24px; }
  .ls-features__ico { width: 38px; height: 38px; font-size: 26px; }
  .ls-features__ico :deep(svg), .ls-features__ico .iconify { width: 26px; height: 26px; }
  .ls-idle { padding: 16px 14px; }
  .ls-idle__grid { grid-template-columns: minmax(0, 1fr); }
  .ls-idle__head { align-items: flex-start; }
  .ls-idle__cta { width: 100%; justify-content: center; }
  .ls-appframe { box-shadow: 4px 4px 0 var(--brass-bright); }
  .ls-appframe__bar { padding: 0 12px; }
  .ls-appframe__body { padding: 14px; }
  .ls-appframe__facts { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .ls-appframe__facts > div { padding: 8px 8px 8px 0; }
  .ls-appframe__facts > div:nth-child(3) { padding-left: 0; border-left: 0; }
  .ls-appframe__facts > div:nth-child(n + 3) { border-top: 1px solid var(--line); }
  .ls-appframe__charts { grid-template-columns: minmax(0, 1fr); }
  .ls-trust { padding: 16px 0; }
  .ls-trust__grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
  .ls-trust__item { grid-template-columns: 34px minmax(0, 1fr); column-gap: 8px; padding: 9px 10px; }
  .ls-trust__ico { width: 34px; height: 34px; font-size: 18px; }
  .ls-trust__ico :deep(svg), .ls-trust__ico .iconify { width: 18px; height: 18px; }
  .ls-trust__value { font-size: 18px; }
  .ls-trust__label { font-size: 11px; }
  .ls-popular__grid { grid-template-columns: minmax(0, 1fr); }
  .ls-principles { grid-template-columns: minmax(0, 1fr); }
  .ls-principles > div, .ls-principles > div + div { padding: 10px 0; border-left: 0; border-bottom: 1px solid var(--line); }
  .ls-principles > div:last-child { border-bottom: 0; }
  .ls-method__grid { padding: 16px 14px; }
  .ls-agencies { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
  .ls-agency { min-height: 104px; padding: 11px 10px; }
  .ls-agency__ico { width: 38px; height: 38px; font-size: 22px; }
  .ls-agency__ico :deep(svg), .ls-agency__ico .iconify { width: 22px; height: 22px; }
  .ls-recent__list { grid-template-columns: minmax(0, 1fr); }
  .ls-close { padding: 34px 0; }
  .ls-close__actions { width: 100%; }
  .ls-close__btn { width: 100%; }
}
</style>
