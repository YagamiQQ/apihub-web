<script setup lang="ts">
import { computed } from 'vue'
import {
  type PartyCheck,
  type PartySection,
  riskEvidenceItems,
  riskSeverityLabel,
  riskSeverityTone,
  sourceLabel,
} from '~/utils/party-report'

const props = defineProps<{
  section: PartySection
  report: PartyCheck
}>()

const data = computed<Record<string, any>>(() => props.section.data || {})

const risks = computed(() => {
  const list = Array.isArray(props.report.risks) ? props.report.risks : []
  return list.map((risk, idx) => ({
    ...risk,
    key: `${risk.code}-${idx}`,
    evidenceItems: riskEvidenceItems(risk.evidence),
  }))
})

const severityCounts = computed(() => {
  const counts: Record<string, number> = { HIGH: 0, MEDIUM: 0, LOW: 0, INFO: 0 }
  for (const risk of risks.value) {
    const key = String(risk.severity || '').toUpperCase()
    counts[key] = (counts[key] || 0) + 1
  }
  return counts
})

const rulesVersion = computed(() => data.value.rules_version || props.report.rules_version || '')
</script>

<template>
  <div class="prs">
    <div v-if="risks.length" class="prs__summary">
      <p class="b4-note">
        Факторов риска: <strong>{{ risks.length }}</strong>.
        <template v-if="rulesVersion"> Версия правил оценки: {{ rulesVersion }}.</template>
      </p>
      <ul class="prs__counts" aria-label="Распределение рисков по уровням">
        <li v-for="level in ['HIGH', 'MEDIUM', 'LOW', 'INFO']" :key="level" class="prs__count-item">
          <StatusBadge
            :label="`${riskSeverityLabel(level)}: ${severityCounts[level] || 0}`"
            :tone="riskSeverityTone(level)"
          />
        </li>
      </ul>
      <ul class="prs__list">
        <li v-for="risk in risks" :key="risk.key" class="prs__item">
          <div class="prs__head">
            <StatusBadge
              :label="riskSeverityLabel(risk.severity)"
              :tone="riskSeverityTone(risk.severity)"
            />
            <span class="prs__code">{{ risk.code }}</span>
          </div>
          <p class="prs__message">{{ risk.message }}</p>
          <dl v-if="risk.evidenceItems.length" class="prs__evidence">
            <div v-for="item in risk.evidenceItems" :key="item.label" class="prs__evidence-row">
              <dt>{{ item.label }}</dt>
              <dd>{{ item.text }}</dd>
            </div>
          </dl>
          <p class="prs__meta">
            Источник: {{ sourceLabel(risk.source) }}
            <template v-if="section.as_of"> · на дату {{ section.as_of }}</template>
            <template v-else-if="section.updated_at"> · обновлено {{ section.updated_at.slice(0, 10) }}</template>
          </p>
        </li>
      </ul>
    </div>
    <PartyNoDataNote
      v-else
      text="Рисков не выявлено"
      :reason="`По доступным правилам ${rulesVersion ? `(${rulesVersion}) ` : ''}факторы риска не обнаружены`"
    />
  </div>
</template>

<style scoped>
.prs {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
}

.prs__summary {
  min-width: 0;
}

.prs__counts {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0 0 10px;
  padding: 0;
  list-style: none;
}

.prs__list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.prs__item {
  min-width: 0;
  padding: 2px 0 2px 12px;
  border-left: 2px solid var(--line-strong);
}

.prs__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
}

.prs__code {
  color: var(--text-mute);
  font-family: var(--font-mono);
  font-size: var(--text-xs);
}

.prs__message {
  margin: 6px 0 0;
  color: var(--text);
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
  line-height: 1.45;
  overflow-wrap: anywhere;
}

.prs__evidence {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  gap: 4px 12px;
  margin: 8px 0 0;
  padding: 8px 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius-sm);
  background: var(--surface);
}

.prs__evidence-row {
  min-width: 0;
}

.prs__evidence-row dt {
  color: var(--text-mute);
  font-size: var(--text-xs);
  line-height: 1.35;
}

.prs__evidence-row dd {
  margin: 1px 0 0;
  color: var(--text-soft);
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
  line-height: 1.4;
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;
}

.prs__meta {
  margin: 8px 0 0;
  color: var(--text-mute);
  font-size: var(--text-xs);
  line-height: 1.4;
}
</style>
