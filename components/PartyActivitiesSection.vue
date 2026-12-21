<script setup lang="ts">
import { computed } from 'vue'
import {
  type PartyCheck,
  type PartySection,
  getSection,
  getPublicFields,
  pickMaskedFields,
  sectionState,
  stateBadgeLabel,
  stateTone,
} from '~/utils/party-report'
import { buildOkvedView, okvedTypeLabel } from '~/utils/okved'

const props = defineProps<{ report: PartyCheck }>()

const section = computed<PartySection | null>(() => getSection(props.report, 'egrul'))
const state = computed(() => sectionState('egrul', section.value))
const maskedFields = computed(() => pickMaskedFields(section.value, ['okved', 'additional_okved', 'okved_additional', 'activities', 'okveds']))
const publicFields = computed(() => {
  const all = getPublicFields(section.value)
  const relevant = all.filter(field => /okved|activity|activities|вид/i.test(`${field.key} ${field.label}`))
  return relevant.length ? relevant : all
})
const data = computed<Record<string, any>>(() => section.value?.data || {})
const publicMap = computed<Record<string, string>>(() => {
  const map: Record<string, string> = {}
  for (const field of publicFields.value) map[field.key] = String(field.value ?? '')
  return map
})
const view = computed(() => buildOkvedView(data.value, props.report.identity, publicMap.value))
const mainOkved = computed(() => view.value.main)
const additional = computed(() => view.value.additional)
const typeCounts = computed(() => {
  const list = additional.value
  const report = list.filter(item => item.infoType === 'report').length
  const applicant = list.filter(item => item.infoType === 'applicant').length
  const parts: string[] = []
  if (report) parts.push(`отчётный: ${report}`)
  if (applicant) parts.push(`заявительный: ${applicant}`)
  return parts.join(' · ')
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
      <PartyMaskedFields
        v-if="maskedFields.length || publicFields.length"
        :fields="maskedFields"
        :public-fields="publicFields"
        section-title="Виды деятельности"
        :preview="section?.preview"
      />
      <PartyPaywallCard
        v-else
        title="Виды деятельности"
        :preview="section?.preview || 'Раздел доступен в тарифе PRO.'"
        upgrade-url="/pricing"
        variant="rows"
        compact
      />
    </template>
    <template v-else-if="state === 'unavailable'">
      <PartyNoDataNote text="Источник недоступен" reason="Сведения о видах деятельности не подтверждены" />
    </template>
    <template v-else-if="mainOkved || additional.length">
      <div v-if="mainOkved" class="pac__main" data-okved-main>
        <span class="pac__badge">Основной</span>
        <span class="pac__code">{{ mainOkved.code }}</span>
        <p class="pac__name">{{ mainOkved.name || 'Наименование вида деятельности не указано' }}</p>
        <span v-if="okvedTypeLabel(mainOkved.infoType)" class="pac__type" :data-okved-type="mainOkved.infoType">{{ okvedTypeLabel(mainOkved.infoType) }}</span>
      </div>

      <div v-if="additional.length" class="pac__extra">
        <h3 class="pac__subtitle">Дополнительные виды деятельности — {{ additional.length }}</h3>
        <p v-if="typeCounts" class="pac__types" data-okved-types>{{ typeCounts }}</p>
        <ul class="pac__list" data-okved-additional>
          <li v-for="(item,index) in additional" :key="item.code + ':' + item.infoType + ':' + index" class="pac__item">
            <span class="pac__code pac__code--sm">{{ item.code || '—' }}</span>
            <span v-if="okvedTypeLabel(item.infoType)" class="pac__type" :data-okved-type="item.infoType">{{ okvedTypeLabel(item.infoType) }}</span>
            <span class="pac__item-name">{{ item.name || 'Наименование не указано' }}
              <span v-if="item.version || item.date" class="block text-sm text-slate-600">{{ [item.version && `Версия ${item.version}`, item.date].filter(Boolean).join(' · ') }}</span>
            </span>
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
  gap: 16px;
  min-width: 0;
  padding: 14px 15px 16px;
  border: 0;
  border-radius: 0;
  background: #fff;
  box-shadow: none;
}
.pac:focus { outline: none; }
.pac:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 2px; }
.pac__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 10px;
  padding-bottom: 10px;
  border-bottom: 1px solid #ececec;
}
.pac__title {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  color: #0c0e31;
  font-family: var(--font-sans);
  font-size: 20px;
  font-weight: 500;
  line-height: 24px;
}
.pac__icon { width: 18px; height: 18px; flex: none; color: #346df1; }
.pac__main {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  padding: 12px 14px;
  border: 1px solid #ececec;
  border-left: 3px solid #346df1;
  border-radius: 0;
  background: #fafafa;
}
.pac__badge {
  padding: 2px 7px;
  border-radius: 2px;
  background: #346df1;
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
  gap: 8px;
  margin: 0 0 12px;
  color: #0c0e31;
  font-family: var(--font-sans);
  font-size: 16px;
  font-weight: 500;
  line-height: 22px;
}
.pac__subtitle::before { content: ""; width: 3px; height: 14px; border-radius: 0; background: #346df1; }
.pac__list { display: flex; flex-direction: column; margin: 0; padding: 0; list-style: none; border-top: 1px solid #ececec; }
.pac__item { display: flex; align-items: baseline; gap: 12px; padding: 9px 0; border-bottom: 1px solid #ececec; font-size: 14px; line-height: 19px; }
.pac__item:last-child { border-bottom: 0; }
.pac__item-name { color: var(--text); overflow-wrap: anywhere; }
.pac__type {
  display: inline-flex;
  align-items: center;
  padding: 1px 6px;
  border: 1px solid #c9dbff;
  border-radius: 3px;
  background: #eef3ff;
  color: #2452b8;
  font-size: 11px;
  font-weight: 500;
  line-height: 16px;
  white-space: nowrap;
}
.pac__types { margin: -6px 0 10px; color: var(--text-mute); font-size: 12px; line-height: 16px; }
.pac__note { margin: 0; color: var(--text-soft); font-size: 13px; }
@media (max-width: 640px) {
  .pac { padding: 12px; gap: 14px; }
  .pac__title { font-size: 18px; line-height: 24px; }
}
</style>
