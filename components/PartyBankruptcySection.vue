<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  type PartySection,
  formatDateRu,
  formatNumberRu,
  paginate,
} from '~/utils/party-report'
import type { SectionExportColumn } from '~/utils/section-export'

const props = defineProps<{ section: PartySection }>()

const data = computed<Record<string, any>>(() => props.section.data || {})
const messages = computed<Array<Record<string, any>>>(() =>
  Array.isArray(data.value.messages) ? data.value.messages : [],
)
const hasBankruptcy = computed(() => data.value.has_bankruptcy === true)

const kind = ref('all')
const kinds = computed(() => {
  const set = new Set<string>()
  for (const m of messages.value) {
    const k = m.type || m.kind || m.event
    if (k) set.add(String(k))
  }
  return Array.from(set)
})
const filtered = computed(() => {
  if (kind.value === 'all') return messages.value
  return messages.value.filter(m => String(m.type || m.kind || m.event || '') === kind.value)
})
const page = ref(1)
const PAGE_SIZE = 5
const paged = computed(() => paginate(filtered.value, page.value, PAGE_SIZE))
watch(kind, () => { page.value = 1 })

const exportColumns: SectionExportColumn[] = [
  { label: 'Дата', get: item => formatDateRu(item.date) },
  { label: 'Тип', get: item => item.type || item.kind || item.event || 'Сообщение' },
  { label: 'Суд', get: item => item.court || '—' },
  { label: 'Описание', get: item => item.description || item.message || item.subject || '—' },
]
const exportRows = computed(() => filtered.value)
</script>

<template>
  <div class="pbs">
    <dl class="b4-summary-grid">
      <div class="b4-summary-card">
        <dt>Статус банкротства</dt>
        <dd>{{ hasBankruptcy ? 'Есть сообщения о банкротстве' : 'Сообщений нет' }}</dd>
      </div>
      <div class="b4-summary-card">
        <dt>Сообщений Федресурса</dt>
        <dd>{{ formatNumberRu(messages.length) }}</dd>
      </div>
    </dl>

    <template v-if="messages.length">
      <div v-if="kinds.length > 1" class="b4-filters">
        <label class="b4-filter">
          <span class="b4-filter__label">Тип сообщения</span>
          <select v-model="kind" class="b4-select">
            <option value="all">Все типы</option>
            <option v-for="k in kinds" :key="k" :value="k">{{ k }}</option>
          </select>
        </label>
      </div>

      <SectionExportButton
        section-id="bankruptcy"
        title="Банкротство"
        :columns="exportColumns"
        :rows="exportRows"
      />
      <div class="b4-table-wrap" tabindex="0">
        <table class="b4-table">
          <caption class="visually-hidden">Сообщения о банкротстве из Федресурса</caption>
          <thead>
            <tr>
              <th scope="col">Дата</th>
              <th scope="col">Тип</th>
              <th scope="col">Суд</th>
              <th scope="col">Описание</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(item, idx) in paged" :key="`${item.date || idx}-${idx}`">
              <td>{{ formatDateRu(item.date) }}</td>
              <td>{{ item.type || item.kind || item.event || 'Сообщение' }}</td>
              <td>{{ item.court || '—' }}</td>
              <td>{{ item.description || item.message || item.subject || '—' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <PartyPager
        v-model:page="page"
        :page-size="PAGE_SIZE"
        :total="filtered.length"
        label="Пагинация сообщений о банкротстве"
      />
    </template>
    <PartyNoDataNote
      v-else
      :text="hasBankruptcy ? 'Есть статус банкротства' : 'Сообщений о банкротстве не найдено'"
      :reason="hasBankruptcy
        ? 'Сообщения Федресурса не переданы в ответе источника'
        : 'В Федресурсе сообщения о банкротстве компании отсутствуют'"
    />
  </div>
</template>

<style scoped>
.pbs { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
</style>
