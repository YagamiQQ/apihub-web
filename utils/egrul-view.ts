/**
 * Нормализация данных ЕГРЮЛ для карточки (PartyEgrulSection).
 *
 * Бэкенд отдаёт PRO-секцию `egrul.data` в camelCase (shortName, dateReg,
 * charterCapital, additionalOkved, managers, history и т.д.), но старые
 * фикстуры и ответы могут содержать snake_case и «плоские» алиасы
 * (registration_date, okved_name, capital, manager, share_percent).
 * Помощники ниже терпимы к обоим вариантам, не выводят null/пустые
 * значения и никогда не превращают объект в `[object Object]`.
 */
import {
  type PartyDictionaries,
  dictionaryLabel,
  formatDateRu,
  normalizeDisplayName,
} from '~/utils/party-report'
import { type OkvedInfoType, normalizeOkvedInfoType } from '~/utils/okved'

export interface EgrulRow {
  label: string
  text?: string
  note?: string
  amount?: number | string
  list?: string[]
  mono?: boolean
  wide?: boolean
  warn?: boolean
}

export interface EgrulBadge {
  label: string
  tone: 'warn' | 'info' | 'muted' | 'ok'
}

export interface EgrulCard {
  title: string
  subtitle?: string
  badges: EgrulBadge[]
  rows: EgrulRow[]
}

export interface EgrulHistoryItem {
  date: string
  type: string
  description: string
  rows: EgrulRow[]
}

export interface EgrulOkvedItem {
  code: string
  name: string
  date: string
  version: string
  extra: string
  infoType?: OkvedInfoType
}

export interface EgrulView {
  basicRows: EgrulRow[]
  addressRows: EgrulRow[]
  corporateRows: EgrulRow[]
  statRows: EgrulRow[]
  okvedMain: EgrulOkvedItem | null
  additionalOkved: EgrulOkvedItem[]
  authorities: Array<{ title: string; rows: EgrulRow[] }>
  regFunds: Array<{ title: string; rows: EgrulRow[] }>
  managers: EgrulCard[]
  founders: EgrulCard[]
  licenses: EgrulCard[]
  branches: EgrulCard[]
  predecessors: EgrulCard[]
  successors: EgrulCard[]
  contactsRows: EgrulRow[]
  contactsLists: Array<{ label: string; items: string[] }>
  history: EgrulHistoryItem[]
  extraRows: EgrulRow[]
  hasAny: boolean
}

type AnyObj = Record<string, any>

const TECHNICAL_KEYS = new Set([
  'source', 'updatedat', 'updated_at', 'fetchedat', 'available', 'locked',
  'count', 'asof', 'preview', 'error',
])

const KEY_LABELS: Record<string, string> = {
  label: 'Значение',
  value: 'Значение',
  name: 'Наименование',
  title: 'Наименование',
  text: 'Текст',
  description: 'Описание',
  code: 'Код',
  kod: 'Код',
  inn: 'ИНН',
  innfl: 'ИНН',
  innul: 'ИНН',
  ogrn: 'ОГРН',
  ogrnip: 'ОГРН',
  kpp: 'КПП',
  number: 'Номер',
  num: 'Номер',
  nomer: 'Номер',
  date: 'Дата',
  datereg: 'Дата регистрации',
  dateogrn: 'Дата ОГРН',
  datetermination: 'Дата прекращения',
  datefrom: 'Дата начала',
  dateto: 'Дата окончания',
  dateissue: 'Дата выдачи',
  datedoc: 'Дата документа',
  issued: 'Дата выдачи',
  issuedat: 'Дата выдачи',
  expires: 'Действует до',
  expiresat: 'Действует до',
  validuntil: 'Действует до',
  since: 'С даты',
  until: 'По дату',
  from: 'С',
  to: 'По',
  period: 'Период',
  type: 'Тип',
  kind: 'Вид',
  version: 'Версия',
  status: 'Статус',
  state: 'Статус',
  country: 'Страна',
  countrycode: 'Код страны',
  address: 'Адрес',
  addressfull: 'Адрес',
  addressrf: 'Адрес',
  addr: 'Адрес',
  region: 'Регион',
  regioncode: 'Код региона',
  postalcode: 'Индекс',
  index: 'Индекс',
  kladr: 'Код КЛАДР',
  kladrcode: 'Код КЛАДР',
  authority: 'Орган',
  organ: 'Орган',
  organname: 'Орган',
  issuer: 'Орган',
  agency: 'Орган',
  document: 'Документ',
  doc: 'Документ',
  documentname: 'Документ',
  documentnumber: 'Номер документа',
  certificate: 'Свидетельство',
  grn: 'ГРН',
  recordid: 'Идентификатор записи',
  id: 'Идентификатор',
  recordnumber: 'Номер записи',
  spvz: 'Код СПВЗ',
  spvzcode: 'Код СПВЗ',
  phone: 'Телефон',
  phones: 'Телефоны',
  email: 'E-mail',
  emails: 'E-mail',
  site: 'Сайт',
  sites: 'Сайты',
  website: 'Сайт',
  note: 'Примечание',
  reason: 'Причина',
  active: 'Активен',
  share: 'Доля',
  shareamount: 'Номинальная стоимость доли',
  sharepercent: 'Доля, %',
  nominal: 'Номинал',
  nominalvalue: 'Номинальная стоимость',
  okved: 'ОКВЭД',
  okvedcode: 'Код ОКВЭД',
  okvedname: 'Наименование ОКВЭД',
  okveddate: 'Дата ОКВЭД',
  okvedversion: 'Версия ОКВЭД',
  numberlicense: 'Номер лицензии',
  licensenumber: 'Номер лицензии',
  activities: 'Виды деятельности',
  activitytypes: 'Виды деятельности',
  types: 'Виды деятельности',
  activity: 'Вид деятельности',
  registryholder: 'Держатель реестра',
  holderregistry: 'Держатель реестра',
  shareholderregistryholder: 'Держатель реестра акционеров',
  managingorganization: 'Управляющая организация',
  chartertype: 'Тип устава',
  corporateagreement: 'Корпоративный договор',
  powers: 'Полномочия',
  llcshares: 'Доли ООО',
  liquidation: 'Ликвидация',
  reorganization: 'Реорганизация',
  termination: 'Прекращение деятельности',
  mass: 'Массовый',
  unreliable: 'Недостоверность',
  disqualification: 'Дисквалификация',
  connections: 'Связи',
  relations: 'Связи',
  links: 'Связи',
  encumbrance: 'Обременение',
  encumbrances: 'Обременения',
  pledge: 'Залог',
  pledges: 'Залоги',
  notary: 'Нотариальное удостоверение',
  notarial: 'Нотариальное удостоверение',
  foreignaddress: 'Иностранный адрес',
  addressforeign: 'Иностранный адрес',
  addressabroad: 'Иностранный адрес',
  residence: 'Место жительства',
  citizenship: 'Гражданство',
  birthdate: 'Дата рождения',
  birthplace: 'Место рождения',
  gender: 'Пол',
  okpo: 'ОКПО',
  okato: 'ОКАТО',
  oktmo: 'ОКТМО',
  okfs: 'ОКФС',
  okogu: 'ОКОГУ',
  okopf: 'ОКОПФ',
  parties: 'Стороны',
  license: 'Лицензия',
  licenseNumber: 'Номер лицензии',
  holder: 'Участник',
  size: 'Размер',
  percent: 'Процент',
  role: 'Роль',
  holderName: 'Наименование участника',
  founder: 'Учредитель',
  participant: 'Участник',
  issuedBy: 'Кем выдан',
  issuedDate: 'Дата выдачи',
  expiryDate: 'Действует до',
  endDate: 'Дата окончания',
  startDate: 'Дата начала',
}

function normName(key: string): string {
  return String(key).replace(/[_\-\s]/g, '').toLowerCase()
}

function isEmpty(value: any): boolean {
  if (value === null || value === undefined) return true
  if (typeof value === 'string') return value.trim() === ''
  if (typeof value === 'number') return Number.isNaN(value)
  if (Array.isArray(value)) return !value.some(item => !isEmpty(item))
  if (typeof value === 'object') {
    return Object.keys(value).every(k => isEmpty((value as AnyObj)[k]))
  }
  return false
}

function isPlainObject(value: any): value is AnyObj {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function readMap(input: any): Map<string, { key: string; value: any }> {
  const map = new Map<string, { key: string; value: any }>()
  if (!isPlainObject(input)) return map
  for (const [key, value] of Object.entries(input)) {
    const n = normName(key)
    if (!map.has(n)) map.set(n, { key, value })
  }
  return map
}

interface Reader {
  take: (...aliases: string[]) => any
  peek: (...aliases: string[]) => any
  mark: (...aliases: string[]) => void
  rest: () => Array<{ key: string; value: any }>
}

function makeReader(input: any): Reader {
  const map = readMap(input)
  const consumed = new Set<string>()
  const peek = (...aliases: string[]) => {
    for (const alias of aliases) {
      const hit = map.get(normName(alias))
      if (hit && !isEmpty(hit.value)) return hit.value
    }
    return undefined
  }
  const mark = (...aliases: string[]) => {
    for (const alias of aliases) consumed.add(normName(alias))
  }
  const take = (...aliases: string[]) => {
    for (const alias of aliases) consumed.add(normName(alias))
    for (const alias of aliases) {
      const hit = map.get(normName(alias))
      if (hit && !isEmpty(hit.value)) return hit.value
    }
    return undefined
  }
  const rest = () => {
    const out: Array<{ key: string; value: any }> = []
    for (const [n, hit] of map) {
      if (!consumed.has(n)) out.push(hit)
    }
    return out
  }
  return { take, peek, mark, rest }
}

function labelForKey(key: string): string {
  const raw = String(key || '').trim()
  if (!raw) return ''
  if (/[а-яё]/i.test(raw)) return raw.replace(/_/g, ' ')
  const n = normName(raw)
  if (KEY_LABELS[n]) return KEY_LABELS[n]
  return raw
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/^./, c => c.toUpperCase())
}

function dateValueText(value: any): string {
  if (isEmpty(value)) return ''
  if (typeof value === 'string') {
    const t = value.trim()
    if (/^\d{4}-\d{2}-\d{2}/.test(t)) return formatDateRu(t)
    return t
  }
  return detailedText(value)
}

function objectSummary(value: AnyObj, depth = 0): string {
  if (depth > 4) return ''
  return Object.entries(value)
    .filter(([, v]) => !isEmpty(v) && v !== false)
    .map(([k, v]) => {
      const text = /date|дата/i.test(k)
        ? dateValueText(v)
        : plainText(v, depth + 1)
      return text ? `${labelForKey(k)}: ${text}` : ''
    })
    .filter(Boolean)
    .join('; ')
}

function plainText(value: any, depth = 0): string {
  if (isEmpty(value)) return ''
  if (typeof value === 'string') return value.trim()
  if (typeof value === 'number') return String(value)
  if (typeof value === 'boolean') return value ? 'Да' : ''
  if (Array.isArray(value)) {
    return value.map(item => plainText(item, depth + 1)).filter(Boolean).join(', ')
  }
  if (depth > 4) return ''
  if (isPlainObject(value)) {
    const preferred = ['label', 'name', 'title', 'value', 'text', 'description',
      'naim', 'наим', 'наименование']
    for (const key of preferred) {
      const hit = makeReader(value).peek(key)
      if (!isEmpty(hit)) {
        const text = plainText(hit, depth + 1)
        if (text) return text
      }
    }
    const code = makeReader(value).peek('code', 'kod', 'код')
    if (!isEmpty(code)) return plainText(code, depth + 1)
    return objectSummary(value, depth + 1)
  }
  return ''
}

function detailedText(value: any, depth = 0): string {
  if (isEmpty(value)) return ''
  if (!isPlainObject(value)) {
    if (Array.isArray(value)) {
      return value.map(item => detailedText(item, depth + 1)).filter(Boolean).join('; ')
    }
    return plainText(value, depth + 1)
  }
  if (depth > 3) return plainText(value, depth + 1)
  const entries = Object.entries(value).filter(([, v]) => !isEmpty(v) && v !== false)
  if (!entries.length) return ''
  const labelKeys = new Set(['label', 'name', 'title', 'value', 'text', 'description',
    'naim', 'наим', 'наименование'])
  if (entries.length === 1 && labelKeys.has(normName(entries[0][0]))) {
    return plainText(entries[0][1], depth + 1)
  }
  return entries
    .map(([k, v]) => {
      const text = /date|дата/i.test(k) && !isPlainObject(v) && !Array.isArray(v)
        ? dateValueText(v)
        : plainText(v, depth + 1)
      return text ? `${labelForKey(k)}: ${text}` : ''
    })
    .filter(Boolean)
    .join('; ')
}

function displayName(value: any): string {
  const text = plainText(value)
  return text ? normalizeDisplayName(text) : ''
}

function toTextList(value: any): string[] {
  if (isEmpty(value)) return []
  if (Array.isArray(value)) {
    const out: string[] = []
    for (const item of value) {
      if (isPlainObject(item)) {
        const text = detailedText(item)
        if (text) out.push(text)
      } else {
        const text = plainText(item)
        if (text) out.push(text)
      }
    }
    return out
  }
  if (isPlainObject(value)) {
    // Объект-обёртка с массивом или записями.
    const nested = value.items ?? value.records ?? value.values ?? value.list
    if (!isEmpty(nested)) return toTextList(nested)
    const text = detailedText(value)
    return text ? [text] : []
  }
  const text = plainText(value)
  return text ? [text] : []
}

function dedupeList(items: string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of items) {
    const t = item.trim()
    if (!t || seen.has(t)) continue
    seen.add(t)
    out.push(t)
  }
  return out
}

function textRow(
  label: string,
  value: any,
  opts: { wide?: boolean; mono?: boolean; warn?: boolean; detailed?: boolean; note?: string } = {},
): EgrulRow | null {
  if (isEmpty(value)) return null
  const text = opts.detailed ? detailedText(value) : plainText(value)
  if (!text) return null
  return {
    label,
    text,
    wide: opts.wide,
    mono: opts.mono,
    warn: opts.warn,
    note: opts.note,
  }
}

function dateRow(label: string, value: any, opts: { wide?: boolean } = {}): EgrulRow | null {
  if (isEmpty(value)) return null
  const text = dateValueText(value)
  if (!text) return null
  return { label, text, wide: opts.wide }
}

function amountRow(label: string, value: any, opts: { wide?: boolean } = {}): EgrulRow | null {
  if (isEmpty(value)) return null
  if (typeof value === 'number' || typeof value === 'string') {
    return { label, amount: value, wide: opts.wide }
  }
  return textRow(label, value, opts)
}

function rowFromKV(key: string, value: any): EgrulRow | null {
  if (isEmpty(value) || value === false) return null
  const label = labelForKey(key)
  if (!label) return null
  if (value === true) return { label, text: 'Да' }
  if (isPlainObject(value)) {
    const text = detailedText(value)
    return text ? { label, text } : null
  }
  if (Array.isArray(value)) {
    if (value.every(item => !isPlainObject(item))) {
      const list = dedupeList(value.map(item => plainText(item)).filter(Boolean))
      if (!list.length) return null
      return list.length === 1 ? { label, text: list[0] } : { label, list }
    }
    const text = detailedText(value)
    return text ? { label, text } : null
  }
  const text = /date|дата/i.test(key) ? dateValueText(value) : plainText(value)
  return text ? { label, text } : null
}

function pushRows(target: EgrulRow[], rows: Array<EgrulRow | null | undefined>): void {
  for (const row of rows) {
    if (row && (row.text || row.list?.length || row.amount !== undefined)) target.push(row)
  }
}

function recordsFrom(raw: any): AnyObj[] {
  if (isEmpty(raw)) return []
  if (Array.isArray(raw)) {
    const out: AnyObj[] = []
    for (const item of raw) {
      if (isPlainObject(item)) out.push(item)
      else if (!isEmpty(item)) out.push({ name: plainText(item) })
    }
    return out
  }
  if (isPlainObject(raw)) {
    const nested = raw.items ?? raw.records ?? raw.values ?? raw.list
    if (Array.isArray(nested)) return recordsFrom(nested)
    // Карта вида { fl: [...], ul: [...] } — разворачиваем массивы.
    const arrayValues = Object.values(raw).filter(v => Array.isArray(v))
    if (arrayValues.length && arrayValues.length === Object.values(raw).length) {
      return arrayValues.flatMap(v => recordsFrom(v))
    }
    return [raw]
  }
  return [{ name: plainText(raw) }]
}

function describeFlag(value: any): string {
  if (isEmpty(value) || value === false) return ''
  if (value === true) return 'Да'
  if (typeof value === 'string' && /^(false|0|нет|no)$/i.test(value.trim())) return ''
  if (typeof value === 'number' && value === 0) return ''
  if (isPlainObject(value)) {
    const text = detailedText(value)
    return text || 'Да'
  }
  const text = plainText(value)
  return text || ''
}

function addFlag(
  badges: EgrulBadge[],
  reader: Reader,
  label: string,
  aliases: string[],
  tone: EgrulBadge['tone'] = 'warn',
  rows?: EgrulRow[],
): void {
  const raw = reader.take(...aliases)
  const text = describeFlag(raw)
  if (!text) return
  if (text === 'Да') {
    badges.push({ label, tone })
  } else if (rows) {
    rows.push({ label, text: dateValueText(text), warn: tone === 'warn' })
  } else {
    badges.push({ label: `${label}: ${text}`, tone })
  }
}

function extraRows(reader: Reader): EgrulRow[] {
  const out: EgrulRow[] = []
  for (const { key, value } of reader.rest()) {
    if (TECHNICAL_KEYS.has(normName(key))) continue
    const row = rowFromKV(key, value)
    if (row) out.push(row)
  }
  return out
}

function codeNameText(
  codeRaw: any,
  nameRaw: any,
  dictionaries: PartyDictionaries | undefined,
  dictKey?: string,
): { code: string; name: string; text: string } {
  let code = ''
  let name = ''
  if (isPlainObject(codeRaw)) {
    const r = makeReader(codeRaw)
    const c = r.take('code', 'kod', 'код', 'кодопф', 'кодокпо', 'окато', 'октмо')
    const n = r.take('name', 'naim', 'title', 'label', 'наименование', 'наим')
    code = plainText(c)
    name = plainText(n)
  } else {
    code = plainText(codeRaw)
  }
  if (!name && !isEmpty(nameRaw)) {
    if (isPlainObject(nameRaw)) {
      const r = makeReader(nameRaw)
      const n = r.take('name', 'naim', 'title', 'label', 'наименование', 'наим')
      const c = r.take('code', 'kod', 'код')
      name = plainText(n)
      if (!code && !isEmpty(c)) code = plainText(c)
    } else {
      name = plainText(nameRaw)
    }
  }
  if (!name && code && dictKey) {
    name = dictionaryLabel(dictionaries, dictKey, code) || ''
  }
  const text = name && code && name !== code
    ? `${name} (код ${code})`
    : (name || code)
  return { code, name, text }
}

/* ===== Учредители / руководители / связанные лица ===== */

function normalizeFounder(raw: AnyObj, idx: number): EgrulCard {
  const r = makeReader(raw)
  const name = displayName(r.take(
    'name', 'fio', 'fullName', 'full_name', 'shortName', 'short_name',
    'nameFull', 'nameShort', 'НаимПолн', 'НаимСокр', 'Наименование',
  ))
  const typeRaw = r.take('type', 'founderType', 'founder_type', 'kind', 'Тип', 'ВидУчр')
  const inn = plainText(r.take('inn', 'innfl', 'innFl', 'inn_fl', 'innUl', 'inn_ul', 'ИНН', 'ИННФЛ', 'ИННЮЛ'))
  const ogrn = plainText(r.take('ogrn', 'ogrnip', 'ogrnUl', 'ОГРН', 'ОГРНИП'))
  const kpp = plainText(r.take('kpp', 'КПП'))
  const country = plainText(r.take('country', 'countryName', 'countryCode', 'Страна', 'ОКСМ', 'КодСтраны'))
  const address = plainText(r.take('address', 'addressRf', 'addressCountry', 'legalAddress', 'Адрес', 'АдресПолн'))
  const sharePercentRaw = r.take('sharePercent', 'share_percent', 'percent', 'sharePct', 'ДоляПроц', 'Процент', 'ДоляВПроцентах')
  const shareAmountRaw = r.take('shareAmount', 'share_amount', 'nominal', 'nominalValue', 'shareNominal', 'НоминСтоим', 'Номинал', 'СуммаУК')
  const shareRaw = r.take('share', 'shareText', 'shareValue', 'Доля')
  const dateRaw = r.take('date', 'dateFrom', 'shareDate', 'from', 'Дата', 'ДатаЗаписи')
  const dateToRaw = r.take('dateTo', 'to', 'until', 'periodTo', 'dateEnd')
  const periodRaw = r.take('period', 'sharePeriod', 'Период')
  const encumbrance = r.take('encumbrance', 'encumbrances', 'burden', 'pledge', 'pledges', 'Залог', 'Обременение', 'Обременения')
  const notary = r.take('notary', 'notarial', 'notaryInfo', 'Нотариат', 'НотариальноеУдостоверение')
  const connections = r.take('connections', 'relations', 'links', 'related', 'affiliations', 'Связи')

  const badges: EgrulBadge[] = []
  const typeLabel = founderTypeLabel(typeRaw)
  if (typeLabel) badges.push({ label: typeLabel, tone: 'info' })

  const rows: EgrulRow[] = []
  if (inn) rows.push({ label: 'ИНН', text: inn, mono: true })
  if (ogrn) rows.push({ label: 'ОГРН', text: ogrn, mono: true })
  if (kpp) rows.push({ label: 'КПП', text: kpp, mono: true })
  if (country) rows.push({ label: 'Страна', text: country })
  if (address) rows.push({ label: 'Адрес', text: address, wide: true })

  const sharePercent = sharePercentRaw !== undefined ? plainText(sharePercentRaw) : ''
  if (sharePercent) {
    rows.push({ label: 'Доля, %', text: /%$/.test(sharePercent) ? sharePercent : `${sharePercent}%`, mono: true })
  }
  if (!isEmpty(shareAmountRaw)) {
    const amountRowItem = amountRow('Номинальная стоимость доли', shareAmountRaw)
    if (amountRowItem) rows.push(amountRowItem)
  }
  if (!sharePercent && !isEmpty(shareRaw)) {
    const shareText = detailedText(shareRaw)
    const amountText = plainText(shareAmountRaw)
    if (shareText && shareText !== amountText) {
      const numeric = /^-?\d+([.,]\d+)?$/.test(shareText.trim())
      rows.push({
        label: 'Доля',
        text: !isEmpty(shareAmountRaw) || !numeric ? shareText : `${shareText}%`,
        mono: numeric,
      })
    }
  }
  if (!isEmpty(periodRaw)) {
    rows.push({ label: 'Период', text: detailedText(periodRaw) })
  } else if (!isEmpty(dateRaw) || !isEmpty(dateToRaw)) {
    const fromText = dateValueText(dateRaw)
    const toText = dateValueText(dateToRaw)
    if (fromText && toText) rows.push({ label: 'Период', text: `${fromText} — ${toText}` })
    else if (fromText) rows.push({ label: 'Дата', text: fromText })
    else if (toText) rows.push({ label: 'Дата', text: toText })
  }
  if (!isEmpty(encumbrance)) {
    rows.push({ label: 'Обременения / залог', text: detailedText(encumbrance), warn: true })
  }
  if (!isEmpty(notary)) {
    rows.push({ label: 'Нотариальное удостоверение', text: detailedText(notary) })
  }
  if (!isEmpty(connections)) {
    rows.push({ label: 'Связи', text: detailedText(connections) })
  }

  addFlag(badges, r, 'Недостоверность', [
    'unreliable', 'isUnreliable', 'unreliableInfo', 'invalid', 'invalidData', 'isInvalid',
    'Недостоверность', 'НедостоверныеСведения',
  ], 'warn', rows)
  addFlag(badges, r, 'Массовый учредитель', [
    'mass', 'isMass', 'massFounder', 'massFl', 'massShareholder', 'Массовый', 'Массовость',
  ], 'warn', rows)

  rows.push(...extraRows(r))
  const title = name || (inn ? `Учредитель, ИНН ${inn}` : `Учредитель ${idx + 1}`)
  return { title, badges, rows }
}

function founderTypeLabel(raw: any): string {
  if (isEmpty(raw)) return ''
  const text = plainText(raw).toUpperCase()
  if (!text) return ''
  if (/^(FL|ФЛ|ФИЗ|PHYSICAL)/.test(text) || text.includes('ФИЗИЧЕСК')) return 'Физическое лицо'
  if (/^(UL|ЮЛ|ЮР|LEGAL)/.test(text) || text.includes('ЮРИДИЧЕСК')) return 'Юридическое лицо'
  if (/^(FOREIGN|ИНОСТР|УЧРИН)/.test(text) || text.includes('ИНОСТРАН')) return 'Иностранная организация'
  if (/^(RF|РФ|SUBMO|СУБМО|ПУБЛИЧ|МУНИЦ)/.test(text) || text.includes('РОССИЙСКАЯ ФЕДЕРАЦИЯ')) return 'РФ / субъект / МО'
  if (/^(PIF|ПИФ)/.test(text) || text.includes('ПАЕВОЙ')) return 'ПИФ'
  return plainText(raw)
}

function normalizeManager(raw: AnyObj, idx: number): EgrulCard {
  const r = makeReader(raw)
  const name = displayName(r.take(
    'name', 'fio', 'fullName', 'full_name', 'fioFull', 'nameFull',
    'Наим', 'ФИО', 'ФИОПолн',
  ))
  const position = plainText(r.take(
    'position', 'post', 'role', 'roleType', 'Должность', 'НаимДолжн', 'ВидДолжн',
  ))
  const inn = plainText(r.take('inn', 'innfl', 'innFl', 'inn_fl', 'ИННФЛ', 'ИНН'))
  const since = r.take('since', 'dateFrom', 'dateStart', 'from', 'date', 'Дата', 'ДатаЗаписи')
  const until = r.take('until', 'dateTo', 'dateEnd', 'to', 'dateEnd')
  const connections = r.take('connections', 'relations', 'links', 'related', 'affiliations', 'Связи')

  const badges: EgrulBadge[] = []
  const rows: EgrulRow[] = []
  if (inn) rows.push({ label: 'ИНН', text: inn, mono: true })
  const sinceText = dateValueText(since)
  if (sinceText) rows.push({ label: 'С даты', text: sinceText })
  const untilText = dateValueText(until)
  if (untilText) rows.push({ label: 'По дату', text: untilText })
  if (!isEmpty(connections)) rows.push({ label: 'Связи', text: detailedText(connections) })

  addFlag(badges, r, 'Недостоверность', [
    'unreliable', 'isUnreliable', 'unreliableInfo', 'invalid', 'invalidData', 'isInvalid',
    'Недостоверность', 'НедостоверныеСведения',
  ], 'warn', rows)
  addFlag(badges, r, 'Массовый руководитель', [
    'mass', 'isMass', 'massDirector', 'massManager', 'massFl', 'Массовый', 'Массовость',
  ], 'warn', rows)
  addFlag(badges, r, 'Дисквалификация', [
    'disqualification', 'disqualified', 'isDisqualified', 'disqualificationDate',
    'Дисквалификация', 'Дисквалифицирован',
  ], 'warn', rows)

  rows.push(...extraRows(r))
  const title = name || (position ? position : `Руководитель ${idx + 1}`)
  const subtitle = name && position ? position : ''
  return { title, subtitle, badges, rows }
}

function normalizeLinkedCompany(raw: AnyObj, idx: number, fallbackTitle: string): EgrulCard {
  const r = makeReader(raw)
  const name = displayName(r.take(
    'name', 'fullName', 'full_name', 'shortName', 'short_name',
    'НаимЮЛПолн', 'НаимПолн', 'НаимЮЛСокр', 'НаимСокр', 'Наим', 'ФИО',
  ))
  const inn = plainText(r.take('inn', 'innfl', 'innFl', 'innUl', 'ИНН', 'ИННЮЛ'))
  const ogrn = plainText(r.take('ogrn', 'ogrnip', 'ОГРН', 'ОГРНИП'))
  const date = r.take('date', 'dateFrom', 'from', 'Дата', 'ДатаЗаписи')
  const rows: EgrulRow[] = []
  if (inn) rows.push({ label: 'ИНН', text: inn, mono: true })
  if (ogrn) rows.push({ label: 'ОГРН', text: ogrn, mono: true })
  const dateText = dateValueText(date)
  if (dateText) rows.push({ label: 'Дата', text: dateText })
  rows.push(...extraRows(r))
  return { title: name || `${fallbackTitle} ${idx + 1}`, badges: [], rows }
}

function normalizeLicense(raw: AnyObj, idx: number): EgrulCard {
  const r = makeReader(raw)
  const number = plainText(r.take(
    'number', 'num', 'licenseNumber', 'license_number', 'regNumber',
    'Номер', 'НомЛиц', 'НомерЛицензии',
  ))
  const dateStart = r.take(
    'dateStart', 'date_start', 'startDate', 'issuedAt', 'issueDate', 'dateIssue',
    'dateFrom', 'ДатаНач', 'ДатаВыдачи', 'Дата',
  )
  const dateEnd = r.take('dateEnd', 'date_end', 'endDate', 'expiresAt', 'validUntil', 'dateTo', 'ДатаОкон', 'ДатаОконч')
  const authority = r.take('authority', 'organ', 'organName', 'issuer', 'agency', 'issuerName', 'НаимОрган', 'Орган', 'НаимЛицОрган')
  const activitiesRaw = r.take('activities', 'activityTypes', 'types', 'activity', 'activitiesList', 'ВидДеятельности', 'НаимЛицВидДеят', 'ВидыДеятельности')
  const address = r.take('address', 'Адрес')
  const date = r.take('date', 'Дата')

  const rows: EgrulRow[] = []
  if (!isEmpty(authority)) rows.push({ label: 'Лицензирующий орган', text: detailedText(authority) })
  const startText = dateValueText(dateStart)
  const endText = dateValueText(dateEnd)
  const dateText = dateValueText(date)
  if (startText) rows.push({ label: 'Дата начала', text: startText })
  else if (dateText && dateText !== endText) rows.push({ label: 'Дата', text: dateText })
  if (endText) rows.push({ label: 'Действует до', text: endText })
  const activityList = dedupeList(toTextList(activitiesRaw))
  if (activityList.length === 1) rows.push({ label: 'Вид деятельности', text: activityList[0] })
  else if (activityList.length > 1) rows.push({ label: 'Виды деятельности', list: activityList })
  if (!isEmpty(address)) rows.push({ label: 'Адрес', text: detailedText(address), wide: true })
  rows.push(...extraRows(r))
  return {
    title: number ? `Лицензия № ${number}` : `Лицензия ${idx + 1}`,
    badges: [],
    rows,
  }
}

function normalizeBranch(raw: AnyObj, idx: number, defaultKind: string | null): EgrulCard {
  const r = makeReader(raw)
  const kindRaw = r.take('kind', 'type', 'Вид', 'Тип')
  const defaultLabel = defaultKind || 'Подразделение'
  const kind = plainText(kindRaw) || defaultLabel
  const name = displayName(r.take(
    'name', 'fullName', 'full_name', 'shortName', 'short_name',
    'НаимПолн', 'НаимСокр', 'Наим', 'title',
  ))
  const kpp = plainText(r.take('kpp', 'КПП'))
  const address = plainText(r.take('address', 'addressFull', 'addressRf', 'Адрес', 'АдресПолн', 'АдрМНРФ'))
  const country = plainText(r.take('country', 'countryName', 'countryCode', 'Страна', 'ОКСМ'))
  const foreignAddress = plainText(r.take(
    'foreignAddress', 'foreign_address', 'addressForeign', 'addressAbroad',
    'addressInternational', 'internationalAddress', 'foreignAddr', 'ИностранныйАдрес', 'АдресИн',
  ))
  const date = r.take('date', 'Дата', 'ДатаЗаписи')

  const rows: EgrulRow[] = []
  if (kpp) rows.push({ label: 'КПП', text: kpp, mono: true })
  if (address) rows.push({ label: 'Адрес', text: address, wide: true })
  if (country) rows.push({ label: 'Страна', text: country })
  if (foreignAddress) rows.push({ label: 'Иностранный адрес', text: foreignAddress, wide: true })
  const dateText = dateValueText(date)
  if (dateText) rows.push({ label: 'Дата', text: dateText })
  rows.push(...extraRows(r))
  return {
    title: name || `${kind} ${idx + 1}`,
    badges: kind ? [{ label: kind, tone: 'info' }] : [],
    rows,
  }
}

const OKVED_TYPE_KEYS = [
  'type', 'kind', 'infoType', 'info_type', 'recordType', 'record_type',
  'sourceType', 'source_type', 'typeCode', 'type_code',
  'вид', 'видСвед', 'вид_свед', 'тип', 'типСвед', 'тип_свед',
  'ВидСвед', 'ТипСвед', 'Тип', 'Вид',
] as const

function readOkvedType(r: Reader): OkvedInfoType {
  const raw = r.take(...OKVED_TYPE_KEYS)
  return normalizeOkvedInfoType(raw)
}

function normalizeOkvedMain(value: any, nameValue: any, dateValue: any, versionValue?: any): EgrulOkvedItem | null {
  let code = ''
  let name = ''
  let date = ''
  let version = ''
  let extra = ''
  let infoType: OkvedInfoType = 'unknown'
  if (isPlainObject(value)) {
    const r = makeReader(value)
    code = plainText(r.take('code', 'okved', 'okvedCode', 'kod', 'КодОКВЭД', 'КодОКВЭДОсн', 'Код'))
    name = plainText(r.take('name', 'text', 'title', 'okvedName', 'okvedText', 'naim', 'НаимОКВЭД', 'Наименование', 'Текст'))
    date = dateValueText(r.take('date', 'okvedDate', 'Дата', 'ДатаЗаписи', 'ДатаВып'))
    version = plainText(r.take('version', 'okvedVersion', 'Версия', 'ВерсияОКВЭД'))
    infoType = readOkvedType(r)
    const extraRowsList = extraRows(r)
    extra = extraRowsList.map(row => row.text || row.label).filter(Boolean).join('; ')
  } else {
    code = plainText(value)
  }
  if (!name) name = plainText(nameValue)
  if (!date && !isEmpty(dateValue)) date = dateValueText(dateValue)
  if (!version && !isEmpty(versionValue)) version = detailedText(versionValue)
  if (!code && !name && !date && !version && !extra) return null
  return { code, name, date, version, extra, infoType }
}

function normalizeOkvedItems(raw: any): EgrulOkvedItem[] {
  const out: EgrulOkvedItem[] = []
  for (const record of recordsFrom(raw)) {
    if (Object.keys(record).length === 1 && typeof record.name === 'string' && !record.code) {
      // Примитивная строка, обёрнутая recordsFrom.
      const text = record.name.trim()
      if (text) out.push({ code: '', name: text, date: '', version: '', extra: '', infoType: 'unknown' })
      continue
    }
    const r = makeReader(record)
    const code = plainText(r.take('code', 'okved', 'okvedCode', 'kod', 'КодОКВЭД', 'КодДопОКВЭД', 'Код'))
    const name = plainText(r.take('name', 'text', 'title', 'okvedName', 'okvedText', 'naim', 'НаимОКВЭД', 'Наименование', 'Текст'))
    const date = dateValueText(r.take('date', 'okvedDate', 'Дата', 'ДатаЗаписи', 'ДатаВып'))
    const version = plainText(r.take('version', 'okvedVersion', 'Версия', 'ВерсияОКВЭД'))
    const infoType = readOkvedType(r)
    const extraParts: string[] = []
    for (const row of extraRows(r)) {
      const val = row.text || (row.list ? row.list.join(', ') : '') || (row.amount !== undefined ? String(row.amount) : '')
      if (val) extraParts.push(`${row.label}: ${val}`)
    }
    if (code || name || date || version || extraParts.length) {
      out.push({ code, name, date, version, extra: extraParts.join('; '), infoType })
    }
  }
  const seen = new Set<string>()
  return out.filter((item) => {
    const key = item.code
      ? `${item.code.trim()}|${item.infoType || 'unknown'}`
      : `${item.name.trim().toLowerCase()}|${item.infoType || 'unknown'}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

function normalizeAuthority(raw: any, title: string): Array<{ title: string; rows: EgrulRow[] }> {
  const records = recordsFrom(raw)
  const out: Array<{ title: string; rows: EgrulRow[] }> = []
  records.forEach((record, idx) => {
    const isPrimitiveObj = Object.keys(record).length === 1 && typeof record.name === 'string'
    if (isPrimitiveObj) {
      const text = record.name.trim()
      if (text) out.push({ title, rows: [{ label: 'Орган', text }] })
      return
    }
    const r = makeReader(record)
    const code = plainText(r.take('code', 'kod', 'codeNo', 'taxCode', 'КодНО', 'Код', 'КодОрган', 'КодРегОрг'))
    const name = plainText(r.take('name', 'naim', 'title', 'organ', 'authority', 'НаимНО', 'Наименование', 'НаимОрган', 'НаимРегОрг'))
    const address = plainText(r.take('address', 'addr', 'addressFull', 'Адрес', 'АдресПолн'))
    const date = r.take('date', 'datePost', 'dateReg', 'regDate', 'sedDate', 'Дата', 'ДатаПостУч', 'ДатаРег')
    const rows: EgrulRow[] = []
    if (code) rows.push({ label: 'Код', text: code, mono: true })
    if (name) rows.push({ label: 'Наименование', text: name, wide: !code })
    if (address) rows.push({ label: 'Адрес', text: address, wide: true })
    const dateText = dateValueText(date)
    if (dateText) rows.push({ label: 'Дата', text: dateText })
    rows.push(...extraRows(r))
    if (rows.length) {
      out.push({
        title: records.length > 1 ? `${title} ${idx + 1}` : title,
        rows,
      })
    }
  })
  return out
}

function normalizeFund(raw: any, title: string): Array<{ title: string; rows: EgrulRow[] }> {
  const records = recordsFrom(raw)
  const out: Array<{ title: string; rows: EgrulRow[] }> = []
  records.forEach((record, idx) => {
    const isPrimitiveObj = Object.keys(record).length === 1 && typeof record.name === 'string'
    if (isPrimitiveObj) {
      const text = record.name.trim()
      if (text) out.push({ title, rows: [{ label: 'Регистрационные сведения', text }] })
      return
    }
    const r = makeReader(record)
    const date = r.take('date', 'dateReg', 'datePost', 'regDate', 'Дата', 'ДатаРег', 'ДатаПостУч')
    const number = plainText(r.take('number', 'num', 'regNumber', 'registrationNumber', 'Номер', 'НомРег'))
    const organ = r.take('organ', 'authority', 'name', 'organName', 'НаимОрган', 'Орган', 'Наименование')
    const rows: EgrulRow[] = []
    const dateText = dateValueText(date)
    if (dateText) rows.push({ label: 'Дата регистрации', text: dateText })
    if (number) rows.push({ label: 'Номер', text: number, mono: true })
    if (!isEmpty(organ)) rows.push({ label: 'Орган', text: detailedText(organ), wide: true })
    rows.push(...extraRows(r))
    if (rows.length) {
      out.push({
        title: records.length > 1 ? `${title} ${idx + 1}` : title,
        rows,
      })
    }
  })
  return out
}

function normalizeContacts(raw: any): { rows: EgrulRow[]; lists: Array<{ label: string; items: string[] }> } {
  if (isEmpty(raw)) return { rows: [], lists: [] }
  const phones: string[] = []
  const emails: string[] = []
  const sites: string[] = []
  const others: EgrulRow[] = []
  const collect = (record: AnyObj) => {
    const r = makeReader(record)
    const p = r.take('phones', 'phone', 'phoneNumber', 'telephone', 'Телефон', 'Телефоны', 'Номер')
    const e = r.take('emails', 'email', 'e-mail', 'emailAddress', 'ЭлектроннаяПочта', 'ЭлектронныйАдрес')
    const s = r.take('sites', 'site', 'website', 'url', 'Сайт', 'Сайты')
    const nested = r.take('records', 'items')
    phones.push(...toTextList(p))
    emails.push(...toTextList(e))
    sites.push(...toTextList(s))
    if (Array.isArray(nested)) {
      for (const item of nested) if (isPlainObject(item)) collect(item)
    }
    if (r.peek('phones', 'phone', 'emails', 'email', 'sites', 'site', 'website', 'records', 'items') === undefined) {
      const rest = extraRows(r)
      // Если запись состоит только из известных контактных ключей — rest пуст.
      others.push(...rest)
    } else {
      // Всё равно добавляем неконтактные поля записи.
      const known = makeReader(record)
      known.take('phones', 'phone', 'phoneNumber', 'telephone', 'Телефон', 'Телефоны', 'Номер')
      known.take('emails', 'email', 'e-mail', 'emailAddress', 'ЭлектроннаяПочта', 'ЭлектронныйАдрес')
      known.take('sites', 'site', 'website', 'url', 'Сайт', 'Сайты')
      known.take('records', 'items')
      others.push(...extraRows(known))
    }
  }
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (isPlainObject(item)) collect(item)
      else phones.push(...toTextList(item))
    }
  } else if (isPlainObject(raw)) {
    collect(raw)
  } else {
    const text = plainText(raw)
    if (text) others.push({ label: 'Контакты', text })
  }
  const lists: Array<{ label: string; items: string[] }> = []
  const pList = dedupeList(phones)
  const eList = dedupeList(emails)
  const sList = dedupeList(sites)
  if (pList.length) lists.push({ label: 'Телефоны', items: pList })
  if (eList.length) lists.push({ label: 'E-mail', items: eList })
  if (sList.length) lists.push({ label: 'Сайты', items: sList })
  return { rows: others, lists }
}

function normalizeHistory(raw: any): EgrulHistoryItem[] {
  const out: EgrulHistoryItem[] = []
  for (const record of recordsFrom(raw)) {
    const isPrimitive = Object.keys(record).length === 1 && typeof record.name === 'string'
    if (isPrimitive) {
      const text = record.name.trim()
      if (text) out.push({ date: '', type: '', description: text, rows: [] })
      continue
    }
    const r = makeReader(record)
    const dateRaw = r.take('date', 'dateZap', 'recordDate', 'ДатаЗап', 'Дата', 'ДатаИзм', 'ДатаЗаписи')
    const typeRaw = r.take('type', 'vid', 'kind', 'recordType', 'Вид', 'ВидЗап', 'НаимВидЗап')
    const code = plainText(r.take('code', 'spvz', 'spvzCode', 'КодСПВЗ', 'Код'))
    const grn = plainText(r.take('grn', 'ГРН'))
    const recordId = plainText(r.take('recordId', 'id', 'record_id', 'recordNumber', 'НомерЗаписи', 'ИдЗаписи', 'ИдЗап'))
    const document = plainText(r.take('document', 'doc', 'documentName', 'Документ', 'НаимДок', 'ДокументОснование'))
    const authority = plainText(r.take('authority', 'organ', 'authorityName', 'Орган', 'НаимОрган', 'РегОрган'))
    const certificate = plainText(r.take('certificate', 'svidetelstvo', 'certificateNumber', 'Свидетельство', 'НомерСвидетельства'))
    const description = plainText(r.take('description', 'text', 'content', 'Описание', 'Текст', 'Содержание'))
    const rows: EgrulRow[] = []
    if (code) rows.push({ label: 'Код', text: code, mono: true })
    if (grn) rows.push({ label: 'ГРН', text: grn, mono: true })
    if (recordId) rows.push({ label: 'Ид. записи', text: recordId, mono: true })
    if (document) rows.push({ label: 'Документ', text: document })
    if (authority) rows.push({ label: 'Орган', text: authority })
    if (certificate) rows.push({ label: 'Свидетельство', text: certificate })
    rows.push(...extraRows(r))
    const date = dateValueText(dateRaw)
    const type = detailedText(typeRaw)
    if (!date && !type && !description && !rows.length) continue
    out.push({ date, type, description, rows })
  }
  return out
}

function addressDetailRows(raw: any): EgrulRow[] {
  if (isEmpty(raw)) return []
  const partLabel = (key: string): string => {
    const n = normName(key)
    const map: Record<string, string> = {
      region: 'Регион',
      регион: 'Регион',
      district: 'Район',
      район: 'Район',
      city: 'Город',
      город: 'Город',
      locality: 'Населённый пункт',
      settlement: 'Населённый пункт',
      населпункт: 'Населённый пункт',
      street: 'Улица',
      улица: 'Улица',
      house: 'Дом',
      дом: 'Дом',
      building: 'Корпус',
      корпус: 'Корпус',
      apartment: 'Квартира',
      flat: 'Квартира',
      квартира: 'Квартира',
      кварт: 'Квартира',
      office: 'Офис',
      офис: 'Офис',
      room: 'Помещение',
      помещ: 'Помещение',
      postalcode: 'Индекс',
      index: 'Индекс',
      индекс: 'Индекс',
      kladr: 'Код КЛАДР',
      regioncode: 'Код региона',
      кодрегион: 'Код региона',
    }
    return map[n] || labelForKey(key)
  }
  const describePart = (value: any): string => {
    if (isPlainObject(value)) {
      const r = makeReader(value)
      const type = plainText(r.take('type', 'Тип', 'ТипНаим'))
      const name = plainText(r.take('name', 'naim', 'Наим', 'Наименование'))
      if (type && name) return `${type} ${name}`
      if (name) return name
      if (type) return type
      return detailedText(value)
    }
    return plainText(value)
  }
  const rows: EgrulRow[] = []
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (isPlainObject(item)) {
        const r = makeReader(item)
        const label = plainText(r.take('label', 'name', 'key', 'title', 'Наим', 'Тип')) || 'Адрес'
        const value = r.peek('value', 'text', 'name', 'title', 'Наим', 'time')
        const text = describePart(value ?? item)
        if (text) rows.push({ label, text })
      } else {
        const text = plainText(item)
        if (text) rows.push({ label: 'Адрес', text })
      }
    }
    return rows
  }
  if (!isPlainObject(raw)) {
    const text = plainText(raw)
    return text ? [{ label: 'Адрес', text }] : []
  }
  for (const [key, value] of Object.entries(raw)) {
    if (isEmpty(value)) continue
    const text = describePart(value)
    if (text) rows.push({ label: partLabel(key), text })
  }
  return rows
}

function normalizeCapital(raw: any, rows: EgrulRow[]): void {
  if (isEmpty(raw)) return
  if (isPlainObject(raw)) {
    const r = makeReader(raw)
    const amount = r.take('amount', 'sum', 'value', 'size', 'СумКап', 'Сумма', 'Размер', 'СуммаУК')
    const type = r.take('type', 'kind', 'name', 'НаимВидКап', 'ВидКап', 'Вид')
    const date = r.take('date', 'dateReg', 'Дата', 'ДатаЗаписи')
    const amountItem = amountRow('Уставный капитал', amount)
    if (amountItem) rows.push(amountItem)
    const typeRowItem = textRow('Вид уставного капитала', type)
    if (typeRowItem) rows.push(typeRowItem)
    const dateRowItem = dateRow('Дата изменения УК', date)
    if (dateRowItem) rows.push(dateRowItem)
    for (const extra of extraRows(r)) rows.push(extra)
    return
  }
  const amountItem = amountRow('Уставный капитал', raw)
  if (amountItem) rows.push(amountItem)
}

function statusToText(raw: any): string {
  if (isEmpty(raw)) return ''
  if (!isPlainObject(raw)) return detailedText(raw)
  const r = makeReader(raw)
  const label = plainText(r.take('label', 'name', 'title', 'text', 'value', 'status', 'state', 'НаимСтатус', 'Статус'))
  const code = plainText(r.take('code', 'kod', 'Код'))
  const parts: string[] = []
  if (label) parts.push(label)
  if (code && code !== label) parts.push(`код ${code}`)
  for (const row of extraRows(r)) {
    const val = row.text || (row.list ? row.list.join(', ') : '') || (row.amount !== undefined ? String(row.amount) : '')
    if (val) parts.push(`${row.label}: ${val}`)
  }
  return parts.length ? parts.join('; ') : detailedText(raw)
}

export function buildEgrulView(
  input: any,
  dictionaries?: PartyDictionaries,
  options: { individual?: boolean } = {},
): EgrulView {
  const individual = Boolean(options.individual)
  const data: AnyObj = isPlainObject(input) ? input : {}
  const reader = makeReader(data)

  /* ===== Статус и регистрация ===== */
  const statusRaw = reader.take('status', 'state', 'Статус')
  const liquidationRaw = reader.take('liquidation', 'liquidated', 'termination', 'terminationInfo', 'liquidationInfo', 'dateLiquidation', 'СвПрекрЮЛ', 'Ликвидация')
  const dateTerminationRaw = reader.take('dateTermination', 'terminationDate', 'dateTermination', 'dateLiquidated', 'ДатаПрекращения', 'ДатаПрекрЮЛ')
  const reorganizationRaw = reader.take('reorganization', 'reorganisation', 'reorg', 'reorganizations', 'СвРеорг', 'Реорганизация')
  const shortNameRaw = reader.take('shortName', 'nameShort', 'name_short', 'short_name', 'НаимСокр', 'НаимЮЛСокр')
  const fullNameRaw = reader.take('fullName', 'nameFull', 'name_full', 'full_name', 'НаимПолн', 'НаимЮЛПолн')
  const englishNameRaw = reader.take(
    'englishName', 'nameEnglish', 'english_name', 'name_english', 'nameEng', 'name_eng',
    'internationalName', 'НаимЮЛПолнИн', 'СвНаимЮЛПолнИн',
  )
  const entityTypeRaw = reader.take('entityType', 'entity_type', 'typeEntity', 'Вид', 'Тип')
  const innRaw = reader.take('inn', 'ИНН')
  const ogrnRaw = reader.take('ogrn', 'ОГРН')
  const kppRaw = reader.take('kpp', 'КПП')
  const opfLabelRaw = reader.take('opf', 'okopfName', 'okopf_name', 'opfName', 'opfLabel', 'okopf', 'ОКОПФ', 'ОПФ')
  const opfCodeRaw = reader.take('opfCode', 'opf_code', 'okopfCode', 'okopf_code', 'codeOkopf', 'codeOkopf', 'КодОПФ', 'КодОКОПФ')
  const dateRegRaw = reader.take('dateReg', 'registrationDate', 'registration_date', 'dateRegistration', 'regDate', 'date_reg', 'ДатаРег')
  const dateOgrnRaw = reader.take('dateOgrn', 'ogrnDate', 'date_ogrn', 'dateOGRN', 'ДатаОГРН')
  const regionRaw = reader.take('region', 'regionName', 'addressRegion', 'Регион')

  let opfLabel = plainText(opfLabelRaw)
  let opfCode = plainText(opfCodeRaw)
  if (opfLabel && !opfCode && /^\d{2,5}$/.test(opfLabel.trim())) {
    opfCode = opfLabel.trim()
    opfLabel = ''
  }
  if (!opfLabel && opfCode) {
    const dictLabel = dictionaryLabel(dictionaries, 'okopf', opfCode)
    if (dictLabel) opfLabel = dictLabel
  }
  const opfText = opfCode || opfLabel
    ? (opfLabel && opfCode && opfLabel !== opfCode ? `${opfLabel} (код ${opfCode})` : (opfLabel || `код ${opfCode}`))
    : ''

  const basicRows: EgrulRow[] = []
  const statusText = statusToText(statusRaw)
  if (statusText) basicRows.push({ label: 'Статус', text: statusText })
  if (!isEmpty(liquidationRaw)) {
    basicRows.push({
      label: 'Ликвидация',
      text: detailedText(liquidationRaw),
      warn: true,
    })
  }
  let terminationText = dateValueText(dateTerminationRaw)
  if (!terminationText && isPlainObject(liquidationRaw)) {
    const lr = makeReader(liquidationRaw)
    terminationText = dateValueText(lr.peek('date', 'dateTermination', 'Дата', 'ДатаПрекрЮЛ', 'ДатаПрекращения'))
  }
  if (terminationText) basicRows.push({ label: 'Дата прекращения', text: terminationText, warn: true })
  if (!isEmpty(reorganizationRaw)) {
    basicRows.push({ label: 'Реорганизация', text: detailedText(reorganizationRaw), wide: true })
  }
  const shortName = displayName(shortNameRaw)
  const fullName = displayName(fullNameRaw)
  const englishName = displayName(englishNameRaw)
  if (fullName) basicRows.push({ label: individual ? 'ФИО' : 'Наименование полное', text: fullName, wide: true })
  if (shortName) basicRows.push({ label: individual ? 'ФИО (сокращённо)' : 'Наименование сокращённое', text: shortName, wide: true })
  if (englishName) basicRows.push({ label: 'Наименование на английском', text: englishName, wide: true })
  const entityType = plainText(entityTypeRaw)
  if (entityType) basicRows.push({ label: 'Тип организации', text: entityType })
  const inn = plainText(innRaw)
  const ogrn = plainText(ogrnRaw)
  const kpp = plainText(kppRaw)
  if (inn) basicRows.push({ label: 'ИНН', text: inn, mono: true })
  if (ogrn) basicRows.push({ label: individual ? 'ОГРНИП' : 'ОГРН', text: ogrn, mono: true })
  if (kpp && !individual) basicRows.push({ label: 'КПП', text: kpp, mono: true })
  if (opfText && !individual) basicRows.push({ label: 'ОПФ', text: opfText })
  const dateRegRow = dateRow('Дата регистрации', dateRegRaw)
  if (dateRegRow) basicRows.push(dateRegRow)
  const dateOgrnRow = dateRow(individual ? 'Дата присвоения ОГРНИП' : 'Дата присвоения ОГРН', dateOgrnRaw)
  if (dateOgrnRow) basicRows.push(dateOgrnRow)
  const region = plainText(regionRaw)
  if (region) basicRows.push({ label: 'Регион', text: region })

  /* ===== Адрес ===== */
  const addressRaw = reader.take('address', 'addressFull', 'address_full', 'Адрес', 'АдресПолн', 'location')
  const addressDetailsRaw = reader.take('addressDetails', 'address_details', 'addressParts', 'addressComponents', 'ДеталиАдреса')
  const addressRegionCodeRaw = reader.take('addressRegionCode', 'address_region_code', 'regionCode', 'region_code', 'КодРегион')
  const addressDateRaw = reader.take('addressDate', 'address_date', 'ДатаАдреса')
  const addressIndexRaw = reader.take('addressIndex', 'address_index', 'postalCode', 'postal_code', 'index', 'Индекс')
  const addressKladrRaw = reader.take('addressKladrCode', 'address_kladr_code', 'kladrCode', 'kladr_code', 'kladr', 'КодАдрКладр')
  const addressInvalidRaw = reader.take(
    'addressInvalid', 'address_invalid', 'invalidAddress', 'addressUnreliable',
    'address_unreliable', 'unreliableAddress', 'unreliable_address', 'massAddress',
    'mass_address', 'addressNotReliable', 'НедостоверностьАдреса',
  )

  const addressRows: EgrulRow[] = []
  const addressText = plainText(addressRaw)
  if (addressText) addressRows.push({ label: 'Адрес', text: addressText, wide: true })
  for (const row of addressDetailRows(addressDetailsRaw)) addressRows.push(row)
  const addressRegionCode = plainText(addressRegionCodeRaw)
  if (addressRegionCode) addressRows.push({ label: 'Код региона', text: addressRegionCode, mono: true })
  const addressIndex = plainText(addressIndexRaw)
  if (addressIndex) addressRows.push({ label: 'Индекс', text: addressIndex, mono: true })
  const addressDateRow = dateRow('Дата адреса', addressDateRaw)
  if (addressDateRow) addressRows.push(addressDateRow)
  const addressKladr = plainText(addressKladrRaw)
  if (addressKladr) addressRows.push({ label: 'Код КЛАДР', text: addressKladr, mono: true })
  const addressInvalidText = describeFlag(addressInvalidRaw)
  if (addressInvalidText) {
    addressRows.push({
      label: 'Недостоверность адреса',
      text: addressInvalidText === 'Да' ? 'Да' : addressInvalidText,
      warn: true,
      wide: true,
    })
  }

  /* ===== УК и корпоративные сведения ===== */
  const capitalRaw = reader.take('charterCapital', 'charter_capital', 'capital', 'ustavCapital', 'authorizedCapital', 'СвУстКап', 'УстКап')
  const charterTypeRaw = reader.take('charterType', 'charter_type', 'ustavType', 'typeCharter', 'СвТипУстав', 'ТипУстав')
  const corporateAgreementRaw = reader.take('corporateAgreement', 'corporate_agreement', 'korpDogovor', 'corpContract', 'СвКорпДог', 'КорпоративныйДоговор')
  const powersRaw = reader.take('powers', 'polnomochia', 'СвПолном', 'Полномочия')
  const managingOrgRaw = reader.take('managingOrganization', 'managing_organization', 'managerOrg', 'upravOrg', 'СвУпрОрг', 'УправляющаяОрганизация')
  const holderRaw = reader.take(
    'shareholderRegistryHolder', 'holderRegistry', 'registryHolder', 'shareholderRegistry',
    'holder_registry', 'shareholder_registry_holder', 'СвДержРеестрАО', 'ДержательРеестра',
  )
  const llcSharesRaw = reader.take('llcShares', 'llc_shares', 'shares', 'shareCapitalDistribution', 'СвДоляООО', 'ДолиООО')

  const corporateRows: EgrulRow[] = []
  const charterTypeRow = textRow('Тип устава', charterTypeRaw, { detailed: true })
  if (charterTypeRow) corporateRows.push(charterTypeRow)
  normalizeCapital(capitalRaw, corporateRows)
  const corporateAgreementRow = textRow('Корпоративный договор', corporateAgreementRaw, { detailed: true, wide: true })
  if (corporateAgreementRow) corporateRows.push(corporateAgreementRow)
  const powersRow = textRow('Полномочия', powersRaw, { detailed: true, wide: true })
  if (powersRow) corporateRows.push(powersRow)
  const managingOrgRow = textRow('Управляющая организация', managingOrgRaw, { detailed: true, wide: true })
  if (managingOrgRow) corporateRows.push(managingOrgRow)
  const holderRow = textRow('Держатель реестра акционеров', holderRaw, { detailed: true, wide: true })
  if (holderRow) corporateRows.push(holderRow)
  const llcSharesRow = textRow('Доли ООО', llcSharesRaw, { detailed: true, wide: true })
  if (llcSharesRow) corporateRows.push(llcSharesRow)

  /* ===== Коды статистики ===== */
  const statsNodeRaw = reader.take('statsCodes', 'statCodes', 'statisticalCodes', 'kodyStatistiki', 'КодыСтатистики')
  const statsReader = isPlainObject(statsNodeRaw) ? makeReader(statsNodeRaw) : null
  const statRows: EgrulRow[] = []

  const takeStat = (aliases: string[]): any => {
    const primary = reader.take(...aliases)
    if (!isEmpty(primary)) return primary
    if (statsReader) return statsReader.take(...aliases)
    return undefined
  }

  const okpoCode = takeStat(['okpo', 'okpoCode', 'okpo_code', 'codeOkpo'])
  const okpoName = takeStat(['okpoName', 'okpo_name', 'nameOkpo'])
  const okpo = codeNameText(okpoCode, okpoName, undefined)
  if (okpo.text) statRows.push({ label: 'ОКПО', text: okpo.text, mono: !okpo.name })

  const okatoCode = takeStat(['okato', 'okatoCode', 'okato_code', 'codeOkato'])
  const okatoName = takeStat(['okatoName', 'okato_name', 'nameOkato'])
  const okato = codeNameText(okatoCode, okatoName, dictionaries, 'okato')
  if (okato.text) statRows.push({ label: 'ОКАТО', text: okato.text, mono: !okato.name })

  const oktmoCode = takeStat(['oktmo', 'oktmoCode', 'oktmo_code', 'codeOktmo'])
  const oktmoName = takeStat(['oktmoName', 'oktmo_name', 'nameOktmo'])
  const oktmo = codeNameText(oktmoCode, oktmoName, dictionaries, 'oktmo')
  if (oktmo.text) statRows.push({ label: 'ОКТМО', text: oktmo.text, mono: !oktmo.name })

  const okfsCode = takeStat(['okfs', 'okfsCode', 'okfs_code', 'codeOkfs'])
  const okfsName = takeStat(['okfsName', 'okfs_name', 'nameOkfs'])
  const okfs = codeNameText(okfsCode, okfsName, dictionaries, 'okfs')
  if (okfs.text) statRows.push({ label: 'ОКФС', text: okfs.text, mono: !okfs.name })

  const okoguCode = takeStat(['okogu', 'okoguCode', 'okogu_code', 'codeOkogu'])
  const okoguName = takeStat(['okoguName', 'okogu_name', 'nameOkogu'])
  const okogu = codeNameText(okoguCode, okoguName, dictionaries, 'okogu')
  if (okogu.text) statRows.push({ label: 'ОКОГУ', text: okogu.text, mono: !okogu.name })

  const okopf = codeNameText(opfCode || opfLabel, opfLabel, dictionaries, 'okopf')
  if (okopf.text) statRows.push({ label: 'ОКОПФ', text: okopf.text, mono: !okopf.name })

  /* ===== ОКВЭД ===== */
  const okvedRaw = reader.take('okved', 'mainOkved', 'main_okved', 'okvedMain', 'okvedCode', 'okved_code', 'КодОКВЭДОсн')
  const okvedNameRaw = reader.take('okvedName', 'okvedText', 'okved_name', 'okved_text', 'okvedTitle', 'mainOkvedName', 'НаимОКВЭД')
  const okvedDateRaw = reader.take('okvedDate', 'okved_date', 'mainOkvedDate', 'ДатаОКВЭД')
  const okvedVersionRaw = reader.take('okvedVersion', 'okved_version', 'mainOkvedVersion', 'ВерсияОКВЭД')
  const okvedMain = normalizeOkvedMain(okvedRaw, okvedNameRaw, okvedDateRaw, okvedVersionRaw)
  const additionalOkvedRaw = reader.take(
    'additionalOkved', 'additional_okved', 'okvedAdditional', 'okved_additional',
    'additionalOkveds', 'okveds', 'extraOkved', 'ДопОКВЭД', 'СвОКВЭДДоп',
  )
  const additionalOkved = normalizeOkvedItems(additionalOkvedRaw)

  /* ===== Налоговые органы ===== */
  const authorities: Array<{ title: string; rows: EgrulRow[] }> = []
  const regAuthorityRaw = reader.take(
    'registrationAuthority', 'regAuthority', 'registration_authority', 'reg_authority',
    'regOrgan', 'registrationOrgan', 'СвРегОрг', 'РегистрирующийОрган',
  )
  const taxAuthorityRaw = reader.take(
    'currentTaxAuthority', 'taxAuthority', 'current_tax_authority', 'tax_authority',
    'taxOrgan', 'СвУчетНО', 'НалоговыйОрган',
  )
  if (!isEmpty(regAuthorityRaw)) {
    authorities.push(...normalizeAuthority(regAuthorityRaw, 'Регистрирующий орган'))
  }
  if (!isEmpty(taxAuthorityRaw)) {
    authorities.push(...normalizeAuthority(taxAuthorityRaw, 'Налоговый орган'))
  }

  /* ===== ПФР / ФСС ===== */
  const regFunds: Array<{ title: string; rows: EgrulRow[] }> = []
  const pfrRaw = reader.take('pfrRegistration', 'pfr_registration', 'pfr', 'regPfr', 'reg_pfr', 'pfrReg', 'СвРегПФ', 'РегПФР', 'ПФР')
  const fssRaw = reader.take('fssRegistration', 'fss_registration', 'fss', 'regFss', 'reg_fss', 'fssReg', 'СвРегФСС', 'РегФСС', 'ФСС')
  if (!isEmpty(pfrRaw)) regFunds.push(...normalizeFund(pfrRaw, 'Регистрация в ПФР'))
  if (!isEmpty(fssRaw)) regFunds.push(...normalizeFund(fssRaw, 'Регистрация в ФСС'))

  /* ===== Руководители ===== */
  const managersRaw = reader.take('managers', 'allManagers', 'directors', 'officials', 'СведДолжнФЛ', 'ДолжностныеЛица')
  const managerSingleRaw = reader.take('manager', 'head', 'director', 'Руководитель')
  const managerRecords = recordsFrom(!isEmpty(managersRaw) ? managersRaw : managerSingleRaw)
  const managers = managerRecords.map((item, idx) => normalizeManager(item, idx))

  /* ===== Учредители ===== */
  const foundersRaw = reader.take('founders', 'foundersList', 'participants', 'owners', 'shareholders', 'СвУчредит', 'Учредители')
  const founders = recordsFrom(foundersRaw).map((item, idx) => normalizeFounder(item, idx))

  /* ===== Лицензии ===== */
  const licensesRaw = reader.take('licenses', 'licence', 'licenseList', 'СвЛицензия', 'Лицензии')
  const licenses = recordsFrom(licensesRaw).map((item, idx) => normalizeLicense(item, idx))

  /* ===== Филиалы / представительства ===== */
  const branchesRaw = reader.take('branches', 'branch', 'filials', 'СвФилиалы', 'Филиалы')
  const representativesRaw = reader.take('representatives', 'representative', 'representativeOffices', 'СвПредставительства', 'Представительства')
  const branchCards: EgrulCard[] = []
  recordsFrom(branchesRaw).forEach((item, idx) => {
    branchCards.push(normalizeBranch(item, idx, 'Филиал'))
  })
  recordsFrom(representativesRaw).forEach((item, idx) => {
    branchCards.push(normalizeBranch(item, idx, 'Представительство'))
  })

  /* ===== Правопредшественники / правопреемники ===== */
  const predecessorsRaw = reader.take('predecessors', 'predecessor', 'СвПредш', 'Правопредшественники')
  const successorsRaw = reader.take('successors', 'successor', 'СвПреем', 'Правопреемники')
  const predecessors = recordsFrom(predecessorsRaw).map((item, idx) => normalizeLinkedCompany(item, idx, 'Правопредшественник'))
  const successors = recordsFrom(successorsRaw).map((item, idx) => normalizeLinkedCompany(item, idx, 'Правопреемник'))

  /* ===== Контакты ===== */
  const contactsRaw = reader.take('contacts', 'contact', 'СвКонтакт', 'Контакты')
  const topPhonesRaw = reader.take('phones', 'phone')
  const topEmailsRaw = reader.take('emails', 'email')
  const topSitesRaw = reader.take('sites', 'site', 'website')
  let contacts = normalizeContacts(contactsRaw)
  if (!isEmpty(topPhonesRaw) || !isEmpty(topEmailsRaw) || !isEmpty(topSitesRaw)) {
    const extraContacts = normalizeContacts({
      phones: topPhonesRaw,
      emails: topEmailsRaw,
      sites: topSitesRaw,
    })
    contacts = {
      rows: [...contacts.rows, ...extraContacts.rows],
      lists: [...contacts.lists, ...extraContacts.lists],
    }
  }

  /* ===== История ЕГРЮЛ ===== */
  const historyRaw = reader.take('history', 'egrulHistory', 'egrul_history', 'historyRecords', 'СвЗапЕГРЮЛ', 'История')
  const history = normalizeHistory(historyRaw)

  /* Старые name_history/address_history/manager_history читаются компонентом
     напрямую, но помечаем их как известные, чтобы не дублировать в «Прочих». */
  reader.mark('nameHistory', 'name_history', 'nameChanges')
  reader.mark('addressHistory', 'address_history', 'addressChanges')
  reader.mark('managerHistory', 'manager_history', 'managerChanges')

  /* ===== Прочие сведения ===== */
  const extraRowsList = extraRows(reader)

  const outCorporateRows = individual ? [] : corporateRows
  const outStatRows = individual ? statRows.filter(row => row.label !== 'ОКОПФ') : statRows
  const outManagers = individual ? [] : managers
  const outFounders = individual ? [] : founders
  const hasAny = [
    basicRows,
    addressRows,
    outCorporateRows,
    outStatRows,
    additionalOkved,
    authorities,
    regFunds,
    outManagers,
    outFounders,
    licenses,
    branchCards,
    predecessors,
    successors,
    contacts.rows,
    contacts.lists,
    history,
    extraRowsList,
  ].some(list => list.length > 0) || !!okvedMain

  return {
    basicRows,
    addressRows,
    corporateRows: outCorporateRows,
    statRows: outStatRows,
    okvedMain,
    additionalOkved,
    authorities,
    regFunds,
    managers: outManagers,
    founders: outFounders,
    licenses,
    branches: branchCards,
    predecessors,
    successors,
    contactsRows: contacts.rows,
    contactsLists: contacts.lists,
    history,
    extraRows: extraRowsList,
    hasAny,
  }
}
