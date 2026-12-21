<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  type PartySection,
  formatDateRu,
  formatNumberRu,
  formatRubString,
  paginate,
} from '~/utils/party-report'
import type { SectionExportColumn } from '~/utils/section-export'

const props = defineProps<{ section: PartySection }>()

const data = computed<Record<string, any>>(() => props.section.data || {})
const items = computed<Array<Record<string, any>>>(() =>
  Array.isArray(data.value.items) ? data.value.items : [],
)
const page = ref(1)
const PAGE_SIZE = 5
const paged = computed(() => paginate(items.value, page.value, PAGE_SIZE))

const exportColumns: SectionExportColumn[] = [
  { label: 'Номер производства', get: item => item.number || 'Нет номера' },
  { label: 'Сумма', get: item => formatRubString(item.amount) },
  { label: 'Дата', get: item => formatDateRu(item.date) },
  { label: 'Предмет', get: item => item.subject || 'Нет данных' },
]
const exportRows = computed(() => items.value)
</script>

<template>
  <div class="pfs2">
    <dl class="b4-summary-grid">
      <div class="b4-summary-card">
        <dt>Производств</dt>
        <dd>{{ formatNumberRu(Number(data.total ?? items.length)) }}</dd>
      </div>
      <div class="b4-summary-card">
        <dt>Сумма</dt>
        <dd><AmountValue :value="data.amount ?? null" currency="RUB" empty-label="Нет данных" /></dd>
      </div>
    </dl>

    <template v-if="items.length">
      <SectionExportButton
        section-id="fssp"
        title="Исполнительные производства"
        :columns="exportColumns"
        :rows="exportRows"
      />
      <div class="b4-table-wrap" tabindex="0">
        <table class="b4-table">
          <caption class="visually-hidden">Исполнительные производства ФССП</caption>
          <thead>
            <tr>
              <th scope="col">Номер производства</th>
              <th scope="col">Сумма</th>
              <th scope="col">Дата</th>
              <th scope="col">Предмет</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(item, idx) in paged" :key="`${item.number || idx}-${idx}`">
              <td>
                <a
                  v-if="item.url"
                  :href="item.url"
                  target="_blank"
                  rel="noopener noreferrer"
                >{{ item.number || 'Производство' }}<span class="visually-hidden"> — открыть на сайте ФССП</span></a>
                <strong v-else>{{ item.number || 'Нет номера' }}</strong>
              </td>
              <td><AmountValue :value="item.amount ?? null" currency="RUB" empty-label="Нет данных" /></td>
              <td>{{ formatDateRu(item.date) }}</td>
              <td>{{ item.subject || 'Нет данных' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <PartyPager
        v-model:page="page"
        :page-size="PAGE_SIZE"
        :total="items.length"
        label="Пагинация исполнительных производств"
      />
    </template>
    <PartyNoDataNote v-else text="Исполнительных производств не найдено" reason="В базе ФССП производства в отношении компании не найдены" />
  </div>
</template>

<style scoped>
.pfs2 { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
</style>
