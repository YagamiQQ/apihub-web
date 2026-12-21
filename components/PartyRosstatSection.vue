<script setup lang="ts">
import { computed } from 'vue'
import {
  type PartyDictionaries,
  type PartySection,
  codeWithLabel,
} from '~/utils/party-report'

const props = defineProps<{
  section: PartySection
  dictionaries?: PartyDictionaries
}>()

const data = computed<Record<string, any>>(() => props.section.data?.resolved || props.section.data || {})

const ROWS: Array<{ key: string; label: string; dictionary?: string }> = [
  { key: 'okpo', label: 'ОКПО' },
  { key: 'okato', label: 'ОКАТО', dictionary: 'okato' },
  { key: 'oktmo', label: 'ОКТМО', dictionary: 'oktmo' },
  { key: 'okfs', label: 'ОКФС', dictionary: 'okfs' },
  { key: 'okogu', label: 'ОКОГУ', dictionary: 'okogu' },
  { key: 'okopf', label: 'ОКОПФ', dictionary: 'okopf' },
]

const rows = computed(() => ROWS
  .filter(row => data.value[row.key] !== null && data.value[row.key] !== undefined && data.value[row.key] !== '')
  .map((row) => {
    const code = String(data.value[row.key])
    if (row.dictionary) {
      const label = codeWithLabel(props.dictionaries, row.dictionary, code, data.value[`${row.key}Name`] || data.value[`${row.key}_name`])
      return { ...row, code, value: label, decoded: !label.startsWith('код ') }
    }
    return { ...row, code, value: code, decoded: false }
  }))
</script>

<template>
  <div class="prs2">
    <dl v-if="rows.length" class="prs2__grid">
      <div v-for="row in rows" :key="row.key" class="prs2__row" :data-code="row.key">
        <dt>{{ row.label }}</dt>
        <dd>
          <template v-if="row.dictionary">
            <span class="prs2__name">{{ row.value }}</span>
          </template>
          <template v-else>{{ row.value }}</template>
        </dd>
      </div>
    </dl>
    <PartyNoDataNote v-else text="Нет данных" reason="Коды статистики Росстата не переданы" />
    <p v-if="rows.length" class="prs2__note">
      ОКПО — идентификатор организации. Для остальных кодов показываем название, если оно есть в справочнике.
    </p>
  </div>
</template>

<style scoped>
.prs2 { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.prs2__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
  gap: 0 22px;
  margin: 0;
  border-top: 1px solid var(--line);
  border-bottom: 1px solid var(--line);
}
.prs2__row { min-width: 0; padding: 9px 0; border-bottom: 1px solid var(--line); }
.prs2__row dt { color: var(--text-mute); font-family: var(--font-mono); font-size: 10px; font-weight: 500; letter-spacing: 0.03em;  }
.prs2__row dd { margin: 3px 0 0; color: var(--text); font-size: var(--text-sm); font-weight: 500; line-height: 1.4; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
.prs2__name { color: var(--text); }
.prs2__note { margin: 0; color: var(--text-mute); font-size: 12px; line-height: 1.55; }
</style>
