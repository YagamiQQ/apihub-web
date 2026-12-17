<script setup lang="ts">
import { computed } from 'vue'
import {
  type PartyCheck,
  type PartySection,
  formatDateRu,
  getSection,
  normalizeDisplayName,
  sectionState,
  stateBadgeLabel,
  stateTone,
} from '~/utils/party-report'

const props = defineProps<{
  report: PartyCheck
}>()

const section = computed<PartySection | null>(() => getSection(props.report, 'egrul'))
const state = computed(() => sectionState('egrul', section.value))
const egrul = computed<Record<string, any>>(() => section.value?.data || {})
const relations = computed<Record<string, any>>(() => getSection(props.report, 'relations')?.data || {})

const manager = computed<Record<string, any> | null>(() => {
  const m = egrul.value.manager
  if (m && typeof m === 'object' && (m.name || m.fio)) return m
  return null
})

const founders = computed<Array<{ name: string; inn: string; share: string; amount: string }>>(() => {
  const raw = Array.isArray(egrul.value.founders) ? egrul.value.founders : []
  const fromEgrul = raw.map((f: any) => ({
    name: normalizeDisplayName(f.name || f.fio || f.short_name || 'Учредитель'),
    inn: String(f.inn || f.innfl || '—'),
    share: f.share_percent !== undefined && f.share_percent !== null
      ? `${f.share_percent}%`
      : (f.share !== undefined && f.share !== null ? `${f.share}%` : '—'),
    amount: f.share_amount !== undefined && f.share_amount !== null
      ? `${new Intl.NumberFormat('ru-RU').format(Number(f.share_amount))} ₽`
      : (f.shareAmount !== undefined && f.shareAmount !== null
        ? `${new Intl.NumberFormat('ru-RU').format(Number(f.shareAmount))} ₽`
        : '—'),
  }))
  if (fromEgrul.length) return fromEgrul

  const relItems = Array.isArray(relations.value.items) ? relations.value.items : []
  return relItems
    .filter((item: any) => /учред|founder|owner|participant/i.test(`${item.kind || ''} ${item.role || ''} ${item.basis || ''} ${item.relation_type || ''}`))
    .map((item: any) => ({
      name: normalizeDisplayName(item.name || item.person || item.company || 'Учредитель'),
      inn: String(item.inn || item.innfl || '—'),
      share: item.share_percent !== undefined && item.share_percent !== null ? `${item.share_percent}%` : '—',
      amount: '—',
    }))
})

const managerHistory = computed<Array<Record<string, any>>>(() => {
  const list = Array.isArray(egrul.value.manager_history) ? egrul.value.manager_history : []
  return list.map((item: any) => ({
    date: formatDateRu(item.date_from || item.date),
    name: normalizeDisplayName(item.name),
    position: item.position || 'Руководитель',
  }))
})
</script>

<template>
  <section id="founders-section" class="pfo" tabindex="-1" aria-labelledby="pfo-title">
    <header class="pfo__head">
      <h2 id="pfo-title" class="pfo__title">
        <UIcon name="i-lucide-users" class="pfo__icon" aria-hidden="true" />
        Учредители и руководитель
      </h2>
      <StatusBadge :label="stateBadgeLabel(state)" :tone="stateTone(state)" />
    </header>

    <template v-if="state === 'pro'">
      <PartyPaywallCard
        title="Учредители и руководитель"
        :preview="section?.preview || 'Раздел доступен в тарифе PRO.'"
        upgrade-url="/pricing"
        variant="table"
        compact
      />
    </template>

    <template v-else-if="state === 'unavailable'">
      <PartyNoDataNote text="Источник недоступен" :reason="section?.error || 'повторите проверку позже'" />
    </template>

    <template v-else>
      <div class="pfo__block">
        <h3 class="pfo__subtitle">Руководитель</h3>
        <dl v-if="manager" class="pfo__kv">
          <div class="pfo__kv-row">
            <dt>ФИО</dt>
            <dd>{{ normalizeDisplayName(manager.name || manager.fio) }}</dd>
          </div>
          <div class="pfo__kv-row">
            <dt>Должность</dt>
            <dd>{{ manager.position || manager.role || 'Руководитель' }}</dd>
          </div>
          <div v-if="manager.inn || manager.innfl" class="pfo__kv-row">
            <dt>ИНН</dt>
            <dd>{{ manager.inn || manager.innfl }}</dd>
          </div>
          <div v-if="manager.since || manager.date" class="pfo__kv-row">
            <dt>С даты</dt>
            <dd>{{ formatDateRu(manager.since || manager.date) }}</dd>
          </div>
        </dl>
        <PartyNoDataNote
          v-else
          text="Нет данных о руководителе"
          :reason="state === 'no-data' ? 'Источник ЕГРЮЛ не содержит сведений' : 'Руководитель в выписке не указан'"
        />
      </div>

      <div class="pfo__block">
        <h3 class="pfo__subtitle">Учредители</h3>
        <div v-if="founders.length" class="b4-table-wrap" tabindex="0">
          <table class="b4-table">
            <caption class="visually-hidden">Учредители компании с долями</caption>
            <thead>
              <tr>
                <th scope="col">Учредитель</th>
                <th scope="col">ИНН</th>
                <th scope="col">Доля, %</th>
                <th scope="col">Доля в капитале</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(f, idx) in founders" :key="`${f.name}-${idx}`">
                <td><strong>{{ f.name }}</strong></td>
                <td class="pfo__mono">{{ f.inn }}</td>
                <td class="pfo__mono">{{ f.share }}</td>
                <td class="pfo__mono">{{ f.amount }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <PartyNoDataNote
          v-else
          text="Нет данных об учредителях"
          :reason="state === 'no-data' ? 'Источник ЕГРЮЛ не содержит сведений' : 'Учредители в выписке не указаны'"
        />
      </div>

      <div v-if="managerHistory.length" class="pfo__block">
        <h3 class="pfo__subtitle">История руководителей</h3>
        <ul class="pfo__history">
          <li v-for="(item, idx) in managerHistory" :key="idx">
            <span class="pfo__date">{{ item.date }}</span> — {{ item.position }}: {{ item.name }}
          </li>
        </ul>
      </div>
    </template>
  </section>
</template>

<style scoped>
.pfo {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
  padding: 14px 18px 16px;
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  background: var(--surface);
  box-shadow: var(--shadow-sm);
}
.pfo:focus { outline: none; }
.pfo:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 2px; }
.pfo__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 10px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--line);
}
.pfo__title {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  color: var(--text);
  font-family: var(--font-sans);
  font-size: 18px;
  font-weight: 600;
  line-height: 1.3;
}
.pfo__icon { width: 17px; height: 17px; flex: none; color: var(--brand); }
.pfo__block { min-width: 0; }
.pfo__subtitle {
  display: flex;
  align-items: center;
  gap: 7px;
  margin: 0 0 8px;
  color: var(--text);
  font-family: var(--font-sans);
  font-size: 14.5px;
  font-weight: 600;
}
.pfo__subtitle::before { content: ""; width: 3px; height: 14px; border-radius: 2px; background: var(--brand); }
.pfo__kv {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 0;
  margin: 0;
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  overflow: hidden;
}
.pfo__kv-row { min-width: 0; padding: 8px 11px; border-bottom: 1px solid var(--line); }
.pfo__kv-row dt { color: var(--text-mute); font-family: var(--font-mono); font-size: 10px; line-height: 1.4; }
.pfo__kv-row dd { margin: 2px 0 0; color: var(--text); font-size: 13px; font-weight: 500; line-height: 1.4; overflow-wrap: anywhere; }
.pfo__mono { font-family: var(--font-mono); font-size: 12px; font-variant-numeric: tabular-nums; }
.pfo__history { display: flex; flex-direction: column; gap: 4px; margin: 0; padding: 0; list-style: none; color: var(--text-soft); font-size: 13px; line-height: 1.5; }
.pfo__date { color: var(--text-mute); font-family: var(--font-mono); font-size: 11px; }
@media (max-width: 640px) {
  .pfo { padding: 12px 12px 14px; }
}
</style>
