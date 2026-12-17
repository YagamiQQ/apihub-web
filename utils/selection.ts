// utils/selection.ts
// Типы, нормализация ответа и словари для страницы «Подбор компаний».
// Контракт: GET /api/v1/party/selection (gateway -> backend /api/party/selection).

export type SelectionTab = 'all' | 'legal' | 'individual' | 'ip'
export type SelectionStatusKey = '' | 'active' | 'inactive' | 'liquidating'
export type SelectionOkvedMode = 'main' | 'any'
export type SelectionContact = '' | 'phone' | 'email' | 'site' | 'any'
export type SelectionMsp = '' | 'yes' | 'no'

export interface SelectionFilters {
  q: string
  type: SelectionTab
  sort: string
  order: 'asc' | 'desc'
  region: string
  okved: string
  okved_mode: SelectionOkvedMode
  status: SelectionStatusKey
  opf: string
  date_from: string
  date_to: string
  msp: SelectionMsp
  msp_category: string
  contact: SelectionContact
  revenue_from: string
  revenue_to: string
  revenue_year: string
  profit_from: string
  profit_to: string
  tax_from: string
  tax_to: string
  tax_year: string
  employees_from: string
  employees_to: string
  debt_from: string
  debt_to: string
}

export interface SelectionItem {
  name: string
  inn: string
  ogrn: string
  type: string
  status: string
  region: string
  region_name: string
  address: string
  okved: string
  okved_name: string
  registration_date: string
  is_msp: boolean | null
  category: string
  source: string
  found_in: string[]
  revenue: number | null
  profit: number | null
  revenue_year: string
  tax: number | null
  tax_year: string
  employees: number | null
  debt: number | null
  manager: string
  revenue_delta: number | null
  profit_delta: number | null
}

export interface SelectionUnavailable {
  key: string
  label: string
  reason: string
}

export interface SelectionResponse {
  available: boolean
  total: number
  total_all: number
  counts: { all: number; legal: number; individual: number; ip: number }
  limit: number
  offset: number
  items: SelectionItem[]
  unavailable_filters: SelectionUnavailable[]
}

export const DEFAULT_FILTERS: SelectionFilters = {
  q: '',
  type: 'all',
  sort: 'name',
  order: 'asc',
  region: '',
  okved: '',
  okved_mode: 'main',
  status: '',
  opf: '',
  date_from: '',
  date_to: '',
  msp: '',
  msp_category: '',
  contact: '',
  revenue_from: '',
  revenue_to: '',
  revenue_year: '',
  profit_from: '',
  profit_to: '',
  tax_from: '',
  tax_to: '',
  tax_year: '',
  employees_from: '',
  employees_to: '',
  debt_from: '',
  debt_to: '',
}

export const SORT_OPTIONS: Array<{ key: string; order: 'asc' | 'desc'; label: string }> = [
  { key: 'name', order: 'asc', label: 'Название (А–Я)' },
  { key: 'revenue', order: 'desc', label: 'Выручка (по убыванию)' },
  { key: 'profit', order: 'desc', label: 'Прибыль (по убыванию)' },
  { key: 'tax', order: 'desc', label: 'Налоги (по убыванию)' },
  { key: 'employees', order: 'desc', label: 'Численность (по убыванию)' },
  { key: 'date_desc', order: 'desc', label: 'Дата регистрации (сначала новые)' },
  { key: 'date_asc', order: 'asc', label: 'Дата регистрации (сначала старые)' },
]
export const FILTER_KEYS: Array<keyof SelectionFilters> = [
  'region', 'okved', 'okved_mode', 'status', 'opf', 'date_from', 'date_to',
  'msp', 'msp_category', 'contact', 'revenue_from', 'revenue_to', 'revenue_year',
  'profit_from', 'profit_to', 'tax_from', 'tax_to', 'tax_year',
  'employees_from', 'employees_to', 'debt_from', 'debt_to',
]

export const TAB_OPTIONS: Array<{ key: SelectionTab; label: string }> = [
  { key: 'all', label: 'Все' },
  { key: 'legal', label: 'Юрлица' },
  { key: 'individual', label: 'Физлица' },
  { key: 'ip', label: 'ИП' },
]

export const STATUS_OPTIONS: Array<{ value: SelectionStatusKey; label: string }> = [
  { value: '', label: 'Любой статус' },
  { value: 'active', label: 'Действующая' },
  { value: 'inactive', label: 'Недействующая' },
  { value: 'liquidating', label: 'В ликвидации' },
]

export const OPF_OPTIONS: Array<{ value: string; label: string }> = [
  { value: '', label: 'Любая ОПФ' },
  { value: 'ООО', label: 'ООО — общество с ограниченной ответственностью' },
  { value: 'АО', label: 'АО — акционерное общество' },
  { value: 'ПАО', label: 'ПАО — публичное акционерное общество' },
  { value: 'ЗАО', label: 'ЗАО — закрытое акционерное общество' },
  { value: 'ОАО', label: 'ОАО — открытое акционерное общество' },
  { value: 'ИП', label: 'ИП — индивидуальный предприниматель' },
  { value: 'ГУП', label: 'ГУП — государственное унитарное предприятие' },
  { value: 'МУП', label: 'МУП — муниципальное унитарное предприятие' },
  { value: 'КФХ', label: 'КФХ — крестьянское (фермерское) хозяйство' },
  { value: 'НКО', label: 'НКО — некоммерческая организация' },
  { value: 'ТСЖ', label: 'ТСЖ — товарищество собственников жилья' },
]

export const MSP_CATEGORY_OPTIONS: Array<{ value: string; label: string }> = [
  { value: '', label: 'Любая категория' },
  { value: 'micro', label: 'Микропредприятие' },
  { value: 'small', label: 'Малое предприятие' },
  { value: 'medium', label: 'Среднее предприятие' },
]

export const CONTACT_OPTIONS: Array<{ value: SelectionContact; label: string }> = [
  { value: '', label: 'Не важно' },
  { value: 'any', label: 'Любые контакты' },
  { value: 'phone', label: 'Есть телефон' },
  { value: 'email', label: 'Есть email' },
  { value: 'site', label: 'Есть сайт' },
]

export const OKVED_MODE_OPTIONS: Array<{ value: SelectionOkvedMode; label: string }> = [
  { value: 'main', label: 'Основной' },
  { value: 'any', label: 'Основной или дополнительный' },
]

export const REGION_OPTIONS: Array<{ value: string; label: string }> = [
  { value: '', label: 'Все регионы' },
  { value: '77', label: 'Москва' },
  { value: '78', label: 'Санкт-Петербург' },
  { value: '50', label: 'Московская область' },
  { value: '47', label: 'Ленинградская область' },
  { value: '23', label: 'Краснодарский край' },
  { value: '61', label: 'Ростовская область' },
  { value: '66', label: 'Свердловская область' },
  { value: '54', label: 'Новосибирская область' },
  { value: '16', label: 'Республика Татарстан' },
  { value: '02', label: 'Республика Башкортостан' },
  { value: '52', label: 'Нижегородская область' },
  { value: '74', label: 'Челябинская область' },
  { value: '63', label: 'Самарская область' },
  { value: '59', label: 'Пермский край' },
  { value: '38', label: 'Иркутская область' },
  { value: '55', label: 'Омская область' },
  { value: '72', label: 'Тюменская область' },
  { value: '34', label: 'Волгоградская область' },
  { value: '64', label: 'Саратовская область' },
  { value: '36', label: 'Воронежская область' },
  { value: '42', label: 'Кемеровская область' },
  { value: '30', label: 'Астраханская область' },
  { value: '26', label: 'Ставропольский край' },
  { value: '33', label: 'Владимирская область' },
  { value: '31', label: 'Белгородская область' },
  { value: '44', label: 'Костромская область' },
  { value: '51', label: 'Мурманская область' },
  { value: '53', label: 'Новгородская область' },
  { value: '60', label: 'Псковская область' },
  { value: '69', label: 'Тверская область' },
  { value: '71', label: 'Тульская область' },
  { value: '76', label: 'Ярославская область' },
  { value: '10', label: 'Республика Карелия' },
  { value: '11', label: 'Республика Коми' },
  { value: '83', label: 'Ненецкий автономный округ' },
  { value: '29', label: 'Архангельская область' },
  { value: '35', label: 'Вологодская область' },
  { value: '39', label: 'Калининградская область' },
  { value: '40', label: 'Калужская область' },
  { value: '46', label: 'Курская область' },
  { value: '48', label: 'Липецкая область' },
  { value: '57', label: 'Орловская область' },
  { value: '62', label: 'Рязанская область' },
  { value: '67', label: 'Смоленская область' },
  { value: '68', label: 'Тамбовская область' },
  { value: '73', label: 'Ульяновская область' },
  { value: '79', label: 'Еврейская автономная область' },
  { value: '25', label: 'Приморский край' },
  { value: '27', label: 'Хабаровский край' },
  { value: '28', label: 'Амурская область' },
  { value: '41', label: 'Камчатский край' },
  { value: '49', label: 'Магаданская область' },
  { value: '65', label: 'Сахалинская область' },
  { value: '87', label: 'Чукотский автономный округ' },
  { value: '14', label: 'Республика Саха (Якутия)' },
  { value: '75', label: 'Забайкальский край' },
  { value: '17', label: 'Республика Тыва' },
  { value: '19', label: 'Республика Хакасия' },
  { value: '22', label: 'Алтайский край' },
  { value: '04', label: 'Республика Алтай' },
  { value: '45', label: 'Курганская область' },
  { value: '03', label: 'Республика Бурятия' },
  { value: '01', label: 'Республика Адыгея' },
  { value: '05', label: 'Республика Дагестан' },
  { value: '06', label: 'Республика Ингушетия' },
  { value: '07', label: 'Кабардино-Балкарская Республика' },
  { value: '08', label: 'Республика Калмыкия' },
  { value: '09', label: 'Карачаево-Черкесская Республика' },
  { value: '12', label: 'Республика Марий Эл' },
  { value: '13', label: 'Республика Мордовия' },
  { value: '15', label: 'Республика Северная Осетия — Алания' },
  { value: '18', label: 'Удмуртская Республика' },
  { value: '20', label: 'Чеченская Республика' },
  { value: '21', label: 'Чувашская Республика' },
  { value: '24', label: 'Красноярский край' },
  { value: '32', label: 'Брянская область' },
  { value: '37', label: 'Ивановская область' },
  { value: '43', label: 'Кировская область' },
  { value: '56', label: 'Оренбургская область' },
  { value: '58', label: 'Пензенская область' },
  { value: '70', label: 'Томская область' },
  { value: '86', label: 'Ханты-Мансийский автономный округ — Югра' },
  { value: '89', label: 'Ямало-Ненецкий автономный округ' },
  { value: '91', label: 'Республика Крым' },
  { value: '92', label: 'Севастополь' },
]

export const YEAR_OPTIONS: string[] = Array.from({ length: 15 }, (_, i) => String(new Date().getFullYear() - i))

const UNAVAILABLE_FALLBACK: Record<string, string> = {
  procurement: 'Госзакупки',
  procurement_contracts: 'Госзакупки',
  rnp: 'РНП (недобросовестные поставщики)',
  sanctions: 'Санкции',
  inspections: 'Проверки',
  trademarks: 'Товарные знаки',
  pledges: 'Залоги',
  leasing: 'Лизинг',
  facts: 'Сущфакты',
  sudfacts: 'Сущфакты',
  courts: 'Суды',
  fssp: 'Исполнительные производства (ФССП)',
  crm_export: 'Экспорт в CRM',
  excel_export: 'Экспорт в Excel',
  export: 'Экспорт',
}

const UNAVAILABLE_DEFAULT_KEYS = [
  'procurement', 'rnp', 'sanctions', 'inspections', 'trademarks', 'pledges',
  'leasing', 'facts', 'courts', 'fssp', 'crm_export', 'excel_export',
]

export function unavailableLabel(key: string): string {
  return UNAVAILABLE_FALLBACK[key] || key
}

export function normalizeUnavailable(raw: unknown): SelectionUnavailable[] {
  let list: unknown[] = []
  if (Array.isArray(raw)) list = raw
  else if (raw && typeof raw === 'object') list = Object.keys(raw as Record<string, unknown>)
  if (!list.length) {
    return UNAVAILABLE_DEFAULT_KEYS.map(key => ({
      key,
      label: unavailableLabel(key),
      reason: 'Источник не загружен',
    }))
  }
  const seen = new Set<string>()
  const result: SelectionUnavailable[] = []
  for (const entry of list) {
    if (typeof entry === 'string') {
      const key = entry.trim()
      if (!key || seen.has(key)) continue
      seen.add(key)
      result.push({ key, label: unavailableLabel(key), reason: 'Источник не загружен' })
    } else if (entry && typeof entry === 'object') {
      const obj = entry as Record<string, any>
      const key = String(obj.key ?? obj.id ?? obj.code ?? obj.name ?? '').trim()
      const label = String(obj.label ?? obj.title ?? obj.name ?? unavailableLabel(key)).trim()
      if (!key && !label) continue
      if (seen.has(key || label)) continue
      seen.add(key || label)
      result.push({
        key: key || label,
        label,
        reason: String(obj.reason ?? obj.message ?? 'Источник не загружен'),
      })
    }
  }
  return result.length
    ? result
    : UNAVAILABLE_DEFAULT_KEYS.map(key => ({ key, label: unavailableLabel(key), reason: 'Источник не загружен' }))
}

function pick(obj: Record<string, any>, ...keys: string[]): any {
  for (const key of keys) {
    if (obj[key] !== undefined && obj[key] !== null) return obj[key]
  }
  return undefined
}

function asString(value: unknown): string {
  if (value === null || value === undefined) return ''
  return String(value).trim()
}

export function asNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  const raw = String(value).replace(/[\s\u00a0]/g, '').replace(',', '.')
  const num = Number(raw)
  return Number.isFinite(num) ? num : null
}

export function asBool(value: unknown): boolean | null {
  if (value === null || value === undefined || value === '') return null
  if (typeof value === 'boolean') return value
  const raw = String(value).toLowerCase()
  if (['true', '1', 'yes', 'да', 'y'].includes(raw)) return true
  if (['false', '0', 'no', 'нет', 'n'].includes(raw)) return false
  return null
}

export function normalizeItem(raw: Record<string, any>): SelectionItem {
  const inn = asString(pick(raw, 'inn', 'INN'))
  const typeRaw = asString(pick(raw, 'type', 'party_type', 'partyType')).toLowerCase()
  const type = typeRaw || (inn.length === 12 ? 'individual' : 'legal')
  const statusRaw = asString(pick(raw, 'status', 'state', 'status_code', 'statusCode'))
  const foundRaw = pick(raw, 'found_in', 'foundIn', 'sources')
  const found_in = Array.isArray(foundRaw)
    ? foundRaw.map(v => asString(v)).filter(Boolean)
    : asString(foundRaw) ? asString(foundRaw).split(/[,;]/).map(s => s.trim()).filter(Boolean) : []
  const isMsp = asBool(pick(raw, 'is_msp', 'isMsp', 'msp'))
  return {
    name: asString(pick(raw, 'name', 'short_name', 'shortName', 'display_name', 'displayName')),
    inn,
    ogrn: asString(pick(raw, 'ogrn', 'OGRN', 'ogrnip')),
    type,
    status: statusRaw,
    region: asString(pick(raw, 'region', 'region_code', 'regionCode')),
    region_name: asString(pick(raw, 'region_name', 'regionName', 'region_title')),
    address: asString(pick(raw, 'address', 'legal_address', 'legalAddress')),
    okved: asString(pick(raw, 'okved', 'okved_code', 'okvedCode')),
    okved_name: asString(pick(raw, 'okved_name', 'okvedName')),
    registration_date: asString(pick(raw, 'registration_date', 'registrationDate', 'reg_date', 'regDate', 'registered_at')),
    is_msp: isMsp,
    category: asString(pick(raw, 'category', 'msp_category', 'mspCategory')),
    source: asString(pick(raw, 'source', 'source_name')),
    found_in,
    revenue: asNumber(pick(raw, 'revenue', 'revenue_value', 'revenueValue')),
    profit: asNumber(pick(raw, 'profit', 'profit_value', 'profitValue')),
    revenue_year: asString(pick(raw, 'revenue_year', 'revenueYear')),
    tax: asNumber(pick(raw, 'tax', 'taxes', 'tax_value', 'taxValue')),
    tax_year: asString(pick(raw, 'tax_year', 'taxYear')),
    employees: asNumber(pick(raw, 'employees', 'employee_count', 'employeeCount', 'headcount')),
    debt: asNumber(pick(raw, 'debt', 'arrears', 'tax_debt', 'taxDebt', 'nedoimka')),
    manager: asString(pick(raw, 'manager', 'head', 'director', 'ceo')),
    revenue_delta: asNumber(pick(raw, 'revenue_delta', 'revenueDelta', 'revenue_change', 'revenueChange')),
    profit_delta: asNumber(pick(raw, 'profit_delta', 'profitDelta', 'profit_change', 'profitChange')),
  }
}

export function normalizeSelectionResponse(raw: any): SelectionResponse {
  let body = raw
  if (body && typeof body === 'object' && body.data && typeof body.data === 'object' && !Array.isArray(body.items)) {
    body = body.data
  } else if (body && typeof body === 'object' && body.result && typeof body.result === 'object' && !Array.isArray(body.items)) {
    body = body.result
  }
  body = body && typeof body === 'object' ? body : {}
  const countsRaw = body.counts && typeof body.counts === 'object' ? body.counts : {}
  const itemsRaw = Array.isArray(body.items) ? body.items : Array.isArray(body.results) ? body.results : []
  const items = itemsRaw.map((item: any) => normalizeItem(item && typeof item === 'object' ? item : {}))
  const total = asNumber(pick(body, 'total', 'total_count', 'totalCount')) ?? items.length
  const totalAll = asNumber(pick(body, 'total_all', 'totalAll')) ?? total
  const allCount = asNumber(pick(countsRaw, 'all', 'total')) ?? totalAll
  const legalCount = asNumber(pick(countsRaw, 'legal', 'ul', 'legal_count', 'legalCount')) ?? 0
  const individualCount = asNumber(pick(countsRaw, 'individual', 'fl', 'physical', 'individual_count', 'individualCount')) ?? 0
  const ipCount = asNumber(pick(countsRaw, 'ip', 'ip_count', 'ipCount')) ?? individualCount
  const unavailableRaw = pick(body, 'unavailable_filters', 'unavailableFilters', 'unavailable')
  return {
    available: asBool(pick(body, 'available', 'is_available', 'isAvailable')) ?? true,
    total,
    total_all: totalAll,
    counts: { all: allCount, legal: legalCount, individual: individualCount, ip: ipCount },
    limit: asNumber(pick(body, 'limit', 'page_size', 'pageSize')) ?? items.length,
    offset: asNumber(pick(body, 'offset', 'skip')) ?? 0,
    items,
    unavailable_filters: normalizeUnavailable(unavailableRaw),
  }
}

/** Параметры запроса к API из состояния фильтров (без пустых значений). */
export function filtersToParams(filters: SelectionFilters, limit: number, offset: number): Record<string, string> {
  const params: Record<string, string> = {
    limit: String(limit),
    offset: String(offset),
    sort: filters.sort,
  }
  if (filters.q.trim()) params.q = filters.q.trim()
  if (filters.type !== 'all') params.type = filters.type.toUpperCase()
  if (filters.region) params.region = filters.region
  if (filters.okved.trim()) {
    params.okved = filters.okved.trim()
    params.okved_scope = filters.okved_mode
  }
  if (filters.status) params.status = filters.status.toUpperCase()
  if (filters.opf) params.opf = filters.opf.toUpperCase()
  if (filters.date_from) params.date_from = filters.date_from
  if (filters.date_to) params.date_to = filters.date_to
  if (filters.msp) params.is_msp = filters.msp === 'yes' ? 'true' : 'false'
  if (filters.msp_category) params.category = filters.msp_category.toUpperCase()
  if (filters.contact) {
    if (filters.contact === 'phone') params.has_phone = 'true'
    else if (filters.contact === 'email') params.has_email = 'true'
    else if (filters.contact === 'site') params.has_website = 'true'
    else params.has_contacts = 'true'
  }
  if (filters.revenue_from) params.revenue_from = filters.revenue_from
  if (filters.revenue_to) params.revenue_to = filters.revenue_to
  if (filters.revenue_year) params.revenue_year = filters.revenue_year
  if (filters.profit_from) params.profit_from = filters.profit_from
  if (filters.profit_to) params.profit_to = filters.profit_to
  if (filters.tax_from) params.tax_from = filters.tax_from
  if (filters.tax_to) params.tax_to = filters.tax_to
  if (filters.tax_year) params.tax_year = filters.tax_year
  if (filters.employees_from) params.employees_from = filters.employees_from
  if (filters.employees_to) params.employees_to = filters.employees_to
  if (filters.debt_from) params.debt_from = filters.debt_from
  if (filters.debt_to) params.debt_to = filters.debt_to
  return params
}

/** Публичные query-параметры страницы (URL sync). */
export function filtersToUrlQuery(filters: SelectionFilters): Record<string, string> {
  const params = filtersToParams(filters, 0, 0)
  delete params.limit
  delete params.offset
  if (filters.sort === DEFAULT_FILTERS.sort && filters.order === DEFAULT_FILTERS.order) {
    delete params.sort
    delete params.order
  }
  return params
}

/** Восстановление фильтров из URL query (с алиасами). */
export function filtersFromUrlQuery(query: Record<string, any>): SelectionFilters {
  const get = (...keys: string[]): string => {
    for (const key of keys) {
      const v = query[key]
      const val = Array.isArray(v) ? v[0] : v
      if (val !== undefined && val !== null && String(val).trim() !== '') return String(val).trim()
    }
    return ''
  }
  const typeRaw = get('type').toLowerCase()
  const type: SelectionTab =
    typeRaw === 'legal' || typeRaw === 'ul' || typeRaw === 'юл' ? 'legal'
      : typeRaw === 'individual' || typeRaw === 'fl' || typeRaw === 'physical' || typeRaw === 'фл' ? 'individual'
        : typeRaw === 'ip' || typeRaw === 'ип' ? 'ip'
          : 'all'
  const rawSort = get('sort') || DEFAULT_FILTERS.sort
  const orderRaw = get('order').toLowerCase()
  let sortRaw = rawSort
  if (rawSort === 'registration_date') sortRaw = orderRaw === 'asc' ? 'date_asc' : 'date_desc'
  const sortMeta = SORT_OPTIONS.find(o => o.key === sortRaw)
  const order: 'asc' | 'desc' = orderRaw === 'asc' || orderRaw === 'desc'
    ? orderRaw
    : (sortMeta?.order ?? 'asc')
  const statusRaw = get('status').toLowerCase()
  const status: SelectionStatusKey =
    statusRaw === 'active' || statusRaw === 'действующая' ? 'active'
      : statusRaw === 'inactive' || statusRaw === 'недействующая' ? 'inactive'
        : statusRaw === 'liquidating' || statusRaw === 'liquidated' || statusRaw === 'ликвидация' ? 'liquidating'
          : ''
  const mspRaw = get('msp', 'is_msp').toLowerCase()
  const msp: SelectionMsp = ['yes', 'true', '1', 'да'].includes(mspRaw)
    ? 'yes'
    : ['no', 'false', '0', 'нет'].includes(mspRaw) ? 'no' : ''
  const contactRaw = get('contact').toLowerCase()
  const contact: SelectionContact = ['phone', 'email', 'site', 'any'].includes(contactRaw)
    ? contactRaw as SelectionContact
    : ''
  const okvedMode: SelectionOkvedMode = get('okved_mode') === 'any' ? 'any' : 'main'
  return {
    ...DEFAULT_FILTERS,
    q: get('q'),
    type,
    sort: sortRaw,
    order,
    region: get('region'),
    okved: get('okved'),
    okved_mode: okvedMode,
    status,
    opf: get('opf'),
    date_from: get('date_from'),
    date_to: get('date_to'),
    msp,
    msp_category: get('msp_category'),
    contact,
    revenue_from: get('revenue_from'),
    revenue_to: get('revenue_to'),
    revenue_year: get('revenue_year'),
    profit_from: get('profit_from'),
    profit_to: get('profit_to'),
    tax_from: get('tax_from'),
    tax_to: get('tax_to'),
    tax_year: get('tax_year'),
    employees_from: get('employees_from'),
    employees_to: get('employees_to'),
    debt_from: get('debt_from'),
    debt_to: get('debt_to'),
  }
}

/** Количество активных фильтров (без q/type/sort/order). */
export function activeFilterCount(filters: SelectionFilters): number {
  let count = 0
  for (const key of FILTER_KEYS) {
    if (key === 'okved_mode') {
      if (filters.okved.trim() && filters.okved_mode !== 'main') count++
      continue
    }
    const value = filters[key]
    if (String(value ?? '').trim() !== '') count++
  }
  return count
}

export function regionLabel(code: string): string {
  return REGION_OPTIONS.find(r => r.value === code)?.label || code
}

export function statusMeta(status: string): { label: string; tone: 'ok' | 'bad' | 'warn' | 'neutral' } {
  const raw = String(status || '').toLowerCase()
  if (['active', 'действующая', 'действующее', 'действующий'].includes(raw)) {
    return { label: 'Действующая', tone: 'ok' }
  }
  if (['liquidating', 'ликвидация', 'в процессе ликвидации', 'in_ liquidation'].includes(raw)) {
    return { label: 'В ликвидации', tone: 'warn' }
  }
  if (['liquidated', 'inactive', 'недействующая', 'ликвидирована', 'прекращена'].includes(raw)) {
    return { label: 'Недействующая', tone: 'bad' }
  }
  return { label: status || 'Статус не указан', tone: 'neutral' }
}

export function typeLabel(type: string, inn = ''): string {
  const raw = String(type || '').toLowerCase()
  if (raw === 'ip' || (inn.length === 12 && raw.includes('ip'))) return 'ИП'
  if (raw.startsWith('legal') || raw === 'ul' || raw === 'юл') return 'Юридическое лицо'
  if (raw.startsWith('ind') || raw === 'fl' || raw === 'фл') return 'Физическое лицо'
  if (raw === 'ip') return 'ИП'
  return inn.length === 12 ? 'Физическое лицо / ИП' : 'Юридическое лицо'
}

export function mspCategoryLabel(category: string): string {
  const raw = String(category || '').toLowerCase()
  if (raw === 'micro' || raw === 'микро') return 'Микропредприятие'
  if (raw === 'small' || raw === 'малое') return 'Малое предприятие'
  if (raw === 'medium' || raw === 'среднее') return 'Среднее предприятие'
  return category || ''
}

export function formatNumberRu(value: number | null): string {
  if (value === null || value === undefined) return '—'
  return new Intl.NumberFormat('ru-RU').format(value)
}

export function formatMoney(value: number | null): string {
  if (value === null || value === undefined) return '—'
  const abs = Math.abs(value)
  const sign = value < 0 ? '−' : ''
  if (abs >= 1_000_000_000) return `${sign}${(abs / 1_000_000_000).toLocaleString('ru-RU', { maximumFractionDigits: 2 })} млрд ₽`
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toLocaleString('ru-RU', { maximumFractionDigits: 2 })} млн ₽`
  if (abs >= 1_000) return `${sign}${(abs / 1_000).toLocaleString('ru-RU', { maximumFractionDigits: 1 })} тыс ₽`
  return `${sign}${abs.toLocaleString('ru-RU')} ₽`
}

export function formatDateRu(value: string): string {
  if (!value) return '—'
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (match) return `${match[3]}.${match[2]}.${match[1]}`
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleDateString('ru-RU')
}

export function buildChips(filters: SelectionFilters): Array<{ key: string; label: string; value: string }> {
  const chips: Array<{ key: string; label: string; value: string }> = []
  if (filters.region) chips.push({ key: 'region', label: 'Регион', value: regionLabel(filters.region) })
  if (filters.okved.trim()) {
    chips.push({
      key: 'okved',
      label: filters.okved_mode === 'any' ? 'ОКВЭД (осн. или доп.)' : 'ОКВЭД (основной)',
      value: filters.okved.trim(),
    })
  }
  if (filters.status) {
    chips.push({ key: 'status', label: 'Статус', value: STATUS_OPTIONS.find(s => s.value === filters.status)?.label || filters.status })
  }
  if (filters.opf) chips.push({ key: 'opf', label: 'ОПФ', value: filters.opf })
  if (filters.date_from) chips.push({ key: 'date_from', label: 'Регистрация от', value: formatDateRu(filters.date_from) })
  if (filters.date_to) chips.push({ key: 'date_to', label: 'Регистрация до', value: formatDateRu(filters.date_to) })
  if (filters.msp) chips.push({ key: 'msp', label: 'МСП', value: filters.msp === 'yes' ? 'да' : 'нет' })
  if (filters.msp_category) {
    chips.push({ key: 'msp_category', label: 'Категория МСП', value: mspCategoryLabel(filters.msp_category) })
  }
  if (filters.contact) {
    chips.push({ key: 'contact', label: 'Контакты', value: CONTACT_OPTIONS.find(c => c.value === filters.contact)?.label || filters.contact })
  }
  if (filters.revenue_from) chips.push({ key: 'revenue_from', label: 'Выручка от', value: formatMoney(Number(filters.revenue_from)) })
  if (filters.revenue_to) chips.push({ key: 'revenue_to', label: 'Выручка до', value: formatMoney(Number(filters.revenue_to)) })
  if (filters.revenue_year) chips.push({ key: 'revenue_year', label: 'Год выручки', value: filters.revenue_year })
  if (filters.profit_from) chips.push({ key: 'profit_from', label: 'Прибыль от', value: formatMoney(Number(filters.profit_from)) })
  if (filters.profit_to) chips.push({ key: 'profit_to', label: 'Прибыль до', value: formatMoney(Number(filters.profit_to)) })
  if (filters.tax_from) chips.push({ key: 'tax_from', label: 'Налоги от', value: formatMoney(Number(filters.tax_from)) })
  if (filters.tax_to) chips.push({ key: 'tax_to', label: 'Налоги до', value: formatMoney(Number(filters.tax_to)) })
  if (filters.tax_year) chips.push({ key: 'tax_year', label: 'Год налогов', value: filters.tax_year })
  if (filters.employees_from) chips.push({ key: 'employees_from', label: 'Численность от', value: filters.employees_from })
  if (filters.employees_to) chips.push({ key: 'employees_to', label: 'Численность до', value: filters.employees_to })
  if (filters.debt_from) chips.push({ key: 'debt_from', label: 'Недоимки от', value: formatMoney(Number(filters.debt_from)) })
  if (filters.debt_to) chips.push({ key: 'debt_to', label: 'Недоимки до', value: formatMoney(Number(filters.debt_to)) })
  return chips
}

export function cloneFilters(filters: SelectionFilters): SelectionFilters {
  return { ...filters }
}
