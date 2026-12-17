<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  type PartyCheck,
  type PartyDictionaries,
  type PartySection,
  getMaskedFields,
  getPublicFields,
  getSection,
  groupState,
  navCountLabel,
  sectionCount,
  sectionState,
  sourceLabel,
  stateBadgeLabel,
  stateTone,
  formatCompactRub,
  formatDateRu,
  formatDateTimeRu,
  formatRubString,
  latestFinanceYear,
  normalizePartyReport,
} from '~/utils/party-report'
import type { PartyTabItem } from '~/components/PartyTabs.vue'

type LoadState = 'loading' | 'success' | 'error'

const route = useRoute()
const router = useRouter()
const { accessToken } = useAuth()

const state = ref<LoadState>('loading')
const report = ref<PartyCheck | null>(null)
const dictionaries = ref<PartyDictionaries>({})
let dictionariesLoaded = false
const errorTitle = ref('')
const errorMessage = ref('')
const errorHint = ref('')
const errorKind = ref<'bad' | 'not-found' | 'payment' | 'unavailable' | 'network' | 'timeout' | 'unknown'>('unknown')
const slowHint = ref(false)
const stickyDismissed = ref(false)

const hasLockedMaskedSections = computed(() => {
  const sections = report.value?.sections
  if (!sections) return false
  return Object.values(sections).some(section =>
    Boolean(section?.locked && getMaskedFields(section).length > 0),
  )
})
const showStickyPaywall = computed(() =>
  state.value === 'success' && hasLockedMaskedSections.value && !stickyDismissed.value,
)

let controller: AbortController | null = null
let requestSeq = 0

const companyId = computed(() => String(route.params.id ?? '').trim())

function parseIdentifier(value: string): { kind: 'inn' | 'ogrn'; value: string } | null {
  const digits = value.replace(/\s/g, '')
  if (/^\d{10}$/.test(digits) || /^\d{12}$/.test(digits)) return { kind: 'inn', value: digits }
  if (/^\d{13}$/.test(digits) || /^\d{15}$/.test(digits)) return { kind: 'ogrn', value: digits }
  return null
}

function setError(
  kind: typeof errorKind.value,
  title: string,
  message: string,
  hint: string,
) {
  errorKind.value = kind
  errorTitle.value = title
  errorMessage.value = message
  errorHint.value = hint
  state.value = 'error'
}

async function loadReport() {
  controller?.abort()
  const local = new AbortController()
  controller = local
  const seq = ++requestSeq

  report.value = null
  stickyDismissed.value = false
  slowHint.value = false
  state.value = 'loading'
  errorTitle.value = ''
  errorMessage.value = ''
  errorHint.value = ''

  const parsed = parseIdentifier(companyId.value)
  if (!parsed) {
    setError(
      'bad',
      'Проверьте номер',
      'В адресе указан некорректный идентификатор компании.',
      'ИНН компании содержит 10 цифр, ОГРН — 13. Вернитесь к поиску и укажите номер заново.',
    )
    return
  }

  const slowTimer = setTimeout(() => {
    if (seq === requestSeq && state.value === 'loading') slowHint.value = true
  }, 2500)
  let timedOut = false
  const timeout = setTimeout(() => {
    timedOut = true
    local.abort()
  }, 12000)

  try {
    const params = new URLSearchParams({ [parsed.kind]: parsed.value })
    const headers: Record<string, string> = { Accept: 'application/json' }
    if (accessToken.value) headers.Authorization = `Bearer ${accessToken.value}`
    let response: Response | null = null
    let json: any = null
    if (String(route.query.demo ?? '') === '1') {
      try {
        const demoResponse = await fetch(`/demo/party/${parsed.value}.json`, {
          headers: { Accept: 'application/json' },
          signal: local.signal,
        })
        if (demoResponse.ok) {
          response = demoResponse
          try {
            json = await demoResponse.json()
          } catch {
            json = null
          }
        }
      } catch {
        // при отсутствии демо-файла/сбое идём в обычный API
      }
    }
    if (!response) {
      response = await fetch(`/api/v1/party/check?${params.toString()}`, {
        headers,
        signal: local.signal,
      })
      try {
        json = await response.json()
      } catch {
        json = null
      }
    }

    if (!response.ok) {
      if (seq !== requestSeq) return
      const apiMessage = typeof json?.error?.message === 'string' ? json.error.message : ''
      if (response.status === 400) {
        setError(
          'bad',
          'Проверьте номер',
          apiMessage || 'Номер не прошёл проверку. Проверьте длину и контрольную сумму ИНН/ОГРН.',
          'ИНН компании содержит 10 цифр, ОГРН — 13. Вернитесь к поиску и укажите номер заново.',
        )
      } else if (response.status === 404) {
        setError(
          'not-found',
          'Компания не найдена',
          apiMessage || 'Компания с указанным ИНН/ОГРН не найдена в официальных реестрах.',
          'Проверьте ИНН/ОГРН или уточните название на странице поиска.',
        )
      } else if (response.status === 402) {
        setError(
          'payment',
          'Лимит проверок исчерпан',
          apiMessage || 'Превышен лимит проверок по текущему тарифу.',
          'Оформите подписку PRO или дождитесь следующего периода. Платные данные не раскрываются.',
        )
      } else if (response.status >= 500) {
        setError(
          'unavailable',
          'Источники временно недоступны',
          apiMessage || 'Официальные источники данных временно недоступны. Повторите запрос позже.',
          'Обычно доступ восстанавливается в течение нескольких минут.',
        )
      } else {
        setError(
          'unknown',
          'Не удалось получить отчёт',
          apiMessage || `Сервис вернул ошибку ${response.status}.`,
          'Попробуйте повторить запрос позже.',
        )
      }
      return
    }

    if (!json || json.success !== true || !json.data || !json.data.inn || !json.data.identity) {
      if (seq !== requestSeq) return
      setError(
        'unknown',
        'Не удалось разобрать ответ',
        'Сервис вернул ответ в неожиданном формате.',
        'Попробуйте повторить запрос позже.',
      )
      return
    }

    await loadDictionaries()
    if (seq !== requestSeq || local.signal.aborted) return
    report.value = normalizePartyReport(json.data as PartyCheck)
    state.value = 'success'
  } catch {
    if (seq !== requestSeq) return
    if (timedOut) {
      setError(
        'timeout',
        'Сервис отвечает слишком долго',
        'Не удалось получить отчёт за отведённое время.',
        'Попробуйте повторить запрос через несколько секунд.',
      )
      return
    }
    if (local.signal.aborted) return
    setError(
      'network',
      'Нет связи с сервисом',
      'Не удалось получить ответ от сервиса проверки.',
      'Проверьте подключение к интернету и повторите запрос.',
    )
  } finally {
    clearTimeout(slowTimer)
    clearTimeout(timeout)
  }
}

async function loadDictionaries() {
  if (dictionariesLoaded) return
  const names = ['okved2', 'okopf', 'okfs', 'bik', 'status_codes', 'gar']
  const entries = await Promise.all(names.map(async (name) => {
    try {
      const res = await fetch(`/api/v1/dictionaries/${name}`, { headers: { Accept: 'application/json' } })
      if (!res.ok) return [name, {}] as const
      const json: any = await res.json()
      const map: Record<string, string> = {}
      if (Array.isArray(json?.items)) {
        for (const item of json.items) {
          if (item && item.code !== undefined && item.label !== undefined) {
            map[String(item.code)] = String(item.label)
          }
        }
      }
      return [name, map] as const
    } catch {
      return [name, {}] as const
    }
  }))
  const next: PartyDictionaries = {}
  for (const [name, map] of entries) next[name] = map
  dictionaries.value = next
  dictionariesLoaded = true
}

function retry() {
  void loadReport()
}

onMounted(() => {
  void loadReport()
})

watch(companyId, (next, prev) => {
  if (next && next !== prev) void loadReport()
})

onBeforeUnmount(() => {
  requestSeq += 1
  controller?.abort()
})

/* ===== Вкладки в стиле Rusprofile ===== */

const TABS: PartyTabItem[] = [
  { id: 'summary', label: 'Сводка', icon: '' },
  { id: 'arbitration', label: 'Арбитраж', icon: '' },
  { id: 'finance', label: 'Финансы', icon: '' },
  { id: 'relations', label: 'Связи', icon: '' },
  { id: 'courts-general', label: 'Суды общей юрисдикции', icon: '' },
  { id: 'trademarks', label: 'Товарные знаки', icon: '' },
  { id: 'leasing', label: 'Лизинг', icon: '' },
  { id: 'facts', label: 'Cущфакты', icon: '' },
  { id: 'founders', label: 'Учредители', icon: '' },
  { id: 'reliability', label: 'Надежность', icon: '' },
  { id: 'sanctions', label: 'Санкции', icon: '' },
  { id: 'taxes', label: 'Налоги', icon: '' },
  { id: 'fssp', label: 'Исполнительные производства', icon: '' },
  { id: 'history', label: 'История', icon: '' },
  { id: 'requisites', label: 'Реквизиты', icon: '' },
  { id: 'activities', label: 'Виды деят.', icon: '' },
  { id: 'egrul', label: 'Выписка из ЕГРЮЛ', icon: '' },
  { id: 'changes', label: 'Отслеживать изменения', icon: '' },
]

const TAB_IDS = new Set(TABS.map(tab => tab.id))
const TAB_ALIASES: Record<string, string> = {
  risks: 'reliability',
  events: 'history',
  courts: 'arbitration',
  'courts-general': 'courts-general',
  'courts_general': 'courts-general',
  'courts-obshaya': 'courts-general',
  procurement: 'summary',
  contracts: 'summary',
  rnp: 'summary',
  inspections: 'summary',
  licenses: 'summary',
  branches: 'summary',
  pledges: 'summary',
  fssp: 'fssp',
  taxes: 'taxes',
  banking: 'reliability',
  bankruptcy: 'reliability',
  finance: 'finance',
  relations: 'relations',
  founders: 'founders',
  history: 'history',
  requisites: 'requisites',
  activities: 'activities',
  egrul: 'egrul',
  changes: 'changes',
}

const activeTab = ref('summary')

const relationsKeys = computed<string[]>(() => {
  const sections = report.value?.sections || {}
  if (sections.relations) return ['relations']
  const links = (sections as any).links
  if (links && !links.locked) return ['links']
  const keys = ['links', 'graph', 'affiliations', 'graph_risks'].filter(k => Boolean((sections as any)[k]))
  return keys.length ? keys : ['relations']
})

function normalizeTab(raw: unknown): string {
  const value = String(raw ?? '').trim().toLowerCase()
  if (!value) return ''
  if (TAB_IDS.has(value)) return value
  if (TAB_ALIASES[value] && TAB_IDS.has(TAB_ALIASES[value])) return TAB_ALIASES[value]
  return ''
}

function readTabFromLocation(): string {
  const queryTab = Array.isArray(route.query.tab) ? route.query.tab[0] : route.query.tab
  const fromQuery = normalizeTab(queryTab)
  if (fromQuery) return fromQuery
  if (import.meta.client) {
    const hash = decodeURIComponent(window.location.hash.replace(/^#/, ''))
    const fromHash = normalizeTab(hash)
    if (fromHash) return fromHash
  }
  return ''
}

function syncTabToUrl(id: string) {
  if (!import.meta.client) return
  const current = normalizeTab(Array.isArray(route.query.tab) ? route.query.tab[0] : route.query.tab)
  const currentHashTab = normalizeTab(window.location.hash.replace(/^#/, ''))
  if (current === id && !currentHashTab) return
  void router.replace({
    query: { ...route.query, tab: id },
    hash: '',
  })
}

function onTabChange(id: string) {
  if (id === 'changes') {
    void router.push('/monitoring')
    return
  }
  const normalized = normalizeTab(id) || 'summary'
  activeTab.value = normalized
  syncTabToUrl(normalized)
}

function goToTab(id: string) {
  onTabChange(id)
  if (import.meta.client) {
    nextTick(() => {
      document.getElementById(`tab-${id}`)?.focus({ preventScroll: true })
    })
  }
}

function onWindowHashChange() {
  const next = normalizeTab(window.location.hash.replace(/^#/, ''))
  if (next) onTabChange(next)
}

onMounted(() => {
  const initial = readTabFromLocation()
  if (initial) {
    activeTab.value = initial
    syncTabToUrl(initial)
  }
  window.addEventListener('hashchange', onWindowHashChange)
})

watch(() => route.query.tab, () => {
  const next = normalizeTab(Array.isArray(route.query.tab) ? route.query.tab[0] : route.query.tab)
  if (next && next !== activeTab.value) activeTab.value = next
})

onBeforeUnmount(() => {
  if (import.meta.client) window.removeEventListener('hashchange', onWindowHashChange)
})

function sectionFor(key: string): PartySection | null {
  return getSection(report.value, key)
}

function tabFromSectionKeys(keys: string[], overrideLabel?: string): { state: PartyTabItem['state']; countLabel?: string } {
  const current = report.value
  if (!current) return { state: 'no-data' }
  const members = keys.map(key => ({ key, section: sectionFor(key) }))
  const overall = groupState(members)
  if (overall !== 'has-data') {
    return { state: overall, countLabel: overrideLabel ?? (overall === 'pro' ? 'PRO' : undefined) }
  }
  const withData = members.find(m => sectionState(m.key, m.section) === 'has-data') ?? members[0]
  const label = navCountLabel(withData.key, withData.section, current, 'has-data')
  return { state: 'has-data', countLabel: overrideLabel ?? label }
}

const egrulSection = computed(() => getSection(report.value, 'egrul'))
const egrulData = computed<Record<string, any>>(() => egrulSection.value?.data || {})
const foundersCount = computed(() => {
  const founders = Array.isArray(egrulData.value.founders) ? egrulData.value.founders.length : 0
  const manager = egrulData.value.manager ? 1 : 0
  return founders + manager
})
const branchesCount = computed(() => Array.isArray(egrulData.value.branches) ? egrulData.value.branches.length : 0)
const activitiesCount = computed(() => {
  const extra = Array.isArray(egrulData.value.additionalOkved)
    ? egrulData.value.additionalOkved.length
    : (Array.isArray(egrulData.value.additional_okved) ? egrulData.value.additional_okved.length : 0)
  const main = egrulData.value.okved || report.value?.identity?.okved ? 1 : 0
  return main + extra
})

const courtsSection = computed<PartySection | null>(() => getSection(report.value, 'courts'))
const courtsMaskedFields = computed(() => getMaskedFields(courtsSection.value))
const courtsPublicFields = computed(() => getPublicFields(courtsSection.value))

function isGeneralCourtItem(item: Record<string, any>): boolean {
  const marker = `${item.court_type || item.type || item.court_system || item.court || ''}`.toLowerCase()
  return /общей|general|soyu|суд общей|районн|миров/.test(marker)
}

const courtsSplit = computed(() => {
  const section = courtsSection.value
  if (!section?.data) return { arbitration: section, general: null as PartySection | null, split: false }
  const data = section.data as Record<string, any>
  const items = Array.isArray(data.items) ? data.items : []
  const generalItems = items.filter(isGeneralCourtItem)
  const arbitrationItems = items.filter((item: Record<string, any>) => !isGeneralCourtItem(item))
  if (data.general && typeof data.general === 'object') {
    const generalSection: PartySection = {
      ...section,
      data: data.general,
    }
    return { arbitration: section, general: generalSection, split: true }
  }
  if (generalItems.length) {
    const generalSummary = data.general_summary || {
      total: generalItems.length,
      as_defendant: generalItems.filter((i: any) => String(i.role || '').toLowerCase() === 'defendant').length,
      as_plaintiff: generalItems.filter((i: any) => String(i.role || '').toLowerCase() === 'plaintiff').length,
      as_other: 0,
      total_amount: generalItems.reduce((sum: number, i: any) => sum + Number(i.amount || 0), 0),
    }
    const generalSection: PartySection = {
      ...section,
      data: { ...data, items: generalItems, summary: generalSummary },
    }
    const arbitrationSummary = arbitrationItems.length && items.length !== arbitrationItems.length
      ? {
          total: arbitrationItems.length,
          as_defendant: arbitrationItems.filter((i: any) => String(i.role || '').toLowerCase() === 'defendant').length,
          as_plaintiff: arbitrationItems.filter((i: any) => String(i.role || '').toLowerCase() === 'plaintiff').length,
          as_other: 0,
          total_amount: arbitrationItems.reduce((sum: number, i: any) => sum + Number(i.amount || 0), 0),
        }
      : data.summary
    const arbitrationSection: PartySection = {
      ...section,
      data: { ...data, items: arbitrationItems, summary: arbitrationSummary },
    }
    return { arbitration: arbitrationSection, general: generalSection, split: true }
  }
  return { arbitration: section, general: null as PartySection | null, split: false }
})

const generalCourtsState = computed(() => {
  const section = courtsSection.value
  if (!section) return 'no-data'
  // В locked-секции судов нет отдельного признака СОЮ — не дублируем вкладку
  // арбитража пустой/повторяющейся PRO-заглушкой.
  if (section.locked) return courtsSplit.value.general ? 'pro' : 'no-data'
  if (section.available === false) return 'unavailable'
  return courtsSplit.value.general ? sectionState('courts', courtsSplit.value.general) : 'no-data'
})

const extraSection = (keys: string[]): PartySection | null => {
  for (const key of keys) {
    const section = getSection(report.value, key)
    if (section) return section
  }
  return null
}

function extraTabState(keys: string[]): { state: PartyTabItem['state']; countLabel?: string } {
  const section = extraSection(keys)
  if (!section) return { state: 'no-data' }
  if (section.locked) return { state: 'pro', countLabel: 'PRO' }
  if (section.available === false) return { state: 'unavailable' }
  const data = section.data
  if (!data || typeof data !== 'object') return { state: 'no-data' }
  const obj = data as Record<string, any>
  const list = obj.items || obj.records || obj.matches || obj.events || obj.entries
  const count = Array.isArray(list)
    ? list.length
    : (typeof obj.count === 'number' ? obj.count : (typeof obj.total === 'number' ? obj.total : null))
  return { state: 'has-data', countLabel: count !== null ? String(count) : undefined }
}

const tabs = computed<PartyTabItem[]>(() => {
  const current = report.value
  if (!current) return TABS
  const meta = (id: string): { state: PartyTabItem['state']; countLabel?: string } => {
    switch (id) {
      case 'summary':
        return { state: 'has-data', countLabel: current.risks.length ? String(current.risks.length) : undefined }
      case 'arbitration': {
        const section = courtsSplit.value.arbitration
        const st = sectionState('courts', section)
        const count = st === 'has-data' ? sectionCount('courts', section, current) : null
        return { state: st, countLabel: st === 'has-data' ? (count !== null ? String(count) : undefined) : (st === 'pro' ? 'PRO' : undefined) }
      }
      case 'finance':
        return tabFromSectionKeys(['finance'])
      case 'relations': {
        const sections = report.value?.sections || {}
        const liveKeys = ['links', 'graph', 'affiliations', 'graph_risks'].filter(k => Boolean((sections as any)[k]))
        if (liveKeys.length && !sections.relations) {
          const firstKey = (sections as any).links && !(sections as any).links.locked ? 'links' : liveKeys[0]
          const first = (sections as any)[firstKey]
          const st = sectionState(firstKey, first)
          return { state: st, countLabel: st === 'pro' ? 'PRO' : undefined }
        }
        return tabFromSectionKeys(['relations'])
      }
      case 'courts-general':
        return { state: generalCourtsState.value }
      case 'trademarks':
        return extraTabState(['trademarks'])
      case 'pledges':
        return extraTabState(['pledges', 'zalogi', 'pledge'])
      case 'facts':
        return extraTabState(['sf', 'facts', 'essential_facts', 'sud_facts'])
      case 'founders': {
        const foundersSec = sectionFor('founders')
        if (foundersSec?.locked) return { state: 'pro', countLabel: 'PRO' }
        const st = sectionState('egrul', egrulSection.value)
        return {
          state: st,
          countLabel: st === 'has-data' ? String(foundersCount.value) : (st === 'pro' ? 'PRO' : undefined),
        }
      }
      case 'reliability': {
        const risks = sectionFor('risks')
        const st = sectionState('risks', risks)
        return { state: st, countLabel: st === 'has-data' ? String(current.risks.length) : (st === 'pro' ? 'PRO' : undefined) }
      }
      case 'sanctions':
        return extraTabState(['sanctions'])
      case 'taxes':
        return tabFromSectionKeys(['taxes', 'headcount', 'debt'])
      case 'procurement':
        return tabFromSectionKeys(['contracts', 'rnp'])
      case 'fssp':
        return tabFromSectionKeys(['fssp', 'enforcement'])
      case 'leasing':
        return extraTabState(['leasing'])
      case 'egrul':
        return tabFromSectionKeys(['egrul'])
      case 'changes':
        return { state: 'has-data' }
      case 'inspections':
        return tabFromSectionKeys(['inspections'])
      case 'licenses':
        return tabFromSectionKeys(['licenses', 'cbr', 'fns_licenses'])
      case 'branches': {
        const st = sectionState('egrul', egrulSection.value)
        return {
          state: st,
          countLabel: st === 'has-data' ? String(branchesCount.value) : (st === 'pro' ? 'PRO' : undefined),
        }
      }
      case 'history':
        return tabFromSectionKeys(['events', 'history'])
      case 'requisites':
        return tabFromSectionKeys(['egrul', 'msp', 'rosstat', 'registries'])
      case 'activities': {
        const st = sectionState('egrul', egrulSection.value)
        return {
          state: st,
          countLabel: st === 'has-data' ? String(activitiesCount.value) : (st === 'pro' ? 'PRO' : undefined),
        }
      }
      default:
        return { state: 'no-data' }
    }
  }
  return TABS.map(tab => ({ ...tab, ...meta(tab.id) }))
})

/**
 * В меню не показываем пустые разделы (нет данных/источник не подключён).
 * PRO-разделы с масками/публичными полями остаются — это паритет с эталоном.
 */
const visibleTabs = computed<PartyTabItem[]>(() => tabs.value)

const tabsSignature = computed(() => visibleTabs.value.map(tab => tab.id).join('|'))
watch(tabsSignature, () => {
  if (!visibleTabs.value.some(tab => tab.id === activeTab.value)) {
    activeTab.value = 'summary'
  }
}, { immediate: true })

/* ===== Сводка и графики ===== */

const financeSection = computed(() => getSection(report.value, 'finance'))

const revenuePoints = computed(() => {
  const years = financeSection.value?.data?.years
  if (!Array.isArray(years)) return []
  return years
    .filter((y: any) => y?.revenue !== null && y?.revenue !== undefined)
    .map((y: any) => ({ year: Number(y.year), value: Number(y.revenue) }))
    .filter(p => Number.isFinite(p.year) && Number.isFinite(p.value))
    .sort((a, b) => a.year - b.year)
})

const latestFinance = computed(() => latestFinanceYear(financeSection.value))

const summaryMetrics = computed(() => {
  const current = report.value
  if (!current) return []
  const metrics: Array<{ key: string; label: string; value: string; caption: string; state?: string }> = []

  const financeState = sectionState('finance', financeSection.value)
  const latest = latestFinance.value
  metrics.push({
    key: 'revenue',
    label: 'Выручка',
    value: financeState === 'has-data' && latest?.revenue !== null && latest?.revenue !== undefined
      ? formatCompactRub(Number(latest.revenue))
      : (financeState === 'pro' ? 'PRO' : financeState === 'unavailable' ? 'Источник недоступен' : 'Нет данных'),
    caption: latest?.year ? `за ${latest.year} год` : 'по данным ГИР БО',
    state: financeState,
  })
  metrics.push({
    key: 'profit',
    label: 'Прибыль',
    value: financeState === 'has-data' && latest?.profit !== null && latest?.profit !== undefined
      ? formatCompactRub(Number(latest.profit))
      : (financeState === 'pro' ? 'PRO' : financeState === 'unavailable' ? 'Источник недоступен' : 'Нет данных'),
    caption: latest?.year ? `за ${latest.year} год` : 'по данным ГИР БО',
    state: financeState,
  })

  const taxesSection = sectionFor('taxes')
  const taxesState = sectionState('taxes', taxesSection)
  const taxesTotal = taxesSection?.data?.total
  metrics.push({
    key: 'taxes',
    label: 'Налоги',
    value: taxesState === 'has-data' && taxesTotal !== null && taxesTotal !== undefined
      ? formatCompactRub(Number(taxesTotal))
      : (taxesState === 'pro' ? 'PRO' : taxesState === 'unavailable' ? 'Источник недоступен' : 'Нет данных'),
    caption: taxesSection?.data?.year ? `начислено за ${taxesSection.data.year}` : 'по данным ФНС',
    state: taxesState,
  })

  const headcountSection = sectionFor('headcount')
  const headcountState = sectionState('headcount', headcountSection)
  const count = headcountSection?.data?.count
  metrics.push({
    key: 'headcount',
    label: 'Численность',
    value: headcountState === 'has-data' && count !== null && count !== undefined
      ? `${new Intl.NumberFormat('ru-RU').format(Number(count))} чел.`
      : (headcountState === 'pro' ? 'PRO' : headcountState === 'unavailable' ? 'Источник недоступен' : 'Нет данных'),
    caption: headcountSection?.data?.year ? `за ${headcountSection.data.year} год` : 'среднесписочная',
    state: headcountState,
  })

  const risksSection = sectionFor('risks')
  const risksState = sectionState('risks', risksSection)
  metrics.push({
    key: 'risks',
    label: 'Факторы риска',
    value: risksState === 'has-data'
      ? (current.risks.length ? `${current.risks.length} ${current.risks.length === 1 ? 'фактор' : (current.risks.length < 5 ? 'фактора' : 'факторов')}` : 'Не выявлено')
      : (risksState === 'pro' ? 'PRO' : risksState === 'unavailable' ? 'Источник недоступен' : 'Нет данных'),
    caption: `уровень: ${({ LOW: 'низкий', MEDIUM: 'средний', HIGH: 'высокий', INFO: 'информационный' } as Record<string, string>)[current.risk_level] || current.risk_level || '—'}`,
    state: risksState,
  })

  const scoring = current.scoring
  metrics.push({
    key: 'scoring',
    label: 'Оценка надёжности',
    value: scoring && (scoring.score !== null && scoring.score !== undefined)
      ? `${scoring.grade ? `${scoring.grade} · ` : ''}${Math.round(Number(scoring.score))}/100`
      : (scoring?.grade ? String(scoring.grade) : 'Нет данных'),
    caption: scoring?.grade ? 'интегральная оценка' : 'скоринг не рассчитан',
    state: scoring ? 'has-data' : 'no-data',
  })

  return metrics
})

interface FallbackEvent {
  date: string
  type: string
  title: string
  source: string
}

const fallbackEvents = computed<FallbackEvent[]>(() => {
  const current = report.value
  if (!current) return []
  const eventsSection = sectionFor('events')
  const items = Array.isArray(eventsSection?.data?.items) ? eventsSection.data.items : []
  if (items.length) {
    return items.map((item: any) => ({
      date: String(item.date || item.event_date || item.created_at || ''),
      type: String(item.type || item.kind || item.event_type || 'Событие'),
      title: String(item.title || item.event || item.description || item.message || 'Событие'),
      source: item.source ? sourceLabel(item.source) : '',
    }))
  }
  const historySection = sectionFor('history')
  const historyEvents = Array.isArray(historySection?.data?.events) ? historySection.data.events : []
  const history = historyEvents.length
    ? historyEvents
    : (Array.isArray(egrulData.value.history) ? egrulData.value.history : [])
  return history.map((item: any) => ({
    date: String(item.date || item.event_date || ''),
    type: String(item.type || 'Событие'),
    title: String(item.description || item.title || item.event || 'Событие'),
    source: item.source ? sourceLabel(item.source) : 'ЕГРЮЛ',
  }))
})

const eventsOverride = computed<Record<string, PartySection> | undefined>(() => {
  const current = report.value
  if (!current) return undefined
  const existing = getSection(current, 'events')
  if (existing && sectionState('events', existing) === 'has-data') return undefined
  if (existing?.locked || existing?.available === false) return undefined
  const items = fallbackEvents.value
  if (!items.length) return undefined
  return {
    events: {
      available: true,
      locked: false,
      source: existing?.source || 'egrul',
      updated_at: existing?.updated_at || null,
      as_of: existing?.as_of || null,
      data: { items },
    },
  }
})

const visibleSummaryMetrics = computed(() => {
  const active = summaryMetrics.value.filter(metric => metric.state === 'has-data' || metric.state === 'pro')
  return active.length ? active : summaryMetrics.value
})

const latestEvents = computed(() =>
  [...fallbackEvents.value]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 5)
    .map(event => ({
      date: event.date,
      type: event.type,
      text: event.title,
      source: event.source,
    })),
)

const scoringData = computed<Record<string, any>>(() => {
  const fromReport = report.value?.scoring
  const fromSection = getSection(report.value, 'scoring')?.data
  return (fromReport || fromSection || {}) as Record<string, any>
})

const scoringFactors = computed<Array<Record<string, any>>>(() => {
  const d = scoringData.value
  const list = Array.isArray(d.factors) ? d.factors : []
  return list.slice(0, 20)
})

const scoringSectionLocked = computed(() => {
  const section = getSection(report.value, 'scoring')
  return Boolean(section?.locked)
})

const hasScoringData = computed(() => {
  const d = scoringData.value
  return Boolean(
    (d.score !== undefined && d.score !== null)
    || d.summary
    || d.grade
    || (Array.isArray(d.factors) && d.factors.length),
  )
})

/* ===== Источники ===== */

const sourcesState = computed(() => (report.value?.sources?.length ? 'has-data' : 'no-data') as const)

const SHORT_SOURCES: Record<string, string> = {
  egrul: 'ЕГРЮЛ',
  msp: 'МСП',
  bfo: 'ГИР БО',
  paytax: 'ФНС',
  sshr: 'Росстат',
  debtam: 'ФНС',
  kad: 'КАД',
  fssp: 'ФССП',
  fedresurs: 'Федресурс',
  erp: 'ЕРП',
  eis: 'ЕИС',
  rnp: 'РНП',
  cbr: 'ЦБ РФ',
  licenses: 'Лицензии',
  rosstat: 'Росстат',
  registries: 'Реестры',
  rules: 'Правила',
  fns_opendata: 'ФНС',
}

function sourceShortLabel(source?: string | null): string {
  if (!source) return 'Источник'
  return SHORT_SOURCES[source.toLowerCase()] || sourceLabel(source)
}

function formatRub(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—'
  return formatRubString(value)
}

function financeYearValue(year: Record<string, any> | null, key: string): string {
  if (!year) return 'Нет данных'
  const value = year[key]
  if (value === null || value === undefined) return 'Нет данных'
  return formatRubString(value)
}

/* ===== Дополнительные вычисляемые поля для шаблона ===== */
const hasRevenueChart = computed(() => revenuePoints.value.length > 0)
const risksState = computed(() => sectionState('risks', sectionFor('risks')))
const riskList = computed(() => report.value?.risks || [])
</script>

<template>
  <div class="rp" :class="{ 'rp--sticky-offset': showStickyPaywall }">
    <div class="container">
      <nav class="rp-crumbs" aria-label="Навигация к поиску">
        <NuxtLink to="/" class="rp-back">
          <UIcon name="i-lucide-arrow-left" aria-hidden="true" />
          К поиску компаний
        </NuxtLink>
      </nav>

      <div v-if="state === 'loading'" class="rp-state">
        <LoadingSkeleton variant="card" :rows="5" label="Загружаем отчёт по компании…" />
        <p class="rp-loading-text" role="status" aria-live="polite">
          {{ slowHint
            ? 'Запрос занимает больше времени, чем обычно. Продолжаем проверку…'
            : 'Загружаем данные из официальных реестров…' }}
        </p>
      </div>

      <ErrorState
        v-else-if="state === 'error'"
        :title="errorTitle"
        :message="errorMessage"
        :hint="errorHint"
        retry-label="Повторить"
        :show-retry="errorKind !== 'bad' && errorKind !== 'not-found' && errorKind !== 'payment'"
        @retry="retry"
      >
        <NuxtLink to="/" class="rp-btn rp-btn--secondary">Вернуться к поиску</NuxtLink>
        <NuxtLink v-if="errorKind === 'payment'" to="/pricing" class="rp-btn rp-btn--primary">Тарифы и PRO</NuxtLink>
      </ErrorState>

      <div v-else-if="state === 'success' && report" class="rp-report">
        <PartyReportHero :report="report" />

        <PartyTabs :items="visibleTabs" :model-value="activeTab" @update:model-value="onTabChange" />

        <div
          :id="`panel-${activeTab}`"
          class="rp-tabpanel"
          role="tabpanel"
          :aria-labelledby="`tab-${activeTab}`"
          tabindex="0"
        >
          <!-- Сводка -->
          <div v-if="activeTab === 'summary'" class="rp-summary">
            <PartySummaryTiles :report="report" />

            <section class="rp-card" aria-labelledby="rp-metrics-title">
              <div class="rp-card__head">
                <h2 id="rp-metrics-title" class="rp-card__title">
                  <UIcon name="i-lucide-layout-dashboard" aria-hidden="true" />
                  <span>Ключевые показатели</span>
                </h2>
              </div>
              <ul class="rp-metrics">
                <li
                  v-for="metric in visibleSummaryMetrics"
                  :key="metric.key"
                  class="rp-metric"
                  :class="metric.state && metric.state !== 'has-data' ? 'rp-metric--muted' : ''"
                >
                  <span class="rp-metric__label">{{ metric.label }}</span>
                  <span class="rp-metric__value">{{ metric.value }}</span>
                  <span class="rp-metric__caption">{{ metric.caption }}</span>
                </li>
              </ul>
            </section>

            <div class="rp-summary-grid" :class="{ 'rp-summary-grid--single': !hasRevenueChart }">
              <section v-if="hasRevenueChart" class="rp-card" aria-labelledby="rp-mini-chart-title">
                <div class="rp-card__head">
                  <h2 id="rp-mini-chart-title" class="rp-card__title">
                    <UIcon name="i-lucide-trending-up" aria-hidden="true" />
                    <span>Динамика выручки</span>
                  </h2>
                  <button type="button" class="rp-linkbtn" @click="goToTab('finance')">
                    Все финансы
                    <UIcon name="i-lucide-arrow-right" aria-hidden="true" />
                  </button>
                </div>
                <PartyFinanceChart
                  v-if="hasRevenueChart"
                  id="summary-chart-revenue"
                  title="Выручка, ₽"
                  unit="RUB"
                  :points="revenuePoints"
                  compact
                />
                <PartyNoDataNote
                  v-else
                  text="Нет данных для графика"
                  :reason="sectionFor('finance')?.error || 'Бухгалтерская отчётность в ГИР БО не найдена'"
                />
                <dl v-if="latestFinance" class="rp-mini-kv">
                  <div>
                    <dt>Выручка за {{ latestFinance.year }}</dt>
                    <dd>{{ financeYearValue(latestFinance, 'revenue') }}</dd>
                  </div>
                  <div>
                    <dt>Прибыль за {{ latestFinance.year }}</dt>
                    <dd>{{ financeYearValue(latestFinance, 'profit') }}</dd>
                  </div>
                </dl>
              </section>

              <section class="rp-card" aria-labelledby="rp-summary-risks-title">
                <div class="rp-card__head">
                  <h2 id="rp-summary-risks-title" class="rp-card__title">
                    <UIcon name="i-lucide-shield-check" aria-hidden="true" />
                    <span>Риски и надёжность</span>
                  </h2>
                  <button type="button" class="rp-linkbtn" @click="goToTab('reliability')">
                    Подробнее
                    <UIcon name="i-lucide-arrow-right" aria-hidden="true" />
                  </button>
                </div>
                <div class="rp-risk-summary">
                  <p class="rp-risk-summary__line">
                    <RiskBadge
                      :level="report.risk_level === 'LOW' ? 'low' : report.risk_level === 'MEDIUM' ? 'medium' : report.risk_level === 'HIGH' ? 'high' : 'unknown'"
                      :label="report.risk_level === 'LOW' ? 'Низкий риск' : report.risk_level === 'MEDIUM' ? 'Средний риск' : report.risk_level === 'HIGH' ? 'Высокий риск' : 'Недостаточно данных'"
                      :score="report.scoring?.score ?? null"
                    />
                    <StatusBadge
                      v-if="report.scoring?.grade"
                      :label="`Оценка ${report.scoring.grade}${report.scoring.score !== null && report.scoring.score !== undefined ? ` · ${Math.round(Number(report.scoring.score))}/100` : ''}`"
                      tone="brand"
                    />
                  </p>
                  <ul v-if="riskList.length" class="rp-risk-list">
                    <li v-for="risk in riskList.slice(0, 4)" :key="risk.code + risk.message" class="rp-risk-item">
                      <StatusBadge
                        :label="risk.severity === 'HIGH' ? 'Высокий' : risk.severity === 'MEDIUM' ? 'Средний' : risk.severity === 'LOW' ? 'Низкий' : 'Инфо'"
                        :tone="risk.severity === 'HIGH' ? 'bad' : risk.severity === 'MEDIUM' ? 'warn' : 'neutral'"
                      />
                      <span>{{ risk.message }}</span>
                    </li>
                  </ul>
                  <PartyNoDataNote
                    v-else-if="risksState !== 'has-data'"
                    :text="risksState === 'pro' ? 'Доступно в PRO' : risksState === 'unavailable' ? 'Источник недоступен' : 'Нет данных'"
                    :reason="sectionFor('risks')?.error || 'Оценка рисков не передана'"
                  />
                  <p v-else class="rp-risk-summary__ok">Рисков не выявлено по доступным правилам.</p>
                </div>
              </section>
            </div>

            <section v-if="latestEvents.length" class="rp-card" aria-labelledby="rp-latest-events-title">
              <div class="rp-card__head">
                <h2 id="rp-latest-events-title" class="rp-card__title">
                  <UIcon name="i-lucide-history" aria-hidden="true" />
                  <span>Последние события</span>
                </h2>
                <button type="button" class="rp-linkbtn" @click="goToTab('history')">
                  Вся история
                  <UIcon name="i-lucide-arrow-right" aria-hidden="true" />
                </button>
              </div>
              <ul v-if="latestEvents.length" class="rp-events">
                <li v-for="(event, idx) in latestEvents" :key="`${event.date}-${idx}`" class="rp-event">
                  <span class="rp-event__date">{{ formatDateRu(event.date) }}</span>
                  <StatusBadge :label="event.type" tone="neutral" />
                  <span class="rp-event__text">{{ event.text }}</span>
                </li>
              </ul>
              <PartyNoDataNote v-else text="Событий не найдено" reason="В подключённых источниках история событий отсутствует" />
            </section>
            <div class="rp-summary-extra">
              <PartyReportSection id="summary-procurement" title="Госзакупки" :keys="['contracts', 'rnp']" :report="report" :dictionaries="dictionaries" />
              <PartyReportSection id="summary-inspections" title="Проверки" :keys="['inspections']" :report="report" :dictionaries="dictionaries" />
              <PartyReportSection id="summary-licenses" title="Лицензии" :keys="['licenses', 'cbr']" :report="report" :dictionaries="dictionaries" />
              <PartyReportSection id="summary-pledges" title="Залоги" :keys="['pledges']" :report="report" :dictionaries="dictionaries" />
              <PartyBranchesSection :report="report" />
            </div>
          </div>

          <!-- Арбитраж -->
          <div v-else-if="activeTab === 'arbitration'" class="rp-tab-body">
            <template v-if="courtsSection">
              <template v-if="courtsSection.locked">
                <PartyMaskedFields
                  v-if="courtsMaskedFields.length"
                  :fields="courtsMaskedFields"
                  :public-fields="courtsPublicFields"
                  section-title="Арбитражные дела"
                  :preview="courtsSection.preview"
                />
                <PartyPaywallCard
                  v-else
                  title="Арбитражные дела"
                  :preview="courtsSection.preview || 'Раздел доступен в тарифе PRO.'"
                  upgrade-url="/pricing"
                  variant="table"
                  compact
                />
              </template>
              <template v-else-if="courtsSection.available === false">
                <PartyNoDataNote text="Источник недоступен" :reason="courtsSection.error || 'повторите проверку позже'" />
              </template>
              <PartyReportSection
                v-else
                id="courts"
                title="Арбитражные дела"
                :keys="['courts']"
                :report="report"
                :dictionaries="dictionaries"
              />
            </template>
            <PartyNoDataNote v-else text="Нет данных по источнику" reason="Арбитражные дела в отчёте не переданы" />
          </div>

          <!-- Финансы -->
          <div v-else-if="activeTab === 'finance'" class="rp-tab-body">
            <PartyReportSection
              id="finance"
              title="Финансы"
              :keys="['finance']"
              :report="report"
              :dictionaries="dictionaries"
            />
          </div>

          <!-- Связи -->
          <div v-else-if="activeTab === 'relations'" class="rp-tab-body">
            <PartyReportSection
              id="relations"
              title="Связи"
              :keys="relationsKeys"
              :report="report"
              :dictionaries="dictionaries"
            />
          </div>

          <!-- Суды общей юрисдикции -->
          <div v-else-if="activeTab === 'courts-general'" class="rp-tab-body">
            <template v-if="courtsSection?.locked">
              <PartyMaskedFields
                v-if="courtsMaskedFields.length"
                :fields="courtsMaskedFields"
                :public-fields="courtsPublicFields"
                section-title="Суды общей юрисдикции"
                :preview="courtsSection.preview"
              />
              <PartyPaywallCard
                v-else
                title="Суды общей юрисдикции"
                :preview="courtsSection.preview || 'Раздел доступен в тарифе PRO.'"
                upgrade-url="/pricing"
                variant="table"
                compact
              />
            </template>
            <template v-else-if="courtsSection?.available === false">
              <PartyNoDataNote text="Источник недоступен" :reason="courtsSection.error || 'повторите проверку позже'" />
            </template>
            <template v-else-if="courtsSplit.general">
              <section id="courts-general" class="rp-card" tabindex="-1" aria-labelledby="rp-general-courts-data-title">
                <div class="rp-card__head">
                  <h2 id="rp-general-courts-data-title" class="rp-card__title">
                    <UIcon name="i-lucide-scale" aria-hidden="true" />
                    Суды общей юрисдикции
                  </h2>
                  <StatusBadge label="Есть данные" tone="ok" />
                </div>
                <PartyCourtsSection :section="courtsSplit.general" />
              </section>
            </template>
            <section v-else class="rp-card" aria-labelledby="rp-general-courts-title">
              <div class="rp-card__head">
                <h2 id="rp-general-courts-title" class="rp-card__title">
                  <UIcon name="i-lucide-scale" aria-hidden="true" />
                  Суды общей юрисдикции
                </h2>
                <StatusBadge label="Нет данных" tone="neutral" />
              </div>
              <PartyNoDataNote
                text="Нет данных по источнику"
                reason="Сведения о делах в судах общей юрисдикции не входят в подключённый источник КАД.Арбитр"
              />
            </section>
          </div>

          <!-- Товарные знаки -->
          <div v-else-if="activeTab === 'trademarks'" class="rp-tab-body">
            <PartySourceSection
              id="trademarks"
              title="Товарные знаки"
              icon="i-lucide-badge"
              :section-keys="['trademarks']"
              :report="report"
              no-data-text="Нет данных по источнику"
              no-data-reason-text="Сведения Роспатента о товарных знаках не переданы в отчёте"
            />
          </div>

          <!-- Залоги -->
          <div v-else-if="activeTab === 'pledges'" class="rp-tab-body">
            <PartySourceSection
              id="pledges"
              title="Залоги"
              icon="i-lucide-landmark"
              :section-keys="['pledges', 'zalogi', 'pledge']"
              :report="report"
              no-data-text="Нет данных по источнику"
              no-data-reason-text="Сведения о залогах (Федресурс / нотариат) не переданы в отчёте"
            />
          </div>

          <!-- Сущфакты -->
          <div v-else-if="activeTab === 'facts'" class="rp-tab-body">
            <PartySourceSection
              id="facts"
              title="Сущфакты"
              icon="i-lucide-file-check"
              :section-keys="['sf', 'facts', 'essential_facts', 'sud_facts']"
              :report="report"
              no-data-text="Нет данных по источнику"
              no-data-reason-text="Существенные факты (Федресурс) не переданы в отчёте"
            />
          </div>

          <!-- Учредители -->
          <div v-else-if="activeTab === 'founders'" class="rp-tab-body">
            <PartyFoundersSection :report="report" />
          </div>

          <!-- Надёжность -->
          <div v-else-if="activeTab === 'reliability'" class="rp-tab-body">
            <section v-if="hasScoringData" class="rp-card" aria-labelledby="rp-scoring-title">
              <div class="rp-card__head">
                <h2 id="rp-scoring-title" class="rp-card__title">
                  <UIcon name="i-lucide-gauge" aria-hidden="true" />
                  <span>Скоринг надёжности</span>
                </h2>
                <StatusBadge
                  :label="scoringData.score !== undefined && scoringData.score !== null ? `Оценка ${scoringData.grade || ''} · ${scoringData.score}/100` : 'Нет данных'"
                  :tone="scoringData.score !== undefined && scoringData.score !== null ? 'ok' : 'neutral'"
                />
              </div>
              <p v-if="scoringData.summary" class="rp-scoring-summary">{{ scoringData.summary }}</p>
              <div v-if="scoringData.score !== undefined && scoringData.score !== null" class="rp-score-bar" role="img" :aria-label="`Оценка надёжности ${scoringData.score} из 100`">
                <span class="rp-score-bar__fill" :style="{ width: `${Math.max(0, Math.min(100, Number(scoringData.score)))}%` }" />
              </div>
              <ul v-if="scoringFactors.length" class="rp-factors">
                <li v-for="(factor, idx) in scoringFactors" :key="`${factor.code || idx}-${idx}`" class="rp-factor-item">
                  <StatusBadge
                    :label="factor.severity === 'HIGH' ? 'Высокий' : factor.severity === 'MEDIUM' ? 'Средний' : factor.severity === 'LOW' ? 'Низкий' : 'Инфо'"
                    :tone="factor.severity === 'HIGH' ? 'bad' : factor.severity === 'MEDIUM' ? 'warn' : 'ok'"
                  />
                  <span class="rp-factor-item__label">{{ factor.label || factor.message || factor.code }}</span>
                  <span v-if="factor.impact !== undefined" class="rp-factor-item__impact" :class="{ 'rp-factor-item__impact--neg': Number(factor.impact) < 0 }">
                    {{ Number(factor.impact) > 0 ? '+' : '' }}{{ factor.impact }}
                  </span>
                </li>
              </ul>
              <PartyNoDataNote
                v-else-if="scoringData.score === undefined || scoringData.score === null"
                text="Нет факторов скоринга"
                reason="Детализация оценки надёжности не передана"
              />
            </section>
            <PartyReportSection
              id="risks"
              title="Риски и банкротство"
              :keys="scoringSectionLocked ? ['scoring', 'risks', 'bankruptcy'] : ['risks', 'bankruptcy']"
              :report="report"
              :dictionaries="dictionaries"
            />
          </div>

          <!-- Санкции -->
          <div v-else-if="activeTab === 'sanctions'" class="rp-tab-body">
            <PartySourceSection
              id="sanctions"
              title="Санкции"
              icon="i-lucide-ban"
              :section-keys="['sanctions']"
              :report="report"
              no-data-text="Нет данных по источнику"
              no-data-reason-text="Санкционные списки не переданы в отчёте"
            />
          </div>

          <!-- Налоги -->
          <div v-else-if="activeTab === 'taxes'" class="rp-tab-body">
            <PartyReportSection
              id="taxes"
              title="Налоги и обязательные платежи"
              :keys="['taxes', 'headcount', 'debt']"
              :report="report"
              :dictionaries="dictionaries"
            />
          </div>

          <!-- Госзакупки -->
          <div v-else-if="activeTab === 'procurement'" class="rp-tab-body">
            <PartyReportSection
              id="contracts"
              title="Госзакупки и РНП"
              :keys="['contracts', 'rnp']"
              :report="report"
              :dictionaries="dictionaries"
            />
          </div>

          <!-- Исполнительные производства -->
          <div v-else-if="activeTab === 'fssp'" class="rp-tab-body">
            <PartyReportSection
              id="fssp"
              title="Исполнительные производства"
              :keys="['fssp', 'enforcement']"
              :report="report"
              :dictionaries="dictionaries"
            />
          </div>

          <!-- Проверки -->
          <div v-else-if="activeTab === 'inspections'" class="rp-tab-body">
            <PartyReportSection
              id="inspections"
              title="Проверки"
              :keys="['inspections']"
              :report="report"
              :dictionaries="dictionaries"
            />
          </div>

          <!-- Лицензии -->
          <div v-else-if="activeTab === 'licenses'" class="rp-tab-body">
            <PartyReportSection
              id="licenses"
              title="Лицензии и банк"
              :keys="['licenses', 'cbr']"
              :report="report"
              :dictionaries="dictionaries"
            />
          </div>

          <!-- Лизинг -->
          <div v-else-if="activeTab === 'leasing'" class="rp-tab-body">
            <PartyReportSection
              id="leasing"
              title="Лизинг"
              :keys="['leasing']"
              :report="report"
              :dictionaries="dictionaries"
            />
          </div>

          <!-- Выписка из ЕГРЮЛ -->
          <div v-else-if="activeTab === 'egrul'" class="rp-tab-body">
            <PartyReportSection
              id="egrul-statement"
              title="Выписка из ЕГРЮЛ"
              :keys="['egrul']"
              :report="report"
              :dictionaries="dictionaries"
            />
          </div>

          <!-- Филиалы -->
          <div v-else-if="activeTab === 'branches'" class="rp-tab-body">
            <PartyBranchesSection :report="report" />
          </div>

          <!-- История -->
          <div v-else-if="activeTab === 'history'" class="rp-tab-body">
            <PartyReportSection
              id="events"
              title="История"
              :keys="['events', 'history']"
              :report="report"
              :dictionaries="dictionaries"
              :override-sections="eventsOverride"
            />
          </div>

          <!-- Реквизиты -->
          <div v-else-if="activeTab === 'requisites'" class="rp-tab-body">
            <PartyReportSection
              id="egrul"
              title="Реквизиты"
              :keys="['egrul', 'msp', 'rosstat', 'registries']"
              :report="report"
              :dictionaries="dictionaries"
            />
          </div>

          <!-- Виды деятельности -->
          <div v-else-if="activeTab === 'activities'" class="rp-tab-body">
            <PartyActivitiesSection :report="report" />
          </div>
        </div>


      </div>
    </div>
    <PartyStickyPaywall v-if="showStickyPaywall" @close="stickyDismissed = true" />
  </div>
</template>

<style scoped>
.rp {
  --font-sans: 'Rubik', system-ui, -apple-system, 'Segoe UI', sans-serif;
  --font-mono: 'Rubik', system-ui, -apple-system, 'Segoe UI', sans-serif;
  --text: #35383b;
  --text-soft: #35383b;
  --text-mute: #666666;
  --line: #e4e2e6;
  --line-strong: #cccccc;
  --bg-subtle: #f7f7f7;
  --brand: #2c63e6;
  --brand-hover: #2459d0;
  --brand-bg: #eef3ff;
  --brand-200: #b9d0ff;
  --focus-ring: #346df1;
  --header-h: 56px;
  padding: 16px 0 56px;
  background: #f1f1f1;
  font-family: var(--font-sans);
  font-size: 14px;
  line-height: 19px;
  overflow-x: clip;
}
.rp--sticky-offset { padding-bottom: 128px; }
.rp .container { max-width: 1440px; padding: 0 12px; }
.rp-crumbs { margin-bottom: 10px; }
.rp-back {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 32px;
  color: #666;
  font-size: 14px;
  font-weight: 400;
  line-height: 20px;
  text-decoration: none;
  transition: color 0.15s ease;
}
.rp-back:hover { color: #2c63e6; }
.rp-back:focus-visible { outline: 2px solid #346df1; outline-offset: 2px; }

.rp-state { display: flex; flex-direction: column; gap: 12px; min-height: calc(100vh - 150px); }
.rp-loading-text { margin: 0; color: #666; font-size: 14px; line-height: 20px; }

.rp-report {
  display: flex;
  flex-direction: column;
  gap: 16px;
  width: 100%;
  max-width: none;
  margin: 0;
  min-width: 0;
}

.rp-tabpanel {
  min-width: 0;
  outline: none;
}
.rp-tabpanel:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}
.rp-tab-body,
.rp-summary {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}

.rp-card {
  min-width: 0;
  padding: 14px 15px 16px;
  border: 0;
  border-radius: 0;
  background: #fff;
  box-shadow: none;
}
.rp-sources-card { scroll-margin-top: calc(var(--header-h) + 16px); }
.rp-sources-card:focus { outline: none; }
.rp-sources-card:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 2px; }
.rp-card__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 12px;
  margin-bottom: 12px;
  padding-bottom: 10px;
  border-bottom: 1px solid #ececec;
}
.rp-card__title {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  color: #0c0e31;
  font-family: var(--font-sans);
  font-size: 20px;
  font-weight: 500;
  line-height: 24px;
  letter-spacing: 0;
}
.rp-card__title :deep(.iconify), .rp-card__title :deep(svg) { width: 18px; height: 18px; flex: none; color: #346df1; }
.rp-linkbtn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 28px;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: #2c63e6;
  font-family: var(--font-sans);
  font-size: 13px;
  font-weight: 400;
  line-height: 18px;
  cursor: pointer;
  transition: color 0.15s ease;
}
.rp-linkbtn:hover { color: #2459d0; text-decoration: underline; text-underline-offset: 2px; }
.rp-linkbtn:focus-visible { outline: 2px solid #346df1; outline-offset: 2px; }
.rp-linkbtn :deep(.iconify) { width: 14px; height: 14px; transition: transform 0.15s ease; }
.rp-linkbtn:hover :deep(.iconify) { transform: translateX(2px); }

.rp-metrics {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 0;
  margin: 0;
  padding: 0;
  list-style: none;
}
.rp-metric {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
  padding: 2px 16px;
  border-left: 1px solid #ececec;
}
.rp-metric:first-child { padding-left: 0; border-left: 0; }
.rp-metric--muted .rp-metric__value { color: #666; font-weight: 400; }
.rp-metric__label { color: #666; font-size: 12px; font-weight: 400; line-height: 16px; }
.rp-metric__value {
  color: #0c0e31;
  font-size: 21px;
  font-weight: 500;
  line-height: 26px;
  letter-spacing: 0;
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;
}
.rp-metric__caption { color: #666; font-size: 12px; line-height: 16px; }

.rp-summary-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
  align-items: start;
  gap: 16px;
  min-width: 0;
}
.rp-summary-grid--single { grid-template-columns: minmax(0, 1fr); }
.rp-mini-kv {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0;
  margin: 14px 0 0;
  border-top: 1px solid #ececec;
}
.rp-mini-kv > div { min-width: 0; padding: 10px 12px 0 0; }
.rp-mini-kv > div + div { padding-left: 12px; border-left: 1px solid #ececec; }
.rp-mini-kv dt { color: #666; font-family: var(--font-sans); font-size: 12px; line-height: 16px; }
.rp-mini-kv dd { margin: 3px 0 0; color: #0c0e31; font-size: 15px; font-weight: 500; line-height: 20px; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }

.rp-risk-summary { display: flex; flex-direction: column; gap: 10px; }
.rp-risk-summary__line { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 0; }
.rp-risk-summary__ok { margin: 0; color: #35383b; font-size: 14px; line-height: 19px; }
.rp-risk-list { display: flex; flex-direction: column; gap: 6px; margin: 0; padding: 0; list-style: none; }
.rp-risk-item {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 5px 8px;
  padding: 8px 10px;
  border: 1px solid #ececec;
  border-left: 3px solid var(--brass);
  border-radius: 0;
  background: #fafafa;
  color: #35383b;
  font-size: 13px;
  line-height: 19px;
}

.rp-events { display: flex; flex-direction: column; margin: 0; padding: 0; list-style: none; }
.rp-event {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 5px 10px;
  padding: 9px 0;
  border-bottom: 1px solid #ececec;
  font-size: 14px;
  line-height: 19px;
}
.rp-event:first-child { padding-top: 0; }
.rp-event:last-child { border-bottom: 0; padding-bottom: 0; }
.rp-event__date { color: #666; font-family: var(--font-sans); font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; white-space: nowrap; }
.rp-event__text { color: #35383b; overflow-wrap: anywhere; }

.rp-scoring-summary { margin: 0 0 10px; color: #35383b; font-size: 14px; line-height: 20px; }
.rp-score-bar {
  height: 6px;
  margin-bottom: 14px;
  border-radius: 0;
  background: #f1f1f1;
  border: 0;
  overflow: hidden;
}
.rp-score-bar__fill {
  display: block;
  height: 100%;
  background: #346df1;
  transform-origin: left center;
}
@media (prefers-reduced-motion: no-preference) {
  .rp-score-bar__fill { animation: rp-score-grow 0.7s var(--ease-out) both; }
}
@keyframes rp-score-grow { from { transform: scaleX(0); } to { transform: scaleX(1); } }
.rp-factors { display: flex; flex-direction: column; margin: 0; padding: 0; list-style: none; border: 1px solid #ececec; border-radius: 0; overflow: hidden; }
.rp-factor-item {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px 8px;
  padding: 9px 12px;
  border-bottom: 1px solid #ececec;
  font-size: 13px;
  line-height: 19px;
}
.rp-factor-item:last-child { border-bottom: 0; }
.rp-factor-item__label { flex: 1 1 200px; min-width: 0; color: #35383b; overflow-wrap: anywhere; }
.rp-factor-item__impact { color: var(--ok); font-family: var(--font-mono); font-size: 12px; font-weight: 500; font-variant-numeric: tabular-nums; }
.rp-factor-item__impact--neg { color: var(--bad); }

.rp-small {
  margin: 0 0 12px;
  color: #666;
  font-size: 12px;
  line-height: 16px;
}
.rp-sources {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 32px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.rp-source {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 3px;
  min-width: 0;
  padding: 9px 0;
  border-bottom: 1px solid #ececec;
}
.rp-source__name { color: #35383b; font-size: 13px; line-height: 19px; }
.rp-source__name a { color: #2c63e6; font-weight: 400; text-decoration: none; }
.rp-source__name a:hover { text-decoration: underline; text-underline-offset: 2px; }
.rp-source :deep(.ds-source) { font-size: 11.5px; }
.rp-disclaimer {
  margin: 14px 0 0;
  padding-top: 12px;
  border-top: 1px solid #ececec;
  color: #666;
  font-size: 12px;
  line-height: 18px;
}
.rp-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 40px;
  padding: 0 16px;
  border: 1px solid transparent;
  border-radius: 2px;
  font-size: 14px;
  font-weight: 400;
  text-decoration: none;
  transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease;
}
.rp-btn--primary { border-color: #346df1; background: #346df1; color: #fff; }
.rp-btn--primary:hover { background: #2459d0; border-color: #2459d0; }
.rp-btn--secondary { border-color: #d9d9d9; background: #fff; color: #35383b; }
.rp-btn--secondary:hover { border-color: #346df1; color: #346df1; }
.rp :deep(.ds-error__retry) { min-height: 40px; padding: 0 16px; border-radius: 2px; }

.rp-tabpanel :deep(.pr-section) { scroll-margin-top: calc(var(--header-h) + 120px); }

@media (max-width: 1279px) {
  .rp-metrics { grid-template-columns: repeat(3, minmax(0, 1fr)); row-gap: 18px; }
  .rp-metric:nth-child(3n + 1) { padding-left: 0; border-left: 0; }
}
@media (max-width: 1023px) {
  .rp { padding: 12px 0 44px; }
  .rp .container { max-width: 1280px; padding: 0 8px; }
  .rp-report { gap: 12px; }
  .rp-summary-grid { grid-template-columns: minmax(0, 1fr); }
  .rp-tab-body, .rp-summary { gap: 12px; }
  .rp-summary-grid { gap: 12px; }
}
@media (max-width: 640px) {
  .rp--sticky-offset { padding-bottom: 156px; }
  .rp-metrics { grid-template-columns: repeat(2, minmax(0, 1fr)); row-gap: 16px; }
  .rp-metric,
  .rp-metric:nth-child(3n + 1) { padding: 0 12px 0 0; border-left: 0; }
  .rp-metric:nth-child(even) { padding-left: 12px; border-left: 1px solid #ececec; }
  .rp-card { padding: 12px; }
  .rp-card__title { font-size: 18px; line-height: 24px; }
  .rp-metric__value { font-size: 18px; line-height: 24px; }
  .rp-sources { grid-template-columns: minmax(0, 1fr); }
  .rp-tabpanel :deep(.pr-section) { scroll-margin-top: calc(var(--header-h) + 78px); }
}
@media (prefers-reduced-motion: reduce) {
  .rp-back, .rp-btn, .rp-linkbtn, .rp-linkbtn :deep(.iconify) { transition: none; }
  .rp-linkbtn:hover :deep(.iconify) { transform: none; }
}
</style>
