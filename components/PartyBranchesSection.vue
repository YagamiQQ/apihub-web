<script setup lang="ts">
import { computed } from 'vue'
import {
  type PartyCheck,
  type PartySection,
  getSection,
  sectionState,
  stateBadgeLabel,
  stateTone,
} from '~/utils/party-report'

const props = defineProps<{ report: PartyCheck }>()

const section = computed<PartySection | null>(() => getSection(props.report, 'egrul'))
const state = computed(() => sectionState('egrul', section.value))
const data = computed<Record<string, any>>(() => section.value?.data || {})
const branches = computed<Array<Record<string, any>>>(() =>
  Array.isArray(data.value.branches) ? data.value.branches : [],
)
</script>

<template>
  <section id="branches-section" class="pbr" tabindex="-1" aria-labelledby="pbr-title">
    <header class="pbr__head">
      <h2 id="pbr-title" class="pbr__title">
        <UIcon name="i-lucide-building" class="pbr__icon" aria-hidden="true" />
        Филиалы и обособленные подразделения
      </h2>
      <StatusBadge :label="stateBadgeLabel(state)" :tone="stateTone(state)" />
    </header>

    <template v-if="state === 'pro'">
      <PartyPaywallCard
        title="Филиалы"
        :preview="section?.preview || 'Раздел доступен в тарифе PRO.'"
        upgrade-url="/pricing"
        variant="table"
        compact
      />
    </template>
    <template v-else-if="state === 'unavailable'">
      <PartyNoDataNote text="Источник недоступен" :reason="section?.error || 'повторите проверку позже'" />
    </template>
    <template v-else-if="branches.length">
      <div class="b4-table-wrap" tabindex="0">
        <table class="b4-table">
          <caption class="visually-hidden">Филиалы компании</caption>
          <thead>
            <tr>
              <th scope="col">Наименование</th>
              <th scope="col">Адрес</th>
              <th scope="col">КПП</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(branch, idx) in branches" :key="idx">
              <td><strong>{{ branch.name || 'Филиал' }}</strong></td>
              <td>{{ branch.address || '—' }}</td>
              <td>{{ branch.kpp || '—' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
    <PartyNoDataNote
      v-else
      text="Филиалов нет"
      reason="Обособленные подразделения в выписке ЕГРЮЛ не указаны"
    />
  </section>
</template>

<style scoped>
.pbr {
  min-width: 0;
  padding: 22px 24px 24px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--surface);
  box-shadow: none;
}
.pbr:focus { outline: none; }
.pbr:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 2px; }
.pbr__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 10px;
  margin-bottom: 16px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--line);
}
.pbr__title {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  color: var(--text);
  font-family: var(--font-sans);
  font-size: 20px;
  font-weight: 600;
  line-height: 1.3;
}
.pbr__icon { width: 19px; height: 19px; flex: none; color: var(--brand); }
@media (max-width: 640px) {
  .pbr { padding: 16px 14px 18px; }
  .pbr__title { font-size: 18px; }
}
</style>
