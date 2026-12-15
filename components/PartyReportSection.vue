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
      <h2 :id="`${props.id}-title`" class="pr-section__title">{{ props.title }}</h2>
      <StatusBadge :label="stateBadgeLabel(overallState)" :tone="stateTone(overallState)" />
    </header>

    <div class="pr-section__blocks">
      <article
        v-for="block in blocks"
        :key="block.key"
        class="pr-block"
        :class="`pr-block--${block.state}`"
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
            v-if="blocks.length > 1"
            :label="stateBadgeLabel(block.state)"
            :tone="stateTone(block.state)"
          />
          <div class="pr-block__provenance">
            <SourceBadge
              v-if="block.section?.source"
              :source="sourceLabel(block.section.source)"
              :updated-at="block.section.updated_at"
              :as-of="block.section.as_of"
              :available="block.section.available !== false && !block.section.locked"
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
            compact
          />
        </template>

        <template v-else-if="block.state === 'unavailable'">
          <PartyNoDataNote
            text="Источник недоступен"
            :reason="block.reason || 'повторите проверку позже'"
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
  padding: 22px 28px 24px;
  border: 1px solid var(--line);
  border-top: 2px solid var(--text);
  border-radius: 0;
  background: var(--surface);
  scroll-margin-top: calc(var(--header-h) + 64px);
  counter-increment: dossier-section;
}
.pr-section:focus { outline: none; }
.pr-section:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 2px; }
.pr-section__head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px 12px;
  margin-bottom: 14px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--line);
}
.pr-section__title {
  margin: 0;
  color: var(--text);
  font-family: var(--font-display);
  font-size: clamp(21px, 2.2vw, 27px);
  font-weight: 600;
  line-height: 1.2;
  letter-spacing: -0.01em;
}
.pr-section__title::before {
  content: counter(dossier-section, decimal-leading-zero);
  display: inline-block;
  margin-right: 12px;
  color: var(--brass);
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 500;
  letter-spacing: 0.04em;
  vertical-align: 0.35em;
}
.pr-section__blocks { display: flex; flex-direction: column; gap: 14px; }
.pr-block { min-width: 0; }
.pr-block + .pr-block { padding-top: 16px; border-top: 1px solid var(--line); }
.pr-block__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  margin-bottom: 10px;
}
.pr-block__title {
  margin: 0;
  color: var(--text);
  font-size: var(--text-md);
  font-weight: 600;
  line-height: 1.35;
}
.pr-block__provenance {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 12px;
  margin-left: auto;
  min-width: 0;
}
.pr-block__source-link {
  color: var(--brand);
  font-family: var(--font-mono);
  font-size: 10.5px;
  font-weight: 500;
  letter-spacing: 0.01em;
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
  border-top: 1px solid var(--line);
  border-bottom: 1px solid var(--line);
}
.pr-kv__row { min-width: 0; padding: 9px 12px 9px 0; border-bottom: 1px solid var(--line); }
.pr-kv__row:nth-child(odd) { border-right: 1px solid var(--line); padding-right: 14px; }
.pr-kv__row:nth-child(even) { padding-left: 14px; }
.pr-kv__row:nth-last-child(-n+2) { border-bottom: 0; }
.pr-kv__row dt {
  color: var(--text-mute);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.03em;

  line-height: 1.4;
}
.pr-kv__row dd {
  margin: 3px 0 0;
  color: var(--text);
  font-size: var(--text-sm);
  font-weight: 500;
  line-height: 1.45;
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;
}
.pr-block__text { margin: 0; color: var(--text-soft); font-size: var(--text-sm); line-height: 1.5; }

@media (max-width: 640px) {
  .pr-section { padding: 16px 14px 18px; }
  .pr-section__title::before { display: block; margin: 0 0 6px; vertical-align: baseline; }
  .pr-kv { grid-template-columns: minmax(0, 1fr); }
  .pr-kv__row, .pr-kv__row:nth-child(odd), .pr-kv__row:nth-child(even) { border-right: 0; padding: 9px 0; }
  .pr-kv__row:nth-last-child(-n+2) { border-bottom: 1px solid var(--line); }
  .pr-kv__row:last-child { border-bottom: 0; }
  .pr-block__provenance { margin-left: 0; }
}
@media (max-width: 960px) {
  .pr-section { scroll-margin-top: calc(var(--header-h) + 76px); }
}
</style>
