// utils/selection.ts
// Типы, нормализация ответа, справочники и маппинг фильтров страницы «Подбор компаний».
// Панель фильтров — точная копия состава/порядка/подписей Rusprofile advanced search.
// Контракт: GET /api/v1/party/selection (gateway -> backend /api/party/selection).

import okvedTreeRaw from '~/data/okved-tree.json'
import okopfTreeRaw from '~/data/okopf-tree.json'

export interface SelectionTreeNode {
  code?: string
  name: string
  value: string
  children: SelectionTreeNode[]
}

export const OKVED_TREE = okvedTreeRaw as SelectionTreeNode[]
export const OKOPF_TREE = okopfTreeRaw as SelectionTreeNode[]

export type SelectionTab = 'all' | 'legal' | 'individual' | 'ip'
export type SelectionStatusKey = 'active' | 'reorganizing' | 'liquidating' | 'bankruptcy' | 'liquidated'
export type SelectionOkvedMode = 'main' | 'any'
export type SelectionMspCategory = 'micro' | 'small' | 'medium' | 'none'
export type SelectionContactKey = 'phone' | 'email' | 'site'

export const BFO_YEAR = String(new Date().getFullYear() - 1)
export const FILTERS_EMPTY_NOTE = 'Нет данных в источнике'

export interface SelectionFilters {
  q: string
  type: SelectionTab
  sort: string
  order: 'asc' | 'desc'
  /** Статусы (Rusprofile: Действующая отмечена по умолчанию). */
  statuses: string[]
  /** Выбранные коды ОКВЭД (разделы A–U и/или подразделы). */
  okved: string[]
  /** Текст поля «Название или код» в блоке ОКВЭД. */
  okved_q: string
  /** Чекбокс «Искать только в основных видах деятельности» (main = отмечен). */
  okved_scope: SelectionOkvedMode
  date_from: string
  date_to: string
  /** Токены региона: двухзначный код субъекта или `d:<districtKey>` для ФО. */
  regions: string[]
  employees_from: string
  employees_to: string
  /** Категории МСП: micro / small / medium / none («Не входит»). */
  msp_categories: string[]
  /** Значения дерева ОКОПФ (коды/группы). */
  okopf: string[]
  contacts: string[]
  has_bfo: boolean
  revenue_year?: string
  revenue_from: string
  revenue_to: string
  profit_from: string
  profit_to: string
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
  page: number
  total_pages: number
  counts_mode: 'exact' | 'estimated' | 'at_least' | string
  counts_capped: boolean
  items: SelectionItem[]
  unavailable_filters: SelectionUnavailable[]
}

// По умолчанию показываем и действующие, и ликвидированные/исключённые компании,
// чтобы подбор находил все загруженные записи ЕГРЮЛ. Пустой список = без фильтра по статусу.
export const DEFAULT_STATUSES: string[] = []

export const DEFAULT_FILTERS: SelectionFilters = {
  q: '',
  type: 'all',
  sort: 'name',
  order: 'asc',
  statuses: [...DEFAULT_STATUSES],
  okved: [],
  okved_q: '',
  okved_scope: 'main',
  date_from: '',
  date_to: '',
  regions: [],
  employees_from: '',
  employees_to: '',
  msp_categories: [],
  okopf: [],
  contacts: [],
  has_bfo: false,
  revenue_from: '',
  revenue_to: '',
  profit_from: '',
  profit_to: '',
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

export const TAB_OPTIONS: Array<{ key: SelectionTab; label: string }> = [
  { key: 'all', label: 'Все' },
  { key: 'legal', label: 'Юрлица' },
  { key: 'individual', label: 'Физлица' },
  { key: 'ip', label: 'ИП' },
]

export const STATUS_OPTIONS: Array<{ value: SelectionStatusKey; label: string }> = [
  { value: 'active', label: 'Действующая' },
  { value: 'reorganizing', label: 'В процессе реорганизации' },
  { value: 'liquidating', label: 'В процессе ликвидации' },
  { value: 'bankruptcy', label: 'В процессе банкротства' },
  { value: 'liquidated', label: 'Ликвидированная' },
]

const STATUS_API: Record<string, string> = {
  active: 'ACTIVE',
  reorganizing: 'REORGANIZING',
  liquidating: 'LIQUIDATING',
  bankruptcy: 'BANKRUPTCY',
  liquidated: 'LIQUIDATED',
}

export const MSP_CATEGORY_OPTIONS: Array<{ value: SelectionMspCategory; label: string }> = [
  { value: 'micro', label: 'Микро' },
  { value: 'small', label: 'Малое' },
  { value: 'medium', label: 'Среднее' },
  { value: 'none', label: 'Не входит' },
]

export const CONTACT_OPTIONS: Array<{ value: SelectionContactKey; label: string }> = [
  { value: 'phone', label: 'Телефон' },
  { value: 'email', label: 'Электронная почта' },
  { value: 'site', label: 'Сайт' },
]

export const YEAR_OPTIONS: string[] = Array.from({ length: 15 }, (_, i) => String(new Date().getFullYear() - i))

export const REGION_OPTIONS: Array<{ value: string; label: string }> = [
  { value: '01', label: 'Республика Адыгея' },
  { value: '02', label: 'Республика Башкортостан' },
  { value: '03', label: 'Республика Бурятия' },
  { value: '04', label: 'Республика Алтай' },
  { value: '05', label: 'Республика Дагестан' },
  { value: '06', label: 'Республика Ингушетия' },
  { value: '07', label: 'Кабардино-Балкарская Республика' },
  { value: '08', label: 'Республика Калмыкия' },
  { value: '09', label: 'Карачаево-Черкесская Республика' },
  { value: '10', label: 'Республика Карелия' },
  { value: '11', label: 'Республика Коми' },
  { value: '12', label: 'Республика Марий Эл' },
  { value: '13', label: 'Республика Мордовия' },
  { value: '14', label: 'Республика Саха (Якутия)' },
  { value: '15', label: 'Республика Северная Осетия — Алания' },
  { value: '16', label: 'Республика Татарстан' },
  { value: '17', label: 'Республика Тыва' },
  { value: '18', label: 'Удмуртская Республика' },
  { value: '19', label: 'Республика Хакасия' },
  { value: '20', label: 'Чеченская Республика' },
  { value: '21', label: 'Чувашская Республика' },
  { value: '22', label: 'Алтайский край' },
  { value: '23', label: 'Краснодарский край' },
  { value: '24', label: 'Красноярский край' },
  { value: '25', label: 'Приморский край' },
  { value: '26', label: 'Ставропольский край' },
  { value: '27', label: 'Хабаровский край' },
  { value: '28', label: 'Амурская область' },
  { value: '29', label: 'Архангельская область' },
  { value: '30', label: 'Астраханская область' },
  { value: '31', label: 'Белгородская область' },
  { value: '32', label: 'Брянская область' },
  { value: '33', label: 'Владимирская область' },
  { value: '34', label: 'Волгоградская область' },
  { value: '35', label: 'Вологодская область' },
  { value: '36', label: 'Воронежская область' },
  { value: '37', label: 'Ивановская область' },
  { value: '38', label: 'Иркутская область' },
  { value: '39', label: 'Калининградская область' },
  { value: '40', label: 'Калужская область' },
  { value: '41', label: 'Камчатский край' },
  { value: '42', label: 'Кемеровская область' },
  { value: '43', label: 'Кировская область' },
  { value: '44', label: 'Костромская область' },
  { value: '45', label: 'Курганская область' },
  { value: '46', label: 'Курская область' },
  { value: '47', label: 'Ленинградская область' },
  { value: '48', label: 'Липецкая область' },
  { value: '49', label: 'Магаданская область' },
  { value: '50', label: 'Московская область' },
  { value: '51', label: 'Мурманская область' },
  { value: '52', label: 'Нижегородская область' },
  { value: '53', label: 'Новгородская область' },
  { value: '54', label: 'Новосибирская область' },
  { value: '55', label: 'Омская область' },
  { value: '56', label: 'Оренбургская область' },
  { value: '57', label: 'Орловская область' },
  { value: '58', label: 'Пензенская область' },
  { value: '59', label: 'Пермский край' },
  { value: '60', label: 'Псковская область' },
  { value: '61', label: 'Ростовская область' },
  { value: '62', label: 'Рязанская область' },
  { value: '63', label: 'Самарская область' },
  { value: '64', label: 'Саратовская область' },
  { value: '65', label: 'Сахалинская область' },
  { value: '66', label: 'Свердловская область' },
  { value: '67', label: 'Смоленская область' },
  { value: '68', label: 'Тамбовская область' },
  { value: '69', label: 'Тверская область' },
  { value: '70', label: 'Томская область' },
  { value: '71', label: 'Тульская область' },
  { value: '72', label: 'Тюменская область' },
  { value: '73', label: 'Ульяновская область' },
  { value: '74', label: 'Челябинская область' },
  { value: '75', label: 'Забайкальский край' },
  { value: '76', label: 'Ярославская область' },
  { value: '77', label: 'Москва' },
  { value: '78', label: 'Санкт-Петербург' },
  { value: '79', label: 'Еврейская автономная область' },
  { value: '83', label: 'Ненецкий автономный округ' },
  { value: '86', label: 'Ханты-Мансийский автономный округ — Югра' },
  { value: '87', label: 'Чукотский автономный округ' },
  { value: '89', label: 'Ямало-Ненецкий автономный округ' },
  { value: '91', label: 'Республика Крым' },
  { value: '92', label: 'Севастополь' },
]

export interface FederalDistrict {
  key: string
  name: string
  regions: string[]
}

/** Федеральные округа в порядке Rusprofile (Дальневосточный … Южный). */
export const FEDERAL_DISTRICTS: FederalDistrict[] = [
  {
    key: 'far_east',
    name: 'Дальневосточный федеральный округ',
    regions: ['03', '14', '25', '27', '28', '41', '49', '65', '75', '79', '87'],
  },
  {
    key: 'volga',
    name: 'Приволжский федеральный округ',
    regions: ['02', '12', '13', '16', '18', '21', '43', '52', '56', '58', '59', '63', '64', '73'],
  },
  {
    key: 'northwest',
    name: 'Северо-Западный федеральный округ',
    regions: ['10', '11', '29', '35', '39', '47', '51', '53', '60', '78', '83'],
  },
  {
    key: 'north_caucasus',
    name: 'Северо-Кавказский федеральный округ',
    regions: ['05', '06', '07', '09', '15', '20', '26'],
  },
  {
    key: 'siberian',
    name: 'Сибирский федеральный округ',
    regions: ['04', '17', '19', '22', '24', '38', '42', '54', '55', '70'],
  },
  {
    key: 'ural',
    name: 'Уральский федеральный округ',
    regions: ['45', '66', '72', '74', '86', '89'],
  },
  {
    key: 'central',
    name: 'Центральный федеральный округ',
    regions: ['31', '32', '33', '36', '37', '40', '44', '46', '48', '50', '57', '62', '67', '68', '69', '71', '76', '77'],
  },
  {
    key: 'south',
    name: 'Южный федеральный округ',
    regions: ['01', '08', '23', '30', '34', '61', '91', '92'],
  },
]

const REGION_LABEL: Record<string, string> = Object.fromEntries(REGION_OPTIONS.map(r => [r.value, r.label]))
const DISTRICT_BY_KEY: Record<string, FederalDistrict> = Object.fromEntries(FEDERAL_DISTRICTS.map(fd => [fd.key, fd]))

export function buildRegionTree(): SelectionTreeNode[] {
  const nodes: SelectionTreeNode[] = FEDERAL_DISTRICTS.map(fd => ({
    name: fd.name,
    value: `d:${fd.key}`,
    children: fd.regions
      .slice()
      .sort((a, b) => (REGION_LABEL[a] || a).localeCompare(REGION_LABEL[b] || b, 'ru'))
      .map(code => ({ code, name: REGION_LABEL[code] || code, value: code, children: [] })),
  }))
  nodes.push({
    name: 'Субъекты, не входящие в ФО',
    value: 'd:non_fd',
    children: [],
  })
  return nodes
}

export const REGION_TREE = buildRegionTree()

// ==================== Деревья: поиск / подписи ====================

function normalizeSearch(value: string): string {
  return String(value || '').toLowerCase().replace(/ё/g, 'е').trim()
}

export function filterTreeNodes(nodes: SelectionTreeNode[], query: string): SelectionTreeNode[] {
  const q = normalizeSearch(query)
  if (!q) return nodes
  const result: SelectionTreeNode[] = []
  for (const node of nodes) {
    const selfMatch = normalizeSearch(node.name).includes(q) || normalizeSearch(node.code || '').includes(q) || normalizeSearch(node.value).includes(q)
    if (selfMatch) {
      result.push(node)
      continue
    }
    const children = filterTreeNodes(node.children, query)
    if (children.length) result.push({ ...node, children })
  }
  return result
}

function walkTree(nodes: SelectionTreeNode[], visit: (node: SelectionTreeNode, parents: SelectionTreeNode[]) => void, parents: SelectionTreeNode[] = []) {
  for (const node of nodes) {
    visit(node, parents)
    if (node.children?.length) walkTree(node.children, visit, [...parents, node])
  }
}

const OKVED_LABEL_BY_CODE: Record<string, string> = {}
walkTree(OKVED_TREE, (node) => {
  const key = node.code || node.value
  if (key && !OKVED_LABEL_BY_CODE[key]) OKVED_LABEL_BY_CODE[key] = node.name
})

const OKVED_SECTION_NAMES: Record<string, string> = Object.fromEntries(
  OKVED_TREE.map(node => [node.code || node.value, node.name]),
)

export function okvedLabel(code: string): string {
  const key = String(code || '').trim()
  const name = OKVED_LABEL_BY_CODE[key] || OKVED_SECTION_NAMES[key.toUpperCase()]
  return name ? `${key} ${name}` : key
}

const OKVED_SECTION_RANGES: Array<[string, number, number]> = [
  ['A', 1, 3], ['B', 5, 9], ['C', 10, 33], ['D', 35, 35], ['E', 36, 39],
  ['F', 41, 43], ['G', 45, 47], ['H', 49, 53], ['I', 55, 56], ['J', 58, 63],
  ['K', 64, 66], ['L', 68, 68], ['M', 69, 75], ['N', 77, 82], ['O', 84, 84],
  ['P', 85, 85], ['Q', 86, 88], ['R', 89, 93], ['S', 94, 96], ['T', 97, 98], ['U', 99, 99],
]

export function okvedSectionOf(code: string): string | null {
  const raw = String(code || '').trim().toUpperCase()
  if (!raw) return null
  if (/^[A-U]$/.test(raw)) return raw
  const match = raw.match(/^(\d{2})/)
  if (!match) return null
  const num = Number(match[1])
  const found = OKVED_SECTION_RANGES.find(([, from, to]) => num >= from && num <= to)
  return found ? found[0] : null
}

const OKOPF_NODE_BY_VALUE: Record<string, SelectionTreeNode> = {}
walkTree(OKOPF_TREE, (node) => {
  if (node.value) OKOPF_NODE_BY_VALUE[node.value] = node
})

const OKOPF_MANUAL_SHORT: Record<string, string> = {
  '12165,12300': 'ООО',
  '12200': 'АО',
  '12247': 'ПАО',
  '12267': 'НАО',
  '14000': 'ПК',
  '15300': 'КФХ',
  '20100': 'ПК',
  '20200': 'ОО',
  '20201': 'ПП',
  '20202': 'ПО',
  '20210': 'ОД',
  '20211': 'ООС',
  '20217': 'ТОС',
  '20700': 'ТСН',
  '20716,28016': 'ТСЖ',
  '65241': 'ФГУП',
  '65242': 'ГУП',
  '65243': 'МУП',
  '50101': 'КФХ',
  '50102': 'ИП',
}

function collectOkopfShorts(node: SelectionTreeNode, out: Set<string>) {
  const manual = OKOPF_MANUAL_SHORT[node.value]
  if (manual) out.add(manual)
  else {
    const match = node.name.match(/^([А-ЯЁA-Z]{2,6})\s*[—-]\s*/)
    if (match) out.add(match[1])
  }
  for (const child of node.children || []) collectOkopfShorts(child, out)
}

export function okopfShortLabels(values: string[]): string[] {
  const out = new Set<string>()
  for (const value of values) {
    const node = OKOPF_NODE_BY_VALUE[value]
    if (node) collectOkopfShorts(node, out)
  }
  return Array.from(out)
}

export function okopfLabel(value: string): string {
  const node = OKOPF_NODE_BY_VALUE[value]
  if (!node) return value
  return node.code ? `${node.code}. ${node.name}` : node.name
}

export function regionTokenLabel(token: string): string {
  if (token.startsWith('d:')) {
    const key = token.slice(2)
    if (key === 'non_fd') return 'Субъекты, не входящие в ФО'
    return DISTRICT_BY_KEY[key]?.name || key
  }
  return REGION_LABEL[token] || token
}

export function expandRegionTokens(tokens: string[]): { regionCodes: string[]; districts: string[] } {
  const codes = new Set<string>()
  const districts: string[] = []
  for (const token of tokens) {
    if (token.startsWith('d:')) {
      const key = token.slice(2)
      districts.push(key)
      const fd = DISTRICT_BY_KEY[key]
      if (fd) fd.regions.forEach(code => codes.add(code))
    } else if (REGION_LABEL[token]) {
      codes.add(token)
    }
  }
  return { regionCodes: Array.from(codes), districts }
}

// ==================== Недоступные фильтры ====================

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

// ==================== Нормализация ответа ====================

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
  const limit = asNumber(pick(body, 'limit', 'page_size', 'pageSize')) ?? items.length
  const offset = asNumber(pick(body, 'offset', 'skip')) ?? 0
  const page = asNumber(pick(body, 'page')) ?? (limit > 0 ? Math.floor(offset / limit) + 1 : 1)
  const totalPages = asNumber(pick(body, 'total_pages', 'totalPages'))
    ?? (total > 0 && limit > 0 ? Math.ceil(total / limit) : 0)
  const countsMode = asString(pick(body, 'counts_mode', 'countsMode')) || 'exact'
  const countsCapped = asBool(pick(body, 'counts_capped', 'countsCapped')) ?? false
  return {
    available: asBool(pick(body, 'available', 'is_available', 'isAvailable')) ?? true,
    total,
    total_all: totalAll,
    counts: { all: allCount, legal: legalCount, individual: individualCount, ip: ipCount },
    limit,
    offset,
    page,
    total_pages: totalPages,
    counts_mode: countsMode,
    counts_capped: countsCapped,
    items,
    unavailable_filters: normalizeUnavailable(unavailableRaw),
  }
}

// ==================== Даты ====================

/** Приводит ввод пользователя (дд.мм.гггг или гггг-мм-дд) к ISO yyyy-mm-dd. */
export function normalizeDateInput(value: string): string {
  const raw = String(value || '').trim()
  if (!raw) return ''
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw
  const match = raw.match(/^(\d{2})\.(\d{2})\.(\d{4})$/)
  if (match) return `${match[3]}-${match[2]}-${match[1]}`
  return ''
}

export function isoToDisplayDate(value: string): string {
  const raw = String(value || '').trim()
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!match) return raw
  return `${match[3]}.${match[2]}.${match[1]}`
}

export function maskDateInput(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '').slice(0, 8)
  const parts = [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4, 8)].filter(Boolean)
  return parts.join('.')
}

// ==================== API params / URL ====================

/** Параметры запроса к API из состояния фильтров (без пустых значений). */
export function filtersToParams(filters: SelectionFilters, limit: number, offset: number): Record<string, string> {
  const params: Record<string, string> = {
    limit: String(limit),
    offset: String(offset),
    sort: filters.sort,
  }
  if (filters.q.trim()) params.q = filters.q.trim()
  if (filters.type !== 'all') params.type = filters.type.toUpperCase()

  if (filters.statuses.length) {
    params.status = filters.statuses.map(s => STATUS_API[s] || s.toUpperCase()).join(',')
  }

  const okvedCodes = filters.okved.filter(Boolean)
  const okvedQuery = filters.okved_q.trim()
  if (okvedCodes.length) {
    params.okved = okvedCodes.join(',')
    const sections = Array.from(new Set(okvedCodes.map(okvedSectionOf).filter(Boolean)))
    if (sections.length) params.okved_sections = sections.join(',')
  }
  if (okvedQuery) params.okved_q = okvedQuery
  if (okvedCodes.length || okvedQuery) {
    params.okved_scope = filters.okved_scope
    params.okved_strict = filters.okved_scope === 'main' ? 'true' : 'false'
  }

  if (filters.date_from) params.date_from = filters.date_from
  if (filters.date_to) params.date_to = filters.date_to

  const { regionCodes, districts } = expandRegionTokens(filters.regions)
  if (regionCodes.length) params.region = regionCodes.join(',')
  if (districts.length) params.region_districts = districts.join(',')

  if (filters.employees_from) params.employees_from = filters.employees_from
  if (filters.employees_to) params.employees_to = filters.employees_to

  if (filters.msp_categories.length) {
    const cats = filters.msp_categories.map(c => c.toUpperCase())
    params.categories = cats.join(',')
    if (cats.length === 1 && cats[0] !== 'NONE') params.category = cats[0]
    if (cats.every(c => c === 'NONE')) params.is_msp = 'false'
    else if (cats.every(c => c !== 'NONE')) params.is_msp = 'true'
  }

  if (filters.okopf.length) {
    const flat = Array.from(new Set(filters.okopf.flatMap(v => String(v).split(',').map(s => s.trim()).filter(Boolean))))
    if (flat.length) params.okopf = flat.join(',')
    const opf = okopfShortLabels(filters.okopf)
    if (opf.length) params.opf = opf.join(',')
  }

  if (filters.contacts.includes('phone')) params.has_phone = 'true'
  if (filters.contacts.includes('email')) params.has_email = 'true'
  if (filters.contacts.includes('site')) params.has_website = 'true'

  if (filters.has_bfo) {
    params.has_bfo = 'true'
    params.revenue_year = filters.revenue_year || BFO_YEAR
  }
  if (filters.revenue_from) params.revenue_from = filters.revenue_from
  if (filters.revenue_to) params.revenue_to = filters.revenue_to
  if (filters.profit_from) params.profit_from = filters.profit_from
  if (filters.profit_to) params.profit_to = filters.profit_to
  return params
}

/** Публичные query-параметры страницы (URL sync). */
export function filtersToUrlQuery(filters: SelectionFilters): Record<string, string> {
  const query: Record<string, string> = {}
  if (filters.q.trim()) query.q = filters.q.trim()
  if (filters.type !== 'all') query.type = filters.type
  if (filters.sort !== DEFAULT_FILTERS.sort || filters.order !== DEFAULT_FILTERS.order) {
    query.sort = filters.sort
    query.order = filters.order
  }

  const statuses = filters.statuses.join(',')
  if (statuses !== DEFAULT_STATUSES.join(',')) {
    query.status = statuses || 'all'
  }

  if (filters.okved.length) query.okved = filters.okved.join(',')
  if (filters.okved_q.trim()) query.okved_q = filters.okved_q.trim()
  if (filters.okved_scope === 'any' && (filters.okved.length || filters.okved_q.trim())) {
    query.okved_scope = 'any'
  }
  if (filters.date_from) query.date_from = filters.date_from
  if (filters.date_to) query.date_to = filters.date_to
  if (filters.regions.length) query.region = filters.regions.join(',')
  if (filters.employees_from) query.employees_from = filters.employees_from
  if (filters.employees_to) query.employees_to = filters.employees_to
  if (filters.msp_categories.length) query.categories = filters.msp_categories.join(',')
  if (filters.okopf.length) query.okopf = filters.okopf.join(';')
  if (filters.contacts.length) query.contacts = filters.contacts.join(',')
  if (filters.has_bfo) query.revenue_year = filters.revenue_year || BFO_YEAR
  if (filters.revenue_from) query.revenue_from = filters.revenue_from
  if (filters.revenue_to) query.revenue_to = filters.revenue_to
  if (filters.profit_from) query.profit_from = filters.profit_from
  if (filters.profit_to) query.profit_to = filters.profit_to
  return query
}

function queryValue(query: Record<string, any>, key: string): string {
  const v = query[key]
  if (Array.isArray(v)) return v.map(x => String(x ?? '')).join(',')
  return v === undefined || v === null ? '' : String(v)
}

function splitList(value: string): string[] {
  return value.split(',').map(s => s.trim()).filter(Boolean)
}

/** Восстановление фильтров из URL query (с алиасами). */
export function filtersFromUrlQuery(query: Record<string, any>): SelectionFilters {
  const get = (...keys: string[]): string => {
    for (const key of keys) {
      const value = queryValue(query, key).trim()
      if (value) return value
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

  const statusRaw = get('status')
  let statuses: string[]
  if (!statusRaw) statuses = [...DEFAULT_STATUSES]
  else if (statusRaw.toLowerCase() === 'all') statuses = []
  else {
    statuses = Array.from(new Set(splitList(statusRaw).map(s => {
      const raw = s.toLowerCase()
      if (raw === 'действующая') return 'active'
      if (raw === 'inactive' || raw === 'недействующая') return 'liquidated'
      if (raw === 'liquidating' || raw === 'ликвидация') return 'liquidating'
      return raw
    }).filter(s => STATUS_OPTIONS.some(o => o.value === s))))
  }

  const okvedCodes = splitList(get('okved')).filter(c => /^[A-Ua-u]$/.test(c) || /^\d{2}(\.\d{1,2})*$/.test(c))
  const okvedScope: SelectionOkvedMode = (get('okved_scope') || get('okved_mode')).toLowerCase() === 'any' ? 'any' : 'main'

  const regionRaw = get('region')
  const districtRaw = get('region_districts')
  const regionTokens = Array.from(new Set([
    ...splitList(regionRaw),
    ...splitList(districtRaw).map(k => (k.startsWith('d:') ? k : `d:${k}`)),
  ]))

  const categoryRaw = get('categories', 'msp_category', 'category').toLowerCase()
  let mspCategories = splitList(categoryRaw).filter(c => ['micro', 'small', 'medium', 'none'].includes(c))
  const mspLegacy = get('msp', 'is_msp').toLowerCase()
  if (!mspCategories.length) {
    if (['no', 'false', '0', 'нет'].includes(mspLegacy)) mspCategories = ['none']
  }

  const okopfRaw = get('okopf')
  const okopf = okopfRaw ? okopfRaw.split(';').map(s => s.trim()).filter(Boolean) : []

  const contacts = new Set<string>()
  if (splitList(get('contacts')).some(c => c.toLowerCase() === 'phone') || get('has_phone') === 'true') contacts.add('phone')
  if (splitList(get('contacts')).some(c => c.toLowerCase() === 'email') || get('has_email') === 'true') contacts.add('email')
  if (splitList(get('contacts')).some(c => c.toLowerCase() === 'site') || get('has_website') === 'true') contacts.add('site')

  const revenueYear = get('revenue_year')
  const validYear = /^20\d{2}$/.test(revenueYear) && Number(revenueYear) <= Number(BFO_YEAR)
  const hasBfo = get('has_bfo') === 'true' || validYear

  return {
    ...DEFAULT_FILTERS,
    q: get('q'),
    type,
    sort: sortRaw,
    order,
    statuses,
    okved: okvedCodes.map(c => (/^[a-u]$/.test(c) ? c.toUpperCase() : c)),
    okved_q: get('okved_q'),
    okved_scope: okvedScope,
    date_from: normalizeDateInput(get('date_from')),
    date_to: normalizeDateInput(get('date_to')),
    regions: regionTokens,
    employees_from: get('employees_from'),
    employees_to: get('employees_to'),
    msp_categories: mspCategories,
    okopf,
    contacts: Array.from(contacts),
    has_bfo: hasBfo,
    revenue_year: validYear ? revenueYear : undefined,
    revenue_from: get('revenue_from'),
    revenue_to: get('revenue_to'),
    profit_from: get('profit_from'),
    profit_to: get('profit_to'),
  }
}

// ==================== Активные фильтры / чипы ====================

const MSP_LABEL: Record<string, string> = Object.fromEntries(MSP_CATEGORY_OPTIONS.map(o => [o.value, o.label]))
const CONTACT_LABEL: Record<string, string> = Object.fromEntries(CONTACT_OPTIONS.map(o => [o.value, o.label]))
const STATUS_LABEL: Record<string, string> = Object.fromEntries(STATUS_OPTIONS.map(o => [o.value, o.label]))

function statusesAreDefault(statuses: string[]): boolean {
  return statuses.length === DEFAULT_STATUSES.length && DEFAULT_STATUSES.every(s => statuses.includes(s))
}

/** Количество активных фильтров (без q/type/sort/order). */
export function activeFilterCount(filters: SelectionFilters): number {
  let count = 0
  if (!statusesAreDefault(filters.statuses)) count++
  if (filters.okved.length || filters.okved_q.trim()) count++
  if (filters.date_from) count++
  if (filters.date_to) count++
  if (filters.regions.length) count += filters.regions.length
  if (filters.employees_from) count++
  if (filters.employees_to) count++
  if (filters.msp_categories.length) count++
  if (filters.okopf.length) count++
  if (filters.contacts.length) count++
  if (filters.has_bfo) count++
  if (filters.revenue_from) count++
  if (filters.revenue_to) count++
  if (filters.profit_from) count++
  if (filters.profit_to) count++
  return count
}

export function buildChips(filters: SelectionFilters): Array<{ key: string; label: string; value: string }> {
  const chips: Array<{ key: string; label: string; value: string }> = []

  if (!statusesAreDefault(filters.statuses)) {
    if (!filters.statuses.length) {
      chips.push({ key: 'statuses', label: 'Статус', value: 'все' })
    } else {
      for (const status of filters.statuses) {
        chips.push({ key: `status:${status}`, label: 'Статус', value: STATUS_LABEL[status] || status })
      }
    }
  }

  if (filters.okved.length || filters.okved_q.trim()) {
    const parts: string[] = []
    if (filters.okved.length) parts.push(filters.okved.map(okvedLabel).join('; '))
    if (filters.okved_q.trim()) parts.push(`поиск: «${filters.okved_q.trim()}»`)
    if (filters.okved_scope === 'any') parts.push('включая дополнительные')
    chips.push({ key: 'okved', label: 'Вид деятельности', value: parts.join(', ') })
  }
  if (filters.date_from) chips.push({ key: 'date_from', label: 'Дата регистрации с', value: formatDateRu(filters.date_from) })
  if (filters.date_to) chips.push({ key: 'date_to', label: 'Дата регистрации по', value: formatDateRu(filters.date_to) })

  for (const token of filters.regions) {
    chips.push({ key: `region:${token}`, label: 'Регион', value: regionTokenLabel(token) })
  }

  if (filters.employees_from) chips.push({ key: 'employees_from', label: 'Сотрудников от', value: filters.employees_from })
  if (filters.employees_to) chips.push({ key: 'employees_to', label: 'Сотрудников до', value: filters.employees_to })

  for (const category of filters.msp_categories) {
    chips.push({ key: `msp:${category}`, label: 'Реестр МСП', value: MSP_LABEL[category] || category })
  }
  for (const value of filters.okopf) {
    chips.push({ key: `okopf:${value}`, label: 'Правовая форма', value: okopfLabel(value) })
  }
  for (const contact of filters.contacts) {
    chips.push({ key: `contact:${contact}`, label: 'Контакты', value: CONTACT_LABEL[contact] || contact })
  }
  if (filters.has_bfo) {
    chips.push({ key: 'has_bfo', label: 'Бухотчётность', value: `Есть за ${filters.revenue_year || BFO_YEAR} год` })
  }
  if (filters.revenue_from) chips.push({ key: 'revenue_from', label: 'Выручка от', value: formatMoney(Number(filters.revenue_from)) })
  if (filters.revenue_to) chips.push({ key: 'revenue_to', label: 'Выручка до', value: formatMoney(Number(filters.revenue_to)) })
  if (filters.profit_from) chips.push({ key: 'profit_from', label: 'Прибыль от', value: formatMoney(Number(filters.profit_from)) })
  if (filters.profit_to) chips.push({ key: 'profit_to', label: 'Прибыль до', value: formatMoney(Number(filters.profit_to)) })
  return chips
}

export function cloneFilters(filters: SelectionFilters): SelectionFilters {
  return {
    ...filters,
    statuses: [...filters.statuses],
    okved: [...filters.okved],
    regions: [...filters.regions],
    msp_categories: [...filters.msp_categories],
    okopf: [...filters.okopf],
    contacts: [...filters.contacts],
  }
}

export function filtersWithoutChip(filters: SelectionFilters, key: string): SelectionFilters {
  const next = cloneFilters(filters)
  if (key === 'okved') {
    next.okved = []
    next.okved_q = ''
    next.okved_scope = 'main'
  } else if (key === 'statuses') {
    next.statuses = [...DEFAULT_STATUSES]
  } else if (key.startsWith('status:')) {
    const value = key.slice('status:'.length)
    next.statuses = next.statuses.filter(s => s !== value)
  } else if (key === 'date_from') next.date_from = ''
  else if (key === 'date_to') next.date_to = ''
  else if (key.startsWith('region:')) {
    const token = key.slice('region:'.length)
    next.regions = next.regions.filter(r => r !== token)
  } else if (key === 'employees_from') next.employees_from = ''
  else if (key === 'employees_to') next.employees_to = ''
  else if (key.startsWith('msp:')) {
    const value = key.slice('msp:'.length)
    next.msp_categories = next.msp_categories.filter(c => c !== value)
  } else if (key.startsWith('okopf:')) {
    const value = key.slice('okopf:'.length)
    next.okopf = next.okopf.filter(v => v !== value)
  } else if (key.startsWith('contact:')) {
    const value = key.slice('contact:'.length)
    next.contacts = next.contacts.filter(c => c !== value)
  } else if (key === 'has_bfo') next.has_bfo = false
  else if (key === 'revenue_from') next.revenue_from = ''
  else if (key === 'revenue_to') next.revenue_to = ''
  else if (key === 'profit_from') next.profit_from = ''
  else if (key === 'profit_to') next.profit_to = ''
  return next
}

// ==================== Форматирование / подписи ====================

export function statusMeta(status: string): { label: string; tone: 'ok' | 'bad' | 'warn' | 'neutral' } {
  const raw = String(status || '').toLowerCase()
  if (['active', 'действующая', 'действующее', 'действующий'].includes(raw)) {
    return { label: 'Действующая', tone: 'ok' }
  }
  if (['reorganizing', 'reorganization', 'реорганизация', 'в процессе реорганизации'].includes(raw)) {
    return { label: 'В процессе реорганизации', tone: 'warn' }
  }
  if (['liquidating', 'ликвидация', 'в процессе ликвидации', 'in_liquidation'].includes(raw)) {
    return { label: 'В процессе ликвидации', tone: 'warn' }
  }
  if (['bankruptcy', 'банкротство', 'в процессе банкротства'].includes(raw)) {
    return { label: 'В процессе банкротства', tone: 'warn' }
  }
  if (['liquidated', 'ликвидирована', 'прекращена'].includes(raw)) {
    return { label: 'Ликвидированная', tone: 'bad' }
  }
  if (['inactive', 'недействующая'].includes(raw)) {
    return { label: 'Недействующая', tone: 'bad' }
  }
  return { label: status || 'Статус не указан', tone: 'neutral' }
}

export function typeLabel(type: string, inn = ''): string {
  const raw = String(type || '').toLowerCase()
  if (raw === 'ip') return 'ИП'
  if (raw.startsWith('legal') || raw === 'ul' || raw === 'юл') return 'Юридическое лицо'
  if (raw.startsWith('ind') || raw === 'fl' || raw === 'фл') return 'Физическое лицо'
  if (inn.length === 12) return 'Физическое лицо / ИП'
  return 'Юридическое лицо'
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
