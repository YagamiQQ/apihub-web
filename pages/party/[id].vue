<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  type PartyCheck,
  type PartyDictionaries,
  type SectionState,
  type ReportNavItem,
  REPORT_GROUPS,
  getSection,
  groupState,
  navCountLabel,
  sectionState,
  sourceLabel,
  stateBadgeLabel,
  stateTone,
  formatDateTimeRu,
  normalizePartyReport,
} from '~/utils/party-report'

type LoadState = 'loading' | 'success' | 'error'

const route = useRoute()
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
    const response = await fetch(`/api/v1/party/check?${params.toString()}`, {
      headers,
      signal: local.signal,
    })

    let json: any = null
    try {
      json = await response.json()
    } catch {
      json = null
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

const navItems = computed<ReportNavItem[]>(() => {
  const current = report.value
  if (!current) return []

  const items: ReportNavItem[] = [
    {
      id: 'summary',
      label: 'Сводка',
      state: 'has-data',
      countLabel: current.risks.length ? String(current.risks.length) : '—',
    },
  ]

  for (const group of REPORT_GROUPS) {
    const members = group.keys.map(key => ({
      key,
      section: getSection(current, key),
    }))
    const overall = groupState(members)
    let countLabel: string
    if (overall !== 'has-data') {
      countLabel = navCountLabel(members[0].key, members[0].section, current, overall)
    } else {
      const withData = members.find(m => sectionState(m.key, m.section) === 'has-data') ?? members[0]
      countLabel = navCountLabel(withData.key, withData.section, current, 'has-data')
    }
    items.push({
      id: group.id,
      label: group.title,
      state: overall,
      countLabel,
    })
  }

  const sourcesState: SectionState = current.sources.length ? 'has-data' : 'no-data'
  items.push({
    id: 'sources',
    label: 'Источники и методология',
    state: sourcesState,
    countLabel: current.sources.length ? String(current.sources.length) : 'нет данных',
  })

  return items
})

const SIDE_GROUP_IDS = ['rnp', 'rosstat', 'registries', 'events']
const mainGroups = REPORT_GROUPS.filter(group => !SIDE_GROUP_IDS.includes(group.id))
const sideGroups = REPORT_GROUPS.filter(group => SIDE_GROUP_IDS.includes(group.id))

const sourcesState = computed<SectionState>(() =>
  report.value?.sources?.length ? 'has-data' : 'no-data',
)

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
</script>

<template>
  <div class="rp">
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

        <div class="rp-layout">
          <div class="rp-nav-col">
            <PartyReportNav :items="navItems" />
          </div>

          <div class="rp-content">
            <PartyReportSection
              v-for="group in mainGroups"
              :id="group.id"
              :key="group.id"
              :title="group.title"
              :keys="group.keys"
              :report="report"
              :dictionaries="dictionaries"
            />
          </div>

          <aside class="rp-aside" aria-label="Дополнительные разделы и источники">
            <PartyReportSection
              v-for="group in sideGroups"
              :id="group.id"
              :key="group.id"
              :title="group.title"
              :keys="group.keys"
              :report="report"
              :dictionaries="dictionaries"
            />

            <section
              id="sources"
              class="rp-card rp-sources-card"
              tabindex="-1"
              aria-labelledby="rp-sources-title"
            >
              <div class="rp-card__head">
                <h2 id="rp-sources-title" class="rp-card__title">Источники и методология</h2>
                <StatusBadge :label="stateBadgeLabel(sourcesState)" :tone="stateTone(sourcesState)" />
              </div>
              <p class="rp-small">
                Проверено {{ formatDateTimeRu(report.checked_at) }} · источников: {{ report.sources.length }} ·
                правил: {{ report.rules_version }}
              </p>
              <ul v-if="report.sources.length" class="rp-sources">
                <li v-for="source in report.sources" :key="source.source" class="rp-source">
                  <span class="rp-source__name">
                    <a v-if="source.url" :href="source.url" target="_blank" rel="noopener noreferrer">
                      {{ sourceLabel(source.source) }}
                    </a>
                    <template v-else>{{ sourceLabel(source.source) }}</template>
                  </span>
                  <SourceBadge
                    :source="sourceShortLabel(source.source)"
                    :updated-at="source.updated_at"
                    :as-of="source.as_of"
                    :available="source.available"
                    :reason="source.error || ''"
                  />
                </li>
              </ul>
              <PartyNoDataNote v-else text="Нет данных" reason="Список источников не передан" />
              <p class="rp-disclaimer">{{ report.disclaimer }}</p>
            </section>
          </aside>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.rp {
  padding: 14px 0 48px;
  background: var(--bg);
}
.rp .container { max-width: 1408px; }
.rp-crumbs { margin-bottom: 8px; }
.rp-back {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 36px;
  color: var(--text-soft);
  font-size: 13px;
  font-weight: 500;
  transition: color var(--dur-fast) ease, transform var(--dur-fast) var(--ease-out);
}
.rp-back:hover { color: var(--brand); transform: translateX(-2px); }

.rp-state { display: flex; flex-direction: column; gap: 12px; min-height: calc(100vh - 150px); }
.rp-loading-text { margin: 0; color: var(--text-soft); font-size: var(--text-sm); }

.rp-report {
  display: flex;
  flex-direction: column;
  gap: 12px;
  width: 100%;
  max-width: 1360px;
  margin: 0 auto;
}
.rp-layout {
  display: grid;
  grid-template-columns: 210px minmax(0, 1fr) 290px;
  gap: 16px;
  align-items: start;
}
.rp-nav-col {
  align-self: stretch;
  min-width: 0;
}
.rp-content {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}
.rp-aside { min-width: 0; display: flex; flex-direction: column; gap: 12px; align-self: start; }

.rp-card {
  min-width: 0;
  padding: 14px 16px 16px;
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  background: var(--surface);
  box-shadow: var(--shadow-sm);
}
.rp-sources-card { scroll-margin-top: calc(var(--header-h) + 16px); }
.rp-sources-card:focus { outline: none; }
.rp-sources-card:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 2px; }
.rp-card__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 10px;
  margin-bottom: 8px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--line);
}
.rp-card__title {
  margin: 0;
  color: var(--text);
  font-family: var(--font-sans);
  font-size: 16px;
  font-weight: 600;
  line-height: 1.3;
}
.rp-small {
  margin: 0 0 8px;
  color: var(--text-mute);
  font-size: 11px;
  line-height: 1.5;
}
.rp-sources {
  display: flex;
  flex-direction: column;
  gap: 0;
  margin: 0;
  padding: 0;
  list-style: none;
}
.rp-source {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  min-width: 0;
  padding: 7px 0;
  border-bottom: 1px solid var(--line);
}
.rp-source:last-child { border-bottom: 0; }
.rp-source__name { color: var(--text-soft); font-size: 12px; line-height: 1.4; }
.rp-source__name a { color: var(--brand); font-weight: 500; text-decoration: none; }
.rp-source__name a:hover { text-decoration: underline; text-underline-offset: 2px; }
.rp-disclaimer {
  margin: 10px 0 0;
  padding-top: 10px;
  border-top: 1px solid var(--line);
  color: var(--text-mute);
  font-size: 11px;
  line-height: 1.55;
}
.rp-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 40px;
  padding: 0 14px;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  font-size: var(--text-sm);
  font-weight: 600;
  text-decoration: none;
  transition: background var(--dur-fast) ease, border-color var(--dur-fast) ease, color var(--dur-fast) ease, transform var(--dur-fast) var(--ease-out);
}
.rp-btn:hover { transform: translateY(-1px); }
.rp-btn--primary { border-color: var(--brand); background: var(--brand); color: var(--on-brand); }
.rp-btn--primary:hover { background: var(--brand-hover); border-color: var(--brand-hover); }
.rp-btn--secondary { border-color: var(--line-strong); background: var(--surface); color: var(--text); }
.rp-btn--secondary:hover { border-color: var(--brand); background: var(--brand-bg); color: var(--brand); }
.rp :deep(.ds-error__retry) { min-height: 40px; padding: 0 14px; }

.rp-aside :deep(.pr-section) { padding: 12px 14px 14px; }
.rp-aside :deep(.pr-section__title) { font-size: 15px; }

@media (min-width: 1280px) and (max-width: 1399px) {
  .rp-layout { grid-template-columns: 190px minmax(0, 1fr) 260px; gap: 12px; }
}
@media (min-width: 1024px) and (max-width: 1279px) {
  .rp-report { max-width: 1120px; }
  .rp-layout {
    grid-template-columns: 190px minmax(0, 1fr);
    gap: 12px;
  }
  .rp-nav-col { grid-column: 1; grid-row: 1 / span 2; }
  .rp-content { grid-column: 2; grid-row: 1; }
  .rp-aside { grid-column: 2; grid-row: 2; }
}
@media (max-width: 1023px) {
  .rp { padding: 10px 0 40px; }
  .rp .container { max-width: 1280px; }
  .rp-report { gap: 10px; max-width: none; }
  .rp-layout { display: block; }
  .rp-nav-col { display: contents; }
  .rp-content { gap: 10px; margin-top: 10px; }
  .rp-aside { margin-top: 10px; }
  .rp-sources-card { scroll-margin-top: calc(var(--header-h) + 72px); }
}
@media (prefers-reduced-motion: reduce) {
  .rp-back, .rp-btn { transition: none; }
  .rp-back:hover, .rp-btn:hover { transform: none; }
}
</style>
