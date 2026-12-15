<script setup lang="ts">

useHead({
  title: 'Подсказки в реальном времени — APIHub',
  meta: [
    { name: 'description', content: '13 типов подсказок в одном API: адреса, компании, банки, ФИО, метро, авто, ОКВЭД, ФМС. Ответ за 40 мс, интеграция за вечер.' },
  ],
})

const { openSignup } = useAuthModal()
const { accessToken } = useAuth()

// ===================== TYPES =====================
type TabKey = 'address' | 'party' | 'bank' | 'fio' | 'metro' | 'car' | 'okved' | 'fms'

interface Tab { key: TabKey; label: string; placeholder: string }

const tabs: Tab[] = [
  { key: 'address', label: 'Адреса',   placeholder: 'Москва, Тверская 7' },
  { key: 'party',   label: 'Компании', placeholder: 'ИНН, ОГРН или название' },
  { key: 'bank',    label: 'Банки',    placeholder: 'БИК, SWIFT или название' },
  { key: 'fio',     label: 'ФИО',      placeholder: 'Иванов Иван Иванович' },
  { key: 'metro',   label: 'Метро',    placeholder: 'Арбатская, Тверская…' },
  { key: 'car',     label: 'Авто',     placeholder: 'Toyota Camry, BMW…' },
  { key: 'okved',   label: 'ОКВЭД',    placeholder: '62.01 или IT-разработка…' },
  { key: 'fms',     label: 'ФМС',      placeholder: '770-001 или подразделение' },
]

const activeTab = ref<TabKey>('address')

/**
 * Цепочка выбора адреса: город → улица → дом → квартира.
 * Каждый шаг хранит fias выбранного объекта и текстовый префикс, который
 * остаётся в поле ввода. Пока цепочка не пуста, поиск идёт только внутри
 * выбранного объекта: POST с locations[].fias_id и from_bound/to_bound.
 */
interface ChainStep { label: string; short: string; prefix: string; value: string; fias: string; level: number; flats?: number }
const chain = ref<ChainStep[]>([])
const chainTail = computed(() => chain.value.length ? chain.value[chain.value.length - 1] : null)

const activePlaceholder = computed(() => {
  const step = chainTail.value
  if (step && activeTab.value === 'address') {
    if (step.level >= 8) {
      return step.flats ? `Квартира — в доме ${step.flats} квартир…` : 'Квартира или помещение…'
    }
    if (step.level === 7) return `Дом на ${step.short} — начните с номера…`
    return `Улица в ${step.short}…`
  }
  return tabs.find(t => t.key === activeTab.value)?.placeholder ?? ''
})

// ===================== STATE =====================
const queryRef   = ref<HTMLInputElement | null>(null)
const query      = ref('')
const results    = ref<any[]>([])
const selected   = ref<any>(null)
const loading    = ref(false)
const searched   = ref(false)
const activeIdx  = ref(0)
const fallback   = ref(false)
const responseMs = ref<number | null>(null)
const jsonCopied = ref(false)
const curlCopied = ref(false)
const skipWatch  = ref(false)

const fact13 = ref(0)
const fact10k = ref(0)

let debounceTimer: ReturnType<typeof setTimeout>
let controller: AbortController | null = null

watch(query, (val) => {
  if (skipWatch.value) { skipWatch.value = false; return }
  // Пользователь стёр выбранный город/улицу в строке — цепочка больше не валидна.
  if (chain.value.length) {
    const prefix = chain.value[chain.value.length - 1].prefix
    if (!val.startsWith(prefix)) chain.value = []
  }
  controller?.abort()
  controller = null
  clearTimeout(debounceTimer)
  selected.value = null
  jsonCopied.value = false
  activeIdx.value = 0
  const tail = chainTail.value ? val.slice(chainTail.value.prefix.length).trim() : val.trim()
  const minLength = chainTail.value ? 1 : 2
  if (tail.length < minLength) { results.value = []; searched.value = false; return }
  debounceTimer = setTimeout(search, 180)
}, { flush: 'sync' })

interface TabSnapshot {
  query: string
  results: any[]
  selected: any
  activeIdx: number
  responseMs: number | null
  fallback: boolean
  searched: boolean
  chain: ChainStep[]
}

const tabCache = new Map<TabKey, TabSnapshot>()

watch(activeTab, (next, prev) => {
  controller?.abort()
  controller = null
  clearTimeout(debounceTimer)

  if (prev) {
    tabCache.set(prev, {
      query: query.value,
      results: results.value,
      selected: selected.value,
      activeIdx: activeIdx.value,
      responseMs: responseMs.value,
      fallback: fallback.value,
      searched: searched.value,
      chain: chain.value,
    })
  }

  const snap = tabCache.get(next)
  if (snap) {
    // возвращаем то, что уже подтянули для этого типа
    skipWatch.value = true
    query.value = snap.query
    results.value = snap.results
    selected.value = snap.selected
    activeIdx.value = snap.activeIdx
    responseMs.value = snap.responseMs
    fallback.value = snap.fallback
    searched.value = snap.searched
    chain.value = snap.chain ?? []
  } else {
    skipWatch.value = true
    query.value = ''
    results.value = []
    selected.value = null
    activeIdx.value = 0
    responseMs.value = null
    fallback.value = false
    searched.value = false
    chain.value = []
  }
})

onMounted(() => {
  // Демо стартует пустым: пользователь сам вводит первый запрос,
  // предзаполненная форма вводит в заблуждение.
  skipWatch.value = false
  query.value = ''
  animateFacts()
})

// ===================== SEARCH =====================
/** Уровни DaData: 1 регион/город-ФЗ, 4 город, 6 НП, 7 улица, 8 дом, 11 квартира. */
function boundPair(level: number) {
  if (level >= 8) return { from_bound: { value: 'flat' }, to_bound: { value: 'flat' } }
  if (level === 7) return { from_bound: { value: 'house' }, to_bound: { value: 'house' } }
  return { from_bound: { value: 'street' }, to_bound: { value: 'house' } }
}

async function search() {
  const step = chainTail.value
  const full = query.value
  const q = step && full.startsWith(step.prefix)
    ? full.slice(step.prefix.length).trim()
    : full.trim()
  if (q.length < (step ? 1 : 2)) return

  controller?.abort()
  controller = new AbortController()
  const signal = controller.signal
  const started = performance.now()
  loading.value = true

  try {
    const headers: Record<string, string> = {}
    if (accessToken.value) headers['Authorization'] = `Bearer ${accessToken.value}`

    // Внутри выбранного объекта ищем только его поддерево: POST-контракт DaData
    // с locations[].fias_id и ограничением уровней.
    const useChain = activeTab.value === 'address' && step !== null
    const res = useChain
      ? await fetch('/api/v1/suggest/address', {
          method: 'POST',
          signal,
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: q, count: 7, locations: [{ fias_id: step!.fias }], ...boundPair(step!.level) }),
        })
      : await fetch(`/api/v1/suggest/${activeTab.value}?${new URLSearchParams({ q, limit: '7' })}`, { signal, headers })
    if (!res.ok) throw new Error(String(res.status))
    const data = await res.json()

    if (signal.aborted) return
    results.value = extractResults(data, activeTab.value)
    selected.value = results.value[0] ?? null
    activeIdx.value = 0
    fallback.value = false
    responseMs.value = results.value.length ? Math.max(1, Math.round(performance.now() - started)) : null
    searched.value = true
  } catch {
    if (signal.aborted) return
    results.value = pickFixtures(activeTab.value, q)
    selected.value = results.value[0] ?? null
    activeIdx.value = 0
    fallback.value = results.value.length > 0
    responseMs.value = null
    searched.value = true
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

const CITY_SYNONYMS: Record<string, string> = {
  'спб': 'санкт-петербург',
  'питер': 'санкт-петербург',
  'мск': 'москва',
}

function pickFixtures(tab: TabKey, q: string): any[] {
  const list = FIXTURES[tab] ?? []
  const words = q.toLowerCase().split(/[^0-9a-zа-яё]+/i).filter(word => word.length > 1)
  if (!words.length) return list
  return list.filter(item => {
    const haystack = JSON.stringify(item).toLowerCase()
    return words.every(word => haystack.includes(word) || haystack.includes(CITY_SYNONYMS[word] ?? word))
  })
}

// ===================== SAVED EXAMPLES =====================
const FIXTURES: Record<string, any[]> = {
  address: [
    {
      value: 'г Москва, ул Тверская, д 7',
      unrestricted_value: '125009, Россия, г Москва, ул Тверская, д 7',
      data: {
        country: 'Россия', postal_code: '125009', federal_district: 'Центральный',
        region_with_type: 'г Москва', city_with_type: 'г Москва', city_district: 'Тверской',
        street_with_type: 'ул Тверская', house_type: 'д', house: '7',
        fias_id: '0c5b2444-70a0-4932-980c-b4dc0d3f02b5', fias_level: '8',
        kladr_id: '770000000000123', oktmo: '45382000',
        geo_lat: '55.761667', geo_lon: '37.609167',
        metro: [
          { name: 'Охотный Ряд', distance: 0.15, line_color: 'e42313' },
          { name: 'Театральная', distance: 0.3, line_color: '2b7d2b' },
        ],
      },
    },
    {
      value: 'г Москва, ул Тверская-Ямская 1-я, д 7',
      unrestricted_value: '125047, Россия, г Москва, ул Тверская-Ямская 1-я, д 7',
      data: {
        country: 'Россия', postal_code: '125047', federal_district: 'Центральный',
        region_with_type: 'г Москва', city_with_type: 'г Москва', city_district: 'Тверской',
        street_with_type: 'ул Тверская-Ямская 1-я', house_type: 'д', house: '7',
        fias_id: '9b1f2d3a-4c5e-4f60-8a71-2b3c4d5e6f70', fias_level: '8',
        kladr_id: '770000000000124', oktmo: '45382000',
        geo_lat: '55.7701', geo_lon: '37.5921',
        metro: [{ name: 'Маяковская', distance: 0.4, line_color: '2b7d2b' }],
      },
    },
    {
      value: 'г Санкт-Петербург, Невский пр-т, д 28',
      unrestricted_value: '191025, Россия, г Санкт-Петербург, Невский пр-т, д 28',
      data: {
        country: 'Россия', postal_code: '191025', federal_district: 'Северо-Западный',
        region_with_type: 'г Санкт-Петербург', city_with_type: 'г Санкт-Петербург', city_district: 'Центральный',
        street_with_type: 'Невский пр-т', house_type: 'д', house: '28',
        fias_id: 'c2deb16a-0330-4f05-821f-1d09c93331e6', fias_level: '8',
        kladr_id: '780000000000128', oktmo: '40908000',
        geo_lat: '59.9343', geo_lon: '30.3351',
        metro: [
          { name: 'Невский проспект', distance: 0.2, line_color: '2b7d2b' },
          { name: 'Гостиный двор', distance: 0.35, line_color: '2b7d2b' },
        ],
      },
    },
    {
      value: 'г Москва, ул Тверская-Ямская 2-я, д 7',
      unrestricted_value: '125047, Россия, г Москва, ул Тверская-Ямская 2-я, д 7',
      data: {
        country: 'Россия', postal_code: '125047', federal_district: 'Центральный',
        region_with_type: 'г Москва', city_with_type: 'г Москва', city_district: 'Тверской',
        street_with_type: 'ул Тверская-Ямская 2-я', house_type: 'д', house: '7',
        fias_id: '1a2b3c4d-5e6f-4071-8293-a4b5c6d7e8f9', fias_level: '8',
        kladr_id: '770000000000125', oktmo: '45382000',
        geo_lat: '55.7712', geo_lon: '37.5903',
        metro: [{ name: 'Белорусская', distance: 0.5, line_color: '2b7d2b' }],
      },
    },
  ],
  party: [
    {
      value: 'ООО «Ромашка»',
      data: {
        name: { full_with_opf: 'Общество с ограниченной ответственностью «Ромашка»' },
        inn: '7701234567', ogrn: '1027700123456', kpp: '770101001',
        state: { status: 'ACTIVE' }, address: '125009, г Москва, ул Тверская, д 7',
        management: { name: 'Иванов Иван Иванович' },
        okveds: [{ code: '62.01', name: 'Разработка компьютерного ПО', main: true }],
        employees: { count: 42 },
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
      },
    },
  ],
  fio: [
    { value: 'Иванов Иван Иванович', gender: 'MALE', data: { surname: 'Иванов', name: 'Иван', patronymic: 'Иванович' } },
    { value: 'Иванова Мария Петровна', gender: 'FEMALE', data: { surname: 'Иванова', name: 'Мария', patronymic: 'Петровна' } },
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
    { value: 'Деятельность консультативная в области ИТ', code: '62.02', section: 'J' },
  ],
  fms: [
    { value: 'ОУФМС России по г. Москве', code: '770-001' },
    { value: 'Отдел УФМС по району Тверской', code: '770-002' },
  ],
}

// ===================== LABELS =====================
function clean(value: any): string | null {
  if (value === null || value === undefined) return null
  if (typeof value === 'string') {
    const s = value.trim()
    if (!s || /\b(null|undefined)\b/i.test(s)) return null
    return s
  }
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  return null
}

function withType(type: any, value: any): string | null {
  const v = clean(value)
  if (!v) return null
  const t = clean(type)
  return t ? `${t} ${v}` : v
}

function primaryLabel(item: any, tab: TabKey = activeTab.value): string {
  if (tab === 'metro') return clean(item?.name) ?? ''
  if (tab === 'address') return clean(item?.value) ?? clean(item?.unrestricted_value) ?? ''
  return clean(item?.value) ?? clean(item?.data?.name?.full_with_opf) ?? ''
}

function secondaryLabel(item: any, tab: TabKey = activeTab.value): string | null {
  const d = item?.data
  if (tab === 'address') {
    return [clean(d?.postal_code), clean(d?.city_district)].filter(Boolean).join(', ') || null
  }
  if (tab === 'party') return [d?.inn ? `ИНН ${d.inn}` : null, clean(d?.address)].filter(Boolean).join(' · ') || null
  if (tab === 'bank') return [d?.bic ? `БИК ${d.bic}` : null, clean(d?.address?.value)].filter(Boolean).join(' · ') || null
  if (tab === 'fio') return item?.gender === 'MALE' ? 'муж.' : item?.gender === 'FEMALE' ? 'жен.' : null
  if (tab === 'metro') return [clean(item?.line_name), clean(item?.city)].filter(Boolean).join(' · ') || null
  if (tab === 'car') return clean(item?.country)
  if (tab === 'okved') return [clean(item?.code), clean(item?.section)].filter(Boolean).join(' · ') || null
  if (tab === 'fms') return clean(item?.code)
  return null
}

// ===================== RESULT VIEW =====================
interface CardRow { label: string; value: string; href?: string }
interface CardSection { title: string; rows: CardRow[] }

interface ResultView {
  title: string
  chips: string[]
  meta: string | null
  sections: CardSection[]
  mapHref: string | null
  checkHref?: string | null
}

function cardRow(label: string, value: any, href?: string): CardRow | null {
  const v = clean(value)
  return v ? { label, value: v, href } : null
}

function cardSection(title: string, rows: Array<CardRow | null>): CardSection | null {
  const filled = rows.filter((row): row is CardRow => row !== null)
  return filled.length ? { title, rows: filled } : null
}

const FIAS_LEVELS: Record<string, string> = {
  '1': 'регион', '3': 'район', '4': 'город', '5': 'район города',
  '6': 'населённый пункт', '7': 'улица', '8': 'дом', '9': 'помещение',
}

function fiasLevel(level: any): string | null {
  if (level === null || level === undefined) return null
  const label = FIAS_LEVELS[String(level)]
  return label ? `${level} (${label})` : String(level)
}

function historyText(values: any): string | null {
  if (!Array.isArray(values) || !values.length) return null
  return values.map((v: any) => clean(v)).filter(Boolean).join(', ')
}

function metroText(metro: any): string | null {
  if (!Array.isArray(metro) || !metro.length) return null
  return metro.slice(0, 3).map((m: any) => {
    const name = clean(m?.name)
    if (!name) return null
    const dist = m?.distance != null ? `${Math.round(Number(m.distance) * 1000)} м` : null
    return `м. ${name}${dist ? ` — ${dist}` : ''}`
  }).filter(Boolean).join(', ')
}

const view = computed<ResultView | null>(() => {
  const item = selected.value
  if (!item) return null
  const tab = activeTab.value
  const d = item.data ?? {}

  if (tab === 'address') {
    const metro = metroText(d.metro)
    const coords = d.geo_lat != null && d.geo_lon != null ? `${d.geo_lat}, ${d.geo_lon}` : null
    const mapHref = coords
      ? `https://yandex.ru/maps/?pt=${d.geo_lon},${d.geo_lat}&z=17&l=map`
      : null

    const sections = [
      cardSection('Адрес', [
        cardRow('Регион', d.region_with_type ?? d.region),
        cardRow('Район', d.city_district ?? d.area),
        cardRow('Город', d.city_with_type ?? d.settlement_with_type),
        cardRow('Улица', d.street_with_type ?? d.street),
        cardRow('Дом', withType(d.house_type, d.house)),
        cardRow('Корпус', withType(d.block_type, d.block)),
        cardRow('Квартира', d.flat),
      ]),
      cardSection('Дополнительно', [
        cardRow('Страна', d.country),
        cardRow('Индекс', d.postal_code),
        cardRow('Фед. округ', d.federal_district),
        cardRow('Метро', metro),
        cardRow('Часовой пояс', d.timezone),
        cardRow('Координаты', coords, mapHref ?? undefined),
        cardRow('Кадастровый номер', d.flat_cadnum ?? d.house_cadnum),
        cardRow('Квартир в доме', d.house_flat_count),
        cardRow('Уровень ФИАС', fiasLevel(d.fias_level)),
        cardRow('Прежние названия', historyText(d.history_values)),
        cardRow('ОКАТО', d.okato),
        cardRow('ИФНС', d.tax_office),
      ]),
      cardSection('Идентификаторы', [
        cardRow('ФИАС ID', d.fias_id),
        cardRow('КЛАДР', d.kladr_id),
        cardRow('ОКТМО', d.oktmo),
      ]),
    ].filter((s): s is CardSection => s !== null)

    return {
      title: primaryLabel(item),
      chips: [String(d.fias_actuality_state ?? '0') === '0' ? 'Актуальный' : null, clean(d.postal_code)].filter(Boolean) as string[],
      meta: metro,
      sections,
      mapHref,
    }
  }

  if (tab === 'party') {
    const mainOkved = d.okveds?.[0]
    return {
      title: clean(d.name?.full_with_opf) ?? primaryLabel(item),
      chips: [d.state?.status === 'ACTIVE' ? 'Действующая' : null, clean(d.inn)].filter(Boolean) as string[],
      meta: clean(d.address),
      sections: [
        cardSection('Реквизиты', [
          cardRow('ИНН', d.inn),
          cardRow('ОГРН', d.ogrn),
          cardRow('КПП', d.kpp),
          cardRow('Руководитель', d.management?.name),
          cardRow('Численность', d.employees?.count != null ? `${d.employees.count} чел.` : null),
          cardRow('ОКВЭД', mainOkved ? `${mainOkved.code} — ${mainOkved.name}` : null),
        ]),
      ].filter((s): s is CardSection => s !== null),
      mapHref: null,
      checkHref: d.inn ? `/products/party-check?inn=${encodeURIComponent(d.inn)}` : null,
    }
  }

  if (tab === 'bank') {
    return {
      title: clean(d.name?.full) ?? primaryLabel(item),
      chips: [d.bic ? `БИК ${d.bic}` : null].filter(Boolean) as string[],
      meta: clean(d.address?.value),
      sections: [
        cardSection('Реквизиты', [
          cardRow('БИК', d.bic),
          cardRow('SWIFT', d.swift),
          cardRow('ИНН', d.inn),
          cardRow('Корсчёт', d.corrAccount),
          cardRow('ОПФ', d.opf),
          cardRow('Адрес', d.address?.value),
        ]),
      ].filter((s): s is CardSection => s !== null),
      mapHref: null,
    }
  }

  if (tab === 'fio') {
    return {
      title: primaryLabel(item),
      chips: [item.gender === 'MALE' ? 'Мужской' : item.gender === 'FEMALE' ? 'Женский' : null].filter(Boolean) as string[],
      meta: null,
      sections: [
        cardSection('ФИО', [
          cardRow('Фамилия', d.surname),
          cardRow('Имя', d.name),
          cardRow('Отчество', d.patronymic),
          cardRow('Пол', item.gender === 'MALE' ? 'мужской' : item.gender === 'FEMALE' ? 'женский' : null),
        ]),
      ].filter((s): s is CardSection => s !== null),
      mapHref: null,
    }
  }

  if (tab === 'metro') {
    return {
      title: clean(item?.name) ?? '—',
      chips: [],
      meta: clean(item?.city),
      sections: [
        cardSection('Станция', [
          cardRow('Линия', item?.line_name),
          cardRow('Город', item?.city),
        ]),
      ].filter((s): s is CardSection => s !== null),
      mapHref: null,
    }
  }

  if (tab === 'car') {
    return {
      title: primaryLabel(item),
      chips: [],
      meta: clean(item?.country),
      sections: [
        cardSection('Автомобиль', [
          cardRow('Марка / модель', primaryLabel(item)),
          cardRow('Страна', item?.country),
        ]),
      ].filter((s): s is CardSection => s !== null),
      mapHref: null,
    }
  }

  if (tab === 'okved') {
    return {
      title: clean(item?.code) ?? primaryLabel(item),
      chips: [],
      meta: null,
      sections: [
        cardSection('Код', [
          cardRow('Код', item?.code),
          cardRow('Раздел', item?.section),
          cardRow('Вид деятельности', primaryLabel(item)),
        ]),
      ].filter((s): s is CardSection => s !== null),
      mapHref: null,
    }
  }

  return {
    title: primaryLabel(item),
    chips: [clean(item?.code)].filter(Boolean) as string[],
    meta: null,
    sections: [
      cardSection('Подразделение', [
        cardRow('Код', item?.code),
        cardRow('Название', primaryLabel(item)),
      ]),
    ].filter((s): s is CardSection => s !== null),
    mapHref: null,
  }
})

const viewKey = computed(() => `${activeTab.value}-${primaryLabel(selected.value ?? {})}`)

// ===================== ACTIONS =====================
interface Example { label: string; type: TabKey }

const examples: Example[] = [
  { label: 'Сбербанк', type: 'bank' },
  { label: 'СПб Невский 28', type: 'address' },
  { label: 'Иванов Иван', type: 'fio' },
]

function switchTab(key: TabKey) {
  if (key === activeTab.value) return
  activeTab.value = key
  nextTick(() => queryRef.value?.focus())
}

async function applyExample(ex: Example) {
  if (activeTab.value !== ex.type) {
    activeTab.value = ex.type
    await nextTick()
  }
  chain.value = []
  skipWatch.value = true
  query.value = ex.label
  clearTimeout(debounceTimer)
  await search()
  queryRef.value?.focus()
}

function selectItem(item: any, idx: number) {
  selected.value = item
  activeIdx.value = idx
  jsonCopied.value = false

  // Выбранная подсказка подставляется в поле ввода, список закрывается,
  // фокус остаётся в поле — можно продолжать печатать.
  const filled = clean(item?.value) ?? primaryLabel(item)
  if (!filled) return

  // Адрес: выбор фиксирует уровень и превращается в фильтр для следующего шага
  // (город → улица → дом → квартира). Остальные типы просто подставляются.
  let nextQuery = filled
  if (activeTab.value === 'address') {
    const d = item?.data ?? {}
    const level = Number(d.fias_level ?? 0)
    const fias = (level >= 8 ? d.house_fias_id : level === 7 ? d.street_fias_id : d.city_fias_id)
      ?? d.fias_id ?? null
    if (fias) {
      // В поле дописывается только новый сегмент через пробел: запятые-разделители
      // не вставляем (так же ведёт себя поле в демо DaData). Каноничная запись
      // с запятыми остаётся в ответе API и в карточке результата.
      const prevPrefix = chainTail.value?.prefix ?? ''
      const prevValue = chainTail.value?.value ?? ''
      const label = filled.startsWith(prevValue)
        ? filled.slice(prevValue.length).replace(/^[,\s]+/, '')
        : filled
      const flats = Number(d.house_flat_count) > 0 ? Number(d.house_flat_count) : undefined

      if (level >= 8 && d.house) {
        // Дом и корпус/литера — отдельные шаги: «д 1/4» и «литера А».
        // Квартиры ищутся по fias дома, блок только уточняет отображение пути.
        const houseLabel = `${d.house_type ?? 'д'} ${d.house}`
        const housePrefix = `${prevPrefix}${houseLabel} `
        const steps: ChainStep[] = [{
          label: houseLabel, short: houseLabel, prefix: housePrefix,
          value: filled, fias, level, flats,
        }]
        if (clean(d.block)) {
          const blockLabel = `${clean(d.block_type) ?? 'корпус'} ${clean(d.block)}`
          steps.push({
            label: blockLabel, short: blockLabel,
            prefix: `${housePrefix}${blockLabel} `, value: filled, fias, level, flats,
          })
        }
        chain.value = [...chain.value, ...steps]
        nextQuery = steps[steps.length - 1].prefix
      } else {
        const short = level === 7
          ? clean(d.street) ?? label
          : clean(d.city) ?? clean(d.settlement) ?? clean(d.region) ?? label
        const prefix = `${prevPrefix}${label || filled} `
        chain.value = [...chain.value, { label: label || filled, short, prefix, value: filled, fias, level }]
        nextQuery = prefix
      }
    }
  }

  skipWatch.value = true          // программное заполнение не перезапускает поиск
  query.value = nextQuery
  results.value = []
  searched.value = false          // иначе под списком появится «Ничего не найдено»
  nextTick(() => {
    const el = queryRef.value
    if (!el) return
    el.focus()
    const end = nextQuery.length
    try { el.setSelectionRange(end, end) } catch { /* не все типы input поддерживают */ }
  })
}

/** Убрать шаг цепочки (и все младшие) — вернуться на уровень выше. */
function removeStep(idx: number) {
  chain.value = chain.value.slice(0, idx)
  const prefix = chain.value.length ? chain.value[chain.value.length - 1].prefix : ''
  skipWatch.value = true
  query.value = prefix
  results.value = []
  searched.value = false
  nextTick(() => {
    const el = queryRef.value
    if (!el) return
    el.focus()
    try { el.setSelectionRange(prefix.length, prefix.length) } catch { /* ignore */ }
  })
}

/** Сбросить весь выбранный путь адреса. */
function clearChain() {
  chain.value = []
  clearQuery()
}

function clearQuery() {
  query.value = ''
  results.value = []
  selected.value = null
  searched.value = false
  chain.value = []
  queryRef.value?.focus()
}

async function copyJson() {
  if (!selected.value) return
  try {
    await navigator.clipboard.writeText(JSON.stringify(selected.value, null, 2))
    jsonCopied.value = true
    setTimeout(() => { jsonCopied.value = false }, 2000)
  } catch { /* noop */ }
}

const curl = 'curl "https://api.apihub.ru/v1/suggest/address?q=Тверская%207&limit=5" \\\n  -H "Authorization: Bearer $APIHUB_API_KEY"'

async function copyCurl() {
  try {
    await navigator.clipboard.writeText(curl)
    curlCopied.value = true
    setTimeout(() => { curlCopied.value = false }, 2000)
  } catch { /* noop */ }
}

// ===================== KEYBOARD =====================
const activeOptionId = computed(() =>
  results.value.length ? `sp-opt-${activeIdx.value}` : undefined
)

function onInputKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    if (results.value.length) { results.value = []; e.preventDefault() }
    return
  }
  if (!results.value.length) return
  if (e.key === 'ArrowDown') {
    e.preventDefault()
    activeIdx.value = (activeIdx.value + 1) % results.value.length
    selected.value = results.value[activeIdx.value]
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    activeIdx.value = (activeIdx.value - 1 + results.value.length) % results.value.length
    selected.value = results.value[activeIdx.value]
  } else if (e.key === 'Enter') {
    e.preventDefault()
    const item = results.value[activeIdx.value]
    if (item) selectItem(item, activeIdx.value)
  }
}

// ===================== MOTION =====================
function prefersReduced(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function animateFacts() {
  if (prefersReduced()) { fact13.value = 13; fact10k.value = 10000; return }
  const start = performance.now()
  const duration = 700
  const tick = (now: number) => {
    const p = Math.min(1, (now - start) / duration)
    const eased = 1 - Math.pow(1 - p, 3)
    fact13.value = Math.round(13 * eased)
    fact10k.value = Math.round(10000 * eased)
    if (p < 1) requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
}

function formatNumber(n: number): string {
  return n.toLocaleString('ru-RU')
}
</script>

<template>
  <section class="sp">
    <div class="container">

      <header class="sp-hero">
        <h1 class="sp-hero__title">Подсказки в реальном времени</h1>
        <p class="sp-hero__lead">13 типов подсказок в одном API. Ответ за 40 мс, интеграция за вечер.</p>
      </header>

      <div class="sp-chips" role="group" aria-label="Тип подсказки">
        <button
          v-for="t in tabs"
          :key="t.key"
          type="button"
          class="sp-chip"
          :class="{ 'sp-chip--active': activeTab === t.key }"
          :aria-pressed="activeTab === t.key"
          @click="switchTab(t.key)"
        >{{ t.label }}</button>
      </div>

      <div class="sp-grid">
        <!-- LEFT: search -->
        <div class="sp-left">
          <div class="sp-search">
            <div class="sp-field">
              <svg class="sp-field__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>
              </svg>
              <label class="sp-sr-only" for="sp-query">Поисковый запрос</label>
              <input
                id="sp-query"
                ref="queryRef"
                v-model="query"
                class="sp-field__input"
                type="text"
                role="combobox"
                aria-autocomplete="list"
                aria-controls="sp-listbox"
                :aria-expanded="results.length > 0"
                :aria-activedescendant="activeOptionId"
                :placeholder="activePlaceholder"
                autocomplete="off"
                spellcheck="false"
                @keydown="onInputKeydown"
              />
              <span v-if="loading" class="sp-spinner" aria-hidden="true" />
              <button v-else-if="query" type="button" class="sp-clear" aria-label="Очистить запрос" @click="clearQuery">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
                  <path d="M6 6l12 12M18 6L6 18"/>
                </svg>
              </button>
            </div>

            <div v-if="chain.length" class="sp-chain">
              <span class="sp-chain__label">Выбрано:</span>
              <button
                v-for="(step, i) in chain"
                :key="step.prefix"
                type="button"
                class="sp-chain__step"
                :aria-label="`Убрать «${step.label}» и вернуться на уровень выше`"
                @click="removeStep(i)"
              >
                {{ step.label }}
                <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true">
                  <path d="M6 6l12 12M18 6L6 18"/>
                </svg>
              </button>
              <button type="button" class="sp-chain__reset" @click="clearChain">Сбросить</button>
            </div>

            <p v-if="!chain.length" class="sp-examples">
              <span>Попробуйте:</span>
              <button
                v-for="ex in examples"
                :key="ex.label"
                type="button"
                class="sp-example"
                @click="applyExample(ex)"
              >{{ ex.label }}</button>
            </p>

            <TransitionGroup v-if="results.length" name="list" tag="ul" id="sp-listbox" class="sp-list" role="listbox" aria-label="Подсказки">
              <li
                v-for="(item, i) in results"
                :id="`sp-opt-${i}`"
                :key="`${item.value ?? item.name}-${i}`"
                class="sp-item"
                :class="{ 'sp-item--active': activeIdx === i }"
                role="option"
                :aria-selected="activeIdx === i"
                @click="selectItem(item, i)"
              >
                <span class="sp-item__main">
                  <span class="sp-item__title">{{ primaryLabel(item) }}</span>
                  <span v-if="secondaryLabel(item)" class="sp-item__sub">{{ secondaryLabel(item) }}</span>
                </span>
                <svg class="sp-item__arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="m9 18 6-6-6-6"/>
                </svg>
              </li>
            </TransitionGroup>
            <p v-else-if="searched && !loading" class="sp-empty">Ничего не найдено — измените запрос</p>
          </div>

          <p v-if="fallback" class="sp-note">API сейчас недоступен — показан сохранённый пример ответа.</p>
        </div>

        <!-- PREVIEW: человекочитаемая карточка, только когда есть что показать -->
        <div v-if="view" class="sp-right">
          <Transition name="card" mode="out-in">
            <article :key="viewKey" class="sp-card" aria-live="polite">
              <div class="sp-card__head">
                <div class="sp-card__chips">
                  <span v-for="chip in view.chips" :key="chip" class="sp-badge">{{ chip }}</span>
                </div>
                <button type="button" class="sp-copy" @click="copyJson">
                  <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>
                  </svg>
                  {{ jsonCopied ? 'Скопировано' : 'Скопировать JSON' }}
                </button>
              </div>

              <h2 class="sp-card__title">{{ view.title }}</h2>
              <p v-if="view.meta" class="sp-card__meta">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M12 21s-7-5.6-7-11a7 7 0 0 1 14 0c0 5.4-7 11-7 11Z"/><circle cx="12" cy="10" r="2.5"/>
                </svg>
                {{ view.meta }}
              </p>

              <div class="sp-card__body">
                <section v-for="section in view.sections" :key="section.title" class="sp-card__block">
                  <h3 class="sp-card__section">{{ section.title }}</h3>
                  <dl class="sp-card__grid">
                    <div v-for="row in section.rows" :key="row.label" class="sp-card__row">
                      <dt>{{ row.label }}</dt>
                      <dd>
                        <a v-if="row.href" :href="row.href" target="_blank" rel="noopener" class="sp-card__link">{{ row.value }}</a>
                        <template v-else>{{ row.value }}</template>
                      </dd>
                    </div>
                  </dl>
                </section>
              </div>

              <NuxtLink v-if="view.checkHref" :to="view.checkHref" class="sp-card__check">
                Проверить контрагента по ИНН
                <span aria-hidden="true">→</span>
              </NuxtLink>

              <div class="sp-card__foot">
                <a v-if="view.mapHref" :href="view.mapHref" target="_blank" rel="noopener" class="sp-map">
                  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M9 18l-6 3V6l6-3 6 3 6-3v15l-6 3-6-3Z"/><path d="M9 3v15M15 6v15"/>
                  </svg>
                  Посмотреть на карте
                </a>
                <span v-else />
                <span class="sp-card__ms">Response: <b>{{ responseMs ?? '—' }}</b><template v-if="responseMs"> мс</template></span>
              </div>
            </article>
          </Transition>
        </div>
      </div>

      <!-- FACTS -->
      <ul class="sp-facts">
        <li class="sp-fact">
          <span class="sp-fact__icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 13 9 5 9-5"/></svg>
          </span>
          <span class="sp-fact__num">{{ fact13 }}</span>
          <span class="sp-fact__label">Типов данных в одном API</span>
        </li>
        <li class="sp-fact">
          <span class="sp-fact__icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z"/></svg>
          </span>
          <span class="sp-fact__num">{{ formatNumber(fact10k) }}</span>
          <span class="sp-fact__label">Запросов в день бесплатно</span>
        </li>
        <li class="sp-fact">
          <span class="sp-fact__icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3H7a2 2 0 0 0-2 2v4a2 2 0 0 1-2 2 2 2 0 0 1 2 2v4a2 2 0 0 0 2 2h1"/><path d="M16 3h1a2 2 0 0 1 2 2v4a2 2 0 0 0 2 2 2 2 0 0 0-2 2v4a2 2 0 0 1-2 2h-1"/></svg>
          </span>
          <span class="sp-fact__num">JSON</span>
          <span class="sp-fact__label">Стандартный формат ответа</span>
        </li>
      </ul>

      <!-- INTEGRATION CTA -->
      <section class="sp-cta" aria-labelledby="sp-cta-title">
        <div class="sp-cta__text">
          <h2 id="sp-cta-title" class="sp-cta__title">Готовы к интеграции?</h2>
          <p class="sp-cta__lead">Получите ключ и начните бесплатно — 10 000 запросов в день доступны сразу после подтверждения почты.</p>
          <div class="sp-cta__actions">
            <button type="button" class="sp-btn sp-btn--warm" @click="openSignup">Начать бесплатно</button>
            <NuxtLink to="/pricing" class="sp-btn sp-btn--ghost">Тарифы</NuxtLink>
          </div>
          <p class="sp-cta__trust">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"/></svg>
            без карты · ключ за минуту · поддержка в Telegram
          </p>
        </div>

        <div class="sp-term">
          <div class="sp-term__bar">
            <span class="sp-term__dots" aria-hidden="true"><i/><i/><i/></span>
            <span class="sp-term__lang">bash</span>
          </div>
          <div class="sp-term__body">
            <div class="sp-term__code">
              <button type="button" class="sp-term__copy" :aria-label="curlCopied ? 'Скопировано' : 'Скопировать curl'" @click="copyCurl">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>
                </svg>
              </button>
              <pre tabindex="0" role="region" aria-label="Пример запроса curl"><code><span class="sp-c">curl</span> <span class="sp-s">"https://api.apihub.ru/v1/suggest/address?q=Тверская%207&amp;limit=5"</span> \
  -H <span class="sp-s">"Authorization: Bearer $APIHUB_API_KEY"</span><span class="sp-cursor" aria-hidden="true" /></code></pre>
            </div>
            <div class="sp-term__response">
              <span class="sp-term__label">Response preview</span>
              <pre tabindex="0" role="region" aria-label="Пример ответа API"><code>{ "data": [ { "value": "г Москва, ул Тверская, д 7", ... } ] }</code></pre>
            </div>
          </div>
        </div>
      </section>

    </div>
  </section>
</template>

<style scoped>
/* ═══════════════ Page ═══════════════ */
.sp { padding: 48px 0 72px; }

.sp-hero {
  max-width: 760px;
  margin: 0 auto 36px;
  text-align: center;
  animation: sp-up 0.55s var(--ease-out) both;
}

.sp-hero__title {
  margin-bottom: 12px;
  font-size: clamp(2rem, 4vw, 2.75rem);
  line-height: 1.08;
  letter-spacing: -0.03em;
  font-weight: 800;
  color: var(--text);
  text-wrap: balance;
}

.sp-hero__lead {
  font-size: 18px;
  line-height: 1.55;
  color: var(--text-soft);
}

/* ═══════════════ Two panes ═══════════════ */
.sp-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 24px;
  align-items: start;
}

.sp-left {
  display: flex;
  flex-direction: column;
  min-width: 0;
  gap: 18px;
  animation: sp-up 0.55s var(--ease-out) 0.06s both;
}

.sp-right {
  min-width: 0;
  animation: sp-up 0.55s var(--ease-out) 0.12s both;
}

/* ═══════════════ Chips ═══════════════ */
.sp-chips {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  margin-bottom: 22px;
  animation: sp-up 0.5s var(--ease-out) 0.04s both;
}

.sp-chip {
  flex: none;
  padding: 8px 13px;
  font-family: inherit;
  font-size: 13px;
  font-weight: 600;
  color: var(--text-soft);
  background: var(--bg-subtle);
  border: 1px solid var(--line);
  border-radius: 999px;
  cursor: pointer;
  transition: background var(--dur-fast) ease, color var(--dur-fast) ease, transform var(--dur-fast) ease;
}
.sp-chip:hover { color: var(--text); background: var(--bg-muted); transform: translateY(-1px); }
.sp-chip:active { transform: scale(0.97); }
.sp-chip--active {
  color: var(--on-brand);
  background: var(--brand);
  border-color: var(--brand);
}

/* ═══════════════ Search card ═══════════════ */
.sp-search {
  padding: 24px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 20px;
  box-shadow: var(--shadow-sm);
}

.sp-field {
  position: relative;
  display: flex;
  align-items: center;
}

.sp-field__icon {
  position: absolute;
  left: 16px;
  width: 20px;
  height: 20px;
  color: var(--text-mute);
  pointer-events: none;
}

.sp-field__input {
  width: 100%;
  height: 54px;
  box-sizing: border-box;
  padding: 0 48px 0 48px;
  font-family: inherit;
  font-size: 16px;
  font-weight: 500;
  color: var(--text);
  background: var(--surface);
  border: 1px solid var(--line-strong);
  border-radius: 12px;
  outline: none;
  transition: border-color var(--dur-fast) ease, box-shadow var(--dur-fast) ease;
}
.sp-field__input::placeholder { color: var(--text-mute); }
.sp-field__input:focus {
  border-color: var(--brand);
  box-shadow: 0 0 0 3px var(--brand-glow);
}

.sp-clear {
  position: absolute;
  right: 12px;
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
  transition: background var(--dur-fast) ease;
}
.sp-clear:hover { background: var(--line); }

.sp-spinner {
  position: absolute;
  right: 16px;
  width: 18px;
  height: 18px;
  border: 2.5px solid var(--line);
  border-top-color: var(--brand);
  border-radius: 50%;
  animation: sp-spin 0.65s linear infinite;
}

.sp-chain {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin: 12px 0 0;
}
.sp-chain__label {
  font-size: 12px;
  font-weight: 600;
  letter-spacing: .04em;
  text-transform: uppercase;
  color: var(--text-mute);
}
.sp-chain__step {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 100%;
  padding: 4px 8px;
  font-family: inherit;
  font-size: 13px;
  font-weight: 600;
  color: var(--text);
  background: var(--bg-subtle);
  border: 1px solid var(--line);
  border-radius: 8px;
  cursor: pointer;
  transition: border-color var(--dur-fast) ease, color var(--dur-fast) ease;
}
.sp-chain__step:hover { border-color: var(--line-strong); }
.sp-chain__step svg { flex: none; color: var(--text-mute); }
.sp-chain__reset {
  padding: 4px 6px;
  font-family: inherit;
  font-size: 13px;
  font-weight: 600;
  color: var(--brand);
  background: none;
  border: 0;
  border-bottom: 1px solid transparent;
  cursor: pointer;
}
.sp-chain__reset:hover { border-bottom-color: var(--brand); }

.sp-examples {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin: 14px 0 4px;
  font-size: 13px;
  color: var(--text-mute);
}
.sp-example {
  padding: 4px 0;
  font-family: inherit;
  font-size: 13px;
  font-weight: 600;
  color: var(--brand);
  background: none;
  border: 0;
  border-bottom: 1px solid transparent;
  cursor: pointer;
  transition: border-color var(--dur-fast) ease;
}
.sp-example:hover { border-bottom-color: var(--brand); }

/* ═══════════════ Results list ═══════════════ */
.sp-list {
  list-style: none;
  margin: 14px 0 0;
  padding: 0;
}

.sp-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  border-radius: 12px;
  cursor: pointer;
  transition: background var(--dur-fast) ease, transform var(--dur-fast) ease;
}
.sp-item + .sp-item { margin-top: 2px; }
.sp-item:hover { background: var(--bg-subtle); transform: translateX(2px); }
.sp-item--active {
  background: var(--brand-bg);
  box-shadow: inset 3px 0 0 var(--brand);
}

.sp-item__main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.sp-item__title {
  font-size: 15px;
  font-weight: 700;
  line-height: 1.35;
  color: var(--text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sp-item__sub {
  font-size: 12.5px;
  color: var(--text-mute);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sp-item__arrow {
  flex: none;
  width: 16px;
  height: 16px;
  color: var(--text-mute);
  transition: transform var(--dur-fast) ease, color var(--dur-fast) ease;
}
.sp-item:hover .sp-item__arrow,
.sp-item--active .sp-item__arrow { color: var(--brand); transform: translateX(2px); }

.sp-empty {
  margin-top: 16px;
  font-size: 14px;
  color: var(--text-mute);
}

.sp-note {
  font-size: 13px;
  color: var(--warn);
}

/* list transitions */
.list-enter-active,
.list-leave-active { transition: opacity 0.2s ease, transform 0.2s ease; }
.list-enter-from,
.list-leave-to { opacity: 0; transform: translateY(-4px); }
.list-move { transition: transform 0.2s ease; }

/* ═══════════════ Result card ═══════════════ */
.sp-card {
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 20px;
  box-shadow: var(--shadow-md);
  overflow: hidden;
}

.sp-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 18px 24px 0;
}

.sp-card__chips { display: flex; flex-wrap: wrap; gap: 6px; }

.sp-badge {
  padding: 3px 9px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  color: var(--brand);
  background: var(--brand-bg);
  border: 1px solid var(--brand-200);
  border-radius: 999px;
}

.sp-copy {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0;
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text-mute);
  background: none;
  border: 0;
  cursor: pointer;
  transition: color var(--dur-fast) ease;
}
.sp-copy:hover { color: var(--brand); }

.sp-card__title {
  padding: 10px 24px 0;
  font-size: 27px;
  line-height: 1.2;
  font-weight: 800;
  letter-spacing: -0.02em;
  color: var(--text);
  overflow-wrap: anywhere;
}

.sp-card__meta {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 24px 0;
  font-size: 13.5px;
  color: var(--text-mute);
}

.sp-card__body {
  margin-top: 18px;
  padding: 18px 24px 20px;
  border-top: 1px solid var(--line);
}

.sp-card__block { padding: 0; }

.sp-card__block + .sp-card__block {
  margin-top: 18px;
  padding-top: 16px;
  border-top: 1px solid var(--line);
}

.sp-card__grid {
  display: grid;
  /* карточка во всю ширину: поля раскладываются по нескольким колонкам */
  grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
  gap: 14px 24px;
  margin: 0;
  padding: 0;
}

.sp-card__row { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.sp-card__row dt {
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--text-mute);
}
.sp-card__row dd {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  line-height: 1.35;
  color: var(--text);
  overflow-wrap: anywhere;
}

.sp-card__link {
  color: var(--brand);
  text-decoration: underline;
  text-underline-offset: 2px;
}

.sp-card__section {
  margin: 0 0 12px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--text-mute);
}

.sp-card__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 24px;
  background: var(--bg-subtle);
  border-top: 1px solid var(--line);
}

.sp-card__check {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin: 0 24px 18px;
  padding: 10px 14px;
  font-size: 14px;
  font-weight: 700;
  color: var(--brand);
  background: var(--brand-bg);
  border: 1px solid var(--brand-soft);
  border-radius: 10px;
  transition: background var(--dur-fast) ease, border-color var(--dur-fast) ease;
}
.sp-card__check:hover {
  color: var(--brand-hover);
  background: var(--brand-soft);
  border-color: var(--brand);
}

.sp-map {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 14px;
  font-weight: 700;
  color: var(--brand);
  text-decoration: none;
  transition: transform var(--dur-fast) ease;
}
.sp-map:hover { transform: translateX(2px); }

.sp-card__ms { font-size: 11.5px; color: var(--text-mute); }
.sp-card__ms b { font-weight: 700; color: var(--text-soft); font-variant-numeric: tabular-nums; }

/* card transition */
.card-enter-active,
.card-leave-active { transition: opacity 0.25s ease, transform 0.25s ease; }
.card-enter-from { opacity: 0; transform: translateY(8px); }
.card-leave-to { opacity: 0; transform: translateY(-6px); }

/* ═══════════════ Facts ═══════════════ */
.sp-facts {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 20px;
  margin: 44px 0 40px;
  padding: 0;
  list-style: none;
}

.sp-fact {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 28px;
  background: var(--bg-subtle);
  border: 1px solid var(--line);
  border-radius: 18px;
  animation: sp-up 0.5s var(--ease-out) both;
  transition: transform var(--dur-fast) ease, box-shadow var(--dur-fast) ease;
}
.sp-fact:nth-child(1) { animation-delay: 0.18s; }
.sp-fact:nth-child(2) { animation-delay: 0.24s; }
.sp-fact:nth-child(3) { animation-delay: 0.3s; }
.sp-fact:hover { transform: translateY(-2px); box-shadow: var(--shadow-sm); }

.sp-fact__icon {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  color: var(--brand);
  background: var(--brand-bg);
  border-radius: 12px;
}

.sp-fact__num {
  font-size: 44px;
  font-weight: 800;
  line-height: 1;
  letter-spacing: -0.03em;
  color: var(--text);
  font-variant-numeric: tabular-nums;
}

.sp-fact__label {
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--text-mute);
}

/* ═══════════════ Integration CTA ═══════════════ */
.sp-cta {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 40px;
  align-items: center;
  padding: 56px;
  border-radius: 24px;
  background: var(--code-bg);
  animation: sp-up 0.55s var(--ease-out) 0.2s both;
}

.sp-cta__title {
  margin-bottom: 14px;
  font-size: clamp(1.9rem, 3vw, 2.625rem);
  line-height: 1.05;
  letter-spacing: -0.03em;
  font-weight: 800;
  color: var(--on-brand);
}

.sp-cta__lead {
  max-width: 44ch;
  margin-bottom: 26px;
  font-size: 17px;
  line-height: 1.6;
  color: var(--code-text);
}

.sp-cta__actions { display: flex; flex-wrap: wrap; gap: 12px; margin-bottom: 20px; }

.sp-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 54px;
  padding: 0 30px;
  font-family: inherit;
  font-size: 16px;
  font-weight: 800;
  border-radius: 12px;
  text-decoration: none;
  cursor: pointer;
  transition: background var(--dur-fast) ease, border-color var(--dur-fast) ease, transform var(--dur-fast) ease;
}
.sp-btn:active { transform: scale(0.98); }

.sp-btn--warm {
  color: var(--on-accent-warm);
  background: var(--accent-warm);
  border: 1px solid var(--accent-warm);
}
.sp-btn--warm:hover { background: var(--accent-warm-hover); border-color: var(--accent-warm-hover); }

.sp-btn--ghost {
  color: var(--on-brand);
  background: transparent;
  border: 1px solid var(--code-border);
}
.sp-btn--ghost:hover { background: var(--code-surface); border-color: var(--code-border); }

.sp-cta__trust {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: var(--code-mute);
}

/* Terminal */
.sp-term {
  min-width: 0;
  overflow: hidden;
  font-family: var(--font-mono);
  background: var(--code-surface);
  border: 1px solid var(--code-border);
  border-radius: 16px;
  box-shadow: var(--shadow-lg);
}

.sp-term__bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 16px;
  background: rgba(15, 23, 42, 0.5);
  border-bottom: 1px solid var(--code-border);
}

.sp-term__dots { display: inline-flex; gap: 6px; }
.sp-term__dots i {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--code-border);
}

.sp-term__lang {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--code-mute);
}

.sp-term__body { padding: 20px; }

.sp-term__code { position: relative; }

.sp-term__copy {
  position: absolute;
  top: 0;
  right: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 28px;
  min-height: 28px;
  padding: 4px;
  color: var(--code-mute);
  background: none;
  border: 0;
  cursor: pointer;
  transition: color var(--dur-fast) ease;
}
.sp-term__copy:hover { color: var(--code-text); }

.sp-term pre {
  margin: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font-size: 12.5px;
  line-height: 1.75;
  color: var(--code-text);
}
.sp-term code { font-family: var(--font-mono); }

.sp-c { color: var(--code-ok); }
.sp-s { color: var(--warn-border); }

.sp-cursor {
  display: inline-block;
  width: 8px;
  height: 15px;
  margin-left: 4px;
  vertical-align: -2px;
  background: var(--brand-300);
  animation: sp-blink 1.1s steps(2, start) infinite;
}

.sp-term__response {
  margin-top: 16px;
  padding-top: 14px;
  border-top: 1px solid var(--code-border);
}

.sp-term__label {
  display: block;
  margin-bottom: 8px;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--code-mute);
}

.sp-term__response pre { color: var(--code-ok); }

/* ═══════════════ Motion ═══════════════ */
@keyframes sp-up {
  from { opacity: 0; transform: translateY(14px); }
  to { opacity: 1; transform: translateY(0); }
}
@keyframes sp-spin { to { transform: rotate(360deg); } }
@keyframes sp-blink { 0%, 100% { opacity: 1; } 50% { opacity: 0; } }

.sp-sr-only {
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

/* ═══════════════ Responsive ═══════════════ */
@media (max-width: 1024px) {
  .sp-grid { gap: 20px; }
  .sp-cta { grid-template-columns: 1fr; padding: 44px; }
  .sp-facts { gap: 16px; }
}

@media (max-width: 700px) {
  .sp { padding: 28px 0 56px; }
  .sp-hero { margin-bottom: 24px; }
  .sp-hero__lead { font-size: 16px; }
  .sp-search { padding: 16px; }
  .sp-field__input { height: 50px; font-size: 16px; }
  .sp-card__title { font-size: 22px; }
  .sp-card__grid { grid-template-columns: 1fr; gap: 14px; }
  .sp-card__head { flex-wrap: wrap; }
  .sp-facts { grid-template-columns: 1fr; margin: 28px 0; }
  .sp-fact { padding: 20px; }
  .sp-fact__num { font-size: 36px; }
  .sp-cta { padding: 28px 20px; border-radius: 20px; }
  .sp-cta__actions { flex-direction: column; align-items: stretch; }
  .sp-btn { width: 100%; }
  .sp-term__body { padding: 14px; }
  .sp-term pre { white-space: pre; overflow-x: auto; overflow-wrap: normal; }
}

@media (prefers-reduced-motion: reduce) {
  .sp-hero, .sp-left, .sp-right, .sp-fact, .sp-cta { animation: none; }
  .sp-spinner, .sp-cursor { animation: none; }
  .sp-chip, .sp-item, .sp-item__arrow, .sp-fact, .sp-btn, .sp-map, .sp-copy, .sp-example { transition: none; }
  .card-enter-active, .card-leave-active,
  .list-enter-active, .list-leave-active, .list-move { transition: none; }
}
</style>
