<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  type PartySection,
  formatDateRu,
  formatNumberRu,
  paginate,
} from '~/utils/party-report'
import type { SectionExportColumn } from '~/utils/section-export'

const props = defineProps<{ section: PartySection }>()

const data = computed<Record<string, any>>(() => props.section.data || {})
const records = computed<Array<Record<string, any>>>(() =>
  Array.isArray(data.value.records) ? data.value.records : [],
)
const inRnp = computed(() => data.value.in_rnp === true)
const page = ref(1)
const PAGE_SIZE = 5
const paged = computed(() => paginate(records.value, page.value, PAGE_SIZE))

const exportColumns: SectionExportColumn[] = [
  { label: 'Реестровый номер', get: item => item.reg_number || item.number || 'Нет номера' },
  { label: 'Дата', get: item => formatDateRu(item.date || item.included_date) },
  { label: 'Заказчик', get: item => item.customer || item.agency || 'Нет данных' },
  { label: 'Основание', get: item => item.reason || item.subject || item.description || 'Нет данных' },
]
const exportRows = computed(() => records.value)
</script>

<template>
  <div class="prp">
    <dl class="b4-summary-grid">
      <div class="b4-summary-card">
        <dt>Реестр недобросовестных поставщиков</dt>
        <dd>
          <StatusBadge
            :label="inRnp ? 'Организация в РНП' : 'В РНП не значится'"
            :tone="inRnp ? 'bad' : 'ok'"
          />
        </dd>
      </div>
      <div class="b4-summary-card">
        <dt>Записей в РНП</dt>
        <dd>{{ formatNumberRu(records.length) }}</dd>
      </div>
    </dl>

    <template v-if="records.length">
      <SectionExportButton
        section-id="rnp"
        title="РНП"
        :columns="exportColumns"
        :rows="exportRows"
      />
      <div class="b4-table-wrap" tabindex="0">
        <table class="b4-table">
          <caption class="visually-hidden">Реестровые записи РНП ФАС</caption>
          <thead>
            <tr>
              <th scope="col">Реестровый номер</th>
              <th scope="col">Дата</th>
              <th scope="col">Заказчик</th>
              <th scope="col">Основание</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(item, idx) in paged" :key="`${item.reg_number || item.number || idx}-${idx}`">
              <td>
                <a
                  v-if="item.url"
                  :href="item.url"
                  target="_blank"
                  rel="noopener noreferrer"
                >{{ item.reg_number || item.number || 'Запись РНП' }}<span class="visually-hidden"> — открыть в РНП ФАС</span></a>
                <strong v-else>{{ item.reg_number || item.number || 'Нет номера' }}</strong>
              </td>
              <td>{{ formatDateRu(item.date || item.included_date) }}</td>
              <td>{{ item.customer || item.agency || 'Нет данных' }}</td>
              <td>{{ item.reason || item.subject || item.description || 'Нет данных' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <PartyPager
        v-model:page="page"
        :page-size="PAGE_SIZE"
        :total="records.length"
        label="Пагинация записей РНП"
      />
    </template>
    <PartyNoDataNote
      v-else
      :text="inRnp ? 'Есть запись в РНП' : 'В РНП ФАС не значится'"
      :reason="inRnp
        ? 'Реестровые записи не переданы в ответе источника'
        : 'Записей о компании в реестре недобросовестных поставщиков нет'"
    />
  </div>
</template>

<style scoped>
.prp { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
</style>
