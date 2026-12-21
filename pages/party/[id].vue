<script setup lang="ts">
import { partyPeople } from '~/utils/party-people'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  type PartyCheck,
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
  pluralRu,
} from '~/utils/party-report'
import { buildOkvedView } from '~/utils/okved'
import {
  hashPartyToken,
  partyCacheKey,
  readPartyCache,
  writePartyCache,
} from '~/utils/party-cache'
import { decodePartyEnvelope, encodePartyEnvelope } from '~/utils/party-envelope'
import type { PartyTabItem } from '~/components/PartyTabs.vue'

type LoadState = 'loading' | 'success' | 'error'
type ErrorKind = 'bad' | 'not-found' | 'payment' | 'unavailable' | 'network' | 'timeout' | 'unknown'

interface PartyCardResult {
  ok: boolean
  report?: PartyCheck
  kind?: ErrorKind
  httpStatus?: number
  apiMessage?: string
  /** Ошибка получена во время SSR (сеть/таймаут/5xx) — клиент повторяет запрос. */
  ssrFailure?: boolean
  cached?: boolean
}

interface PartyCardEncoded {
  ok: boolean
  /** Opaque-конверт с нормализованным DTO (не JSON-объект в payload). */
  env?: string
  kind?: ErrorKind
  httpStatus?: number
  apiMessage?: string
  ssrFailure?: boolean
}

const route = useRoute()
const router = useRouter()
const { accessToken } = useAuth()
const sessionVersion = ref(0)
watch(accessToken, () => { sessionVersion.value++ })
const config = useRuntimeConfig()
const requestFetch = useRequestFetch()

const requestCookieHeader = import.meta.server
  ? (useRequestHeaders(['cookie']).cookie || '')
  : ''

function parseIdentifier(value: string): { kind: 'inn' | 'ogrn'; value: string } | null {
  const digits = value.replace(/\s/g, '')
  if (/^\d{10}$/.test(digits) || /^\d{12}$/.test(digits)) return { kind: 'inn', value: digits }
  if (/^\d{13}$/.test(digits) || /^\d{15}$/.test(digits)) return { kind: 'ogrn', value: digits }
  return null
}

function tokenFromCookieHeader(raw: string): string {
  if (!raw) return ''
  for (const part of raw.split(';')) {
    const eq = part.indexOf('=')
    if (eq < 0) continue
    const name = part.slice(0, eq).trim()
    if (name !== 'accessToken') continue
    const value = part.slice(eq + 1).trim()
    try {
      return decodeURIComponent(value)
    } catch {
      return value
    }
  }
  return ''
}

const companyId = computed(() => String(route.params.id ?? '').trim())
const demoMode = computed(() => String(route.query.demo ?? '') === '1')
const forceRefresh = computed(() => String(route.query.refresh ?? '') === '1')

const authToken = computed(() => {
  const direct = typeof accessToken.value === 'string' ? accessToken.value : ''
  if (direct) return direct
  if (import.meta.server) return tokenFromCookieHeader(requestCookieHeader)
  return ''
})

const cacheTtl = computed(() => {
  const raw = Number(config.public.partyCacheTtl)
  if (!Number.isFinite(raw)) return 120
  return Math.max(60, Math.min(300, Math.trunc(raw)))
})
const rulesVersion = String(config.public.partyRulesVersion || 'v1')

const asyncDataKey = computed(() => partyCacheKey({
  identifier: companyId.value || 'empty',
  demo: demoMode.value,
  rulesVersion,
  authFingerprint: hashPartyToken(authToken.value),
}))

const { dictionaries, loadDictionaries } = useDictionaries()
const slowHint = ref(false)
const stickyDismissed = ref(false)

let controller: AbortController | null = null
let bypassNext = false
let slowTimer: ReturnType<typeof setTimeout> | null = null
let ssrRetried = false

function describeError(kind: ErrorKind, apiMessage?: string) {
  switch (kind) {
    case 'bad':
      return {
        kind,
        title: 'Проверьте номер',
        message: apiMessage || 'Номер не прошёл проверку. Проверьте длину и контрольную сумму ИНН/ОГРН.',
        hint: 'ИНН содержит 10 или 12 цифр, ОГРН/ОГРНИП — 13 или 15. Вернитесь к поиску и укажите номер заново.',
      }
    case 'not-found':
      return {
        kind,
        title: 'Компания не найдена',
        message: apiMessage || 'Компания с указанным ИНН/ОГРН не найдена в официальных реестрах.',
        hint: 'Проверьте ИНН/ОГРН или уточните название на странице поиска.',
      }
    case 'payment':
      return {
        kind,
        title: 'Лимит проверок исчерпан',
        message: apiMessage || 'Превышен лимит проверок по текущему тарифу.',
        hint: 'Оформите подписку PRO или дождитесь следующего периода. Платные данные не раскрываются.',
      }
    case 'unavailable':
      return {
        kind,
        title: 'Источники временно недоступны',
        message: apiMessage || 'Официальные источники данных временно недоступны. Повторите запрос позже.',
        hint: 'Обычно доступ восстанавливается в течение нескольких минут.',
      }
    case 'timeout':
      return {
        kind,
        title: 'Сервис отвечает слишком долго',
        message: 'Не удалось получить отчёт за отведённое время.',
        hint: 'Попробуйте повторить запрос через несколько секунд.',
      }
    case 'network':
      return {
        kind,
        title: 'Нет связи с сервисом',
        message: 'Не удалось получить ответ от сервиса проверки.',
        hint: 'Проверьте подключение к интернету и повторите запрос.',
      }
    default:
      return {
        kind: 'unknown' as ErrorKind,
        title: 'Не удалось получить отчёт',
        message: apiMessage || 'Сервис вернул ошибку.',
        hint: 'Попробуйте повторить запрос позже.',
      }
  }
}

async function fetchPartyCardEncoded(bypassCache: boolean): Promise<PartyCardEncoded> {
  const parsed = parseIdentifier(companyId.value)
  if (!parsed) {
    return { ok: false, kind: 'bad', httpStatus: 400 }
  }

  const token = authToken.value
  const isServer = import.meta.server
  const key = partyCacheKey({
    identifier: `${parsed.kind}:${parsed.value}`,
    demo: demoMode.value,
    rulesVersion,
    authFingerprint: hashPartyToken(token),
  })

  if (!token && !bypassCache && !forceRefresh.value) {
    const cached = readPartyCache<PartyCardResult>(key)
    if (cached && cached.ok && cached.report) {
      return { ok: true, env: encodePartyEnvelope(cached.report) }
    }
  }

  controller?.abort()
  const local = new AbortController()
  controller = local
  let timedOut = false
  const timeout = setTimeout(() => {
    timedOut = true
    local.abort()
  }, 12000)

  function errorResult(statusCode: number, message: string): PartyCardEncoded {
    let kind: ErrorKind = 'unknown'
    if (statusCode === 400) kind = 'bad'
    else if (statusCode === 404) kind = 'not-found'
    else if (statusCode === 402) kind = 'payment'
    else if (statusCode >= 500) kind = 'unavailable'
    return {
      ok: false,
      kind,
      httpStatus: statusCode,
      apiMessage: message || (statusCode && kind === 'unknown' ? `Сервис вернул ошибку ${statusCode}.` : ''),
      ssrFailure: isServer && statusCode >= 500,
    }
  }

  function validateAndNormalize(data: unknown): PartyCheck | null {
    if (!data || typeof data !== 'object') return null
    const candidate = data as PartyCheck
    if ((!candidate.inn && !candidate.ogrn) || !candidate.identity) return null
    try {
      return normalizePartyReport(candidate)
    } catch {
      return null
    }
  }

  try {
    let normalized: PartyCheck | null = null

    if (isServer) {
      // SSR: сервер сам ходит в gateway/demo; в payload попадёт только
      // opaque-конверт, а не структурированный объект компании.
      let ok = false
      let status = 0
      let json: any = null
      if (demoMode.value) {
        try {
          const demoRaw = await requestFetch.raw(`/api/demo-party/${parsed.value}`, {
            headers: { Accept: 'application/json' },
            ignoreResponseError: true,
            signal: local.signal,
          })
          if (demoRaw.ok) {
            ok = true
            status = demoRaw.status
            json = (demoRaw as any)._data ?? null
          }
        } catch {
          // нет демо-файла — идём в обычный API
        }
      }
      if (!ok) {
        const params = new URLSearchParams({ [parsed.kind]: parsed.value })
        const headers: Record<string, string> = { Accept: 'application/json' }
        if (token) headers.Authorization = `Bearer ${token}`
        const base = String(config.gatewayBase || '').replace(/\/$/, '')
        const response = await fetch(`${base}/api/v1/party/check?${params.toString()}`, {
          headers,
          signal: local.signal,
        })
        ok = response.ok
        status = response.status
        try {
          json = await response.json()
        } catch {
          json = null
        }
      }
      if (!ok || !json || json.success !== true || !json.data) {
        const message = typeof json?.error?.message === 'string' ? json.error.message : ''
        return errorResult(status, message)
      }
      normalized = validateAndNormalize(json.data)
      if (!normalized) {
        return { ok: false, kind: 'unknown', httpStatus: status, ssrFailure: isServer }
      }
    } else {
      // Клиент: только BFF-ответ с opaque-конвертом (без JSON-объекта компании).
      const query = demoMode.value
        ? `id=${encodeURIComponent(parsed.value)}&demo=1`
        : `${parsed.kind}=${encodeURIComponent(parsed.value)}`
      const headers: Record<string, string> = { Accept: 'application/json' }
      if (token) headers.Authorization = `Bearer ${token}`
      const response = await fetch(`/api/party-card?${query}`, { headers, signal: local.signal })
      let json: any = null
      try {
        json = await response.json()
      } catch {
        json = null
      }
      if (!response.ok || !json || json.ok !== true || typeof json.env !== 'string') {
        const statusCode = Number(json?.status || response.status || 0)
        const message = typeof json?.message === 'string' ? json.message : ''
        return errorResult(statusCode, message)
      }
      const decoded = decodePartyEnvelope<PartyCheck>(json.env)
      normalized = validateAndNormalize(decoded)
      if (!normalized) {
        return { ok: false, kind: 'unknown', httpStatus: response.status, ssrFailure: false }
      }
    }

    if (!token) writePartyCache(key, { ok: true, report: normalized }, cacheTtl.value)
    return { ok: true, env: encodePartyEnvelope(normalized) }
  } catch {
    if (timedOut) {
      return { ok: false, kind: 'timeout', ssrFailure: isServer }
    }
    if (local.signal.aborted) {
      return { ok: false, kind: 'network', ssrFailure: false }
    }
    return { ok: false, kind: 'network', ssrFailure: isServer }
  } finally {
    clearTimeout(timeout)
    if (controller === local) controller = null
  }
}

const {
  data: outcomeData,
  pending,
  refresh,
} = await useAsyncData<PartyCardEncoded | null>(
  asyncDataKey,
  () => {
    const bypass = bypassNext || forceRefresh.value
    bypassNext = false
    return fetchPartyCardEncoded(bypass)
  },
  {
    watch: [asyncDataKey],
    default: () => null,
    // Клиентская навигация не блокируется ожиданием ответа: страница сразу
    // монтирует Skeleton Screen, а SSR по-прежнему дожидается данных.
    lazy: true,
  },
)

const outcome = computed<PartyCardResult | null>(() => {
  const encoded = outcomeData.value
  if (!encoded) return null
  if (!encoded.ok) {
    return {
      ok: false,
      kind: encoded.kind,
      httpStatus: encoded.httpStatus,
      apiMessage: encoded.apiMessage,
      ssrFailure: encoded.ssrFailure,
    }
  }
  const report = decodePartyEnvelope<PartyCheck>(encoded.env)
  return report ? { ok: true, report } : { ok: false, kind: 'unknown', httpStatus: encoded.httpStatus }
})
const report = computed<PartyCheck | null>(() => (outcome.value?.ok ? outcome.value.report ?? null : null))
const lastCompany = useState<{ inn?: string; ogrn?: string; name?: string } | null>('party:last-company', () => null)
watch(report, value => {
  if (!value || demoMode.value) return
  const identity = value.identity
  lastCompany.value = {
    inn: String(value.inn || identity?.inn || '').trim() || undefined,
    ogrn: String(value.ogrn || identity?.ogrn || '').trim() || undefined,
    name: String(identity?.name?.short_with_opf || identity?.name?.full_with_opf || '').trim() || undefined,
  }
}, { immediate: true })
const state = computed<LoadState>(() => {
  if (pending.value) return 'loading'
  if (outcome.value?.ok) return 'success'
  if (outcome.value) return 'error'
  return 'loading'
})

const errorInfo = computed(() => {
  const current = outcome.value
  if (!current || current.ok) return null
  return describeError(current.kind || 'unknown', current.apiMessage)
})
const errorKind = computed<ErrorKind>(() => errorInfo.value?.kind ?? 'unknown')
const errorTitle = computed(() => errorInfo.value?.title ?? '')
const errorMessage = computed(() => errorInfo.value?.message ?? '')
const errorHint = computed(() => errorInfo.value?.hint ?? '')

async function reload(bypassCache = false) {
  bypassNext = bypassCache
  try {
    await refresh()
  } catch {
    // обработка ошибок выполняется через outcome
  } finally {
    bypassNext = false
  }
}

function retry() {
  void reload(true)
}

// Получаем только нужные территориальные коды. Публичный gateway пока
// разрешает lookup исключительно с авторизацией. Не задерживаем SSR.
if (import.meta.client) {
  watch(report, async (current, _, cleanup) => {
    if (!current) return
    const pending = new AbortController()
    cleanup(() => pending.abort())
    const registry = current.sections.egrul?.data || {}
    const stats = current.sections.rosstat?.data?.resolved || current.sections.rosstat?.data || {}
    const rows = [registry, stats]
    if (rows.some(row => row.okopf || row.okfs || row.okogu) || current.sections.cbr_licenses?.data) {
      await loadDictionaries()
    }
    if (!accessToken.value || pending.signal.aborted) return
    await Promise.all(['okato', 'oktmo'].map(async name => {
      const codes = [...new Set(rows.filter(row => !row[`${name}Name`] && !row[`${name}_name`])
        .map(row => String(row[name] || row[`${name}Code`] || '')).filter(code => /^\d+$/.test(code)))]
      if (!codes.length) return
      try {
        const response = await $fetch<any>(`/api/v1/dictionaries/${name}/lookup`, {
          query: { codes: codes.join(',') }, signal: pending.signal, retry: 0,
          headers: { Authorization: `Bearer ${accessToken.value}` },
        })
        if (pending.signal.aborted || response?.success === false) return
        const result = response?.data ?? response
        for (const item of result?.items || []) {
          if (!codes.includes(String(item.code)) || !item.label) continue
          const origin = [result.official === false ? 'вторичный источник' : '',result.source,result.version].filter(Boolean).join(', ')
          dictionaries.value[name] = { ...dictionaries.value[name], [item.code]: origin ? `${item.label} · ${origin}` : item.label }
        }
      } catch { /* Исходный код остаётся видимым. */ }
    }))
  }, { immediate: true })
}

if (import.meta.server) {
  const event = useRequestEvent()
  if (event) {
    const current = outcome.value
    if (current && !current.ok && (current.kind === 'bad' || current.kind === 'not-found')) {
      setResponseStatus(event, 404)
    }
    if (authToken.value) {
      setResponseHeader(event, 'Cache-Control', 'private, no-store')
    } else if (current?.ok) {
      setResponseHeader(event, 'Cache-Control', `public, max-age=${Math.min(cacheTtl.value, 60)}, s-maxage=${cacheTtl.value}`)
    } else {
      setResponseHeader(event, 'Cache-Control', 'private, no-store')
    }
  }
}

watch(asyncDataKey, () => {
  stickyDismissed.value = false
  ssrRetried = false
})

watch(pending, (isPending) => {
  if (!import.meta.client) return
  if (slowTimer) {
    clearTimeout(slowTimer)
    slowTimer = null
  }
  if (isPending) {
    slowHint.value = false
    slowTimer = setTimeout(() => {
      if (pending.value) slowHint.value = true
    }, 2500)
  }
}, { immediate: true })

onMounted(() => {
  const current = outcome.value
  if (current && !current.ok && current.ssrFailure && !ssrRetried) {
    ssrRetried = true
    void reload(true)
  }
})

onBeforeUnmount(() => {
  controller?.abort()
  controller = null
  if (slowTimer) clearTimeout(slowTimer)
})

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

const isIndividual = computed(() =>
  report.value?.identity?.type === 'INDIVIDUAL' || String(report.value?.ogrn || '').length === 15,
)

/* ===== SEO ===== */

const requestUrl = useRequestURL()
const canonicalKey = computed(() => {
  const current = report.value
  return String(current?.identity?.ogrn || current?.ogrn || companyId.value || '').trim()
})
const canonicalUrl = computed(() => {
  const origin = import.meta.client && typeof window !== 'undefined'
    ? window.location.origin
    : requestUrl.origin
  return `${origin}/party/${encodeURIComponent(canonicalKey.value)}`
})

const seoName = computed(() => {
  const current = report.value
  if (!current) return ''
  const name = current.identity?.name
  return name?.short_with_opf || name?.full_with_opf || `Компания ${seoInn.value || seoOgrn.value || companyId.value}`
})
const seoInn = computed(() => {
  const current = report.value
  return String(current?.identity?.inn || current?.inn || (/^\d{10}(\d{2})?$/.test(String(companyId.value || '')) ? companyId.value : '')).trim()
})
const seoOgrn = computed(() => {
  const current = report.value
  return String(current?.identity?.ogrn || current?.ogrn || (/^\d{13}(\d{2})?$/.test(String(companyId.value || '')) ? companyId.value : '')).trim()
})
const identifierLabel = computed(() => {
  if (seoOgrn.value && companyId.value === seoOgrn.value) return `ОГРН ${seoOgrn.value}`
  if (seoInn.value) return `ИНН ${seoInn.value}`
  if (seoOgrn.value) return `ОГРН ${seoOgrn.value}`
  return String(companyId.value || '')
})

const pageTitle = computed(() => {
  if (isIndividual.value) return 'Проверка контрагента | ApiHub'
  const current = report.value
  if (current) {
    return `${seoName.value} — ${identifierLabel.value} — проверка контрагента | ApiHub`
  }
  const info = errorInfo.value
  if (info && (info.kind === 'bad' || info.kind === 'not-found')) {
    return 'Компания не найдена | ApiHub'
  }
  if (info) return `${info.title} — карточка контрагента | ApiHub`
  return `Проверка контрагента ${companyId.value || ''} | ApiHub`.trim()
})

const pageDescription = computed(() => {
  if (isIndividual.value) return 'Проверка контрагента на ApiHub.'
  const current = report.value
  if (current) {
    const region = current.identity?.region ? `, ${current.identity.region}` : ''
    const status = current.status?.label && current.status.label !== 'Статус не указан'
      ? current.status.label
      : (current.status?.reason || current.status?.basis || '')
    const ids = [
      seoInn.value ? `ИНН ${seoInn.value}` : '',
      seoOgrn.value ? `ОГРН ${seoOgrn.value}` : '',
    ].filter(Boolean).join(', ')
    const parts = [
      `${seoName.value}: ${ids || companyId.value}${region}.`,
    ]
    if (status) parts.push(`Статус: ${status}.`)
    parts.push('Сведения о юридическом лице по данным ЕГРЮЛ.')
    return parts.join(' ')
  }
  const info = errorInfo.value
  if (info) return info.title
  return `Проверка контрагента по ИНН/ОГРН ${companyId.value || ''}: карточка компании на ApiHub.`.trim()
})

const robotsContent = computed(() => {
  if (demoMode.value || isIndividual.value || !seoOgrn.value) return 'noindex,nofollow'
  if (authToken.value) return 'noindex,nofollow'
  if (state.value !== 'success' || !report.value) return 'noindex,follow'
  const status = report.value.status
  if (!status || status.code === 'UNKNOWN' || !report.value.identity?.name?.short_with_opf) return 'noindex,follow'
  return 'index,follow'
})

useHead(() => ({
  title: pageTitle.value,
  meta: [
    { name: 'description', content: pageDescription.value },
    { name: 'robots', content: robotsContent.value },
    { property: 'og:title', content: pageTitle.value },
    { property: 'og:description', content: pageDescription.value },
    { property: 'og:url', content: canonicalUrl.value },
    { property: 'og:type', content: 'website' },
  ],
  link: [
    { rel: 'canonical', href: canonicalUrl.value },
  ],
}))

/* ===== Вкладки в стиле Rusprofile ===== */

const TABS: PartyTabItem[] = [
  { id: 'summary', label: 'Сводка', icon: '' },
  { id: 'finance', label: 'Финансы', icon: '' },
  { id: 'relations', label: 'Связи', icon: '' },
  { id: 'arbitration', label: 'Арбитраж', icon: '' },
  { id: 'courts-general', label: 'Суды общей юрисдикции', icon: '' },
  { id: 'trademarks', label: 'Товарные знаки', icon: '' },
  { id: 'leasing', label: 'Лизинг', icon: '' },
  { id: 'facts', label: 'Существенные факты', icon: '' },
  { id: 'founders', label: 'Владельцы и руководство', icon: '' },
  { id: 'reliability', label: 'Надёжность', icon: '' },
  { id: 'sanctions', label: 'Санкции', icon: '' },
  { id: 'taxes', label: 'Налоги', icon: '' },
  { id: 'fssp', label: 'Исполнительные производства', icon: '' },
  { id: 'history', label: 'История', icon: '' },
  { id: 'requisites', label: 'Реквизиты', icon: '' },
  { id: 'activities', label: 'Виды деятельности', icon: '' },
  { id: 'egrul', label: 'Выписка из ЕГРЮЛ', icon: '' },
  { id: 'documents', label: 'Документы и выгрузка', icon: '' },
  { id: 'procurement', label: 'Госзакупки', icon: '' },
  { id: 'inspections', label: 'Проверки', icon: '' },
  { id: 'licenses', label: 'Лицензии', icon: '' },
  { id: 'branches', label: 'Филиалы', icon: '' },
  { id: 'pledges', label: 'Залоги', icon: '' },
  { id: 'bankruptcy', label: 'Банкротство', icon: '' },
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
  procurement: 'procurement',
  contracts: 'procurement',
  rnp: 'procurement',
  inspections: 'inspections',
  licenses: 'licenses',
  fns_licenses: 'licenses',
  branches: 'branches',
  pledges: 'pledges',
  zalogi: 'pledges',
  pledge: 'pledges',
  documents: 'documents',
  export: 'documents',
  bankruptcy: 'bankruptcy',
  fssp: 'fssp',
  enforcement: 'fssp',
  taxes: 'taxes',
  banking: 'reliability',
  finance: 'finance',
  relations: 'relations',
  graph: 'relations',
  links: 'relations',
  founders: 'founders',
  history: 'history',
  requisites: 'requisites',
  activities: 'activities',
  egrul: 'egrul',
  changes: 'changes',
}

const initialTabQuery = Array.isArray(route.query.tab) ? route.query.tab[0] : route.query.tab
const activeTab = ref(normalizeTab(initialTabQuery) || 'summary')

const relationsKeys = computed<string[]>(() => {
  const sections = report.value?.sections || {}
  if (sections.relations) return ['relations']
  if ((sections as any).links) return ['links']
  if ((sections as any).graph) return ['graph']
  return ['relations']
})

function normalizeTab(raw: unknown): string {
  const value = String(raw ?? '').trim().toLowerCase()
  if (!value) return ''
  if (TAB_IDS.has(value)) return value
  if (TAB_ALIASES[value] && TAB_IDS.has(TAB_ALIASES[value])) return TAB_ALIASES[value]
  return ''
}

function hashTab(): string {
  try {
    return normalizeTab(decodeURIComponent(window.location.hash.slice(1)))
  } catch {
    return ''
  }
}

function readTabFromLocation(): string {
  const queryTab = Array.isArray(route.query.tab) ? route.query.tab[0] : route.query.tab
  const fromQuery = normalizeTab(queryTab)
  if (fromQuery) return fromQuery
  if (import.meta.client) {
    const fromHash = hashTab()
    if (fromHash) return fromHash
  }
  return ''
}

function syncTabToUrl(id: string) {
  if (!import.meta.client) return
  const current = normalizeTab(Array.isArray(route.query.tab) ? route.query.tab[0] : route.query.tab)
  const currentHashTab = hashTab()
  if (current === id && !currentHashTab) return
  void router.push({
    query: { ...route.query, tab: id },
    hash: '',
  })
}

const hero = ref<{ toggleTracking: () => void }>()
function onTabChange(id: string) {
  if (id === 'changes') {
    hero.value?.toggleTracking()
    return
  }
  const normalized = normalizeTab(id) || 'summary'
  activeTab.value = normalized
  syncTabToUrl(normalized)
  nextTick(() => {
    const panel = document.getElementById(`panel-${normalized}`)
    if (panel && panel.getBoundingClientRect().top < 108) panel.scrollIntoView({block:'start'})
  })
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
  const next = hashTab()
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
  activeTab.value = next || 'summary'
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
  const people = partyPeople(report.value)
  const founders = people.founders.length
  const managers = people.managers.length
  // Учредители и руководители — разные счётчики; руководитель не делает
  // компанию «с одним учредителем», если состав учредителей не раскрыт.
  return [
    founders ? `Учредители: ${founders}` : 'Учредители не раскрыты',
    managers ? `Руководители: ${managers}` : '',
  ].filter(Boolean).join(' · ') || undefined
})
const branchesCount = computed(() => Array.isArray(egrulData.value.branches) ? egrulData.value.branches.length : 0)
const activitiesCount = computed(() => {
  const view = buildOkvedView(egrulData.value, report.value?.identity)
  return view.counts.total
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
  const st = sectionState('courts', section)
  if (st === 'unavailable' || st === 'no-data') return st
  if (st === 'pro') {
    return courtsSplit.value.general ? 'pro' : 'no-data'
  }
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
  if (section.locked) {
    return section.source_available === false
      ? { state: 'no-data' }
      : { state: 'pro', countLabel: 'PRO' }
  }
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
        const key = sections.relations ? 'relations' : ((sections as any).links ? 'links' : ((sections as any).graph ? 'graph' : null))
        if (key && key !== 'relations') {
          const first = (sections as any)[key]
          const st = sectionState(key, first)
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
          countLabel: st === 'has-data' ? foundersCount.value : (st === 'pro' ? 'PRO' : undefined),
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
        return tabFromSectionKeys(['taxes', 'headcount', 'debt', 'msp_support'])
      case 'procurement':
        return tabFromSectionKeys(['contracts', 'rnp'])
      case 'fssp':
        return tabFromSectionKeys(['fssp', 'enforcement'])
      case 'leasing':
        return extraTabState(['leasing'])
      case 'egrul':
        return tabFromSectionKeys(['egrul'])
      case 'documents':
        return { state: 'has-data' }
      case 'bankruptcy':
        return extraTabState(['bankruptcy'])
      case 'changes':
        return { state: 'has-data' }
      case 'inspections':
        return tabFromSectionKeys(['inspections'])
      case 'licenses':
        return tabFromSectionKeys(['licenses', 'fns_licenses', 'registries'])
      case 'branches': {
        const st = sectionState('egrul', egrulSection.value)
        return {
          state: st === 'has-data' && !branchesCount.value ? 'no-data' : st,
          countLabel: st === 'has-data' && branchesCount.value ? String(branchesCount.value) : (st === 'pro' ? 'PRO' : undefined),
        }
      }
      case 'history': {
        const eventsState = tabFromSectionKeys(['events'])
        if (eventsState.state === 'has-data') return eventsState
        const egrulHistory = Array.isArray(egrulData.value.history) ? egrulData.value.history : []
        if (egrulHistory.length) {
          return { state: 'has-data', countLabel: String(egrulHistory.length) }
        }
        return eventsState
      }
      case 'requisites':
        return tabFromSectionKeys(['egrul', 'contacts', 'msp', 'rosstat'])
      case 'activities': {
        const st = sectionState('egrul', egrulSection.value)
        return {
          state: st,
          countLabel: st === 'has-data' && activitiesCount.value ? String(activitiesCount.value) : (st === 'pro' ? 'PRO' : undefined),
        }
      }
      default:
        return { state: 'no-data' }
    }
  }
  return TABS
    .filter(tab => !(isIndividual.value && tab.id === 'founders'))
    .map(tab => ({
      ...tab,
      label: tab.id === 'egrul' && isIndividual.value ? 'Выписка из ЕГРИП' : tab.label,
      ...meta(tab.id),
    }))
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
    caption: latest?.year ? `за ${latest.year} год` : 'по данным бухгалтерской отчётности',
    state: financeState,
  })
  metrics.push({
    key: 'profit',
    label: 'Прибыль',
    value: financeState === 'has-data' && latest?.profit !== null && latest?.profit !== undefined
      ? formatCompactRub(Number(latest.profit))
      : (financeState === 'pro' ? 'PRO' : financeState === 'unavailable' ? 'Источник недоступен' : 'Нет данных'),
    caption: latest?.year ? `за ${latest.year} год` : 'по данным бухгалтерской отчётности',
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
    caption: taxesSection?.data?.year ? `уплачено за ${taxesSection.data.year} год` : 'по данным ФНС',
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
      ? (current.risks.length ? `${current.risks.length} ${pluralRu(current.risks.length, 'фактор', 'фактора', 'факторов')}` : 'Не выявлено')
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
  const history = Array.isArray(egrulData.value.history) ? egrulData.value.history : []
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

const aiSummaryOpen = ref(false)
const aiSummaryText = computed(() => {
  const r = report.value
  if (!r) return ''
  const egrul = r.sections?.egrul
  const pub: Record<string, string> = {}
  if (egrul?.public_fields) {
    for (const f of egrul.public_fields) pub[f.key] = String(f.value ?? '')
  }
  const ed = egrul && !egrul.locked && egrul.data && typeof egrul.data === 'object'
    ? egrul.data as Record<string, any> : {}
  const name = r.identity?.name?.short_with_opf || r.identity?.name?.full_with_opf || r.inn || 'Компания'
  const address = String(ed.address || pub.address || r.identity?.address || '')
  const region = r.identity?.region || ''
  const regDate = (() => {
    const raw = String(ed.registration_date || ed.dateReg || ed.date_reg || pub.registration_date || '')
    return raw ? formatDateRu(raw.slice(0, 10)) : ''
  })()
  const okved = [r.identity?.okved, r.identity?.okved_name].filter(Boolean).join(' — ')
  const managerRaw = String(pub.manager || '')
  const manager = managerRaw || (ed.manager ? `${ed.manager.role || ed.manager.position || 'Руководитель'}: ${ed.manager.name || ''}` : '')
  const status = r.status?.active === true
    ? 'Действующая организация'
    : ((r.status?.label && r.status.label !== 'Статус не указан' ? r.status.label : '')
      || r.status?.reason || r.status?.basis || (r.status?.active === false ? 'Прекратила деятельность' : ''))
  const parts: string[] = []
  parts.push(`${name}${regDate ? ` зарегистрирована ${regDate}` : ''}${region ? `, регион: ${region}` : ''}${address ? `, адрес: ${address}` : ''}.`)
  if (okved) parts.push(`Основной вид деятельности — ${okved}.`)
  if (manager) parts.push(`${manager.includes(':') ? manager : `Руководитель: ${manager}`}.`)
  const latest = latestFinance.value
  if (!financeSection.value?.locked && latest && (latest.revenue != null || (!egrul?.locked && latest.profit != null))) {
    const rev = latest.revenue !== undefined && latest.revenue !== null ? formatCompactRub(Number(latest.revenue)) : '—'
    const profit = !egrul?.locked && latest.profit != null ? `, прибыль — ${formatCompactRub(Number(latest.profit))}` : ''
    parts.push(`За ${latest.year} год выручка — ${rev}${profit}.`)
  }
  if (status) parts.push(`Статус: ${status}.`)
  if (r.identity?.is_msp) parts.push('Организация включена в реестр МСП.')
  return parts.join(' ')
})
const aiSummaryShort = computed(() => {
  const text = aiSummaryText.value
  return text.length > 240 ? `${text.slice(0, 240).replace(/\s+\S*$/, '')}…` : text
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
  return (report.value?.scoring || {}) as Record<string, any>
})

const scoringFactors = computed<Array<Record<string, any>>>(() => {
  const d = scoringData.value
  const list = Array.isArray(d.factors) ? d.factors : []
  return list.slice(0, 20)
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
  bfo: 'ФНС / Росстат',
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
  <div class="rp">
    <div class="container">
      <div v-if="state === 'loading'" class="rp-state rp-state--loading">
        <PartyCardSkeleton />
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
        <PartyReportHero ref="hero" :report="report" />
        <LazyWorkspaceActions v-if="!demoMode && !isIndividual && (report.ogrn || report.inn)"
          :key="`${sessionVersion}:${companyId}`" :ids="[report.ogrn || report.inn]" />

        <PartyTabs :items="visibleTabs" :model-value="activeTab" @update:model-value="onTabChange" />

        <div
          :id="`panel-${activeTab}`"
          class="rp-tabpanel"
          role="tabpanel"
          :aria-labelledby="`tab-${activeTab}`"
          tabindex="0"
        >
          <!-- Сводка -->
          <template v-if="activeTab === 'summary'">
            <PartySummaryTiles
              :report="report"
              :dictionaries="dictionaries"
              @open-tab="goToTab"
            >
            <section class="rp-ai" aria-labelledby="rp-ai-title">
              <div class="rp-ai__body">
                <h2 id="rp-ai-title" class="rp-ai__title">Главное о компании</h2>
                <p class="rp-ai__text">{{ aiSummaryOpen ? aiSummaryText : aiSummaryShort }}</p>
                <button v-if="aiSummaryShort !== aiSummaryText" type="button" class="rp-ai__toggle" :aria-expanded="aiSummaryOpen" @click="aiSummaryOpen = !aiSummaryOpen">
                  {{ aiSummaryOpen ? 'Свернуть' : 'Читать полностью' }}
                </button>
              </div>
            </section>
            </PartySummaryTiles>
          </template>

          <!-- Арбитраж -->
          <div v-else-if="activeTab === 'arbitration'" class="rp-tab-body">
            <template v-if="courtsSection">
              <template v-if="courtsSection.locked && courtsSection.source_available !== false">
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
            <template v-if="courtsSection?.locked && courtsSection?.source_available !== false">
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
              title="Существенные факты"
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
              title="Риски, банкротство и банковские проверки"
              :keys="['risks', 'bankruptcy', 'cbr', 'bank']"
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
              title="Налоги, сотрудники и поддержка МСП"
              :keys="['taxes', 'headcount', 'debt', 'msp_support']"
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
              title="Лицензии и СРО"
              :keys="['licenses', 'fns_licenses', 'registries']"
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
              :title="isIndividual ? 'Выписка из ЕГРИП' : 'Выписка из ЕГРЮЛ'"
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
              :keys="['events']"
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
              :keys="['egrul', 'contacts', 'msp', 'rosstat']"
              :report="report"
              :dictionaries="dictionaries"
            />
          </div>

          <!-- Виды деятельности -->
          <div v-else-if="activeTab === 'activities'" class="rp-tab-body">
            <PartyActivitiesSection :report="report" />
          </div>

          <!-- Банкротство -->
          <div v-else-if="activeTab === 'bankruptcy'" class="rp-tab-body">
            <PartyReportSection
              id="bankruptcy"
              title="Банкротство"
              :keys="['bankruptcy']"
              :report="report"
              :dictionaries="dictionaries"
            />
          </div>

          <!-- Документы и выгрузка -->
          <div v-else-if="activeTab === 'documents'" class="rp-tab-body">
            <PartyDocumentsSection :report="report" :company-id="companyId" />
          </div>

          <!-- Отслеживание изменений (прямая ссылка) -->
          <div v-else-if="activeTab === 'changes'" class="rp-tab-body">
            <section class="rp-card" aria-labelledby="rp-changes-title">
              <div class="rp-card__head">
                <h2 id="rp-changes-title" class="rp-card__title">
                  <UIcon name="i-lucide-bell" aria-hidden="true" />
                  Отслеживание изменений
                </h2>
                <StatusBadge label="Мониторинг" tone="brand" />
              </div>
              <p class="rp-changes__lead">
                Подпишитесь на изменения этой организации: смена руководителя, адреса, учредителей,
                статуса и другие события ЕГРЮЛ с уведомлениями на email.
              </p>
              <p class="rp-changes__meta">
                Компания: <strong>{{ report.identity?.name?.short_with_opf || report.identity?.name?.full_with_opf || 'Сведения о контрагенте' }}</strong>
                <template v-if="report.inn"> · ИНН {{ report.inn }}</template>
                <template v-if="report.ogrn"> · ОГРН {{ report.ogrn }}</template>
              </p>
              <ul class="rp-changes__list">
                <li>Доступно в тарифах PRO Start и PRO Business.</li>
                <li>После входа выбор компании сохраняется — повторный поиск не нужен.</li>
                <li>Список подписок и события доступны в разделе «Мониторинг» и кабинете.</li>
              </ul>
              <div class="rp-changes__actions">
                <button type="button" class="rp-btn rp-btn--primary" @click="hero?.toggleTracking()">
                  {{ accessToken ? 'Отслеживать изменения' : 'Войти и отслеживать' }}
                </button>
                <NuxtLink to="/monitoring" class="rp-btn rp-btn--secondary">Открыть мониторинг</NuxtLink>
              </div>
            </section>
          </div>
        </div>


      </div>
    </div>
    <PartyStickyPaywall v-if="showStickyPaywall" @close="stickyDismissed = true" />
  </div>
</template>

<style scoped>
.rp-changes__lead { margin: 0 0 8px; color: var(--text-soft); font-size: 14px; line-height: 1.55; }
.rp-changes__meta { margin: 0 0 10px; color: var(--text); font-size: 14px; line-height: 1.5; overflow-wrap: anywhere; }
.rp-changes__list { margin: 0 0 14px; padding-left: 20px; color: var(--text-soft); font-size: 13.5px; line-height: 1.55; }
.rp-changes__actions { display: flex; flex-wrap: wrap; gap: 10px; }
.rp {
  padding: 16px 0 56px;
  background: var(--desk-surface);
  font-family: var(--font-sans);
  font-size: 14px;
  line-height: 19px;
  overflow-x: clip;
}
.rp--sticky-offset { padding-bottom: 84px; }
.rp .container { max-width: 1280px; padding: 0 24px; }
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

.rp-ai {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  margin: 0 0 16px;
  padding: 14px 16px;
  border: 1px solid #d9d2f7;
  border-radius: 12px;
  background: linear-gradient(180deg, #fff 0%, #fbfaff 100%);
  box-shadow: 0 2px 8px rgba(76, 48, 177, 0.06);
}
.rp-ai__mark {
  display: inline-grid;
  flex: none;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: linear-gradient(135deg, #6d4cff, #b34cff);
  color: #fff;
  font-size: 18px;
  line-height: 1;
}
.rp-ai__body { min-width: 0; flex: 1; }
.rp-ai__title { margin: 0 0 4px; color: #0c0e31; font-size: 16px; font-weight: 600; line-height: 22px; }
.rp-ai__text { margin: 0; color: #35383b; font-size: 14px; line-height: 20px; }
.rp-ai__toggle {
  margin-top: 6px;
  padding: 0;
  border: 0;
  background: transparent;
  color: #346df1;
  font: inherit;
  font-weight: 500;
  cursor: pointer;
}
.rp-ai__toggle { display: inline-flex; align-items: center; min-height: 24px; }
.rp-ai__toggle:hover { text-decoration: underline; }
@media (max-width: 640px) {
  .rp-ai { padding: 12px; }
}
.rp-tabpanel :deep(.pr-section) { scroll-margin-top: calc(var(--header-h) + 120px); }

@media (max-width: 1279px) {
  .rp-metrics { grid-template-columns: repeat(3, minmax(0, 1fr)); row-gap: 18px; }
  .rp-metric:nth-child(3n + 1) { padding-left: 0; border-left: 0; }
}
@media (max-width: 1119px) {
  .rp { padding: 12px 0 44px; }
  .rp .container { max-width: 1280px; padding: 0 16px; }
  .rp-report { gap: 16px; }
  .rp-summary-grid { grid-template-columns: minmax(0, 1fr); }
  .rp-tab-body, .rp-summary { gap: 12px; }
  .rp-summary-grid { gap: 12px; }
}
@media (max-width: 768px) {
  .rp .container { padding: 0 8px; }
}
@media (max-width: 640px) {
  .rp--sticky-offset { padding-bottom: 96px; }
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
.rp .rp-ai { padding: 20px 22px; background: var(--brand-bg); border: 0; border-top: 3px solid var(--brand); border-radius: 0; box-shadow: none; margin: 0; }
.rp .rp-ai__mark { width: 22px; height: 22px; background: var(--brand); border-radius: 0; box-shadow: none; }
.rp .rp-ai__title { font: 600 21px/1.3 var(--font-display); color: var(--desk-ink); margin-bottom: 8px; }
.rp .rp-ai__text { font: 15px/1.55 var(--font-sans); max-width: 104ch; }
.rp .rp-ai__toggle { color: var(--brand); }
@media (prefers-reduced-motion: no-preference) {
  .rp-tabpanel > * { animation: open-panel .22s ease-out; }
  @keyframes open-panel { from { opacity: .5; transform: translateY(5px); } }
}
.rp { background:#f1f4fa; --desk-ink:#141e3b; --brand:#354ad4; --brand-bg:#ebeeff; --text-soft:#435170; --font-display:Rubik,var(--font-sans); --desk-line:#dee4f0; --text:#192440; --text-mute:#566580 }
.rp .container { max-width:1512px }
.rp-tabpanel { scroll-margin-top:114px }
.rp .rp-ai { border:0; border-radius:18px; background:white; padding:22px }
@media(min-width:1150px) {
  .rp-report { display:grid; grid-template-columns:222px minmax(0,1fr); grid-template-rows:auto 1fr; gap:20px 24px }
  .rp-report > :deep(.pr-hero),.rp-tabpanel { grid-column:2 }
  .rp-tabpanel { scroll-margin-top:76px }
}
</style>
