<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import {
  type PartyCheck,
  type SectionState,
  MSP_CATEGORY_LABELS,
  RISK_SEVERITY_LABELS,
  getSection,
  latestFinanceYear,
  noDataReason,
  sectionState,
  sourceLabel,
  stateBadgeLabel,
  stateTone,
  formatNumberRu,
} from '~/utils/party-report'

const props = defineProps<{
  report: PartyCheck
}>()

const { accessToken } = useAuth()
const { openLogin } = useAuthModal()

const TRACK_KEY = 'apihub-tracked-companies-v1'
const tracked = ref(false)
const trackMessage = ref('')

function readTracked(): string[] {
  if (!import.meta.client) return []
  try {
    const raw = window.localStorage.getItem(TRACK_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed.filter((v: unknown) => typeof v === 'string') : []
  } catch {
    return []
  }
}

function syncTracked() {
  tracked.value = readTracked().includes(props.report.inn)
}

function toggleTracking() {
  if (!accessToken.value) {
    trackMessage.value = 'Войдите, чтобы отслеживать изменения компании.'
    openLogin()
    return
  }
  const list = readTracked()
  const exists = list.includes(props.report.inn)
  const next = exists ? list.filter(inn => inn !== props.report.inn) : [...list, props.report.inn]
  try {
    window.localStorage.setItem(TRACK_KEY, JSON.stringify(next))
  } catch {
    // localStorage может быть недоступен — состояние всё равно переключаем в UI
  }
  tracked.value = !exists
  trackMessage.value = tracked.value
    ? 'Компания добавлена в отслеживаемые.'
    : 'Отслеживание компании отключено.'
}

onMounted(syncTracked)
watch(() => props.report.inn, syncTracked)

const shortName = computed(() => {
  const name = props.report.identity?.name
  return name?.short_with_opf || name?.full_with_opf || props.report.inn || 'Компания'
})

const fullName = computed(() => {
  const name = props.report.identity?.name
  if (!name?.full_with_opf) return ''
  return name.full_with_opf === shortName.value ? '' : name.full_with_opf
})

const entityTypeLabel = computed(() =>
  props.report.identity?.type === 'INDIVIDUAL' ? 'Индивидуальный предприниматель' : 'Юридическое лицо',
)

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

const statusTone = computed<'ok' | 'bad' | 'neutral'>(() => {
  const status = props.report.status
  if (!status) return 'neutral'
  if (status.active) return 'ok'
  if (status.code === 'LIQUIDATED' || status.code === 'BANKRUPT') return 'bad'
  return 'neutral'
})

const riskSection = computed(() => getSection(props.report, 'risks'))
const riskSectionState = computed<SectionState>(() => sectionState('risks', riskSection.value))

const egrulData = computed<Record<string, any>>(() => getSection(props.report, 'egrul')?.data || {})

const profileRows = computed<Array<{ label: string; value: string }>>(() => {
  const rows: Array<{ label: string; value: string }> = []
  const regDate = egrulData.value.registration_date || egrulData.value.dateReg || egrulData.value.date_reg
  if (regDate) {
    const date = new Date(regDate)
    rows.push({
      label: 'Дата регистрации',
      value: Number.isNaN(date.getTime())
        ? String(regDate)
        : new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(date),
    })
  }
  const address = egrulData.value.address || props.report.identity?.address
  if (address) rows.push({ label: 'Адрес', value: String(address) })
  const okvedCode = egrulData.value.okved || props.report.identity?.okved
  const okvedName = egrulData.value.okved_name || egrulData.value.okvedText || props.report.identity?.okved_name
  if (okvedCode) {
    rows.push({
      label: 'Основной ОКВЭД',
      value: okvedName ? `${okvedCode} — ${okvedName}` : String(okvedCode),
    })
  }
  const capital = egrulData.value.capital ?? egrulData.value.charterCapital
  if (capital !== null && capital !== undefined && capital !== '') {
    rows.push({ label: 'Уставный капитал', value: formatRub(capital) })
  }
  const managerName = egrulData.value.manager?.name
  if (managerName) {
    rows.push({
      label: 'Руководитель',
      value: `${egrulData.value.manager.position || 'Руководитель'}: ${managerName}`,
    })
  }
  return rows
})

const scoringLabel = computed(() => {
  const score = props.report.scoring?.score
  const grade = props.report.scoring?.grade
  if (score === null || score === undefined) return grade ? `Оценка ${grade}` : ''
  const scoreText = `${Math.round(Number(score))}/100`
  return grade ? `Оценка ${grade} · ${scoreText}` : `Оценка ${scoreText}`
})

const mspLabel = computed(() => {
  const identity = props.report.identity
  if (!identity) return ''
  if (!identity.is_msp) return 'Не входит в реестр МСП'
  const category = identity.msp_category
    ? MSP_CATEGORY_LABELS[identity.msp_category] ?? identity.msp_category
    : ''
  return category ? `В реестре МСП · ${category}` : 'В реестре МСП'
})

const lockedSections = computed(() =>
  Object.values(props.report.sections || {}).filter(section => section?.locked).length,
)

const unavailableSources = computed(() =>
  props.report.sources.filter(source => source.available === false).length,
)

const sourcesCount = computed(() => props.report.sources.length)

function formatRub(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—'
  const numeric = typeof value === 'number' ? value : Number(String(value).replace(/\s/g, '').replace(',', '.'))
  if (!Number.isFinite(numeric)) return String(value)
  return new Intl.NumberFormat('ru-RU', {
    style: 'currency',
    currency: 'RUB',
    maximumFractionDigits: 0,
  }).format(numeric)
}

function plural(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10
  const mod100 = n % 100
  if (mod10 === 1 && mod100 !== 11) return one
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few
  return many
}

interface KeyFact {
  key: string
  label: string
  state: SectionState
  value: string
  amount: number | null
  currency: string
  caption: string
  reason: string
  section: ReturnType<typeof getSection>
}

function factState(key: string): { state: SectionState; section: ReturnType<typeof getSection> } {
  // Для МСП базовый признак есть в identity (доступен анониму), но провенанс и
  // состояние берём из секции msp, если она пришла в ответе.
  const section = getSection(props.report, key)
  return { state: sectionState(key, section), section }
}

const keyFacts = computed<KeyFact[]>(() => {
  const facts: KeyFact[] = []

  // 1. Выручка (последний доступный отчётный год)
  {
    const { state, section } = factState('finance')
    const fact: KeyFact = {
      key: 'finance',
      label: 'Выручка',
      state,
      value: '',
      amount: null,
      currency: 'RUB',
      caption: '',
      reason: section?.error || '',
      section,
    }
    if (state === 'pro') {
      fact.value = 'Доступно в PRO'
    } else if (state === 'unavailable') {
      fact.value = 'Источник недоступен'
    } else if (state === 'no-data') {
      fact.value = 'Нет данных'
      fact.caption = noDataReason('finance', section)
    } else {
      const latest = latestFinanceYear(section)
      const currency = section?.data?.currency || 'RUB'
      if (latest && latest.revenue !== null && latest.revenue !== undefined) {
        fact.amount = Number(latest.revenue)
        fact.currency = currency
        fact.value = formatRub(latest.revenue)
        fact.caption = `за ${latest.year} год`
      } else {
        fact.value = 'Нет данных'
        fact.caption = 'Отчётность за доступные годы не содержит выручки'
      }
    }
    facts.push(fact)
  }

  // 2. Суды
  {
    const { state, section } = factState('courts')
    const fact: KeyFact = {
      key: 'courts',
      label: 'Суды',
      state,
      value: '',
      amount: null,
      currency: 'RUB',
      caption: '',
      reason: section?.error || '',
      section,
    }
    if (state === 'pro') {
      fact.value = 'Доступно в PRO'
    } else if (state === 'unavailable') {
      fact.value = 'Источник недоступен'
    } else if (state === 'no-data') {
      fact.value = 'Нет данных'
    } else {
      const total = Number(section?.data?.summary?.total ?? 0)
      fact.value = `${formatNumberRu(total)} ${plural(total, 'дело', 'дела', 'дел')}`
      const amount = Number(section?.data?.summary?.total_amount ?? 0)
      fact.caption = amount > 0 ? `Сумма исков: ${formatRub(amount)}` : 'Иски без указанной суммы'
    }
    facts.push(fact)
  }

  // 3. ФССП
  {
    const { state, section } = factState('fssp')
    const fact: KeyFact = {
      key: 'fssp',
      label: 'Исполнительные производства',
      state,
      value: '',
      amount: null,
      currency: 'RUB',
      caption: '',
      reason: section?.error || '',
      section,
    }
    if (state === 'pro') {
      fact.value = 'Доступно в PRO'
    } else if (state === 'unavailable') {
      fact.value = 'Источник недоступен'
    } else if (state === 'no-data') {
      fact.value = 'Нет данных'
    } else {
      const total = Number(section?.data?.total ?? 0)
      const amount = Number(section?.data?.amount ?? 0)
      fact.value = `${formatNumberRu(total)} ${plural(total, 'производство', 'производства', 'производств')}`
      fact.caption = amount > 0 ? `На сумму ${formatRub(amount)}` : 'Сумма не указана'
    }
    facts.push(fact)
  }

  // 4. Банкротство
  {
    const { state, section } = factState('bankruptcy')
    const fact: KeyFact = {
      key: 'bankruptcy',
      label: 'Банкротство',
      state,
      value: '',
      amount: null,
      currency: 'RUB',
      caption: '',
      reason: section?.error || '',
      section,
    }
    if (state === 'pro') {
      fact.value = 'Доступно в PRO'
    } else if (state === 'unavailable') {
      fact.value = 'Источник недоступен'
    } else if (state === 'no-data') {
      fact.value = 'Нет данных'
    } else if (section?.data?.has_bankruptcy) {
      const messages = Array.isArray(section?.data?.messages) ? section.data.messages.length : 0
      fact.value = 'Есть сообщения'
      fact.caption = `Сообщений в Федресурсе: ${formatNumberRu(messages)}`
    } else {
      fact.value = 'Не обнаружено'
      fact.caption = 'Сообщений о банкротстве нет'
    }
    facts.push(fact)
  }

  // 5. МСП
  {
    const { state, section } = factState('msp')
    const fact: KeyFact = {
      key: 'msp',
      label: 'Реестр МСП',
      state,
      value: '',
      amount: null,
      currency: 'RUB',
      caption: '',
      reason: section?.error || '',
      section,
    }
    if (state === 'pro') {
      fact.value = 'Доступно в PRO'
    } else if (state === 'unavailable') {
      fact.value = 'Источник недоступен'
    } else if (state === 'no-data') {
      fact.value = 'Нет данных'
    } else {
      if (props.report.identity.is_msp) {
        fact.value = 'В реестре МСП'
        const category = props.report.identity.msp_category
          ? MSP_CATEGORY_LABELS[props.report.identity.msp_category] ?? props.report.identity.msp_category
          : ''
        fact.caption = category || 'Признак субъекта МСП'
      } else {
        fact.value = 'Не входит в МСП'
        fact.caption = 'Организация не включена в реестр МСП'
      }
    }
    facts.push(fact)
  }

  return facts
})

function sourceLabelOrEmpty(source?: string | null): string {
  return source ? sourceLabel(source) : ''
}

const FACT_SOURCE_LABELS: Record<string, string> = {
  egrul: 'ЕГРЮЛ',
  bfo: 'ГИР БО',
  kad: 'КАД',
  msp: 'МСП',
  fssp: 'ФССП',
  fedresurs: 'Федресурс',
  rules: 'Правила',
  erp: 'ЕРП',
  eis: 'ЕИС',
  rnp: 'РНП',
  cbr: 'ЦБ РФ',
  licenses: 'Лицензии',
  rosstat: 'Росстат',
  registries: 'Реестры',
  paytax: 'ФНС',
  sshr: 'Росстат',
  debtam: 'ФНС',
}

function factSourceLabel(source?: string | null): string {
  if (!source) return ''
  return FACT_SOURCE_LABELS[source.toLowerCase()] || sourceLabel(source)
}

function evidenceText(evidence: unknown): string {
  if (!evidence || typeof evidence !== 'object') return ''
  const record = evidence as Record<string, unknown>
  if (typeof record.as_of === 'string') return `на ${record.as_of}`
  if (typeof record.year === 'number') return `за ${record.year} год`
  return ''
}
</script>

<template>
  <header id="summary" class="pr-hero" tabindex="-1" aria-labelledby="pr-company-title">
    <div class="pr-hero__masthead">
      <div class="pr-hero__identity">
        <p class="pr-eyebrow"><span class="pr-eyebrow__rule" aria-hidden="true" />Досье компании · сводка</p>
        <h1 id="pr-company-title" class="rp-company__name">{{ shortName }}</h1>
        <p v-if="fullName" class="pr-full">{{ fullName }}</p>
        <p class="pr-meta">
          <span>{{ entityTypeLabel }}</span>
          <template v-if="report.identity.opf"><span>· {{ report.identity.opf }}</span></template>
          <template v-if="report.identity.region"><span>· {{ report.identity.region }}</span></template>
        </p>
        <dl class="pr-idents" aria-label="Идентификаторы компании">
          <div class="pr-idents__item">
            <dt>ИНН</dt>
            <dd>{{ report.identity.inn || report.inn }}</dd>
          </div>
          <div v-if="report.identity.ogrn || report.ogrn" class="pr-idents__item">
            <dt>ОГРН</dt>
            <dd>{{ report.identity.ogrn || report.ogrn }}</dd>
          </div>
          <div v-if="report.identity.kpp" class="pr-idents__item">
            <dt>КПП</dt>
            <dd>{{ report.identity.kpp }}</dd>
          </div>
        </dl>
        <dl v-if="profileRows.length" class="pr-profile" aria-label="Реквизиты и основные сведения">
          <div v-for="row in profileRows" :key="row.label" class="pr-profile__item">
            <dt>{{ row.label }}</dt>
            <dd>{{ row.value }}</dd>
          </div>
        </dl>
      </div>

      <div class="pr-hero__status">
        <div class="pr-hero__status-row">
          <StatusBadge :label="report.status.label || report.status.code" :tone="statusTone" />
          <StatusBadge v-if="scoringLabel" :label="scoringLabel" tone="brand" />
          <RiskBadge :level="riskLevel" :label="riskLabel" :score="report.scoring?.score ?? null" />
        </div>
        <SourceBadge
          v-if="report.status.source"
          :source="sourceLabel(report.status.source)"
          :updated-at="report.status.updated_at"
        />
      </div>
    </div>

    <div class="pr-hero__meta">
      <p class="pr-hero__meta-item">
        <span class="pr-hero__meta-label">Дата актуальности</span>
        <DateValue :value="report.checked_at" mode="datetime" />
      </p>
      <p class="pr-hero__meta-item">
        <span class="pr-hero__meta-label">Источников:</span>
        <a class="pr-hero__meta-link" href="#sources">{{ sourcesCount }}</a>
        <span v-if="unavailableSources" class="pr-hero__meta-warn">
          · недоступно: {{ unavailableSources }}
        </span>
      </p>
      <p v-if="report.rules_version" class="pr-hero__meta-item">
        <span class="pr-hero__meta-label">Версия правил:</span>
        <span>{{ report.rules_version }}</span>
      </p>
    </div>

    <div class="pr-verdict" :data-state="riskSectionState" :data-risk="riskLevel">
      <div class="pr-verdict__head">
        <h2 class="pr-verdict__title">Вердикт риска</h2>
        <div class="pr-verdict__badges">
          <RiskBadge :level="riskLevel" :label="riskLabel" :score="report.scoring?.score ?? null" />
          <StatusBadge
            v-if="riskSectionState !== 'has-data'"
            :label="stateBadgeLabel(riskSectionState)"
            :tone="stateTone(riskSectionState)"
          />
        </div>
      </div>
      <template v-if="riskSectionState === 'has-data'">
        <p v-if="report.risks.length" class="pr-verdict__summary">
          Факторов риска: {{ report.risks.length }}
          <template v-if="report.scoring?.grade"> · оценка {{ report.scoring.grade }}</template>
        </p>
        <ul v-if="report.risks.length" class="pr-verdict__factors">
          <li v-for="risk in report.risks" :key="risk.code + risk.message" class="pr-factor">
            <StatusBadge
              :label="RISK_SEVERITY_LABELS[risk.severity] || risk.severity"
              :tone="risk.severity === 'HIGH' ? 'bad' : risk.severity === 'MEDIUM' ? 'warn' : 'neutral'"
            />
            <span class="pr-factor__body">
              <span class="pr-factor__message">{{ risk.message }}</span>
              <span class="pr-factor__meta">
                {{ sourceLabelOrEmpty(risk.source) }}<template v-if="evidenceText(risk.evidence)"> · {{ evidenceText(risk.evidence) }}</template>
              </span>
            </span>
          </li>
        </ul>
        <p v-else class="pr-verdict__summary">Рисков не выявлено по доступным правилам.</p>
      </template>
      <p v-else-if="riskSectionState === 'pro'" class="pr-verdict__summary">
        Оценка рисков и факторы доступны в тарифе PRO.
      </p>
      <p v-else-if="riskSectionState === 'unavailable'" class="pr-verdict__summary pr-verdict__summary--bad">
        Источник недоступен<template v-if="riskSection?.error">: {{ riskSection.error }}</template>
      </p>
      <p v-else class="pr-verdict__summary">Нет данных для оценки риска.</p>
    </div>

    <section class="pr-facts" aria-labelledby="pr-facts-title">
      <div class="pr-facts__head">
        <h2 id="pr-facts-title" class="pr-facts__title">Ключевые факты</h2>
        <span class="pr-facts__hint" aria-hidden="true">Сводка по официальным источникам</span>
      </div>
      <ul class="pr-facts__grid">
        <li
          v-for="fact in keyFacts"
          :key="fact.key"
          class="pr-fact"
          :class="`pr-fact--${fact.state}`"
          :data-fact="fact.key"
          :data-state="fact.state"
        >
          <p class="pr-fact__label">{{ fact.label }}</p>
          <p class="pr-fact__value">
            <AmountValue
              v-if="fact.amount !== null && fact.state === 'has-data'"
              :value="fact.amount"
              :currency="fact.currency"
            />
            <template v-else>{{ fact.value }}</template>
          </p>
          <p v-if="fact.caption" class="pr-fact__caption">{{ fact.caption }}</p>
          <div class="pr-fact__meta">
            <StatusBadge
              v-if="fact.state !== 'has-data'"
              :label="stateBadgeLabel(fact.state)"
              :tone="stateTone(fact.state)"
            />
            <SourceBadge
              v-if="fact.section?.source"
              :source="factSourceLabel(fact.section.source)"
              :updated-at="fact.section.updated_at"
              :as-of="fact.section.as_of"
              :available="fact.section.available !== false"
              :reason="fact.section.error || ''"
            />
          </div>
        </li>
      </ul>
    </section>

    <div class="pr-hero__actions">
      <div class="pr-hero__action-buttons">
        <NuxtLink
          v-if="lockedSections > 0"
          to="/pricing"
          class="pr-btn pr-btn--primary"
        >
          Открыть PRO
          <span class="visually-hidden"> — полный доступ к отчёту</span>
        </NuxtLink>
        <button
          type="button"
          class="pr-btn"
          :class="lockedSections > 0 ? 'pr-btn--secondary' : 'pr-btn--primary'"
          :aria-pressed="tracked"
          @click="toggleTracking"
        >
          <UIcon :name="tracked ? 'i-lucide-bell-ring' : 'i-lucide-bell'" aria-hidden="true" />
          {{ tracked ? 'Отслеживается' : 'Отслеживать' }}
        </button>
      </div>
      <p v-if="lockedSections > 0" class="pr-hero__action-note">
        Часть разделов закрыта по тарифу: {{ lockedSections }}. Доступны только название, реквизиты и сводка.
      </p>
      <p class="pr-hero__track-note" role="status" aria-live="polite">{{ trackMessage }}</p>
    </div>
  </header>
</template>

<style scoped>
.pr-hero {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 292px;
  grid-template-areas:
    "masthead masthead"
    "meta meta"
    "facts verdict"
    "actions verdict";
  min-width: 0;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--radius-xl);
  box-shadow: var(--shadow-sm);
  overflow: hidden;
  scroll-margin-top: calc(var(--header-h) + 12px);
}
.pr-hero:focus { outline: none; }
@media (prefers-reduced-motion: no-preference) {
  .pr-hero { animation: pr-hero-in 0.5s var(--ease-out) both; }
}
@keyframes pr-hero-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }

.pr-hero__masthead {
  grid-area: masthead;
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px 20px;
  padding: 16px 20px 12px;
}
.pr-hero__identity { min-width: 0; flex: 1 1 520px; }
.pr-eyebrow {
  display: flex;
  align-items: center;
  gap: 7px;
  margin: 0 0 6px;
  color: var(--brand);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.02em;
}
.pr-eyebrow__rule { width: 16px; height: 2px; background: var(--brand); border-radius: 2px; }
.rp-company__name {
  margin: 0;
  color: var(--text);
  font-family: var(--font-sans);
  font-size: clamp(22px, 2.6vw, 30px);
  font-weight: 600;
  line-height: 1.18;
  letter-spacing: -0.01em;
  overflow-wrap: anywhere;
}
.pr-full { margin: 4px 0 0; color: var(--text-mute); font-size: 12px; line-height: 1.4; overflow-wrap: anywhere; }
.pr-meta { display: flex; flex-wrap: wrap; gap: 3px 8px; margin: 6px 0 0; color: var(--text-soft); font-size: 12.5px; line-height: 1.45; }
.pr-idents {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 18px;
  margin: 10px 0 0;
  padding-top: 8px;
  border-top: 1px solid var(--line);
}
.pr-idents__item { display: inline-flex; align-items: baseline; gap: 5px; }
.pr-idents__item dt { color: var(--text-mute); font-family: var(--font-sans); font-size: 11px; }
.pr-idents__item dd { margin: 0; color: var(--text); font-family: var(--font-mono); font-size: 12.5px; font-weight: 500; font-variant-numeric: tabular-nums; }
.pr-profile {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0;
  margin: 10px 0 0;
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  overflow: hidden;
  background: var(--surface);
}
.pr-profile__item { min-width: 0; padding: 7px 10px; border-bottom: 1px solid var(--line); }
.pr-profile__item:nth-child(odd) { border-right: 1px solid var(--line); }
.pr-profile__item:last-child,
.pr-profile__item:nth-last-child(2):nth-child(odd) { border-bottom: 0; }
.pr-profile__item:nth-last-child(1):nth-child(odd) { border-bottom: 0; }
.pr-profile__item dt { color: var(--text-mute); font-family: var(--font-mono); font-size: 10px; line-height: 1.4; }
.pr-profile__item dd { margin: 2px 0 0; color: var(--text); font-size: 12.5px; font-weight: 500; line-height: 1.4; overflow-wrap: anywhere; }
.pr-hero__status { display: flex; flex-direction: column; align-items: flex-end; gap: 6px; }
.pr-hero__status-row { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 5px; }

.pr-hero__meta {
  grid-area: meta;
  display: flex;
  flex-wrap: wrap;
  gap: 4px 22px;
  padding: 7px 20px;
  background: var(--brand-bg);
  border-top: 1px solid var(--brand-200);
  border-bottom: 1px solid var(--brand-200);
  color: var(--text-soft);
  font-size: 11.5px;
  line-height: 1.5;
}
.pr-hero__meta-item { display: inline-flex; flex-wrap: wrap; align-items: baseline; gap: 5px; margin: 0; }
.pr-hero__meta-label { color: var(--text-mute); }
.pr-hero__meta-item :deep(.ds-date__value) { color: var(--text); font-weight: 500; }
.pr-hero__meta-link { color: var(--brand); font-weight: 600; text-decoration: underline; text-underline-offset: 2px; }
.pr-hero__meta-link:hover { color: var(--brand-hover); }
.pr-hero__meta-warn { color: var(--bad); font-weight: 600; }

.pr-verdict {
  grid-area: verdict;
  margin: 12px 12px 6px 0;
  padding: 12px 14px;
  border: 1px solid var(--line);
  border-left: 4px solid var(--brand);
  border-radius: var(--radius-md);
  background: var(--brand-bg);
}
.pr-verdict[data-risk="medium"] { border-left-color: var(--brass); background: var(--brass-bg); border-color: var(--brass-border); }
.pr-verdict[data-risk="high"], .pr-verdict[data-risk="critical"] { border-left-color: var(--coral); background: var(--coral-bg); border-color: var(--coral-border); }
.pr-verdict[data-state="unavailable"] { border-left-color: var(--bad); background: var(--bad-bg); border-color: var(--bad-border); }
.pr-verdict[data-state="pro"] { border-left-color: var(--brass); background: var(--brass-bg); border-color: var(--brass-border); }
.pr-verdict__head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 10px; }
.pr-verdict__title { margin: 0; color: var(--text); font-family: var(--font-sans); font-size: 15px; font-weight: 600; line-height: 1.25; }
.pr-verdict__badges { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; }
.pr-verdict__summary { margin: 6px 0 0; color: var(--text-soft); font-size: 12px; line-height: 1.45; }
.pr-verdict__summary--bad { color: var(--bad); font-weight: 600; }
.pr-verdict__factors { display: flex; flex-direction: column; gap: 6px; margin: 8px 0 0; padding: 0; list-style: none; }
.pr-factor { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 5px 8px; color: var(--text-soft); font-size: 12px; line-height: 1.45; }
.pr-factor__body { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.pr-factor__message { color: var(--text); font-weight: 600; overflow-wrap: anywhere; }
.pr-factor__meta { color: var(--text-mute); font-size: 10.5px; }

.pr-facts { grid-area: facts; padding: 12px 20px 4px; min-width: 0; }
.pr-facts__head { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; margin-bottom: 7px; }
.pr-facts__title { margin: 0; color: var(--text); font-family: var(--font-sans); font-size: 15px; font-weight: 600; line-height: 1.3; }
.pr-facts__hint { color: var(--text-mute); font-size: 10.5px; }
.pr-facts__grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  margin: 0;
  padding: 0;
  list-style: none;
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  overflow: hidden;
  background: var(--bg-subtle);
}
.pr-fact {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
  padding: 10px 11px 9px;
  border-right: 1px solid var(--line);
  background: var(--surface);
  transition: background var(--dur-fast) ease, transform var(--dur-fast) var(--ease-out);
}
.pr-fact:last-child { border-right: 0; }
.pr-fact:hover { background: var(--brand-bg); }
.pr-fact--pro, .pr-fact--no-data, .pr-fact--unavailable { background: var(--bg-subtle); }
.pr-fact__label {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  margin: 0;
  color: var(--text-mute);
  font-size: 10.5px;
  font-weight: 500;
  line-height: 1.35;
}
.pr-fact__label::before { content: ""; width: 6px; height: 6px; border-radius: 50%; background: var(--brand); flex: none; }
.pr-fact:nth-child(2) .pr-fact__label::before { background: var(--teal); }
.pr-fact:nth-child(3) .pr-fact__label::before { background: var(--brass-bright); }
.pr-fact:nth-child(4) .pr-fact__label::before { background: var(--coral); }
.pr-fact:nth-child(5) .pr-fact__label::before { background: var(--violet); }
.pr-fact--pro .pr-fact__label::before, .pr-fact--no-data .pr-fact__label::before { background: var(--brass-bright); }
.pr-fact--unavailable .pr-fact__label::before { background: var(--bad); }
.pr-fact__value { margin: 0; color: var(--text); font-size: 14px; font-weight: 600; line-height: 1.3; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
.pr-fact--unavailable .pr-fact__value { color: var(--bad); }
.pr-fact--pro .pr-fact__value { color: var(--brass); }
.pr-fact__caption { margin: 0; color: var(--text-soft); font-size: 11px; line-height: 1.4; }
.pr-fact__meta { display: flex; flex-wrap: wrap; align-items: center; gap: 2px; margin-top: auto; padding-top: 5px; }
.pr-fact :deep(.ds-source) { font-size: 9px; line-height: 1.4; gap: 1px 4px; }
.pr-fact :deep(.ds-source__name) { gap: 3px; }
.pr-fact :deep(.ds-source__dot) { width: 3px; height: 3px; }

.pr-hero__actions { grid-area: actions; display: flex; flex-direction: column; gap: 5px; padding: 8px 20px 14px; }
.pr-hero__action-buttons { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.pr-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 38px;
  padding: 0 14px;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  font-family: var(--font-sans);
  font-size: 13px;
  font-weight: 600;
  line-height: 1.2;
  text-decoration: none;
  cursor: pointer;
  transition: background var(--dur-fast) ease, border-color var(--dur-fast) ease, color var(--dur-fast) ease, transform var(--dur-fast) var(--ease-out), box-shadow var(--dur-fast) ease;
}
.pr-btn:hover { transform: translateY(-1px); box-shadow: 0 4px 10px rgba(16, 24, 40, 0.12); }
.pr-btn:active { transform: translateY(1px); }
.pr-btn--primary { border-color: var(--brand); background: var(--brand); color: var(--on-brand); }
.pr-btn--primary:hover { border-color: var(--brand-hover); background: var(--brand-hover); }
.pr-btn--secondary { border-color: var(--line-strong); background: var(--surface); color: var(--text); }
.pr-btn--secondary:hover { border-color: var(--brand); background: var(--brand-bg); color: var(--brand); }
.pr-hero__action-note, .pr-hero__track-note { margin: 0; color: var(--text-mute); font-size: 11px; line-height: 1.4; }
.pr-hero__track-note:empty { display: none; }

@media (max-width: 1100px) {
  .pr-hero {
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas:
      "masthead"
      "meta"
      "verdict"
      "facts"
      "actions";
  }
  .pr-verdict { margin: 12px 14px 0; }
  .pr-facts { padding: 12px 14px 0; }
  .pr-facts__grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .pr-fact:nth-child(3) { border-right: 0; }
  .pr-fact:nth-child(1), .pr-fact:nth-child(2), .pr-fact:nth-child(3) { border-bottom: 1px solid var(--line); }
  .pr-fact:nth-child(4), .pr-fact:nth-child(5) { border-bottom: 0; }
  .pr-fact:nth-child(4) { grid-column: span 1; }
  .pr-hero__actions { padding: 10px 14px 14px; }
}
@media (max-width: 640px) {
  .pr-hero__masthead { padding: 14px 14px 10px; }
  .pr-profile { grid-template-columns: minmax(0, 1fr); }
  .pr-profile__item:nth-child(odd) { border-right: 0; }
  .pr-profile__item { border-bottom: 1px solid var(--line) !important; }
  .pr-profile__item:last-child { border-bottom: 0 !important; }
  .pr-hero__status { align-items: flex-start; }
  .pr-hero__status-row { justify-content: flex-start; }
  .pr-hero__meta { padding: 7px 14px; gap: 3px 14px; }
  .pr-verdict { margin: 10px 10px 0; padding: 10px 12px; }
  .pr-facts { padding: 10px 14px 0; }
  .pr-facts__grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .pr-fact, .pr-fact:nth-child(3) { border-right: 1px solid var(--line); border-bottom: 1px solid var(--line); }
  .pr-fact:nth-child(2n) { border-right: 0; }
  .pr-fact:nth-child(4), .pr-fact:nth-child(5) { border-bottom: 0; }
  .pr-hero__actions { padding: 10px 14px 14px; }
  .pr-btn { min-height: 44px; }
}
@media (max-width: 420px) {
  .pr-facts__grid { grid-template-columns: minmax(0, 1fr); }
  .pr-fact, .pr-fact:nth-child(3), .pr-fact:nth-child(2n) { border-right: 0; border-bottom: 1px solid var(--line); }
  .pr-fact:last-child { border-bottom: 0; }
}
@media (prefers-reduced-motion: reduce) {
  .pr-hero { animation: none; }
  .pr-btn, .pr-fact { transition: none; }
  .pr-btn:active, .pr-btn:hover, .pr-fact:hover { transform: none; box-shadow: none; }
}
</style>
