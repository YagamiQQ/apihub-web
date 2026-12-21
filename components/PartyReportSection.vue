<script setup lang="ts">
import { computed } from 'vue'
import {
  type PartyCheck,
  type PartyDictionaries,
  type PartySection,
  SECTION_BLOCK_LABELS,
  buildSectionSummary,
  getMaskedFields,
  getPublicFields,
  groupState,
  noDataReason,
  sectionSourceUrl,
  sectionState,
  sourceLabel,
  stateBadgeLabel,
  stateTone,
} from '~/utils/party-report'

const SECTION_ICONS: Record<string, string> = {
  egrul: 'i-lucide-building-2',
  risks: 'i-lucide-shield-alert',
  finance: 'i-lucide-chart-column',
  taxes: 'i-lucide-receipt-text',
  courts: 'i-lucide-gavel',
  fssp: 'i-lucide-file-text',
  bankruptcy: 'i-lucide-scale',
  inspections: 'i-lucide-search-check',
  contracts: 'i-lucide-file-signature',
  rnp: 'i-lucide-ban',
  licenses: 'i-lucide-badge-check',
  rosstat: 'i-lucide-hash',
  registries: 'i-lucide-database',
  relations: 'i-lucide-network',
  links: 'i-lucide-network',
  events: 'i-lucide-history',
  history: 'i-lucide-history',
  enforcement: 'i-lucide-file-text',
  headcount: 'i-lucide-users',
  debt: 'i-lucide-receipt-text',
  cbr: 'i-lucide-banknote',
  msp: 'i-lucide-badge-check',
  scoring: 'i-lucide-gauge',
  founders: 'i-lucide-users',
  pledges: 'i-lucide-landmark',
  facts: 'i-lucide-file-check',
  sanctions: 'i-lucide-ban',
  trademarks: 'i-lucide-badge',
  contacts: 'i-lucide-phone',
  msp_support: 'i-lucide-hand-heart',
  bank: 'i-lucide-landmark',
}

const props = defineProps<{
  id: string
  title: string
  keys: string[]
  report: PartyCheck
  dictionaries?: PartyDictionaries
  overrideSections?: Record<string, PartySection | null>
}>()

const freeView = computed(() => sectionState('egrul', props.report.sections?.egrul) === 'pro')

function resolveSection(key: string): PartySection | null {
  if (props.overrideSections && Object.prototype.hasOwnProperty.call(props.overrideSections, key)) {
    return props.overrideSections[key] ?? null
  }
  return props.report.sections?.[key] ?? null
}

interface Block {
  key: string
  label: string
  section: PartySection | null
  state: ReturnType<typeof sectionState>
  summary: ReturnType<typeof buildSectionSummary>
  maskedFields: ReturnType<typeof getMaskedFields>
  publicFields: ReturnType<typeof getPublicFields>
  reason: string
  sourceUrl: string
}

const blocks = computed<Block[]>(() =>
  props.keys.map((key) => {
    const section = resolveSection(key)
    return {
      key,
      label: SECTION_BLOCK_LABELS[key] || key,
      section,
      state: sectionState(key, section),
      summary: buildSectionSummary(key, section),
      maskedFields: getMaskedFields(section),
      publicFields: getPublicFields(section),
      reason: section?.error || '',
      sourceUrl: sectionSourceUrl(props.report, section?.source),
    }
  }),
)

function paywallVariant(key: string): 'rows' | 'table' | 'chart' {
  if (key === 'finance') return 'chart'
  if (['courts', 'fssp', 'contracts', 'inspections', 'licenses', 'cbr', 'bank', 'rnp', 'registries', 'events', 'rosstat', 'msp_support', 'contacts'].includes(key)) return 'table'
  return 'rows'
}

/**
 * Для составных разделов (например, «Налоги»: налоги + численность + недоимка)
 * не показываем пустые/недоступные блоки, если в разделе есть данные или PRO-маски.
 * Если данных нет нигде — оставляем один блок как объяснение причины.
 */
const visibleBlocks = computed<Block[]>(() => {
  const all = blocks.value
  const active = all.filter(block => block.state === 'has-data' || block.state === 'pro')
  if (active.length && active.length < all.length) return active
  return all
})

const overallState = computed(() =>
  groupState(props.keys.map(key => ({
    key,
    section: resolveSection(key),
  }))),
)
</script>

<template>
  <section
    :id="props.id"
    class="pr-section"
    tabindex="-1"
    :aria-labelledby="`${props.id}-title`"
  >
    <header class="pr-section__head">
      <h2 :id="`${props.id}-title`" class="pr-section__title">
        <UIcon :name="SECTION_ICONS[props.id] || 'i-lucide-file-text'" class="pr-section__icon" aria-hidden="true" />
        {{ props.title }}
      </h2>
      <StatusBadge :label="stateBadgeLabel(overallState)" :tone="stateTone(overallState)" />
    </header>

    <div class="pr-section__blocks">
      <article
        v-for="block in visibleBlocks"
        :key="block.key"
        class="pr-block"
        :class="[`pr-block--${block.state}`, { 'pr-block--panel': visibleBlocks.length > 1 }]"
        :data-section="block.key"
        :data-state="block.state"
        :aria-labelledby="visibleBlocks.length > 1 ? `${props.id}-${block.key}-title` : undefined"
      >
        <div class="pr-block__head">
          <h3
            v-if="visibleBlocks.length > 1"
            :id="`${props.id}-${block.key}-title`"
            class="pr-block__title"
          >
            <UIcon :name="SECTION_ICONS[block.key] || 'i-lucide-file-text'" class="pr-block__icon" aria-hidden="true" />
            <span>{{ block.label }}</span>
          </h3>
          <StatusBadge
            v-if="visibleBlocks.length > 1 && block.state !== overallState"
            :label="stateBadgeLabel(block.state)"
            :tone="stateTone(block.state)"
          />
          <div class="pr-block__provenance">
            <SourceBadge
              v-if="block.section?.source"
              :source="sourceLabel(block.section.source)"
              :updated-at="block.section.updated_at"
              :as-of="block.section.as_of"
              :available="block.section.available !== false"
              :reason="block.section.error || ''"
            />
            <a
              v-if="block.sourceUrl && block.state === 'has-data'"
              class="pr-block__source-link"
              :href="block.sourceUrl"
              target="_blank"
              rel="noopener noreferrer"
            >Официальный источник<span class="visually-hidden"> — {{ block.label }}</span></a>
          </div>
        </div>

        <template v-if="block.state === 'pro'">
          <PartyMaskedFields
            v-if="block.maskedFields.length"
            :fields="block.maskedFields"
            :public-fields="block.publicFields"
            :section-title="block.label"
            :preview="block.section?.preview"
          />
          <PartyPaywallCard
            v-else
            :title="block.label"
            :preview="block.section?.preview || 'Раздел доступен в тарифе PRO.'"
            upgrade-url="/pricing"
            :variant="paywallVariant(block.key)"
            compact
          />
        </template>

        <template v-else-if="block.state === 'unavailable'">
          <PartyNoDataNote
            text="Источник недоступен"
            :reason="block.reason || 'повторите проверку позже'"
          />
        </template>

        <template v-else-if="['relations', 'links', 'graph'].includes(block.key) && block.section">
          <PartyRelationsSection
            :section="block.section"
            :report="props.report"
          />
        </template>

        <template v-else-if="block.state === 'no-data'">
          <PartyNoDataNote
            text="Нет данных"
            :reason="noDataReason(block.key, block.section)"
          />
        </template>

        <template v-else>
          <PartyEgrulSection
            v-if="block.key === 'egrul'"
            :section="block.section!"
            :report="props.report"
            :dictionaries="props.dictionaries"
          />
          <PartyRisksSection
            v-else-if="block.key === 'risks'"
            :section="block.section!"
            :report="props.report"
          />
          <PartyFinanceSection
            v-else-if="block.key === 'finance'"
            :section="block.section!"
            :report="props.report"
          />
          <PartyTaxesSection
            v-else-if="block.key === 'taxes' || block.key === 'headcount' || block.key === 'debt'"
            :kind="block.key"
            :section="block.section!"
            :locked="freeView"
          />
          <PartyCourtsSection
            v-else-if="block.key === 'courts'"
            :section="block.section!"
          />
          <PartyFsspSection
            v-else-if="block.key === 'fssp'"
            :section="block.section!"
          />
          <PartyBankruptcySection
            v-else-if="block.key === 'bankruptcy'"
            :section="block.section!"
          />
          <PartyInspectionsSection
            v-else-if="block.key === 'inspections'"
            :section="block.section!"
          />
          <PartyContractsSection
            v-else-if="block.key === 'contracts'"
            :section="block.section!"
          />
          <PartyRnpSection
            v-else-if="block.key === 'rnp'"
            :section="block.section!"
          />
          <PartyCbrLicensesSection
            v-else-if="block.key === 'cbr' || block.key === 'licenses'"
            :kind="block.key"
            :section="block.section!"
            :dictionaries="props.dictionaries"
          />
          <PartyRosstatSection
            v-else-if="block.key === 'rosstat'"
            :section="block.section!"
            :dictionaries="props.dictionaries"
          />
          <PartyRegistriesSection
            v-else-if="block.key === 'registries'"
            :section="block.section!"
          />
          <PartyRelationsSection
            v-else-if="['relations', 'links', 'graph'].includes(block.key)"
            :section="block.section!"
            :report="props.report"
          />
          <PartyEventsSection
            v-else-if="block.key === 'events'"
            :section="block.section!"
          />
          <PartyContactsSection
            v-else-if="block.key === 'contacts'"
            :section="block.section!"
          />
          <PartySupportSection
            v-else-if="block.key === 'msp_support'"
            :section="block.section!"
          />

          <dl v-else-if="block.summary.length" class="pr-kv">
            <div v-for="item in block.summary" :key="item.label" class="pr-kv__row">
              <dt>{{ item.label }}</dt>
              <dd>
                <AmountValue
                  v-if="item.isAmount && item.amount !== null && item.amount !== undefined"
                  :value="item.amount"
                  :currency="item.currency || 'RUB'"
                  empty-label="Нет данных"
                />
                <template v-else>{{ item.text ?? 'Нет данных' }}</template>
              </dd>
            </div>
          </dl>
          <p v-else class="pr-block__text">Нет данных для отображения.</p>
        </template>
      </article>
    </div>
  </section>
</template>

<style scoped>
.pr-section {
  min-width: 0;
  padding: 20px 24px;
  border: 1px solid var(--desk-line);
  border-radius: var(--desk-radius);
  background: #fff;
  box-shadow: none;
  scroll-margin-top: calc(var(--header-h) + 16px);
}
.pr-section:focus { outline: none; }
.pr-section:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 2px; }
.pr-section__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
  margin-bottom: 12px;
  padding-bottom: 10px;
  border-bottom: 1px solid #ececec;
}
.pr-section__title {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  margin: 0;
  color: var(--text);
  font-family: var(--font-sans);
  font-size: 20px;
  font-weight: 500;
  line-height: 24px;
  letter-spacing: 0;
}
.pr-section__icon {
  width: 18px;
  height: 18px;
  flex: none;
  color: #346df1;
}
.pr-section__blocks { display: flex; flex-direction: column; gap: 14px; }
.pr-block { min-width: 0; }
.pr-block--panel { padding: 14px 0 0; border: 0; border-top: 1px solid #ececec; border-radius: 0; background: transparent; }
.pr-block--panel:first-child { padding-top: 0; border-top: 0; }
.pr-block--panel + .pr-block--panel { margin-top: 0; }
.pr-block__head { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; margin-bottom: 12px; }
.pr-block__title { display: inline-flex; align-items: center; gap: 7px; margin: 0; color: #0c0e31; font-family: var(--font-sans); font-size: 16px; font-weight: 500; line-height: 22px; }
.pr-block__icon { width: 16px; height: 16px; flex: none; color: #346df1; stroke-width: 1.7; }
.pr-block__provenance { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; margin-left: auto; min-width: 0; }
.pr-block__source-link {
  color: var(--brand);
  font-size: 12px;
  font-weight: 400;
  text-decoration: none;
}
.pr-block__source-link:hover { text-decoration: underline; text-underline-offset: 2px; }
.pr-block__source-link:hover { color: var(--brand-hover); }
.pr-block__source-link:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 2px; }

.pr-kv {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0;
  margin: 0;
  border-top: 1px solid #ececec;
  background: transparent;
}
.pr-kv__row { min-width: 0; padding: 9px 16px 9px 0; border-bottom: 1px solid #ececec; }
.pr-kv__row:nth-child(even) { padding-left: 16px; padding-right: 0; border-left: 1px solid #ececec; }
.pr-kv__row dt { color: #5f6368; font-family: var(--font-sans); font-size: 12px; line-height: 16px; }
.pr-kv__row dd { margin: 2px 0 0; color: #35383b; font-size: 14px; font-weight: 400; line-height: 19px; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
.pr-block__text { margin: 0; color: #35383b; font-size: 14px; line-height: 20px; }

@media (max-width: 640px) {
  .pr-section { padding: 12px; }
  .pr-section__title { font-size: 18px; line-height: 24px; }
  .pr-kv { grid-template-columns: minmax(0, 1fr); }
  .pr-kv__row, .pr-kv__row:nth-child(even) { padding: 9px 0; border-left: 0; }
  .pr-block__provenance { margin-left: 0; }
}
@media (max-width: 1023px) {
  .pr-section { scroll-margin-top: calc(var(--header-h) + 74px); }
}
</style>
