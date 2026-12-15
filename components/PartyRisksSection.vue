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
.prs { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.prs__summary { min-width: 0; }
.prs__counts { display: flex; flex-wrap: wrap; gap: 6px; margin: 0 0 12px; padding: 0; list-style: none; }
.prs__list { display: flex; flex-direction: column; gap: 0; margin: 0; padding: 0; list-style: none; border-top: 1px solid var(--line); }
.prs__item { min-width: 0; padding: 14px 0 14px 14px; border-left: 3px solid var(--line-strong); border-bottom: 1px solid var(--line); }
.prs__item:last-child { border-bottom: 0; }
.prs__item:has(.ds-status--bad) { border-left-color: var(--bad); }
.prs__item:has(.ds-status--warn) { border-left-color: var(--brass); }
.prs__head { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; }
.prs__code { color: var(--text-mute); font-family: var(--font-mono); font-size: 10px; letter-spacing: 0.03em; }
.prs__message { margin: 7px 0 0; color: var(--text); font-size: var(--text-md); font-weight: 600; line-height: 1.45; overflow-wrap: anywhere; }
.prs__evidence {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  gap: 0 16px;
  margin: 10px 0 0;
  padding: 8px 0;
  border-top: 1px solid var(--line);
  border-bottom: 1px solid var(--line);
}
.prs__evidence-row { min-width: 0; padding: 3px 0; }
.prs__evidence-row dt { color: var(--text-mute); font-family: var(--font-mono); font-size: 10px; letter-spacing: 0.02em; line-height: 1.4; }
.prs__evidence-row dd { margin: 2px 0 0; color: var(--text); font-size: var(--text-sm); font-weight: 500; line-height: 1.4; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
.prs__meta { margin: 9px 0 0; color: var(--text-mute); font-family: var(--font-mono); font-size: 10.5px; line-height: 1.45; }
</style>
