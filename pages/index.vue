<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue'

useHead({
  title: 'Проверка контрагентов по ИНН — APIHub',
  meta: [
    {
      name: 'description',
      content:
        'Проверка контрагентов по ИНН и ОГРН: карточка компании из ЕГРЮЛ, руководитель, статус и адрес. JSON API без SDK, 10 000 запросов в день бесплатно.',
    },
  ],
})

const { openSignup } = useAuthModal()
const { accessToken } = useAuth()

// ===================== DEMO =====================
interface DemoCompany {
  name: string
  status: string
  inn: string
  kpp: string
  ogrn: string
  manager: string
  address: string
  employees: string
}

interface DemoFixture extends DemoCompany {
  aliases: string[]
}

interface DemoSuggestion {
  name: string
  inn: string
  meta: string
  fixture?: DemoFixture
}

interface DemoExample {
  label: string
  query: string
}

type DemoState = 'empty' | 'loading' | 'suggestions' | 'card' | 'not-found' | 'error'
type DemoRequestResult =
  | { ok: true; payload: unknown }
  | { ok: false; reason: 'not-found' | 'error' | 'aborted' }

const FIXTURES: DemoFixture[] = [
  {
    name: 'ООО «Ромашка»',
    status: 'ACTIVE',
    inn: '7701234567',
    kpp: '770101001',
    ogrn: '1027700123456',
    manager: 'Иванов Иван Иванович',
    address: '125009, г Москва, ул Тверская, д 7',
    employees: '42',
    aliases: ['ромашка', 'ооо ромашка', 'ооо «ромашка»'],
  },
  {
    name: 'ООО «Вектор»',
    status: 'ACTIVE',
    inn: '7802345678',
    kpp: '780201001',
    ogrn: '1027800234567',
    manager: 'Петрова Анна Сергеевна',
    address: '191025, г Санкт-Петербург, Невский пр-кт, д 28',
    employees: '128',
    aliases: ['вектор', 'ооо вектор', 'ооо «вектор»'],
  },
  {
    name: 'ПАО «Сбербанк России»',
    status: 'ACTIVE',
    inn: '7707083893',
    kpp: '773601001',
    ogrn: '1027700132195',
    manager: 'Греф Герман Оскарович',
    address: '117312, г Москва, ул Вавилова, д 19',
    employees: '286 700',
    aliases: ['сбербанк', 'сбер', 'пао сбербанк', 'пао «сбербанк россии»'],
  },
]

const demoExamples: DemoExample[] = [
  { label: 'ИНН 7701234567', query: '7701234567' },
  { label: 'ООО «Вектор»', query: 'Вектор' },
  { label: 'ИНН 7707083893', query: '7707083893' },
]

const demoQuery = ref('')
const demoInput = ref<HTMLInputElement | null>(null)
const demoLoading = ref(false)
const demoCard = ref<DemoCompany | null>(null)
const demoSuggestions = ref<DemoSuggestion[]>([])
const demoFallback = ref(false)
const demoNotFound = ref(false)
const demoError = ref('')
const demoActive = ref(0)

let demoTimer: ReturnType<typeof setTimeout> | null = null
let demoController: AbortController | null = null

const demoState = computed<DemoState>(() => {
  if (demoLoading.value) return 'loading'
  if (demoCard.value) return 'card'
  if (demoError.value) return 'error'
  if (demoNotFound.value) return 'not-found'
  if (demoSuggestions.value.length) return 'suggestions'
  return 'empty'
})

const demoStateLabel = computed(() => {
  switch (demoState.value) {
    case 'loading':
      return 'запрос…'
    case 'suggestions':
      return 'подсказки'
    case 'card':
      return 'ответ получен'
    case 'not-found':
      return 'не найдено'
    case 'error':
      return 'ошибка'
    default:
      return 'готов к запросу'
  }
})

const demoStateTone = computed(() => {
  if (demoState.value === 'card') return 'ok'
  if (demoState.value === 'not-found' || demoState.value === 'error') return 'bad'
  if (demoState.value === 'loading') return 'brand'
  return 'muted'
})

const demoActiveId = computed(() =>
  demoState.value === 'suggestions'
    ? `home-demo-option-${demoActive.value}`
    : undefined,
)

const demoStatusText = computed(() => {
  if (demoState.value === 'loading') return 'Ищем компанию'
  if (demoState.value === 'suggestions') return `Найдено вариантов: ${demoSuggestions.value.length}`
  if (demoState.value === 'card') return `Карточка компании: ${demoCard.value?.name ?? ''}`
  if (demoState.value === 'not-found') return 'Компания не найдена'
  if (demoState.value === 'error') return 'Не удалось получить данные'
  return ''
})

const demoHint = computed(() => {
  const query = demoQuery.value.trim()
  if (!query) {
    return 'Введите ИНН, ОГРН или название компании — покажем карточку из ЕГРЮЛ.'
  }
  if (/^\d+$/.test(query) && query.length < 10) {
    return 'ИНН — 10 цифр, ОГРН — 13. Продолжите ввод или укажите название компании.'
  }
  if (query.length < 2) {
    return 'Введите минимум 2 символа названия компании.'
  }
  return 'Введите ИНН, ОГРН или название компании — покажем карточку из ЕГРЮЛ.'
})

function pickString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function statusText(status?: string): string {
  const value = (status ?? '').toUpperCase()
  if (value === 'ACTIVE' || value === 'ДЕЙСТВУЮЩАЯ' || value === 'ДЕЙСТВУЕТ') {
    return 'Действующая'
  }
  if (
    value === 'LIQUIDATED' ||
    value === 'CLOSED' ||
    value === 'BANKRUPT' ||
    value === 'ЛИКВИДИРОВАНА'
  ) {
    return 'Ликвидирована'
  }
  return 'Статус не указан'
}

function statusTone(status?: string): 'ok' | 'bad' | 'muted' {
  const text = statusText(status)
  if (text === 'Действующая') return 'ok'
  if (text === 'Ликвидирована') return 'bad'
  return 'muted'
}

function demoHeaders(): Record<string, string> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (accessToken.value) headers.Authorization = `Bearer ${accessToken.value}`
  return headers
}

function normalizeCompany(payload: unknown): DemoCompany | null {
  const source = payload as any
  const root = source?.data?.data ?? source?.data ?? source
  if (!root || typeof root !== 'object') return null

  const nameNode = root.name
  const name =
    typeof nameNode === 'string'
      ? nameNode.trim()
      : pickString(nameNode?.short_with_opf) ||
        pickString(nameNode?.full_with_opf) ||
        pickString(nameNode?.full) ||
        pickString(nameNode?.short)
  if (!name) return null

  const employeesNode = root.employees?.count ?? root.employee_count ?? root.employees
  const employees =
    typeof employeesNode === 'number'
      ? employeesNode.toLocaleString('ru-RU')
      : pickString(employeesNode)

  const addressNode = root.address
  const address =
    typeof addressNode === 'string'
      ? addressNode.trim()
      : pickString(addressNode?.value) || pickString(addressNode?.unrestricted_value)

  const managerNode = root.management ?? root.manager
  const manager =
    typeof managerNode === 'string'
      ? managerNode.trim()
      : pickString(managerNode?.name) ||
        [
          pickString(managerNode?.surname),
          pickString(managerNode?.name),
          pickString(managerNode?.patronymic),
        ]
          .filter(Boolean)
          .join(' ')

  return {
    name,
    status: pickString(root.state?.status) || pickString(root.status),
    inn: pickString(root.inn),
    kpp: pickString(root.kpp),
    ogrn: pickString(root.ogrn),
    manager,
    address,
    employees,
  }
}

function normalizeSuggestions(payload: unknown): DemoSuggestion[] {
  const source = payload as any
  const root = source?.data?.suggestions ?? source?.suggestions ?? source?.data ?? source
  if (!Array.isArray(root)) return []

  return root
    .map((item: any) => {
      const data = item?.data ?? item ?? {}
      const name =
        pickString(item?.value) ||
        pickString(data?.name?.short_with_opf) ||
        pickString(data?.name?.full_with_opf) ||
        pickString(data?.name?.full) ||
        pickString(data?.name) ||
        pickString(item?.name)
      const inn = pickString(data?.inn) || pickString(item?.inn)
      const address = pickString(data?.address?.value) || pickString(data?.address)
      return {
        name,
        inn,
        meta: [inn ? `ИНН ${inn}` : '', address].filter(Boolean).join(' · '),
      }
    })
    .filter(item => Boolean(item.name))
    .slice(0, 5)
}

function findFixture(value: string): DemoFixture | null {
  const normalized = value.trim()
  if (!normalized) return null
  return FIXTURES.find(item => item.inn === normalized || item.ogrn === normalized) ?? null
}

function searchFixtures(query: string): DemoFixture[] {
  const needle = query
    .toLowerCase()
    .replace(/[«»"'`]/g, '')
    .trim()
  if (!needle) return []
  const digits = needle.replace(/\D/g, '')
  return FIXTURES.filter(item => {
    if (digits.length >= 3 && (item.inn.includes(digits) || item.ogrn.includes(digits))) {
      return true
    }
    const haystack = [item.name, item.inn, item.ogrn, item.address, ...item.aliases]
      .join(' ')
      .toLowerCase()
      .replace(/[«»"'`]/g, '')
    return haystack.includes(needle)
  })
}

function fixtureSuggestion(fixture: DemoFixture): DemoSuggestion {
  return {
    name: fixture.name,
    inn: fixture.inn,
    meta: `ИНН ${fixture.inn} · ${fixture.address}`,
    fixture,
  }
}

function resetDemoState() {
  demoLoading.value = false
  demoCard.value = null
  demoSuggestions.value = []
  demoFallback.value = false
  demoNotFound.value = false
  demoError.value = ''
  demoActive.value = 0
}

function startDemoLoading() {
  demoLoading.value = true
  demoCard.value = null
  demoSuggestions.value = []
  demoFallback.value = false
  demoNotFound.value = false
  demoError.value = ''
  demoActive.value = 0
}

function showFixture(fixture: DemoFixture) {
  demoLoading.value = false
  demoCard.value = { ...fixture }
  demoFallback.value = true
  demoNotFound.value = false
  demoError.value = ''
  demoSuggestions.value = []
  demoActive.value = 0
}

function stopDemoRequest() {
  if (demoTimer) {
    clearTimeout(demoTimer)
    demoTimer = null
  }
  if (demoController) {
    demoController.abort()
    demoController = null
  }
}

async function requestJson(url: string, controller: AbortController): Promise<DemoRequestResult> {
  let timedOut = false
  const timeout = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, 6000)

  try {
    const response = await fetch(url, { headers: demoHeaders(), signal: controller.signal })
    if (response.status === 404) return { ok: false, reason: 'not-found' }
    if (!response.ok) return { ok: false, reason: 'error' }
    return { ok: true, payload: await response.json() }
  } catch {
    return {
      ok: false,
      reason: controller.signal.aborted && !timedOut ? 'aborted' : 'error',
    }
  } finally {
    clearTimeout(timeout)
  }
}

async function lookupByInn(inn: string) {
  const controller = new AbortController()
  demoController = controller
  startDemoLoading()

  const result = await requestJson(
    `/api/v1/find-party/${encodeURIComponent(inn)}`,
    controller,
  )

  if (demoController !== controller) return
  demoController = null
  demoLoading.value = false

  if (result.ok) {
    const company = normalizeCompany(result.payload)
    if (company) {
      demoCard.value = company
      demoFallback.value = false
      return
    }
  } else if (result.reason === 'aborted') {
    return
  }

  const fixture = findFixture(inn)
  if (fixture) {
    showFixture(fixture)
    return
  }

  if (result.ok || result.reason === 'not-found') {
    demoNotFound.value = true
    return
  }

  demoError.value = 'Сервис проверки недоступен. Проверьте подключение и повторите запрос.'
}

async function lookupSuggestions(query: string) {
  const controller = new AbortController()
  demoController = controller
  startDemoLoading()

  const params = new URLSearchParams({ q: query, limit: '5' })
  const result = await requestJson(
    `/api/v1/suggest/party?${params.toString()}`,
    controller,
  )

  if (demoController !== controller) return
  demoController = null
  demoLoading.value = false

  if (result.ok) {
    const items = normalizeSuggestions(result.payload)
    if (items.length) {
      demoSuggestions.value = items
      demoActive.value = 0
      return
    }
  } else if (result.reason === 'aborted') {
    return
  }

  const local = searchFixtures(query)
  if (local.length) {
    demoSuggestions.value = local.slice(0, 5).map(fixtureSuggestion)
    demoActive.value = 0
    demoFallback.value = true
    return
  }

  demoError.value = 'Подсказки сейчас недоступны. Введите ИНН — проверим компанию напрямую.'
}

function scheduleDemoLookup() {
  stopDemoRequest()
  resetDemoState()

  const query = demoQuery.value.trim()
  if (!query) return
  if (/^\d+$/.test(query) ? query.length < 10 : query.length < 2) return

  demoLoading.value = true
  demoTimer = setTimeout(() => {
    demoTimer = null
    if (/^\d+$/.test(query)) {
      if (query.length >= 10) void lookupByInn(query)
      else resetDemoState()
      return
    }
    void lookupSuggestions(query)
  }, 200)
}

function runDemoNow() {
  stopDemoRequest()

  const query = demoQuery.value.trim()
  if (!query) {
    resetDemoState()
    return
  }
  if (/^\d+$/.test(query)) {
    if (query.length >= 10) void lookupByInn(query)
    else resetDemoState()
    return
  }
  if (query.length >= 2) void lookupSuggestions(query)
}

function onDemoInput(event: Event) {
  const target = event.target as HTMLInputElement
  demoQuery.value = target.value
  scheduleDemoLookup()
}

function clearDemo() {
  stopDemoRequest()
  demoQuery.value = ''
  resetDemoState()
  demoInput.value?.focus()
}

function applyExample(example: DemoExample) {
  stopDemoRequest()
  demoQuery.value = example.query
  demoInput.value?.focus()
  runDemoNow()
}

function selectSuggestion(item: DemoSuggestion) {
  stopDemoRequest()

  if (item.fixture) {
    demoQuery.value = item.fixture.inn
    showFixture(item.fixture)
    return
  }

  if (!item.inn) {
    demoQuery.value = item.name
    demoError.value = 'Не удалось определить ИНН. Введите ИНН компании вручную.'
    demoSuggestions.value = []
    demoLoading.value = false
    return
  }

  demoQuery.value = item.inn
  void lookupByInn(item.inn)
}

function onDemoKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    if (demoSuggestions.value.length) {
      event.preventDefault()
      demoSuggestions.value = []
      demoActive.value = 0
    }
    return
  }

  if (demoState.value === 'suggestions') {
    const total = demoSuggestions.value.length
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      demoActive.value = (demoActive.value + 1) % total
      return
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      demoActive.value = (demoActive.value - 1 + total) % total
      return
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      const item = demoSuggestions.value[demoActive.value]
      if (item) selectSuggestion(item)
      return
    }
  }

  if (event.key === 'Enter') {
    event.preventDefault()
    runDemoNow()
  }
}

onUnmounted(() => {
  stopDemoRequest()
})

// ===================== CONTENT =====================
const landingProducts = [
  {
    name: 'Проверка контрагентов',
    desc: 'Карточка компании из ЕГРЮЛ по ИНН или ОГРН: реквизиты, руководитель, статус и адрес.',
    bullets: [
      'Реквизиты и статус компании',
      'Руководитель, ОКВЭД, численность',
      'Ответ для договора и KYC',
    ],
    to: '/products/find-party',
    icon: 'i-lucide-building-2',
    tone: 'brand',
    chip: 'Основной продукт',
    main: true,
  },
  {
    name: 'Подсказки',
    desc: 'Автозаполнение адресов, ФИО, банков и компаний прямо в формах.',
    bullets: ['Адреса по ФИАС и ГАР', 'Компании и банки по ИНН и БИК', 'ФИО, email и телефоны'],
    to: '/products/suggestions',
    icon: 'i-lucide-map-pin',
    tone: 'soft',
    chip: '',
    main: false,
  },
  {
    name: 'Компания по email',
    desc: 'Юрлицо по корпоративному адресу почты для CRM и лидогенерации.',
    bullets: ['ИНН, ОГРН и юридический адрес', 'Руководитель и численность', '5 ₽ за запрос, без минималки'],
    to: '/products/email-company',
    icon: 'i-lucide-mail',
    tone: 'muted',
    chip: '',
    main: false,
  },
]

const infraCards = [
  {
    icon: 'i-lucide-key-round',
    title: 'Один ключ',
    text: 'Все API и реестры — через один base URL и один токен.',
  },
  {
    icon: 'i-lucide-receipt',
    title: 'Прозрачные цены',
    text: 'Лимит и стоимость запроса видны в кабинете, без скрытых списаний.',
  },
  {
    icon: 'i-lucide-activity',
    title: 'SLA и статус',
    text: 'Публичная страница статуса и мониторинг доступности API.',
  },
  {
    icon: 'i-lucide-life-buoy',
    title: 'Поддержка инженеров',
    text: 'Почта и Telegram, ответы в рабочие часы — Пн–Пт, 9:00–19:00 МСК.',
  },
]

const pricingPlans = [
  {
    name: 'Бесплатный',
    price: '0 ₽',
    period: 'навсегда',
    limit: '10 000 запросов в день',
    features: [
      'Подсказки всех типов',
      'Компания по ИНН: все поля',
      'До 10 запросов в секунду',
    ],
    free: true,
  },
  {
    name: 'Лёгкий',
    price: '9 900 ₽',
    period: 'в год',
    limit: '50 000 запросов в день',
    features: ['Без ограничения скорости', 'Расширенные поля компании', 'Приоритет поддержки'],
    free: false,
  },
  {
    name: 'Расширенный',
    price: '19 900 ₽',
    period: 'в год',
    limit: '100 000 запросов в день',
    features: ['Все коды ОКВЭД', 'Бухотчётность за последние годы', 'Геокодирование адресов'],
    free: false,
  },
]

const codeRequest = `"https://api.apihub.ru/v1/find-party/7701234567" \\
  -H "Authorization: Bearer $APIHUB_API_KEY"`

const codeResponse = `{
  "success": true,
  "data": {
    "name": "ООО «Ромашка»",
    "inn": "7701234567",
    "kpp": "770101001",
    "ogrn": "1027700123456",
    "status": "ACTIVE",
    "address": "125009, г Москва, ул Тверская, д 7",
    "management": { "name": "Иванов Иван Иванович" },
    "employees": { "count": 42 }
  }
}`
</script>

<template>
  <div class="home-page">
    <!-- ==================== HERO ==================== -->
    <section class="home-hero">
      <div class="container">
        <div class="home-hero__grid">
          <div class="home-hero__left">
            <div class="home-hero__copy">
              <span class="eyebrow">Данные о контрагентах</span>
              <h1 class="home-hero__title">Проверка контрагентов по ИНН</h1>
              <p class="home-hero__lead">
                Реквизиты, статус и руководитель компании из ЕГРЮЛ — одним запросом.
                JSON-ответ, без SDK.
              </p>
            </div>

            <div class="home-hero__actions">
              <div class="home-hero__cta">
                <button type="button" class="btn btn--warm btn--lg" @click="openSignup">
                  Начать бесплатно
                </button>
                <NuxtLink to="/products/find-party" class="btn btn--outline btn--lg">
                  Проверить компанию
                </NuxtLink>
              </div>
              <p class="home-hero__trust">
                <UIcon name="i-lucide-check" class="home-hero__trust-icon" aria-hidden="true" />
                Без карты · Ключ за минуту · Документы для бухгалтерии
              </p>
            </div>
          </div>

          <aside class="home-demo" aria-label="Демонстрация проверки контрагента">
            <div class="home-demo__head">
              <span class="home-demo__title">Проверка контрагента</span>
              <span class="home-demo__state" :class="'home-demo__state--' + demoStateTone">
                <span class="visually-hidden">Статус запроса:</span>
                {{ demoStateLabel }}
              </span>
            </div>

            <div class="home-demo__search">
              <div class="home-demo__field">
                <label class="visually-hidden" for="home-demo-query">
                  ИНН, ОГРН или название компании
                </label>
                <UIcon
                  name="i-lucide-search"
                  class="home-demo__field-icon"
                  aria-hidden="true"
                />
                <input
                  id="home-demo-query"
                  ref="demoInput"
                  class="home-demo__input"
                  type="text"
                  role="combobox"
                  aria-autocomplete="list"
                  aria-controls="home-demo-listbox"
                  :aria-expanded="demoState === 'suggestions'"
                  :aria-activedescendant="demoActiveId"
                  placeholder="ИНН, ОГРН или название компании"
                  autocomplete="off"
                  spellcheck="false"
                  :value="demoQuery"
                  @input="onDemoInput"
                  @keydown="onDemoKeydown"
                />
                <span v-if="demoLoading" class="home-demo__spinner" aria-hidden="true"></span>
                <button
                  v-else-if="demoQuery"
                  type="button"
                  class="home-demo__clear"
                  aria-label="Очистить поле"
                  @click="clearDemo"
                >
                  <UIcon name="i-lucide-x" class="home-demo__clear-icon" aria-hidden="true" />
                </button>
              </div>
            </div>

            <p class="visually-hidden" role="status" aria-live="polite">{{ demoStatusText }}</p>

            <div
              class="home-demo__body"
              tabindex="0"
              role="region"
              aria-label="Результат проверки контрагента"
              :aria-busy="demoLoading"
            >
              <div v-if="demoState === 'loading'" class="home-demo__loading">
                <p class="home-demo__loading-label">Ищем компанию…</p>
                <div class="home-demo__skeleton" aria-hidden="true">
                  <span></span><span></span><span></span><span></span>
                </div>
              </div>

              <ul
                v-else-if="demoState === 'suggestions'"
                id="home-demo-listbox"
                class="home-demo__list"
                role="listbox"
                aria-label="Найденные компании"
              >
                <li
                  v-for="(item, index) in demoSuggestions"
                  :id="'home-demo-option-' + index"
                  :key="item.inn + item.name"
                  class="home-demo__item"
                  :class="{ 'home-demo__item--active': demoActive === index }"
                  role="option"
                  :aria-selected="demoActive === index"
                  @click="selectSuggestion(item)"
                  @mouseenter="demoActive = index"
                >
                  <span class="home-demo__item-name">{{ item.name }}</span>
                  <span v-if="item.meta" class="home-demo__item-meta">{{ item.meta }}</span>
                </li>
              </ul>

              <article v-else-if="demoState === 'card' && demoCard" class="home-demo__card">
                <p class="home-demo__card-name">{{ demoCard.name }}</p>
                <span
                  class="home-demo__card-status"
                  :class="'home-demo__card-status--' + statusTone(demoCard.status)"
                >
                  <span class="home-demo__card-status-dot" aria-hidden="true"></span>
                  {{ statusText(demoCard.status) }}
                </span>

                <dl class="home-demo__card-grid">
                  <div v-if="demoCard.inn" class="home-demo__card-cell">
                    <dt>ИНН</dt>
                    <dd>{{ demoCard.inn }}</dd>
                  </div>
                  <div v-if="demoCard.kpp" class="home-demo__card-cell">
                    <dt>КПП</dt>
                    <dd>{{ demoCard.kpp }}</dd>
                  </div>
                  <div v-if="demoCard.ogrn" class="home-demo__card-cell">
                    <dt>ОГРН</dt>
                    <dd>{{ demoCard.ogrn }}</dd>
                  </div>
                  <div v-if="demoCard.employees" class="home-demo__card-cell">
                    <dt>Численность</dt>
                    <dd>{{ demoCard.employees }}</dd>
                  </div>
                  <div
                    v-if="demoCard.manager"
                    class="home-demo__card-cell home-demo__card-cell--wide"
                  >
                    <dt>Руководитель</dt>
                    <dd>{{ demoCard.manager }}</dd>
                  </div>
                  <div
                    v-if="demoCard.address"
                    class="home-demo__card-cell home-demo__card-cell--wide"
                  >
                    <dt>Адрес</dt>
                    <dd>{{ demoCard.address }}</dd>
                  </div>
                </dl>

                <p v-if="demoFallback" class="home-demo__card-note">
                  API сейчас недоступен — показаны сохранённые данные.
                </p>
              </article>

              <div v-else-if="demoState === 'not-found'" class="home-demo__state-block">
                <UIcon
                  name="i-lucide-search"
                  class="home-demo__state-icon"
                  aria-hidden="true"
                />
                <p class="home-demo__state-title">Компания не найдена</p>
                <p class="home-demo__state-text">
                  Проверьте ИНН или попробуйте другое название — подсказки помогут выбрать
                  компанию.
                </p>
                <button
                  type="button"
                  class="home-demo__retry"
                  @click="applyExample(demoExamples[0])"
                >
                  Попробовать пример
                </button>
              </div>

              <div v-else-if="demoState === 'error'" class="home-demo__state-block">
                <UIcon
                  name="i-lucide-circle-alert"
                  class="home-demo__state-icon home-demo__state-icon--bad"
                  aria-hidden="true"
                />
                <p class="home-demo__state-title">Не удалось получить данные</p>
                <p class="home-demo__state-text">{{ demoError }}</p>
                <button type="button" class="home-demo__retry" @click="runDemoNow">
                  Повторить
                </button>
              </div>

              <div v-else class="home-demo__empty">
                <UIcon
                  name="i-lucide-building-2"
                  class="home-demo__empty-icon"
                  aria-hidden="true"
                />
                <p class="home-demo__empty-title">Карточка компании из ЕГРЮЛ</p>
                <p class="home-demo__empty-text">{{ demoHint }}</p>
                <div class="home-demo__examples">
                  <button
                    v-for="example in demoExamples"
                    :key="example.query"
                    type="button"
                    class="home-demo__example"
                    @click="applyExample(example)"
                  >
                    {{ example.label }}
                  </button>
                </div>
              </div>
            </div>

            <div class="home-demo__foot">
              <span>Так выглядит ответ API</span>
              <span v-if="demoFallback" class="home-demo__fallback-tag">демо-пример</span>
              <span v-else class="home-demo__foot-note">JSON</span>
            </div>
          </aside>
        </div>
      </div>
    </section>

    <!-- ==================== TRUST STRIP ==================== -->
    <section class="home-trust" aria-label="Ключевые факты сервиса">
      <div class="container">
        <ul class="home-trust__grid">
          <li class="home-trust__item">
            <span class="home-trust__value">10 000</span>
            <span class="home-trust__label">запросов в день бесплатно</span>
          </li>
          <li class="home-trust__item">
            <span class="home-trust__value">99.8%</span>
            <span class="home-trust__label">uptime SLA</span>
          </li>
          <li class="home-trust__item">
            <span class="home-trust__value">от 5 ₽</span>
            <span class="home-trust__label">за запрос</span>
          </li>
          <li class="home-trust__item">
            <span class="home-trust__value">5+</span>
            <span class="home-trust__label">источников данных</span>
          </li>
        </ul>
      </div>
    </section>

    <!-- ==================== PRODUCTS ==================== -->
    <section class="home-products">
      <div class="container">
        <header class="section-head">
          <span class="eyebrow">Продукты</span>
          <h2 class="section-title">Проверка контрагентов — главный продукт</h2>
          <p class="section-lead">
            Один ключ на три API: карточка компании по ИНН, подсказки в формах и юрлицо по
            корпоративному email.
          </p>
        </header>

        <div class="product-grid">
          <NuxtLink
            v-for="product in landingProducts"
            :key="product.to"
            :to="product.to"
            class="product-card"
            :class="{ 'product-card--main': product.main }"
          >
            <div class="product-card__intro">
              <div class="product-card__top">
                <span
                  class="product-tile"
                  :class="'product-tile--' + product.tone"
                  aria-hidden="true"
                >
                  <UIcon :name="product.icon" class="product-tile__icon" />
                </span>
                <span v-if="product.chip" class="product-chip">{{ product.chip }}</span>
              </div>
              <h3 class="product-card__title">{{ product.name }}</h3>
              <p class="product-card__desc">{{ product.desc }}</p>
            </div>

            <ul class="product-card__list">
              <li v-for="item in product.bullets" :key="item">
                <UIcon
                  name="i-lucide-check"
                  class="product-card__check"
                  aria-hidden="true"
                />
                {{ item }}
              </li>
            </ul>

            <span class="product-card__more">
              Подробнее
              <UIcon
                name="i-lucide-arrow-right"
                class="product-card__more-icon"
                aria-hidden="true"
              />
            </span>
          </NuxtLink>
        </div>
      </div>
    </section>

    <!-- ==================== INFRASTRUCTURE ==================== -->
    <section class="home-infra">
      <div class="container">
        <div class="infra-grid">
          <div class="infra-intro">
            <span class="eyebrow">Инфраструктура</span>
            <h2 class="section-title">Инфраструктура, а не ещё один вендор</h2>
            <p class="section-lead">
              Один договор, один ключ и предсказуемые лимиты. Всё, что нужно, чтобы получать
              данные и не думать о поддержке.
            </p>
            <NuxtLink to="/pricing" class="infra-link">Смотреть условия →</NuxtLink>
          </div>

          <ul class="infra-cards">
            <li v-for="card in infraCards" :key="card.title" class="infra-card">
              <span class="infra-card__icon" aria-hidden="true">
                <UIcon :name="card.icon" class="infra-card__icon-svg" />
              </span>
              <h3 class="infra-card__title">{{ card.title }}</h3>
              <p class="infra-card__text">{{ card.text }}</p>
            </li>
          </ul>
        </div>
      </div>
    </section>

    <!-- ==================== CODE ==================== -->
    <section class="home-code">
      <div class="container">
        <div class="code-grid">
          <div class="code-copy">
            <span class="eyebrow">Для разработчиков</span>
            <h2 class="section-title">HTTP, JSON. Без SDK.</h2>
            <p class="section-lead">
              Один GET-запрос к API и JSON-ответ с полями компании. Ключ выдаётся сразу после
              регистрации, лимиты и расход видны в кабинете.
            </p>
            <ul class="code-points">
              <li>
                <UIcon name="i-lucide-check" class="code-points__icon" aria-hidden="true" />
                Один endpoint — один понятный контракт
              </li>
              <li>
                <UIcon name="i-lucide-check" class="code-points__icon" aria-hidden="true" />
                Коды ошибок и заголовки описаны в документации
              </li>
              <li>
                <UIcon name="i-lucide-check" class="code-points__icon" aria-hidden="true" />
                Примеры для cURL и JS на странице каждого API
              </li>
            </ul>
            <div class="code-actions">
              <NuxtLink to="/docs/find-party" class="btn btn--primary">Документация</NuxtLink>
              <NuxtLink to="/pricing" class="btn btn--ghost">Тарифы и лимиты</NuxtLink>
            </div>
          </div>

          <div class="code-panel">
            <div class="code-panel__bar">
              <span class="code-panel__label">Запрос</span>
              <span class="code-panel__lang">curl</span>
            </div>
            <pre
              tabindex="0"
              role="region"
              aria-label="Пример запроса cURL"
              class="code-panel__pre"
            ><code><span class="code-panel__cmd">curl</span> {{ codeRequest }}</code></pre>

            <div class="code-panel__bar code-panel__bar--response">
              <span class="code-panel__label">Ответ</span>
              <span class="code-panel__status">
                <span class="code-panel__status-dot" aria-hidden="true"></span>
                200 OK
              </span>
            </div>
            <pre
              tabindex="0"
              role="region"
              aria-label="Пример ответа API в JSON"
              class="code-panel__pre"
            ><code>{{ codeResponse }}</code></pre>
          </div>
        </div>
      </div>
    </section>

    <!-- ==================== PRICING TEASER ==================== -->
    <section class="home-pricing">
      <div class="container">
        <header class="section-head section-head--row">
          <div>
            <span class="eyebrow">Тарифы</span>
            <h2 class="section-title">Прозрачные лимиты</h2>
            <p class="section-lead">
              Бесплатный тариф — 10 000 запросов в день. Платные снимают ограничение скорости
              и открывают расширенные поля.
            </p>
          </div>
          <NuxtLink to="/pricing" class="section-link">Все тарифы →</NuxtLink>
        </header>

        <div class="plan-grid">
          <article
            v-for="plan in pricingPlans"
            :key="plan.name"
            class="plan-card"
            :class="{ 'plan-card--free': plan.free }"
          >
            <div class="plan-card__head">
              <h3 class="plan-card__name">{{ plan.name }}</h3>
              <span v-if="plan.free" class="plan-chip">10 000 в день</span>
            </div>

            <p class="plan-card__price">
              <span class="plan-card__amount">{{ plan.price }}</span>
              <span class="plan-card__period">{{ plan.period }}</span>
            </p>
            <p class="plan-card__limit">{{ plan.limit }}</p>

            <ul class="plan-card__features">
              <li v-for="feature in plan.features" :key="feature">
                <span class="plan-card__check" aria-hidden="true">✓</span>
                {{ feature }}
              </li>
            </ul>

            <button
              v-if="plan.free"
              type="button"
              class="plan-card__cta plan-card__cta--warm"
              @click="openSignup"
            >
              Начать бесплатно
            </button>
            <NuxtLink v-else to="/pricing" class="plan-card__cta plan-card__cta--ghost">
              Подробнее
            </NuxtLink>
          </article>
        </div>
      </div>
    </section>

    <!-- ==================== FINAL CTA ==================== -->
    <section class="home-final">
      <div class="container">
        <div class="home-final__inner">
          <div class="home-final__text">
            <span class="eyebrow">Старт</span>
            <h2 class="home-final__title">10 000 запросов бесплатно</h2>
            <p class="home-final__lead">
              Зарегистрируйтесь, получите ключ и проверьте первую компанию. Карта не нужна.
            </p>
          </div>

          <div class="home-final__actions">
            <NuxtLink to="/signup" class="btn btn--primary btn--lg">
              Получить API-ключ
            </NuxtLink>
            <NuxtLink to="/faq" class="home-final__link">
              Частые вопросы <span aria-hidden="true">→</span>
            </NuxtLink>
          </div>
        </div>

        <p class="home-final__note">
          Без карты · 10 000 запросов в день · Документы для бухгалтерии
        </p>
      </div>
    </section>
  </div>
</template>

<style scoped>
/* ═══════════════ Base ═══════════════ */
.home-page {
  background: var(--bg);
}

.eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 10px;
  border: 1px solid var(--brand-soft);
  border-radius: 999px;
  background: var(--brand-bg);
  color: var(--brand-hover);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.section-head {
  margin-bottom: 32px;
}

.section-head .section-title {
  margin-top: 12px;
}

.section-head--row {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 24px;
}

.section-title {
  margin: 0 0 10px;
  color: var(--text);
  font-size: clamp(1.65rem, 2.6vw, 2.25rem);
  font-weight: 800;
  line-height: 1.15;
  letter-spacing: -0.025em;
  text-wrap: balance;
}

.section-lead {
  max-width: 62ch;
  margin: 0;
  color: var(--text-soft);
  font-size: 16px;
  line-height: 1.6;
}

.section-link {
  display: inline-flex;
  align-items: center;
  min-height: 32px;
  margin-bottom: 4px;
  color: var(--brand);
  font-size: 14px;
  font-weight: 700;
  white-space: nowrap;
}

.section-link:hover {
  color: var(--brand-hover);
}

/* ═══════════════ Warm CTA ═══════════════ */
.btn--warm {
  border-color: var(--accent-warm);
  background: var(--accent-warm);
  color: var(--on-accent-warm);
}

.btn--warm:hover {
  border-color: var(--accent-warm-hover);
  background: var(--accent-warm-hover);
  box-shadow: none;
}

/* ═══════════════ Hero ═══════════════ */
.home-hero {
  padding: 56px 0 48px;
}

.home-hero__grid {
  display: grid;
  grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr);
  align-items: center;
  gap: 48px;
}

.home-hero__left {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.home-hero__title {
  margin: 18px 0 16px;
  color: var(--text);
  font-size: clamp(2.5rem, 3.4vw, 2.8rem);
  font-weight: 800;
  line-height: 1.06;
  letter-spacing: -0.03em;
  text-wrap: balance;
}

.home-hero__lead {
  max-width: 46ch;
  margin: 0;
  color: var(--text-soft);
  font-size: 18px;
  line-height: 1.6;
}

.home-hero__actions {
  margin-top: 30px;
}

.home-hero__cta {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}

.home-hero__trust {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 16px 0 0;
  color: var(--text-mute);
  font-size: 14px;
  line-height: 1.5;
}

.home-hero__trust-icon {
  flex-shrink: 0;
  width: 16px;
  height: 16px;
  color: var(--ok);
}

/* ═══════════════ Hero demo panel ═══════════════ */
.home-demo {
  display: flex;
  flex-direction: column;
  height: 486px;
  min-width: 0;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: 20px;
  background: var(--bg);
  box-shadow: var(--shadow-lg);
}

.home-demo__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-shrink: 0;
  padding: 16px 20px 0;
}

.home-demo__title {
  color: var(--text);
  font-size: 14px;
  font-weight: 800;
  letter-spacing: -0.01em;
}

.home-demo__state {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--text-mute);
  font-size: 12px;
  font-weight: 600;
}

.home-demo__state::before {
  content: '';
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}

.home-demo__state--ok { color: var(--ok); }
.home-demo__state--bad { color: var(--bad); }
.home-demo__state--brand { color: var(--brand); }
.home-demo__state--muted { color: var(--text-mute); }

.home-demo__search {
  flex-shrink: 0;
  padding: 14px 20px 0;
}

.home-demo__field {
  position: relative;
  display: flex;
  align-items: center;
}

.home-demo__field-icon {
  position: absolute;
  left: 14px;
  z-index: 1;
  width: 18px;
  height: 18px;
  color: var(--text-mute);
  pointer-events: none;
}

/*
 * legacy.css задаёт инпутам глобальные правила с очень высокой
 * специфичностью, поэтому размеры и цвет границы демо-поля
 * задаём точечно.
 */
.home-demo__input {
  height: 48px !important;
  padding-left: 42px !important;
  padding-right: 42px !important;
  border-color: var(--line-strong) !important;
  border-radius: 10px !important;
  font-size: 15px !important;
}

.home-demo__input:focus {
  border-color: var(--brand) !important;
}

.home-demo__spinner {
  position: absolute;
  right: 14px;
  width: 16px;
  height: 16px;
  border: 2px solid var(--line);
  border-top-color: var(--brand);
  border-radius: 50%;
  animation: home-spin 0.7s linear infinite;
}

.home-demo__clear {
  position: absolute;
  right: 8px;
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: var(--bg-muted);
  color: var(--text-soft);
  cursor: pointer;
  transition: background var(--dur-fast) ease, color var(--dur-fast) ease;
}

.home-demo__clear:hover {
  background: var(--line);
  color: var(--text);
}

.home-demo__clear-icon {
  width: 13px;
  height: 13px;
}

.home-demo__body {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-height: 0;
  padding: 16px 20px;
  overflow-y: auto;
}

.home-demo__body:focus-visible {
  outline-offset: -2px;
}

.home-demo__foot {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 20px;
  border-top: 1px solid var(--line);
  background: var(--bg-subtle);
  color: var(--text-mute);
  font-size: 12px;
}

.home-demo__fallback-tag {
  padding: 2px 8px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--bg-muted);
  color: var(--text-soft);
  font-size: 11px;
  font-weight: 700;
}

.home-demo__foot-note {
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

/* States */
.home-demo__loading {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.home-demo__loading-label {
  margin: 0 0 4px;
  color: var(--text-mute);
  font-size: 13px;
}

.home-demo__skeleton {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.home-demo__skeleton span {
  height: 12px;
  border-radius: 6px;
  background: var(--bg-muted);
  animation: home-pulse 1.2s ease-in-out infinite;
}

.home-demo__skeleton span:nth-child(1) { width: 72%; height: 18px; }
.home-demo__skeleton span:nth-child(2) { width: 46%; }
.home-demo__skeleton span:nth-child(3) { width: 88%; }
.home-demo__skeleton span:nth-child(4) { width: 64%; }

.home-demo__list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.home-demo__item {
  min-height: 44px;
  padding: 9px 12px;
  border: 1px solid transparent;
  border-radius: 10px;
  cursor: pointer;
  transition: background var(--dur-fast) ease, border-color var(--dur-fast) ease;
}

.home-demo__item:hover,
.home-demo__item--active {
  border-color: var(--brand-soft);
  background: var(--brand-bg);
}

.home-demo__item-name {
  display: block;
  color: var(--text);
  font-size: 14px;
  font-weight: 700;
  line-height: 1.35;
  overflow-wrap: anywhere;
}

.home-demo__item-meta {
  display: block;
  margin-top: 2px;
  color: var(--text-mute);
  font-size: 12px;
  line-height: 1.4;
  overflow-wrap: anywhere;
}

.home-demo__card {
  display: flex;
  flex-direction: column;
}

.home-demo__card-name {
  margin: 0;
  color: var(--text);
  font-size: 17px;
  font-weight: 800;
  line-height: 1.3;
  letter-spacing: -0.01em;
  overflow-wrap: anywhere;
}

.home-demo__card-status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-top: 6px;
  font-size: 12.5px;
  font-weight: 700;
}

.home-demo__card-status--ok { color: var(--ok); }
.home-demo__card-status--bad { color: var(--bad); }
.home-demo__card-status--muted { color: var(--text-mute); }

.home-demo__card-status-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: currentColor;
  flex-shrink: 0;
}

.home-demo__card-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px 14px;
  margin: 16px 0 0;
  padding: 0;
}

.home-demo__card-cell {
  min-width: 0;
}

.home-demo__card-cell--wide {
  grid-column: 1 / -1;
}

.home-demo__card-cell dt {
  margin: 0;
  color: var(--text-mute);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.home-demo__card-cell dd {
  margin: 3px 0 0;
  color: var(--text);
  font-size: 13px;
  font-weight: 600;
  line-height: 1.4;
  overflow-wrap: anywhere;
}

.home-demo__card-note {
  margin: 16px 0 0;
  padding-top: 12px;
  border-top: 1px solid var(--line);
  color: var(--text-mute);
  font-size: 12px;
  line-height: 1.5;
}

.home-demo__state-block {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  margin: auto 0;
}

.home-demo__state-icon {
  width: 28px;
  height: 28px;
  color: var(--text-mute);
}

.home-demo__state-icon--bad {
  color: var(--bad);
}

.home-demo__state-title {
  margin: 0;
  color: var(--text);
  font-size: 15px;
  font-weight: 700;
}

.home-demo__state-text {
  margin: 0;
  color: var(--text-mute);
  font-size: 13.5px;
  line-height: 1.5;
}

.home-demo__retry {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 36px;
  margin-top: 4px;
  padding: 0 14px;
  border: 1px solid var(--line-strong);
  border-radius: 8px;
  background: var(--bg);
  color: var(--text);
  font-family: inherit;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  transition: border-color var(--dur-fast) ease, color var(--dur-fast) ease,
    background var(--dur-fast) ease;
}

.home-demo__retry:hover {
  border-color: var(--brand);
  color: var(--brand);
  background: var(--bg-subtle);
}

.home-demo__empty {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  margin: auto 0;
}

.home-demo__empty-icon {
  width: 34px;
  height: 34px;
  margin-bottom: 2px;
  color: var(--brand);
}

.home-demo__empty-title {
  margin: 0;
  color: var(--text);
  font-size: 15px;
  font-weight: 700;
}

.home-demo__empty-text {
  max-width: 42ch;
  margin: 0;
  color: var(--text-mute);
  font-size: 13.5px;
  line-height: 1.5;
}

.home-demo__examples {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 6px;
}

.home-demo__example {
  min-height: 30px;
  padding: 5px 11px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--bg-subtle);
  color: var(--text-soft);
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  transition: border-color var(--dur-fast) ease, color var(--dur-fast) ease,
    background var(--dur-fast) ease;
}

.home-demo__example:hover {
  border-color: var(--brand);
  color: var(--brand);
  background: var(--bg);
}

/* ═══════════════ Trust strip ═══════════════ */
.home-trust {
  padding: 24px 0;
  border-top: 1px solid var(--line);
  border-bottom: 1px solid var(--line);
}

.home-trust__grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  margin: 0;
  padding: 0;
  list-style: none;
}

.home-trust__item {
  padding: 0 24px;
  border-left: 1px solid var(--line);
}

.home-trust__item:first-child {
  padding-left: 0;
  border-left: 0;
}

.home-trust__item:last-child {
  padding-right: 0;
}

.home-trust__value {
  display: block;
  color: var(--text);
  font-size: 28px;
  font-weight: 800;
  line-height: 1.1;
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
}

.home-trust__label {
  display: block;
  margin-top: 4px;
  color: var(--text-mute);
  font-size: 13px;
  line-height: 1.4;
}

/* ═══════════════ Products ═══════════════ */
.home-products {
  padding: 80px 0 72px;
}

.product-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 20px;
}

.product-card {
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 24px;
  border: 1px solid var(--line);
  border-radius: 18px;
  background: var(--bg);
  transition: border-color var(--dur-fast) ease, box-shadow var(--dur-fast) ease,
    transform var(--dur-fast) var(--ease-out);
}

.product-card:hover {
  border-color: var(--brand-soft);
  box-shadow: var(--shadow-md);
  transform: translateY(-2px);
}

.product-card--main {
  grid-column: 1 / -1;
  display: grid;
  grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr);
  align-items: center;
  column-gap: 40px;
  padding: 28px 32px;
}

.product-card__intro {
  min-width: 0;
}

.product-card__top {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 40px;
  margin-bottom: 18px;
}

.product-tile {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 12px;
  flex-shrink: 0;
}

.product-tile--brand {
  background: var(--brand-bg);
  color: var(--brand);
}

.product-tile--soft {
  background: var(--brand-soft);
  color: var(--brand-hover);
}

.product-tile--muted {
  background: var(--bg-muted);
  color: var(--text-soft);
}

.product-tile__icon {
  width: 20px;
  height: 20px;
}

.product-chip {
  display: inline-flex;
  align-items: center;
  min-height: 24px;
  padding: 3px 10px;
  border: 1px solid var(--brand-soft);
  border-radius: 999px;
  background: var(--brand-bg);
  color: var(--brand-hover);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.product-card__title {
  margin: 0 0 8px;
  color: var(--text);
  font-size: 21px;
  font-weight: 800;
  line-height: 1.2;
  letter-spacing: -0.02em;
}

.product-card__desc {
  margin: 0;
  color: var(--text-soft);
  font-size: 15px;
  line-height: 1.55;
}

.product-card__list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 18px 0 22px;
  padding: 0;
  list-style: none;
}

.product-card__list li {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  color: var(--text-soft);
  font-size: 14px;
  line-height: 1.45;
}

.product-card__check {
  flex-shrink: 0;
  width: 16px;
  height: 16px;
  margin-top: 1px;
  color: var(--brand);
}

.product-card--main .product-card__list {
  margin: 0;
  padding: 20px 22px;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: var(--bg-subtle);
}

.product-card--main .product-card__more {
  grid-column: 2;
  margin-top: 16px;
}

.product-card__more {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-top: auto;
  color: var(--brand);
  font-size: 14px;
  font-weight: 700;
}

.product-card__more-icon {
  width: 15px;
  height: 15px;
  transition: transform var(--dur-fast) var(--ease-out);
}

.product-card:hover .product-card__more-icon {
  transform: translateX(3px);
}

/* Main card layout: intro слева, список и ссылка справа */
.product-card--main .product-card__intro {
  grid-column: 1;
  grid-row: 1 / span 2;
}

.product-card--main .product-card__list {
  grid-column: 2;
  grid-row: 1;
}

/* ═══════════════ Infrastructure ═══════════════ */
.home-infra {
  padding: 72px 0;
  border-top: 1px solid var(--line);
  border-bottom: 1px solid var(--line);
  background: var(--bg-subtle);
}

.infra-grid {
  display: grid;
  grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr);
  align-items: start;
  gap: 48px;
}

.infra-intro {
  min-width: 0;
}

.infra-intro .section-title {
  margin-top: 12px;
}

.infra-link {
  display: inline-flex;
  align-items: center;
  min-height: 32px;
  margin-top: 18px;
  color: var(--brand);
  font-size: 14px;
  font-weight: 700;
}

.infra-link:hover {
  color: var(--brand-hover);
}

.infra-cards {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.infra-card {
  padding: 22px;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: var(--bg);
}

.infra-card__icon {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  margin-bottom: 14px;
  border-radius: 10px;
  background: var(--brand-bg);
  color: var(--brand);
}

.infra-card__icon-svg {
  width: 18px;
  height: 18px;
}

.infra-card__title {
  margin: 0 0 6px;
  color: var(--text);
  font-size: 16px;
  font-weight: 800;
  letter-spacing: -0.01em;
}

.infra-card__text {
  margin: 0;
  color: var(--text-soft);
  font-size: 14px;
  line-height: 1.55;
}

/* ═══════════════ Code ═══════════════ */
.home-code {
  padding: 80px 0;
}

.code-grid {
  display: grid;
  grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr);
  align-items: center;
  gap: 48px;
}

.code-copy {
  min-width: 0;
}

.code-copy .section-title {
  margin-top: 12px;
}

.code-points {
  display: flex;
  flex-direction: column;
  gap: 9px;
  margin: 20px 0 24px;
  padding: 0;
  list-style: none;
}

.code-points li {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  color: var(--text-soft);
  font-size: 14px;
  line-height: 1.45;
}

.code-points__icon {
  flex-shrink: 0;
  width: 16px;
  height: 16px;
  margin-top: 1px;
  color: var(--brand);
}

.code-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.code-panel {
  min-width: 0;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: 16px;
  background: var(--bg-subtle);
}

.code-panel__bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 16px;
  border-bottom: 1px solid var(--line);
  color: var(--text-mute);
  font-size: 12px;
}

.code-panel__label {
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.code-panel__lang {
  font-family: var(--font-mono);
  font-size: 11px;
  text-transform: uppercase;
  letter-spacing: 0.08em;
}

.code-panel__status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--ok);
  font-size: 12px;
  font-weight: 600;
}

.code-panel__status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--ok);
}

.code-panel__pre {
  max-width: 100%;
  margin: 0;
  padding: 16px;
  overflow-x: auto;
  overflow-y: hidden;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 13px;
  line-height: 1.7;
  white-space: pre;
  tab-size: 2;
}

.code-panel__pre:focus-visible {
  outline-offset: -2px;
}

.code-panel__pre code {
  font-family: var(--font-mono);
  font-size: 13px;
}

.code-panel__cmd {
  color: var(--brand);
  font-weight: 600;
}

.code-panel__bar--response {
  border-top: 1px solid var(--line);
}

/* ═══════════════ Pricing teaser ═══════════════ */
.home-pricing {
  padding: 80px 0;
}

.plan-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 20px;
}

.plan-card {
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 26px 24px;
  border: 1px solid var(--line);
  border-radius: 18px;
  background: var(--bg);
}

.plan-card--free {
  border-color: var(--brand-soft);
  box-shadow: var(--shadow-sm);
}

.plan-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.plan-card__name {
  margin: 0;
  color: var(--text);
  font-size: 16px;
  font-weight: 800;
}

.plan-chip {
  padding: 3px 9px;
  border-radius: 999px;
  background: var(--bg-muted);
  color: var(--text-soft);
  font-size: 11px;
  font-weight: 700;
  white-space: nowrap;
}

.plan-card__price {
  display: flex;
  align-items: baseline;
  gap: 6px;
  margin: 14px 0 0;
}

.plan-card__amount {
  color: var(--text);
  font-size: 32px;
  font-weight: 800;
  line-height: 1;
  letter-spacing: -0.03em;
  font-variant-numeric: tabular-nums;
}

.plan-card__period {
  color: var(--text-mute);
  font-size: 13px;
}

.plan-card__limit {
  margin: 8px 0 0;
  color: var(--text-soft);
  font-size: 14px;
  font-weight: 600;
}

.plan-card__features {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 18px 0 22px;
  padding: 0;
  list-style: none;
}

.plan-card__features li {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  color: var(--text-soft);
  font-size: 13.5px;
  line-height: 1.45;
}

.plan-card__check {
  color: var(--ok);
  font-weight: 700;
  line-height: 1.4;
}

.plan-card__cta {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  margin-top: auto;
  padding: 0 16px;
  border: 1px solid transparent;
  border-radius: 10px;
  font-family: inherit;
  font-size: 14px;
  font-weight: 700;
  text-align: center;
  cursor: pointer;
  transition: background var(--dur-fast) ease, border-color var(--dur-fast) ease,
    color var(--dur-fast) ease;
}

.plan-card__cta--warm {
  border-color: var(--accent-warm);
  background: var(--accent-warm);
  color: var(--on-accent-warm);
}

.plan-card__cta--warm:hover {
  border-color: var(--accent-warm-hover);
  background: var(--accent-warm-hover);
}

.plan-card__cta--ghost {
  border-color: var(--line-strong);
  background: var(--bg);
  color: var(--text);
}

.plan-card__cta--ghost:hover {
  border-color: var(--brand);
  background: var(--bg-subtle);
  color: var(--brand);
}

/* ═══════════════ Final CTA ═══════════════ */
.home-final {
  padding: 56px 0;
  border-top: 1px solid var(--line);
  background: var(--bg-subtle);
}

.home-final__inner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 28px;
}

.home-final__text {
  min-width: 0;
}

.home-final__title {
  margin: 12px 0 10px;
  color: var(--text);
  font-size: clamp(1.8rem, 3.2vw, 2.6rem);
  font-weight: 800;
  line-height: 1.1;
  letter-spacing: -0.03em;
  text-wrap: balance;
}

.home-final__lead {
  max-width: 52ch;
  margin: 0;
  color: var(--text-soft);
  font-size: 16px;
  line-height: 1.6;
}

.home-final__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 18px;
}

.home-final__link {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  color: var(--brand);
  font-size: 14.5px;
  font-weight: 700;
}

.home-final__link:hover {
  color: var(--brand-hover);
}

.home-final__note {
  margin: 22px 0 0;
  color: var(--text-mute);
  font-size: 13px;
}

/* ═══════════════ Motion ═══════════════ */
@keyframes home-spin {
  to { transform: rotate(360deg); }
}

@keyframes home-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.45; }
}

@media (prefers-reduced-motion: reduce) {
  .home-demo__spinner {
    animation: none;
  }

  .home-demo__skeleton span {
    animation: none;
  }

  .product-card,
  .product-card__more-icon {
    transition: none;
  }

  .product-card:hover {
    transform: none;
  }

  .product-card:hover .product-card__more-icon {
    transform: none;
  }
}

/* ═══════════════ Responsive ═══════════════ */
@media (max-width: 1024px) {
  .home-hero {
    padding: 44px 0 40px;
  }

  .home-hero__grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 28px;
  }

  /* На узком экране порядок: H1 → демо → CTA. */
  .home-hero__left {
    display: contents;
  }

  .home-hero__copy {
    order: 1;
  }

  .home-demo {
    order: 2;
    width: 100%;
    max-width: 720px;
  }

  .home-hero__actions {
    order: 3;
    margin-top: 4px;
  }

  .product-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .product-card--main {
    grid-template-columns: minmax(0, 1fr);
    row-gap: 6px;
  }

  .product-card--main .product-card__intro,
  .product-card--main .product-card__list,
  .product-card--main .product-card__more {
    grid-column: 1;
    grid-row: auto;
  }

  .product-card--main .product-card__list {
    margin-top: 18px;
  }

  .infra-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 32px;
  }

  .code-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 32px;
  }

  .section-head--row {
    align-items: flex-start;
  }
}

@media (max-width: 900px) {
  .plan-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .plan-card {
    padding: 24px;
  }

  .infra-cards {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  .home-hero {
    padding: 36px 0 32px;
  }

  .home-hero__title {
    font-size: clamp(2rem, 8.4vw, 2.6rem);
  }

  .home-hero__lead {
    font-size: 16.5px;
  }

  .home-hero__cta {
    flex-direction: column;
    align-items: stretch;
  }

  .home-hero__cta .btn {
    width: 100%;
  }

  .home-demo {
    height: 464px;
  }

  .home-demo__head,
  .home-demo__search,
  .home-demo__body,
  .home-demo__foot {
    padding-left: 16px;
    padding-right: 16px;
  }

  .home-trust {
    padding: 20px 0;
  }

  .home-trust__grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 18px 16px;
  }

  .home-trust__item {
    padding: 0;
    border-left: 0;
  }

  .home-trust__value {
    font-size: 24px;
  }

  .home-trust__label {
    font-size: 12.5px;
  }

  .home-products {
    padding: 56px 0 48px;
  }

  .section-head {
    margin-bottom: 24px;
  }

  .section-head--row {
    flex-direction: column;
    align-items: flex-start;
    gap: 8px;
  }

  .section-title {
    font-size: clamp(1.5rem, 6.4vw, 1.9rem);
  }

  .section-lead {
    font-size: 15px;
  }

  .product-card,
  .product-card--main {
    padding: 20px;
  }

  .product-card__title {
    font-size: 19px;
  }

  .home-infra {
    padding: 56px 0;
  }

  .infra-cards {
    grid-template-columns: minmax(0, 1fr);
  }

  .home-code {
    padding: 56px 0;
  }

  .code-panel__pre {
    padding: 14px;
  }

  .home-pricing {
    padding: 56px 0;
  }

  .home-demo__card-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .home-final {
    padding: 44px 0;
  }

  .home-final__inner {
    flex-direction: column;
    align-items: flex-start;
    gap: 20px;
  }

  .home-final__actions {
    flex-direction: column;
    align-items: stretch;
    width: 100%;
  }

  .home-final__actions .btn {
    width: 100%;
  }

  .home-final__link {
    justify-content: center;
  }
}
</style>
