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
      fact.value = mspLabel.value
      fact.caption = props.report.identity.is_msp ? 'Признак субъекта МСП' : 'Организация не включена в реестр МСП'
    }
    facts.push(fact)
  }

  return facts
})

function sourceLabelOrEmpty(source?: string | null): string {
  return source ? sourceLabel(source) : ''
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
    <div class="pr-hero__top">
      <div class="pr-hero__identity">
        <p class="pr-eyebrow">Сводка · отчёт по компании</p>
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
      </div>

      <div class="pr-hero__status">
        <div class="pr-hero__status-row">
          <StatusBadge :label="report.status.label || report.status.code" :tone="statusTone" />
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
        <span class="pr-hero__meta-label">Дата актуальности:</span>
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

    <div class="pr-verdict" :data-state="riskSectionState">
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
      <h2 id="pr-facts-title" class="pr-facts__title">Ключевые факты</h2>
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
              :source="sourceLabelOrEmpty(fact.section.source)"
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
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
  scroll-margin-top: 88px;
}

.pr-hero:focus {
  outline: none;
}

.pr-hero__top {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px 20px;
}

.pr-hero__identity {
  min-width: 0;
}

.pr-eyebrow {
  margin: 0 0 6px;
  color: var(--brand);
  font-size: var(--text-xs);
  font-weight: var(--weight-heavy);
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.pr-full {
  margin: 8px 0 0;
  color: var(--text-soft);
  font-size: var(--text-md);
  line-height: 1.45;
  overflow-wrap: anywhere;
}

.pr-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 8px;
  margin: 8px 0 0;
  color: var(--text-mute);
  font-size: var(--text-sm);
  line-height: 1.45;
}

.pr-idents {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 18px;
  margin: 12px 0 0;
}

.pr-idents__item {
  display: inline-flex;
  align-items: baseline;
  gap: 6px;
}

.pr-idents__item dt {
  color: var(--text-mute);
  font-size: var(--text-xs);
  text-transform: uppercase;
  letter-spacing: 0.03em;
}

.pr-idents__item dd {
  margin: 0;
  color: var(--text);
  font-size: var(--text-sm);
  font-weight: var(--weight-bold);
  font-variant-numeric: tabular-nums;
}

.pr-hero__status {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
}

.pr-hero__status-row {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 6px;
}

.pr-hero__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 18px;
  padding: 9px 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  background: var(--bg-subtle);
  font-size: var(--text-sm);
  line-height: 1.45;
}

.pr-hero__meta-item {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 5px;
  margin: 0;
}

.pr-hero__meta-label {
  color: var(--text-mute);
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
  letter-spacing: 0.01em;
}

.pr-hero__meta-link {
  color: var(--brand);
  font-weight: var(--weight-bold);
  font-variant-numeric: tabular-nums;
  text-decoration: underline;
  text-underline-offset: 2px;
}

.pr-hero__meta-link:hover {
  color: var(--brand-hover);
}

.pr-hero__meta-warn {
  color: var(--bad);
  font-weight: var(--weight-semibold);
}

.pr-verdict {
  padding: 14px 16px;
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  background: var(--surface);
}

.pr-verdict__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
}

.pr-verdict__title {
  margin: 0;
  color: var(--text);
  font-size: var(--text-lg);
  font-weight: var(--weight-bold);
  line-height: 1.3;
}

.pr-verdict__badges {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.pr-verdict__summary {
  margin: 8px 0 0;
  color: var(--text-soft);
  font-size: var(--text-sm);
  line-height: 1.5;
}

.pr-verdict__summary--bad {
  color: var(--bad);
  font-weight: var(--weight-semibold);
}

.pr-verdict__factors {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 10px 0 0;
  padding: 0;
  list-style: none;
}

.pr-factor {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 6px 10px;
  color: var(--text-soft);
  font-size: var(--text-sm);
  line-height: 1.5;
}

.pr-factor__body {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.pr-factor__message {
  color: var(--text);
  font-weight: var(--weight-semibold);
  overflow-wrap: anywhere;
}

.pr-factor__meta {
  color: var(--text-mute);
  font-size: var(--text-xs);
}

.pr-facts {
  min-width: 0;
}

.pr-facts__title {
  margin: 0 0 8px;
  color: var(--text);
  font-size: var(--text-lg);
  font-weight: var(--weight-bold);
  line-height: 1.3;
}

.pr-facts__grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.pr-fact {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  background: var(--surface);
}

.pr-fact--pro,
.pr-fact--no-data,
.pr-fact--unavailable {
  background: var(--bg-subtle);
}

.pr-fact__label {
  margin: 0;
  color: var(--text-mute);
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
  line-height: 1.35;
  letter-spacing: 0.01em;
}

.pr-fact__value {
  margin: 0;
  color: var(--text);
  font-size: var(--text-md);
  font-weight: var(--weight-bold);
  line-height: 1.3;
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;
}

.pr-fact--unavailable .pr-fact__value {
  color: var(--bad);
}

.pr-fact__caption {
  margin: 0;
  color: var(--text-soft);
  font-size: var(--text-xs);
  line-height: 1.45;
}

.pr-fact__reason {
  margin: 0;
  color: var(--bad);
  font-size: var(--text-xs);
  line-height: 1.4;
  overflow-wrap: anywhere;
}

.pr-fact__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  margin-top: auto;
  padding-top: 6px;
}

.pr-hero__actions {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.pr-hero__action-buttons {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.pr-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 44px;
  padding: 0 16px;
  border: 1px solid transparent;
  border-radius: var(--radius-md);
  font-family: var(--font-sans);
  font-size: var(--text-sm);
  font-weight: var(--weight-bold);
  line-height: 1.2;
  text-decoration: none;
  cursor: pointer;
  transition: background var(--dur-fast) ease, border-color var(--dur-fast) ease, color var(--dur-fast) ease;
}

.pr-btn--primary {
  border-color: var(--brand);
  background: var(--brand);
  color: var(--on-brand);
}

.pr-btn--primary:hover {
  border-color: var(--brand-hover);
  background: var(--brand-hover);
}

.pr-btn--secondary {
  border-color: var(--line-strong);
  background: var(--surface);
  color: var(--text);
}

.pr-btn--secondary:hover {
  border-color: var(--brand);
  background: var(--bg-subtle);
  color: var(--brand);
}

.pr-hero__action-note,
.pr-hero__track-note {
  margin: 0;
  color: var(--text-mute);
  font-size: var(--text-xs);
  line-height: 1.45;
}

.pr-hero__track-note:empty {
  display: none;
}

@media (max-width: 960px) {
  .pr-hero {
    scroll-margin-top: 140px;
  }
}

@media (max-width: 1000px) {
  .pr-facts__grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  .pr-hero__status {
    align-items: flex-start;
  }

  .pr-hero__status-row {
    justify-content: flex-start;
  }

  .pr-facts__grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 420px) {
  .pr-facts__grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
