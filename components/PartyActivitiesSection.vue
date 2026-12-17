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

const mainOkved = computed(() => {
  const code = data.value.okved || props.report.identity?.okved || ''
  const name = data.value.okved_name
    || data.value.okvedText
    || data.value.okved_text
    || props.report.identity?.okved_name
    || ''
  return code ? { code: String(code), name: String(name || '') } : null
})

const additional = computed<Array<{ code: string; name: string }>>(() => {
  const raw = data.value.additionalOkved
    || data.value.additional_okved
    || data.value.okved_additional
    || []
  if (!Array.isArray(raw)) return []
  return raw
    .map((item: any) => ({
      code: String(item?.code || item?.okved || ''),
      name: String(item?.text || item?.name || item?.okved_name || ''),
    }))
    .filter(item => item.code || item.name)
})
</script>

<template>
  <section id="activities-section" class="pac" tabindex="-1" aria-labelledby="pac-title">
    <header class="pac__head">
      <h2 id="pac-title" class="pac__title">
        <UIcon name="i-lucide-briefcase" class="pac__icon" aria-hidden="true" />
        Виды деятельности (ОКВЭД)
      </h2>
      <StatusBadge :label="stateBadgeLabel(state)" :tone="stateTone(state)" />
    </header>

    <template v-if="state === 'pro'">
      <PartyPaywallCard
        title="Виды деятельности"
        :preview="section?.preview || 'Раздел доступен в тарифе PRO.'"
        upgrade-url="/pricing"
        variant="rows"
        compact
      />
    </template>
    <template v-else-if="state === 'unavailable'">
      <PartyNoDataNote text="Источник недоступен" :reason="section?.error || 'повторите проверку позже'" />
    </template>
    <template v-else-if="mainOkved">
      <div class="pac__main">
        <span class="pac__badge">Основной</span>
        <span class="pac__code">{{ mainOkved.code }}</span>
        <p class="pac__name">{{ mainOkved.name || 'Наименование вида деятельности не указано' }}</p>
      </div>

      <div v-if="additional.length" class="pac__extra">
        <h3 class="pac__subtitle">Дополнительные виды деятельности — {{ additional.length }}</h3>
        <ul class="pac__list">
          <li v-for="item in additional" :key="item.code + item.name" class="pac__item">
            <span class="pac__code pac__code--sm">{{ item.code || '—' }}</span>
            <span class="pac__item-name">{{ item.name || 'Наименование не указано' }}</span>
          </li>
        </ul>
      </div>
      <p v-else class="pac__note">Дополнительные виды деятельности в выписке ЕГРЮЛ не указаны.</p>
    </template>
    <PartyNoDataNote
      v-else
      text="Нет данных об ОКВЭД"
      reason="Источник ЕГРЮЛ не содержит сведений о видах деятельности"
    />
  </section>
</template>

<style scoped>
.pac {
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
.pac:focus { outline: none; }
.pac:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 2px; }
.pac__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 10px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--line);
}
.pac__title {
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
.pac__icon { width: 17px; height: 17px; flex: none; color: var(--brand); }
.pac__main {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  padding: 12px 14px;
  border: 1px solid var(--brand-200);
  border-left: 4px solid var(--brand);
  border-radius: var(--radius-md);
  background: var(--brand-bg);
}
.pac__badge {
  padding: 2px 7px;
  border-radius: 999px;
  background: var(--brand);
  color: var(--on-brand);
  font-size: 10.5px;
  font-weight: 600;
}
.pac__code {
  color: var(--text);
  font-family: var(--font-mono);
  font-size: 14px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.pac__code--sm { font-size: 12px; color: var(--brand); flex: none; }
.pac__name { flex: 1 1 240px; margin: 0; color: var(--text); font-size: 14px; font-weight: 500; line-height: 1.4; }
.pac__subtitle {
  display: flex;
  align-items: center;
  gap: 7px;
  margin: 0 0 8px;
  color: var(--text);
  font-family: var(--font-sans);
  font-size: 14.5px;
  font-weight: 600;
}
.pac__subtitle::before { content: ""; width: 3px; height: 14px; border-radius: 2px; background: var(--brand); }
.pac__list { display: flex; flex-direction: column; margin: 0; padding: 0; list-style: none; border: 1px solid var(--line); border-radius: var(--radius-md); overflow: hidden; }
.pac__item { display: flex; align-items: baseline; gap: 10px; padding: 8px 11px; border-bottom: 1px solid var(--line); font-size: 13px; line-height: 1.45; }
.pac__item:last-child { border-bottom: 0; }
.pac__item-name { color: var(--text); overflow-wrap: anywhere; }
.pac__note { margin: 0; color: var(--text-soft); font-size: 13px; }
@media (max-width: 640px) {
  .pac { padding: 12px 12px 14px; }
}
</style>
