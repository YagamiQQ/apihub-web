<script setup lang="ts">
import { computed } from 'vue'
import {
  type PartyCheck,
  type SectionState,
  MSP_CATEGORY_LABELS,
  RISK_SEVERITY_LABELS,
  getMaskedFields,
  getPublicFields,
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

const egrulSection = computed(() => getSection(props.report, 'egrul'))
const egrulData = computed<Record<string, any>>(() => egrulSection.value?.data || {})
const profileMaskedFields = computed(() => getMaskedFields(egrulSection.value))
const profilePublicFields = computed(() => getPublicFields(egrulSection.value))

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

const visibleKeyFacts = computed(() => {
  const active = keyFacts.value.filter(fact => fact.state === 'has-data' || fact.state === 'pro')
  return active.length ? active : keyFacts.value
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
  <div class="pr-tiles">
    <div class="pr-hero__cols">
      <section class="pr-hero__tile pr-hero__tile--profile" aria-labelledby="pr-profile-title">
        <h2 id="pr-profile-title" class="pr-hero__tile-title">Реквизиты и основные сведения</h2>
        <PartyMaskedFields
          v-if="profileMaskedFields.length"
          :fields="profileMaskedFields"
          :public-fields="profilePublicFields"
          section-title="Реквизиты и основные сведения"
          :preview="egrulSection?.preview"
          compact
        />
        <dl v-else-if="profileRows.length" class="pr-profile" aria-label="Реквизиты и основные сведения">
          <div v-for="row in profileRows" :key="row.label" class="pr-profile__item">
            <dt>{{ row.label }}</dt>
            <dd>{{ row.value }}</dd>
          </div>
        </dl>
        <p v-else class="pr-hero__empty">Реквизиты не переданы в отчёте.</p>
        <div class="pr-hero__meta">
          <p class="pr-hero__meta-item">
            <span class="pr-hero__meta-label">Дата актуальности</span>
            <DateValue :value="report.checked_at" mode="datetime" />
          </p>
          <p class="pr-hero__meta-item">
            <span class="pr-hero__meta-label">Источников:</span>
            <a class="pr-hero__meta-link" href="#sources">{{ report.sources.length }}</a>
            <span v-if="report.sources.filter(s => s.available === false).length" class="pr-hero__meta-warn">
              · недоступно: {{ report.sources.filter(s => s.available === false).length }}
            </span>
          </p>
          <p v-if="report.rules_version" class="pr-hero__meta-item">
            <span class="pr-hero__meta-label">Версия правил:</span>
            <span>{{ report.rules_version }}</span>
          </p>
        </div>
      </section>

      <div class="pr-verdict" :data-state="riskSectionState" :data-risk="riskLevel">
        <div class="pr-verdict__head">
          <h2 class="pr-verdict__title">
            <UIcon name="i-lucide-shield-alert" aria-hidden="true" />
            <span>Вердикт риска</span>
          </h2>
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
    </div>

    <section class="pr-facts pr-hero__tile" aria-labelledby="pr-facts-title">
      <div class="pr-facts__head">
        <h2 id="pr-facts-title" class="pr-hero__tile-title pr-facts__title">
          <UIcon name="i-lucide-list-checks" aria-hidden="true" />
          <span>Ключевые факты</span>
        </h2>
        <span class="pr-facts__hint" aria-hidden="true">Сводка по официальным источникам</span>
      </div>
      <ul class="pr-facts__grid">
        <li
          v-for="fact in visibleKeyFacts"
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
  </div>
</template>

<style scoped>
.pr-tiles {
  --rp-blue: #346df1;
  --rp-ink: #0c0e31;
  --rp-text: #35383b;
  --rp-mute: #666;
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
  color: var(--rp-text);
  font-family: var(--font-sans);
  font-size: 14px;
  line-height: 19px;
}
.pr-hero__cols {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 360px;
  align-items: start;
  gap: 16px;
  min-width: 0;
}
.pr-hero__tile {
  min-width: 0;
  padding: 14px 15px 16px;
  border: 0;
  border-radius: 0;
  background: #fff;
}
.pr-hero__tile-title {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 12px;
  color: var(--rp-ink);
  font-family: var(--font-sans);
  font-size: 20px;
  font-weight: 500;
  line-height: 24px;
  letter-spacing: 0;
}
.pr-hero__tile-title :deep(svg) { width: 18px; height: 18px; flex: none; color: var(--rp-blue); stroke-width: 1.7; }
.pr-hero__empty { margin: 0; color: var(--rp-mute); font-size: 13px; line-height: 19px; }

.pr-profile {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px 28px;
  margin: 0;
}
.pr-profile__item { min-width: 0; padding: 0; border: 0; }
.pr-profile__item dt {
  color: #666;
  font-family: var(--font-sans);
  font-size: 12px;
  font-weight: 400;
  line-height: 16px;
}
.pr-profile__item dd {
  margin: 2px 0 0;
  color: var(--rp-text);
  font-size: 14px;
  font-weight: 400;
  line-height: 19px;
  overflow-wrap: anywhere;
}
.pr-profile__item:first-child dd { font-weight: 500; color: var(--rp-ink); }

.pr-hero__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 20px;
  margin-top: 14px;
  padding-top: 10px;
  border-top: 1px solid #ececec;
  color: #666;
  font-size: 12px;
  line-height: 16px;
}
.pr-hero__meta-item { display: inline-flex; flex-wrap: wrap; align-items: baseline; gap: 5px; margin: 0; }
.pr-hero__meta-label { color: #666; }
.pr-hero__meta-item :deep(.ds-date__value) { color: var(--rp-text); font-weight: 400; }
.pr-hero__meta-link { color: #2c63e6; font-weight: 400; text-decoration: none; }
.pr-hero__meta-link:hover { text-decoration: underline; text-underline-offset: 2px; }
.pr-hero__meta-warn { color: var(--bad); font-weight: 500; }

.pr-verdict {
  min-width: 0;
  padding: 14px 15px 16px;
  border: 0;
  border-left: 3px solid var(--rp-blue);
  border-radius: 0;
  background: #fff;
}
.pr-verdict[data-risk="medium"] { border-left-color: var(--brass); }
.pr-verdict[data-risk="high"], .pr-verdict[data-risk="critical"] { border-left-color: var(--coral); }
.pr-verdict[data-state="unavailable"] { border-left-color: var(--bad); }
.pr-verdict[data-state="pro"] { border-left-color: var(--brass); }
.pr-verdict[data-risk="low"] { border-left-color: var(--ok); }
.pr-verdict__head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 10px; }
.pr-verdict__title {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  margin: 0;
  color: var(--rp-ink);
  font-family: var(--font-sans);
  font-size: 16px;
  font-weight: 500;
  line-height: 22px;
}
.pr-verdict__title :deep(svg) { width: 17px; height: 17px; flex: none; color: var(--rp-blue); stroke-width: 1.7; }
.pr-verdict__badges { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.pr-verdict__summary { margin: 8px 0 0; color: var(--rp-text); font-size: 13px; line-height: 19px; }
.pr-verdict__summary--bad { color: var(--bad); font-weight: 500; }
.pr-verdict__factors {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 10px 0 0;
  padding: 10px 0 0;
  border-top: 1px solid #ececec;
  list-style: none;
}
.pr-factor { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 6px 8px; color: var(--rp-text); font-size: 12.5px; line-height: 17px; }
.pr-factor__body { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.pr-factor__message { color: var(--rp-text); font-weight: 400; overflow-wrap: anywhere; }
.pr-factor__meta { color: var(--rp-mute); font-size: 11.5px; }

.pr-facts { padding: 14px 15px 14px; }
.pr-facts__head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 4px 10px; margin-bottom: 10px; }
.pr-facts__title { margin: 0; }
.pr-facts__hint { color: #666; font-size: 12px; line-height: 16px; }
.pr-facts__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  margin: 0;
  padding: 0;
  list-style: none;
  border-top: 1px solid #ececec;
}
.pr-fact {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
  padding: 11px 14px 2px 0;
  border-right: 1px solid #ececec;
  background: transparent;
}
.pr-fact + .pr-fact { padding-left: 14px; }
.pr-fact:last-child { border-right: 0; padding-right: 0; }
.pr-fact__label {
  margin: 0;
  color: #666;
  font-size: 12px;
  font-weight: 400;
  line-height: 16px;
}
.pr-fact__value {
  margin: 0;
  color: var(--rp-ink);
  font-size: 17px;
  font-weight: 500;
  line-height: 22px;
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0;
}
.pr-fact--unavailable .pr-fact__value { color: var(--bad); }
.pr-fact--pro .pr-fact__value { color: var(--brass); }
.pr-fact--no-data .pr-fact__value { color: var(--rp-mute); font-weight: 400; }
.pr-fact__caption { margin: 0; color: #666; font-size: 12px; line-height: 16px; }
.pr-fact__meta { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 6px; margin-top: auto; padding-top: 6px; }
.pr-fact :deep(.ds-source) { font-size: 11px; line-height: 1.4; gap: 1px 4px; }
.pr-fact :deep(.ds-source__name) { gap: 3px; }
.pr-fact :deep(.ds-source__dot) { width: 4px; height: 4px; }

@media (max-width: 1119px) {
  .pr-hero__cols { grid-template-columns: minmax(0, 1fr); }
  .pr-facts__grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .pr-fact, .pr-fact:nth-child(3) { border-right: 1px solid #ececec; }
  .pr-fact:nth-child(3n) { border-right: 0; padding-right: 0; }
  .pr-fact:nth-child(3n + 1) { padding-left: 0; }
  .pr-fact:nth-child(n + 4) { border-top: 1px solid #ececec; }
}
@media (max-width: 767px) {
  .pr-tiles { gap: 12px; }
  .pr-hero__cols { gap: 12px; }
  .pr-hero__tile { padding: 12px; }
  .pr-hero__tile-title { font-size: 18px; line-height: 24px; }
  .pr-profile { grid-template-columns: minmax(0, 1fr); gap: 10px; }
  .pr-hero__meta { margin-top: 12px; padding-top: 8px; }
  .pr-verdict { padding: 12px; }
  .pr-facts { padding: 12px 12px 10px; }
  .pr-facts__grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .pr-fact, .pr-fact:nth-child(3n), .pr-fact:nth-child(3n + 1) { border-right: 1px solid #ececec; border-top: 0; padding: 10px 12px 2px 0; }
  .pr-fact:nth-child(even) { border-right: 0; padding-right: 0; padding-left: 12px; border-left: 1px solid #ececec; }
  .pr-fact:nth-child(odd) { padding-left: 0; border-left: 0; }
  .pr-fact:nth-child(n + 3) { border-top: 1px solid #ececec; }
}
@media (max-width: 420px) {
  .pr-facts__grid { grid-template-columns: minmax(0, 1fr); }
  .pr-fact, .pr-fact:nth-child(3n), .pr-fact:nth-child(3n + 1),
  .pr-fact:nth-child(even), .pr-fact:nth-child(odd) { border-right: 0; border-left: 0; padding: 10px 0 2px; border-top: 1px solid #ececec; }
  .pr-fact:first-child { border-top: 0; }
}
</style>
