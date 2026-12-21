<script setup lang="ts">
import { computed } from 'vue'
import { type PartySection, formatDateRu } from '~/utils/party-report'

const props = defineProps<{ section: PartySection }>()

const data = computed<Record<string, any>>(() => props.section.data || {})
const records = computed<Array<Record<string, any>>>(() => {
  const d = data.value
  const raw = d.items ?? d.records ?? d.measures ?? d.support ?? d.entries
  if (!Array.isArray(raw)) return []
  return raw
    .map((item: any) => {
      if (typeof item === 'string') return { title: item }
      if (!item || typeof item !== 'object') return null
      return {
        title: String(item.title || item.name || item.measure || item.support_type || item.kind || item.type || 'Мера поддержки'),
        authority: String(item.authority || item.organ || item.agency || item.operator || ''),
        status: String(item.status || item.state || ''),
        date: String(item.date || item.included_date || item.start_date || ''),
        amount: item.amount ?? item.sum ?? item.size ?? null,
      }
    })
    .filter((item): item is Record<string, any> => Boolean(item))
})
</script>

<template>
  <div class="pssp" data-testid="msp-support-section">
    <template v-if="records.length">
      <p class="pssp__found" role="status">Записей о поддержке МСП: {{ records.length }}</p>
      <ul class="pssp__list">
        <li v-for="(item, idx) in records" :key="`${item.title}-${idx}`" class="pssp__item">
          <span class="pssp__title">{{ item.title }}</span>
          <span class="pssp__meta">
            {{ [item.authority, item.status, item.date ? formatDateRu(item.date) : '', item.amount !== null ? String(item.amount) : ''].filter(Boolean).join(' · ') }}
          </span>
        </li>
      </ul>
    </template>
    <PartyNoDataNote
      v-else
      text="Записи о поддержке МСП не найдены"
      reason="Источник проверен, сведения о мерах поддержки отсутствуют"
    />
  </div>
</template>

<style scoped>
.pssp { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.pssp__found { margin: 0; color: var(--text-mute); font-size: 12px; }
.pssp__list { display: flex; flex-direction: column; gap: 6px; margin: 0; padding: 0; list-style: none; }
.pssp__item { display: flex; flex-direction: column; gap: 2px; padding: 8px 0; border-bottom: 1px solid #ececec; min-width: 0; }
.pssp__item:last-child { border-bottom: 0; }
.pssp__title { color: #35383b; font-size: 14px; line-height: 19px; overflow-wrap: anywhere; }
.pssp__meta { color: #66656a; font-size: 12px; line-height: 17px; overflow-wrap: anywhere; }
</style>
