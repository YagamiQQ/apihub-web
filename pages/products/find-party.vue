<script setup lang="ts">
useHead({
  title: 'Контрагенты одним запросом — APIHub',
  meta: [
    {
      name: 'description',
      content: 'Проверка контрагентов по ИНН, ОГРН или названию: реквизиты, руководитель, адрес, статус и численность из ЕГРЮЛ/ЕГРИП. Демо API без регистрации.',
    },
  ],
})

type CardStatus = 'idle' | 'loading' | 'success' | 'notFound' | 'error'

interface CompanyCard {
  name: string
  status: string
  inn: string
  kpp: string
  ogrn: string
  manager: string
  managerPost: string
  address: string
  employees: number | null
  okved: string
  aliases?: string[]
}

const IDLE_NOTE = 'Демо-пример: так выглядит карточка компании. Введите ИНН или название, чтобы проверить свою.'

/**
 * Курируемые демо-фикстуры. Используются только как фолбэк, когда API
 * отвечает пусто/404 или недоступен. Всегда показываются с бейджем «демо-пример».
 */
const DEMO_COMPANIES: CompanyCard[] = [
  {
    name: 'ПАО «Сбербанк России»',
    status: 'ACTIVE',
    inn: '7707083893',
    kpp: '773601001',
    ogrn: '1027700132195',
    manager: 'Греф Герман Оскарович',
    managerPost: 'Президент, Председатель Правления',
    address: '117997, г Москва, ул Вавилова, д 19',
    employees: 286700,
    okved: '64.19 — Денежное посредничество прочее',
    aliases: ['сбербанк', 'сбер', 'сбербанк россии'],
  },
  {
    name: 'ООО «Яндекс»',
    status: 'ACTIVE',
    inn: '7736207543',
    kpp: '773601001',
    ogrn: '1027739244741',
    manager: '',
    managerPost: '',
    address: '119021, г Москва, ул Льва Толстого, д 16',
    employees: null,
    okved: '62.01 — Разработка компьютерного программного обеспечения',
    aliases: ['яндекс', 'yandex'],
  },
]

const examples = [
  { label: 'Сбербанк', value: 'Сбербанк' },
  { label: '7707083893', value: '7707083893' },
  { label: 'Яндекс', value: 'Яндекс' },
]

const features = [
  {
    title: 'Реквизиты',
    desc: 'ИНН, КПП, ОГРН, юридический адрес, дата регистрации и статус компании.',
  },
  {
    title: 'Руководитель и учредители',
    desc: 'ФИО и должность руководителя, данные по учредителям и связанным лицам.',
  },
  {
    title: 'Деятельность и численность',
    desc: 'Основной и дополнительные ОКВЭД, среднесписочная численность сотрудников.',
  },
  {
    title: 'Финансы и риски',
    desc: 'Бухгалтерская отчётность, налоги, реестр МСП, банкротство и аффилированность.',
  },
]

const apiFields = [
  { name: 'value', type: 'string', desc: 'Краткое название компании или ИП.' },
  { name: 'data.inn', type: 'string', desc: 'ИНН — 10 или 12 цифр.' },
  { name: 'data.kpp', type: 'string', desc: 'КПП компании.' },
  { name: 'data.ogrn', type: 'string', desc: 'ОГРН или ОГРНИП.' },
  { name: 'data.state.status', type: 'string', desc: 'ACTIVE — действующая, LIQUIDATED — ликвидирована.' },
  { name: 'data.management', type: 'string', desc: 'ФИО руководителя; для ИП — ФИО предпринимателя.' },
  { name: 'data.address', type: 'string', desc: 'Юридический адрес компании.' },
  { name: 'data.employees.count', type: 'integer', desc: 'Среднесписочная численность сотрудников.' },
  { name: 'data.okveds', type: 'array', desc: 'Коды ОКВЭД; основной отмечен флагом main.' },
]

const query = ref('')
const inputRef = ref<HTMLInputElement | null>(null)
const card = ref<CompanyCard | null>(DEMO_COMPANIES[0] ?? null)
const status = ref<CardStatus>('idle')
const isDemo = ref(true)
const fallbackNote = ref(IDLE_NOTE)
const errorMsg = ref('')
const lastQuery = ref('')
const responseMs = ref<number | null>(null)

const suggestions = ref<CompanyCard[]>([])
const suggestLoading = ref(false)
const suggestOpen = ref(false)
const suggestFallback = ref(false)
const activeIdx = ref(-1)
const inputFocused = ref(false)

let debounceTimer: ReturnType<typeof setTimeout> | null = null
let blurTimer: ReturnType<typeof setTimeout> | null = null
let suggestController: AbortController | null = null
let cardController: AbortController | null = null

class NotFoundError extends Error {}

const statusInfo = computed(() => {
  const value = card.value?.status ?? ''
  if (value === 'ACTIVE') return { text: 'Действующая', tone: 'ok' }
  if (value === 'LIQUIDATED') return { text: 'Ликвидирована', tone: 'bad' }
  if (value === 'LIQUIDATING') return { text: 'В процессе ликвидации', tone: 'bad' }
  return { text: 'Статус не указан', tone: 'neutral' }
})

const activeOptionId = computed(() =>
  suggestOpen.value && activeIdx.value >= 0 && suggestions.value.length
    ? `fp-opt-${activeIdx.value}`
    : undefined,
)

const suggestStatus = computed(() => {
  if (suggestLoading.value) return 'Идёт поиск подсказок'
  if (!suggestOpen.value) return ''
  if (!suggestions.value.length) return 'Ничего не найдено'
  return `Найдено: ${suggestions.value.length}`
})

function statusText(value: string): string {
  if (value === 'ACTIVE') return 'действующая'
  if (value === 'LIQUIDATED') return 'ликвидирована'
  return 'статус не указан'
}

function formatEmployees(value: number | null): string {
  return value === null ? '—' : value.toLocaleString('ru-RU')
}

/** Ссылка на проверку контрагента; для демо-карточки открывает демо-профиль. */
function checkUrl(company: CompanyCard): string {
  const base = `/products/party-check?inn=${encodeURIComponent(company.inn)}`
  return isDemo.value ? `${base}&demo=clean` : base
}

function isRegistryId(value: string): boolean {
  return /^\d{10}$|^\d{12}$|^\d{13}$|^\d{15}$/.test(value)
}

function pickString(...values: any[]): string {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value.trim()
    if (typeof value === 'number') return String(value)
  }
  return ''
}

/** Приводит ответ find-party/suggest-party (включая вложенный data) к плоской карточке. */
function normalizeCompany(raw: any): CompanyCard | null {
  const payload = raw ?? {}
  const data = payload?.data ?? {}
  const name = pickString(
    data?.name?.short_with_opf,
    data?.name?.full_with_opf,
    data?.name?.short,
    data?.name?.full,
    typeof data?.name === 'string' ? data.name : '',
    payload?.value,
  )
  const fio = typeof data?.fio === 'string'
    ? pickString(data.fio)
    : data?.fio && typeof data.fio === 'object'
      ? pickString([data.fio.surname, data.fio.name, data.fio.patronymic].filter(Boolean).join(' '))
      : ''
  const manager = typeof data?.management === 'string'
    ? pickString(data.management)
    : pickString(data?.management?.name)
  const managerPost = data?.management && typeof data.management === 'object'
    ? pickString(data.management.post)
    : ''
  const address = typeof data?.address === 'string'
    ? pickString(data.address)
    : pickString(data?.address?.value)
  const mainOkved = Array.isArray(data?.okveds)
    ? data.okveds.find((item: any) => item?.main) ?? data.okveds[0]
    : null
  const okved = mainOkved
    ? [pickString(mainOkved.code), pickString(mainOkved.name)].filter(Boolean).join(' — ')
    : pickString(data?.okved)
  const employeesRaw = data?.employees?.count ?? data?.employee_count
  const employeesText = pickString(employeesRaw)
  const employeesNumber = Number(employeesText)
  const employees = employeesText && Number.isFinite(employeesNumber) ? employeesNumber : null

  if (!name && !pickString(data?.inn, data?.ogrn)) return null

  return {
    name: name || 'Без названия',
    status: pickString(data?.state?.status, data?.status),
    inn: pickString(data?.inn),
    kpp: pickString(data?.kpp),
    ogrn: pickString(data?.ogrn),
    manager: manager || fio,
    managerPost,
    address,
    employees,
    okved,
  }
}

function findDemoMatches(value: string): CompanyCard[] {
  const needle = value.trim().toLowerCase()
  if (!needle) return DEMO_COMPANIES
  if (isRegistryId(needle)) {
    return DEMO_COMPANIES.filter(company => company.inn === needle || company.ogrn === needle)
  }
  const words = needle.split(/\s+/).filter(Boolean)
  return DEMO_COMPANIES.filter(company => {
    const haystack = [company.name, company.inn, company.ogrn, ...(company.aliases ?? [])]
      .join(' ')
      .toLowerCase()
    return haystack.includes(needle) || words.every(word => haystack.includes(word))
  })
}

function findDemoCompany(value: string): CompanyCard | null {
  return findDemoMatches(value)[0] ?? null
}

async function getJson(url: string, signal: AbortSignal): Promise<any> {
  const response = await fetch(url, {
    signal,
    headers: { Accept: 'application/json' },
  })
  if (response.status === 404) throw new NotFoundError('not_found')
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.json()
}

async function requestCard(id: string, signal: AbortSignal): Promise<any> {
  const json = await getJson(`/api/v1/find-party/${encodeURIComponent(id)}`, signal)
  if (json?.success === false || !json?.data) throw new NotFoundError('empty')
  return json.data
}

async function requestSuggestions(value: string, signal: AbortSignal): Promise<any[]> {
  const params = new URLSearchParams({ q: value, limit: '5' })
  const json = await getJson(`/api/v1/suggest/party?${params.toString()}`, signal)
  return Array.isArray(json?.data) ? json.data : []
}

function showDemo(company: CompanyCard, note: string) {
  card.value = { ...company }
  status.value = 'success'
  isDemo.value = true
  fallbackNote.value = note
  responseMs.value = null
}

function clearQuery() {
  if (debounceTimer) {
    clearTimeout(debounceTimer)
    debounceTimer = null
  }
  suggestController?.abort()
  suggestController = null
  cardController?.abort()
  cardController = null
  suggestLoading.value = false
  suggestOpen.value = false
  suggestFallback.value = false
  suggestions.value = []
  activeIdx.value = -1
  query.value = ''
  card.value = DEMO_COMPANIES[0] ?? null
  status.value = 'idle'
  isDemo.value = true
  fallbackNote.value = IDLE_NOTE
  errorMsg.value = ''
  lastQuery.value = ''
  responseMs.value = null
  inputRef.value?.focus()
}

function onQueryInput(event: Event) {
  const target = event.target as HTMLInputElement | null
  if (target) query.value = target.value

  if (debounceTimer) {
    clearTimeout(debounceTimer)
    debounceTimer = null
  }
  suggestController?.abort()
  suggestController = null
  suggestLoading.value = false
  suggestions.value = []
  suggestOpen.value = false
  suggestFallback.value = false
  activeIdx.value = -1

  const value = query.value.trim()
  if (value.length < 2) return
  debounceTimer = setTimeout(() => {
    debounceTimer = null
    void loadSuggestions(value)
  }, 200)
}

async function loadSuggestions(value: string) {
  const controller = new AbortController()
  suggestController = controller
  suggestLoading.value = true
  try {
    const list = await requestSuggestions(value, controller.signal)
    if (controller.signal.aborted) return
    const mapped = list
      .map(item => normalizeCompany(item))
      .filter((item): item is CompanyCard => item !== null)
    if (mapped.length) {
      suggestions.value = mapped
      suggestFallback.value = false
    } else {
      const fallback = findDemoMatches(value)
      suggestions.value = fallback
      suggestFallback.value = fallback.length > 0
    }
    activeIdx.value = suggestions.value.length ? 0 : -1
    suggestOpen.value = inputFocused.value
  } catch {
    if (controller.signal.aborted) return
    const fallback = findDemoMatches(value)
    suggestions.value = fallback
    suggestFallback.value = fallback.length > 0
    activeIdx.value = fallback.length ? 0 : -1
    suggestOpen.value = inputFocused.value
  } finally {
    if (suggestController === controller) {
      suggestLoading.value = false
      suggestController = null
    }
  }
}

function onInputFocus() {
  inputFocused.value = true
  if (suggestions.value.length && !suggestLoading.value) suggestOpen.value = true
}

function onInputBlur() {
  inputFocused.value = false
  if (blurTimer) clearTimeout(blurTimer)
  blurTimer = setTimeout(() => {
    blurTimer = null
    if (!inputFocused.value) suggestOpen.value = false
  }, 120)
}

function selectSuggestion(company: CompanyCard) {
  suggestions.value = []
  suggestOpen.value = false
  suggestFallback.value = false
  query.value = company.name
  void runSearch(company.inn || company.name)
  nextTick(() => inputRef.value?.focus())
}

function onInputKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    if (suggestOpen.value) {
      suggestOpen.value = false
      suggestions.value = []
      event.preventDefault()
    }
    return
  }
  if (!suggestions.value.length || !suggestOpen.value) return

  if (event.key === 'ArrowDown') {
    event.preventDefault()
    activeIdx.value = (activeIdx.value + 1) % suggestions.value.length
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    activeIdx.value = (activeIdx.value - 1 + suggestions.value.length) % suggestions.value.length
  } else if (event.key === 'Home') {
    event.preventDefault()
    activeIdx.value = 0
  } else if (event.key === 'End') {
    event.preventDefault()
    activeIdx.value = suggestions.value.length - 1
  } else if (event.key === 'Enter') {
    const selected = suggestions.value[activeIdx.value]
    if (selected) {
      event.preventDefault()
      selectSuggestion(selected)
    }
  }
}

async function runSearch(raw: string) {
  const value = raw.trim()
  if (value.length < 2) {
    inputRef.value?.focus()
    return
  }

  if (debounceTimer) {
    clearTimeout(debounceTimer)
    debounceTimer = null
  }
  suggestController?.abort()
  suggestController = null
  suggestLoading.value = false
  suggestOpen.value = false
  suggestions.value = []
  suggestFallback.value = false

  cardController?.abort()
  const controller = new AbortController()
  cardController = controller
  const started = performance.now()

  lastQuery.value = value
  status.value = 'loading'
  isDemo.value = false
  fallbackNote.value = ''
  errorMsg.value = ''
  responseMs.value = null

  try {
    let payload: any = null

    if (isRegistryId(value)) {
      payload = await requestCard(value, controller.signal)
    } else {
      const list = await requestSuggestions(value, controller.signal)
      const suggestion = list.length ? normalizeCompany(list[0]) : null
      const inn = suggestion?.inn ?? ''
      if (inn) {
        try {
          payload = await requestCard(inn, controller.signal)
        } catch (error) {
          if (!(error instanceof NotFoundError)) throw error
          payload = null
        }
      }
      if (!payload && list.length) payload = list[0]
    }

    if (controller.signal.aborted) return

    if (payload) {
      const normalized = normalizeCompany(payload)
      if (normalized) {
        card.value = normalized
        status.value = 'success'
        isDemo.value = false
        responseMs.value = Math.max(1, Math.round(performance.now() - started))
        return
      }
    }

    const fixture = findDemoCompany(value)
    if (fixture) {
      showDemo(fixture, 'API не вернул карточку — показан демо-пример.')
      return
    }

    card.value = null
    status.value = 'notFound'
  } catch (error) {
    if (controller.signal.aborted) return

    if (error instanceof NotFoundError) {
      const fixture = findDemoCompany(value)
      if (fixture) {
        showDemo(fixture, 'Компания не найдена в API — показан демо-пример.')
        return
      }
      card.value = null
      status.value = 'notFound'
      return
    }

    const fixture = findDemoCompany(value)
    if (fixture) {
      showDemo(fixture, 'API недоступен — показан демо-пример.')
      return
    }

    card.value = null
    status.value = 'error'
    errorMsg.value = 'Не удалось получить ответ API. Проверьте подключение и повторите запрос.'
  } finally {
    if (cardController === controller) cardController = null
  }
}

function submitSearch() {
  if (status.value === 'loading') return
  void runSearch(query.value)
}

function applyExample(value: string) {
  query.value = value
  void runSearch(value)
  nextTick(() => inputRef.value?.focus())
}

function retry() {
  if (!lastQuery.value) return
  void runSearch(lastQuery.value)
}

onBeforeUnmount(() => {
  if (debounceTimer) clearTimeout(debounceTimer)
  if (blurTimer) clearTimeout(blurTimer)
  suggestController?.abort()
  cardController?.abort()
})
</script>

<template>
  <section class="fp">
    <div class="container">
      <header class="fp-hero">
        <h1 class="fp-hero__title">Контрагенты одним запросом</h1>
        <p class="fp-hero__lead">
          ИНН, ОГРН или название — и карточка компании из реестра: реквизиты,
          руководитель, адрес, статус и численность.
        </p>
      </header>

      <div class="fp-demo">
        <div class="fp-panel">
          <form class="fp-form" role="search" @submit.prevent="submitSearch">
            <div class="fp-field">
              <label class="fp-label" for="fp-query">ИНН, ОГРН или название</label>
              <div class="fp-field__row">
                <div class="fp-input-wrap">
                  <svg class="fp-input__icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <circle cx="11" cy="11" r="8" />
                    <path d="m21 21-4.35-4.35" />
                  </svg>
                  <input
                    id="fp-query"
                    ref="inputRef"
                    v-model="query"
                    class="fp-input"
                    type="text"
                    placeholder="Например, 7707083893 или Сбербанк"
                    autocomplete="off"
                    spellcheck="false"
                    role="combobox"
                    aria-autocomplete="list"
                    aria-controls="fp-suggest"
                    :aria-expanded="suggestOpen"
                    :aria-activedescendant="activeOptionId"
                    @input="onQueryInput"
                    @keydown="onInputKeydown"
                    @focus="onInputFocus"
                    @blur="onInputBlur"
                  />
                  <span v-if="suggestLoading" class="fp-spinner fp-spinner--small" aria-hidden="true"></span>
                  <button v-else-if="query" type="button" class="fp-clear" aria-label="Очистить запрос" @click="clearQuery">
                    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
                      <path d="M6 6l12 12M18 6L6 18" />
                    </svg>
                  </button>
                </div>
                <button type="submit" class="fp-btn fp-btn--primary fp-btn--search" :disabled="status === 'loading'">
                  Найти
                </button>
              </div>

              <div v-if="suggestOpen" class="fp-suggest">
                <ul v-if="suggestions.length" id="fp-suggest" class="fp-suggest__list" role="listbox" aria-label="Подсказки компаний">
                  <li
                    v-for="(item, index) in suggestions"
                    :id="`fp-opt-${index}`"
                    :key="`${item.inn}-${index}`"
                    class="fp-suggest__item"
                    role="option"
                    :aria-selected="activeIdx === index"
                    @mousedown.prevent
                    @mouseenter="activeIdx = index"
                    @click="selectSuggestion(item)"
                  >
                    <span class="fp-suggest__name">{{ item.name }}</span>
                    <span class="fp-suggest__meta">
                      {{ item.inn ? `ИНН ${item.inn}` : 'ИНН не указан' }}
                      <template v-if="item.status"> · {{ statusText(item.status) }}</template>
                    </span>
                    <span v-if="suggestFallback" class="fp-badge fp-badge--demo">демо-пример</span>
                  </li>
                </ul>
                <p v-else id="fp-suggest" class="fp-suggest__empty">Ничего не найдено. Проверьте ИНН или название.</p>
                <p v-if="suggestFallback" class="fp-suggest__note">
                  Показаны демо-примеры — API не вернул данные.
                </p>
              </div>
            </div>
          </form>

          <p class="fp-hint">
            10–12 цифр ИНН или 13–15 цифр ОГРН, либо название от 2 символов.
          </p>

          <p class="fp-examples">
            <span>Попробуйте:</span>
            <button
              v-for="example in examples"
              :key="example.value"
              type="button"
              class="fp-example"
              @click="applyExample(example.value)"
            >
              {{ example.label }}
            </button>
          </p>

          <div class="fp-panel__foot">
            <span>JSON</span>
            <span>Без ключа в демо</span>
            <span>10 000 запросов в день</span>
          </div>
        </div>

        <article class="fp-card" :aria-busy="status === 'loading'" aria-live="polite">
          <div v-if="status === 'loading'" class="fp-card__state fp-card__state--loading">
            <span class="fp-spinner" aria-hidden="true"></span>
            <h2 class="fp-card__state-title">Проверяем компанию</h2>
            <p class="fp-card__state-text">
              Запрашиваем карточку по ИНН. Обычно это занимает меньше секунды.
            </p>
          </div>

          <div v-else-if="status === 'error'" class="fp-card__state fp-card__state--error">
            <span class="fp-card__state-icon" aria-hidden="true">!</span>
            <h2 class="fp-card__state-title">Не удалось получить ответ</h2>
            <p class="fp-card__state-text">{{ errorMsg }}</p>
            <button type="button" class="fp-btn fp-btn--secondary" @click="retry">Повторить</button>
          </div>

          <div v-else-if="status === 'notFound'" class="fp-card__state">
            <span class="fp-card__state-icon" aria-hidden="true">?</span>
            <h2 class="fp-card__state-title">Компания не найдена</h2>
            <p class="fp-card__state-text">
              Проверьте ИНН, ОГРН или название. В демо можно посмотреть пример карточки.
            </p>
            <button type="button" class="fp-btn fp-btn--secondary" @click="applyExample('7707083893')">
              Показать демо-пример
            </button>
          </div>

          <template v-else-if="card">
            <div class="fp-card__head">
              <div class="fp-card__badges">
                <span v-if="isDemo" class="fp-badge fp-badge--demo">демо-пример</span>
                <span v-else class="fp-badge fp-badge--api">ответ API</span>
              </div>
              <span class="fp-card__source">
                {{ isDemo ? 'курируемый пример' : (responseMs ? `ответ API · ${responseMs} мс` : 'ответ API') }}
              </span>
            </div>

            <h2 class="fp-card__name" :title="card.name">{{ card.name }}</h2>

            <p class="fp-card__status" :class="`fp-card__status--${statusInfo.tone}`">
              <span class="fp-card__dot" aria-hidden="true"></span>
              {{ statusInfo.text }}
            </p>

            <div class="fp-card__body" tabindex="0" role="group" aria-label="Реквизиты компании">
              <dl class="fp-card__grid">
                <div class="fp-card__row">
                  <dt>ИНН</dt>
                  <dd>{{ card.inn || '—' }}</dd>
                </div>
                <div class="fp-card__row">
                  <dt>КПП</dt>
                  <dd>{{ card.kpp || '—' }}</dd>
                </div>
                <div class="fp-card__row">
                  <dt>ОГРН</dt>
                  <dd>{{ card.ogrn || '—' }}</dd>
                </div>
                <div class="fp-card__row">
                  <dt>Численность</dt>
                  <dd>{{ formatEmployees(card.employees) }}<template v-if="card.employees !== null"> чел.</template></dd>
                </div>
                <div class="fp-card__row fp-card__row--wide">
                  <dt>Руководитель</dt>
                  <dd>
                    {{ card.manager || '—' }}<template v-if="card.managerPost">, {{ card.managerPost }}</template>
                  </dd>
                </div>
                <div class="fp-card__row fp-card__row--wide">
                  <dt>Адрес</dt>
                  <dd :title="card.address">{{ card.address || '—' }}</dd>
                </div>
                <div class="fp-card__row fp-card__row--wide">
                  <dt>ОКВЭД</dt>
                  <dd>{{ card.okved || '—' }}</dd>
                </div>
              </dl>
            </div>

            <NuxtLink v-if="card.inn" :to="checkUrl(card)" class="fp-card__check">
              Проверить контрагента по ИНН
              <span aria-hidden="true">→</span>
            </NuxtLink>

            <div v-if="fallbackNote" class="fp-card__foot">{{ fallbackNote }}</div>
          </template>
        </article>
      </div>

      <p class="fp-sr-only" role="status" aria-live="polite">{{ suggestStatus }}</p>

      <div class="fp-content">
        <section class="fp-section" aria-labelledby="fp-features-title">
          <div class="fp-section__head">
            <h2 id="fp-features-title">Что входит в продукт</h2>
            <p>Один запрос по ИНН, ОГРН или названию возвращает данные для договора, KYC и проверки контрагента.</p>
          </div>
          <ul class="fp-features">
            <li v-for="feature in features" :key="feature.title" class="fp-feature">
              <h3>{{ feature.title }}</h3>
              <p>{{ feature.desc }}</p>
            </li>
          </ul>
        </section>

        <section class="fp-section" aria-labelledby="fp-code-title">
          <div class="fp-section__head">
            <h2 id="fp-code-title">Ответ в JSON</h2>
            <p>HTTP и JSON, без SDK. Запрос можно отправить curl, fetch или любым HTTP-клиентом.</p>
          </div>
          <div class="fp-code">
            <div class="fp-code__bar">
              <span>GET /v1/find-party/7707083893</span>
              <span class="fp-badge fp-badge--demo">демо-пример</span>
            </div>
            <pre class="fp-code__pre" tabindex="0" role="region" aria-label="Пример ответа API для компании по ИНН"><code>{
  "success": true,
  "data": {
    "value": "ПАО «Сбербанк России»",
    "data": {
      "inn": "7707083893",
      "kpp": "773601001",
      "ogrn": "1027700132195",
      "name": { "short_with_opf": "ПАО «Сбербанк России»" },
      "state": { "status": "ACTIVE" },
      "management": "Греф Герман Оскарович",
      "address": "117997, г Москва, ул Вавилова, д 19",
      "employees": { "count": 286700 }
    }
  }
}</code></pre>
          </div>
        </section>

        <section class="fp-section" aria-labelledby="fp-fields-title">
          <div class="fp-section__head">
            <h2 id="fp-fields-title">Поля ответа</h2>
            <p>Карточка собирается из одного объекта. Пустые поля не подменяются вымышленными значениями.</p>
          </div>
          <div class="fp-table-wrap">
            <table class="fp-table">
              <thead>
                <tr>
                  <th scope="col">Поле</th>
                  <th scope="col">Тип</th>
                  <th scope="col">Описание</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="field in apiFields" :key="field.name">
                  <td><code>{{ field.name }}</code></td>
                  <td>{{ field.type }}</td>
                  <td>{{ field.desc }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section class="fp-section" aria-labelledby="fp-links-title">
          <div class="fp-section__head">
            <h2 id="fp-links-title">Документация и тарифы</h2>
            <p>Полное описание полей, коды ошибок и лимиты запросов по тарифам.</p>
          </div>
          <ul class="fp-link-list">
            <li><NuxtLink to="/docs/find-party">Компания по ИНН — документация</NuxtLink></li>
            <li><NuxtLink to="/docs/suggest-party">Подсказки по компаниям</NuxtLink></li>
            <li><NuxtLink to="/pricing">Тарифы и лимиты</NuxtLink></li>
          </ul>
        </section>

        <section class="fp-cta" aria-labelledby="fp-cta-title">
          <div>
            <h2 id="fp-cta-title">Проверяйте контрагентов до сделки</h2>
            <p>10 000 запросов в день бесплатно. Ключ выдаётся после подтверждения почты.</p>
          </div>
          <div class="fp-cta__actions">
            <NuxtLink to="/signup" class="fp-btn fp-btn--primary">Получить ключ</NuxtLink>
            <NuxtLink to="/docs/find-party" class="fp-btn fp-btn--secondary">Документация</NuxtLink>
          </div>
        </section>
      </div>
    </div>
  </section>
</template>

<style scoped>
.fp {
  padding: 28px 0 64px;
}

.fp-hero {
  max-width: 780px;
  margin: 0 auto 28px;
  text-align: center;
}

.fp-hero__title {
  font-size: clamp(2.1rem, 4vw, 3.1rem);
  line-height: 1.08;
  letter-spacing: -0.03em;
  font-weight: 800;
  color: var(--text);
  text-wrap: balance;
}

.fp-hero__lead {
  margin-top: 10px;
  font-size: 17px;
  line-height: 1.55;
  color: var(--text-soft);
  text-wrap: balance;
}

/* ═══════════════ Демо ═══════════════ */
.fp-demo {
  display: grid;
  grid-template-columns: minmax(0, 0.92fr) minmax(0, 1.08fr);
  gap: 20px;
  align-items: start;
}

.fp-panel {
  position: relative;
  min-width: 0;
  padding: 22px;
  background: var(--bg);
  border: 1px solid var(--line);
  border-radius: 16px;
}

.fp-form {
  min-width: 0;
}

.fp-field {
  position: relative;
  min-width: 0;
}

.fp-label {
  display: block;
  margin-bottom: 7px;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--text-mute);
}

.fp-field__row {
  display: flex;
  gap: 10px;
  min-width: 0;
}

.fp-input-wrap {
  position: relative;
  flex: 1;
  min-width: 0;
}

.fp-input__icon {
  position: absolute;
  top: 50%;
  left: 14px;
  color: var(--text-mute);
  transform: translateY(-50%);
  pointer-events: none;
}

.fp-input {
  width: 100%;
  height: 50px;
  padding: 0 44px 0 42px;
  font-family: inherit;
  font-size: 16px;
  font-weight: 500;
  color: var(--text);
  background: var(--bg);
  border: 1px solid var(--line-strong);
  border-radius: 10px;
  outline: none;
  transition: border-color var(--dur-fast) ease;
}

.fp-input::placeholder {
  color: var(--text-mute);
}

.fp-input:focus {
  border-color: var(--brand);
  outline: 2px solid var(--brand);
  outline-offset: 1px;
}

.fp-clear {
  position: absolute;
  top: 50%;
  right: 9px;
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  padding: 0;
  color: var(--text-soft);
  background: var(--bg-muted);
  border: 0;
  border-radius: 50%;
  cursor: pointer;
  transform: translateY(-50%);
  transition: background var(--dur-fast) ease;
}

.fp-clear:hover {
  background: var(--brand-soft);
  color: var(--brand-hover);
}

.fp-spinner {
  display: inline-block;
  width: 22px;
  height: 22px;
  border: 2px solid var(--line);
  border-top-color: var(--brand);
  border-radius: 50%;
  animation: fp-spin 0.7s linear infinite;
}

.fp-spinner--small {
  position: absolute;
  top: 50%;
  right: 15px;
  width: 17px;
  height: 17px;
  transform: translateY(-50%);
}

.fp-hint {
  margin-top: 8px;
  font-size: 13px;
  line-height: 1.45;
  color: var(--text-mute);
}

.fp-examples {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 6px;
  margin-top: 12px;
  font-size: 13px;
  color: var(--text-mute);
}

.fp-example {
  min-height: 28px;
  padding: 2px 8px;
  font-family: inherit;
  font-size: 13px;
  font-weight: 700;
  color: var(--brand);
  background: transparent;
  border: 1px solid transparent;
  border-radius: 7px;
  cursor: pointer;
  transition: background var(--dur-fast) ease, border-color var(--dur-fast) ease;
}

.fp-example:hover {
  background: var(--brand-bg);
  border-color: var(--brand-soft);
}

.fp-panel__foot {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 14px;
  margin-top: 16px;
  padding-top: 13px;
  border-top: 1px solid var(--line);
  font-size: 12px;
  color: var(--text-mute);
}

/* ═══════════════ Подсказки ═══════════════ */
.fp-suggest {
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  left: 0;
  z-index: 30;
  max-height: 300px;
  overflow-y: auto;
  padding: 6px;
  background: var(--bg);
  border: 1px solid var(--line-strong);
  border-radius: 12px;
}

.fp-suggest__list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.fp-suggest__item {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 2px 10px;
  min-height: 48px;
  padding: 9px 11px;
  border-radius: 8px;
  cursor: pointer;
}

.fp-suggest__item[aria-selected="true"] {
  background: var(--brand-bg);
}

.fp-suggest__name {
  overflow-wrap: anywhere;
  font-size: 14px;
  font-weight: 700;
  line-height: 1.35;
  color: var(--text);
}

.fp-suggest__meta {
  grid-column: 1;
  overflow-wrap: anywhere;
  font-size: 12px;
  line-height: 1.4;
  color: var(--text-mute);
}

.fp-suggest__item .fp-badge {
  grid-row: 1 / span 2;
  grid-column: 2;
  align-self: center;
}

.fp-suggest__empty,
.fp-suggest__note {
  padding: 9px 11px;
  font-size: 13px;
  line-height: 1.45;
  color: var(--text-soft);
}

.fp-suggest__note {
  border-top: 1px solid var(--line);
  color: var(--text-mute);
}

/* ═══════════════ Карточка ═══════════════ */
.fp-card {
  display: flex;
  flex-direction: column;
  min-width: 0;
  height: 400px;
  overflow: hidden;
  background: var(--bg);
  border: 1px solid var(--line);
  border-radius: 16px;
}

.fp-card__head {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 16px 20px 0;
}

.fp-card__badges {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.fp-card__source {
  font-size: 11px;
  line-height: 1.3;
  color: var(--text-mute);
  text-align: right;
}

.fp-card__name {
  flex: none;
  margin: 10px 20px 0;
  overflow-wrap: anywhere;
  font-size: 23px;
  font-weight: 800;
  line-height: 1.2;
  letter-spacing: -0.02em;
  color: var(--text);
}

.fp-card__status {
  display: flex;
  flex: none;
  align-items: center;
  gap: 7px;
  margin: 7px 20px 0;
  font-size: 13.5px;
  font-weight: 700;
  line-height: 1.35;
}

.fp-card__dot {
  flex: none;
  width: 8px;
  height: 8px;
  background: currentColor;
  border-radius: 50%;
}

.fp-card__status--ok {
  color: var(--ok);
}

.fp-card__status--bad {
  color: var(--bad);
}

.fp-card__status--neutral {
  color: var(--text-mute);
}

.fp-card__body {
  flex: 1;
  min-height: 0;
  margin: 14px 20px 0;
  padding: 14px 0 0;
  overflow-y: auto;
  border-top: 1px solid var(--line);
}

.fp-card__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px 18px;
  align-content: start;
  margin: 0;
  padding: 0;
}

.fp-card__row {
  min-width: 0;
}

.fp-card__row--wide {
  grid-column: 1 / -1;
}

.fp-card__row dt {
  margin-bottom: 2px;
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--text-mute);
}

.fp-card__row dd {
  margin: 0;
  overflow-wrap: anywhere;
  font-size: 14px;
  font-weight: 600;
  line-height: 1.4;
  color: var(--text);
}

.fp-card__foot {
  flex: none;
  padding: 10px 20px;
  overflow-wrap: anywhere;
  background: var(--bg-subtle);
  border-top: 1px solid var(--line);
  font-size: 12px;
  line-height: 1.45;
  color: var(--text-soft);
}

.fp-card__check {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin: 12px 20px 14px;
  padding: 9px 12px;
  font-size: 13.5px;
  font-weight: 700;
  color: var(--brand);
  background: var(--brand-bg);
  border: 1px solid var(--brand-soft);
  border-radius: 9px;
  transition: background var(--dur-fast) ease, border-color var(--dur-fast) ease;
}

.fp-card__check:hover {
  background: var(--brand-soft);
  border-color: var(--brand);
  color: var(--brand-hover);
}

.fp-card__state {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: flex-start;
  justify-content: center;
  gap: 8px;
  padding: 24px;
}

.fp-card__state--loading {
  align-items: center;
  text-align: center;
}

.fp-card__state-icon {
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  font-size: 18px;
  font-weight: 800;
  color: var(--text-soft);
  background: var(--bg-muted);
  border-radius: 12px;
}

.fp-card__state--error .fp-card__state-icon {
  color: var(--bad);
}

.fp-card__state-title {
  font-size: 19px;
  font-weight: 800;
  line-height: 1.25;
  color: var(--text);
}

.fp-card__state-text {
  max-width: 42ch;
  font-size: 14px;
  line-height: 1.5;
  color: var(--text-soft);
}

/* ═══════════════ Кнопки и бейджи ═══════════════ */
.fp-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 46px;
  padding: 0 20px;
  font-family: inherit;
  font-size: 15px;
  font-weight: 700;
  white-space: nowrap;
  text-decoration: none;
  border: 1px solid transparent;
  border-radius: 10px;
  cursor: pointer;
  transition: background var(--dur-fast) ease, border-color var(--dur-fast) ease, color var(--dur-fast) ease;
}

.fp-btn--primary {
  color: var(--bg);
  background: var(--brand);
  border-color: var(--brand-hover);
}

.fp-btn--primary:hover {
  background: var(--brand-hover);
  border-color: var(--brand-hover);
}

.fp-btn--secondary {
  color: var(--text);
  background: var(--bg);
  border-color: var(--line-strong);
}

.fp-btn--secondary:hover {
  color: var(--brand);
  background: var(--bg-subtle);
  border-color: var(--brand);
}

.fp-btn--search {
  flex: none;
  min-width: 92px;
}

.fp-btn:disabled {
  opacity: 0.65;
  cursor: not-allowed;
}

.fp-badge {
  display: inline-flex;
  align-items: center;
  min-height: 22px;
  padding: 2px 8px;
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.03em;
  line-height: 1.2;
  border-radius: 999px;
}

.fp-badge--demo {
  color: var(--text-soft);
  background: var(--bg-muted);
  border: 1px dashed var(--line-strong);
}

.fp-badge--api {
  color: var(--brand-hover);
  background: var(--brand-bg);
  border: 1px solid var(--brand-soft);
}

/* ═══════════════ Нижние секции ═══════════════ */
.fp-content {
  display: grid;
  gap: 44px;
  margin-top: 52px;
}

.fp-section {
  padding: 0;
}

.fp-section__head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 24px;
  margin-bottom: 18px;
}

.fp-section__head h2 {
  font-size: 24px;
  font-weight: 800;
  line-height: 1.2;
  letter-spacing: -0.02em;
  color: var(--text);
}

.fp-section__head p {
  max-width: 54ch;
  font-size: 14px;
  line-height: 1.5;
  color: var(--text-soft);
}

.fp-features {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.fp-feature {
  min-width: 0;
  padding: 18px 20px;
  background: var(--bg-subtle);
  border: 1px solid var(--line);
  border-radius: 14px;
}

.fp-feature h3 {
  margin-bottom: 5px;
  font-size: 15px;
  font-weight: 800;
  line-height: 1.3;
  color: var(--text);
}

.fp-feature p {
  font-size: 14px;
  line-height: 1.5;
  color: var(--text-soft);
}

.fp-code {
  overflow: hidden;
  background: var(--bg-subtle);
  border: 1px solid var(--line);
  border-radius: 14px;
}

.fp-code__bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 16px;
  background: var(--bg-muted);
  border-bottom: 1px solid var(--line);
  font-family: var(--font-mono);
  font-size: 12px;
  color: var(--text-soft);
}

.fp-code__pre {
  max-height: 340px;
  margin: 0;
  padding: 16px;
  overflow: auto;
  font-family: var(--font-mono);
  font-size: 13px;
  line-height: 1.65;
  color: var(--text);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.fp-table-wrap {
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: 14px;
}

.fp-table {
  width: 100%;
  table-layout: fixed;
  border-collapse: collapse;
}

.fp-table th {
  padding: 10px 14px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--text-soft);
  text-align: left;
  background: var(--bg-muted);
}

.fp-table th:nth-child(1) {
  width: 34%;
}

.fp-table th:nth-child(2) {
  width: 74px;
}

.fp-table td {
  padding: 11px 14px;
  overflow-wrap: anywhere;
  font-size: 13.5px;
  line-height: 1.45;
  color: var(--text-soft);
  vertical-align: top;
  border-top: 1px solid var(--line);
}

.fp-table td:first-child code {
  font-size: 12.5px;
  color: var(--brand);
  overflow-wrap: anywhere;
}

.fp-link-list {
  display: flex;
  flex-wrap: wrap;
  gap: 10px 26px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.fp-link-list a {
  display: inline-flex;
  align-items: center;
  min-height: 24px;
  overflow-wrap: anywhere;
  font-size: 14px;
  font-weight: 700;
  color: var(--brand);
  text-decoration: underline;
  text-underline-offset: 3px;
}

.fp-link-list a:hover {
  color: var(--brand-hover);
}

.fp-cta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  padding: 26px 28px;
  background: var(--bg-subtle);
  border: 1px solid var(--line);
  border-radius: 18px;
}

.fp-cta h2 {
  font-size: 24px;
  font-weight: 800;
  line-height: 1.2;
  letter-spacing: -0.02em;
  color: var(--text);
}

.fp-cta p {
  margin-top: 6px;
  font-size: 14px;
  line-height: 1.5;
  color: var(--text-soft);
}

.fp-cta__actions {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  gap: 10px;
}

.fp-sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
  border: 0;
}

.fp a:focus-visible,
.fp button:focus-visible,
.fp input:focus-visible,
.fp-card__body:focus-visible,
.fp-code__pre:focus-visible {
  outline: 2px solid var(--brand);
  outline-offset: 2px;
}

.fp-btn--primary:focus-visible {
  outline-color: var(--text);
}

.fp-card__body:focus-visible,
.fp-code__pre:focus-visible {
  outline-offset: -2px;
}

@keyframes fp-spin {
  to { transform: rotate(360deg); }
}

@media (max-width: 1024px) {
  .fp-demo {
    grid-template-columns: minmax(0, 1fr);
  }

  .fp-card {
    height: 400px;
  }
}

@media (max-width: 700px) {
  .fp {
    padding: 20px 0 48px;
  }

  .fp-hero {
    margin-bottom: 22px;
  }

  .fp-hero__lead {
    font-size: 16px;
  }

  .fp-panel {
    padding: 16px;
  }

  .fp-field__row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 8px;
  }

  .fp-input {
    height: 48px;
  }

  .fp-card {
    height: 380px;
  }

  .fp-card__name,
  .fp-card__status {
    margin-right: 16px;
    margin-left: 16px;
  }

  .fp-card__head {
    padding-right: 16px;
    padding-left: 16px;
  }

  .fp-card__name {
    font-size: 20px;
  }

  .fp-card__body {
    margin-right: 16px;
    margin-left: 16px;
    padding-top: 12px;
  }

  .fp-card__grid {
    gap: 10px 14px;
  }

  .fp-card__foot {
    padding-right: 16px;
    padding-left: 16px;
  }

  .fp-content {
    gap: 34px;
    margin-top: 38px;
  }

  .fp-section__head {
    flex-direction: column;
    align-items: flex-start;
    gap: 6px;
  }

  .fp-section__head h2,
  .fp-cta h2 {
    font-size: 21px;
  }

  .fp-features {
    grid-template-columns: minmax(0, 1fr);
  }

  .fp-table th,
  .fp-table td {
    padding: 9px 10px;
  }

  .fp-table th:nth-child(2) {
    width: 66px;
  }

  .fp-table td {
    font-size: 12.5px;
  }

  .fp-cta {
    flex-direction: column;
    align-items: flex-start;
    padding: 22px 18px;
  }

  .fp-cta__actions {
    width: 100%;
  }

  .fp-cta__actions .fp-btn {
    flex: 1 1 auto;
  }
}

@media (max-width: 420px) {
  .fp-field__row {
    grid-template-columns: minmax(0, 1fr);
  }

  .fp-btn--search {
    width: 100%;
  }
}

@media (prefers-reduced-motion: reduce) {
  .fp-spinner {
    animation: none;
  }

  .fp-input,
  .fp-clear,
  .fp-example,
  .fp-btn {
    transition: none;
  }
}
</style>
