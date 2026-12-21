/**
 * Типы и чистые помощники отчёта party-check (B3).
 * Источник истины — контракт party-report.openapi.yaml; утилиты не меняют
 * данных и только вычисляют состояния/подписи для UI.
 */

export interface PartyName {
  short_with_opf?: string | null
  full_with_opf?: string | null
}

export interface PartyIdentity {
  type: 'LEGAL' | 'INDIVIDUAL'
  name: PartyName
  inn?: string
  ogrn?: string
  kpp?: string | null
  opf?: string | null
  okved?: string | null
  okved_name?: string | null
  region?: string | null
  address?: string | null
  is_msp: boolean
  msp_category?: string | null
}

export interface PartyStatus {
  code: string
  label: string
  active: boolean
  source: string
  updated_at: string
  reason?: string
  basis?: string
}

export interface PartySourceRef {
  source: string
  available: boolean
  updated_at?: string | null
  as_of?: string | null
  url?: string | null
  error?: string | null
}

export interface PartyRisk {
  code: string
  severity: string
  message: string
  source: string
  evidence?: unknown
}

export interface PartyMaskedField {
  key: string
  label: string
  value: string
  format?: string
  hint?: string
  /** Поле помечено как отсутствующее в нашем источнике (UI подсвечивает amber). */
  missing?: boolean
}

export interface PartySection {
  coverage?: 'ok' | 'error' | 'not_connected' | 'partial'
  presence?: 'present' | 'empty' | 'unknown'
  access?: 'public' | 'restricted'
  limitation?: string | null
  fetched_at?: string | null
  available?: boolean
  locked?: boolean
  source?: string
  updated_at?: string | null
  as_of?: string | null
  preview?: string | null
  error?: string | null
  data?: any
  /** Только для locked-секций: подписи и маскированные значения `░`. */
  masked_fields?: PartyMaskedField[] | null
  /** Только для locked-секций: открытые публичные поля (label/value без маски). */
  public_fields?: PartyMaskedField[] | null
  /** Для locked-секций: настроен ли источник; false → «нет данных», не PRO. */
  source_available?: boolean
}

export interface PartyCheck {
  inn?: string
  ogrn?: string
  checked_at: string
  rules_version: string
  identity: PartyIdentity
  status: PartyStatus
  risk_level: 'INFO' | 'LOW' | 'MEDIUM' | 'HIGH' | 'UNKNOWN'
  scoring?: {
    score?: number | null
    grade?: string
    rules_version?: string
    factors?: Array<Record<string, unknown>>
  } | null
  risks: PartyRisk[]
  sources: PartySourceRef[]
  /** Серверная проекция финансов: последний год в finance.*, все годы в years[]. */
  finance?: {
    available?: boolean
    source?: string
    updated_at?: string | null
    updatedAt?: string | null
    as_of?: string | null
    asOf?: string | null
    currency?: string | null
    years?: Array<Record<string, any>>
  } | null
  finance_history?: PartySection | null
  sections?: Record<string, PartySection> | null
  completeness?: Record<string, unknown> | null
  disclaimer: string
  upgrade?: { plan?: string; url?: string } | null
}

export type SectionState = 'has-data' | 'no-data' | 'unavailable' | 'pro'

export interface ReportNavItem {
  id: string
  label: string
  state: SectionState
  countLabel: string
}

export interface SummaryItem {
  label: string
  text?: string
  amount?: number | null
  currency?: string
  /** true — amount является суммой в рублях; false — просто число */
  isAmount?: boolean
}

export const SOURCE_LABELS: Record<string, string> = {
  egrul: 'ЕГРЮЛ / ЕГРИП',
  msp: 'Реестр МСП',
  bfo: 'Бухгалтерская отчётность',
  revexp: 'ФНС «Доходы и расходы»',
  paytax: 'Уплаченные налоги',
  sshr: 'Среднесписочная численность',
  debtam: 'Налоговая задолженность',
  kad: 'Арбитражные дела (КАД)',
  fssp: 'ФССП России',
  fedresurs: 'Федресурс / ЕФРСБ',
  erp: 'ЕРП / ЕРКНМ',
  eis: 'ЕИС закупки',
  rnp: 'РНП ФАС',
  cbr: 'ЦБ РФ',
  licenses: 'Лицензии',
  rosstat: 'Росстат',
  registries: 'Прочие реестры',
  rules: 'Правила оценки рисков',
  fns_opendata: 'Открытые данные ФНС',
  trademarks: 'Роспатент',
  sanctions: 'Санкционные списки',
  'paytax+snr': 'ФНС: налоги и спецрежим',
  bdboo: 'Росстат (бухгалтерская отчётность)',
  check_flags: 'Риск-флаги ФНС',
  snr: 'Спецрежимы ФНС',
  scoring: 'Скоринг надёжности',
  egrn: 'ЕГРН',
}

export function sourceLabel(source?: string | null): string {
  if (!source) return 'Источник'
  return SOURCE_LABELS[source.toLowerCase()] ?? source
}

export const MSP_CATEGORY_LABELS: Record<string, string> = {
  MICRO: 'Микропредприятие',
  SMALL: 'Малое предприятие',
  MEDIUM: 'Среднее предприятие',
}

export const RISK_SEVERITY_LABELS: Record<string, string> = {
  INFO: 'Информационный',
  LOW: 'Низкий',
  MEDIUM: 'Средний',
  HIGH: 'Высокий',
}

export const SECTION_BLOCK_LABELS: Record<string, string> = {
  egrul: 'Реквизиты и ЕГРЮЛ',
  msp: 'Реестр МСП',
  risks: 'Риски и надёжность',
  finance: 'Финансы',
  taxes: 'Налоги',
  headcount: 'Среднесписочная численность',
  debt: 'Недоимка',
  courts: 'Суды',
  fssp: 'Исполнительные производства',
  bankruptcy: 'Банкротство',
  inspections: 'Проверки',
  contracts: 'Госзакупки',
  rnp: 'РНП',
  cbr: 'ЦБ РФ и банк',
  licenses: 'Лицензии',
  rosstat: 'Коды статистики',
  registries: 'Прочие реестры',
  relations: 'Связи',
  links: 'Связи',
  graph: 'Связи',
  events: 'История',
  history: 'История',
  scoring: 'Скоринг надёжности',
  founders: 'Учредители',
  pledges: 'Залоги',
  facts: 'Сущфакты',
  sanctions: 'Санкции',
  trademarks: 'Товарные знаки',
  enforcement: 'Исполнительные производства',
  fns_licenses: 'Лицензии ФНС',
  contacts: 'Контакты',
  msp_support: 'Поддержка МСП',
  bank: 'Банк и банковские проверки',
  check_flags: 'Риск-флаги ФНС',
}

export const REPORT_GROUPS: Array<{ id: string; title: string; keys: string[] }> = [
  { id: 'egrul', title: 'Реквизиты', keys: ['egrul', 'msp'] },
  { id: 'risks', title: 'Риски и надёжность', keys: ['risks'] },
  { id: 'finance', title: 'Финансы', keys: ['finance'] },
  { id: 'taxes', title: 'Налоги', keys: ['taxes', 'headcount', 'debt'] },
  { id: 'courts', title: 'Суды', keys: ['courts'] },
  { id: 'fssp', title: 'Исполнительные производства', keys: ['fssp'] },
  { id: 'bankruptcy', title: 'Банкротство', keys: ['bankruptcy'] },
  { id: 'inspections', title: 'Проверки', keys: ['inspections'] },
  { id: 'contracts', title: 'Госзакупки', keys: ['contracts'] },
  { id: 'rnp', title: 'РНП', keys: ['rnp'] },
  { id: 'licenses', title: 'Лицензии', keys: ['licenses', 'cbr'] },
  { id: 'rosstat', title: 'Коды статистики', keys: ['rosstat'] },
  { id: 'registries', title: 'Прочие реестры', keys: ['registries'] },
  { id: 'relations', title: 'Связи', keys: ['relations'] },
  { id: 'events', title: 'История', keys: ['events'] },
]

const TAX_BY_TYPE_LABELS: Record<string, string> = {
  vat: 'НДС',
  profit_tax: 'Налог на прибыль',
  ndfl: 'НДФЛ',
  property: 'Налог на имущество',
  transport: 'Транспортный налог',
  social: 'Страховые взносы',
  other: 'Прочие',
}

function mapTaxByType(raw: unknown): Array<{ type: string; amount: number | null }> {
  if (Array.isArray(raw)) {
    return raw
      .map((item: any) => ({
        type: String(item?.type ?? item?.name ?? 'Платёж'),
        amount: item?.amount ?? null,
      }))
      // нулевые строки-заглушки (например, other: 0) не засоряют таблицу
      .filter(item => item.amount === null || item.amount === undefined || Number(item.amount) !== 0)
  }
  if (raw && typeof raw === 'object') {
    return Object.entries(raw as Record<string, unknown>)
      .filter(([, value]) => value !== null && value !== undefined)
      .map(([key, value]) => {
        const amount = typeof value === 'number' ? value : Number(value)
        return {
          type: TAX_BY_TYPE_LABELS[key] ?? TAX_BY_TYPE_LABELS[key.toLowerCase()] ?? key,
          amount: Number.isFinite(amount) ? amount : null,
        }
      })
      .filter(item => item.amount === null || item.amount !== 0)
  }
  return []
}

/** Нормализует маскированные поля секции (snake_case из JSON, camelCase — на всякий случай). */
export function normalizeMaskedFields(raw: unknown): PartyMaskedField[] {
  if (!Array.isArray(raw)) return []
  const out: PartyMaskedField[] = []
  raw.forEach((item, index) => {
    if (!item || typeof item !== 'object') return
    const rec = item as Record<string, unknown>
    const value = rec.value
    if (typeof value !== 'string' || !value.trim()) return
    const key = typeof rec.key === 'string' && rec.key.trim() ? rec.key.trim() : `field_${index}`
    const label = typeof rec.label === 'string' && rec.label.trim() ? rec.label.trim() : key
    const field: PartyMaskedField = { key, label, value }
    const format = rec.format
    if (typeof format === 'string' && format.trim()) field.format = format.trim()
    const hint = rec.hint
    if (typeof hint === 'string' && hint.trim()) field.hint = hint.trim()
    if (rec.missing === true || rec.missing === 'true') field.missing = true
    out.push(field)
  })
  return out
}

export function getMaskedFields(section?: PartySection | null): PartyMaskedField[] {
  if (!section || typeof section !== 'object') return []
  const raw = (section as any).masked_fields ?? (section as any).maskedFields
  return normalizeMaskedFields(raw)
}

export function getPublicFields(section?: PartySection | null): PartyMaskedField[] {
  if (!section || typeof section !== 'object') return []
  const raw = (section as any).public_fields ?? (section as any).publicFields
  return normalizeMaskedFields(raw)
}

export function hasMaskedFields(section?: PartySection | null): boolean {
  return getMaskedFields(section).length > 0
}

/** Выбирает маскированные поля секции по ключам (для производных блоков). */
export function pickMaskedFields(
  section: PartySection | null | undefined,
  keys: string[],
): PartyMaskedField[] {
  const all = getMaskedFields(section)
  if (!keys.length) return all
  const wanted = new Set(keys.map(key => key.toLowerCase()))
  return all.filter(field => wanted.has(field.key.toLowerCase()))
}

/**
 * Приводит ответ реального backend к форме секций для B3/B4: backend отдаёт
 * бесплатные данные верхнеуровневыми полями (finance/taxes/headcount/debt/
 * msp/risks), а также секции — мок/контракт кладёт те же данные в sections.
 * Нормализация не перезаписывает уже пришедшие sections (совместимость с моком).
 */
export const STATUS_FALLBACK_LABELS: Record<string, string> = {
  ACTIVE: 'Действующая',
  LIQUIDATED: 'Ликвидирована',
  LIQUIDATING: 'В процессе ликвидации',
  RESTRUCTURING: 'В процессе реорганизации',
  INACTIVE: 'Недействующая',
  BANKRUPT: 'Банкрот',
  REORGANIZING: 'В реорганизации',
  SUSPENDED: 'Приостановлена',
  UNKNOWN: 'Статус не указан',
}

function financeNumber(value: unknown): number | null {
  if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return null
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  const normalized = String(value).replace(/[\s\u00a0]/g, '').replace(',', '.')
  const parsed = Number(normalized)
  return Number.isFinite(parsed) ? parsed : null
}

interface FinanceDefaults {
  currency?: string | null
  source?: string | null
  updated_at?: string | null
}

interface FinanceMeta extends FinanceDefaults {
  as_of?: string | null
  reporting_note?: unknown
  available?: boolean
}

/** Серверная проекция года: revenue/income, expenses/expense, profit/net_profit/netProfit. */
function normalizeFinanceYear(item: any, defaults: FinanceDefaults): Record<string, any> | null {
  if (!item || typeof item !== 'object' || item.available === false || item.source_available === false) return null
  if ((item.currency || defaults.currency || 'RUB') !== 'RUB') return null
  const year = Number(item.year)
  if (!Number.isFinite(year)) return null
  const derived = (item.source || defaults.source) === 'revexp'
  const revenue = financeNumber(derived ? item.income : item.revenue ?? item.income)
  const expenses = financeNumber(item.expenses ?? item.expense)
  const profit = derived
    ? (revenue !== null && expenses !== null ? Math.round((revenue - expenses) * 100) / 100 : null)
    : financeNumber(item.profit ?? item.net_profit ?? item.netProfit)
  const profitTax = financeNumber(item.profit_tax ?? item.profitTax)
  const debt = financeNumber(item.debt ?? item.debts ?? item.loans)
  return {
    year,
    revenue,
    expenses,
    profit,
    ...(profitTax !== null ? { profit_tax: profitTax } : {}),
    ...(debt !== null ? { debt } : {}),
    currency: item.currency || defaults.currency || 'RUB',
    source: item.source || defaults.source || 'bfo',
    as_of: item.as_of || item.asOf || null,
    updated_at: item.updated_at || item.updatedAt || defaults.updated_at || null,
    available: item.available !== false,
  }
}

function normalizeFinanceYears(rawYears: unknown, defaults: FinanceDefaults): Array<Record<string, any>> {
  if (!Array.isArray(rawYears)) return []
  return rawYears
    .map(item => normalizeFinanceYear(item, defaults))
    .filter((item): item is Record<string, any> => Boolean(item))
    .sort((a, b) => b.year - a.year)
}

/**
 * Минимальный legacy-fallback для старого ответа, где finance_history.years[]
 * содержит только rawLines (в тыс. руб.), а серверной проекции ещё нет.
 * В основном пути не используется.
 */
function legacyFinanceLineRub(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null
  if (typeof raw === 'number') return Number.isFinite(raw) ? Math.round(raw * 1000) : null
  let text = String(raw).trim()
  if (!text) return null
  let negative = false
  if (/^\(.*\)$/.test(text)) {
    negative = true
    text = text.slice(1, -1).trim()
  }
  const value = Number(text.replace(/[\s\u00a0]/g, '').replace(',', '.'))
  if (!Number.isFinite(value)) return null
  return Math.round((negative ? -value : value) * 1000)
}

function legacyFinanceYearsFromRawLines(years: any[], defaults: FinanceDefaults): Array<Record<string, any>> {
  return years
    .filter(item => item && Number.isFinite(Number(item.year)) && item.available !== false && item.source_available !== false
      && (item.source || defaults.source) !== 'revexp' && (item.currency || defaults.currency || 'RUB') === 'RUB')
    .map(item => {
      const year = Number(item.year)
      const lines = item.rawLines && typeof item.rawLines === 'object' ? item.rawLines : {}
      return {
        year,
        revenue: legacyFinanceLineRub(lines['2110']),
        expenses: legacyFinanceLineRub(lines['2120']),
        profit: legacyFinanceLineRub(lines['2400']),
        profit_tax: legacyFinanceLineRub(lines['2410']),
        currency: item.currency || defaults.currency || 'RUB',
        source: item.source || defaults.source || 'apifns',
        as_of: item.as_of || item.asOf || null,
        updated_at: item.updated_at || item.updatedAt || defaults.updated_at || null,
        available: item.available !== false,
      }
    })
    .sort((a, b) => b.year - a.year)
}

function buildFinanceSection(years: Array<Record<string, any>>, meta: FinanceMeta): PartySection {
  const latestYear = years.length ? Math.max(...years.map(y => Number(y.year))) : null
  const source = meta.source || 'bfo'
  const updatedAt = meta.updated_at || null
  return {
    available: meta.available !== false,
    locked: false,
    source,
    updated_at: updatedAt,
    as_of: meta.as_of || null,
    data: {
      currency: meta.currency || years[0]?.currency || 'RUB',
      years,
      latest_year: latestYear,
      count: years.length,
      source,
      updated_at: updatedAt,
      reporting_note: meta.reporting_note ?? null,
    },
  }
}

function financeFromHistorySection(section: PartySection | null | undefined): { years: Array<Record<string, any>>; meta: FinanceMeta } | null {
  if (!section || typeof section !== 'object' || section.locked || section.available === false) return null
  const data = section.data && typeof section.data === 'object'
    ? section.data as Record<string, any>
    : null
  if (!data || data.available === false || !Array.isArray(data.years) || !data.years.length) return null
  const defaults: FinanceDefaults = {
    currency: data.currency || null,
    source: data.source || section.source || 'apifns',
    updated_at: data.updated_at || data.updatedAt || section.updated_at || null,
  }
  const hasProjectedValues = data.years.some((item: any) =>
    item && typeof item === 'object' && (
      item.revenue !== undefined && item.revenue !== null
      || item.income !== undefined && item.income !== null
      || item.expenses !== undefined && item.expenses !== null
      || item.expense !== undefined && item.expense !== null
      || item.profit !== undefined && item.profit !== null
      || item.net_profit !== undefined && item.net_profit !== null
      || item.netProfit !== undefined && item.netProfit !== null
    ),
  )
  const years = hasProjectedValues
    ? normalizeFinanceYears(data.years, defaults)
    : legacyFinanceYearsFromRawLines(data.years, defaults)
  if (!years.length) return null
  return {
    years,
    meta: {
      source: defaults.source,
      updated_at: defaults.updated_at,
      as_of: data.as_of || data.asOf || section.as_of || null,
      currency: data.currency || null,
      reporting_note: data.reporting_note ?? data.reportingNote ?? null,
    },
  }
}

export function normalizePartyReport(report: PartyCheck): PartyCheck {
  const raw = report as any
  const sections: Record<string, PartySection> = { ...(report.sections || {}) }
  const rawStatus = (report.status || {}) as any
  const statusCode = String(rawStatus.code || (rawStatus.active === true ? 'ACTIVE' : '') || 'UNKNOWN').toUpperCase()
  const registryStatus = sections.egrul?.public_fields?.find(field => field.key === 'status')?.value
  const statusLabel = String(rawStatus.label || registryStatus || STATUS_FALLBACK_LABELS[statusCode] || 'Статус не указан')
  const status: PartyStatus = {
    code: statusCode,
    label: statusLabel,
    active: rawStatus.active === true || statusCode === 'ACTIVE',
    source: String(rawStatus.source || 'egrul'),
    updated_at: String(rawStatus.updated_at || ''),
    ...(rawStatus.reason ? { reason: String(rawStatus.reason) } : {}),
    ...(rawStatus.basis ? { basis: String(rawStatus.basis) } : {}),
  }

  if (!sections.risks) {
    sections.risks = {
      available: true,
      locked: false,
      source: 'rules',
      updated_at: report.checked_at,
      as_of: report.checked_at ? String(report.checked_at).slice(0, 10) : null,
      data: { rules_version: report.rules_version, factors: report.risks || [] },
    }
  }

  if (!sections.msp && (raw.msp || report.identity?.is_msp !== undefined)) {
    const m = raw.msp || {}
    const included = m.included ?? m.is_msp ?? report.identity?.is_msp
    sections.msp = {
      available: m.available !== false,
      locked: false,
      source: m.source || 'msp',
      updated_at: m.updatedAt || null,
      as_of: null,
      data: {
        included: typeof included === 'boolean' ? included : null,
        category: m.category ?? report.identity?.msp_category ?? null,
        included_date: m.included_date ?? null,
        excluded_date: m.excluded_date ?? null,
      },
    }
  }

  const existingFinance = sections.finance as PartySection | undefined
  if (existingFinance) {
    // sections.finance имеет приоритет; приводим серверные алиасы полей лет.
    const data = existingFinance.data
    if (data && typeof data === 'object' && Array.isArray((data as any).years)) {
      const dataObj = data as Record<string, any>
      const years = normalizeFinanceYears(dataObj.years, {
        currency: dataObj.currency || null,
        source: dataObj.source || existingFinance.source || 'bfo',
        updated_at: dataObj.updated_at || dataObj.updatedAt || existingFinance.updated_at || null,
      })
      const latestYear = years.length
        ? Math.max(...years.map(y => Number(y.year)))
        : (dataObj.latest_year ?? null)
      sections.finance = {
        ...existingFinance,
        data: {
          ...dataObj,
          years,
          latest_year: dataObj.latest_year ?? latestYear,
          count: typeof dataObj.count === 'number' ? dataObj.count : years.length,
        },
      }
    }
  } else {
    const historySection =
      (sections.finance_history as PartySection | undefined)
      || (raw.finance_history as PartySection | undefined)
    const fromHistory = financeFromHistorySection(historySection)

    const topFinance = raw.finance && typeof raw.finance === 'object' ? raw.finance as Record<string, any> : null
    const topMeta: FinanceMeta | null = topFinance
      ? {
          source: topFinance.source || 'bfo',
          updated_at: topFinance.updated_at || topFinance.updatedAt || null,
          as_of: topFinance.as_of || topFinance.asOf || null,
          currency: topFinance.currency || null,
          reporting_note: topFinance.reporting_note ?? topFinance.reportingNote ?? null,
          available: topFinance.available !== false,
        }
      : null
    const topYears = topFinance
      ? normalizeFinanceYears(topFinance.years, {
          currency: topFinance.currency || null,
          source: topFinance.source || 'bfo',
          updated_at: topFinance.updated_at || topFinance.updatedAt || null,
        })
      : []
    const topCandidate = topFinance && topMeta
      ? { years: topYears, meta: topMeta }
      : null

    let chosen: { years: Array<Record<string, any>>; meta: FinanceMeta } | null = null
    if (fromHistory && (!topCandidate || fromHistory.years.length > topCandidate.years.length)) {
      chosen = fromHistory
    } else if (topCandidate) {
      chosen = topCandidate
    } else if (fromHistory) {
      chosen = fromHistory
    }
    if (chosen) {
      sections.finance = buildFinanceSection(chosen.years, {
        ...chosen.meta,
        available: chosen.meta.available !== false,
      })
    }
  }

  if (!sections.taxes && raw.taxes) {
    const t = raw.taxes || {}
    const rawYears = t.years ?? t.by_year ?? null
    const years = Array.isArray(rawYears)
      ? rawYears
          .filter((y: any) => y && (y.year !== null && y.year !== undefined))
          .map((y: any) => ({
            year: Number(y.year),
            total: y.total ?? y.amount ?? null,
            by_type: mapTaxByType(y.by_type ?? y.byType),
            tax_modes: Array.isArray(y.tax_modes) ? y.tax_modes : (Array.isArray(y.taxModes) ? y.taxModes : []),
          }))
          .sort((a: any, b: any) => b.year - a.year)
      : []
    const availableYears = Array.isArray(t.available_years)
      ? t.available_years.map((y: any) => Number(y)).filter((y: number) => Number.isFinite(y))
      : years.map((y: any) => y.year)
    sections.taxes = {
      available: t.available !== false,
      locked: false,
      source: t.source || 'paytax',
      updated_at: t.updatedAt || t.updated_at || null,
      as_of: t.as_of || t.asOf || null,
      data: {
        year: t.year ?? (years[0]?.year ?? null),
        total: t.total ?? (years[0]?.total ?? null),
        by_type: mapTaxByType(t.by_type ?? t.byType),
        tax_modes: Array.isArray(t.tax_modes) ? t.tax_modes : (Array.isArray(t.taxModes) ? t.taxModes : []),
        ...(years.length ? { years } : {}),
        ...(availableYears.length ? { available_years: availableYears } : {}),
      },
    }
  }

  if (!sections.headcount && raw.headcount) {
    const h = raw.headcount || {}
    sections.headcount = {
      available: h.available !== false,
      locked: false,
      source: h.source || 'sshr',
      updated_at: h.updatedAt || h.updated_at || null,
      as_of: h.as_of || h.asOf || null,
      data: { year: h.year ?? null, count: h.count ?? null, avg_salary: h.avg_salary ?? h.avgSalary ?? null },
    }
  }

  if (!sections.debt && raw.debt) {
    const d = raw.debt || {}
    sections.debt = {
      available: d.available !== false,
      locked: false,
      source: d.source || 'debtam',
      updated_at: d.updatedAt || d.updated_at || null,
      as_of: d.as_of || d.asOf || null,
      data: {
        amount: d.total ?? d.amount ?? null,
        items: Array.isArray(d.items) ? d.items : [],
        has_debt: d.hasDebt ?? d.has_debt ?? null,
      },
    }
  }

  for (const [key, section] of Object.entries(sections)) {
    if (!section || typeof section !== 'object') continue
    const fields = getMaskedFields(section)
    const publicFields = getPublicFields(section)
    if (fields.length || publicFields.length) {
      sections[key] = {
        ...section,
        ...(fields.length ? { masked_fields: fields } : {}),
        ...(publicFields.length ? { public_fields: publicFields } : {}),
      }
    }
  }

  // Legacy components also read locked/data directly. Apply the same rules there.
  for (const [key, section] of Object.entries(sections)) {
    if (!section) continue
    const restricted = section.locked || section.access === 'restricted' || section.limitation === 'restricted'
    const state = sectionState(key, section)
    if (restricted || state === 'unavailable' || section.presence === 'empty' || section.limitation === 'confirmed_empty') {
      sections[key] = {
        ...section, data: null, locked: state === 'pro',
        available: state === 'unavailable' ? false : section.available,
        masked_fields: state === 'pro' ? section.masked_fields : undefined,
      }
    }
  }
  return { ...report, status, sections }
}

export function getSection(report: PartyCheck | null | undefined, key: string): PartySection | null {
  if (!report?.sections) return null
  return report.sections[key] ?? null
}

/**
 * Есть ли в секции содержательные данные.
 * «Нет данных» ≠ 0: пустой years[] или пустой список — no-data, а явные
 * счётчики/флаги (0 дел, 0 недоимки, has_bankruptcy=false) — валидные данные.
 */
export function sectionHasData(key: string, section: PartySection | null | undefined): boolean {
  if (!section || section.locked || section.available === false) return false
  const data = section.data
  if (data === null || data === undefined) return false
  if (typeof data !== 'object') return true

  const obj = data as Record<string, any>
  switch (key) {
    case 'finance':
      return Array.isArray(obj.years) && obj.years.length > 0
    case 'licenses':
    case 'registries':
    case 'events':
    case 'msp_support':
      return Array.isArray(obj.items) && obj.items.length > 0
    case 'contacts':
      return Boolean(
        (Array.isArray(obj.phones) && obj.phones.length)
        || (Array.isArray(obj.emails) && obj.emails.length)
        || (Array.isArray(obj.sites) && obj.sites.length)
        || obj.phone || obj.email || obj.site || obj.website
        || (Array.isArray(obj.items) && obj.items.length)
      )
    case 'graph':
    case 'links':
    case 'relations':
      return (typeof obj.total === 'number' && obj.total > 0)
        || (Array.isArray(obj.edges) && obj.edges.length > 0)
        || (Array.isArray(obj.items) && obj.items.length > 0)
    case 'rnp':
      return typeof obj.in_rnp === 'boolean'
    case 'bankruptcy':
      return typeof obj.has_bankruptcy === 'boolean'
    case 'courts':
      return !!obj.summary || Array.isArray(obj.items)
    case 'fssp':
      return typeof obj.total === 'number' || Array.isArray(obj.items)
    default:
      return true
  }
}

export function sectionState(key: string, section: PartySection | null | undefined): SectionState {
  if (!section) return 'no-data'
  if (section.source_available === false || section.coverage === 'not_connected' || section.coverage === 'error'
    || ['source_error','source_not_connected'].includes(section.limitation || '')) return 'unavailable'
  if (section.presence === 'empty' || section.limitation === 'confirmed_empty') return 'no-data'
  if (section.presence === 'unknown') {
    // Unknown never proves a fact exists. Connected restricted sections may
    // still provide a public preview and explicit entitlement information.
    return section.coverage === 'ok' && section.access === 'restricted' && getPublicFields(section).length
      ? 'pro' : 'unavailable'
  }
  if (section.locked || section.access === 'restricted' || section.limitation === 'restricted') return 'pro'
  if (section.available === false) return 'unavailable'
  return sectionHasData(key, section) ? 'has-data' : 'no-data'
}

export function groupState(items: Array<{ key: string; section: PartySection | null }>): SectionState {
  const states = items.map(i => sectionState(i.key, i.section))
  if (states.includes('has-data')) return 'has-data'
  // Открытые PRO-поля важнее недоступности соседнего источника — не показываем
  // «Источник недоступен», если раздел реально отрисован масками/публичными полями.
  if (states.includes('pro')) return 'pro'
  if (states.includes('unavailable')) return 'unavailable'
  return 'no-data'
}

export function sectionCount(key: string, section: PartySection | null | undefined, report?: PartyCheck | null): number | null {
  if (!section || sectionState(key, section) !== 'has-data') return null
  const data = section.data
  if (data === null || data === undefined) return null
  const obj = data as Record<string, any>
  switch (key) {
    case 'risks':
      return report ? report.risks.length : null
    case 'finance':
      return Array.isArray(obj.years) ? obj.years.length : null
    case 'taxes':
      return Array.isArray(obj.by_type) ? obj.by_type.length : null
    case 'headcount':
      return typeof obj.count === 'number' ? obj.count : null
    case 'debt':
      return Array.isArray(obj.items) ? obj.items.length : null
    case 'courts':
      return typeof obj.summary?.total === 'number' ? obj.summary.total : null
    case 'fssp':
      return typeof obj.total === 'number' ? obj.total : null
    case 'bankruptcy':
      return Array.isArray(obj.messages) ? obj.messages.length : null
    case 'inspections':
      return typeof obj.total === 'number' ? obj.total : null
    case 'contracts':
      return typeof obj.total === 'number' ? obj.total : null
    case 'rnp':
      return Array.isArray(obj.records) ? obj.records.length : null
    case 'licenses':
      return Array.isArray(obj.items) ? obj.items.length : null
    case 'rosstat':
      return Object.values(obj).filter(v => v !== null && v !== undefined && v !== '').length
    case 'registries':
      return Array.isArray(obj.items) ? obj.items.length : null
    case 'relations':
      return typeof obj.total === 'number' ? obj.total : null
    case 'events':
      return Array.isArray(obj.items) ? obj.items.length : null
    case 'egrul':
      // У выписки нет единого счётчика сущностей: учредители, руководители
      // и филиалы считаются отдельно в своих блоках.
      return null
    default:
      return null
  }
}

export function stateBadgeLabel(state: SectionState): string {
  switch (state) {
    case 'has-data':
      return 'Есть данные'
    case 'no-data':
      return 'Нет данных'
    case 'unavailable':
      return 'Источник недоступен'
    case 'pro':
      return 'PRO'
  }
}

export function stateTone(state: SectionState): 'ok' | 'warn' | 'bad' | 'neutral' | 'brand' {
  switch (state) {
    case 'has-data':
      return 'ok'
    case 'no-data':
      return 'neutral'
    case 'unavailable':
      return 'bad'
    case 'pro':
      return 'brand'
  }
}

export function navCountLabel(key: string, section: PartySection | null, report: PartyCheck, state: SectionState): string {
  if (state === 'pro') return 'PRO'
  if (state === 'unavailable') return 'недоступен'
  if (state === 'no-data') return 'нет данных'
  const count = sectionCount(key, section, report)
  return count === null ? 'есть' : String(count)
}

export function formatDateRu(value?: string | null): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date)
}

export function formatDateTimeRu(value?: string | null): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Moscow',
    timeZoneName: 'short',
  }).format(date)
}

export function formatNumberRu(value?: number | null): string {
  if (value === null || value === undefined) return 'Нет данных'
  return new Intl.NumberFormat('ru-RU').format(value)
}

/** Русская форма множественного числа: 1/21 фактор, 2/22 фактора, 5/11/25 факторов. */
export function pluralRu(value: number, one: string, few: string, many: string): string {
  const n = Math.abs(Math.trunc(Number(value) || 0))
  const mod10 = n % 10
  const mod100 = n % 100
  if (mod10 === 1 && mod100 !== 11) return one
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few
  return many
}

export function latestFinanceYear(finance: PartySection | null | undefined): Record<string, any> | null {
  const years = finance?.data?.years
  if (!Array.isArray(years) || !years.length) return null
  const latest = finance?.data?.latest_year
  if (latest !== null && latest !== undefined) {
    const match = years.find((y: any) => y.year === latest)
    if (match) return match
  }
  return [...years].sort((a: any, b: any) => Number(b.year) - Number(a.year))[0] ?? null
}

export function noDataReason(key: string, section: PartySection | null | undefined): string {
  if (key === 'finance') {
    return section?.data?.reporting_note
      || 'Бухгалтерская отчётность за доступные годы не найдена'
  }
  if (key === 'registries') return 'Записей в прочих реестрах не найдено'
  if (key === 'licenses') return 'Лицензий не найдено'
  if (key === 'events') return 'Событий не найдено'
  if (key === 'relations') return 'Связей не найдено'
  return 'Источник доступен, но записей нет'
}

export function buildSectionSummary(key: string, section: PartySection | null | undefined): SummaryItem[] {
  const data = section?.data
  if (!data || typeof data !== 'object') return []
  const obj = data as Record<string, any>
  const items: SummaryItem[] = []

  switch (key) {
    case 'egrul': {
      if (obj.inn) items.push({ label: 'ИНН', text: String(obj.inn) })
      if (obj.ogrn) items.push({ label: 'ОГРН', text: String(obj.ogrn) })
      if (obj.kpp) items.push({ label: 'КПП', text: String(obj.kpp) })
      if (obj.opf) items.push({ label: 'ОПФ', text: String(obj.opf) })
      if (obj.okved) {
        items.push({
          label: 'Основной ОКВЭД',
          text: obj.okved_name ? `${obj.okved} — ${obj.okved_name}` : String(obj.okved),
        })
      }
      if (obj.registration_date) items.push({ label: 'Дата регистрации', text: formatDateRu(obj.registration_date) })
      if (obj.address) items.push({ label: 'Адрес', text: String(obj.address) })
      if (obj.manager?.name) {
        items.push({
          label: 'Руководитель',
          text: `${obj.manager.position || 'Руководитель'}: ${obj.manager.name}`,
        })
      }
      if (Array.isArray(obj.founders)) items.push({ label: 'Учредителей', text: String(obj.founders.length) })
      if (Array.isArray(obj.branches)) items.push({ label: 'Филиалов', text: String(obj.branches.length) })
      return items
    }
    case 'msp': {
      const included = obj.included ?? obj.is_msp
      items.push({
        label: 'Реестр МСП',
        text: included === true ? 'Включён в реестр МСП' : included === false ? 'Не входит в реестр МСП' : 'Участие не подтверждено',
      })
      if (obj.category) {
        items.push({ label: 'Категория', text: MSP_CATEGORY_LABELS[String(obj.category)] ?? String(obj.category) })
      }
      if (obj.included_date) items.push({ label: 'Дата включения', text: formatDateRu(obj.included_date) })
      if (obj.excluded_date) items.push({ label: 'Дата исключения', text: formatDateRu(obj.excluded_date) })
      return items
    }
    case 'finance': {
      const latest = latestFinanceYear(section)
      if (latest) {
        items.push({ label: 'Последний отчётный год', text: String(latest.year) })
        items.push({
          label: `Выручка за ${latest.year}`,
          amount: latest.revenue ?? null,
          currency: obj.currency || 'RUB',
          isAmount: true,
        })
        items.push({
          label: `Прибыль за ${latest.year}`,
          amount: latest.profit ?? null,
          currency: obj.currency || 'RUB',
          isAmount: true,
        })
      }
      if (Array.isArray(obj.years)) {
        items.push({ label: 'Отчётных лет', text: String(obj.years.length) })
      }
      if (obj.reporting_note) items.push({ label: 'Примечание', text: String(obj.reporting_note) })
      return items
    }
    case 'taxes': {
      if (obj.year) items.push({ label: 'Год', text: String(obj.year) })
      items.push({ label: 'Уплачено налогов', amount: obj.total ?? null, currency: 'RUB', isAmount: true })
      if (Array.isArray(obj.by_type)) items.push({ label: 'Видов платежей', text: String(obj.by_type.length) })
      return items
    }
    case 'headcount': {
      if (obj.year) items.push({ label: 'Год', text: String(obj.year) })
      if (obj.count !== undefined && obj.count !== null) {
        items.push({ label: 'Численность', text: `${formatNumberRu(obj.count)} чел.` })
      }
      items.push({ label: 'Средняя зарплата', amount: obj.avg_salary ?? null, currency: 'RUB', isAmount: true })
      return items
    }
    case 'debt': {
      items.push({ label: 'Задолженность', amount: obj.amount ?? null, currency: 'RUB', isAmount: true })
      if (Array.isArray(obj.items)) items.push({ label: 'Записей', text: String(obj.items.length) })
      return items
    }
    case 'courts': {
      const s = obj.summary || {}
      items.push({ label: 'Дел всего', text: String(s.total ?? 0) })
      items.push({ label: 'Ответчик', text: String(s.as_defendant ?? 0) })
      items.push({ label: 'Истец', text: String(s.as_plaintiff ?? 0) })
      items.push({ label: 'Иные роли', text: String(s.as_other ?? 0) })
      items.push({ label: 'Сумма исков', amount: s.total_amount ?? null, currency: 'RUB', isAmount: true })
      return items
    }
    case 'fssp': {
      items.push({ label: 'Производств', text: String(obj.total ?? 0) })
      items.push({ label: 'Сумма', amount: obj.amount ?? null, currency: 'RUB', isAmount: true })
      return items
    }
    case 'bankruptcy': {
      items.push({
        label: 'Банкротство',
        text: obj.has_bankruptcy ? 'Есть сообщения о банкротстве' : 'Не обнаружено',
      })
      if (Array.isArray(obj.messages)) items.push({ label: 'Сообщений', text: String(obj.messages.length) })
      return items
    }
    case 'inspections': {
      items.push({ label: 'Проверок всего', text: String(obj.total ?? 0) })
      items.push({ label: 'Плановых', text: String(obj.planned ?? 0) })
      items.push({ label: 'Внеплановых', text: String(obj.unplanned ?? 0) })
      items.push({ label: 'С нарушениями', text: String(obj.violations ?? 0) })
      return items
    }
    case 'contracts': {
      items.push({ label: 'Контрактов', text: String(obj.total ?? 0) })
      items.push({ label: 'Сумма', amount: obj.amount ?? null, currency: 'RUB', isAmount: true })
      items.push({ label: 'Как поставщик', text: String(obj.as_supplier_count ?? 0) })
      items.push({ label: 'Как заказчик', text: String(obj.as_customer_count ?? 0) })
      return items
    }
    case 'rnp': {
      items.push({ label: 'В РНП ФАС', text: obj.in_rnp ? 'Да' : 'Нет' })
      if (Array.isArray(obj.records)) items.push({ label: 'Записей', text: String(obj.records.length) })
      return items
    }
    case 'cbr': {
      if (obj.bank?.name) {
        items.push({
          label: 'Банк',
          text: obj.bank.bik ? `${obj.bank.name} (БИК ${obj.bank.bik})` : String(obj.bank.name),
        })
      }
      items.push({
        label: 'Warning-list ЦБ',
        text: obj.warning_list ? 'Обнаружено' : 'Не обнаружено',
      })
      return items
    }
    case 'licenses': {
      if (Array.isArray(obj.items)) items.push({ label: 'Лицензий', text: String(obj.items.length) })
      return items
    }
    case 'rosstat': {
      const codes = Object.values(obj).filter(v => v !== null && v !== undefined && v !== '')
      items.push({ label: 'Кодов статистики', text: String(codes.length) })
      return items
    }
    case 'registries': {
      if (Array.isArray(obj.items)) items.push({ label: 'Записей', text: String(obj.items.length) })
      return items
    }
    case 'relations': {
      if (typeof obj.total === 'number') items.push({ label: 'Связей', text: String(obj.total) })
      return items
    }
    case 'events': {
      if (Array.isArray(obj.items)) items.push({ label: 'Событий', text: String(obj.items.length) })
      return items
    }
    case 'contacts': {
      const phones = Array.isArray(obj.phones) ? obj.phones : (obj.phone ? [obj.phone] : [])
      const emails = Array.isArray(obj.emails) ? obj.emails : (obj.email ? [obj.email] : [])
      const sites = Array.isArray(obj.sites) ? obj.sites : (obj.site ? [obj.site] : (obj.website ? [obj.website] : []))
      if (phones.length) items.push({ label: 'Телефоны', text: phones.map(String).join(', ') })
      if (emails.length) items.push({ label: 'Email', text: emails.map(String).join(', ') })
      if (sites.length) items.push({ label: 'Сайты', text: sites.map(String).join(', ') })
      if (Array.isArray(obj.items)) items.push({ label: 'Контактов', text: String(obj.items.length) })
      return items
    }
    case 'msp_support': {
      if (Array.isArray(obj.items)) items.push({ label: 'Записей о поддержке МСП', text: String(obj.items.length) })
      if (Array.isArray(obj.records)) items.push({ label: 'Записей о поддержке МСП', text: String(obj.records.length) })
      return items
    }
    case 'bank': {
      if (obj.bank?.name) items.push({ label: 'Банк', text: String(obj.bank.name) })
      if (typeof obj.warning_list === 'boolean') {
        items.push({ label: 'Warning-list ЦБ', text: obj.warning_list ? 'Обнаружено' : 'Не обнаружено' })
      }
      return items
    }
    default:
      return items
  }
}

/* ===== B4: помощники секций отчёта ===== */

export type PartyDictionaries = Record<string, Record<string, string>>

export function normalizeDisplayName(value?: string | null): string {
  if (!value) return ''
  return String(value)
    .replace(/\s+/g, ' ')
    .replace(/""/g, '"')
    .replace(/"\s*"/g, '"')
    .trim()
}

export function dictionaryLabel(
  dictionaries: PartyDictionaries | null | undefined,
  dictionary: string,
  code?: string | null,
): string | null {
  if (!code) return null
  return dictionaries?.[dictionary]?.[String(code)] ?? null
}

export function codeWithLabel(
  dictionaries: PartyDictionaries | null | undefined,
  dictionary: string,
  code?: string | null,
  explicitLabel?: string | null,
): string {
  if (!code) return explicitLabel || 'Нет данных'
  const label = explicitLabel || dictionaryLabel(dictionaries, dictionary, code)
  return label ? `${label} (код ${code})` : `код ${code}`
}

export const TAX_MODE_LABELS: Record<string, string> = {
  usn: 'УСН',
  osno: 'ОСНО',
  envd: 'ЕНВД',
  eshn: 'ЕСХН',
  patent: 'Патент',
  npd: 'НПД',
}

export function taxModeLabel(mode?: string | null): string {
  if (!mode) return 'Нет данных'
  const key = String(mode).toLowerCase()
  return TAX_MODE_LABELS[key] ?? mode
}

export const COURT_ROLE_LABELS: Record<string, string> = {
  all: 'Все роли',
  defendant: 'Ответчик',
  plaintiff: 'Истец',
  other: 'Иные роли',
}

export function courtRoleLabel(role?: string | null): string {
  if (!role) return 'Роль не указана'
  return COURT_ROLE_LABELS[String(role).toLowerCase()] ?? role
}

export const CONTRACT_ROLE_LABELS: Record<string, string> = {
  supplier: 'Поставщик',
  customer: 'Заказчик',
  contractor: 'Исполнитель',
}

export function contractRoleLabel(role?: string | null): string {
  if (!role) return 'Роль не указана'
  return CONTRACT_ROLE_LABELS[String(role).toLowerCase()] ?? role
}

export function formatRubString(value: unknown): string {
  if (value === null || value === undefined || value === '') return 'Нет данных'
  const numeric = typeof value === 'number' ? value : Number(String(value).replace(/\s/g, '').replace(',', '.'))
  if (!Number.isFinite(numeric)) return String(value)
  return new Intl.NumberFormat('ru-RU', {
    style: 'currency',
    currency: 'RUB',
    maximumFractionDigits: 0,
  }).format(numeric).replace(/^-/, '−')
}

export function formatCompactRub(value: number): string {
  return new Intl.NumberFormat('ru-RU', {
    style: 'currency',
    currency: 'RUB',
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(value).replace(/^-/, '−')
}

export function riskSeverityLabel(severity?: string | null): string {
  if (!severity) return 'Не указан'
  return RISK_SEVERITY_LABELS[String(severity).toUpperCase()] ?? String(severity)
}

export function riskSeverityTone(severity?: string | null): 'ok' | 'warn' | 'bad' | 'neutral' {
  const code = String(severity || '').toUpperCase()
  if (code === 'HIGH') return 'bad'
  if (code === 'MEDIUM') return 'warn'
  if (code === 'LOW') return 'ok'
  return 'neutral'
}

export interface EvidenceItem {
  label: string
  text: string
}

const EVIDENCE_KEY_LABELS: Record<string, string> = {
  in_msp: 'Сведения в реестре МСП',
  metric: 'Показатель',
  year: 'Год',
  value: 'Значение',
  previous: 'Предыдущее значение',
  profit: 'Прибыль',
  amount: 'Сумма',
  as_of: 'На дату',
  count: 'Количество',
  excluded_date: 'Дата исключения',
  error: 'Ошибка источника',
  factor: 'Фактор',
  years: 'Отчётные годы',
}

const EVIDENCE_METRIC_LABELS: Record<string, string> = {
  revenue: 'Выручка',
  profit: 'Прибыль',
  expenses: 'Расходы',
}

export function riskEvidenceItems(evidence: unknown): EvidenceItem[] {
  if (evidence === null || evidence === undefined) return []
  if (typeof evidence !== 'object') return [{ label: 'Данные', text: String(evidence) }]
  if (Array.isArray(evidence)) {
    if (!evidence.length) return [{ label: 'Данные', text: 'пустой список' }]
    return [{ label: 'Данные', text: evidence.map(v => String(v)).join(', ') }]
  }
  const record = evidence as Record<string, unknown>
  const items: EvidenceItem[] = []
  const keys = Object.keys(record).filter(k => record[k] !== null && record[k] !== undefined && record[k] !== '')
  if (keys.includes('metric') && typeof record.metric === 'string') {
    const metricKey = keys.indexOf('metric')
    const metricLabel = EVIDENCE_METRIC_LABELS[record.metric] ?? record.metric
    items.push({ label: 'Показатель', text: metricLabel })
    keys.splice(metricKey, 1)
  }
  for (const key of keys) {
    const value = record[key]
    let text: string
    if (!Object.hasOwn(EVIDENCE_KEY_LABELS, key) || key === 'error') continue
    if (typeof value === 'boolean') {
      text = value ? 'Да' : 'Нет'
    } else if (key === 'profit' || key === 'amount' || key === 'value' || key === 'previous') {
      text = formatRubString(value)
    } else if (key === 'year' || key === 'count') {
      text = formatNumberRu(typeof value === 'number' ? value : Number(value))
    } else if (Array.isArray(value)) {
      text = value.length ? value.map(v => String(v)).join(', ') : 'нет данных'
    } else if (typeof value === 'object') {
      continue
    } else {
      text = String(value)
    }
    items.push({ label: EVIDENCE_KEY_LABELS[key] ?? key, text })
  }
  return items
}

export function sectionSourceUrl(report: PartyCheck | null | undefined, source?: string | null): string {
  if (!report || !source) return ''
  const key = source.toLowerCase()
  const found = (report.sources || []).find((s: any) => {
    const name = s?.source ?? s?.name ?? ''
    return String(name).toLowerCase() === key
  })
  return (found as any)?.url || ''
}

export function paginate<T>(items: T[], page: number, pageSize: number): T[] {
  const safePage = Math.max(1, Math.min(page, Math.max(1, Math.ceil(items.length / pageSize))))
  const start = (safePage - 1) * pageSize
  return items.slice(start, start + pageSize)
}
