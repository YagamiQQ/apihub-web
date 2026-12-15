<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

interface PartyName {
  short_with_opf?: string | null
  full_with_opf?: string | null
}

interface PartyIdentity {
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

interface PartyStatus {
  code: string
  label: string
  active: boolean
  source: string
  updated_at: string
}

interface PartySourceRef {
  source: string
  available: boolean
  updated_at?: string | null
  as_of?: string | null
  url?: string | null
  error?: string | null
}

interface PartyRisk {
  code: string
  severity: string
  message: string
  source: string
  evidence?: unknown
}

interface PartyCheck {
  inn: string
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
  sections?: Record<string, { available?: boolean; locked?: boolean }> | null
  disclaimer: string
}

type LoadState = 'loading' | 'success' | 'error'

const route = useRoute()
const { accessToken } = useAuth()

const state = ref<LoadState>('loading')
const report = ref<PartyCheck | null>(null)
const errorTitle = ref('')
const errorMessage = ref('')
const errorHint = ref('')
const errorKind = ref<'bad' | 'not-found' | 'payment' | 'unavailable' | 'network' | 'timeout' | 'unknown'>('unknown')
const slowHint = ref(false)

let controller: AbortController | null = null
let requestSeq = 0

const companyId = computed(() => String(route.params.id ?? '').trim())

const shortName = computed(() => {
  const name = report.value?.identity?.name
  return name?.short_with_opf || name?.full_with_opf || report.value?.inn || 'Компания'
})

const fullName = computed(() => {
  const name = report.value?.identity?.name
  if (!name?.full_with_opf) return ''
  return name.full_with_opf === shortName.value ? '' : name.full_with_opf
})

const riskLevel = computed<'low' | 'medium' | 'high' | 'critical' | 'unknown'>(() => {
  const level = report.value?.risk_level
  if (level === 'LOW') return 'low'
  if (level === 'MEDIUM') return 'medium'
  if (level === 'HIGH') return 'high'
  return 'unknown'
})

const riskLabel = computed(() => {
  const level = report.value?.risk_level
  if (level === 'LOW') return 'Низкий риск'
  if (level === 'MEDIUM') return 'Средний риск'
  if (level === 'HIGH') return 'Высокий риск'
  if (level === 'INFO') return 'Информационный уровень'
  return 'Недостаточно данных'
})

const statusTone = computed<'ok' | 'bad' | 'neutral'>(() => {
  const status = report.value?.status
  if (!status) return 'neutral'
  if (status.active) return 'ok'
  if (status.code === 'LIQUIDATED' || status.code === 'BANKRUPT') return 'bad'
  return 'neutral'
})

const mspLabel = computed(() => {
  const identity = report.value?.identity
  if (!identity) return ''
  if (!identity.is_msp) return 'Не входит в МСП'
  const categories: Record<string, string> = {
    MICRO: 'Микропредприятие',
    SMALL: 'Малое предприятие',
    MEDIUM: 'Среднее предприятие',
  }
  const category = identity.msp_category ? categories[identity.msp_category] ?? identity.msp_category : ''
  return category ? `В реестре МСП · ${category}` : 'В реестре МСП'
})

const SOURCE_LABELS: Record<string, string> = {
  egrul: 'ЕГРЮЛ / ЕГРИП',
  msp: 'Реестр МСП',
  bfo: 'Бухгалтерская отчётность (ГИР БО)',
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
}

function sourceLabel(source?: string | null): string {
  if (!source) return 'Источник'
  return SOURCE_LABELS[source.toLowerCase()] ?? source
}

function formatDateTime(value?: string | null): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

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

    if (seq !== requestSeq || local.signal.aborted) return
    report.value = json.data as PartyCheck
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
        <header class="rp-head">
          <div class="rp-head__copy">
            <p class="rp-eyebrow">Отчёт по компании</p>
            <h1 class="rp-company__name">{{ shortName }}</h1>
            <p v-if="fullName" class="rp-full">{{ fullName }}</p>
            <p class="rp-meta">
              <span v-if="report.identity.type === 'INDIVIDUAL'">ИП</span>
              <span v-else>Юридическое лицо</span>
              <template v-if="report.identity.opf"><span>· {{ report.identity.opf }}</span></template>
              <template v-if="report.identity.region"><span>· {{ report.identity.region }}</span></template>
            </p>
          </div>
          <div class="rp-badges">
            <StatusBadge :label="report.status.label || report.status.code" :tone="statusTone" />
            <RiskBadge :level="riskLevel" :label="riskLabel" :score="report.scoring?.score ?? null" />
          </div>
        </header>

        <p class="rp-stub-note" role="note">
          Каркас отчёта (этап B2): полные разделы, sticky-навигация и доступ
          anonymous/registered/PRO появятся на этапах B3–B5. Ниже — сводка
          строго из контракта <code>/api/v1/party/check</code>.
        </p>

        <div class="rp-layout">
          <section class="rp-card" aria-labelledby="rp-summary-title">
            <div class="rp-card__head">
              <h2 id="rp-summary-title" class="rp-card__title">Сводка</h2>
              <SourceBadge
                v-if="report.status.source"
                :source="sourceLabel(report.status.source)"
                :updated-at="report.status.updated_at"
              />
            </div>
            <dl class="rp-grid">
              <div class="rp-grid__item">
                <dt>ИНН</dt>
                <dd>{{ report.identity.inn || report.inn }}</dd>
              </div>
              <div v-if="report.identity.ogrn || report.ogrn" class="rp-grid__item">
                <dt>ОГРН</dt>
                <dd>{{ report.identity.ogrn || report.ogrn }}</dd>
              </div>
              <div v-if="report.identity.kpp" class="rp-grid__item">
                <dt>КПП</dt>
                <dd>{{ report.identity.kpp }}</dd>
              </div>
              <div class="rp-grid__item">
                <dt>Статус</dt>
                <dd>{{ report.status.label || report.status.code }}</dd>
              </div>
              <div class="rp-grid__item">
                <dt>Реестр МСП</dt>
                <dd>{{ mspLabel }}</dd>
              </div>
              <div class="rp-grid__item">
                <dt>Дата актуальности</dt>
                <dd>{{ formatDateTime(report.checked_at) }}</dd>
              </div>
              <div v-if="report.identity.okved" class="rp-grid__item rp-grid__item--wide">
                <dt>Основной ОКВЭД</dt>
                <dd>
                  {{ report.identity.okved }}<template v-if="report.identity.okved_name"> — {{ report.identity.okved_name }}</template>
                </dd>
              </div>
              <div v-if="report.identity.address" class="rp-grid__item rp-grid__item--wide">
                <dt>Адрес</dt>
                <dd>{{ report.identity.address }}</dd>
              </div>
            </dl>
          </section>

          <aside class="rp-card" aria-labelledby="rp-risk-title">
            <div class="rp-card__head">
              <h2 id="rp-risk-title" class="rp-card__title">Риски и надёжность</h2>
            </div>
            <p class="rp-risk-line">
              Вердикт: <strong>{{ riskLabel }}</strong>
              <template v-if="typeof report.scoring?.score === 'number'"> · балл {{ report.scoring.score }}</template>
            </p>
            <p v-if="report.scoring?.rules_version" class="rp-small">
              Правила: {{ report.scoring.rules_version }}
            </p>
            <ul v-if="report.risks.length" class="rp-risk-list">
              <li v-for="risk in report.risks" :key="risk.code + risk.message">
                <span class="rp-risk-severity">{{ risk.severity }}</span>
                <span>{{ risk.message }}</span>
              </li>
            </ul>
            <p v-else class="rp-small">Рисков не выявлено по доступным правилам.</p>
          </aside>
        </div>

        <section class="rp-card" aria-labelledby="rp-sources-title">
          <div class="rp-card__head">
            <h2 id="rp-sources-title" class="rp-card__title">Источники и методология</h2>
            <p class="rp-small">
              Проверено {{ formatDateTime(report.checked_at) }} · источников: {{ report.sources.length }} · правил: {{ report.rules_version }}
            </p>
          </div>
          <ul class="rp-sources">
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
          <p class="rp-disclaimer">{{ report.disclaimer }}</p>
        </section>
      </div>
    </div>
  </div>
</template>

<style scoped>
.rp {
  padding: 24px 0 64px;
}

.rp-crumbs {
  margin-bottom: 16px;
}

.rp-back {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 44px;
  color: var(--brand);
  font-size: var(--text-sm);
  font-weight: var(--weight-bold);
}

.rp-back:hover {
  color: var(--brand-hover);
  text-decoration: underline;
  text-underline-offset: 2px;
}

.rp-state {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.rp-loading-text {
  margin: 0;
  color: var(--text-soft);
  font-size: var(--text-sm);
}

.rp-report {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.rp-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}

.rp-head__copy {
  min-width: 0;
}

.rp-eyebrow {
  margin: 0 0 6px;
  color: var(--brand);
  font-size: var(--text-xs);
  font-weight: var(--weight-heavy);
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.rp-company__name {
  margin: 0;
  color: var(--text);
  font-size: clamp(1.7rem, 3.6vw, 2.4rem);
  font-weight: var(--weight-heavy);
  line-height: 1.12;
  letter-spacing: -0.02em;
  overflow-wrap: anywhere;
}

.rp-full {
  margin: 8px 0 0;
  color: var(--text-soft);
  font-size: var(--text-md);
  line-height: 1.45;
  overflow-wrap: anywhere;
}

.rp-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 8px;
  margin: 8px 0 0;
  color: var(--text-mute);
  font-size: var(--text-sm);
  line-height: 1.45;
}

.rp-badges {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.rp-stub-note {
  margin: 0;
  padding: 12px 14px;
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  background: var(--bg-subtle);
  color: var(--text-soft);
  font-size: var(--text-sm);
  line-height: 1.5;
}

.rp-stub-note code {
  padding: 1px 5px;
  border-radius: var(--radius-xs);
  background: var(--bg-muted);
  font-size: var(--text-xs);
}

.rp-layout {
  display: grid;
  grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr);
  gap: 16px;
  align-items: start;
}

.rp-card {
  min-width: 0;
  padding: 18px 20px;
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  background: var(--surface);
}

.rp-card__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
  margin-bottom: 12px;
}

.rp-card__title {
  margin: 0;
  color: var(--text);
  font-size: var(--text-lg);
  font-weight: var(--weight-bold);
  line-height: 1.3;
}

.rp-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0;
  margin: 0;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  background: var(--surface);
}

.rp-grid__item {
  min-width: 0;
  padding: 9px 12px;
  border-right: 1px solid var(--line);
  border-bottom: 1px solid var(--line);
}

.rp-grid__item--wide {
  grid-column: 1 / -1;
}

.rp-grid__item dt {
  color: var(--text-mute);
  font-size: var(--text-xs);
  line-height: 1.4;
}

.rp-grid__item dd {
  margin: 2px 0 0;
  color: var(--text);
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
  line-height: 1.45;
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;
}

.rp-risk-line {
  margin: 0 0 6px;
  color: var(--text);
  font-size: var(--text-md);
  line-height: 1.45;
}

.rp-small {
  margin: 0;
  color: var(--text-mute);
  font-size: var(--text-sm);
  line-height: 1.5;
}

.rp-risk-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 12px 0 0;
  padding: 0;
  list-style: none;
}

.rp-risk-list li {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 8px;
  color: var(--text-soft);
  font-size: var(--text-sm);
  line-height: 1.5;
}

.rp-risk-severity {
  color: var(--bad);
  font-weight: var(--weight-bold);
}

.rp-sources {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px 16px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.rp-source {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.rp-source__name {
  color: var(--text-soft);
  font-size: var(--text-sm);
  line-height: 1.45;
}

.rp-source__name a {
  color: var(--brand);
  font-weight: var(--weight-semibold);
}

.rp-source__name a:hover {
  color: var(--brand-hover);
  text-decoration: underline;
  text-underline-offset: 2px;
}

.rp-disclaimer {
  margin: 14px 0 0;
  padding-top: 12px;
  border-top: 1px solid var(--line);
  color: var(--text-mute);
  font-size: var(--text-xs);
  line-height: 1.55;
}

.rp-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 0 16px;
  border: 1px solid transparent;
  border-radius: var(--radius-md);
  font-size: var(--text-sm);
  font-weight: var(--weight-bold);
  text-decoration: none;
}

.rp-btn--primary {
  border-color: var(--brand);
  background: var(--brand);
  color: var(--on-brand);
}

.rp-btn--primary:hover {
  background: var(--brand-hover);
  border-color: var(--brand-hover);
}

.rp-btn--secondary {
  border-color: var(--line-strong);
  background: var(--surface);
  color: var(--text);
}

.rp-btn--secondary:hover {
  border-color: var(--brand);
  background: var(--bg-subtle);
  color: var(--brand);
}

.rp :deep(.ds-error__retry) {
  min-height: 44px;
  padding: 0 16px;
}

@media (max-width: 860px) {
  .rp-layout {
    grid-template-columns: minmax(0, 1fr);
  }

  .rp-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 560px) {
  .rp-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .rp-sources {
    grid-template-columns: minmax(0, 1fr);
  }

  .rp-badges {
    width: 100%;
  }
}
</style>
