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

const data = computed<Record<string, any>>(() => props.section.data || {})

const ROWS: Array<{ key: string; label: string; dictionary?: string }> = [
  { key: 'okpo', label: 'ОКПО' },
  { key: 'okato', label: 'ОКАТО' },
  { key: 'oktmo', label: 'ОКТМО' },
  { key: 'okfs', label: 'ОКФС', dictionary: 'okfs' },
  { key: 'okogu', label: 'ОКОГУ' },
  { key: 'okopf', label: 'ОКОПФ', dictionary: 'okopf' },
]

const rows = computed(() => ROWS
  .filter(row => data.value[row.key] !== null && data.value[row.key] !== undefined && data.value[row.key] !== '')
  .map((row) => {
    const code = String(data.value[row.key])
    if (row.dictionary) {
      const label = codeWithLabel(props.dictionaries, row.dictionary, code)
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
      Коды ОКФС и ОКОПФ декодированы по справочникам; остальные коды — идентификаторы статистического учёта.
    </p>
  </div>
</template>

<style scoped>
.prs2 {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}

.prs2__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 0 20px;
  margin: 0;
  border-top: 1px solid var(--line);
  border-bottom: 1px solid var(--line);
}

.prs2__row {
  min-width: 0;
  padding: 7px 0;
  border-bottom: 1px solid var(--line);
}

.prs2__row dt {
  color: var(--text-mute);
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
}

.prs2__row dd {
  margin: 2px 0 0;
  color: var(--text);
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
  line-height: 1.4;
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;
}

.prs2__name {
  color: var(--text);
}

.prs2__note {
  margin: 0;
  color: var(--text-mute);
  font-size: var(--text-xs);
  line-height: 1.5;
}
</style>
