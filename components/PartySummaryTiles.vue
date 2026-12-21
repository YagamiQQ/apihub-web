<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  type PartyCheck,
  type PartyDictionaries,
  type PartyMaskedField,
  type PartySection,
  type SectionState,
  MSP_CATEGORY_LABELS,
  courtRoleLabel,
  dictionaryLabel,
  formatDateRu,
  formatDateTimeRu,
  formatNumberRu,
  formatRubString,
  getMaskedFields,
  getPublicFields,
  getSection,
  latestFinanceYear,
  normalizeDisplayName,
  riskSeverityLabel,
  riskSeverityTone,
  sectionState,
  sourceLabel,
  taxModeLabel,
} from '~/utils/party-report'
import { buildOkvedView } from '~/utils/okved'
import { extractContacts } from '~/utils/contacts'

const props = defineProps<{
  report: PartyCheck
  dictionaries?: PartyDictionaries
}>()

const emit = defineEmits<{
  (e: 'open-tab', id: string): void
}>()

const { openPaywall } = usePaywallModal()

function showTab(id: string) {
  emit('open-tab', id)
}

const isIndividual = computed(() => props.report.identity?.type === 'INDIVIDUAL')

function sec(key: string): PartySection | null {
  return getSection(props.report, key)
}

function stateOf(key: string, section: PartySection | null = sec(key)): SectionState {
  return sectionState(key, section)
}

function maskedOf(key: string, section: PartySection | null = sec(key)): PartyMaskedField[] {
  return getMaskedFields(section)
}

function publicOf(key: string, section: PartySection | null = sec(key)): PartyMaskedField[] {
  return getPublicFields(section)
}

function pickMasks(key: string, preferred: string[], limit = 4, section: PartySection | null = sec(key)): PartyMaskedField[] {
  const list = maskedOf(key, section)
  if (!list.length) return []
  const chosen: PartyMaskedField[] = []
  for (const pref of preferred) {
    const hit = list.find(f => f.key === pref)
    if (hit && !chosen.includes(hit)) chosen.push(hit)
  }
  for (const f of list) {
    if (chosen.length >= limit) break
    if (!chosen.includes(f)) chosen.push(f)
  }
  return chosen.slice(0, limit)
}

function openFreeMask(title: string, preview?: string | null) {
  openPaywall({
    title,
    context: 'Полная версия',
    preview: preview || 'Доступно в полной версии. Нажмите, чтобы подключить.',
  })
}

function openMask(field: PartyMaskedField, title: string, preview?: string | null) {
  openPaywall({
    title: field.label,
    context: title || undefined,
    preview: field.missing ? (field.hint || undefined) : (field.hint || preview || undefined),
    missing: field.missing === true,
  })
}

function groupStateOf(entries: Array<{ key: string; section: PartySection | null }>): SectionState {
  if (!entries.length) return 'no-data'
  const states = entries.map(e => sectionState(e.key, e.section))
  if (states.includes('has-data')) return 'has-data'
  if (states.includes('pro')) return 'pro'
  if (states.includes('unavailable')) return 'unavailable'
  return 'no-data'
}

function finite(value: unknown): number | null {
  if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return null
  const n = typeof value === 'number' ? value : Number(String(value).replace(/\s/g, '').replace(',', '.'))
  return Number.isFinite(n) ? n : null
}

function plural(n: number, one: string, few: string, many: string): string {
  const mod10 = Math.abs(n) % 10
  const mod100 = Math.abs(n) % 100
  if (mod10 === 1 && mod100 !== 11) return one
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few
  return many
}

function moneyParts(value: unknown): { num: string; unit: string } {
  const n = finite(value)
  if (n === null) return { num: '—', unit: '' }
  const abs = Math.abs(n)
  const sign = n < 0 ? '−' : ''
  if (abs >= 1_000_000_000) {
    return { num: `${sign}${(abs / 1_000_000_000).toFixed(1).replace('.', ',').replace(',0', '')}`, unit: 'млрд ₽' }
  }
  if (abs >= 1_000_000) {
    return { num: `${sign}${(abs / 1_000_000).toFixed(1).replace('.', ',').replace(',0', '')}`, unit: 'млн ₽' }
  }
  if (abs >= 1_000) {
    return { num: `${sign}${(abs / 1_000).toFixed(1).replace('.', ',').replace(',0', '')}`, unit: 'тыс. ₽' }
  }
  return { num: `${sign}${new Intl.NumberFormat('ru-RU').format(abs)}`, unit: '₽' }
}

function moneyText(value: unknown): string {
  const p = moneyParts(value)
  return p.unit ? `${p.num} ${p.unit}` : p.num
}

function formatInlineDates(text: string): string {
  return String(text || '').replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, '$3.$2.$1')
}

function formatDateAny(raw: unknown): string {
  if (!raw) return ''
  const value = String(raw)
  if (/^\d{2}\.\d{2}\.\d{4}$/.test(value)) return value
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return formatDateRu(value)
}

function lowercaseFirst(text: string): string {
  return text ? text.charAt(0).toLowerCase() + text.slice(1) : text
}

/* ===== Компания: шапка-плитка (реквизиты ЕГРЮЛ) ===== */

const egrulSec = computed(() => sec('egrul'))
const egrulState = computed(() => stateOf('egrul', egrulSec.value))
/** Бесплатный/не-PRO просмотр: egrul-секция закрыта, значит чувствительные free-поля маскируем как Rusprofile. */
const freeView = computed(() => egrulState.value === 'pro')
const egrulData = computed<Record<string, any>>(() => {
  const s = egrulSec.value
  return s && !s.locked && s.available !== false && s.data && typeof s.data === 'object' ? s.data : {}
})
const egrulPub = computed<Record<string, string>>(() => {
  const map: Record<string, string> = {}
  for (const f of publicOf('egrul', egrulSec.value)) map[f.key] = String(f.value ?? '')
  return map
})
const egrulMasks = computed(() => maskedOf('egrul', egrulSec.value))

const linksData = computed<Record<string, any>>(() => {
  const s = sec('links') || sec('graph')
  return s && !s.locked && s.available !== false && s.data && typeof s.data === 'object' ? s.data : {}
})

const linkPeople = computed(() => {
  const nodes = Array.isArray(linksData.value.nodes) ? linksData.value.nodes : []
  const edges = Array.isArray(linksData.value.edges) ? linksData.value.edges : []
  const byId = new Map<string, Record<string, any>>()
  for (const node of nodes) {
    if (node && node.id) byId.set(String(node.id), node)
  }
  const founders: Array<{ name: string; inn: string; share: string; amount: string }> = []
  const managers: Array<{ name: string; inn: string; position: string; since: string }> = []
  for (const edge of edges) {
    const type = String(edge.type || edge.edgeType || '').toUpperCase()
    if (!type.includes('FOUNDER') && !type.includes('MANAGER')) continue
    const evidence = (edge.evidence && typeof edge.evidence === 'object') ? edge.evidence : {}
    const companyInn = String(evidence.companyInn || '')
    if (companyInn && companyInn !== String(props.report.inn || '')) continue
    const person = byId.get(String(edge.from ?? edge.fromKey ?? '')) || byId.get(String(edge.to ?? edge.toKey ?? '')) || {}
    const name = normalizeDisplayName(String(person.name || person.shortName || evidence.name || ''))
    if (!name) continue
    const inn = String(person.innfl || person.inn || evidence.innfl || '—')
    if (type.includes('FOUNDER')) {
      const shareRaw = evidence.share ?? evidence.sharePercent ?? evidence.share_percent
      const amountRaw = evidence.shareAmount ?? evidence.share_amount
      const share = shareRaw !== undefined && shareRaw !== null && String(shareRaw) !== ''
        ? `${String(shareRaw).replace('.', ',')}%`
        : '—'
      const amount = amountRaw !== undefined && amountRaw !== null && String(amountRaw) !== '' && Number.isFinite(Number(amountRaw))
        ? `${new Intl.NumberFormat('ru-RU').format(Number(amountRaw))} ₽`
        : '—'
      if (!founders.some(f => f.name === name)) founders.push({ name, inn, share, amount })
    } else if (!managers.some(m => m.name === name)) {
      managers.push({
        name,
        inn,
        position: String(evidence.role || evidence.roleType || 'Руководитель'),
        since: String(edge.validFrom || evidence.date || ''),
      })
    }
  }
  return { founders, managers }
})

const hcSec = computed(() => sec('headcount'))
const hcState = computed(() => stateOf('headcount', hcSec.value))
const hcData = computed<Record<string, any>>(() => {
  const s = hcSec.value
  return s && !s.locked && s.available !== false && s.data && typeof s.data === 'object' ? s.data : {}
})
const hcMasks = computed(() => maskedOf('headcount', hcSec.value))
const hcCountMask = computed(() => hcState.value === 'pro' ? (hcMasks.value.find(f => f.key === 'count') || null) : null)
const hcSalaryMask = computed(() => hcState.value === 'pro' ? (hcMasks.value.find(f => f.key === 'avg_salary') || null) : null)

const taxesSec = computed(() => sec('taxes'))
const taxesState = computed(() => stateOf('taxes', taxesSec.value))

const debtSec = computed(() => sec('debt'))

const company = computed(() => {
  const ed = egrulData.value
  const pub = egrulPub.value
  const id = props.report.identity

  let manager: { position: string; name: string; inn?: string; since?: string } | null = null
  const rawManager = ed.manager
  if (rawManager && typeof rawManager === 'object') {
    const name = normalizeDisplayName(rawManager.name || rawManager.fio || '')
    if (name) {
      manager = {
        position: String(rawManager.position || rawManager.role || 'Руководитель'),
        name,
        inn: rawManager.inn || rawManager.innfl ? String(rawManager.inn || rawManager.innfl) : undefined,
        since: rawManager.since || rawManager.date ? String(rawManager.since || rawManager.date) : undefined,
      }
    }
  }
  if (!manager && linkPeople.value.managers.length) {
    const m = linkPeople.value.managers[0]
    manager = {
      position: m.position || 'Руководитель',
      name: m.name,
      inn: m.inn && m.inn !== '—' ? m.inn : undefined,
      since: m.since || undefined,
    }
  }
  if (!manager && pub.manager) {
    const value = pub.manager
    const idx = value.indexOf(':')
    if (idx > 0) manager = { position: value.slice(0, idx).trim(), name: value.slice(idx + 1).trim() }
    else manager = { position: 'Руководитель', name: value.trim() }
  }
  if (!manager && Array.isArray(ed.managers)) {
    const first = ed.managers.find((item: any) => item && (item.name || item.fio))
    if (first) {
      const name = normalizeDisplayName(first.name || first.fio || '')
      if (name) {
        manager = {
          position: String(first.position || first.role || 'Руководитель'),
          name,
          inn: first.inn || first.innfl ? String(first.inn || first.innfl) : undefined,
          since: first.since || first.date ? String(first.since || first.date) : undefined,
        }
      }
    }
  }

  const ogrn = String(ed.ogrn || id.ogrn || props.report.ogrn || pub.ogrn || '')
  const regDate = formatDateAny(ed.registration_date || ed.dateReg || ed.date_reg || pub.registration_date || '')
  const ogrnDate = formatDateAny(ed.ogrn_date || ed.dateOgrn || ed.date_ogrn || pub.ogrn_date || '')
  const inn = String(ed.inn || id.inn || props.report.inn || '')
  const kpp = String(ed.kpp || id.kpp || '')
  const innKpp = isIndividual.value
    ? inn
    : (pub.inn_kpp || (inn && kpp ? `${inn} / ${kpp}` : (inn || kpp)))

  let rawCapital: any = ed.capital ?? ed.charterCapital
  if (rawCapital && typeof rawCapital === 'object') {
    rawCapital = rawCapital.amount ?? rawCapital.value ?? rawCapital.sum ?? rawCapital.size ?? null
  }
  let capital = ''
  if (rawCapital !== null && rawCapital !== undefined && rawCapital !== '') {
    capital = typeof rawCapital === 'number' || /^\d+$/.test(String(rawCapital))
      ? formatRubString(rawCapital)
      : String(rawCapital)
  } else {
    capital = pub.capital || ''
  }
  if (isIndividual.value) capital = ''

  const personName = String(id.name?.full_with_opf || id.name?.short_with_opf || '')
  const address = String(ed.address || id.address || pub.address || '')

  const okvedView = buildOkvedView(ed, props.report.identity, pub)
  let okvedCode = String(okvedView.main?.code || ed.okved || id.okved || '')
  let okvedName = String(okvedView.main?.name || ed.okved_name || ed.okvedText || id.okved_name || '')
  const pubOkved = pub.okved || ''
  if (!okvedCode && !okvedName && pubOkved) {
    const m = pubOkved.match(/^(\d+(?:\.\d+)*)\s*[—–-]\s*(.+)$/)
    if (m) {
      okvedCode = m[1]
      okvedName = m[2]
    } else {
      okvedName = pubOkved
    }
  }
  const activitiesCount = (okvedCode || okvedName ? 1 : 0) + okvedView.counts.additional
  const activitiesTypes = okvedView.counts

  const taxAuthority = formatInlineDates(String(ed.tax_authority || ed.taxAuthority || ed.taxOffice || pub.tax_authority || ''))

  let taxMode = ''
  const tSec = taxesSec.value
  if (tSec && !tSec.locked && tSec.available !== false && tSec.data) {
    const modes = tSec.data.tax_modes
    if (Array.isArray(modes) && modes.length) taxMode = modes.map((m: any) => taxModeLabel(String(m))).join(', ')
  }
  if (!taxMode) taxMode = pub.tax_mode || ''
  let taxModeMask = ''
  if (freeView.value && taxMode) {
    taxModeMask = '░░░░░░░░░░'
    taxMode = ''
  }

  let msp = ''
  const mspSec = sec('msp')
  if (mspSec && !mspSec.locked && mspSec.available !== false && mspSec.data) {
    const d = mspSec.data as Record<string, any>
    const included = d.included ?? d.is_msp ?? props.report.identity?.is_msp
    if (included === false) {
      msp = 'Не входит в реестр МСП'
    } else if (included === true) {
      const catRaw = d.category || id.msp_category
      const cat = catRaw ? (MSP_CATEGORY_LABELS[String(catRaw)] || String(catRaw)) : ''
      const datePart = d.included_date ? ` (с ${formatDateRu(d.included_date)})` : ''
      msp = `${cat ? `Включён: ${lowercaseFirst(cat)}` : 'В реестре МСП'}${datePart}`
    }
  }
  if (!msp) msp = pub.msp || (id.is_msp ? 'В реестре МСП' : '')

  let headcountText = ''
  let headcountMask = ''
  if (hcState.value === 'has-data') {
    const count = finite(hcData.value.count)
    if (count !== null) {
      if (freeView.value) headcountMask = '░░░ сотрудников в ░░░░'
      else headcountText = `${formatNumberRu(count)}${hcData.value.year ? ` в ${hcData.value.year} году` : ''}`
    }
  }
  if (!headcountText && !headcountMask && !freeView.value) headcountText = pub.headcount || ''

  let salaryText = ''
  let salaryMask = ''
  if (hcState.value === 'has-data') {
    const salary = finite(hcData.value.avg_salary)
    if (salary !== null) {
      if (freeView.value) salaryMask = '░░░░░░░ руб в ░░░░ году'
      else salaryText = `${formatRubString(salary)}${hcData.value.year ? ` в ${hcData.value.year} году` : ''}`
    }
  }

  const statCodes: string[] = []
  const statCodeLine = (label: string, dict: string, value: unknown, row: Record<string,any>): string => {
    const code = String(value)
    const decoded = dict === 'okpo' ? '' : row[`${dict}Name`] || row[`${dict}_name`] || dictionaryLabel(props.dictionaries, dict, code)
    return decoded ? `${label} ${decoded} (код ${code})` : `${label} ${code}`
  }
  const rosSec = sec('rosstat')
  if (rosSec && !rosSec.locked && rosSec.available !== false && rosSec.data && typeof rosSec.data === 'object') {
    const d = (rosSec.data.resolved || rosSec.data) as Record<string, any>
    const pairs: Array<[string, string]> = [
      ['okpo', 'ОКПО'], ['okato', 'ОКАТО'], ['oktmo', 'ОКТМО'], ['okfs', 'ОКФС'], ['okogu', 'ОКОГУ'], ['okopf', 'ОКОПФ'],
    ]
    for (const [k, label] of pairs) {
      if (k === 'okopf' && isIndividual.value) continue
      if (d[k] !== null && d[k] !== undefined && d[k] !== '') statCodes.push(statCodeLine(label, k, d[k], d))
    }
  }
  if (!statCodes.length && pub.stat_codes) {
    for (const part of pub.stat_codes.split('·')) {
      if (part.trim()) statCodes.push(part.trim())
    }
  }
  if (!statCodes.length) {
    const pairs: Array<[string, string]> = [
      ['okpo', 'ОКПО'], ['okato', 'ОКАТО'], ['oktmo', 'ОКТМО'], ['okfs', 'ОКФС'], ['okogu', 'ОКОГУ'], ['okopf', 'ОКОПФ'],
    ]
    for (const [k, label] of pairs) {
      if (k === 'okopf' && isIndividual.value) continue
      const code = ed[k] ?? ed[`${k}Code`]
      if (code != null && code !== '') statCodes.push(statCodeLine(label, k, code, ed))
      else if (pub[k]) statCodes.push(`${label} ${pub[k]}`)
    }
  }

  if (manager) {
    manager = {
      ...manager,
      name: formatInlineDates(manager.name),
      position: formatInlineDates(manager.position),
      ...(manager.since ? { since: formatInlineDates(manager.since) } : {}),
    }
  }
  if (isIndividual.value) manager = null

  return {
    ogrn, regDate, ogrnDate, innKpp, capital, personName, address, okvedCode, okvedName, activitiesCount,
    activitiesTypes,
    taxAuthority, taxMode, taxModeMask, msp, manager, headcountText, headcountMask,
    salaryText, salaryMask, statCodes,
  }
})

/* ===== Контакты (открытые/маски) ===== */

interface ContactItem {
  label: string
  value: string
  href?: string
  mask?: PartyMaskedField
}

const contactsSec = computed(() => sec('contacts'))
const contactsState = computed<SectionState>(() => stateOf('contacts', contactsSec.value))
const contactsMasks = computed(() => {
  const own = pickMasks('contacts', ['phone', 'email', 'website', 'site', 'address'], 4, contactsSec.value)
  if (own.length) return own
  return egrulMasks.value.filter(mf => ['phone', 'email', 'website', 'site'].includes(String(mf.key || '').toLowerCase()))
})
const contactsPublic = computed(() => publicOf('contacts', contactsSec.value).slice(0, 4))
const showContactsTile = computed(() => Boolean(contactsSec.value))
const contacts = computed<ContactItem[]>(() => {
  const out: ContactItem[] = []
  const push = (item: ContactItem) => {
    if (!item.value) return
    if (out.some(existing => existing.label === item.label && existing.value === item.value)) return
    out.push(item)
  }
  const c = egrulData.value.contacts
  if (c && typeof c === 'object') {
    for (const entry of extractContacts(c).slice(0, 6)) {
      push({ label: entry.label, value: entry.value, href: entry.href })
    }
  }
  if (contactsState.value === 'has-data') {
    for (const entry of extractContacts(contactsSec.value?.data).slice(0, 6)) {
      push({ label: entry.label, value: entry.value, href: entry.href })
    }
  }
  for (const mf of egrulMasks.value) {
    const k = String(mf.key || '').toLowerCase()
    if (['phone', 'email', 'website', 'site'].includes(k)) {
      push({ label: mf.label || 'Контакт', value: mf.value, mask: mf })
    }
  }
  return out
})

/* ===== Финансы ===== */

const financeSec = computed(() => sec('finance'))
const financeState = computed(() => stateOf('finance', financeSec.value))
const financeData = computed<Record<string, any>>(() => {
  const s = financeSec.value
  return s && !s.locked && s.available !== false && s.data && typeof s.data === 'object' ? s.data : {}
})
const financeYears = computed(() => {
  const raw = Array.isArray(financeData.value.years) ? financeData.value.years : []
  return raw
    .map((y: any) => ({
      year: Number(y?.year),
      source: y?.source,
      revenue: finite(y?.revenue ?? y?.income),
      profit: finite(y?.profit ?? y?.net_profit ?? y?.netProfit),
      expenses: finite(y?.expenses ?? y?.expense),
    }))
    .filter(y => Number.isFinite(y.year))
    .sort((a, b) => b.year - a.year)
})
const financeLatest = computed(() => financeYears.value[0] || null)
const compareFinance = computed(() => financeState.value === 'has-data' && !freeView.value && financeYears.value.some(y => y.revenue != null || y.profit != null || y.expenses != null))
const financePrev = computed(() => {
  const [latest, previous] = financeYears.value
  return latest && previous && previous.year === latest.year - 1 && previous.source === latest.source ? previous : null
})
const financePoints = computed(() =>
  [...financeYears.value]
    .reverse()
    .filter(y => y.revenue !== null)
    .map(y => ({ year: y.year, value: Number(y.revenue) })),
)

function deltaPct(curr: number | null, prev: number | null): { text: string; up: boolean } | null {
  if (curr === null || prev === null || prev === 0) return null
  const pct = ((curr - prev) / Math.abs(prev)) * 100
  const digits = Math.abs(pct) >= 100 ? 0 : 1
  const absText = Math.abs(pct).toFixed(digits).replace('.', ',').replace(',0', '')
  return { text: `${pct >= 0 ? '+' : '−'}${absText} %`, up: pct >= 0 }
}

const financeKpis = computed(() => {
  const l = financeLatest.value
  const p = financePrev.value
  return [
    { key: 'revenue', label: l?.source === 'revexp' ? 'Доходы' : 'Выручка', parts: moneyParts(l?.revenue ?? null), delta: deltaPct(l?.revenue ?? null, p?.revenue ?? null) },
    { key: 'profit', label: l?.source === 'revexp' ? 'Расчётная разница' : 'Прибыль', parts: moneyParts(l?.profit ?? null), delta: deltaPct(l?.profit ?? null, p?.profit ?? null) },
    { key: 'expenses', label: 'Расходы', parts: moneyParts(l?.expenses ?? null), delta: deltaPct(l?.expenses ?? null, p?.expenses ?? null) },
  ]
})
const financeMasks = computed(() => pickMasks('finance', ['revenue', 'net_profit', 'net_assets', 'financial_stability'], 3, financeSec.value))

/* ===== Учредители и руководитель ===== */

const foundersSec = computed(() => sec('founders'))
const foundersState = computed<SectionState>(() => {
  if (foundersSec.value) {
    const st = stateOf('founders', foundersSec.value)
    if (st === 'pro' || st === 'unavailable') return st
    if (st === 'has-data') return st
    // Секция без данных не должна скрывать открытые учредители из ЕГРЮЛ,
    // но подтверждённо пустой результат оставляем пустым.
    if (foundersSec.value.presence === 'empty' || foundersSec.value.limitation === 'confirmed_empty') return 'no-data'
    return stateOf('egrul', egrulSec.value)
  }
  return egrulState.value
})
const managersCount = computed(() => {
  const rawManagers = egrulData.value.managers
  if (Array.isArray(rawManagers)) {
    const count = rawManagers.filter(Boolean).length
    if (count) return count
  }
  if (egrulData.value.manager) return 1
  return linkPeople.value.managers.length
})
const foundersItems = computed<Array<{ name: string; inn: string; share: string; amount: string }>>(() => {
  const raw = Array.isArray(egrulData.value.founders) ? egrulData.value.founders : []
  const fromEgrul = raw.map((f: any) => ({
    name: normalizeDisplayName(f.name || f.fio || f.short_name || 'Учредитель'),
    inn: String(f.inn || f.innfl || '—'),
    share: f.share_percent !== undefined && f.share_percent !== null
      ? `${String(f.share_percent).replace('.', ',')}%`
      : (f.share !== undefined && f.share !== null ? `${String(f.share).replace('.', ',')}%` : '—'),
    amount: f.share_amount !== undefined && f.share_amount !== null
      ? `${new Intl.NumberFormat('ru-RU').format(Number(f.share_amount))} ₽`
      : (f.shareAmount !== undefined && f.shareAmount !== null
        ? `${new Intl.NumberFormat('ru-RU').format(Number(f.shareAmount))} ₽`
        : '—'),
  })).filter((f: any) => Boolean(f.name))
  if (fromEgrul.length) return fromEgrul
  if (linkPeople.value.founders.length) return linkPeople.value.founders
  const relSec = sec('relations')
  if (relSec && !relSec.locked && relSec.data) {
    const items = Array.isArray(relSec.data.items) ? relSec.data.items : []
    return items
      .filter((item: any) => /учред|founder|owner|participant/i.test(`${item.kind || ''} ${item.role || ''} ${item.basis || ''} ${item.relation_type || ''}`))
      .map((item: any) => ({
        name: normalizeDisplayName(item.name || item.person || item.company || 'Учредитель'),
        inn: String(item.inn || item.innfl || '—'),
        share: item.share_percent !== undefined && item.share_percent !== null ? `${item.share_percent}%` : '—',
        amount: '—',
      }))
  }
  return []
})
const foundersMasks = computed(() => {
  if (foundersSec.value?.locked) return pickMasks('founders', ['founder_name', 'share', 'inn', 'manager', 'relations'], 4, foundersSec.value)
  if (egrulState.value === 'pro') return pickMasks('egrul', ['founder_name', 'share', 'manager'], 3, egrulSec.value)
  return []
})
const foundersPublic = computed(() => foundersSec.value?.locked
  ? publicOf('founders', foundersSec.value).slice(0, 2)
  : publicOf('egrul', egrulSec.value).filter(f => /manager|founder|capital|учред|руковод/i.test(`${f.key} ${f.label}`)).slice(0, 2))

/* ===== ФССП ===== */

const fsspPair = computed(() => {
  if (sec('fssp')) return { key: 'fssp', section: sec('fssp') }
  if (sec('enforcement')) return { key: 'enforcement', section: sec('enforcement') }
  return null
})
const fsspSec = computed(() => fsspPair.value?.section || null)
const fsspState = computed<SectionState>(() => fsspPair.value ? sectionState(fsspPair.value.key, fsspPair.value.section) : 'no-data')
const fsspData = computed<Record<string, any>>(() => {
  const s = fsspSec.value
  return s && !s.locked && s.available !== false && s.data && typeof s.data === 'object' ? s.data : {}
})
const fsspItems = computed<Array<Record<string, any>>>(() => Array.isArray(fsspData.value.items) ? fsspData.value.items : [])
const fsspTotal = computed<number | null>(() => {
  if (fsspState.value !== 'has-data') return null
  return finite(fsspData.value.total ?? fsspItems.value.length)
})
const fsspAmount = computed<number | null>(() => fsspState.value === 'has-data' ? finite(fsspData.value.amount) : null)
const fsspMasks = computed(() => {
  if (!fsspPair.value) return []
  return pickMasks(fsspPair.value.key, ['status', 'subject', 'amount', 'state_fee', 'fines'], 4, fsspSec.value)
})

/* ===== Товарные знаки ===== */

const tmSec = computed(() => sec('trademarks'))
const tmState = computed(() => stateOf('trademarks', tmSec.value))
const tmData = computed<Record<string, any>>(() => {
  const s = tmSec.value
  return s && !s.locked && s.available !== false && s.data && typeof s.data === 'object' ? s.data : {}
})
const tmCount = computed<number | null>(() => {
  const d = tmData.value
  if (Array.isArray(d.items)) return d.items.length
  if (Array.isArray(d.records)) return d.records.length
  if (finite(d.total) !== null) return finite(d.total)
  if (finite(d.count) !== null) return finite(d.count)
  return null
})
const tmMasks = computed(() => pickMasks('trademarks', ['number', 'status', 'type', 'registration_date', 'expires'], 4, tmSec.value))

/* ===== Госзакупки ===== */

const procurementEntries = computed(() => ['contracts', 'rnp'].map(key => ({ key, section: sec(key) })))
const procurementState = computed(() => groupStateOf(procurementEntries.value))
const contractsData = computed<Record<string, any>>(() => {
  const s = sec('contracts')
  return s && !s.locked && s.available !== false && s.data && typeof s.data === 'object' ? s.data : {}
})
const rnpData = computed<Record<string, any>>(() => {
  const s = sec('rnp')
  return s && !s.locked && s.available !== false && s.data && typeof s.data === 'object' ? s.data : {}
})
const procurementMasks = computed<PartyMaskedField[]>(() => {
  const out: PartyMaskedField[] = []
  for (const key of ['contracts', 'rnp']) {
    for (const f of pickMasks(key, ['role', 'amount', 'customer', 'top_customers', 'registry_number'], 4, sec(key))) {
      if (out.length < 4) out.push(f)
    }
  }
  return out
})

/* ===== Проверки ===== */

const inspSec = computed(() => sec('inspections'))
const inspState = computed(() => stateOf('inspections', inspSec.value))
const inspData = computed<Record<string, any>>(() => {
  const s = inspSec.value
  return s && !s.locked && s.available !== false && s.data && typeof s.data === 'object' ? s.data : {}
})
const inspMasks = computed(() => pickMasks('inspections', ['kind', 'authority', 'date', 'result', 'violations'], 4, inspSec.value))

/* ===== Филиалы ===== */

const branches = computed<Array<Record<string, any>>>(() => {
  if (egrulState.value !== 'has-data') return []
  const b = egrulData.value.branches
  return Array.isArray(b) ? b : []
})
const showBranches = computed(() => egrulState.value === 'has-data' && Array.isArray(egrulData.value.branches))

/* ===== Арбитраж ===== */

const courtsSec = computed(() => sec('courts'))
const courtsState = computed(() => stateOf('courts', courtsSec.value))
const courtsData = computed<Record<string, any>>(() => {
  const s = courtsSec.value
  return s && !s.locked && s.available !== false && s.data && typeof s.data === 'object' ? s.data : {}
})
const courtsSummary = computed<Record<string, any>>(() => courtsData.value.summary && typeof courtsData.value.summary === 'object' ? courtsData.value.summary : {})
const courtsAllItems = computed<Array<Record<string, any>>>(() => Array.isArray(courtsData.value.items) ? courtsData.value.items : [])
const courtsItems = computed<Array<Record<string, any>>>(() =>
  [...courtsAllItems.value].sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))).slice(0, 2),
)
const courtsTotal = computed<number | null>(() => {
  if (courtsState.value !== 'has-data') return null
  const fromSummary = finite(courtsSummary.value.total)
  if (fromSummary !== null) return fromSummary
  return Array.isArray(courtsData.value.items) ? courtsAllItems.value.length : null
})
const courtsAmount = computed<number | null>(() => finite(courtsSummary.value.total_amount))
const courtsMasks = computed(() => pickMasks('courts', ['role', 'status', 'case_number', 'amount', 'outcome'], 4, courtsSec.value))
const generalCourtsVisible = computed(() => {
  const s = courtsSec.value
  if (!s || s.locked || s.available === false || !s.data) return false
  const d = s.data as Record<string, any>
  if (d.general && typeof d.general === 'object') return true
  const items = Array.isArray(d.items) ? d.items : []
  return items.some((item: any) => /общей|general|soyu|районн|миров/i.test(`${item.court_type || item.type || item.court_system || item.court || ''}`))
})

/* ===== Связи ===== */

const relationCandidateKeys = ['relations', 'links', 'graph']
const relationSection = computed<{ key: string; section: PartySection } | null>(() => {
  for (const key of relationCandidateKeys) {
    const s = sec(key)
    if (!s) continue
    if (!s.locked && s.available !== false && s.data) return { key, section: s }
  }
  for (const key of relationCandidateKeys) {
    const s = sec(key)
    if (s && s.locked) return { key, section: s }
  }
  return null
})
const relationState = computed<SectionState>(() => {
  const r = relationSection.value
  if (!r) return 'no-data'
  if (r.section.locked) return 'pro'
  return sectionState(r.key, r.section)
})
const relationMasks = computed(() => {
  const r = relationSection.value
  if (!r?.section.locked) return []
  return pickMasks(r.key, ['manager', 'founders', 'links', 'nodes', 'affiliates'], 4, r.section)
})

/* ===== Налоги ===== */

const taxesData = computed<Record<string, any>>(() => {
  const s = taxesSec.value
  return s && !s.locked && s.available !== false && s.data && typeof s.data === 'object' ? s.data : {}
})
const taxYears = computed<Array<{ year: number; total: number | null; by_type: Array<Record<string, any>>; tax_modes: string[] }>>(() => {
  const d = taxesData.value
  const raw = Array.isArray(d.years) ? d.years : (Array.isArray(d.by_year) ? d.by_year : [])
  if (raw.length) {
    return raw
      .filter((y: any) => y && y.year !== null && y.year !== undefined && y.year !== '')
      .map((y: any) => ({
        year: Number(y.year),
        total: finite(y.total ?? y.amount),
        by_type: Array.isArray(y.by_type) ? y.by_type : (Array.isArray(y.byType) ? y.byType : []),
        tax_modes: Array.isArray(y.tax_modes) ? y.tax_modes.map(String) : (Array.isArray(y.taxModes) ? y.taxModes.map(String) : []),
      }))
      .filter(y => Number.isFinite(y.year))
      .sort((a, b) => b.year - a.year)
  }
  if (d.total !== undefined || d.year !== undefined || Array.isArray(d.by_type)) {
    return [{
      year: Number(d.year) || 0,
      total: finite(d.total),
      by_type: Array.isArray(d.by_type) ? d.by_type : [],
      tax_modes: Array.isArray(d.tax_modes) ? d.tax_modes.map(String) : [],
    }]
  }
  return []
})
const selectedTaxYear = ref<number | null>(null)
const taxCurrent = computed(() => taxYears.value.find(y => y.year === selectedTaxYear.value) || taxYears.value[0] || null)
const taxByType = computed<Array<Record<string, any>>>(() => taxCurrent.value?.by_type || [])
const taxContrib = computed(() => taxByType.value
  .filter((i: any) => /взнос|страхов|социаль/i.test(String(i.type || i.name || '')))
  .reduce((sum: number, i: any) => sum + Number(i.amount || 0), 0))
const taxOwn = computed<number | null>(() => {
  const total = finite(taxCurrent.value?.total)
  if (taxByType.value.length) {
    const own = taxByType.value
      .filter((i: any) => !/взнос|страхов|социаль/i.test(String(i.type || i.name || '')))
      .reduce((sum: number, i: any) => sum + Number(i.amount || 0), 0)
    if (own > 0) return own
    if (total === null) return null
    return Math.max(0, total - taxContrib.value)
  }
  return total
})
const taxesTotal = computed<number | null>(() => finite(taxCurrent.value?.total))
const taxesYear = computed<number | null>(() => finite(taxCurrent.value?.year))
const debtAmount = computed<number | null>(() => {
  const s = debtSec.value
  if (!s || s.locked || s.available === false || !s.data) return null
  return finite((s.data as Record<string, any>).amount)
})
const taxesMasks = computed(() => pickMasks('taxes', ['taxes', 'contributions', 'tax_burden', 'avg_salary'], 4, taxesSec.value))
const taxesPublic = computed(() => publicOf('taxes', taxesSec.value).filter(f => ['tax_mode', 'tax_debt'].includes(f.key)).slice(0, 2))

/* ===== Сущфакты ===== */

const factsKey = computed(() => {
  for (const key of ['sf', 'facts', 'essential_facts', 'sud_facts']) {
    if (sec(key)) return key
  }
  return ''
})
const factsSec = computed(() => factsKey.value ? sec(factsKey.value) : null)
const factsState = computed<SectionState>(() => factsSec.value ? stateOf(factsKey.value, factsSec.value) : 'no-data')
const factsMasks = computed(() => factsKey.value ? pickMasks(factsKey.value, ['date', 'fact_type', 'content', 'amount'], 4, factsSec.value) : [])
const factsCount = computed<number | null>(() => {
  if (factsState.value !== 'has-data' || !factsSec.value?.data) return null
  const d = factsSec.value.data as Record<string, any>
  if (Array.isArray(d.items)) return d.items.length
  if (Array.isArray(d.records)) return d.records.length
  return finite(d.count ?? d.total)
})

/* ===== Лизинг / залоги / лицензии ===== */

const leasingSec = computed(() => sec('leasing'))
const leasingState = computed(() => stateOf('leasing', leasingSec.value))
const leasingMasks = computed(() => pickMasks('leasing', ['lessor', 'subject', 'amount', 'date'], 4, leasingSec.value))
const leasingCount = computed<number | null>(() => {
  if (leasingState.value !== 'has-data' || !leasingSec.value?.data) return null
  const d = leasingSec.value.data as Record<string, any>
  if (Array.isArray(d.items)) return d.items.length
  if (Array.isArray(d.records)) return d.records.length
  return finite(d.count ?? d.total)
})

const pledgeKey = computed(() => {
  for (const key of ['pledges', 'zalogi', 'pledge']) if (sec(key)) return key
  return ''
})
const pledgeSec = computed(() => pledgeKey.value ? sec(pledgeKey.value) : null)
const pledgeState = computed<SectionState>(() => pledgeSec.value ? stateOf(pledgeKey.value, pledgeSec.value) : 'no-data')
const pledgeMasks = computed(() => pledgeKey.value ? pickMasks(pledgeKey.value, ['pledgee', 'subject', 'amount', 'number'], 4, pledgeSec.value) : [])

const licenseEntries = computed(() => ['licenses', 'fns_licenses'].map(key => ({ key, section: sec(key) })).filter(e => e.section))
const licensesState = computed(() => groupStateOf(licenseEntries.value))
const licenseData = computed<Record<string, any>>(() => {
  for (const key of ['licenses', 'fns_licenses']) {
    const s = sec(key)
    if (s && !s.locked && s.available !== false && s.data && typeof s.data === 'object') return s.data
  }
  return {}
})
const licenseItems = computed<Array<Record<string, any>>>(() => Array.isArray(licenseData.value.items) ? licenseData.value.items : [])
const licensesMasks = computed<PartyMaskedField[]>(() => {
  for (const key of ['licenses', 'fns_licenses']) {
    const list = pickMasks(key, ['activity', 'number', 'authority', 'status', 'records'], 4, sec(key))
    if (list.length) return list
  }
  return []
})
const registriesSec = computed(() => sec('registries'))
const registriesState = computed(() => stateOf('registries', registriesSec.value))
const registriesData = computed<Record<string, any>>(() => {
  const s = registriesSec.value
  return s && !s.locked && s.available !== false && s.data && typeof s.data === 'object' ? s.data : {}
})
const registriesItems = computed<Array<Record<string, any>>>(() => {
  const d = registriesData.value
  if (Array.isArray(d.items)) return d.items
  if (Array.isArray(d.registries)) return d.registries
  return []
})
const registriesCount = computed<number | null>(() => {
  if (registriesState.value !== 'has-data') return null
  return registriesItems.value.length
})
const registriesMasks = computed(() => pickMasks('registries', ['registry', 'status', 'number', 'date'], 4, registriesSec.value))
const licensesAndSroState = computed<SectionState>(() => {
  const states = [licensesState.value, registriesState.value]
  if (states.includes('has-data')) return 'has-data'
  if (states.includes('pro')) return 'pro'
  if (states.includes('unavailable')) return 'unavailable'
  return 'no-data'
})
const licensesSroMasks = computed(() => [...licensesMasks.value, ...registriesMasks.value].slice(0, 4))

/* ===== Сотрудники и поддержка МСП ===== */

const supportSec = computed(() => sec('msp_support'))
const supportState = computed<SectionState>(() => stateOf('msp_support', supportSec.value))
const supportData = computed<Record<string, any>>(() => {
  const s = supportSec.value
  return s && !s.locked && s.available !== false && s.data && typeof s.data === 'object' ? s.data : {}
})
const supportItems = computed<Array<Record<string, any>>>(() => {
  const d = supportData.value
  const raw = d.items ?? d.records ?? d.measures ?? d.support ?? d.entries
  if (!Array.isArray(raw)) return []
  return raw
    .map((item: any) => {
      if (typeof item === 'string') return { title: item }
      if (!item || typeof item !== 'object') return null
      return {
        title: String(item.title || item.name || item.measure || item.support_type || item.kind || item.type || 'Мера поддержки'),
        authority: String(item.authority || item.organ || item.agency || item.operator || ''),
        status: String(item.status || item.state || ''),
        date: String(item.date || item.included_date || item.start_date || ''),
      }
    })
    .filter((item): item is Record<string, any> => Boolean(item))
})
const supportMasks = computed(() => pickMasks('msp_support', ['support', 'type', 'amount', 'date', 'authority', 'records'], 4, supportSec.value))
const headcountMasks = computed(() => pickMasks('headcount', ['count', 'avg_salary', 'year'], 3, hcSec.value))

/* ===== Надёжность (aside) ===== */

const riskLevel = computed<'low' | 'medium' | 'high' | 'critical' | 'unknown'>(() => {
  const level = props.report.risk_level
  if (level === 'LOW') return 'low'
  if (level === 'MEDIUM') return 'medium'
  if (level === 'HIGH') return 'high'
  return 'unknown'
})
const riskLabel = computed(() => {
  const level = props.report.risk_level
  if (level === 'LOW') return 'Низкий риск'
  if (level === 'MEDIUM') return 'Средний риск'
  if (level === 'HIGH') return 'Высокий риск'
  if (level === 'INFO') return 'Информационный уровень'
  return 'Недостаточно данных'
})
const scoringScore = computed<number | null>(() => finite(props.report.scoring?.score))
const scoringGrade = computed(() => props.report.scoring?.grade ? String(props.report.scoring.grade) : '')
const riskList = computed(() => Array.isArray(props.report.risks) ? props.report.risks : [])

/* ===== Реестры ФНС (aside) ===== */

const RUSPROFILE_REGISTRIES = [
  'Недобросовестные поставщики',
  'Дисквалифицированные лица',
  'Массовый руководитель',
  'Массовый учредитель',
  'Налоговая задолженность',
  'Недостоверность руководителя',
  'Недостоверность учредителя',
  'Недостоверность адреса',
]

/* ===== Риски сотрудничества (aside) ===== */

interface CoopRow {
  key: string
  title: string
  text: string
  state: SectionState
  tab: string | null
}

function coopRow(key: string, tab: string | null, title: string,
                  describe: (data: Record<string, any>) => string, checkText: string): CoopRow {
  const s = sec(key)
  const st = stateOf(key, s)
  if (st === 'has-data' && s?.data && typeof s.data === 'object') {
    return { key, title, state: st, tab, text: describe(s.data as Record<string, any>) }
  }
  return { key, title, state: st === 'has-data' ? 'no-data' : st, tab, text: checkText }
}

function coopStaticRow(key: string, title: string, text: string): CoopRow {
  return { key, title, state: 'no-data', tab: 'requisites', text }
}

const coopRows = computed<CoopRow[]>(() => [
  coopRow('bankruptcy', 'bankruptcy', 'Банкротство',
    d => d.has_bankruptcy ? 'Есть сообщения о банкротстве' : 'Сообщений о банкротстве не обнаружено',
    'Проверьте наличие сведений о банкротстве юридического лица'),
  coopStaticRow('bank_accounts', 'Банковские счета',
    'Проверить наличие решений о блокировке банковских счетов налоговыми органами'),
  coopStaticRow('interim', 'Обеспечительные меры',
    'Применяются ли обеспечительные меры в отношении организации за налоговые правонарушения?'),
  coopRow('sanctions', 'sanctions', 'Санкционные списки', d => {
    const matches = Array.isArray(d.matches) ? d.matches.length : Number(d.count || 0)
    return matches > 0 ? 'Обнаружены совпадения' : 'Совпадений не найдено'
  }, 'Проверка нахождения организации и связанных с ней лиц в санкционных списках'),
  coopStaticRow('reg_docs', 'Документы для госрегистрации',
    'Сведения о заявлениях о ликвидации, реорганизации, смене адреса, руководителя или уставного капитала'),
  coopRow('cbr', 'reliability', 'Чёрный список ЦБ',
    d => d.warning_list ? 'Организация в warning-list ЦБ' : 'Не включена в warning-list ЦБ',
    'Проверка надёжности организации на основе данных о подозрительных операциях'),
  coopStaticRow('foreign_agent', 'Статус иностранного агента',
    'Организация не включена в реестр иностранных агентов Минюста России'),
])

/* ===== События (aside) ===== */

const eventsSec = computed(() => sec('events'))
const eventsOverallState = computed<SectionState>(() => {
  const states: SectionState[] = []
  if (eventsSec.value) states.push(stateOf('events', eventsSec.value))
  if (egrulState.value === 'has-data' && Array.isArray(egrulData.value.history) && egrulData.value.history.length) {
    states.push('has-data')
  }
  if (states.includes('has-data')) return 'has-data'
  if (states.includes('pro')) return 'pro'
  if (states.includes('unavailable')) return 'unavailable'
  return 'no-data'
})
const historyEvents = computed<Array<{ date: string; title: string; description: string; source: string }>>(() => {
  const out: Array<{ date: string; title: string; description: string; source: string }> = []
  const push = (item: any) => {
    if (!item || typeof item !== 'object') return
    const date = String(item.date || item.event_date || item.created_at || '')
    const type = String(item.type || item.kind || item.event_type || '')
    const desc = String(item.description || item.message || item.event || item.title || 'Событие')
    const title = String(item.title || type || '')
    out.push({ date, title: title && title !== desc ? title : '', description: desc, source: item.source ? sourceLabel(item.source) : '' })
  }
  const es = eventsSec.value
  if (es && !es.locked && es.data && Array.isArray(es.data.items)) es.data.items.forEach(push)
  if (egrulState.value === 'has-data' && Array.isArray(egrulData.value.history)) egrulData.value.history.forEach(push)
  const seen = new Set<string>()
  const unique = out.filter((item) => {
    const key = `${item.date}|${item.description}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  return unique.sort((a, b) => b.date.localeCompare(a.date))
})
const eventsLatest = computed(() => historyEvents.value.slice(0, 4))
const eventsMasks = computed(() => {
  if (eventsSec.value?.locked) return pickMasks('events', ['event_date', 'event_type', 'description'], 3, eventsSec.value)
  return []
})
const eventsCounts = computed(() => {
  const historyCount = historyEvents.value.length || null
  const eventsItems = eventsSec.value && !eventsSec.value.locked && Array.isArray(eventsSec.value.data?.items)
    ? eventsSec.value.data.items.length
    : null
  return [
    { label: 'События', value: eventsItems },
    { label: 'Изменения ЕГРЮЛ', value: historyCount },
    { label: 'Арбитраж', value: courtsTotal.value },
    { label: 'Исполнительные производства', value: fsspTotal.value },
    { label: 'Бухотчётность', value: financeYears.value.length || null },
    { label: 'Реестры ФНС', value: registriesCount.value },
  ]
})

/* ===== Краткая справка (aside) ===== */

const group = ref('profile')
const groups = [
  {id:'profile', label:'Профиль', icon:'i-lucide-building-2'},
  {id:'claims', label:'Суды и риски', icon:'i-lucide-scale'},
  {id:'owners', label:'Владельцы и связи', icon:'i-lucide-network'},
  {id:'business', label:'Деятельность', icon:'i-lucide-briefcase-business'},
  {id:'assets', label:'Активы и обязательства', icon:'i-lucide-landmark'},
]
const briefText = computed(() => {
  const c = company.value
  const parts: string[] = []
  const name = props.report.identity?.name?.short_with_opf || props.report.identity?.name?.full_with_opf || props.report.inn
  if (name) parts.push(name)
  if (c.regDate) parts.push(`зарегистрировано ${c.regDate}`)
  if (props.report.identity?.region) parts.push(props.report.identity.region)
  const st = props.report.status
  const statusLabel = st?.label && st.label !== 'Статус не указан'
    ? st.label
    : (st?.reason || st?.basis || (st?.active === false ? 'Прекратила деятельность' : ''))
  if (statusLabel) parts.push(`статус: ${statusLabel}`)
  let text = parts.join(', ')
  if (text) text += '.'
  const extra: string[] = []
  if (c.okvedCode || c.okvedName) {
    extra.push(`Основной ОКВЭД ${c.okvedCode}${c.okvedName ? ` — ${c.okvedName}` : ''}.`)
  }
  if (!isIndividual.value && c.manager?.name) extra.push(`Руководитель: ${c.manager.position} ${c.manager.name}.`)
  if (c.msp) extra.push(`Реестр МСП: ${c.msp}.`)
  return [text, ...extra].filter(Boolean).join(' ')
})
</script>

<template>
  <div class="pr-tiles">
    <FinancialComparison v-if="compareFinance" :years="financeYears" class="overview-chart">
      <button class="full-finance" @click="showTab('finance')">Вся отчётность <UIcon name="i-lucide-arrow-up-right" /></button>
    </FinancialComparison>
    <div class="summary-groups" role="group" aria-label="Детали сводки">
      <button v-for="g in groups" :key="g.id" :aria-pressed="group===g.id" @click="group=g.id">
        <UIcon :name="g.icon" aria-hidden="true" />{{ g.label }}
      </button>
    </div>
    <slot v-if="group==='profile'" />
    <section v-if="group==='profile'" class="pr-tile pr-ci" data-tile="company" aria-labelledby="pr-ci-title">
      <h2 id="pr-ci-title" class="pr-tile__title">
        {{ isIndividual ? 'Реквизиты ИП' : 'Реквизиты компании' }}
      </h2>
      <p v-if="egrulState === 'unavailable'" class="pr-compact pr-compact--bad" data-testid="egrul-unavailable">
        Источник ЕГРЮЛ недоступен — реквизиты не подтверждены.
      </p>
      <p v-else-if="egrulState === 'no-data'" class="pr-compact" data-testid="egrul-empty">
        Сведения ЕГРЮЛ не найдены.
      </p>
      <div class="pr-ci__cols">
        <div class="pr-ci__col">
          <div class="pr-ci__grid2">
            <div v-if="isIndividual && company.personName" class="pr-ci__row">
              <div class="pr-ci__label">ФИО</div>
              <div class="pr-ci__value pr-ci__value--name">{{ company.personName }}</div>
            </div>
            <div v-if="company.ogrn || company.regDate || company.ogrnDate" class="pr-ci__row">
              <div class="pr-ci__label">{{ isIndividual ? 'ОГРНИП' : 'ОГРН' }}</div>
              <div v-if="company.ogrn" class="pr-ci__value">{{ company.ogrn }}</div>
              <div v-if="company.ogrnDate" class="pr-ci__sub">от {{ company.ogrnDate }}</div>
            </div>
            <div v-if="company.innKpp" class="pr-ci__row">
              <div class="pr-ci__label">{{ isIndividual ? 'ИНН' : 'ИНН/КПП' }}</div>
              <div class="pr-ci__value">{{ company.innKpp }}</div>
            </div>
            <div v-if="company.regDate" class="pr-ci__row">
              <div class="pr-ci__label">{{ isIndividual ? 'Дата регистрации ИП' : 'Дата регистрации' }}</div>
              <div class="pr-ci__value">{{ company.regDate }}</div>
            </div>
            <div v-if="!isIndividual && company.capital" class="pr-ci__row">
              <div class="pr-ci__label">Уставный капитал</div>
              <div class="pr-ci__value">{{ company.capital }}</div>
            </div>
          </div>

          <button type="button" class="pr-linkbtn pr-ci__all-link" @click="showTab('requisites')">
            Все реквизиты
          </button>

          <div v-if="company.address" class="pr-ci__row pr-ci__row--section">
            <div class="pr-ci__label">{{ isIndividual ? 'Адрес' : 'Юридический адрес' }}</div>
            <div class="pr-ci__value pr-ci__value--light">{{ company.address }}</div>
          </div>

          <div v-if="!isIndividual && company.manager" class="pr-ci__row pr-ci__row--section">
            <div class="pr-ci__label">Руководитель</div>
            <div class="pr-ci__value pr-ci__value--light">{{ company.manager.position }}</div>
            <div class="pr-ci__value pr-ci__value--name">{{ company.manager.name }}</div>
            <div v-if="company.manager.since" class="pr-ci__sub">с {{ formatDateAny(company.manager.since) }} г.</div>
          </div>

          <div v-if="company.msp" class="pr-ci__row pr-ci__row--section">
            <div class="pr-ci__label">Реестр МСП</div>
            <div class="pr-ci__value pr-ci__value--light">{{ company.msp }}</div>
          </div>
        </div>

        <div class="pr-ci__col pr-ci__col--right">
          <div v-if="company.okvedCode || company.okvedName" class="pr-ci__row">
            <div class="pr-ci__label">Основной вид деятельности</div>
            <div class="pr-ci__value pr-ci__value--light">
              {{ company.okvedName }}<template v-if="company.okvedCode"> ({{ company.okvedCode }})</template>
            </div>
            <button
              v-if="company.activitiesCount > 0"
              type="button"
              class="pr-linkbtn pr-ci__inline-link"
              data-testid="okved-total"
              :data-okved-total="company.activitiesCount"
              @click="showTab('activities')"
            >
              Все виды деятельности ({{ company.activitiesCount }})
            </button>
            <p v-if="company.activitiesCount > 1" class="pr-ci__sub" data-testid="okved-types">
              <template v-if="company.activitiesTypes.report">Отчётный: {{ company.activitiesTypes.report }}</template>
              <template v-if="company.activitiesTypes.report && company.activitiesTypes.applicant"> · </template>
              <template v-if="company.activitiesTypes.applicant">Заявительный: {{ company.activitiesTypes.applicant }}</template>
            </p>
          </div>

          <div v-if="company.taxAuthority" class="pr-ci__row pr-ci__row--section">
            <div class="pr-ci__label">Налоговый орган</div>
            <div class="pr-ci__value pr-ci__value--light">{{ company.taxAuthority }}</div>
          </div>

          <div v-if="company.statCodes.length" class="pr-ci__row pr-ci__row--section">
            <div class="pr-ci__label">Коды статистики</div>
            <div class="pr-codes">
              <div v-for="code in company.statCodes" :key="code" class="pr-codes__item">{{ code }}</div>
            </div>
          </div>

          <div v-if="contacts.length" class="pr-ci__row pr-ci__row--section">
            <div class="pr-ci__label">Контакты</div>
            <ul class="pr-contacts">
              <li v-for="(item, idx) in contacts" :key="`${item.label}-${idx}`" class="pr-contacts__item">
                <span class="pr-contacts__label">{{ item.label }}:</span>
                <button
                  v-if="item.mask"
                  type="button"
                  class="pr-mask"
                  @click="openMask(item.mask, 'Контакты', egrulSec?.preview)"
                 title="Доступно в полной версии. Нажмите, чтобы подключить.">{{ item.value }}</button>
                <a v-else-if="item.href" :href="item.href" class="pr-link">{{ item.value }}</a>
                <span v-else>{{ item.value }}</span>
              </li>
            </ul>
          </div>

          <p v-if="props.report.checked_at || egrulSec?.as_of" class="pr-ci__actual">
            <span v-if="egrulSec?.as_of">Срез данных ЕГРЮЛ: {{ formatDateRu(String(egrulSec.as_of).slice(0, 10)) }} · </span>
            Проверка выполнена: {{ formatDateTimeRu(props.report.checked_at) }}
          </p>
        </div>
      </div>
    </section>

    <section v-if="group==='profile' && showContactsTile" class="pr-tile" data-tile="contacts" aria-labelledby="pr-contacts-title">
      <h2 id="pr-contacts-title" class="pr-tile__title">Контакты</h2>
      <template v-if="contactsState === 'has-data'">
        <ul v-if="contacts.length" class="pr-contacts">
          <li v-for="(item, idx) in contacts" :key="`sct-${item.label}-${idx}`" class="pr-contacts__item">
            <span class="pr-contacts__label">{{ item.label }}:</span>
            <a v-if="item.href" :href="item.href" class="pr-link">{{ item.value }}</a>
            <span v-else>{{ item.value }}</span>
          </li>
        </ul>
        <p v-else class="pr-compact">Контакты не переданы</p>
      </template>
      <template v-else-if="contactsState === 'pro'">
        <dl v-if="contactsPublic.length" class="pr-pub-list">
          <div v-for="f in contactsPublic" :key="f.key" class="pr-pub-list__row">
            <dt>{{ f.label }}</dt><dd>{{ f.value }}</dd>
          </div>
        </dl>
        <div v-if="contactsMasks.length && !contacts.length" class="pr-mask-grid">
          <div v-for="field in contactsMasks.slice(0, 4)" :key="field.key" class="pr-mask-grid__item">
            <span class="pr-mask-grid__label">{{ field.label }}</span>
            <button type="button" class="pr-mask" @click="openMask(field, 'Контакты', contactsSec?.preview || egrulSec?.preview)" title="Доступно в полной версии. Нажмите, чтобы подключить.">{{ field.value }}</button>
          </div>
        </div>
        <ul v-else-if="contacts.length" class="pr-contacts">
          <li v-for="(item, idx) in contacts" :key="`scp-${item.label}-${idx}`" class="pr-contacts__item">
            <span class="pr-contacts__label">{{ item.label }}:</span>
            <button
              v-if="item.mask"
              type="button"
              class="pr-mask"
              @click="openMask(item.mask, 'Контакты', contactsSec?.preview || egrulSec?.preview)"
              title="Доступно в полной версии. Нажмите, чтобы подключить."
            >{{ item.value }}</button>
            <span v-else>{{ item.value }}</span>
          </li>
        </ul>
        <p v-else class="pr-compact">Доступно в тарифе PRO</p>
      </template>
      <template v-else-if="contactsState === 'unavailable'">
        <p class="pr-compact pr-compact--bad">Источник контактов недоступен</p>
      </template>
      <template v-else>
        <p class="pr-compact">Контакты не найдены</p>
      </template>
    </section>

    <div class="pr-tiles__wrapper">
      <div class="pr-tiles__main">
        <!-- ЛЕВАЯ КОЛОНКА -->
        <div class="pr-tiles__col pr-tiles__col--left">
          <!-- Финансы -->
          <section v-if="!compareFinance && group==='profile'" class="pr-tile" data-tile="finance" aria-labelledby="pr-fin-title">
            <h2 id="pr-fin-title" class="pr-tile__title">Финансы</h2>
            <template v-if="financeState === 'has-data'">
              <p class="pr-lead">Основные показатели за {{ financeLatest?.year }} год:</p>
              <div class="pr-kpi pr-kpi--3">
                <div v-for="kpi in financeKpis" :key="kpi.key" class="pr-kpi__item">
                  <div class="pr-kpi__label">{{ kpi.label }}</div>
                  <div v-if="freeView && kpi.key !== 'revenue'" class="pr-kpi__big pr-kpi__locked">
                    <button
                      type="button"
                      class="pr-kpi__lock-btn"
                      :aria-label="`${kpi.label}: значение доступно в полной версии`"
                      title="Доступно в полной версии. Нажмите, чтобы подключить."
                      @click="openFreeMask(kpi.label, financeSec?.preview)"
                    >
                      <UIcon name="i-lucide-lock-keyhole" aria-hidden="true" />
                    </button>
                  </div>
                  <div v-else class="pr-kpi__big">
                    <span class="pr-kpi__num">{{ kpi.parts.num }}</span>
                    <span v-if="kpi.parts.unit" class="pr-kpi__unit">{{ kpi.parts.unit }}</span>
                  </div>
                  <div v-if="kpi.delta && (!freeView || kpi.key === 'revenue')" class="pr-kpi__delta" :class="kpi.delta.up ? 'pr-kpi__delta--up' : 'pr-kpi__delta--down'">
                    {{ kpi.delta.up ? '↑' : '↓' }}{{ kpi.delta.text }}
                  </div>
                </div>
              </div>
              <div v-if="financePoints.length > 1" class="pr-fin__chart">
                <div class="pr-subtitle">Динамика выручки</div>
                <div v-if="freeView" class="pr-fin__locked-chart">
                  <span v-for="n in 5" :key="n" class="pr-fin__locked-bar" :style="{ height: `${32 + (n % 3) * 18}%` }" />
                  <button
                    type="button"
                    class="pr-fin__chart-lock"
                    aria-label="Динамика выручки доступна в полной версии"
                    title="Доступно в полной версии. Нажмите, чтобы подключить."
                    @click="openFreeMask('Динамика выручки', financeSec?.preview)"
                  >
                    <UIcon name="i-lucide-lock-keyhole" aria-hidden="true" />
                  </button>
                </div>
              </div>
              <button type="button" class="pr-linkbtn pr-see" @click="showTab('finance')">
                Смотреть детальный анализ финансовых показателей ›
              </button>
              <div class="pr-outline-link">
                <button type="button" class="pr-outline-link__btn" @click="showTab('finance')">
                  <UIcon name="i-lucide-file-text" aria-hidden="true" />
                  <span>Финансовые показатели {{ financeYears[financeYears.length - 1]?.year }}–{{ financeLatest?.year }}</span>
                </button>
                <span class="pr-outline-link__hint">СМОТРЕТЬ</span>
              </div>
            </template>
            <template v-else-if="financeState === 'pro'">
              <p class="pr-lead">Доступно в тарифе PRO</p>
              <div v-if="financeMasks.length" class="pr-kpi pr-kpi--3">
                <div v-for="field in financeMasks" :key="field.key" class="pr-kpi__item">
                  <div class="pr-kpi__label">{{ field.label }}</div>
                  <button type="button" class="pr-mask pr-mask--big" @click="openMask(field, 'Финансы', financeSec?.preview)" title="Доступно в полной версии. Нажмите, чтобы подключить.">{{ field.value }}</button>
                </div>
              </div>
              <button type="button" class="pr-linkbtn pr-see" @click="showTab('finance')">Подробнее о финансах ›</button>
            </template>
            <template v-else-if="financeState === 'unavailable'">
              <p class="pr-compact pr-compact--bad">Источник финансовых данных недоступен.</p>
              <button type="button" class="pr-linkbtn pr-see" @click="showTab('finance')">Подробнее о финансах ›</button>
            </template>
            <template v-else>
              <p class="pr-compact">Нет данных бухгалтерской отчётности</p>
              <button type="button" class="pr-linkbtn pr-see" @click="showTab('finance')">Подробнее о финансах ›</button>
            </template>
          </section>

          <!-- Учредители и бенефициары -->
          <section v-if="group==='owners' && !isIndividual" class="pr-tile" data-tile="founders" aria-labelledby="pr-founders-title">
            <h2 id="pr-founders-title" class="pr-tile__title">Учредители и бенефициары</h2>
            <template v-if="foundersState === 'has-data'">
              <div class="pr-counts" data-testid="founders-counts-summary">
                <span data-people="founders" :data-founders-count="foundersItems.length">Учредители: {{ foundersItems.length ? foundersItems.length : 'не раскрыты' }}</span>
                <span data-people="managers" :data-managers-count="managersCount">Руководители: {{ managersCount }}</span>
              </div>
              <p v-if="company.manager" class="pr-text">
                Руководитель: {{ company.manager.position }} — {{ company.manager.name }}<template v-if="company.manager.inn"> · ИНН {{ company.manager.inn }}</template>
              </p>
              <template v-if="foundersItems.length">
                <p class="pr-lead">
                  Согласно данным ЕГРЮЛ учредителем{{ foundersItems.length > 1 ? 'ами' : '' }} является {{ foundersItems.length }} {{ plural(foundersItems.length, 'лицо', 'лица', 'лиц') }}:
                </p>
                <ul class="pr-founders">
                  <li v-for="(f, idx) in foundersItems" :key="`${f.name}-${idx}`" class="pr-founders__item">
                    <div class="pr-founders__name">{{ f.name }}</div>
                    <div class="pr-founders__meta">Доля: {{ f.amount !== '—' ? f.amount : f.share }}<template v-if="f.share !== '—' && f.amount !== '—'"> ({{ f.share }})</template></div>
                    <div v-if="f.inn && f.inn !== '—'" class="pr-founders__meta">ИНН: {{ f.inn }}</div>
                  </li>
                </ul>
              </template>
              <p v-else class="pr-compact">Сведения об учредителях в выписке не раскрыты — это не означает отсутствие акционеров или бенефициаров.</p>
              <button type="button" class="pr-linkbtn pr-see" @click="showTab('founders')">Все учредители и руководители ›</button>
            </template>
            <template v-else-if="foundersState === 'pro'">
              <dl v-if="foundersPublic.length" class="pr-pub-list">
                <div v-for="f in foundersPublic" :key="f.key" class="pr-pub-list__row">
                  <dt>{{ f.label }}</dt><dd>{{ f.value }}</dd>
                </div>
              </dl>
              <div v-if="foundersMasks.length" class="pr-mask-grid">
                <div v-for="field in foundersMasks" :key="field.key" class="pr-mask-grid__item">
                  <span class="pr-mask-grid__label">{{ field.label }}</span>
                  <button type="button" class="pr-mask" @click="openMask(field, 'Учредители и руководитель', foundersSec?.preview || egrulSec?.preview)" title="Доступно в полной версии. Нажмите, чтобы подключить.">{{ field.value }}</button>
                </div>
              </div>
              <p v-else class="pr-compact">Доступно в тарифе PRO</p>
              <button type="button" class="pr-linkbtn pr-see" @click="showTab('founders')">Подробнее ›</button>
            </template>
            <template v-else-if="foundersState === 'unavailable'">
              <p class="pr-compact pr-compact--bad">Источник недоступен</p>
            </template>
            <template v-else>
              <p class="pr-compact">Нет данных</p>
            </template>
          </section>

          <!-- Исполнительные производства -->
          <section v-if="group==='claims'" class="pr-tile" data-tile="fssp" aria-labelledby="pr-fssp-title">
            <h2 id="pr-fssp-title" class="pr-tile__title">Исполнительные производства</h2>
            <template v-if="fsspState === 'has-data'">
              <p class="pr-lead">
                {{ fsspTotal !== null && fsspTotal > 0 ? 'Найдены сведения о наличии исполнительных производств в отношении компании:' : 'Исполнительных производств в отношении компании не найдено.' }}
              </p>
              <div class="pr-kpi pr-kpi--2">
                <div class="pr-kpi__item">
                  <div class="pr-kpi__stat-label">Производств</div>
                  <div class="pr-kpi__num24">{{ fsspTotal ?? '—' }}</div>
                </div>
                <div class="pr-kpi__item">
                  <div class="pr-kpi__stat-label">Сумма</div>
                  <div class="pr-kpi__num24">{{ fsspAmount !== null ? moneyText(fsspAmount) : '—' }}</div>
                </div>
              </div>
              <ul v-if="fsspItems.length" class="pr-mini-list">
                <li v-for="(item, idx) in fsspItems.slice(0, 2)" :key="`${item.number || idx}-${idx}`" class="pr-mini-list__item">
                  <span class="pr-mini-list__title">{{ item.number || 'Производство' }}</span>
                  <span class="pr-mini-list__meta">{{ formatDateRu(item.date) }}<template v-if="item.subject"> · {{ item.subject }}</template></span>
                </li>
              </ul>
              <button type="button" class="pr-linkbtn pr-see" @click="showTab('fssp')">Все исполнительные производства ›</button>
            </template>
            <template v-else-if="fsspState === 'pro'">
              <div v-if="fsspMasks.length" class="pr-mask-grid">
                <div v-for="field in fsspMasks" :key="field.key" class="pr-mask-grid__item">
                  <span class="pr-mask-grid__label">{{ field.label }}</span>
                  <button type="button" class="pr-mask" @click="openMask(field, 'Исполнительные производства', fsspSec?.preview)" title="Доступно в полной версии. Нажмите, чтобы подключить.">{{ field.value }}</button>
                </div>
              </div>
              <p v-else class="pr-compact">Доступно в тарифе PRO</p>
              <button type="button" class="pr-linkbtn pr-see" @click="showTab('fssp')">Подробнее ›</button>
            </template>
            <template v-else-if="fsspState === 'unavailable'">
              <p class="pr-compact pr-compact--bad">Источник недоступен</p>
            </template>
            <template v-else>
              <p class="pr-compact">Нет данных</p>
            </template>
          </section>

          <!-- Товарные знаки -->
          <section v-if="group==='assets'" class="pr-tile" data-tile="trademarks" aria-labelledby="pr-tm-title">
            <h2 id="pr-tm-title" class="pr-tile__title">Товарные знаки</h2>
            <template v-if="tmState === 'has-data'">
              <p class="pr-lead">Товарные знаки компании</p>
              <div class="pr-kpi pr-kpi--2">
                <div class="pr-kpi__item">
                  <div class="pr-kpi__stat-label">Всего</div>
                  <div class="pr-kpi__num24">{{ tmCount ?? '—' }}</div>
                </div>
              </div>
              <button type="button" class="pr-linkbtn pr-see" @click="showTab('trademarks')">Все товарные знаки ›</button>
            </template>
            <template v-else-if="tmState === 'pro'">
              <p class="pr-lead">Доступно в тарифе PRO</p>
              <div v-if="tmMasks.length" class="pr-mask-grid">
                <div v-for="field in tmMasks" :key="field.key" class="pr-mask-grid__item">
                  <span class="pr-mask-grid__label">{{ field.label }}</span>
                  <button type="button" class="pr-mask" @click="openMask(field, 'Товарные знаки', tmSec?.preview)" title="Доступно в полной версии. Нажмите, чтобы подключить.">{{ field.value }}</button>
                </div>
              </div>
              <button type="button" class="pr-linkbtn pr-see" @click="showTab('trademarks')">Подробнее ›</button>
            </template>
            <template v-else-if="tmState === 'unavailable'">
              <p class="pr-compact pr-compact--bad">Источник недоступен</p>
            </template>
            <template v-else>
              <p class="pr-compact">Нет данных</p>
            </template>
          </section>

          <!-- Топ компаний в отрасли -->
          <section v-if="group==='business'" class="pr-tile pr-tile--compact" data-tile="top_okved" aria-labelledby="pr-top-title">
            <h2 id="pr-top-title" class="pr-tile__title">Топ компаний в отрасли</h2>
            <p class="pr-compact">Нет данных по отрасли</p>
          </section>

          <!-- Госзакупки -->
          <section v-if="group==='business'" class="pr-tile" data-tile="gz" aria-labelledby="pr-gz-title">
            <h2 id="pr-gz-title" class="pr-tile__title">Госзакупки</h2>
            <template v-if="procurementState === 'has-data'">
              <div class="pr-kpi pr-kpi--2">
                <div class="pr-kpi__item">
                  <div class="pr-kpi__stat-label">Контрактов</div>
                  <div class="pr-kpi__num24">{{ contractsData.total ?? '—' }}</div>
                </div>
                <div class="pr-kpi__item">
                  <div class="pr-kpi__stat-label">Сумма</div>
                  <div class="pr-kpi__num24">{{ contractsData.amount !== null && contractsData.amount !== undefined ? moneyText(contractsData.amount) : '—' }}</div>
                </div>
              </div>
              <dl class="pr-kv-rows">
                <div class="pr-kv-rows__row"><dt>Как поставщик</dt><dd>{{ contractsData.as_supplier_count ?? '—' }}<template v-if="contractsData.as_supplier_amount"> · {{ moneyText(contractsData.as_supplier_amount) }}</template></dd></div>
                <div class="pr-kv-rows__row"><dt>Как заказчик</dt><dd>{{ contractsData.as_customer_count ?? '—' }}<template v-if="contractsData.as_customer_amount"> · {{ moneyText(contractsData.as_customer_amount) }}</template></dd></div>
                <div class="pr-kv-rows__row"><dt>В РНП ФАС</dt><dd>{{ typeof rnpData.in_rnp === 'boolean' ? (rnpData.in_rnp ? 'Да' : 'Нет') : '—' }}</dd></div>
              </dl>
              <button type="button" class="pr-linkbtn pr-see" @click="showTab('procurement')">Подробнее о госзакупках ›</button>
            </template>
            <template v-else-if="procurementState === 'pro'">
              <p class="pr-lead">Доступно в тарифе PRO</p>
              <div v-if="procurementMasks.length" class="pr-mask-grid">
                <div v-for="field in procurementMasks" :key="field.key" class="pr-mask-grid__item">
                  <span class="pr-mask-grid__label">{{ field.label }}</span>
                  <button type="button" class="pr-mask" @click="openMask(field, 'Госзакупки', sec('contracts')?.preview || sec('rnp')?.preview)" title="Доступно в полной версии. Нажмите, чтобы подключить.">{{ field.value }}</button>
                </div>
              </div>
              <button type="button" class="pr-linkbtn pr-see" @click="showTab('procurement')">Подробнее о госзакупках ›</button>
            </template>
            <template v-else-if="procurementState === 'unavailable'">
              <p class="pr-compact pr-compact--bad">Источник недоступен</p>
            </template>
            <template v-else><p class="pr-compact">Нет данных</p></template>
          </section>

          <!-- Проверки -->
          <section v-if="group==='claims'" class="pr-tile" data-tile="inspections" aria-labelledby="pr-insp-title">
            <h2 id="pr-insp-title" class="pr-tile__title">Проверки</h2>
            <template v-if="inspState === 'has-data'">
              <div class="pr-kpi pr-kpi--3">
                <div class="pr-kpi__item">
                  <div class="pr-kpi__stat-label">Всего</div>
                  <div class="pr-kpi__num24">{{ inspData.total ?? '—' }}</div>
                </div>
                <div class="pr-kpi__item">
                  <div class="pr-kpi__stat-label">Плановых</div>
                  <div class="pr-kpi__num24">{{ inspData.planned ?? '—' }}</div>
                </div>
                <div class="pr-kpi__item">
                  <div class="pr-kpi__stat-label">Внеплановых</div>
                  <div class="pr-kpi__num24">{{ inspData.unplanned ?? '—' }}</div>
                </div>
              </div>
              <p v-if="inspData.violations" class="pr-compact">С нарушениями: {{ inspData.violations }}</p>
              <button type="button" class="pr-linkbtn pr-see" @click="showTab('inspections')">Подробнее о проверках ›</button>
            </template>
            <template v-else-if="inspState === 'pro'">
              <p class="pr-lead">Доступно в тарифе PRO</p>
              <div v-if="inspMasks.length" class="pr-mask-grid">
                <div v-for="field in inspMasks" :key="field.key" class="pr-mask-grid__item">
                  <span class="pr-mask-grid__label">{{ field.label }}</span>
                  <button type="button" class="pr-mask" @click="openMask(field, 'Проверки', inspSec?.preview)" title="Доступно в полной версии. Нажмите, чтобы подключить.">{{ field.value }}</button>
                </div>
              </div>
              <button type="button" class="pr-linkbtn pr-see" @click="showTab('inspections')">Подробнее о проверках ›</button>
            </template>
            <template v-else-if="inspState === 'unavailable'">
              <p class="pr-compact pr-compact--bad">Источник недоступен</p>
            </template>
            <template v-else><p class="pr-compact">Нет данных</p></template>
          </section>

          <!-- Филиалы и представительства -->
          <section v-if="group==='owners' && showBranches" class="pr-tile" data-tile="branches" aria-labelledby="pr-branches-title">
            <h2 id="pr-branches-title" class="pr-tile__title">Филиалы и представительства</h2>
            <template v-if="branches.length">
              <ul class="pr-mini-list">
                <li v-for="(b, idx) in branches.slice(0, 3)" :key="idx" class="pr-mini-list__item">
                  <span class="pr-mini-list__title">{{ b.name || b.title || 'Филиал' }}</span>
                  <span v-if="b.address" class="pr-mini-list__meta">{{ b.address }}</span>
                </li>
              </ul>
            </template>
            <p v-else class="pr-compact">Филиалы и представительства не обнаружены</p>
            <button type="button" class="pr-linkbtn pr-see" @click="showTab('branches')">Филиалы и представительства ›</button>
          </section>
        </div>

        <!-- ПРАВАЯ КОЛОНКА -->
        <div class="pr-tiles__col pr-tiles__col--right">
          <!-- Арбитражные дела -->
          <section v-if="group==='claims'" class="pr-tile" data-tile="arbitr" aria-labelledby="pr-arb-title">
            <h2 id="pr-arb-title" class="pr-tile__title">Арбитражные дела</h2>
            <template v-if="courtsState === 'has-data'">
              <p class="pr-lead">Арбитражные дела с участием компании</p>
              <p class="pr-big-line">
                <strong>{{ courtsTotal ?? '—' }}</strong> {{ plural(courtsTotal ?? 0, 'дело', 'дела', 'дел') }}
                <template v-if="courtsAmount !== null"> на сумму <strong>{{ moneyText(courtsAmount) }}</strong></template>
              </p>
              <div class="pr-role-row">
                <span><strong>{{ courtsSummary.as_defendant ?? '—' }}</strong> Ответчик</span>
                <span><strong>{{ courtsSummary.as_plaintiff ?? '—' }}</strong> Истец</span>
                <span><strong>{{ courtsSummary.as_other ?? '—' }}</strong> Иные роли</span>
              </div>
              <ul v-if="courtsItems.length" class="pr-mini-list">
                <li v-for="(item, idx) in courtsItems" :key="`${item.case_no || idx}-${idx}`" class="pr-mini-list__item">
                  <span class="pr-mini-list__title">{{ item.case_no || 'Дело' }}</span>
                  <span class="pr-mini-list__meta">{{ courtRoleLabel(item.role) }}<template v-if="item.amount"> · {{ moneyText(item.amount) }}</template> · {{ item.status || '—' }}<template v-if="item.result"> · {{ item.result }}</template></span>
                </li>
              </ul>
              <button type="button" class="pr-linkbtn pr-see" @click="showTab('arbitration')">Все дела подробно ›</button>
            </template>
            <template v-else-if="courtsState === 'pro'">
              <div v-if="courtsMasks.length" class="pr-mask-grid">
                <div v-for="field in courtsMasks" :key="field.key" class="pr-mask-grid__item">
                  <span class="pr-mask-grid__label">{{ field.label }}</span>
                  <button type="button" class="pr-mask" @click="openMask(field, 'Арбитражные дела', courtsSec?.preview)" title="Доступно в полной версии. Нажмите, чтобы подключить.">{{ field.value }}</button>
                </div>
              </div>
              <p v-else class="pr-compact">Доступно в тарифе PRO</p>
              <button type="button" class="pr-linkbtn pr-see" @click="showTab('arbitration')">Подробнее ›</button>
            </template>
            <template v-else-if="courtsState === 'unavailable'">
              <p class="pr-compact pr-compact--bad">Источник недоступен</p>
            </template>
            <template v-else>
              <p class="pr-compact">Арбитражных дел не найдено</p>
              <button type="button" class="pr-linkbtn pr-see" @click="showTab('arbitration')">Подробнее ›</button>
            </template>
          </section>

          <!-- Суды общей юрисдикции -->
          <section v-if="group==='claims' && generalCourtsVisible" class="pr-tile" data-tile="sou" aria-labelledby="pr-sou-title">
            <h2 id="pr-sou-title" class="pr-tile__title">Суды общей юрисдикции</h2>
            <p class="pr-compact">Найдены сведения о делах в судах общей юрисдикции</p>
            <button type="button" class="pr-linkbtn pr-see" @click="showTab('courts-general')">Все дела подробно ›</button>
          </section>

          <!-- Связи -->
          <section v-if="group==='owners'" class="pr-tile" data-tile="connections" aria-labelledby="pr-rel-title">
            <h2 id="pr-rel-title" class="pr-tile__title">Связи</h2>
            <template v-if="relationState === 'has-data' && relationSection">
              <PartyRelationsSection :section="relationSection.section" :report="report" compact />
              <button type="button" class="pr-linkbtn pr-see" @click="showTab('relations')">Все связи ›</button>
            </template>
            <template v-else-if="relationState === 'pro'">
              <div v-if="relationMasks.length" class="pr-mask-grid">
                <div v-for="field in relationMasks" :key="field.key" class="pr-mask-grid__item">
                  <span class="pr-mask-grid__label">{{ field.label }}</span>
                  <button type="button" class="pr-mask" @click="openMask(field, 'Связи', relationSection?.section?.preview)" title="Доступно в полной версии. Нажмите, чтобы подключить.">{{ field.value }}</button>
                </div>
              </div>
              <p v-else class="pr-compact">Доступно в тарифе PRO</p>
              <button type="button" class="pr-linkbtn pr-see" @click="showTab('relations')">Подробнее ›</button>
            </template>
            <template v-else>
              <p class="pr-compact">Связей не найдено</p>
              <button type="button" class="pr-linkbtn pr-see" @click="showTab('relations')">Все связи ›</button>
            </template>
          </section>

          <!-- Налоги и сборы -->
          <section v-if="group==='assets'" class="pr-tile" data-tile="taxes" aria-labelledby="pr-tax-title">
            <h2 id="pr-tax-title" class="pr-tile__title">Налоги и сборы</h2>
            <template v-if="taxesState === 'has-data'">
              <p class="pr-lead">
                Найдены сведения о налогах и сборах<template v-if="taxCurrent?.year"> за {{ taxCurrent.year }} год</template>:
              </p>
              <div v-if="taxYears.length > 1" class="pr-year-select">
                <label for="summary-tax-year">Год</label>
                <select id="summary-tax-year" :value="selectedTaxYear ?? taxCurrent?.year ?? ''" @change="selectedTaxYear = Number(($event.target as HTMLSelectElement).value)">
                  <option v-for="y in taxYears" :key="y.year" :value="y.year">{{ y.year }}</option>
                </select>
              </div>
              <div class="pr-kpi pr-kpi--3">
                <div class="pr-kpi__item">
                  <div class="pr-kpi__stat-label">Налоги</div>
                  <div class="pr-kpi__num24">{{ taxOwn !== null ? moneyText(taxOwn) : '—' }}</div>
                </div>
                <div class="pr-kpi__item">
                  <div class="pr-kpi__stat-label">Взносы</div>
                  <div class="pr-kpi__num24">{{ taxContrib > 0 ? moneyText(taxContrib) : '—' }}</div>
                </div>
                <div class="pr-kpi__item">
                  <div class="pr-kpi__stat-label">Недоимка</div>
                  <div v-if="freeView" class="pr-kpi__num24">
                    <button type="button" class="pr-mask" @click="openFreeMask('Налоговая задолженность', taxesSec?.preview)" title="Доступно в полной версии. Нажмите, чтобы подключить.">░░░ руб.</button>
                  </div>
                  <div v-else class="pr-kpi__num24">{{ debtAmount !== null ? moneyText(debtAmount) : '—' }}</div>
                </div>
              </div>
              <dl v-if="taxByType.length && !freeView" class="pr-kv-rows">
                <div v-for="(item, idx) in taxByType.slice(0, 3)" :key="`${item.type || idx}-${idx}`" class="pr-kv-rows__row">
                  <dt>{{ item.type || item.name || 'Платёж' }}</dt>
                  <dd>{{ moneyText(item.amount) }}</dd>
                </div>
              </dl>
              <p v-if="freeView" class="pr-compact">
                Детализация по налогам и взносам доступна в PRO.
                <button type="button" class="pr-linkbtn" @click="openFreeMask('Налоги и сборы', taxesSec?.preview)">Подробнее ›</button>
              </p>
              <p v-if="taxesTotal !== null" class="pr-compact">Уплачено всего{{ taxesYear ? ` за ${taxesYear} год` : '' }}: {{ moneyText(taxesTotal) }}</p>
              <button type="button" class="pr-linkbtn pr-see" @click="showTab('taxes')">Подробнее по каждому налогу и взносу ›</button>
            </template>
            <template v-else-if="taxesState === 'pro'">
              <dl v-if="taxesPublic.length" class="pr-pub-list">
                <div v-for="f in taxesPublic" :key="f.key" class="pr-pub-list__row">
                  <dt>{{ f.label }}</dt><dd>{{ f.value }}</dd>
                </div>
              </dl>
              <div v-if="taxesMasks.length" class="pr-mask-grid">
                <div v-for="field in taxesMasks" :key="field.key" class="pr-mask-grid__item">
                  <span class="pr-mask-grid__label">{{ field.label }}</span>
                  <button type="button" class="pr-mask" @click="openMask(field, 'Налоги', taxesSec?.preview)" title="Доступно в полной версии. Нажмите, чтобы подключить.">{{ field.value }}</button>
                </div>
              </div>
              <p v-if="!taxesPublic.length && !taxesMasks.length" class="pr-compact">Доступно в тарифе PRO</p>
              <button type="button" class="pr-linkbtn pr-see" @click="showTab('taxes')">Подробнее ›</button>
            </template>
            <template v-else-if="taxesState === 'unavailable'">
              <p class="pr-compact pr-compact--bad">Источник недоступен</p>
              <button type="button" class="pr-linkbtn pr-see" @click="showTab('taxes')">Подробнее ›</button>
            </template>
            <template v-else>
              <p class="pr-compact">Нет данных</p>
              <button type="button" class="pr-linkbtn pr-see" @click="showTab('taxes')">Подробнее ›</button>
            </template>
          </section>

          <!-- Сообщения о сущфактах -->
          <section v-if="group==='business' && factsSec" class="pr-tile" data-tile="facts" aria-labelledby="pr-facts-title">
            <h2 id="pr-facts-title" class="pr-tile__title">Сообщения о сущфактах</h2>
            <template v-if="factsState === 'has-data'">
              <div class="pr-kpi pr-kpi--2">
                <div class="pr-kpi__item">
                  <div class="pr-kpi__stat-label">Сообщений</div>
                  <div class="pr-kpi__num24">{{ factsCount ?? '—' }}</div>
                </div>
              </div>
            </template>
            <template v-else-if="factsState === 'pro'">
              <p class="pr-lead">Доступно в тарифе PRO</p>
              <div v-if="factsMasks.length" class="pr-mask-grid">
                <div v-for="field in factsMasks" :key="field.key" class="pr-mask-grid__item">
                  <span class="pr-mask-grid__label">{{ field.label }}</span>
                  <button type="button" class="pr-mask" @click="openMask(field, 'Сущфакты', factsSec?.preview)" title="Доступно в полной версии. Нажмите, чтобы подключить.">{{ field.value }}</button>
                </div>
              </div>
              <button type="button" class="pr-linkbtn pr-see" @click="showTab('facts')">Подробнее ›</button>
            </template>
            <template v-else-if="factsState === 'unavailable'">
              <p class="pr-compact pr-compact--bad">Источник недоступен</p>
            </template>
            <template v-else><p class="pr-compact">Нет данных</p></template>
          </section>

          <!-- Лизинг -->
          <section v-if="group==='assets' && leasingSec" class="pr-tile" data-tile="leasing" aria-labelledby="pr-leasing-title">
            <h2 id="pr-leasing-title" class="pr-tile__title">Лизинг</h2>
            <template v-if="leasingState === 'has-data'">
              <p class="pr-lead">Договоры лизинга</p>
              <div class="pr-kpi pr-kpi--2">
                <div class="pr-kpi__item">
                  <div class="pr-kpi__stat-label">Договоров</div>
                  <div class="pr-kpi__num24">{{ leasingCount ?? '—' }}</div>
                </div>
              </div>
              <button type="button" class="pr-linkbtn pr-see" @click="showTab('leasing')">Подробнее ›</button>
            </template>
            <template v-else-if="leasingState === 'pro'">
              <p class="pr-lead">Доступно в тарифе PRO</p>
              <div v-if="leasingMasks.length" class="pr-mask-grid">
                <div v-for="field in leasingMasks" :key="field.key" class="pr-mask-grid__item">
                  <span class="pr-mask-grid__label">{{ field.label }}</span>
                  <button type="button" class="pr-mask" @click="openMask(field, 'Лизинг', leasingSec?.preview)" title="Доступно в полной версии. Нажмите, чтобы подключить.">{{ field.value }}</button>
                </div>
              </div>
              <button type="button" class="pr-linkbtn pr-see" @click="showTab('leasing')">Подробнее ›</button>
            </template>
            <template v-else-if="leasingState === 'unavailable'">
              <p class="pr-compact pr-compact--bad">Источник недоступен</p>
            </template>
            <template v-else><p class="pr-compact">Нет данных</p></template>
          </section>

          <!-- Залоги -->
          <section v-if="group==='assets' && pledgeSec" class="pr-tile" data-tile="pledge" aria-labelledby="pr-pledge-title">
            <h2 id="pr-pledge-title" class="pr-tile__title">Залоги</h2>
            <template v-if="pledgeState === 'has-data'">
              <p class="pr-compact">Сведения о залогах переданы</p>
              <button type="button" class="pr-linkbtn pr-see" @click="showTab('pledges')">Подробнее о залогах ›</button>
            </template>
            <template v-else-if="pledgeState === 'pro'">
              <p class="pr-lead">Доступно в тарифе PRO</p>
              <div v-if="pledgeMasks.length" class="pr-mask-grid">
                <div v-for="field in pledgeMasks" :key="field.key" class="pr-mask-grid__item">
                  <span class="pr-mask-grid__label">{{ field.label }}</span>
                  <button type="button" class="pr-mask" @click="openMask(field, 'Залоги', pledgeSec?.preview)" title="Доступно в полной версии. Нажмите, чтобы подключить.">{{ field.value }}</button>
                </div>
              </div>
              <button type="button" class="pr-linkbtn pr-see" @click="showTab('pledges')">Подробнее о залогах ›</button>
            </template>
            <template v-else-if="pledgeState === 'unavailable'">
              <p class="pr-compact pr-compact--bad">Источник недоступен</p>
            </template>
            <template v-else><p class="pr-compact">Нет данных</p></template>
          </section>

          <!-- Сотрудники и налоговый режим -->
          <section v-if="group==='business'" class="pr-tile" data-tile="headcount" aria-labelledby="pr-hc-title">
            <h2 id="pr-hc-title" class="pr-tile__title">Сотрудники и налоговый режим</h2>
            <template v-if="hcState === 'has-data'">
              <div class="pr-kpi pr-kpi--2">
                <div class="pr-kpi__item">
                  <div class="pr-kpi__stat-label">Среднесписочная численность<template v-if="hcData.year"> за {{ hcData.year }} год</template></div>
                  <div v-if="company.headcountMask" class="pr-kpi__num24">
                    <button type="button" class="pr-mask" @click="openFreeMask('Среднесписочная численность', egrulSec?.preview)" title="Доступно в полной версии. Нажмите, чтобы подключить.">{{ company.headcountMask }}</button>
                  </div>
                  <div v-else-if="company.headcountText" class="pr-kpi__num24" data-testid="headcount-value">{{ company.headcountText }}</div>
                  <div v-else class="pr-kpi__num24">—</div>
                </div>
                <div class="pr-kpi__item">
                  <div class="pr-kpi__stat-label">Среднемесячная зарплата</div>
                  <div v-if="company.salaryMask" class="pr-kpi__num24">
                    <button type="button" class="pr-mask" @click="openFreeMask('Среднемесячная зарплата', egrulSec?.preview)" title="Доступно в полной версии. Нажмите, чтобы подключить.">{{ company.salaryMask }}</button>
                  </div>
                  <div v-else-if="company.salaryText" class="pr-kpi__num24">{{ company.salaryText }}</div>
                  <div v-else class="pr-kpi__num24">—</div>
                </div>
              </div>
            </template>
            <template v-else-if="hcState === 'pro'">
              <p class="pr-lead">Доступно в тарифе PRO</p>
              <div v-if="headcountMasks.length" class="pr-mask-grid">
                <div v-for="field in headcountMasks" :key="field.key" class="pr-mask-grid__item">
                  <span class="pr-mask-grid__label">{{ field.label }}</span>
                  <button type="button" class="pr-mask" @click="openMask(field, 'Сотрудники', hcSec?.preview)" title="Доступно в полной версии. Нажмите, чтобы подключить.">{{ field.value }}</button>
                </div>
              </div>
            </template>
            <template v-else-if="hcState === 'unavailable'">
              <p class="pr-compact pr-compact--bad">Источник данных о сотрудниках недоступен</p>
            </template>
            <template v-else>
              <p class="pr-compact">Нет данных о сотрудниках</p>
            </template>
            <p v-if="company.taxMode" class="pr-text" data-testid="tax-mode">
              Специальный налоговый режим: {{ company.taxMode }}
            </p>
            <p v-else-if="company.taxModeMask" class="pr-text">
              Специальный налоговый режим:
              <button type="button" class="pr-mask" @click="openFreeMask('Специальный налоговый режим', egrulSec?.preview)" title="Доступно в полной версии. Нажмите, чтобы подключить.">{{ company.taxModeMask }}</button>
            </p>
            <button type="button" class="pr-linkbtn pr-see" @click="showTab('taxes')">Подробнее о сотрудниках и налогах ›</button>
          </section>

          <!-- Поддержка МСП -->
          <section v-if="group==='business' && supportSec" class="pr-tile" data-tile="msp_support" aria-labelledby="pr-support-title">
            <h2 id="pr-support-title" class="pr-tile__title">Поддержка МСП</h2>
            <template v-if="supportState === 'has-data'">
              <p class="pr-lead">Записей о поддержке МСП: {{ supportItems.length }}</p>
              <ul v-if="supportItems.length" class="pr-mini-list">
                <li v-for="(item, idx) in supportItems.slice(0, 3)" :key="`${item.title}-${idx}`" class="pr-mini-list__item">
                  <span class="pr-mini-list__title">{{ item.title }}</span>
                  <span class="pr-mini-list__meta">{{ [item.authority, item.status, item.date ? formatDateRu(item.date) : ''].filter(Boolean).join(' · ') }}</span>
                </li>
              </ul>
              <p v-else class="pr-compact">Записи о поддержке МСП не найдены</p>
            </template>
            <template v-else-if="supportState === 'pro'">
              <p class="pr-lead">Доступно в тарифе PRO</p>
              <div v-if="supportMasks.length" class="pr-mask-grid">
                <div v-for="field in supportMasks" :key="field.key" class="pr-mask-grid__item">
                  <span class="pr-mask-grid__label">{{ field.label }}</span>
                  <button type="button" class="pr-mask" @click="openMask(field, 'Поддержка МСП', supportSec?.preview)" title="Доступно в полной версии. Нажмите, чтобы подключить.">{{ field.value }}</button>
                </div>
              </div>
              <p v-else class="pr-compact">Доступно в тарифе PRO</p>
            </template>
            <template v-else-if="supportState === 'unavailable'">
              <p class="pr-compact pr-compact--bad">Источник поддержки МСП недоступен</p>
            </template>
            <template v-else>
              <p class="pr-compact">Записи о поддержке МСП не найдены</p>
            </template>
            <button type="button" class="pr-linkbtn pr-see" @click="showTab('taxes')">Подробнее о поддержке МСП ›</button>
          </section>

          <!-- Лицензии и СРО -->
          <section v-if="group==='business'" class="pr-tile" data-tile="licenses" aria-labelledby="pr-lic-title">
            <h2 id="pr-lic-title" class="pr-tile__title">Лицензии и СРО</h2>
            <template v-if="licensesAndSroState === 'has-data'">
              <template v-if="licensesState === 'has-data'">
                <p class="pr-lead">Лицензий: {{ licenseItems.length }}</p>
                <ul v-if="licenseItems.length" class="pr-mini-list">
                  <li v-for="(item, idx) in licenseItems.slice(0, 2)" :key="`${item.number || idx}-${idx}`" class="pr-mini-list__item">
                    <span class="pr-mini-list__title">{{ item.activity || 'Лицензия' }}{{ item.number ? ` · ${item.number}` : '' }}</span>
                    <span class="pr-mini-list__meta">{{ [item.authority, item.status].filter(Boolean).join(' · ') }}</span>
                  </li>
                </ul>
                <p v-else class="pr-compact">Лицензий не найдено</p>
              </template>
              <template v-if="registriesState === 'has-data'">
                <p class="pr-lead">Реестры и СРО: {{ registriesItems.length }}</p>
                <ul v-if="registriesItems.length" class="pr-mini-list">
                  <li v-for="(item, idx) in registriesItems.slice(0, 3)" :key="`sro-${idx}`" class="pr-mini-list__item">
                    <span class="pr-mini-list__title">{{ item.title || item.name || item.registry || 'Реестр' }}</span>
                    <span class="pr-mini-list__meta">{{ [item.registry, item.status, item.date ? formatDateRu(item.date) : ''].filter(Boolean).join(' · ') }}</span>
                  </li>
                </ul>
                <p v-else class="pr-compact">Записей в реестрах и СРО не найдено</p>
              </template>
              <template v-if="licensesState !== 'has-data' && registriesState !== 'has-data'">
                <p class="pr-compact">Нет данных о лицензиях и СРО</p>
              </template>
            </template>
            <template v-else-if="licensesAndSroState === 'pro'">
              <p class="pr-lead">Доступно в тарифе PRO</p>
              <div v-if="licensesSroMasks.length" class="pr-mask-grid">
                <div v-for="field in licensesSroMasks" :key="field.key" class="pr-mask-grid__item">
                  <span class="pr-mask-grid__label">{{ field.label }}</span>
                  <button type="button" class="pr-mask" @click="openMask(field, 'Лицензии и СРО', sec('licenses')?.preview || registriesSec?.preview)" title="Доступно в полной версии. Нажмите, чтобы подключить.">{{ field.value }}</button>
                </div>
              </div>
            </template>
            <template v-else-if="licensesAndSroState === 'unavailable'">
              <p class="pr-compact pr-compact--bad">Источник лицензий или реестров недоступен</p>
            </template>
            <template v-else><p class="pr-compact">Лицензии и записи СРО не найдены</p></template>
            <button type="button" class="pr-linkbtn pr-see" @click="showTab('licenses')">Подробнее о лицензиях и СРО ›</button>
          </section>
        </div>
      </div>

      <!-- ASIDE -->
      <aside class="pr-tiles__aside">
        <!-- Надёжность -->
        <section class="pr-tile" data-tile="reliability" aria-labelledby="pr-relb-title">
          <h2 id="pr-relb-title" class="pr-tile__title">Надёжность</h2>
          <template v-if="scoringScore !== null || scoringGrade || riskList.length">
            <div class="rating">
              <svg v-if="scoringScore !== null" viewBox="0 0 220 124" aria-hidden="true">
                <g v-for="i in 40" :key="i" :transform="`rotate(${(i-1)*180/39} 110 110)`">
                  <rect x="5" y="107.4" width="21" height="5.2" rx="2.6"
                    :fill="i > scoringScore*.4 ? '#e5eaf4' : i<12 ? '#fa5969' : i<28 ? '#ffae32' : '#00b88d'" />
                </g>
                <text x="110" y="93" text-anchor="middle" fill="currentColor" style="font:600 52px Rubik,sans-serif">{{ Math.round(scoringScore) }}</text>
                <text x="110" y="115" text-anchor="middle" fill="currentColor" font-size="14">из 100</text>
              </svg>
              <RiskBadge :level="riskLevel" :label="riskLabel" />
            </div>
            <p v-if="props.report.scoring?.summary" class="pr-text">{{ props.report.scoring.summary }}</p>
            <ul v-if="riskList.length" class="pr-risk-list">
              <li v-for="risk in riskList.slice(0, 3)" :key="`${risk.code}-${risk.message}`" class="pr-risk-list__item">
                <StatusBadge v-if="riskList.length>1" :label="riskSeverityLabel(risk.severity)" :tone="riskSeverityTone(risk.severity)" />
                <span>{{ risk.message }}</span>
              </li>
            </ul>
            <p v-else class="pr-text">Рисков не выявлено по доступным правилам.</p>
            <button type="button" class="pr-linkbtn pr-see" @click="showTab('reliability')">
              {{ riskList.length > 3 ? `Ещё ${riskList.length - 3} факторов ›` : 'Подробнее о надёжности ›' }}
            </button>
          </template>
          <template v-else>
            <p class="pr-compact">Нет данных для оценки надёжности</p>
          </template>
        </section>

        <!-- Реестры ФНС -->
        <section v-if="group==='profile'" class="pr-tile" data-tile="reesters" aria-labelledby="pr-reg-title">
          <h2 id="pr-reg-title" class="pr-tile__title">Реестры ФНС</h2>
          <template v-if="registriesState === 'has-data'">
            <template v-if="registriesItems.length">
              <ul class="pr-mini-list">
                <li v-for="(item, idx) in registriesItems.slice(0, 4)" :key="idx" class="pr-mini-list__item">
                  <span class="pr-mini-list__title">{{ item.title || item.name || item.registry || 'Реестр' }}</span>
                  <span class="pr-mini-list__meta">{{ [item.status, item.date ? formatDateRu(item.date) : ''].filter(Boolean).join(' · ') }}</span>
                </li>
              </ul>
            </template>
            <p v-else class="pr-compact">Записей не найдено</p>
          </template>
          <template v-else>
            <ul class="pr-reg-list">
              <li v-for="item in RUSPROFILE_REGISTRIES" :key="item" class="pr-reg-list__item">{{ item }}</li>
            </ul>
            <button type="button" class="pr-btn-sm" @click="openFreeMask('Реестры ФНС', registriesSec?.preview)">Проверить</button>
          </template>
        </section>

        <!-- Риски сотрудничества -->
        <section v-if="group==='claims'" class="pr-tile" data-tile="risks" aria-labelledby="pr-coop-title">
          <h2 id="pr-coop-title" class="pr-tile__title">Риски сотрудничества</h2>
          <ul class="pr-coop">
            <li v-for="row in coopRows" :key="row.key" class="pr-coop__item">
              <div class="pr-coop__title">{{ row.title }}</div>
              <div class="pr-coop__text" :class="{ 'pr-compact--bad': row.state === 'unavailable' }">{{ row.text }}</div>
              <button
                v-if="row.state !== 'has-data' && row.tab"
                type="button"
                class="pr-btn-sm"
                @click="showTab(row.tab)"
              >Проверить</button>
            </li>
          </ul>
        </section>

        <!-- События -->
        <section v-if="group==='profile'" class="pr-tile" data-tile="history" aria-labelledby="pr-events-title">
          <h2 id="pr-events-title" class="pr-tile__title">События</h2>
          <ul class="pr-event-counts">
            <li v-for="c in eventsCounts" :key="c.label" class="pr-event-counts__item">
              <span class="pr-event-counts__label">{{ c.label }}</span>
              <span class="pr-event-counts__num">{{ c.value === null ? '—' : formatNumberRu(c.value) }}</span>
            </li>
          </ul>
          <template v-if="eventsLatest.length">
            <div class="pr-subtitle pr-events__sub">Последние изменения:</div>
            <ul class="pr-history">
              <li v-for="(e, idx) in eventsLatest" :key="`${e.date}-${idx}`" class="pr-history__item">
                <div class="pr-history__date">{{ formatDateRu(e.date) }}</div>
                <div class="pr-history__desc">{{ e.description }}</div>
              </li>
            </ul>
          </template>
          <template v-else-if="eventsOverallState === 'pro'">
            <div v-if="eventsMasks.length" class="pr-mask-grid">
              <div v-for="field in eventsMasks" :key="field.key" class="pr-mask-grid__item">
                <span class="pr-mask-grid__label">{{ field.label }}</span>
                <button type="button" class="pr-mask" @click="openMask(field, 'История', eventsSec?.preview)" title="Доступно в полной версии. Нажмите, чтобы подключить.">{{ field.value }}</button>
              </div>
            </div>
            <p v-else class="pr-compact">Доступно в тарифе PRO</p>
          </template>
          <template v-else-if="eventsOverallState === 'unavailable'">
            <p class="pr-compact pr-compact--bad">Источник недоступен</p>
          </template>
          <template v-else>
            <p class="pr-compact">Изменений не найдено</p>
          </template>
          <button type="button" class="pr-linkbtn pr-see" @click="showTab('history')">Вся история ›</button>
        </section>

        <!-- Краткая справка -->
        <details v-if="group==='profile'" class="pr-tile pr-tile--compact" data-tile="resume">
          <summary>Краткая справка</summary>
          <p v-if="briefText" class="pr-text pr-text--light">{{ briefText }}</p>
          <p v-else class="pr-compact">Нет данных</p>
        </details>
      </aside>
    </div>
  </div>
</template>

<style scoped>
.pr-tiles {
  --pr-blue: var(--brand);
  --pr-ink: var(--desk-ink);
  --pr-text: var(--text);
  --pr-mute: var(--text-mute);
  --w-main: 74.544987%;
  display: flex;
  flex-direction: column;
  row-gap: 24px;
  min-width: 0;
  padding-bottom: 12px;
  color: var(--pr-text);
  font-family: var(--font-sans);
  font-size: 14px;
  line-height: 19px;
}
.pr-tile {
  min-width: 0;
  padding: 18px;
  border: 1px solid var(--desk-line);
  border-radius: var(--desk-radius);
  background: #fff;
  box-shadow: none;
}
.pr-tile--compact { padding-bottom: 14px; }
.pr-tile__title {
  margin: 0 0 8px;
  color: var(--pr-ink);
  font-family: var(--font-sans);
  font-size: 20px;
  font-weight: 500;
  line-height: 28px;
  letter-spacing: 0;
}
.pr-lead { margin: 0 0 16px; color: var(--pr-text); font-size: 14px; font-weight: 300; line-height: 19px; }
.pr-text { margin: 0 0 10px; color: var(--pr-text); font-size: 14px; font-weight: 300; line-height: 20px; overflow-wrap: anywhere; }
.pr-text--light { color: #35383b; }
.pr-compact { margin: 0 0 8px; color: var(--pr-text); font-size: 14px; font-weight: 300; line-height: 20px; overflow-wrap: anywhere; }
.pr-compact:last-child { margin-bottom: 0; }
.pr-compact--bad { color: #c62f2f; }
.pr-subtitle { margin: 16px 0 12px; color: var(--pr-text); font-size: 14px; font-weight: 500; line-height: 19px; }

/* ===== Полноширинная плитка компании ===== */
.pr-ci { padding-top: 12px; }
.pr-ci__cols {
  display: grid;
  grid-template-columns: minmax(0, 580fr) minmax(0, 420fr);
  column-gap: 24px;
  align-items: start;
}
.pr-ci__col { min-width: 0; }
.pr-ci__col--right { padding-left: 0; }
.pr-ci__grid2 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  column-gap: 20px;
  row-gap: 0;
  margin-bottom: 12px;
}
.pr-ci__row { min-width: 0; margin-bottom: 12px; }
.pr-ci__grid2 .pr-ci__row { margin-bottom: 14px; }
.pr-ci__row--section { margin-top: 14px; margin-bottom: 0; }
.pr-ci__label {
  margin: 0 0 5px;
  color: var(--text-mute);
  font-size: 13px;
  font-weight: 400;
  line-height: 19px;
}
.pr-ci__value {
  color: var(--pr-text);
  font-size: 14px;
  font-weight: 400;
  line-height: 19px;
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;
}
.pr-ci__value--light { font-weight: 300; line-height: 20px; }
.pr-ci__value--name { color: #346df1; }
.pr-ci__sub { margin-top: 1px; color: var(--pr-mute); font-size: 14px; font-weight: 300; line-height: 19px; }
.pr-ci__all-link { margin: -4px 0 10px; }
.pr-ci__inline-link { display: flex; margin-top: 5px; text-align: left; }
.pr-ci__mask { font-size: 14px; line-height: 20px; }
.pr-ci__actual { margin: 18px 0 0; padding-top: 12px; border-top: 1px solid #ececec; color: var(--pr-mute); font-size: 12px; font-weight: 300; line-height: 16px; }
.pr-codes { display: flex; flex-direction: column; gap: 2px; }
.pr-codes__item { color: var(--pr-text); font-size: 14px; font-weight: 300; line-height: 19px; }
.pr-contacts { display: flex; flex-direction: column; gap: 3px; margin: 0; padding: 0; list-style: none; }
.pr-counts {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 16px;
  margin: 0 0 10px;
  color: var(--pr-text);
  font-size: 13px;
  line-height: 18px;
}
.pr-contacts__item { color: var(--pr-text); font-size: 14px; font-weight: 300; line-height: 20px; overflow-wrap: anywhere; }
.pr-contacts__label { margin-right: 4px; color: var(--pr-mute); font-weight: 400; }

/* ===== Сетка: main (2 колонки) + aside ===== */
.pr-tiles__wrapper { display: flex; column-gap: 24px; min-width: 0; align-items: flex-start; }
.pr-tiles__main { display: flex; column-gap: 24px; width: var(--w-main); flex-shrink: 1; min-width: 0; align-items: flex-start; }
.pr-tiles__col { display: flex; flex-direction: column; row-gap: 24px; flex: 1 1 0; min-width: 0; }
.pr-tiles__aside { display: flex; flex-direction: column; row-gap: 24px; width: calc(100% - var(--w-main)); flex-shrink: 0; min-width: 0; }

/* ===== KPI / блоки ===== */
.pr-kpi { display: grid; column-gap: 16px; row-gap: 10px; margin: 0 0 14px; }
.pr-kpi--3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.pr-kpi--2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.pr-kpi__item { min-width: 0; }
.pr-kpi__label { margin-bottom: 4px; color: var(--pr-text); font-size: 14px; font-weight: 400; line-height: 19px; }
.pr-kpi__big { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 4px; }
.pr-kpi__num { color: var(--pr-text); font-size: 32px; font-weight: 500; line-height: 32px; letter-spacing: 0; font-variant-numeric: tabular-nums; }
.pr-kpi__unit { color: var(--pr-text); font-size: 14px; font-weight: 300; line-height: 19px; }
.pr-kpi__delta { margin-top: 3px; font-size: 14px; font-weight: 300; line-height: 19px; font-variant-numeric: tabular-nums; }
.pr-kpi__delta--up { color: #1f7a45; }
.pr-kpi__delta--down { color: #b42318; }
.pr-kpi__stat-label { margin: 0 0 3px; color: var(--pr-text); font-size: 14px; font-weight: 500; line-height: 19px; }
.pr-kpi__num24 { color: var(--pr-ink); font-size: 24px; font-weight: 500; line-height: 29px; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.pr-role-row { display: flex; flex-wrap: wrap; gap: 4px 20px; margin: 8px 0 12px; color: var(--pr-text); font-size: 14px; font-weight: 300; }
.pr-role-row strong { color: var(--pr-ink); font-weight: 500; }

.pr-link, .pr-linkbtn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: var(--pr-blue);
  font-family: var(--font-sans);
  font-size: 14px;
  font-weight: 400;
  line-height: 19px;
  text-align: left;
  text-decoration: none;
  cursor: pointer;
}
.pr-link:hover, .pr-linkbtn:hover { color: #2459d0; text-decoration: underline; text-underline-offset: 2px; }
.pr-link:focus-visible, .pr-linkbtn:focus-visible { outline: 2px solid var(--pr-blue); outline-offset: 2px; border-radius: 2px; }
.pr-see { margin-top: 12px; }
.pr-linkbtn, .pr-mask, .pr-outline-link__btn { min-height: 24px; }
.pr-mask {
  display: inline-block;
  margin: 0;
  padding: 0;
  border: 0;
  background: transparent;
  color: #346df1;
  font-family: var(--font-sans);
  font-size: inherit;
  font-weight: 300;
  line-height: inherit;
  letter-spacing: normal;
  text-align: left;
  cursor: pointer;
  overflow-wrap: anywhere;
}
.pr-mask:hover { text-decoration: underline; text-underline-offset: 2px; }
.pr-mask:focus-visible { outline: 2px solid var(--pr-blue); outline-offset: 2px; border-radius: 2px; }
.pr-mask--big { font-size: 20px; line-height: 26px; }
.pr-outline-link {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 14px;
  padding: 10px 12px;
  border: 1px solid #dedede;
  border-radius: 4px;
}
.pr-outline-link__btn {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--pr-blue);
  font: inherit;
  font-size: 13px;
  font-weight: 400;
  text-align: left;
  cursor: pointer;
}
.pr-outline-link__btn :deep(.iconify) { width: 16px; height: 16px; flex: none; }
.pr-outline-link__btn:hover { text-decoration: underline; text-underline-offset: 2px; }
.pr-outline-link__hint { flex: none; color: var(--pr-mute); font-size: 11px; letter-spacing: 0.04em; text-transform: uppercase; }
.pr-fin__chart { margin: 4px 0 8px; }
.pr-fin__chart :deep(.pfc) { margin: 0; }
.pr-kpi__locked { display: flex; align-items: center; min-height: 26px; }
.pr-kpi__lock-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: #9a9ea6;
  font-size: 20px;
  cursor: pointer;
}
.pr-kpi__lock-btn:hover { color: #346df1; background: #f4f7ff; }
.pr-kpi__lock-btn:focus-visible { outline: 2px solid #346df1; outline-offset: 2px; }
.pr-fin__chart { position: relative; }
.pr-fin__locked-chart { position: relative; display: flex; align-items: flex-end; gap: 12px; height: 164px; padding: 18px; border: 1px solid #ececec; border-radius: 4px; background: #fff; overflow: hidden; }
.pr-fin__locked-bar { flex: 1; min-height: 18px; border-radius: 4px 4px 0 0; background: linear-gradient(180deg, #e7edff, #cdd9ff); filter: blur(6px); }
.pr-fin__chart-lock { position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); }
.pr-fin__chart-lock {
  position: absolute;
  top: 50%;
  left: 50%;
  z-index: 2;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  padding: 0;
  border: 1px solid #cbd5f5;
  border-radius: 50%;
  background: #fff;
  color: #6c7aa5;
  font-size: 24px;
  box-shadow: 0 2px 10px rgba(15, 23, 42, 0.12);
  cursor: pointer;
  transform: translate(-50%, -50%);
}
.pr-fin__chart-lock:hover { color: #346df1; border-color: #346df1; }
.pr-fin__chart-lock:focus-visible { outline: 2px solid #346df1; outline-offset: 2px; }
.pr-fin__chart :deep(.pfc__plot) { min-height: 0; }

.pr-mask-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px 16px; margin: 0 0 8px; }
.pr-mask-grid__item { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.pr-mask-grid__label { color: var(--pr-mute); font-size: 12px; font-weight: 400; line-height: 16px; }
.pr-pub-list { display: flex; flex-direction: column; gap: 4px; margin: 0 0 10px; }
.pr-pub-list__row { display: flex; flex-wrap: wrap; gap: 2px 6px; font-size: 14px; line-height: 19px; }
.pr-pub-list__row dt { margin: 0; color: var(--pr-mute); font-weight: 400; }
.pr-pub-list__row dd { margin: 0; color: var(--pr-text); font-weight: 300; overflow-wrap: anywhere; }
.pr-kv-rows { display: flex; flex-direction: column; gap: 5px; margin: 0 0 10px; }
.pr-kv-rows__row { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 2px 12px; font-size: 14px; line-height: 19px; }
.pr-kv-rows__row dt { margin: 0; color: var(--pr-mute); font-weight: 300; }
.pr-kv-rows__row dd { margin: 0; color: var(--pr-text); font-weight: 400; font-variant-numeric: tabular-nums; }
.pr-big-line { margin: 0 0 8px; color: var(--pr-text); font-size: 14px; font-weight: 300; line-height: 20px; }
.pr-big-line strong { color: var(--pr-blue); font-size: 24px; font-weight: 500; line-height: 28px; }
.pr-mini-list { display: flex; flex-direction: column; gap: 8px; margin: 0 0 8px; padding: 0; list-style: none; }
.pr-mini-list__item { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.pr-mini-list__title { color: var(--pr-ink); font-size: 14px; font-weight: 500; line-height: 19px; overflow-wrap: anywhere; }
.pr-mini-list__meta { color: var(--pr-mute); font-size: 12px; font-weight: 300; line-height: 16px; overflow-wrap: anywhere; }
.pr-founders { display: flex; flex-direction: column; gap: 10px; margin: 0 0 8px; padding: 0; list-style: none; }
.pr-founders__item { min-width: 0; }
.pr-founders__name { margin-bottom: 4px; color: var(--pr-blue); font-size: 14px; font-weight: 400; line-height: 18px; }
.pr-founders__meta { color: var(--pr-text); font-size: 14px; font-weight: 300; line-height: 19px; }
.pr-year-select { display: flex; align-items: center; gap: 8px; margin: 0 0 10px; color: var(--pr-mute); font-size: 12px; }
.pr-year-select select { min-height: 32px; padding: 2px 8px; border: 1px solid #ccc; border-radius: 4px; background: #fff; color: var(--pr-text); font: inherit; font-size: 13px; }

/* ===== Aside: надёжность, реестры, риски, события, справка ===== */
.pr-reliability__head { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; margin-bottom: 10px; }
.pr-reliability__score { color: var(--pr-ink); font-size: 14px; font-weight: 500; line-height: 19px; font-variant-numeric: tabular-nums; }
.pr-risk-list { display: flex; flex-direction: column; gap: 7px; margin: 0 0 10px; padding: 0; list-style: none; }
.pr-risk-list__item { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 4px 8px; color: var(--pr-text); font-size: 13px; font-weight: 300; line-height: 18px; overflow-wrap: anywhere; }
.pr-coop { display: flex; flex-direction: column; gap: 16px; margin: 0; padding: 0; list-style: none; }
.pr-reg-list { display: flex; flex-direction: column; gap: 8px; margin: 0 0 10px; padding: 0; list-style: none; }
.pr-reg-list__item { position: relative; padding-left: 18px; color: #35383b; font-size: 13px; line-height: 18px; }
.pr-reg-list__item::before { content: '↗'; position: absolute; left: 0; top: 0; color: #346df1; font-size: 12px; }
.pr-coop__item { min-width: 0; }
.pr-coop__title { margin-bottom: 4px; color: var(--pr-ink); font-size: 14px; font-weight: 500; line-height: 19px; }
.pr-coop__text { margin-bottom: 6px; color: var(--pr-text); font-size: 14px; font-weight: 300; line-height: 19px; overflow-wrap: anywhere; }
.pr-btn-sm {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  margin-top: 2px;
  padding: 4px 8px;
  border: 0;
  border-radius: 4px;
  background: var(--pr-blue);
  color: #fff;
  font-family: var(--font-sans);
  font-size: 14px;
  font-weight: 400;
  line-height: 18px;
  cursor: pointer;
}
.pr-btn-sm:hover { background: #2459d0; }
.pr-btn-sm:focus-visible { outline: 2px solid var(--pr-blue); outline-offset: 2px; }
.pr-event-counts { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px 16px; margin: 0 0 12px; padding: 0; list-style: none; }
.pr-event-counts__item { display: flex; flex-direction: column; min-width: 0; }
.pr-event-counts__label { margin-bottom: 2px; color: var(--pr-text); font-size: 12px; font-weight: 500; line-height: 16px; }
.pr-event-counts__num { color: var(--pr-ink); font-size: 20px; font-weight: 500; line-height: 25px; font-variant-numeric: tabular-nums; }
.pr-events__sub { margin: 4px 0 8px; font-weight: 400; }
.pr-history { display: flex; flex-direction: column; gap: 10px; margin: 0 0 10px; padding: 0; list-style: none; }
.pr-history__item { min-width: 0; }
.pr-history__date { margin-bottom: 3px; color: var(--pr-ink); font-size: 14px; font-weight: 500; line-height: 18px; }
.pr-history__desc { color: var(--pr-text); font-size: 14px; font-weight: 300; line-height: 20px; overflow-wrap: anywhere; }

/* ===== Адаптив (как Rusprofile: 1119 / 767 / 1370) ===== */
@media (max-width: 1370px) {
  .pr-tiles { --w-main: calc(100% - 336px); }
  .pr-tiles__aside { width: 336px; }
  .pr-tiles__main { column-gap: 24px; }
  .pr-tiles__col { row-gap: 24px; }
}
@media (max-width: 1119px) {
  .pr-tiles { row-gap: 16px; padding-bottom: 16px; }
  .pr-tiles__main { width: 100%; column-gap: 16px; }
  .pr-tiles__col { row-gap: 16px; }
  .pr-tiles__aside { display: none; }
  .pr-ci__cols { grid-template-columns: minmax(0, 58fr) minmax(0, 42fr); }
}
@media (max-width: 767px) {
  .pr-tiles { row-gap: 8px; padding-bottom: 8px; }
  .pr-tiles__main { flex-direction: column; gap: 8px; width: 100%; }
  .pr-tiles__col { width: 100%; flex: none; row-gap: 8px; }
  .pr-ci__cols { grid-template-columns: minmax(0, 1fr); row-gap: 4px; }
  .pr-ci__grid2 { grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: 14px; }
  .pr-tile__title { font-size: 20px; line-height: 28px; }
  .pr-kpi__num { font-size: 26px; line-height: 28px; }
  .pr-outline-link { flex-wrap: wrap; }
}
@media (max-width: 640px) {
  .pr-tile[data-tile="connections"] :deep(.prg) { display: none; }
}
@media (max-width: 420px) {
  .pr-ci__grid2 { grid-template-columns: minmax(0, 1fr); }
  .pr-mask-grid { grid-template-columns: minmax(0, 1fr); }
  .pr-kpi--3 { grid-template-columns: repeat(3, minmax(0, 1fr)); column-gap: 10px; }
  .pr-kpi__num24 { font-size: 19px; line-height: 24px; }
  .pr-kpi__num { font-size: 23px; line-height: 25px; }
}
@media (prefers-reduced-motion: reduce) {
  .pr-link, .pr-linkbtn, .pr-mask, .pr-btn-sm { transition: none; }
}
.pr-tiles .pr-tile {
  border: 0; border-top: 1px solid var(--desk-line); border-radius: 0;
  padding: clamp(16px,1.5vw,22px); background: white; box-shadow: none;
}
.pr-tiles .pr-tile__title { font: 600 21px/1.25 var(--font-display); color: var(--desk-ink); margin-bottom: 16px; letter-spacing: -.025em; }
.pr-tiles .pr-ci__value { font: 500 15px/1.45 var(--font-sans); color: var(--desk-ink); }
.pr-tiles .pr-ci__label { font-size: 13px; margin-bottom: 2px; }
.pr-tiles .pr-linkbtn, .pr-tiles .pr-mask, .pr-tiles .pr-outline-link__btn { color: var(--brand); }
.pr-tiles .pr-kpi__num { font-variant-numeric: tabular-nums; color: var(--desk-ink); }
.pr-tiles .pr-tile[data-tile="reliability"] { border-top: 3px solid var(--desk-ink); }
.pr-tiles .pr-tiles__aside { display: flex; width: auto; min-width: 0; row-gap: 12px; }
.pr-tiles .pr-tiles__wrapper { display: contents; }
.pr-tiles .pr-tiles__main { width: auto; min-width: 0; gap: 12px; }
.pr-tiles .pr-tiles__col { gap: 12px; }
@media (min-width: 1024px) {
  .pr-tiles { display: grid; grid-template-columns: minmax(0,1fr) clamp(282px,25vw,340px); grid-template-rows: auto auto 1fr; gap: 12px 20px; align-items: start; }
  .pr-tiles .pr-tiles__aside { grid-column: 2; grid-row: 1/4; }
  .pr-tiles .pr-ci__cols { grid-template-columns: 1fr 1fr; gap: 32px; }
  .pr-tiles .pr-ci__col--right { border-left: 1px solid var(--desk-line); padding-left: 24px; }
}
@media (max-width: 1023px) {
  .pr-tiles { display: flex; flex-direction: column; gap: 12px; }
  .pr-tiles .pr-tiles__aside { display: contents; }
  .pr-tiles [data-tile="reliability"] { order: -1; }
}
.pr-tiles .pr-tile { border:0; border-radius:18px; padding:22px; min-width:0 }
.pr-tiles .pr-tile__title { font:500 20px/1.3 Rubik,var(--font-sans); letter-spacing:-.03em }
.pr-tiles .pr-tile[data-tile="reliability"] { border:0; display:flex; flex-direction:column; gap:12px }
.rating { display:grid; justify-items:center; gap:10px; margin:auto 0 }
.rating svg { width:min(100%,222px); color:var(--desk-ink) }
.pr-tiles [data-tile="reliability"] .pr-see { margin-top:auto; padding:12px; border-radius:12px; background:var(--brand-bg); text-align:center }
.full-finance { color:#80ecdd; display:flex; align-items:center; gap:6px; min-height:36px; cursor:pointer; font-weight:600 }
.full-finance:hover { text-decoration:underline }
.pr-tiles .pr-tiles__aside { display:contents }
.pr-tiles { gap:16px }
.summary-groups { display:flex; flex-wrap:wrap; gap:6px; background:white; padding:7px; border-radius:16px }
.summary-groups button { flex:auto; display:flex; align-items:center; justify-content:center; gap:8px; padding:8px 12px; min-height:44px; cursor:pointer; font:500 14px/1.3 var(--font-sans); color:var(--text-soft); border-radius:11px }
.summary-groups button:hover { background:var(--brand-bg) }
.summary-groups button[aria-pressed=true] { background:var(--desk-ink); color:white }
.summary-groups .iconify { font-size:18px }
.pr-tiles summary { cursor:pointer; font-weight:600 }
.pr-tiles .pr-tiles__main,.pr-tiles .pr-tiles__col { display:contents }
@media(min-width:900px) {
  .pr-tiles { display:grid; grid-template-columns:minmax(0,1fr) clamp(282px,23vw,358px); grid-template-rows:auto; align-items:start }
  .pr-tiles .pr-tiles__aside [data-tile="reliability"] { grid-column:2; grid-row:1; align-self:stretch }
  .pr-tiles:has(.overview-chart) .summary-groups { grid-column:1/-1 }
  .pr-tiles:not(:has(.overview-chart)) .summary-groups { grid-column:1; grid-row:1 }
  .pr-tiles:not(:has(.overview-chart)) .pr-tiles__aside [data-tile="reliability"] { grid-row:1/3 }
  .pr-tiles .pr-ci { grid-column:1; grid-row:span 2 }
  .pr-tiles:has(.overview-chart) [data-tile="reesters"] { grid-row:3/5; grid-column:2 }
  .pr-tiles [data-tile="history"] { grid-column:2 }
  .pr-tiles [data-tile="connections"],.pr-tiles [data-tile="arbitr"] { grid-column:1; grid-row:3/5 }
  .pr-tiles:not(:has(.overview-chart)) :is([data-tile="connections"],[data-tile="arbitr"]) { grid-row:auto }
  .pr-tiles [data-tile="resume"] { grid-column:1/-1 }
}
@media(max-width:899px) {
  .pr-tiles .overview-chart { order:-2 }
  .pr-tiles .pr-tile { padding:18px }
}
</style>
