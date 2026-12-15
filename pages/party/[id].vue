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

const sourcesState = computed<SectionState>(() =>
  report.value?.sources?.length ? 'has-data' : 'no-data',
)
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
          <aside class="rp-aside">
            <PartyReportNav :items="navItems" />
          </aside>

          <div class="rp-content">
            <PartyReportSection
              v-for="group in REPORT_GROUPS"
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
                    :source="sourceLabel(source.source)"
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
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.rp {
  padding: 22px 0 72px;
  background: var(--bg);
}

.rp-crumbs { margin-bottom: 16px; }
.rp-back {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-height: 44px;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 500;
  letter-spacing: 0.02em;
  transition: color var(--dur-fast) ease;
}
.rp-back:hover { color: var(--brand); }

.rp-state { display: flex; flex-direction: column; gap: 12px; min-height: calc(100vh - 150px); }
.rp-loading-text { margin: 0; color: var(--text-soft); font-size: var(--text-sm); }

.rp-report { display: flex; flex-direction: column; gap: 20px; }
.rp-layout {
  display: grid;
  grid-template-columns: 238px minmax(0, 1fr);
  gap: 24px;
  align-items: start;
}
.rp-aside {
  position: sticky;
  top: var(--header-h);
  z-index: 40;
  align-self: start;
  min-width: 0;
}
.rp-content {
  display: flex;
  flex-direction: column;
  gap: 18px;
  min-width: 0;
  counter-reset: dossier-section;
}
.rp-content > .pr-section:nth-child(4n+1) { border-top-color: var(--brand); }
.rp-content > .pr-section:nth-child(4n+2) { border-top-color: var(--brass-bright); }
.rp-content > .pr-section:nth-child(4n+3) { border-top-color: var(--teal); }
.rp-content > .pr-section:nth-child(4n+4) { border-top-color: var(--coral); }
.rp-content > .pr-section:nth-child(4n+1) :deep(.pr-section__title::before) { color: var(--brand); }
.rp-content > .pr-section:nth-child(4n+2) :deep(.pr-section__title::before) { color: var(--brass); }
.rp-content > .pr-section:nth-child(4n+3) :deep(.pr-section__title::before) { color: var(--teal); }
.rp-content > .pr-section:nth-child(4n+4) :deep(.pr-section__title::before) { color: var(--coral); }
.rp-card {
  min-width: 0;
  padding: 22px 28px 24px;
  border: 1px solid var(--line);
  border-top: 3px solid var(--brass-bright);
  border-radius: 0;
  background: var(--surface);
}
.rp-sources-card { scroll-margin-top: calc(var(--header-h) + 64px); }
.rp-sources-card:focus { outline: none; }
.rp-sources-card:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 2px; }
.rp-card__head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px 12px;
  margin-bottom: 12px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--line);
}
.rp-card__title {
  margin: 0;
  color: var(--text);
  font-family: var(--font-display);
  font-size: clamp(21px, 2.2vw, 27px);
  font-weight: 600;
  line-height: 1.2;
  letter-spacing: -0.01em;
}
.rp-card__title::before {
  content: "16";
  display: inline-block;
  margin-right: 12px;
  color: var(--coral);
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 500;
  letter-spacing: 0.04em;
  vertical-align: 0.35em;
}
.rp-small {
  margin: 0 0 14px;
  color: var(--text-mute);
  font-family: var(--font-mono);
  font-size: 11px;
  line-height: 1.55;
}
.rp-sources {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 22px;
  margin: 0;
  padding: 0;
  list-style: none;
  border-top: 1px solid var(--line);
}
.rp-source {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  min-width: 0;
  padding: 10px 0;
  border-bottom: 1px solid var(--line);
}
.rp-source__name { color: var(--text-soft); font-size: var(--text-sm); line-height: 1.45; }
.rp-source__name a {
  color: var(--brand);
  font-weight: 500;
  text-decoration: underline;
  text-underline-offset: 2px;
}
.rp-source__name a:hover { color: var(--brand-hover); }
.rp-disclaimer {
  margin: 16px 0 0;
  padding-top: 14px;
  border-top: 1px solid var(--line);
  color: var(--text-mute);
  font-size: 12px;
  line-height: 1.6;
  max-width: 90ch;
}
.rp-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 0 16px;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  font-size: var(--text-sm);
  font-weight: 600;
  text-decoration: none;
  transition: background var(--dur-fast) ease, border-color var(--dur-fast) ease, color var(--dur-fast) ease;
}
.rp-btn--primary { border-color: var(--brand); background: var(--brand); color: var(--on-brand); }
.rp-btn--primary:hover { background: var(--brand-hover); border-color: var(--brand-hover); }
.rp-btn--secondary { border-color: var(--line-strong); background: var(--surface); color: var(--text); }
.rp-btn--secondary:hover { border-color: var(--brand); background: var(--brand-bg); color: var(--brand); }
.rp :deep(.ds-error__retry) { min-height: 44px; padding: 0 16px; }

@media (max-width: 960px) {
  .rp { padding: 14px 0 56px; }
  .rp-report { gap: 12px; }
  .rp-layout { grid-template-columns: minmax(0, 1fr); gap: 12px; }
  .rp-aside { top: var(--header-h); padding-top: 0; }
  .rp-sources-card { scroll-margin-top: calc(var(--header-h) + 76px); }
  .rp-card { padding: 16px 14px 18px; }
  .rp-card__title::before { display: block; margin: 0 0 6px; vertical-align: baseline; }
}
@media (max-width: 560px) {
  .rp-sources { grid-template-columns: minmax(0, 1fr); }
}
@media (prefers-reduced-motion: reduce) {
  .rp-back, .rp-btn { transition: none; }
}
</style>
