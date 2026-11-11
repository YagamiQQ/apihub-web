<script setup lang="ts">
import { onClickOutside } from '@vueuse/core'

useHead({
  title: 'Подсказки — APIHub',
  meta: [
    { name: 'description', content: 'JSON API автозаполнения: адреса, компании, банки, ФИО, метро, ОКВЭД. Ответ за миллисекунды, 10 000 запросов в день бесплатно.' },
  ],
})

const { openSignup } = useAuthModal()
const { accessToken } = useAuth()

// ===================== TABS =====================
type TabKey =
  | 'address' | 'address/by-fields'
  | 'party' | 'bank'
  | 'fio' | 'fio/surname' | 'fio/name' | 'fio/patronymic'
  | 'metro' | 'car' | 'okved' | 'oktmo' | 'fms'

interface Tab { key: TabKey; label: string }

const tabs: Tab[] = [
  { key: 'address',           label: 'Адрес'          },
  { key: 'address/by-fields', label: 'Адрес по полям' },
  { key: 'party',             label: 'Компания'       },
  { key: 'bank',              label: 'Банк'           },
  { key: 'fio',               label: 'ФИО'            },
  { key: 'metro',             label: 'Метро'          },
  { key: 'car',               label: 'Авто'           },
  { key: 'okved',             label: 'ОКВЭД'          },
  { key: 'oktmo',             label: 'ОКТМО'          },
  { key: 'fms',               label: 'ФМС'            },
]

const activeTab = ref<TabKey>('address')
const activeTabLabel = computed(() => tabs.find(t => t.key === activeTab.value)?.label ?? '')
const activeTabIndex = computed(() => tabs.findIndex(t => t.key === activeTab.value))
const isByFields = computed(() => activeTab.value === 'address/by-fields')

const placeholders: Record<TabKey, string> = {
  'address':          'Москва, Тверская 7',
  'address/by-fields':'Введите поля ниже',
  'party':            'ИНН, ОГРН или название компании…',
  'bank':             'БИК, SWIFT или название банка…',
  'fio':              'Иванов Иван Иванович',
  'fio/surname':      'Иванов, Петров…',
  'fio/name':         'Иван, Александр…',
  'fio/patronymic':   'Иванович, Сергеевич…',
  'metro':            'Арбатская, Тверская…',
  'car':              'Toyota Camry, BMW…',
  'okved':            '62.01 или IT-разработка…',
  'oktmo':            'Москва, Новосибирск…',
  'fms':              '770-001 или название подразделения',
}

// ===================== STATE =====================
const demoRef      = ref<HTMLElement | null>(null)
const query        = ref('')
const results      = ref<any[]>([])
const loading      = ref(false)
const selectedItem = ref<any>(null)
const activeIdx    = ref(0)
const listOpen     = ref(false)
const searched     = ref(false)
const demoFallback = ref(false)
const copied       = ref(false)
const skipNextFetch = ref(false)

// Поля для address/by-fields — 5 полей (Город и нас. пункт объединены)
const byFields = reactive({ region: '', city: '', street: '', house: '', flat: '' })

// Отслеживает, в каком поле сейчас находится пользователь — для умного автозаполнения
const activeField = ref<'region' | 'city' | 'street' | 'house' | 'flat' | null>(null)
// Флаг: пропустить следующий тик watch(byFields) — устанавливается в selectItem,
// чтобы программная запись полей не вызвала повторный fetch
const skipByFieldsFetch = ref(false)

watch(activeTab, () => {
  currentAbortController?.abort()
  currentAbortController = null
  query.value = ''
  results.value = []
  selectedItem.value = null
  activeIdx.value = 0
  listOpen.value = false
  searched.value = false
  demoFallback.value = false
  activeField.value = null
  byFields.region = ''; byFields.city = ''
  byFields.street = ''; byFields.house = ''; byFields.flat = ''
})

let debounceTimer: ReturnType<typeof setTimeout>
let currentAbortController: AbortController | null = null

onMounted(() => {
  // Watch single query input
  watch(query, (val) => {
    if (skipNextFetch.value) { skipNextFetch.value = false; return }
    if (isByFields.value) return
    currentAbortController?.abort()
    currentAbortController = null
    clearTimeout(debounceTimer)
    selectedItem.value = null
    copied.value = false
    activeIdx.value = 0
    if (val.trim().length < 2) { results.value = []; listOpen.value = false; searched.value = false; return }
    debounceTimer = setTimeout(fetchSuggestions, 180)
  }, { flush: 'sync' })

  // Watch by-fields form — реагируем только на поле, в котором сейчас курсор
  watch(byFields, () => {
    if (!isByFields.value) return
    if (!activeField.value) return
    // Программная запись из selectItem — пропускаем один тик
    if (skipByFieldsFetch.value) { skipByFieldsFetch.value = false; return }
    currentAbortController?.abort()
    currentAbortController = null
    clearTimeout(debounceTimer)
    selectedItem.value = null
    activeIdx.value = 0
    const val = byFields[activeField.value]?.trim() ?? ''
    if (val.length < 1) { results.value = []; listOpen.value = false; return }
    debounceTimer = setTimeout(fetchByFields, 250)
  }, { deep: true })

  onClickOutside(demoRef, () => { listOpen.value = false })

  // Первый экран показывает работающее демо: подставляем пример и сразу ищем.
  skipNextFetch.value = true
  query.value = placeholders.address
  fetchSuggestions()
})

// ===================== FETCH =====================
async function fetchSuggestions() {
  const tab = activeTab.value
  const q   = query.value.trim()
  if (!q || q.length < 2) return

  currentAbortController?.abort()
  currentAbortController = new AbortController()
  const signal = currentAbortController.signal

  loading.value = true
  try {
    const params = new URLSearchParams({ q, limit: '7' })
    const url = `/api/v1/suggest/${tab}?${params}`
    const headers: Record<string, string> = {}
    if (accessToken.value) headers['Authorization'] = `Bearer ${accessToken.value}`

    const res = await fetch(url, { signal, headers })
    if (!res.ok) throw new Error(`${res.status}`)
    const data = await res.json()

    if (signal.aborted) return
    results.value = extractResults(data, tab)
    demoFallback.value = false
    searched.value = true
    activeIdx.value = 0
    listOpen.value = results.value.length > 0
  } catch {
    if (signal.aborted) return
    // API недоступен — показываем сохранённый пример ответа с явной подписью.
    results.value = FIXTURES[fixtureKey(tab)] ?? []
    demoFallback.value = results.value.length > 0
    searched.value = true
    activeIdx.value = 0
    listOpen.value = results.value.length > 0
  } finally {
    if (!signal.aborted) loading.value = false
  }
}

async function fetchByFields() {
  const field = activeField.value
  if (!field) return
  const typedVal = byFields[field]?.trim()
  if (!typedVal) return

  currentAbortController?.abort()
  currentAbortController = new AbortController()
  const signal = currentAbortController.signal
  loading.value = true

  try {
    let url: string
    const headers: Record<string, string> = {}
    if (accessToken.value) headers['Authorization'] = `Bearer ${accessToken.value}`

    if (field === 'region') {
      // Для поля «Регион» — ищем строго уровень 1 ФИАС (субъекты РФ + города федерального значения)
      url = `/api/v1/suggest/address?${new URLSearchParams({ q: typedVal, limit: '20', from_level: '1', to_level: '1' })}`
    } else {
      // Для остальных полей — by-fields с зафиксированными верхними уровнями
      const params = new URLSearchParams({ limit: '10' })
      // Зафиксированные поля выше текущего
      if (byFields.region.trim()) params.set('region', byFields.region.trim())

      // Для федеральных городов (СПб, Москва, Севастополь) регион == город.
      // Улицы в таких городах хранятся с city=null, поэтому city/settlement НЕ передаём —
      // фильтрация идёт только по region.
      const isFederalCitySelected = byFields.city.trim() &&
        byFields.city.trim().toLowerCase() === byFields.region.trim().toLowerCase()

      if (field !== 'city' && byFields.city.trim() && !isFederalCitySelected) {
        params.set('city', byFields.city.trim())
        params.set('settlement', byFields.city.trim())
      }
      // Street — фильтр для house и flat (не только для city)
      if (field !== 'street' && byFields.street.trim())
        params.set('street', byFields.street.trim())
      // House — фильтр для flat
      if (field === 'flat' && byFields.house.trim())
        params.set('house', byFields.house.trim())
      // Текущее поле
      if (field === 'city')   { params.set('city', typedVal); params.set('settlement', typedVal) }
      if (field === 'street') params.set('street', typedVal)
      if (field === 'house')  params.set('house',  typedVal)
      if (field === 'flat')   params.set('flat',   typedVal)
      url = `/api/v1/suggest/address/by-fields?${params}`
    }

    const res = await fetch(url, { signal, headers })
    if (!res.ok) throw new Error(`${res.status}`)
    const data = await res.json()

    if (signal.aborted) return
    let raw = extractResults(data, 'address')

    // Дедупликация + выбор нужных данных по полю
    if (field === 'region') {
      const seen = new Set<string>()
      raw = raw.filter((item: any) => {
        const key = item?.data?.region
        if (!key || seen.has(key)) return false
        seen.add(key); return true
      })
    } else if (field === 'city') {
      const seen = new Set<string>()
      raw = raw.filter((item: any) => {
        const key = item?.data?.city || item?.data?.settlement
        if (!key || seen.has(key)) return false
        seen.add(key); return true
      })
    } else if (field === 'street') {
      // Дедупликация по street + settlement: "ул Школьная" в SPb и "ул Школьная" в п.Металлострой — разные улицы
      const seen = new Set<string>()
      raw = raw.filter((item: any) => {
        const d = item?.data
        const key = [d?.street, d?.settlement].filter(Boolean).join('|')
        if (!key || seen.has(key)) return false
        seen.add(key); return true
      })
    }

    results.value = raw
    searched.value = true
    activeIdx.value = 0
    listOpen.value = raw.length > 0
  } catch {
    if (signal.aborted) return
    results.value = []
    searched.value = true
    listOpen.value = false
  } finally {
    if (!signal.aborted) loading.value = false
  }
}

function extractResults(data: any, tab: TabKey): any[] {
  if (!data?.data) return []
  const raw = data.data
  if (tab === 'bank') return Array.isArray(raw?.suggestions) ? raw.suggestions : []
  return Array.isArray(raw) ? raw : []
}

function fixtureKey(tab: TabKey): string {
  return tab === 'address/by-fields' ? 'address' : tab
}

// ===================== SAVED EXAMPLES (fallback) =====================
const FIXTURES: Record<string, any[]> = {
  address: [
    {
      value: 'г Москва, ул Тверская, д 7',
      unrestricted_value: '125009, Россия, г Москва, ул Тверская, д 7',
      data: {
        country: 'Россия', country_iso_code: 'RU', postal_code: '125009',
        federal_district: 'Центральный', region_with_type: 'г Москва',
        city_with_type: 'г Москва', city_district: 'Тверской', capital_marker: '2',
        street_with_type: 'ул Тверская', house_type: 'д', house: '7',
        fias_id: '0c5b2444-70a0-4932-980c-b4dc0d3f02b5', fias_level: '8',
        kladr_id: '770000000000123', okato: '45286565000', oktmo: '45382000',
        tax_office: '7700', region_iso_code: 'RU-MOW', timezone: 'UTC+3',
        geo_lat: '55.761667', geo_lon: '37.609167',
        metro: [{ name: 'Тверская', line: 'Замоскворецкая', distance: 0.3, line_color: '2b7d2b' }],
      },
    },
    {
      value: 'г Москва, ул Тверская, д 7, стр 1',
      unrestricted_value: '125009, Россия, г Москва, ул Тверская, д 7, стр 1',
      data: {
        country: 'Россия', country_iso_code: 'RU', postal_code: '125009',
        federal_district: 'Центральный', region_with_type: 'г Москва',
        city_with_type: 'г Москва', city_district: 'Тверской', capital_marker: '2',
        street_with_type: 'ул Тверская', house_type: 'д', house: '7', block: '1',
        fias_id: '9b1f2d3a-4c5e-4f60-8a71-2b3c4d5e6f70', fias_level: '8',
        kladr_id: '770000000000124', okato: '45286565000', oktmo: '45382000',
        region_iso_code: 'RU-MOW', timezone: 'UTC+3',
        geo_lat: '55.761690', geo_lon: '37.609201',
        metro: [{ name: 'Тверская', line: 'Замоскворецкая', distance: 0.32, line_color: '2b7d2b' }],
      },
    },
    {
      value: 'г Москва, ул Тверская, д 9',
      unrestricted_value: '125009, Россия, г Москва, ул Тверская, д 9',
      data: {
        country: 'Россия', country_iso_code: 'RU', postal_code: '125009',
        federal_district: 'Центральный', region_with_type: 'г Москва',
        city_with_type: 'г Москва', city_district: 'Тверской', capital_marker: '2',
        street_with_type: 'ул Тверская', house_type: 'д', house: '9',
        fias_id: '1a2b3c4d-5e6f-4071-8293-a4b5c6d7e8f9', fias_level: '8',
        kladr_id: '770000000000125', okato: '45286565000', oktmo: '45382000',
        region_iso_code: 'RU-MOW', timezone: 'UTC+3',
        geo_lat: '55.762011', geo_lon: '37.609874',
        metro: [{ name: 'Тверская', line: 'Замоскворецкая', distance: 0.35, line_color: '2b7d2b' }],
      },
    },
  ],
  party: [
    {
      value: 'ООО «Ромашка»',
      data: {
        name: { full_with_opf: 'Общество с ограниченной ответственностью «Ромашка»', short_with_opf: 'ООО «Ромашка»' },
        inn: '7701234567', ogrn: '1027700123456', kpp: '770101001',
        type: 'LEGAL', category: 'SMALL',
        state: { status: 'ACTIVE', registration_date: '2002-11-04' },
        address: '125009, г Москва, ул Тверская, д 7',
        management: { post: 'Генеральный директор', name: 'Иванов Иван Иванович' },
        okveds: [{ code: '62.01', name: 'Разработка компьютерного программного обеспечения', main: true }],
        employees: { year: 2025, count: 42 },
      },
    },
  ],
  bank: [
    {
      value: 'ПАО СБЕРБАНК',
      data: {
        name: { full: 'Публичное акционерное общество «Сбербанк России»' },
        bic: '044525225', swift: 'SABRRUMM', inn: '7707083893',
        corrAccount: '30101810400000000225', opf: 'ПАО',
        address: { value: '117997, г Москва, ул Вавилова, д 19' },
        state: { status: 'ACTIVE' },
      },
    },
  ],
  fio: [
    { value: 'Иванов Иван Иванович', gender: 'MALE' },
    { value: 'Иванова Мария Петровна', gender: 'FEMALE' },
  ],
  metro: [
    { name: 'Тверская', line_name: 'Замоскворецкая', city: 'Москва' },
    { name: 'Пушкинская', line_name: 'Таганско-Краснопресненская', city: 'Москва' },
    { name: 'Чеховская', line_name: 'Серпуховско-Тимирязевская', city: 'Москва' },
  ],
  car: [
    { value: 'Toyota Camry', country: 'Япония' },
    { value: 'BMW 3 серии', country: 'Германия' },
  ],
  okved: [
    { value: 'Разработка компьютерного программного обеспечения', code: '62.01', section: 'J' },
    { value: 'Деятельность консультативная в области компьютерных технологий', code: '62.02', section: 'J' },
  ],
  oktmo: [
    { value: 'Москва', code: '45000000' },
    { value: 'Новосибирск', code: '50701000' },
  ],
  fms: [
    { value: 'ОУФМС России по г. Москве', code: '770-001' },
    { value: 'Отдел УФМС по району Тверской', code: '770-002' },
  ],
}

// ===================== LABELS =====================
function primaryLabel(item: any, tab: TabKey = activeTab.value): string {
  if (tab === 'metro') return cleanDisplay(item?.name) ?? ''
  // Адрес показываем ровно тем значением, которое вернул API, без пересборки
  // из отдельных полей: иначе UI расходится с JSON (contract REQ-1).
  if (tab === 'address' || tab === 'address/by-fields') {
    return cleanDisplay(item?.value) ?? cleanDisplay(item?.unrestricted_value) ?? ''
  }
  return cleanDisplay(item?.value) ?? ''
}

function secondaryLabel(item: any, tab: TabKey = activeTab.value): string | null {
  const d = item?.data
  // В режиме by-fields — контекст для понимания, где находится результат
  if (tab === 'address/by-fields') {
    switch (activeField.value) {
      case 'region': {
        // Показываем тип региона (обл / г / край)
        const parts = [d?.country].filter(Boolean)
        return parts.join(' · ') || null
      }
      case 'city': {
        // Регион как контекст
        return d?.region || null
      }
      case 'street': {
        // Показываем город и посёлок если есть: "г Санкт-Петербург, п Металлострой"
        const parts: string[] = []
        if (d?.city) parts.push(d.city)
        if (d?.settlement && d.settlement !== d.city) parts.push(d.settlement)
        return parts.join(', ') || null
      }
      case 'house': {
        return [d?.city || d?.settlement].filter(Boolean).join(', ') || null
      }
      default: return null
    }
  }
  switch (tab) {
    case 'address': {
      const parts: string[] = []
      const postal = cleanDisplay(d?.postal_code)
      const metroName = cleanDisplay(d?.metro?.[0]?.name)
      if (postal) parts.push(postal)
      if (metroName) {
        const distance = d?.metro?.[0]?.distance
        parts.push(`${distance != null ? Number(distance).toFixed(1) : '?'} км до м. ${metroName}`)
      } else {
        const place = cleanDisplay(d?.city) ?? cleanDisplay(d?.settlement) ?? cleanDisplay(d?.region)
        if (place) parts.push(place)
      }
      return parts.join(' · ') || null
    }
    case 'party': {
      const parts: string[] = []
      if (d?.inn) parts.push(`ИНН ${d.inn}`)
      if (d?.state?.status === 'ACTIVE') parts.push('действующая')
      else if (d?.state?.status) parts.push('недействующая')
      return parts.join(' · ') || null
    }
    case 'bank': {
      const parts: string[] = []
      if (d?.bic) parts.push(`БИК ${d.bic}`)
      if (d?.address?.value) parts.push(d.address.value.split(',')[0].trim())
      return parts.join(' · ') || null
    }
    case 'fio':
      return item?.gender === 'MALE' ? 'муж.' : item?.gender === 'FEMALE' ? 'жен.' : null
    case 'fio/surname': case 'fio/name': case 'fio/patronymic':
      return item?.partOfSpeech ? String(item.partOfSpeech).toLowerCase() : null
    case 'metro':
      return [item?.line_name, item?.city].filter(Boolean).join(' · ') || null
    case 'car':
      return item?.country || null
    case 'okved':
      return [item?.code, item?.section].filter(Boolean).join(' · ') || null
    case 'oktmo': case 'fms':
      return item?.code || null
    default:
      return null
  }
}

// ===================== SELECTION =====================
const displayItem = computed(() => {
  if (selectedItem.value) return selectedItem.value
  if (listOpen.value && results.value.length) return results.value[activeIdx.value] ?? null
  return null
})

const resultFields = computed(() => displayItem.value ? detailFields(displayItem.value, activeTab.value) : [])

function selectItem(item: any, idx: number) {
  selectedItem.value = item
  activeIdx.value    = idx
  results.value      = []
  listOpen.value     = false
  copied.value       = false
  currentAbortController?.abort()
  currentAbortController = null
  clearTimeout(debounceTimer)

  if (activeTab.value === 'address/by-fields') {
    const d = item?.data
    if (d) {
      const isFederalCity = d.region_type === 'г'
      // Запрещаем watch запускать fetch — мы сами программно меняем поля
      skipByFieldsFetch.value = true

      switch (activeField.value) {
        case 'region':
          byFields.region = d.region ?? ''
          // Города федерального значения (СПб, Москва): регион == город
          if (isFederalCity) byFields.city = d.region ?? ''
          byFields.street = ''
          byFields.house  = ''
          byFields.flat   = ''
          break

        case 'city':
          // Авто-заполняем регион из выбранного города
          if (d.region) byFields.region = d.region
          byFields.city   = d.city || d.city_with_type?.replace(/^(г|пгт|с|д|п)\s+/, '') || d.settlement || ''
          byFields.street = ''
          byFields.house  = ''
          byFields.flat   = ''
          break

        case 'street':
          // Авто-заполняем регион и город при выборе улицы.
          // Предпочитаем settlement (п Металлострой > г Санкт-Петербург) — иначе при поиске домов
          // нельзя отличить "ул Школьная в п Металлострой" от "ул Школьная в главном городе".
          if (d.region) byFields.region = d.region
          byFields.city   = d.settlement || d.city || ''
          byFields.street = d.street ?? ''
          byFields.house  = ''
          byFields.flat   = ''
          break

        case 'house':
          // Авто-заполняем регион, город и улицу при выборе дома.
          // Аналогично: settlement важнее city для точной фильтрации квартир.
          if (d.region) byFields.region = d.region
          byFields.city   = d.settlement || d.city || ''
          if (d.street) byFields.street = d.street
          byFields.house = d.house ?? ''
          byFields.flat  = ''
          break

        case 'flat':
          byFields.flat = d.flat ?? ''
          break

        default:
          byFields.region = d.region ?? ''
          byFields.city   = d.city || (isFederalCity ? d.region : '') || d.settlement || ''
          byFields.street = d.street ?? ''
          byFields.house  = d.house  ?? ''
          byFields.flat   = d.flat   ?? ''
      }
    }
    // В by-fields режиме query не используется
    return
  }

  // Обычный режим
  skipNextFetch.value = true
  query.value = primaryLabel(item, activeTab.value)
}

function clearSelection() {
  selectedItem.value = null
  copied.value = false
}

async function copyJson() {
  if (!displayItem.value) return
  try {
    await navigator.clipboard.writeText(JSON.stringify(displayItem.value, null, 2))
    copied.value = true
    setTimeout(() => { copied.value = false }, 2000)
  } catch { /* clipboard недоступен — кнопка просто не подтверждает */ }
}

// ===================== KEYBOARD =====================
const activeOptionId = computed(() =>
  listOpen.value && results.value.length ? `sg-opt-${activeIdx.value}` : undefined
)

function onInputKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    if (listOpen.value) {
      listOpen.value = false
      e.preventDefault()
    }
    return
  }
  if (!results.value.length) return
  if (e.key === 'ArrowDown') {
    e.preventDefault()
    listOpen.value = true
    activeIdx.value = (activeIdx.value + 1) % results.value.length
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    listOpen.value = true
    activeIdx.value = (activeIdx.value - 1 + results.value.length) % results.value.length
  } else if (e.key === 'Home') {
    if (!listOpen.value) return
    e.preventDefault()
    activeIdx.value = 0
  } else if (e.key === 'End') {
    if (!listOpen.value) return
    e.preventDefault()
    activeIdx.value = results.value.length - 1
  } else if (e.key === 'Enter') {
    if (!listOpen.value) return
    const item = results.value[activeIdx.value]
    if (item) {
      e.preventDefault()
      selectItem(item, activeIdx.value)
    }
  }
}

const tabEls = ref<Array<HTMLButtonElement | null>>([])
function setTabEl(el: any, i: number) { tabEls.value[i] = el as HTMLButtonElement | null }

function selectTab(key: TabKey) {
  activeTab.value = key
}

function onTabKeydown(e: KeyboardEvent, i: number) {
  const arrows: Record<string, number> = {
    ArrowRight: (i + 1) % tabs.length,
    ArrowLeft: (i - 1 + tabs.length) % tabs.length,
    Home: 0,
    End: tabs.length - 1,
  }
  const next = arrows[e.key]
  if (next === undefined) return
  e.preventDefault()
  selectTab(tabs[next].key)
  nextTick(() => tabEls.value[next]?.focus())
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function pickType(tab: TabKey) {
  selectTab(tab)
  nextTick(() => {
    demoRef.value?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' })
  })
}

// ===================== STATUS =====================
const statusText = computed(() => {
  if (loading.value) return 'Ищем варианты…'
  if (isByFields.value) {
    if (!activeField.value) return 'Заполните поля — подсказки появятся по мере ввода'
    if (listOpen.value) return `Найдено: ${results.value.length}`
    if (searched.value) return 'Ничего не найдено — уточните запрос'
    return 'Начните вводить значение'
  }
  if (listOpen.value) return `Найдено: ${results.value.length}`
  if (searched.value) return 'Ничего не найдено — измените запрос'
  if (query.value.trim().length < 2) return 'Введите минимум 2 символа'
  return 'Готово к поиску — нажмите Enter'
})

const demoEndpoint = computed(() => {
  switch (activeTab.value) {
    case 'address/by-fields': return 'GET /v1/suggest/address/by-fields'
    case 'address': return 'GET /v1/suggest/address'
    case 'party':   return 'GET /v1/suggest/party'
    case 'bank':    return 'GET /v1/suggest/bank'
    case 'fio':     return 'GET /v1/suggest/fio'
    case 'metro':   return 'GET /v1/suggest/metro'
    case 'car':     return 'GET /v1/suggest/car'
    case 'okved':   return 'GET /v1/suggest/okved'
    case 'oktmo':   return 'GET /v1/suggest/oktmo'
    case 'fms':     return 'GET /v1/suggest/fms'
    default:        return `GET /v1/suggest/${activeTab.value}`
  }
})

// ===================== TYPES / CONTENT =====================
interface TypeCard { key: string; tab?: TabKey; name: string; endpoint: string; desc: string; short: string; doc?: string }

const types: TypeCard[] = [
  { key: 'address',      tab: 'address',           name: 'Адрес строкой',   endpoint: '/v1/suggest/address',           desc: 'Город, улица, дом, квартира — свободный ввод',              short: 'АД', doc: '/docs/suggest-address' },
  { key: 'by-fields',    tab: 'address/by-fields', name: 'Адрес по полям',  endpoint: '/v1/suggest/address/by-fields', desc: 'Каскадный поиск: регион → город → улица → дом',              short: 'ПО', doc: '/docs/suggest-address' },
  { key: 'party',        tab: 'party',             name: 'Компании',        endpoint: '/v1/suggest/party',             desc: 'По ИНН, ОГРН и названию из ЕГРЮЛ',                            short: 'КО', doc: '/docs/suggest-party' },
  { key: 'bank',         tab: 'bank',              name: 'Банки',           endpoint: '/v1/suggest/bank',              desc: 'БИК, SWIFT и название из справочника ЦБ',                     short: 'БА', doc: '/docs/suggest-bank' },
  { key: 'fio',          tab: 'fio',               name: 'ФИО',             endpoint: '/v1/suggest/fio',               desc: 'Полное имя с определением пола',                              short: 'ФИ', doc: '/docs/suggest-fio' },
  { key: 'metro',        tab: 'metro',             name: 'Метро',           endpoint: '/v1/suggest/metro',             desc: 'Станции с линией и координатами',                             short: 'МЕ', doc: '/docs/suggest-metro' },
  { key: 'car',          tab: 'car',               name: 'Авто',            endpoint: '/v1/suggest/car',               desc: 'Марки и модели автомобилей',                                  short: 'АВ' },
  { key: 'okved',        tab: 'okved',             name: 'ОКВЭД',           endpoint: '/v1/suggest/okved',             desc: 'Коды видов экономической деятельности',                       short: 'ОК', doc: '/docs/suggest-okved' },
  { key: 'oktmo',        tab: 'oktmo',             name: 'ОКТМО',           endpoint: '/v1/suggest/oktmo',             desc: 'Коды территорий муниципальных образований',                   short: 'МО', doc: '/docs/suggest-oktmo' },
  { key: 'fms',          tab: 'fms',               name: 'ФМС',             endpoint: '/v1/suggest/fms',               desc: 'Подразделения МВД для паспортных данных',                     short: 'ФМ', doc: '/docs/suggest-fms' },
]

const useCases = [
  { title: 'Регистрация и оформление заказа', desc: 'Меньше ошибок в формах — выше конверсия: адрес и ФИО подставляются из подсказок.' },
  { title: 'Заполнение договоров и счетов',   desc: 'Реквизиты компании по одному ИНН — без ручной перепечатки из ЕГРЮЛ.' },
  { title: 'KYC и проверка контрагентов',     desc: 'Подсказка по компании сразу отдаёт статус, адрес и руководителя.' },
  { title: 'Доставка и логистика',            desc: 'Адреса с координатами и индексом — для расчёта зон доставки.' },
]

const codeRequest = `curl "https://api.apihub.ru/v1/suggest/address?q=\\
Москва%2C%20Тверская%207&limit=3" \\
  -H "Authorization: Bearer $APIHUB_API_KEY"`

const codeResponse = `{
  "success": true,
  "data": [
    {
      "value": "г Москва, ул Тверская, д 7",
      "unrestricted_value": "125009, Россия, г Москва, ул Тверская, д 7",
      "data": {
        "postal_code": "125009",
        "region_with_type": "г Москва",
        "city_with_type": "г Москва",
        "street_with_type": "ул Тверская",
        "house_type": "д",
        "house": "7",
        "fias_id": "0c5b2444-…",
        "geo_lat": "55.761667",
        "geo_lon": "37.609167"
      }
    }
  ],
  "requestId": "3f9c1a7e"
}`

// ===================== DETAIL FIELDS =====================
function cleanDisplay(value: any): string | null {
  if (value === null || value === undefined) return null
  if (typeof value === 'string') {
    const s = value.trim()
    if (!s || /\b(null|undefined)\b/i.test(s)) return null
    return s
  }
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  return null
}

function displayValue(value: any): string | null {
  const scalar = cleanDisplay(value)
  if (scalar !== null) return scalar
  if (Array.isArray(value)) {
    const parts = value
      .map(displayValue)
      .filter((part): part is string => part !== null)
    return parts.length ? parts.join(', ') : null
  }
  if (value && typeof value === 'object') {
    const json = JSON.stringify(value)
    return json && json !== '{}' ? json : null
  }
  return null
}

const FIAS_LEVEL_LABELS: Record<string, string> = {
  '0': 'страна', '1': 'регион', '3': 'район', '4': 'город',
  '5': 'район города', '6': 'населенный пункт', '7': 'улица',
  '8': 'дом', '9': 'квартира', '65': 'планировочная структура',
  '75': 'земельный участок',
}

const TIMEZONE_LABELS: Record<string, string> = {
  'UTC+2': 'Калининградское время (UTC+2)',
  'UTC+3': 'Московское время (UTC+3)',
  'UTC+4': 'Самарское время (UTC+4)',
  'UTC+5': 'Екатеринбургское время (UTC+5)',
  'UTC+6': 'Омское время (UTC+6)',
  'UTC+7': 'Красноярское время (UTC+7)',
  'UTC+8': 'Иркутское время (UTC+8)',
  'UTC+9': 'Якутское время (UTC+9)',
  'UTC+10': 'Владивостокское время (UTC+10)',
  'UTC+11': 'Магаданское время (UTC+11)',
  'UTC+12': 'Камчатское время (UTC+12)',
}

function withType(type: any, value: any): string | null {
  const v = cleanDisplay(value)
  if (!v) return null
  const t = cleanDisplay(type)
  return t ? `${t} ${v}` : v
}

function flatWithType(type: any, value: any): string | null {
  const v = cleanDisplay(value)
  if (!v) return null
  const t = cleanDisplay(type)
  if (!t || t === 'кв' || t === 'квартира') return v
  return `${t} ${v}`
}

function fiasLevelLabel(level: any): string | null {
  if (level == null) return null
  return FIAS_LEVEL_LABELS[String(level)] ?? null
}

function timezoneLabel(value: any): string | null {
  const tz = cleanDisplay(value)
  if (!tz) return null
  return TIMEZONE_LABELS[tz] ?? tz
}

function coordinateKind(level: any): string {
  const key = level == null ? '' : String(level)
  if (key === '1') return 'регион'
  if (key === '4') return 'город'
  if (key === '6') return 'населенный пункт'
  if (key === '7') return 'улица'
  if (key === '8' || key === '9') return 'точные'
  if (key === '65') return 'планировочная структура'
  return ''
}

function addressFields(item: any) {
  const d = item?.data
  if (!d) return []
  const fields: any[] = []
  const core = (label: string, value: any, opts: any = {}) => {
    fields.push({ label, value: displayValue(value) ?? '—', ...opts })
  }
  const optional = (label: string, value: any, opts: any = {}) => {
    const v = displayValue(value)
    if (v !== null) fields.push({ label, value: v, ...opts })
  }

  fields.push({ label: 'Адрес по частям', type: 'section' })
  core('Страна', d.country ?? 'Россия')
  core('Индекс', d.postal_code)
  core('Фед. округ', d.federal_district)
  core('Регион', d.region_with_type ?? d.region)
  core('Район', d.city_district ?? d.area)

  let place = cleanDisplay(d.city_with_type) ?? cleanDisplay(d.settlement_with_type)
  const placeNotes: string[] = []
  if (String(d.capital_marker) === '2') placeNotes.push('центр региона')
  else if (String(d.capital_marker) === '1') placeNotes.push('центр района')
  if (Array.isArray(d.history_values) && d.history_values.length) {
    const history = d.history_values.map(cleanDisplay).filter(Boolean)
    if (history.length) placeNotes.push(`бывш. ${history.join(', ')}`)
  }
  if (placeNotes.length) place = [place, ...placeNotes].filter(Boolean).join(' · ')
  core('Город / н.п.', place)
  core('Улица', d.street_with_type ?? d.street)
  core('Дом', withType(d.house_type, d.house))
  core('Корпус', withType(d.block_type, d.block))

  const flat = flatWithType(d.flat_type, d.flat)
  const flatArea = d.flat_area != null ? `${Number(d.flat_area).toFixed(1)} м²` : null
  core('Квартира', flat ? [flat, flatArea].filter(Boolean).join(' · ') : flatArea)

  fields.push({ label: 'Дополнительная информация', type: 'section' })
  const actuality = String(d.fias_actuality_state)
  const actualitySuffix = actuality === '0' ? ' (актуальный)'
    : actuality === '99' ? ' (удалён)' : ''
  optional('Код ФИАС (ГАР)', d.fias_id ? `${d.fias_id}${actualitySuffix}` : null)
  optional('Часовой пояс', timezoneLabel(d.timezone))

  const metro = Array.isArray(d.metro) ? d.metro[0] : null
  if (metro) {
    const name = cleanDisplay(metro.name)
    if (name) {
      const distance = metro.distance != null ? `${Number(metro.distance).toFixed(1)} км` : null
      optional('Ближайшее метро', distance ? `${name} (${distance})` : name, {
        color: metro.line_color ? `#${metro.line_color}` : undefined,
      })
    }
  }

  optional('Кадастровый номер', d.flat_cadnum ?? d.house_cadnum)
  const level = d.fias_level
  const levelLabel = fiasLevelLabel(level)
  optional('Уровень по ФИАС', level != null
    ? `${level}${levelLabel ? ` (${levelLabel})` : ''}`
    : null)
  if (d.geo_lat != null && d.geo_lon != null) {
    const kind = coordinateKind(level)
    optional('Геокоординаты', `${d.geo_lat}, ${d.geo_lon}${kind ? ` (${kind})` : ''}`, {
      href: `https://maps.yandex.ru/?text=${d.geo_lat},${d.geo_lon}`,
    })
  }
  optional('ISO-код', d.region_iso_code
    ? `${d.country_iso_code} / ${d.region_iso_code}`
    : d.country_iso_code)
  optional('Geoname ID', d.geoname_id)
  optional('Код КЛАДР', d.kladr_id)
  optional('Код ОКАТО', d.okato)
  optional('Код ОКТМО', d.oktmo)
  optional('Код ИФНС', d.tax_office)

  return fields
}

function partyFields(item: any) {
  const d = item?.data
  if (!d) return []
  const mgmt = [d.management?.post, d.management?.name].filter(Boolean).join(': ')
  const fmtMoney = (v: any) => v != null ? Number(v).toLocaleString('ru-RU') + ' ₽' : null
  const fmtNum   = (v: any) => v != null ? Number(v).toLocaleString('ru-RU') : null
  const mainOkved = d.okveds?.find((o: any) => o.main)
  const otherOkveds = (d.okveds ?? []).filter((o: any) => !o.main)

  const rows: any[] = [
    { label: 'Общие сведения', type: 'section' },
    { label: 'Название',         value: d.name?.full_with_opf ?? item.value, wide: true },
    { label: 'Краткое',          value: d.name?.short_with_opf },
    { label: 'ИНН',              value: d.inn },
    { label: 'ОГРН',             value: d.ogrn },
    { label: 'КПП',              value: d.kpp },
    { label: 'Тип',              value: d.type === 'INDIVIDUAL' ? 'ИП (Индивидуальный предприниматель)' : d.type === 'LEGAL' ? 'ЮЛ (Юридическое лицо)' : d.type },
    { label: 'Категория МСП',    value: d.category === 'MICRO' ? 'Микро' : d.category === 'SMALL' ? 'Малое' : d.category === 'MEDIUM' ? 'Среднее' : d.category },
    { label: 'Статус',           value: d.state?.status === 'ACTIVE' ? '✓ Действующая' : d.state?.status },
    { label: 'Дата регистрации', value: d.state?.registration_date },
    { label: 'Адрес',            value: d.address, wide: true },
    { label: 'Руководитель',     value: mgmt || null },
  ]

  // ОКВЭД
  if (mainOkved || d.okved) {
    rows.push({ label: 'ОКВЭД', type: 'section' })
    rows.push({ label: 'Основной код',   value: mainOkved?.code ?? d.okved })
    if (mainOkved?.name) rows.push({ label: 'Вид деятельности', value: mainOkved.name, wide: true })
    if (otherOkveds.length) {
      rows.push({
        label: `Дополнительные (${otherOkveds.length})`,
        value: otherOkveds.map((o: any) => o.name ? `${o.code} — ${o.name}` : o.code).join('\n'),
        wide: true,
        pre: true,
      })
    }
  }

  // Финансы (BFO)
  if (d.finance) {
    const f = d.finance
    rows.push({ label: `Финансы (${f.year ?? ''})`, type: 'section' })
    if (f.income  != null) rows.push({ label: 'Выручка',        value: fmtMoney(f.income) })
    if (f.expense != null) rows.push({ label: 'Расходы',        value: fmtMoney(f.expense) })
    if (f.profit  != null) rows.push({ label: 'Прибыль/убыток', value: fmtMoney(f.profit) })
  }

  // Налоги (paytax)
  if (d.taxes) {
    const t = d.taxes
    rows.push({ label: `Налоги (${t.year ?? ''})`, type: 'section' })
    if (t.total != null) rows.push({ label: 'Всего уплачено', value: fmtMoney(t.total) })
    const bt = t.by_type
    if (bt) {
      if (bt.vat        != null) rows.push({ label: 'НДС',             value: fmtMoney(bt.vat) })
      if (bt.profit_tax != null) rows.push({ label: 'Налог на прибыль',value: fmtMoney(bt.profit_tax) })
      if (bt.ndfl       != null) rows.push({ label: 'НДФЛ',            value: fmtMoney(bt.ndfl) })
      if (bt.property   != null) rows.push({ label: 'Имущество',       value: fmtMoney(bt.property) })
      if (bt.transport  != null) rows.push({ label: 'Транспортный',    value: fmtMoney(bt.transport) })
      if (bt.social     != null) rows.push({ label: 'Соц. взносы',     value: fmtMoney(bt.social) })
    }
  }

  // Сотрудники (СНР)
  if (d.employees) {
    const e = d.employees
    rows.push({ label: `Сотрудники (${e.year ?? ''})`, type: 'section' })
    if (e.count    != null) rows.push({ label: 'Численность',   value: fmtNum(e.count) + ' чел.' })
    if (e.tax_modes?.length) rows.push({ label: 'Налоговые режимы', value: e.tax_modes.join(', ') })
  }

  // Задолженности (Деталь АМ)
  if (d.debt) {
    const db = d.debt
    rows.push({ label: `Долги (на ${db.as_of ?? '—'})`, type: 'section' })
    if (db.tax     != null) rows.push({ label: 'Недоимка по налогам', value: fmtMoney(db.tax) })
    if (db.penalty != null) rows.push({ label: 'Пени',                value: fmtMoney(db.penalty) })
    if (db.fine    != null) rows.push({ label: 'Штрафы',              value: fmtMoney(db.fine) })
    if (db.total   != null) rows.push({ label: 'Итого долг',          value: fmtMoney(db.total) })
  }

  return rows.filter(f => f.type === 'section' || f.value)
}

function bankFields(item: any) {
  const d = item?.data
  if (!d) return []
  return [
    { label: 'Название',   value: d.name?.full ?? item.value },
    { label: 'БИК',        value: d.bic },
    { label: 'SWIFT',      value: d.swift },
    { label: 'ИНН',        value: d.inn },
    { label: 'Корсчёт',    value: d.corrAccount },
    { label: 'ОПФ',        value: d.opf },
    { label: 'Адрес',      value: d.address?.value, wide: true },
    { label: 'Статус',     value: d.state?.status },
  ].filter(f => f.value)
}

function detailFields(item: any, tab: TabKey) {
  if (tab === 'address' || tab === 'address/by-fields') return addressFields(item)
  if (tab === 'party')   return partyFields(item)
  if (tab === 'bank')    return bankFields(item)
  return []
}
</script>

<template>
  <section class="sg">
    <div class="container">

      <!-- HERO -->
      <div class="sg-hero">
        <span class="sg-eyebrow">Подсказки · 13 типов</span>
        <h1 class="sg-h1">Автозаполнение адресов, компаний, банков и ФИО</h1>
        <p class="sg-lead">
          Один запрос — готовые варианты в выпадающем списке. Адреса из ГАР/ФИАС,
          компании из ЕГРЮЛ, банки из справочника ЦБ. JSON без SDK.
        </p>
      </div>

      <!-- DEMO -->
      <div ref="demoRef" id="demo" class="sg-demo">
        <div class="sg-demo__bar">
          <div class="sg-tabs" role="tablist" aria-label="Тип подсказок">
            <button
              v-for="(t, i) in tabs"
              :id="`sg-tab-${i}`"
              :key="t.key"
              :ref="el => setTabEl(el, i)"
              type="button"
              role="tab"
              class="sg-tab"
              :class="{ 'sg-tab--active': activeTab === t.key }"
              :aria-selected="activeTab === t.key"
              :tabindex="activeTab === t.key ? 0 : -1"
              aria-controls="sg-tabpanel"
              @click="selectTab(t.key)"
              @keydown="onTabKeydown($event, i)"
            >
              {{ t.label }}
            </button>
          </div>
        </div>

        <div
          id="sg-tabpanel"
          class="sg-demo__body"
          role="tabpanel"
          :aria-labelledby="`sg-tab-${activeTabIndex}`"
          tabindex="0"
        >
          <!-- By-fields form -->
          <template v-if="isByFields">
            <div class="sg-fields">
              <div class="sg-fields__col">
                <label class="sg-label" for="sg-region">Регион</label>
                <input
                  id="sg-region"
                  v-model="byFields.region"
                  class="sg-input sg-input--field"
                  placeholder="Санкт-Петербург"
                  autocomplete="off"
                  @focus="activeField = 'region'"
                />
              </div>
              <div class="sg-fields__col">
                <label class="sg-label" for="sg-city">Город / нас. пункт</label>
                <input
                  id="sg-city"
                  v-model="byFields.city"
                  class="sg-input sg-input--field"
                  placeholder="Москва"
                  autocomplete="off"
                  @focus="activeField = 'city'"
                />
              </div>
              <div class="sg-fields__col sg-fields__col--street">
                <label class="sg-label" for="sg-street">Улица</label>
                <input
                  id="sg-street"
                  v-model="byFields.street"
                  class="sg-input sg-input--field"
                  placeholder="Ленина"
                  autocomplete="off"
                  @focus="activeField = 'street'"
                />
              </div>
              <div class="sg-fields__col sg-fields__col--narrow">
                <label class="sg-label" for="sg-house">Дом</label>
                <input
                  id="sg-house"
                  v-model="byFields.house"
                  class="sg-input sg-input--field"
                  placeholder="5"
                  autocomplete="off"
                  @focus="activeField = 'house'"
                />
              </div>
              <div class="sg-fields__col sg-fields__col--narrow">
                <label class="sg-label" for="sg-flat">Кв.</label>
                <input
                  id="sg-flat"
                  v-model="byFields.flat"
                  class="sg-input sg-input--field"
                  placeholder="12"
                  autocomplete="off"
                  @focus="activeField = 'flat'"
                />
              </div>
            </div>
          </template>

          <!-- Single query input -->
          <template v-else>
            <div class="sg-field">
              <label class="sg-sr-only" for="sg-query">Поисковый запрос</label>
              <svg class="sg-field__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>
              </svg>
              <input
                id="sg-query"
                v-model="query"
                class="sg-input sg-input--main"
                type="text"
                role="combobox"
                aria-autocomplete="list"
                aria-controls="sg-listbox"
                :aria-expanded="listOpen && results.length > 0"
                :aria-activedescendant="activeOptionId"
                aria-describedby="sg-status"
                :placeholder="placeholders[activeTab]"
                autocomplete="off"
                spellcheck="false"
                @keydown="onInputKeydown"
                @focus="listOpen = results.length > 0"
              />
              <span v-if="loading" class="sg-spinner" aria-hidden="true" />
            </div>
          </template>

          <!-- Results list -->
          <ul
            v-if="listOpen && results.length"
            id="sg-listbox"
            class="sg-list"
            role="listbox"
            :aria-label="`Подсказки: ${activeTabLabel}`"
          >
            <li
              v-for="(s, i) in results"
              :id="`sg-opt-${i}`"
              :key="i"
              class="sg-item"
              :class="{ 'sg-item--active': i === activeIdx }"
              role="option"
              :aria-selected="i === activeIdx"
              @mousedown.prevent="selectItem(s, i)"
              @mouseenter="activeIdx = i"
            >
              <span class="sg-item__num" aria-hidden="true">{{ i + 1 }}</span>
              <span class="sg-item__body">
                <span class="sg-item__primary">{{ primaryLabel(s) }}</span>
                <span v-if="secondaryLabel(s)" class="sg-item__secondary">{{ secondaryLabel(s) }}</span>
              </span>
              <svg class="sg-item__arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="m9 18 6-6-6-6"/>
              </svg>
            </li>
          </ul>

          <!-- Live status -->
          <p id="sg-status" class="sg-status" role="status" aria-live="polite">{{ statusText }}</p>

          <p v-if="demoFallback" class="sg-note">
            API сейчас недоступен — показан сохранённый пример ответа.
          </p>

          <!-- Response details -->
          <div v-if="displayItem && resultFields.length" class="sg-result">
            <div class="sg-result__head">
              <span class="sg-result__title">Ответ API</span>
              <span v-if="demoFallback" class="sg-badge">демо-пример</span>
              <button type="button" class="sg-mini" @click="copyJson">
                {{ copied ? 'Скопировано' : 'Скопировать JSON' }}
              </button>
              <button
                v-if="selectedItem"
                type="button"
                class="sg-mini sg-mini--close"
                aria-label="Закрыть разбор ответа"
                @click="clearSelection"
              >
                ✕
              </button>
            </div>
            <div class="sg-result__grid">
              <template v-for="f in resultFields" :key="f.label">
                <div v-if="f.type === 'section'" class="sg-result__section">{{ f.label }}</div>
                <div v-else class="sg-result__row" :class="{ 'sg-result__row--wide': f.wide }">
                  <span class="sg-result__label">
                    <span v-if="f.color" class="sg-metro-dot" :style="{ background: f.color }" />
                    {{ f.label }}
                  </span>
                  <span v-if="f.pre" class="sg-result__value sg-result__value--pre">{{ f.value }}</span>
                  <a v-else-if="f.href" class="sg-result__value sg-result__value--link" :href="f.href" target="_blank" rel="noopener">{{ f.value }}</a>
                  <span v-else class="sg-result__value">{{ f.value }}</span>
                </div>
              </template>
            </div>
          </div>
        </div>

        <div class="sg-demo__foot">
          <span>Эндпоинт: <code>{{ demoEndpoint }}</code></span>
          <span v-if="demoFallback">пример ответа, не живой запрос</span>
          <span v-else>живой запрос через API</span>
        </div>
      </div>

      <!-- CTA + FACTS -->
      <div class="sg-actions">
        <button type="button" class="sg-btn sg-btn--warm" @click="openSignup">Начать бесплатно</button>
        <NuxtLink to="/docs/suggest-address" class="sg-btn sg-btn--ghost">Документация</NuxtLink>
      </div>
      <p class="sg-micro">10 000 запросов в день бесплатно · без карты · ключ за минуту</p>

      <ul class="sg-facts">
        <li class="sg-fact"><b>13</b><span>типов подсказок в одной подписке</span></li>
        <li class="sg-fact"><b>10 000</b><span>запросов в день на бесплатном тарифе</span></li>
        <li class="sg-fact"><b>JSON</b><span>HTTP-ответ, без SDK и зависимостей</span></li>
        <li class="sg-fact"><b>99.8%</b><span>uptime по SLA</span></li>
      </ul>

      <!-- TYPES -->
      <section class="sg-section" aria-labelledby="sg-types-title">
        <h2 id="sg-types-title" class="sg-h2">13 типов подсказок</h2>
        <p class="sg-section__lead">
          Выберите тип — демо выше переключится на него. Полные описания полей —
          <NuxtLink to="/docs/suggest-address" class="sg-link">в документации</NuxtLink>.
        </p>
        <div class="sg-types">
          <button
            v-for="t in types"
            :key="t.key"
            type="button"
            class="sg-type"
            :class="{ 'sg-type--active': t.tab && activeTab === t.tab }"
            @click="t.tab ? pickType(t.tab) : undefined"
          >
            <span class="sg-type__top">
              <span class="sg-type__ico" aria-hidden="true">{{ t.short }}</span>
              <code class="sg-type__endpoint">{{ t.endpoint }}</code>
            </span>
            <span class="sg-type__name">{{ t.name }}</span>
            <span class="sg-type__desc">{{ t.desc }}</span>
            <span class="sg-type__cta">{{ t.tab ? 'Попробовать в демо →' : 'Документация →' }}</span>
          </button>
        </div>
      </section>

      <!-- CODE -->
      <section class="sg-section" aria-labelledby="sg-code-title">
        <h2 id="sg-code-title" class="sg-h2">HTTP, JSON. Без SDK</h2>
        <p class="sg-section__lead">
          Подсказки — обычный GET-запрос. Ответ приходит в том же JSON, который вы видите в демо.
        </p>
        <div class="sg-code">
          <div class="sg-code__panel">
            <div class="sg-code__label">Запрос</div>
            <pre tabindex="0" role="region" aria-label="Пример запроса"><code>{{ codeRequest }}</code></pre>
          </div>
          <div class="sg-code__panel">
            <div class="sg-code__label">Ответ</div>
            <pre tabindex="0" role="region" aria-label="Пример ответа"><code>{{ codeResponse }}</code></pre>
          </div>
        </div>
      </section>

      <!-- USE CASES -->
      <section class="sg-section" aria-labelledby="sg-usecases-title">
        <h2 id="sg-usecases-title" class="sg-h2">Кому пригодится</h2>
        <div class="sg-usecases">
          <div v-for="u in useCases" :key="u.title" class="sg-usecase">
            <h3>{{ u.title }}</h3>
            <p>{{ u.desc }}</p>
          </div>
        </div>
      </section>

      <!-- FINAL CTA -->
      <div class="sg-final">
        <h2 class="sg-h2">10 000 запросов в день бесплатно</h2>
        <p class="sg-final__lead">
          Подключите подсказки к формам за один вечер: ключ, эндпоинт и JSON-ответ.
          Понадобится больше — тарифы от 9 900 ₽ в год.
        </p>
        <div class="sg-actions sg-actions--tight">
          <button type="button" class="sg-btn sg-btn--warm" @click="openSignup">Начать бесплатно</button>
          <NuxtLink to="/pricing" class="sg-btn sg-btn--ghost">Тарифы</NuxtLink>
        </div>
      </div>

    </div>
  </section>
</template>

<style scoped>
/* ═══════════════════════════════════════════════
   SUGGESTIONS PAGE — demo-first
   ═══════════════════════════════════════════════ */

.sg {
  padding: 40px 0 72px;
}

/* ── Hero ── */
.sg-hero {
  max-width: 820px;
  margin: 0 auto 28px;
  text-align: center;
}

.sg-eyebrow {
  display: inline-block;
  margin-bottom: 14px;
  padding: 5px 12px;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--brand);
  background: var(--brand-bg);
  border: 1px solid var(--brand-200);
  border-radius: 999px;
}

.sg-h1 {
  margin-bottom: 14px;
  font-size: clamp(2rem, 4.2vw, 3.4rem);
  line-height: 1.06;
  letter-spacing: -0.03em;
  font-weight: 800;
  color: var(--text);
  text-wrap: balance;
}

.sg-lead {
  margin: 0 auto;
  max-width: 62ch;
  font-size: 17px;
  line-height: 1.6;
  color: var(--text-soft);
}

/* ── Demo card ── */
.sg-demo {
  max-width: 940px;
  margin: 0 auto;
  scroll-margin-top: 88px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-lg);
  overflow: hidden;
}

.sg-demo__bar {
  padding: 8px 10px;
  background: var(--bg-subtle);
  border-bottom: 1px solid var(--line);
}

.sg-tabs {
  display: flex;
  gap: 4px;
  overflow-x: auto;
  scrollbar-width: none;
}
.sg-tabs::-webkit-scrollbar { display: none; }

.sg-tab {
  padding: 9px 12px;
  font-family: inherit;
  font-size: 13px;
  font-weight: 600;
  color: var(--text-soft);
  background: transparent;
  border: 1px solid transparent;
  border-radius: 999px;
  cursor: pointer;
  white-space: nowrap;
  transition: color var(--dur-fast) ease, background var(--dur-fast) ease;
}
.sg-tab:hover { color: var(--brand); background: var(--brand-bg); }
.sg-tab--active {
  color: var(--brand);
  background: var(--surface);
  border-color: var(--line);
  box-shadow: var(--shadow-xs);
}

.sg-demo__body {
  padding: 18px 20px 16px;
}

.sg-demo__body:focus-visible {
  outline: 2px solid var(--brand);
  outline-offset: -2px;
}

.sg-demo__foot {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 16px;
  justify-content: space-between;
  padding: 10px 20px;
  font-size: 12.5px;
  color: var(--text-mute);
  background: var(--bg-subtle);
  border-top: 1px solid var(--line);
}
.sg-demo__foot code {
  font-family: var(--font-mono);
  font-size: 12px;
  color: var(--text-soft);
}

/* ── Input ── */
.sg-field {
  position: relative;
  display: flex;
  align-items: center;
}

.sg-field__icon {
  position: absolute;
  left: 16px;
  width: 20px;
  height: 20px;
  color: var(--text-mute);
  pointer-events: none;
}

.sg-input {
  width: 100%;
  box-sizing: border-box;
  padding: 15px 52px 15px 48px;
  font-family: inherit;
  font-size: 17px;
  font-weight: 500;
  color: var(--text);
  background: var(--surface);
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-md);
  outline: none;
  transition: border-color var(--dur-fast) ease, box-shadow var(--dur-fast) ease;
}
.sg-input::placeholder { color: var(--text-mute); }
.sg-input:focus {
  border-color: var(--brand);
  box-shadow: 0 0 0 3px var(--brand-glow);
}

.sg-input--field {
  padding: 10px 12px;
  font-size: 15px;
  font-weight: 500;
}

/* ── By-fields ── */
.sg-fields {
  display: grid;
  grid-template-columns: 1fr 1fr 2fr 0.8fr 0.8fr;
  gap: 12px;
  align-items: end;
}
.sg-fields__col {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.sg-label {
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--text-soft);
  white-space: nowrap;
}

/* ── Spinner ── */
.sg-spinner {
  position: absolute;
  right: 18px;
  width: 18px;
  height: 18px;
  border: 2.5px solid var(--line);
  border-top-color: var(--brand);
  border-radius: 50%;
  animation: sg-spin 0.65s linear infinite;
}
@keyframes sg-spin { to { transform: rotate(360deg); } }

/* ── Results list ── */
.sg-list {
  list-style: none;
  margin: 10px 0 0;
  padding: 0;
  max-height: 320px;
  overflow-y: auto;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
}

.sg-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 11px 14px;
  border-bottom: 1px solid var(--line);
  cursor: pointer;
}
.sg-item:last-child { border-bottom: none; }
.sg-item--active {
  background: var(--brand-bg);
  box-shadow: inset 3px 0 0 var(--brand);
}

.sg-item__num {
  flex-shrink: 0;
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  font-size: 11px;
  font-weight: 700;
  color: var(--text-soft);
  background: var(--bg-muted);
  border-radius: 6px;
}
.sg-item--active .sg-item__num {
  color: var(--brand);
  background: var(--brand-soft);
}

.sg-item__body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.sg-item__primary {
  font-size: 15px;
  font-weight: 600;
  line-height: 1.35;
  color: var(--text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.sg-item__secondary {
  font-size: 12.5px;
  color: var(--text-mute);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sg-item__arrow {
  flex-shrink: 0;
  width: 16px;
  height: 16px;
  color: var(--text-mute);
}
.sg-item--active .sg-item__arrow { color: var(--brand); }

/* ── Status / note ── */
.sg-status {
  margin-top: 10px;
  font-size: 13px;
  color: var(--text-mute);
}
.sg-note {
  margin-top: 4px;
  font-size: 13px;
  color: var(--warn);
}

/* ── Response card ── */
.sg-result {
  margin-top: 14px;
  background: var(--bg-subtle);
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  overflow: hidden;
}

.sg-result__head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 14px;
  background: var(--surface);
  border-bottom: 1px solid var(--line);
}

.sg-result__title {
  margin-right: auto;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.07em;
  text-transform: uppercase;
  color: var(--text-soft);
}

.sg-badge {
  padding: 2px 8px;
  font-size: 11px;
  font-weight: 700;
  color: var(--warn);
  background: var(--warn-bg);
  border-radius: 999px;
}

.sg-mini {
  padding: 5px 10px;
  font-family: inherit;
  font-size: 12px;
  font-weight: 600;
  color: var(--brand);
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: border-color var(--dur-fast) ease, background var(--dur-fast) ease;
}
.sg-mini:hover { background: var(--brand-bg); border-color: var(--brand-200); }
.sg-mini--close {
  padding: 5px 9px;
  color: var(--text-soft);
}

.sg-result__grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0 20px;
  padding: 4px 14px 12px;
}

.sg-result__section {
  grid-column: 1 / -1;
  padding: 12px 0 4px;
  margin-bottom: 2px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.07em;
  text-transform: uppercase;
  color: var(--brand);
  border-bottom: 1px solid var(--line);
}

.sg-result__row {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 6px 0;
  border-bottom: 1px dashed var(--line);
}
.sg-result__row--wide { grid-column: 1 / -1; }

.sg-result__label {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--text-mute);
}

.sg-metro-dot {
  flex-shrink: 0;
  width: 9px;
  height: 9px;
  border-radius: 50%;
}

.sg-result__value {
  font-size: 14px;
  font-weight: 500;
  line-height: 1.45;
  color: var(--text);
  overflow-wrap: anywhere;
}
.sg-result__value--link {
  color: var(--brand);
  text-decoration: underline;
  text-underline-offset: 2px;
}
.sg-result__value--pre {
  font-family: var(--font-mono);
  font-size: 12.5px;
  white-space: pre-line;
  color: var(--text-soft);
}

/* ── Actions ── */
.sg-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  justify-content: center;
  align-items: center;
  margin: 26px 0 10px;
}
.sg-actions--tight { margin: 20px 0 0; }

.sg-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 13px 22px;
  font-family: inherit;
  font-size: 15px;
  font-weight: 800;
  line-height: 1;
  border-radius: var(--radius-md);
  text-decoration: none;
  cursor: pointer;
  transition: background var(--dur-fast) ease, border-color var(--dur-fast) ease;
}

.sg-btn--warm {
  color: var(--on-accent-warm);
  background: var(--accent-warm);
  border: 1px solid var(--accent-warm);
}
.sg-btn--warm:hover {
  background: var(--accent-warm-hover);
  border-color: var(--accent-warm-hover);
}

.sg-btn--ghost {
  color: var(--brand);
  background: var(--surface);
  border: 1px solid var(--line-strong);
}
.sg-btn--ghost:hover { background: var(--brand-bg); border-color: var(--brand); }

.sg-micro {
  margin: 0;
  text-align: center;
  font-size: 13px;
  color: var(--text-mute);
}

/* ── Facts ── */
.sg-facts {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
  max-width: 940px;
  margin: 30px auto 56px;
  padding: 0;
  list-style: none;
}

.sg-fact {
  padding: 14px 16px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
}
.sg-fact b {
  display: block;
  margin-bottom: 2px;
  font-size: 22px;
  font-weight: 800;
  color: var(--text);
  font-variant-numeric: tabular-nums;
}
.sg-fact span {
  font-size: 13px;
  line-height: 1.4;
  color: var(--text-mute);
}

/* ── Sections ── */
.sg-section {
  max-width: 1040px;
  margin: 0 auto 56px;
}

.sg-h2 {
  margin-bottom: 8px;
  font-size: clamp(1.35rem, 2.4vw, 1.75rem);
  font-weight: 800;
  letter-spacing: -0.02em;
  color: var(--text);
  text-wrap: balance;
}

.sg-section__lead {
  margin-bottom: 20px;
  max-width: 72ch;
  font-size: 15px;
  line-height: 1.6;
  color: var(--text-soft);
}

.sg-link {
  color: var(--brand);
  text-decoration: underline;
  text-underline-offset: 2px;
}

/* ── Types grid ── */
.sg-types {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}

.sg-type {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 14px;
  font-family: inherit;
  text-align: left;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: border-color var(--dur-fast) ease, box-shadow var(--dur-fast) ease;
}
.sg-type:hover {
  border-color: var(--brand);
  box-shadow: var(--shadow-sm);
}
.sg-type--active {
  border-color: var(--brand);
  background: var(--brand-bg);
}

.sg-type__top {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.sg-type__ico {
  flex-shrink: 0;
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  font-size: 10px;
  font-weight: 800;
  color: var(--brand);
  background: var(--brand-bg);
  border-radius: 7px;
}
.sg-type--active .sg-type__ico { background: var(--surface); }

.sg-type__endpoint {
  font-family: var(--font-mono);
  font-size: 11.5px;
  color: var(--text-mute);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sg-type__name {
  font-size: 14.5px;
  font-weight: 700;
  color: var(--text);
}

.sg-type__desc {
  font-size: 12.5px;
  line-height: 1.45;
  color: var(--text-soft);
}

.sg-type__cta {
  margin-top: 2px;
  font-size: 12.5px;
  font-weight: 700;
  color: var(--brand);
}

/* ── Code ── */
.sg-code {
  display: grid;
  grid-template-columns: 1fr 1.3fr;
  gap: 14px;
}

.sg-code__panel {
  min-width: 0;
  background: var(--bg-subtle);
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  overflow: hidden;
}

.sg-code__label {
  padding: 8px 14px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.07em;
  text-transform: uppercase;
  color: var(--text-mute);
  background: var(--surface);
  border-bottom: 1px solid var(--line);
}

.sg-code pre {
  margin: 0;
  padding: 14px;
  overflow-x: auto;
}

.sg-code code {
  font-family: var(--font-mono);
  font-size: 12.5px;
  line-height: 1.7;
  color: var(--text-soft);
}

/* ── Use cases ── */
.sg-usecases {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.sg-usecase {
  padding: 16px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
}
.sg-usecase h3 {
  margin-bottom: 4px;
  font-size: 15px;
  font-weight: 700;
  color: var(--text);
}
.sg-usecase p {
  font-size: 13.5px;
  line-height: 1.5;
  color: var(--text-soft);
}

/* ── Final CTA ── */
.sg-final {
  max-width: 1040px;
  margin: 0 auto;
  padding: 40px 24px;
  text-align: center;
  background: var(--bg-subtle);
  border: 1px solid var(--line);
  border-radius: var(--radius-xl);
}

.sg-final__lead {
  margin: 0 auto;
  max-width: 56ch;
  font-size: 15px;
  line-height: 1.6;
  color: var(--text-soft);
}

/* ── A11y helpers ── */
.sg-sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
  border: 0;
}

/* ── Responsive ── */
@media (max-width: 900px) {
  .sg-types { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .sg-facts { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .sg-code { grid-template-columns: 1fr; }
  .sg-fields { grid-template-columns: 1fr 1fr; }
  .sg-fields__col--street { grid-column: 1 / -1; }
}

@media (max-width: 640px) {
  .sg { padding: 28px 0 56px; }
  .sg-lead { font-size: 16px; }
  .sg-demo__body { padding: 14px; }
  .sg-demo__foot { padding: 10px 14px; }
  .sg-input { font-size: 16px; padding: 13px 44px 13px 42px; }
  .sg-field__icon { left: 13px; width: 18px; height: 18px; }
  .sg-types { grid-template-columns: 1fr; }
  .sg-facts { grid-template-columns: 1fr 1fr; }
  .sg-usecases { grid-template-columns: 1fr; }
  .sg-result__grid { grid-template-columns: 1fr; }
  .sg-result__row--wide { grid-column: 1; }
  .sg-fields { grid-template-columns: 1fr; }
  .sg-fields__col--street { grid-column: 1; }
  .sg-actions { flex-direction: column; align-items: stretch; }
  .sg-btn { width: 100%; }
  .sg-final { padding: 28px 16px; }
}

@media (prefers-reduced-motion: reduce) {
  .sg-spinner { animation: none; }
  .sg-tab, .sg-type, .sg-mini, .sg-btn, .sg-input { transition: none; }
}
</style>
