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

const SOURCE_LINKS = [
  { label: 'ЕГРЮЛ / ЕГРИП — ФНС', href: 'https://egrul.nalog.ru/' },
  { label: 'ГИР БО — Росстат / ФНС', href: 'https://bo.nalog.ru/' },
  { label: 'ЕИС закупки', href: 'https://zakupki.gov.ru/' },
  { label: 'Федресурс / ЕФРСБ', href: 'https://fedresurs.ru/' },
  { label: 'ФССП России', href: 'https://fssp.gov.ru/' },
  { label: 'ЕРП / ЕРКНМ — Генпрокуратура', href: 'https://proverki.gov.ru/' },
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
})

onBeforeUnmount(() => {
  if (suggestTimer) clearTimeout(suggestTimer)
  if (blurTimer) clearTimeout(blurTimer)
  suggestController?.abort()
  submitController?.abort()
})
</script>

<template>
  <div class="ls">
    <div class="container">
      <!-- Hero: только компании (ЮЛ), поиск ИНН/ОГРН/название -->
      <section class="ls-hero" aria-labelledby="ls-title">
        <p class="ls-eyebrow">Проверка контрагентов</p>
        <h1 id="ls-title" class="ls-title">Проверка контрагента по ИНН, ОГРН или названию</h1>
        <p class="ls-lead">
          Только компании (ЮЛ): реквизиты ЕГРЮЛ, риски, финансы, суды и проверки —
          с источником и датой у каждого факта. Базовые сведения доступны бесплатно.
        </p>

        <form ref="formRef" class="ls-form" role="search" novalidate @submit.prevent="submit">
          <label class="ls-label" for="ls-query">ИНН, ОГРН или название компании</label>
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
                placeholder="Например, 7017097811, 5077746329876 или «Агро»"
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
              {{ isSubmitting ? 'Ищем…' : 'Проверить' }}
            </button>
          </div>

          <p v-if="fieldError" id="ls-field-error" class="ls-field-error" role="alert">
            <UIcon name="i-lucide-circle-alert" aria-hidden="true" />
            {{ fieldError }}
          </p>
          <p v-else id="ls-hint" class="ls-hint">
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
            {{ example.label }}
          </button>
        </div>
      </section>

      <div class="ls-layout">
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
            <h2 class="ls-idle__title">Что показывает проверка</h2>
            <dl class="ls-idle__grid">
              <div class="ls-idle__item">
                <dt>Реквизиты и статус</dt>
                <dd>ЕГРЮЛ/ЕГРИП, ИНН, ОГРН, КПП, ОКВЭД, адрес, руководитель и учредители.</dd>
              </div>
              <div class="ls-idle__item">
                <dt>Финансы и налоги</dt>
                <dd>Бухгалтерская отчётность по годам, налоги, численность и задолженность.</dd>
              </div>
              <div class="ls-idle__item">
                <dt>Риски и надёжность</dt>
                <dd>Машинные факторы риска с severity, источником и evidence — без ИИ-оценок.</dd>
              </div>
              <div class="ls-idle__item">
                <dt>Суды и реестры</dt>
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

      <section id="methodology" class="ls-info" aria-labelledby="ls-method-title">
        <div class="ls-info__copy">
          <h2 id="ls-method-title" class="ls-info__title">Источники и методология</h2>
          <p class="ls-info__text">
            Сервис использует только официальные реестры и открытые данные. У каждого
            факта в отчёте указаны источник и дата актуальности; недоступный источник
            помечается как «источник недоступен», а «нет данных» не приравнивается к нулю.
            Сервис не является официальной выпиской из ЕГРЮЛ/ЕГРИП.
          </p>
          <p class="ls-info__text">
            Проверяются только компании (ЮЛ). ИИ-аналитика и оценочные пересказы не
            используются: риски строятся по версионируемым правилам с evidence.
          </p>
          <p class="ls-info__links">
            <NuxtLink to="/docs/find-party">Документация API</NuxtLink>
            <NuxtLink to="/faq">Вопросы и ответы</NuxtLink>
            <NuxtLink to="/legal#policy">Политика обработки ПД (152-ФЗ)</NuxtLink>
            <NuxtLink to="/pricing">Тарифы и доступ</NuxtLink>
          </p>
        </div>
        <div class="ls-info__sources">
          <h3 class="ls-info__subtitle">Официальные источники</h3>
          <ul class="ls-sources">
            <li v-for="source in SOURCE_LINKS" :key="source.href">
              <a :href="source.href" target="_blank" rel="noopener noreferrer">
                {{ source.label }}
                <UIcon name="i-lucide-external-link" aria-hidden="true" />
              </a>
            </li>
          </ul>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.ls {
  padding: 36px 0 64px;
}

.ls-hero {
  max-width: 880px;
  margin: 0 auto 32px;
  padding: 0;
  text-align: center;
}

.ls-eyebrow {
  margin: 0 0 10px;
  color: var(--brand);
  font-size: var(--text-xs);
  font-weight: var(--weight-heavy);
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.ls-title {
  margin: 0;
  color: var(--text);
  font-size: clamp(2rem, 4.4vw, 3rem);
  font-weight: var(--weight-heavy);
  line-height: 1.08;
  letter-spacing: -0.03em;
  text-wrap: balance;
}

.ls-lead {
  max-width: 64ch;
  margin: 16px auto 0;
  color: var(--text-soft);
  font-size: var(--text-lg);
  line-height: 1.55;
}

.ls-form {
  margin-top: 28px;
  text-align: left;
}

.ls-label {
  display: block;
  margin-bottom: 8px;
  color: var(--text);
  font-size: var(--text-sm);
  font-weight: var(--weight-bold);
}

.ls-row {
  display: flex;
  align-items: stretch;
  gap: 10px;
}

.ls-field {
  position: relative;
  flex: 1;
  min-width: 0;
}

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
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-lg);
  background: var(--surface);
  color: var(--text);
  font-family: var(--font-sans);
  font-size: var(--text-lg);
  line-height: 1.4;
  transition: border-color var(--dur-fast) ease, box-shadow var(--dur-fast) ease;
}

.ls-input::placeholder {
  color: var(--text-mute);
  opacity: 1;
}

.ls-input:hover {
  border-color: var(--text);
}

.ls-input:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
  border-color: var(--brand);
}

.ls-input[aria-invalid='true'] {
  border-color: var(--bad);
}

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
  border: 2px solid rgba(255, 255, 255, 0.5);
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
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--text-mute);
  cursor: pointer;
  transform: translateY(-50%);
}

.ls-clear:hover {
  background: var(--bg-subtle);
  color: var(--text);
}

.ls-suggest {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  right: 0;
  z-index: 20;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  background: var(--surface);
  box-shadow: var(--shadow-lg);
}

.ls-suggest__list {
  margin: 0;
  padding: 6px;
  list-style: none;
}

.ls-suggest__item {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 10px 12px;
  border-radius: var(--radius-md);
  cursor: pointer;
}

.ls-suggest__item--active,
.ls-suggest__item:hover {
  background: var(--brand-bg);
}

.ls-suggest__name {
  color: var(--text);
  font-size: var(--text-sm);
  font-weight: var(--weight-bold);
  line-height: 1.35;
  overflow-wrap: anywhere;
}

.ls-suggest__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 10px;
  color: var(--text-mute);
  font-size: var(--text-xs);
  line-height: 1.4;
  font-variant-numeric: tabular-nums;
}

.ls-suggest__note {
  margin: 0;
  padding: 14px 16px;
  color: var(--text-soft);
  font-size: var(--text-sm);
  line-height: 1.5;
}

.ls-submit {
  flex: none;
}

.ls-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 48px;
  padding: 0 22px;
  border: 1px solid transparent;
  border-radius: var(--radius-lg);
  font-family: var(--font-sans);
  font-size: var(--text-md);
  font-weight: var(--weight-bold);
  line-height: 1.2;
  white-space: nowrap;
  cursor: pointer;
  transition: background var(--dur-fast) ease, border-color var(--dur-fast) ease,
    color var(--dur-fast) ease;
}

.ls-btn:disabled {
  cursor: wait;
  opacity: 0.72;
}

.ls-btn--primary {
  border-color: var(--brand);
  background: var(--brand);
  color: var(--on-brand);
}

.ls-btn--primary:hover:not(:disabled) {
  border-color: var(--brand-hover);
  background: var(--brand-hover);
}

.ls-btn--secondary {
  border-color: var(--line-strong);
  background: var(--surface);
  color: var(--text);
}

.ls-btn--secondary:hover {
  border-color: var(--brand);
  background: var(--bg-subtle);
  color: var(--brand);
}

.ls-btn--ghost {
  border-color: var(--line);
  background: transparent;
  color: var(--text-soft);
}

.ls-btn--ghost:hover {
  border-color: var(--line-strong);
  background: var(--bg-subtle);
  color: var(--text);
}

.ls-hint,
.ls-field-error {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin: 10px 0 0;
  font-size: var(--text-sm);
  line-height: 1.5;
}

.ls-hint {
  color: var(--text-mute);
}

.ls-field-error {
  color: var(--bad);
  font-weight: var(--weight-semibold);
}

.ls-field-error :deep(svg),
.ls-field-error .iconify {
  flex: none;
  margin-top: 2px;
}

.ls-examples {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 8px;
  margin-top: 18px;
}

.ls-examples__label {
  color: var(--text-mute);
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
}

.ls-example {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  padding: 6px 14px;
  border: 1px solid var(--line);
  border-radius: var(--radius-pill);
  background: var(--bg-subtle);
  color: var(--text-soft);
  font-family: var(--font-sans);
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
  line-height: 1.3;
  cursor: pointer;
  transition: border-color var(--dur-fast) ease, background var(--dur-fast) ease,
    color var(--dur-fast) ease;
}

.ls-example:hover {
  border-color: var(--brand);
  background: var(--brand-bg);
  color: var(--brand);
}

.ls-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 20px;
  align-items: start;
}

.ls-layout:has(.ls-side) {
  grid-template-columns: minmax(0, 1fr) 300px;
}

.ls-result {
  min-width: 0;
}

.ls-state {
  min-width: 0;
}

.ls-loading {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.ls-loading__text {
  margin: 0;
  color: var(--text-soft);
  font-size: var(--text-sm);
  line-height: 1.5;
}

.ls-result :deep(.ds-error__retry) {
  min-height: 44px;
  min-width: 44px;
  padding: 0 16px;
  border-radius: var(--radius-md);
}

.ls-result :deep(.ds-error),
.ls-result :deep(.ds-empty) {
  border-radius: var(--radius-lg);
}

.ls-results__head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px 16px;
  margin-bottom: 12px;
}

.ls-results__title {
  margin: 0;
  color: var(--text);
  font-size: var(--text-xl);
  font-weight: var(--weight-bold);
  line-height: 1.25;
  letter-spacing: -0.01em;
}

.ls-results__count {
  margin: 0;
  color: var(--text-mute);
  font-size: var(--text-sm);
  font-variant-numeric: tabular-nums;
}

.ls-results__list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.ls-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 16px 18px;
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  background: var(--surface);
  transition: border-color var(--dur-fast) ease, box-shadow var(--dur-fast) ease;
}

.ls-card:hover {
  border-color: var(--brand);
  box-shadow: var(--shadow-sm);
}

.ls-card__top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.ls-card__name {
  color: var(--text);
  font-size: var(--text-md);
  font-weight: var(--weight-bold);
  line-height: 1.35;
  overflow-wrap: anywhere;
}

.ls-card__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  color: var(--text-soft);
  font-size: var(--text-sm);
  line-height: 1.45;
  font-variant-numeric: tabular-nums;
}

.ls-card__badges {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.ls-chip {
  display: inline-flex;
  align-items: center;
  min-height: 22px;
  padding: 2px 9px;
  border: 1px solid var(--ok-border);
  border-radius: var(--radius-pill);
  background: var(--ok-bg);
  color: var(--ok);
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
  line-height: 1.4;
}

.ls-chip--muted {
  border-color: var(--line);
  background: var(--bg-muted);
  color: var(--text-soft);
}

.ls-card__go {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--brand);
  font-size: var(--text-sm);
  font-weight: var(--weight-bold);
}

.ls-idle {
  padding: 18px 20px;
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  background: var(--bg-subtle);
}

.ls-idle__title {
  margin: 0 0 12px;
  color: var(--text);
  font-size: var(--text-lg);
  font-weight: var(--weight-bold);
  line-height: 1.3;
}

.ls-idle__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px 20px;
  margin: 0;
}

.ls-idle__item {
  min-width: 0;
}

.ls-idle__item dt {
  color: var(--text);
  font-size: var(--text-sm);
  font-weight: var(--weight-bold);
}

.ls-idle__item dd {
  margin: 2px 0 0;
  color: var(--text-soft);
  font-size: var(--text-sm);
  line-height: 1.5;
}

.ls-side {
  min-width: 0;
}

.ls-recent {
  padding: 16px;
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  background: var(--surface);
}

.ls-recent__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
}

.ls-recent__title {
  margin: 0;
  color: var(--text);
  font-size: var(--text-md);
  font-weight: var(--weight-bold);
  line-height: 1.3;
}

.ls-link-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 0 8px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--brand);
  font-family: var(--font-sans);
  font-size: var(--text-xs);
  font-weight: var(--weight-bold);
  cursor: pointer;
}

.ls-link-btn:hover {
  background: var(--brand-bg);
  color: var(--brand-hover);
}

.ls-recent__list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.ls-recent__link {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-height: 44px;
  padding: 8px 10px;
  border-radius: var(--radius-md);
}

.ls-recent__link:hover {
  background: var(--bg-subtle);
}

.ls-recent__name {
  color: var(--text);
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
  line-height: 1.35;
  overflow-wrap: anywhere;
}

.ls-recent__meta {
  color: var(--text-mute);
  font-size: var(--text-xs);
  line-height: 1.4;
  font-variant-numeric: tabular-nums;
}

.ls-info {
  display: grid;
  grid-template-columns: minmax(0, 1.1fr) minmax(0, 0.9fr);
  gap: 28px;
  margin-top: 36px;
  padding: 24px 0 0;
  border-top: 1px solid var(--line);
}

.ls-info__copy,
.ls-info__sources {
  min-width: 0;
}

.ls-info__title {
  margin: 0 0 10px;
  color: var(--text);
  font-size: var(--text-xl);
  font-weight: var(--weight-bold);
  line-height: 1.25;
  letter-spacing: -0.01em;
}

.ls-info__text {
  margin: 0 0 10px;
  color: var(--text-soft);
  font-size: var(--text-sm);
  line-height: 1.6;
}

.ls-info__links {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 16px;
  margin: 12px 0 0;
}

.ls-info__links a {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  color: var(--brand);
  font-size: var(--text-sm);
  font-weight: var(--weight-bold);
}

.ls-info__links a:hover {
  color: var(--brand-hover);
  text-decoration: underline;
  text-underline-offset: 2px;
}

.ls-info__subtitle {
  margin: 0 0 8px;
  color: var(--text);
  font-size: var(--text-md);
  font-weight: var(--weight-bold);
  line-height: 1.3;
}

.ls-sources {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.ls-sources a {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 36px;
  color: var(--text-soft);
  font-size: var(--text-sm);
  line-height: 1.4;
}

.ls-sources a:hover {
  color: var(--brand);
  text-decoration: underline;
  text-underline-offset: 2px;
}

.ls-sources a .iconify,
.ls-sources a :deep(svg) {
  flex: none;
  width: 14px;
  height: 14px;
  color: var(--text-mute);
}

@keyframes ls-spin {
  to { transform: rotate(360deg); }
}

@media (prefers-reduced-motion: reduce) {
  .ls-spinner,
  .ls-btn__spinner {
    animation: none;
  }
}

@media (max-width: 960px) {
  .ls-layout:has(.ls-side) {
    grid-template-columns: minmax(0, 1fr);
  }

  .ls-side {
    order: 2;
  }

  .ls-info {
    grid-template-columns: minmax(0, 1fr);
    gap: 20px;
  }
}

@media (max-width: 640px) {
  .ls {
    padding: 24px 0 48px;
  }

  .ls-hero {
    margin-bottom: 24px;
  }

  .ls-title {
    font-size: clamp(1.85rem, 8vw, 2.35rem);
  }

  .ls-lead {
    font-size: var(--text-md);
  }

  .ls-row {
    flex-direction: column;
  }

  .ls-submit {
    width: 100%;
  }

  .ls-idle__grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .ls-sources a {
    min-height: 44px;
  }
}
</style>
