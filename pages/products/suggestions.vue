<script setup lang="ts">
useHead({ title: 'Подсказки — APIHub' })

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
  { key: 'address',           label: 'Адрес'         },
  { key: 'address/by-fields', label: 'Адрес по полям'},
  { key: 'party',             label: 'Компания'      },
  { key: 'bank',              label: 'Банк'          },
  { key: 'fio',               label: 'ФИО'           },
  // { key: 'fio/surname',       label: 'Фамилия'       },
  // { key: 'fio/name',          label: 'Имя'           },
  // { key: 'fio/patronymic',    label: 'Отчество'      },
  { key: 'metro',             label: 'Метро'         },
  { key: 'car',               label: 'Авто'          },
  { key: 'okved',             label: 'ОКВЭД'         },
  { key: 'oktmo',             label: 'ОКТМО'         },
  { key: 'fms',               label: 'ФМС'           },
]

const activeTab = ref<TabKey>('address')
const isByFields = computed(() => activeTab.value === 'address/by-fields')

const placeholders: Record<TabKey, string> = {
  'address':          'Москва, ул Ленина 5, кв 3',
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
const query        = ref('')
const results      = ref<any[]>([])
const loading      = ref(false)
const selectedItem = ref<any>(null)
const activeIdx    = ref(0)
const skipNextFetch = ref(false)

// Поля для address/by-fields — 5 полей (Город и Нас. пункт объединены)
const byFields = reactive({ region: '', city: '', street: '', house: '', flat: '' })

// Отслеживает, в каком поле сейчас находится пользователь — для умного автозаполнения
const activeField       = ref<'region' | 'city' | 'street' | 'house' | 'flat' | null>(null)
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
    activeIdx.value = 0
    if (val.trim().length < 2) { results.value = []; return }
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
    if (val.length < 1) { results.value = []; return }
    debounceTimer = setTimeout(fetchByFields, 250)
  }, { deep: true })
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

    if (!signal.aborted) results.value = extractResults(data, tab)
  } catch (e: any) {
    if (!signal.aborted) results.value = []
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

    if (!signal.aborted) {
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
    }
  } catch {
    if (!signal.aborted) results.value = []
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

// ===================== LABELS =====================
function primaryLabel(item: any, tab: TabKey = activeTab.value): string {
  if (tab === 'metro') return item?.name ?? '—'
  // В режиме by-fields показываем только нужный уровень адреса
  if (tab === 'address/by-fields') {
    const d = item?.data
    switch (activeField.value) {
      case 'region': return d?.region_with_type || d?.region || item?.value || '—'
      case 'city':   return d?.city_with_type || d?.city || d?.settlement_with_type || d?.settlement || item?.value || '—'
      case 'street': {
        // Если улица в посёлке — показываем "ул Школьная (п Металлострой)" чтобы пользователь выбрал правильно
        const streetLabel = d?.street_with_type || d?.street || item?.value || '—'
        return d?.settlement ? `${streetLabel} (${d.settlement})` : streetLabel
      }
      case 'house':  return [d?.street_with_type || d?.street, d?.house].filter(Boolean).join(', ') || item?.value || '—'
      case 'flat':   return [d?.street_with_type || d?.street, d?.house, d?.flat ? `кв. ${d.flat}` : ''].filter(Boolean).join(', ') || item?.value || '—'
    }
  }
  return item?.value ?? '—'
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
      if (d?.postal_code) parts.push(d.postal_code)
      if (d?.metro?.[0]) parts.push(`${d.metro[0].distance?.toFixed(1) ?? '?'} км до м. ${d.metro[0].name}`)
      else if (d?.region && !d?.city) parts.push(d.region)
      else if (d?.city) parts.push(d.city)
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

// ===================== DETAIL FIELDS =====================
function selectItem(item: any, idx: number) {
  selectedItem.value = item
  activeIdx.value    = idx
  results.value      = []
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

function fiasLevelLabel(level: number | null | undefined): string | null {
  if (level == null) return null
  const map: Record<number, string> = {
    1: 'Регион', 4: 'Поселение', 5: 'Город',
    6: 'Нас. пункт', 7: 'Планировочная структура',
    8: 'Улица', 10: 'Дом', 11: 'Квартира',
  }
  return map[level] ?? `Уровень ${level}`
}

function addressFields(item: any) {
  const d = item?.data
  if (!d) return []
  const fields: any[] = []

  // Адрес
  fields.push({ label: 'Адрес', type: 'section' })
  fields.push({ label: 'Одной строкой', value: item.value, wide: true })
  if (item.unrestricted_value) fields.push({ label: 'Полный адрес', value: item.unrestricted_value, wide: true })
  if (d.postal_code) fields.push({ label: 'Индекс',    value: d.postal_code })
  if (d.region)      fields.push({ label: 'Регион',    value: d.region })
  if (d.city)        fields.push({ label: 'Город',     value: d.city })
  if (d.settlement)  fields.push({ label: 'Нас. пункт', value: d.settlement })
  if (d.street)      fields.push({ label: 'Улица',     value: d.street_with_type || d.street })
  if (d.house)       fields.push({ label: 'Дом',       value: d.house })
  if (d.flat)        fields.push({ label: 'Квартира',  value: d.flat })

  // Идентификаторы
  if (d.fias_id || d.kladr_id) {
    fields.push({ label: 'Идентификаторы', type: 'section' })
    if (d.fias_id) {
      const lvl = fiasLevelLabel(d.fias_level)
      fields.push({ label: 'ФИАС ID', value: d.fias_id + (lvl ? ` (${lvl})` : ''), wide: true })
    }
    if (d.kladr_id) fields.push({ label: 'КЛАДР ID', value: d.kladr_id, wide: true })
  }

  // Метро
  if (d.metro?.length) {
    fields.push({ label: 'Метро', type: 'section' })
    d.metro.forEach((m: any) => {
      const dist = m.distance != null ? `${Number(m.distance).toFixed(1)} км` : null
      const color = m.line_color ? `#${m.line_color}` : null
      fields.push({ label: m.name ?? 'станция', value: [dist, m.line].filter(Boolean).join(' · '), color })
    })
  }

  // Координаты
  if (d.geo_lat != null || d.geo_lon != null) {
    fields.push({ label: 'Координаты', type: 'section' })
    const ymapsUrl = (d.geo_lat != null && d.geo_lon != null)
      ? `https://yandex.ru/maps/?pt=${d.geo_lon},${d.geo_lat}&z=17&l=map`
      : null
    if (d.geo_lat != null) fields.push({ label: 'Широта',  value: String(d.geo_lat), href: ymapsUrl })
    if (d.geo_lon != null) fields.push({ label: 'Долгота', value: String(d.geo_lon), href: ymapsUrl })
  }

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
    { label: 'Адрес',      value: d.address?.value },
    { label: 'Статус',     value: d.state?.status },
  ].filter(f => f.value)
}

function detailFields(item: any, tab: TabKey) {
  if (tab === 'address' || tab === 'address/by-fields') return addressFields(item)
  if (tab === 'party')   return partyFields(item)
  if (tab === 'bank')    return bankFields(item)
  return []
}

// ===================== APIS TABLE =====================
const apis = [
  { name: 'Подсказки адреса (строка)',   endpoint: 'GET /v1/suggest/address',           desc: 'Свободный ввод — город, улица, дом, квартира' },
  { name: 'Подсказки адреса (поля)',     endpoint: 'GET /v1/suggest/address/by-fields', desc: 'Каскадный поиск по отдельным полям' },
  { name: 'Подсказки компаний',          endpoint: 'GET /v1/suggest/party',             desc: 'По ИНН, ОГРН и названию' },
  { name: 'Подсказки банков',            endpoint: 'GET /v1/suggest/bank',              desc: 'По БИК, SWIFT и названию из справочника ЦБ' },
  { name: 'Подсказки ФИО',              endpoint: 'GET /v1/suggest/fio',               desc: 'Полное имя с определением пола' },
  { name: 'Подсказки фамилии',          endpoint: 'GET /v1/suggest/fio/surname',       desc: 'Только фамилии' },
  { name: 'Подсказки имени',            endpoint: 'GET /v1/suggest/fio/name',          desc: 'Только имена' },
  { name: 'Подсказки отчества',         endpoint: 'GET /v1/suggest/fio/patronymic',    desc: 'Только отчества' },
  { name: 'Подсказки метро',            endpoint: 'GET /v1/suggest/metro',             desc: 'Станции метро с линией и координатами' },
  { name: 'Подсказки авто',             endpoint: 'GET /v1/suggest/car',               desc: 'Марки и модели автомобилей' },
  { name: 'Подсказки ОКВЭД',            endpoint: 'GET /v1/suggest/okved',             desc: 'Коды видов экономической деятельности' },
  { name: 'Подсказки ОКТМО',            endpoint: 'GET /v1/suggest/oktmo',             desc: 'Коды территорий муниципальных образований' },
  { name: 'Подсказки ФМС',              endpoint: 'GET /v1/suggest/fms',               desc: 'Подразделения МВД для паспортных данных' },
]

const useCases = [
  { title: 'Регистрация и оформление заказа',    desc: 'Снижают долю ошибок в формах на 80%, поднимают конверсию на 20%.' },
  { title: 'Заполнение договоров и счетов',      desc: 'Реквизиты компании по одному ИНН — без ручной перепечатки из ЕГРЮЛ.' },
  { title: 'KYC и проверка контрагентов',        desc: 'Автодополнение по компании сразу подтягивает статус, адрес, руководителя.' },
  { title: 'Доставка и логистика',               desc: 'Адреса с координатами и индексом — для расчёта зон доставки.' },
]
</script>

<template>
  <section class="product-page">
    <div class="container">
      <header class="product-hero">
        <div class="product-hero__tag">Подсказки</div>
        <h1>Автозаполнение в формах</h1>
        <p class="product-hero__lead">
          13 типов подсказок: адреса, компании, банки, ФИО, метро, авто, ОКВЭД, ОКТМО, ФМС.
          Снижают долю ошибок на&nbsp;80%, поднимают конверсию форм на&nbsp;20%.
        </p>
      </header>

      <!-- Демо-виджет -->
      <div class="suggest-demo">

        <!-- Tab bar -->
        <div class="suggest-demo__tabs">
          <button
            v-for="t in tabs"
            :key="t.key"
            type="button"
            class="suggest-demo__tab"
            :class="{ 'suggest-demo__tab--active': activeTab === t.key }"
            @click="activeTab = t.key"
          >
            {{ t.label }}
          </button>
        </div>

        <div class="suggest-demo__body">
          <!-- By-fields form -->
          <template v-if="isByFields">
            <div class="by-fields-form">
              <div class="by-fields-field">
                <label class="by-fields-label">Регион</label>
                <input
                  v-model="byFields.region"
                  class="sd-input"
                  placeholder="Санкт-Петербург"
                  autocomplete="off"
                  @focus="activeField = 'region'"
                />
              </div>
              <div class="by-fields-field">
                <label class="by-fields-label">Город / нас. пункт</label>
                <input
                  v-model="byFields.city"
                  class="sd-input"
                  placeholder="Москва"
                  autocomplete="off"
                  @focus="activeField = 'city'"
                />
              </div>
              <div class="by-fields-field by-fields-field--street">
                <label class="by-fields-label">Улица</label>
                <input
                  v-model="byFields.street"
                  class="sd-input"
                  placeholder="Ленина"
                  autocomplete="off"
                  @focus="activeField = 'street'"
                />
              </div>
              <div class="by-fields-field by-fields-field--narrow">
                <label class="by-fields-label">Дом</label>
                <input
                  v-model="byFields.house"
                  class="sd-input"
                  placeholder="5"
                  autocomplete="off"
                  @focus="activeField = 'house'"
                />
              </div>
              <div class="by-fields-field by-fields-field--narrow">
                <label class="by-fields-label">Кв.</label>
                <input
                  v-model="byFields.flat"
                  class="sd-input"
                  placeholder="12"
                  autocomplete="off"
                  @focus="activeField = 'flat'"
                />
              </div>
            </div>
          </template>

          <!-- Single query input -->
          <template v-else>
            <div class="sd-search-wrap">
              <!-- inline SVG — не зависит от UIcon -->
              <svg class="sd-search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>
              </svg>
              <input
                v-model="query"
                class="sd-input sd-input--main"
                :placeholder="placeholders[activeTab]"
                autocomplete="off"
                spellcheck="false"
              />
              <span v-if="loading" class="sd-spinner" />
            </div>
          </template>

          <!-- Results list -->
          <ul v-if="results.length" class="sd-list">
            <li
              v-for="(s, i) in results"
              :key="i"
              class="sd-item"
              :class="{ 'sd-item--active': i === activeIdx }"
              @click="selectItem(s, i)"
            >
              <span class="sd-item__num">{{ i + 1 }}</span>
              <span class="sd-item__body">
                <span class="sd-item__primary">{{ primaryLabel(s) }}</span>
                <span v-if="secondaryLabel(s)" class="sd-item__secondary">{{ secondaryLabel(s) }}</span>
              </span>
              <svg class="sd-item__arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                <path d="m9 18 6-6-6-6"/>
              </svg>
            </li>
          </ul>

          <!-- States -->
          <div v-else-if="!isByFields && query.length >= 2 && !loading" class="sd-state">
            Ничего не найдено — попробуйте другой запрос
          </div>
          <div v-else-if="!isByFields && query.length < 2 && !selectedItem" class="sd-state">
            Введите минимум 2 символа для поиска
          </div>
          <div v-else-if="results.length === 0 && isByFields && !selectedItem" class="sd-state">
            Заполните поля — подсказки появятся по мере ввода
          </div>

          <div v-if="!selectedItem && results.length" class="sd-tip">
            ↓ Нажмите на подсказку, чтобы увидеть все поля ответа
          </div>

          <!-- Detail panel — BELOW results -->
          <div v-if="selectedItem && detailFields(selectedItem, activeTab).length" class="sd-detail">
            <div class="sd-detail__header">
              <span class="sd-detail__title">Данные ответа API</span>
              <button class="sd-detail__close" type="button" @click="selectedItem = null; activeIdx = -1">
                ✕
              </button>
            </div>
            <div class="sd-detail__grid">
              <template v-for="f in detailFields(selectedItem, activeTab)" :key="f.label">
                <div v-if="f.type === 'section'" class="sd-detail__section">{{ f.label }}</div>
                <div v-else class="sd-detail__row" :class="{ 'sd-detail__row--wide': f.wide }">
                  <span class="sd-detail__label">
                    <span v-if="f.color" class="sd-metro-dot" :style="{ background: f.color }" />
                    {{ f.label }}
                  </span>
                  <span v-if="f.pre" class="sd-detail__value sd-detail__value--pre">{{ f.value }}</span>
                  <a v-else-if="f.href" class="sd-detail__value sd-detail__value--link" :href="f.href" target="_blank" rel="noopener">{{ f.value }}</a>
                  <span v-else class="sd-detail__value">{{ f.value }}</span>
                </div>
              </template>
            </div>
          </div>
        </div>
      </div>

      <!-- API внутри продукта -->
      <div class="product-apis">
        <h2>API внутри продукта</h2>
        <p class="product-apis__lead">
          Все 13 типов подсказок включены в подписку с общим лимитом запросов в день.
        </p>
        <table class="rate-table">
          <thead>
            <tr><th>API</th><th>Endpoint</th><th>Что делает</th><th>Подписка</th></tr>
          </thead>
          <tbody>
            <tr v-for="a in apis" :key="a.endpoint">
              <td><b>{{ a.name }}</b></td>
              <td><code>{{ a.endpoint }}</code></td>
              <td>{{ a.desc }}</td>
              <td><span class="api-badge api-badge--in">Входит</span></td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- Use-cases -->
      <div class="usecases">
        <h2>Кому пригодится</h2>
        <div class="usecases__grid">
          <div v-for="u in useCases" :key="u.title" class="usecase">
            <h3>{{ u.title }}</h3>
            <p>{{ u.desc }}</p>
          </div>
        </div>
      </div>

      <div class="product-cta">
        <h2>Начните за минуту</h2>
        <p>Регистрация без подписания бумаг. Тариф «Лёгкий» — от 9 900 ₽ в год.</p>
        <div class="product-cta__row">
          <button type="button" class="btn btn--primary btn--lg" @click="openSignup">Получить API-ключ</button>
          <NuxtLink to="/pricing" class="btn btn--ghost btn--lg">Цены</NuxtLink>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
/* ═══════════════════════════════════════════════
   SUGGEST DEMO — widget
   ═══════════════════════════════════════════════ */

.suggest-demo {
  margin: 0 auto 56px;
  max-width: 860px;
  border-radius: 16px;
  border: 2px solid #cbd5e1;
  box-shadow:
    0 8px 40px -8px rgba(15, 23, 42, 0.18),
    0 2px 8px -2px rgba(15, 23, 42, 0.08);
  background: #fff;
  overflow: hidden;
}

/* ── Tab bar ── */
.suggest-demo__tabs {
  display: flex;
  background: #f1f5f9;
  border-bottom: 2px solid #cbd5e1;
  overflow-x: auto;
  scrollbar-width: none;
  padding: 0 8px;
  gap: 2px;
}
.suggest-demo__tabs::-webkit-scrollbar { display: none; }

.suggest-demo__tab {
  padding: 13px 16px;
  font-size: 13px;
  font-weight: 600;
  color: #475569;
  background: none;
  border: none;
  border-bottom: 3px solid transparent;
  cursor: pointer;
  white-space: nowrap;
  transition: color 0.15s, border-color 0.15s;
  font-family: inherit;
  margin-bottom: -2px;
}
.suggest-demo__tab:hover { color: #0d9488; }
.suggest-demo__tab--active {
  color: #0d9488;
  border-bottom-color: #0d9488;
  font-weight: 700;
}

/* ── Body ── */
.suggest-demo__body {
  padding: 24px 28px;
}

/* ── By-fields form ── */
.by-fields-form {
  display: grid;
  grid-template-columns: 1fr 1fr 2fr 0.8fr 0.8fr;
  gap: 12px;
  margin-bottom: 20px;
  align-items: end;
}
.by-fields-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.by-fields-label {
  font-size: 11px;
  font-weight: 700;
  color: #475569;
  text-transform: uppercase;
  letter-spacing: 0.07em;
  white-space: nowrap;
}

/* ── Base input ── */
.sd-input {
  width: 100%;
  box-sizing: border-box;
  padding: 11px 16px;
  font-size: 15px;
  font-weight: 500;
  color: #0f172a;
  background: #fff;
  border: 2px solid #cbd5e1;
  border-radius: 10px;
  outline: none;
  font-family: inherit;
  transition: border-color 0.15s, box-shadow 0.15s;
  appearance: none;
  -webkit-appearance: none;
}
.sd-input:focus {
  border-color: #0d9488;
  box-shadow: 0 0 0 3px rgba(13, 148, 136, 0.18);
}
.sd-input::placeholder { color: #94a3b8; }

/* ── Main search wrap + icon ── */
.sd-search-wrap {
  position: relative;
  margin-bottom: 18px;
}

.sd-search-icon {
  position: absolute;
  left: 18px;
  top: 50%;
  transform: translateY(-50%);
  width: 22px;
  height: 22px;
  color: #64748b;
  pointer-events: none;
  flex-shrink: 0;
}

.sd-input--main {
  font-size: 18px;
  /* padding-left с запасом под иконку — !important чтобы перебить базовый .sd-input shorthand */
  padding-top: 16px !important;
  padding-right: 50px !important;
  padding-bottom: 16px !important;
  padding-left: 54px !important;
  border-radius: 12px;
  border-width: 2px;
}

/* ── Spinner ── */
.sd-spinner {
  position: absolute;
  right: 18px;
  top: 50%;
  transform: translateY(-50%);
  width: 20px;
  height: 20px;
  border: 2.5px solid #e2e8f0;
  border-top-color: #0d9488;
  border-radius: 50%;
  animation: sd-spin 0.65s linear infinite;
}
@keyframes sd-spin { to { transform: translateY(-50%) rotate(360deg); } }

/* ── Results list ── */
.sd-list {
  list-style: none;
  padding: 0;
  margin: 0 0 4px;
  border: 2px solid #cbd5e1;
  border-radius: 12px;
  overflow: hidden;
  background: #fff;
}

.sd-item {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 14px 18px;
  border-bottom: 1px solid #e2e8f0;
  cursor: pointer;
  transition: background 0.1s;
}
.sd-item:last-child { border-bottom: none; }
.sd-item:hover { background: #f0fdfa; }
.sd-item--active {
  background: #ccfbf1;
  border-left: 4px solid #0d9488;
  padding-left: 14px;
}

.sd-item__num {
  flex-shrink: 0;
  width: 26px;
  height: 26px;
  background: #f1f5f9;
  border-radius: 7px;
  font-size: 12px;
  font-weight: 700;
  color: #64748b;
  display: flex;
  align-items: center;
  justify-content: center;
}
.sd-item--active .sd-item__num {
  background: #5eead4;
  color: #0f766e;
}

.sd-item__body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.sd-item__primary {
  font-size: 16px;
  font-weight: 600;
  color: #0f172a;
  line-height: 1.35;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.sd-item__secondary {
  font-size: 13px;
  color: #475569;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.sd-item__arrow {
  flex-shrink: 0;
  width: 18px;
  height: 18px;
  color: #94a3b8;
  transition: color 0.1s;
}
.sd-item:hover .sd-item__arrow,
.sd-item--active .sd-item__arrow { color: #0d9488; }

/* ── States ── */
.sd-state {
  font-size: 14px;
  color: #64748b;
  padding: 18px 0 6px;
}
.sd-tip {
  font-size: 13px;
  color: #94a3b8;
  margin-top: 10px;
}

/* ══ Detail panel — BELOW results ══ */
.sd-detail {
  margin-top: 20px;
  border: 2px solid #99f6e4;
  border-radius: 14px;
  overflow: hidden;
  background: #f0fdfa;
}

.sd-detail__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 20px;
  background: #ccfbf1;
  border-bottom: 2px solid #99f6e4;
}

.sd-detail__title {
  font-size: 12px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.1em;
  color: #0f766e;
}

.sd-detail__close {
  width: 28px;
  height: 28px;
  border-radius: 7px;
  border: 1.5px solid #5eead4;
  background: #fff;
  cursor: pointer;
  color: #0f766e;
  font-size: 14px;
  font-weight: 700;
  transition: background 0.1s, color 0.1s, border-color 0.1s;
  display: flex;
  align-items: center;
  justify-content: center;
  line-height: 1;
}
.sd-detail__close:hover {
  background: #fee2e2;
  color: #dc2626;
  border-color: #fca5a5;
}

.sd-detail__grid {
  padding: 16px 20px 20px;
  display: grid;
  grid-template-columns: 1fr 1fr;
  column-gap: 24px;
  row-gap: 0;
}

.sd-detail__section {
  grid-column: 1 / -1;
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.1em;
  color: #0d9488;
  padding: 14px 0 6px;
  border-bottom: 2px solid #5eead4;
  margin-bottom: 4px;
  margin-top: 6px;
}
.sd-detail__section:first-child { margin-top: 0; padding-top: 0; }

.sd-detail__row {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px 0;
  border-bottom: 1px solid #d1fae5;
}
.sd-detail__row:last-child { border-bottom: none; }
.sd-detail__row--wide { grid-column: 1 / -1; }

.sd-detail__label {
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.07em;
  color: #64748b;
  display: flex;
  align-items: center;
  gap: 6px;
}
.sd-metro-dot {
  flex-shrink: 0;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  display: inline-block;
}
.sd-detail__value {
  font-size: 15px;
  color: #0f172a;
  font-weight: 500;
  word-break: break-word;
  line-height: 1.45;
}
.sd-detail__value--link {
  font-size: 15px;
  font-weight: 500;
  color: #0d9488;
  text-decoration: underline;
  text-underline-offset: 3px;
  line-height: 1.45;
  cursor: pointer;
}
.sd-detail__value--link:hover { color: #0f766e; }
.sd-detail__value--pre {
  white-space: pre-line;
  font-size: 13px;
  line-height: 1.65;
  color: #1e293b;
}

/* ── Responsive ── */
@media (max-width: 720px) {
  .by-fields-form { grid-template-columns: 1fr 1fr; }
  .by-fields-field--street { grid-column: 1 / -1; }
  .sd-detail__grid { grid-template-columns: 1fr; }
  .sd-detail__row--wide { grid-column: 1; }
}
@media (max-width: 480px) {
  .by-fields-form { grid-template-columns: 1fr; }
  .suggest-demo__body { padding: 16px; }
  .sd-input--main { font-size: 16px; padding: 13px 44px 13px 46px; }
}
</style>
