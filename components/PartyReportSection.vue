<script setup lang="ts">
import { computed } from 'vue'
import {
  type PartyCheck,
  type PartySection,
  SECTION_BLOCK_LABELS,
  buildSectionSummary,
  groupState,
  noDataReason,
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
}>()

interface Block {
  key: string
  label: string
  section: PartySection | null
  state: ReturnType<typeof sectionState>
  summary: ReturnType<typeof buildSectionSummary>
  reason: string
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
          <SourceBadge
            v-if="block.section?.source"
            class="pr-block__source"
            :source="sourceLabel(block.section.source)"
            :updated-at="block.section.updated_at"
            :as-of="block.section.as_of"
            :available="block.section.available !== false && !block.section.locked"
            :reason="block.section.error || ''"
          />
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
          <template v-if="block.key === 'risks'">
            <ul v-if="props.report.risks.length" class="pr-risk-list">
              <li v-for="risk in props.report.risks" :key="risk.code + risk.message" class="pr-risk-item">
                <StatusBadge
                  :label="risk.severity"
                  :tone="risk.severity === 'HIGH' ? 'bad' : risk.severity === 'MEDIUM' ? 'warn' : 'neutral'"
                />
                <span class="pr-risk-item__message">{{ risk.message }}</span>
                <span class="pr-risk-item__meta">Источник: {{ sourceLabel(risk.source) }}</span>
              </li>
            </ul>
            <p v-else class="pr-block__text">Рисков не выявлено по доступным правилам.</p>
          </template>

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
  padding: 16px 18px;
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  background: var(--surface);
  scroll-margin-top: 88px;
}

.pr-section:focus {
  outline: none;
}

.pr-section:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}

.pr-section__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
  margin-bottom: 12px;
}

.pr-section__title {
  margin: 0;
  color: var(--text);
  font-size: var(--text-lg);
  font-weight: var(--weight-bold);
  line-height: 1.3;
}

.pr-section__blocks {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.pr-block {
  min-width: 0;
}

.pr-block + .pr-block {
  padding-top: 12px;
  border-top: 1px solid var(--line);
}

.pr-block__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  margin-bottom: 8px;
}

.pr-block__title {
  margin: 0;
  color: var(--text);
  font-size: var(--text-md);
  font-weight: var(--weight-bold);
  line-height: 1.35;
}

.pr-block__source {
  margin-left: auto;
}

.pr-kv {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0;
  margin: 0;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
}

.pr-kv__row {
  min-width: 0;
  padding: 8px 11px;
  border-bottom: 1px solid var(--line);
}

.pr-kv__row:nth-child(odd) {
  border-right: 1px solid var(--line);
}

.pr-kv__row dt {
  color: var(--text-mute);
  font-size: var(--text-xs);
  line-height: 1.4;
}

.pr-kv__row dd {
  margin: 2px 0 0;
  color: var(--text);
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
  line-height: 1.45;
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;
}

.pr-block__text {
  margin: 0;
  color: var(--text-soft);
  font-size: var(--text-sm);
  line-height: 1.5;
}

.pr-risk-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.pr-risk-item {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 4px 8px;
  color: var(--text-soft);
  font-size: var(--text-sm);
  line-height: 1.5;
}

.pr-risk-item__message {
  color: var(--text);
  font-weight: var(--weight-semibold);
  overflow-wrap: anywhere;
}

.pr-risk-item__meta {
  display: block;
  width: 100%;
  color: var(--text-mute);
  font-size: var(--text-xs);
}

@media (max-width: 640px) {
  .pr-section {
    padding: 14px 12px;
  }

  .pr-kv {
    grid-template-columns: minmax(0, 1fr);
  }

  .pr-kv__row:nth-child(odd) {
    border-right: none;
  }

  .pr-block__source {
    margin-left: 0;
  }
}

@media (max-width: 960px) {
  .pr-section {
    scroll-margin-top: 140px;
  }
}
</style>
