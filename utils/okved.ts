/**
 * Нормализация и подсчёт ОКВЭД с сохранением типа сведений
 * (отчётный / заявительный). Повтор кода между разными типами — не дубль:
 * дедупликация выполняется только внутри одной роли и одного типа.
 */

export type OkvedInfoType = 'report' | 'applicant' | 'unknown'

export interface OkvedEntry {
  code: string
  name: string
  date: string
  version: string
  infoType: OkvedInfoType
}

export interface OkvedCounts {
  main: number
  additional: number
  total: number
  report: number
  applicant: number
  unknown: number
}

export interface OkvedView {
  main: OkvedEntry | null
  additional: OkvedEntry[]
  counts: OkvedCounts
}

const INFO_TYPE_LABELS: Record<OkvedInfoType, string> = {
  report: 'Отчётный тип',
  applicant: 'Заявительный тип',
  unknown: '',
}

export function okvedTypeLabel(type?: OkvedInfoType | string | null): string {
  if (!type) return ''
  if (type === 'report' || type === 'applicant' || type === 'unknown') {
    return INFO_TYPE_LABELS[type]
  }
  return INFO_TYPE_LABELS[normalizeOkvedInfoType(type)]
}

export function normalizeOkvedInfoType(value: unknown): OkvedInfoType {
  if (value === null || value === undefined) return 'unknown'
  const raw = String(value).trim().toLowerCase()
  if (!raw) return 'unknown'
  if (/отч|report|reported|accounting/.test(raw)) return 'report'
  if (/заяв|applicant|declar/.test(raw)) return 'applicant'
  return 'unknown'
}

const TYPE_KEYS = [
  'infoType', 'info_type', 'type', 'kind', 'recordType', 'record_type',
  'sourceType', 'source_type', 'typeCode', 'type_code',
  'вид', 'видсвед', 'вид_свед', 'тип', 'типсвед', 'тип_свед',
  'ВидСвед', 'ТипСвед', 'Тип', 'Вид',
]

function pickValue(obj: Record<string, any>, keys: string[]): unknown {
  if (!obj || typeof obj !== 'object') return undefined
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(obj, key)) {
      const value = obj[key]
      if (value !== null && value !== undefined && String(value).trim() !== '') return value
    }
  }
  const lower = new Map<string, unknown>()
  for (const [key, value] of Object.entries(obj)) lower.set(key.toLowerCase(), value)
  for (const key of keys) {
    const value = lower.get(key.toLowerCase())
    if (value !== null && value !== undefined && String(value).trim() !== '') return value
  }
  return undefined
}

function pickString(obj: Record<string, any>, keys: string[]): string {
  const value = pickValue(obj, keys)
  return value === undefined || value === null ? '' : String(value).trim()
}

function typeFromObject(obj: Record<string, any>): OkvedInfoType {
  const raw = pickValue(obj, TYPE_KEYS)
  return normalizeOkvedInfoType(raw)
}

function normalizeItem(raw: any): OkvedEntry | null {
  if (raw === null || raw === undefined) return null
  if (typeof raw === 'string') {
    const text = raw.trim()
    if (!text) return null
    const match = text.match(/^(\d+(?:\.\d+)*)\s*[—–-]\s*(.+)$/)
    return {
      code: match ? match[1] : '',
      name: match ? match[2].trim() : text,
      date: '',
      version: '',
      infoType: 'unknown',
    }
  }
  if (typeof raw !== 'object' || Array.isArray(raw)) return null
  const obj = raw as Record<string, any>
  const code = pickString(obj, [
    'code', 'okved', 'okvedCode', 'okved_code', 'kod', 'Код',
    'КодОКВЭД', 'КодОКВЭДОсн', 'КодДопОКВЭД', 'КодОКВЭДДоп',
  ])
  const name = pickString(obj, [
    'name', 'text', 'title', 'okvedName', 'okved_name', 'okvedText',
    'okved_text', 'naim', 'НаимОКВЭД', 'Наименование', 'Текст',
  ])
  const date = pickString(obj, ['date', 'okvedDate', 'okved_date', 'Дата', 'ДатаЗаписи', 'ДатаВып'])
  const version = pickString(obj, ['version', 'okvedVersion', 'okved_version', 'Версия', 'ВерсияОКВЭД', 'ПрВерсОКВЭД'])
  if (!code && !name && !date && !version) return null
  return {
    code,
    name,
    date,
    version,
    infoType: typeFromObject(obj),
  }
}

function normalizeList(raw: any): OkvedEntry[] {
  if (!Array.isArray(raw)) {
    if (raw && typeof raw === 'object') {
      const nested = raw.items ?? raw.records ?? raw.values ?? raw.list
      return Array.isArray(nested) ? normalizeList(nested) : []
    }
    return []
  }
  const out: OkvedEntry[] = []
  for (const item of raw) {
    const normalized = normalizeItem(item)
    if (normalized) out.push(normalized)
  }
  return out
}

function dedupeByRoleAndType(items: OkvedEntry[]): OkvedEntry[] {
  const seen = new Map<string, OkvedEntry>()
  const out: OkvedEntry[] = []
  for (const item of items) {
    const identity = item.code
      ? `${item.code.trim()}|${item.infoType}`
      : `${item.name.trim().toLowerCase()}|${item.infoType}`
    const existing = seen.get(identity)
    if (existing) {
      if (!existing.name && item.name) existing.name = item.name
      if (!existing.date && item.date) existing.date = item.date
      if (!existing.version && item.version) existing.version = item.version
      continue
    }
    const copy = { ...item }
    seen.set(identity, copy)
    out.push(copy)
  }
  return out
}

function mainFromPublic(publicFields?: Record<string, string> | null): OkvedEntry | null {
  const raw = String(publicFields?.okved || '').trim()
  if (!raw) return null
  const match = raw.match(/^(\d+(?:\.\d+)*)\s*[—–-]\s*(.+)$/)
  if (match) {
    return { code: match[1], name: match[2].trim(), date: '', version: '', infoType: 'unknown' }
  }
  return { code: '', name: raw, date: '', version: '', infoType: 'unknown' }
}

function additionalFromPublic(publicFields?: Record<string, string> | null): OkvedEntry[] {
  const raw = String(publicFields?.additional_okved || '').trim()
  if (!raw) return []
  return raw
    .split(/;|·/)
    .map(part => normalizeItem(part.trim()))
    .filter((item): item is OkvedEntry => Boolean(item))
}

export function buildOkvedView(
  data: Record<string, any> | null | undefined,
  identity?: Record<string, any> | null,
  publicFields?: Record<string, string> | null,
): OkvedView {
  const obj = data && typeof data === 'object' ? data : {}

  let main: OkvedEntry | null = null
  if (obj.okved && typeof obj.okved === 'object') {
    const fromObject = normalizeItem(obj.okved)
    if (fromObject) {
      main = {
        ...fromObject,
        name: fromObject.name || pickString(obj, ['okvedName', 'okvedText', 'okved_name', 'okved_text', 'mainOkvedName']),
        date: fromObject.date || pickString(obj, ['okvedDate', 'okved_date', 'mainOkvedDate']),
        version: fromObject.version || pickString(obj, ['okvedVersion', 'okved_version', 'mainOkvedVersion']),
      }
    }
  }
  if (!main) {
    const code = pickString(obj, ['okved', 'mainOkved', 'main_okved', 'okvedMain', 'okvedCode', 'okved_code', 'КодОКВЭДОсн'])
      || String(identity?.okved || '').trim()
    const name = pickString(obj, ['okvedName', 'okvedText', 'okved_name', 'okved_text', 'mainOkvedName'])
      || String(identity?.okved_name || identity?.okvedName || '').trim()
    const date = pickString(obj, ['okvedDate', 'okved_date', 'mainOkvedDate'])
    const version = pickString(obj, ['okvedVersion', 'okved_version', 'mainOkvedVersion'])
    const explicitType = pickValue(obj, [
      'okvedType', 'okved_type', 'mainOkvedType', 'main_okved_type', 'okvedInfoType', 'okved_info_type',
    ])
    const infoType = explicitType !== undefined ? normalizeOkvedInfoType(explicitType) : typeFromObject(obj)
    if (code || name) {
      main = { code, name, date, version, infoType }
    }
  }
  if (!main) main = mainFromPublic(publicFields)

  const rawAdditional = pickValue(obj, [
    'additionalOkved', 'additional_okved', 'okvedAdditional', 'okved_additional',
    'additionalOkveds', 'extraOkved', 'ДопОКВЭД', 'СвОКВЭДДоп',
  ])
  let additional = dedupeByRoleAndType(normalizeList(rawAdditional))
  if (!additional.length) additional = dedupeByRoleAndType(additionalFromPublic(publicFields))

  const all = main ? [main, ...additional] : additional
  const counts: OkvedCounts = {
    main: main ? 1 : 0,
    additional: additional.length,
    total: (main ? 1 : 0) + additional.length,
    report: all.filter(item => item.infoType === 'report').length,
    applicant: all.filter(item => item.infoType === 'applicant').length,
    unknown: all.filter(item => item.infoType === 'unknown').length,
  }

  return { main, additional, counts }
}
