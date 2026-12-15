<script setup lang="ts">
import { computed } from 'vue'
import {
  type PartyCheck,
  type PartyDictionaries,
  type PartySection,
  SECTION_BLOCK_LABELS,
  buildSectionSummary,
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
  events: 'i-lucide-history',
}

const props = defineProps<{
  id: string
  title: string
  keys: string[]
  report: PartyCheck
  dictionaries?: PartyDictionaries
}>()

interface Block {
  key: string
  label: string
  section: PartySection | null
  state: ReturnType<typeof sectionState>
  summary: ReturnType<typeof buildSectionSummary>
  reason: string
  sourceUrl: string
}

const blocks = computed<Block[]>(() =>
  props.keys.map((key) => {
    const section = props.report.sections?.[key] ?? null
    return {
      key,
      label: SECTION_BLOCK_LABELS[key] || key,
      section,
      state: sectionState(key, section),
      summary: buildSectionSummary(key, section),
      reason: section?.error || '',
      sourceUrl: sectionSourceUrl(props.report, section?.source),
    }
  }),
)

function paywallVariant(key: string): 'rows' | 'table' | 'chart' {
  if (key === 'finance') return 'chart'
  if (['courts', 'fssp', 'contracts', 'inspections', 'licenses', 'cbr', 'rnp', 'registries', 'events', 'rosstat'].includes(key)) return 'table'
  return 'rows'
}

const overallState = computed(() =>
  groupState(props.keys.map(key => ({
    key,
    section: props.report.sections?.[key] ?? null,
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
        v-for="block in blocks"
        :key="block.key"
        class="pr-block"
        :class="[`pr-block--${block.state}`, { 'pr-block--panel': blocks.length > 1 }]"
        :data-section="block.key"
        :data-state="block.state"
        :aria-labelledby="blocks.length > 1 ? `${props.id}-${block.key}-title` : undefined"
      >
        <div class="pr-block__head">
          <h3
            v-if="blocks.length > 1"
            :id="`${props.id}-${block.key}-title`"
            class="pr-block__title"
          >
            {{ block.label }}
          </h3>
          <StatusBadge
            v-if="blocks.length > 1 && block.state !== overallState"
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
          <PartyPaywallCard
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

        <template v-else-if="block.key === 'relations' && block.section">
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
            v-else-if="block.key === 'relations'"
            :section="block.section!"
            :report="props.report"
          />
          <PartyEventsSection
            v-else-if="block.key === 'events'"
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
  padding: 14px 18px 16px;
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  background: var(--surface);
  box-shadow: var(--shadow-sm);
  scroll-margin-top: calc(var(--header-h) + 16px);
}
.pr-section:focus { outline: none; }
.pr-section:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 2px; }
.pr-section__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 10px;
  margin-bottom: 10px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--line);
}
.pr-section__title {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  color: var(--text);
  font-family: var(--font-sans);
  font-size: 18px;
  font-weight: 600;
  line-height: 1.3;
  letter-spacing: -0.008em;
}
.pr-section__icon {
  width: 17px;
  height: 17px;
  flex: none;
  color: var(--brand);
}
.pr-section__blocks { display: flex; flex-direction: column; gap: 12px; }
.pr-block { min-width: 0; }
.pr-block--panel { padding: 12px 14px 13px; border: 1px solid var(--line); border-radius: var(--radius-md); background: var(--surface); }
.pr-block--panel + .pr-block--panel { margin-top: 0; }
.pr-block__head { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; margin-bottom: 10px; }
.pr-block__title { margin: 0; color: var(--text); font-family: var(--font-sans); font-size: 15px; font-weight: 600; line-height: 1.35; }
.pr-block__provenance { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; margin-left: auto; min-width: 0; }
.pr-block__source-link {
  color: var(--brand);
  font-size: 11px;
  font-weight: 500;
  text-decoration: underline;
  text-underline-offset: 2px;
}
.pr-block__source-link:hover { color: var(--brand-hover); }
.pr-block__source-link:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 2px; }

.pr-kv {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0;
  margin: 0;
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  overflow: hidden;
  background: var(--surface);
}
.pr-kv__row { min-width: 0; padding: 7px 10px; border-bottom: 1px solid var(--line); }
.pr-kv__row:nth-child(odd) { border-right: 1px solid var(--line); }
.pr-kv__row dt { color: var(--text-mute); font-family: var(--font-sans); font-size: 11px; line-height: 1.4; }
.pr-kv__row dd { margin: 2px 0 0; color: var(--text); font-size: 13px; font-weight: 500; line-height: 1.4; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
.pr-block__text { margin: 0; color: var(--text-soft); font-size: var(--text-sm); line-height: 1.5; }

@media (max-width: 640px) {
  .pr-section { padding: 12px 12px 14px; }
  .pr-kv { grid-template-columns: minmax(0, 1fr); }
  .pr-kv__row, .pr-kv__row:nth-child(odd) { border-right: 0; padding: 7px 9px; }
  .pr-block__provenance { margin-left: 0; }
}
@media (max-width: 1023px) {
  .pr-section { scroll-margin-top: calc(var(--header-h) + 74px); }
}
</style>
