<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  type PartyCheck,
  type PartySection,
  formatDateRu,
  formatNumberRu,
  paginate,
} from '~/utils/party-report'

const props = defineProps<{ section: PartySection; report?: PartyCheck }>()

const data = computed<Record<string, any>>(() => props.section.data || {})
const items = computed<Array<Record<string, any>>>(() =>
  Array.isArray(data.value.items) ? data.value.items : [],
)
const total = computed(() => typeof data.value.total === 'number' ? data.value.total : items.value.length)

function kindOf(item: Record<string, any>): string {
  return String(item.kind || item.basis || item.relation_type || item.type || 'Связь')
}
function nameOf(item: Record<string, any>): string {
  return String(item.name || item.person || item.company || item.organization || 'Нет данных')
}
function roleOf(item: Record<string, any>): string {
  return String(item.role || item.position || '—')
}

const kind = ref('all')
const page = ref(1)
const PAGE_SIZE = 5
watch(kind, () => { page.value = 1 })

const kinds = computed(() => Array.from(new Set(items.value.map(kindOf))))
const filtered = computed(() => kind.value === 'all'
  ? items.value
  : items.value.filter(item => kindOf(item) === kind.value))
const paged = computed(() => paginate(filtered.value, page.value, PAGE_SIZE))

const companyName = computed(() =>
  props.report?.identity?.name?.short_with_opf
  || props.report?.identity?.name?.full_with_opf
  || props.report?.inn
  || 'Компания',
)
</script>

<template>
  <div class="prl">
    <dl class="b4-summary-grid">
      <div class="b4-summary-card">
        <dt>Связей всего</dt>
        <dd>{{ formatNumberRu(total) }}</dd>
      </div>
      <div class="b4-summary-card">
        <dt>Показано записей</dt>
        <dd>{{ formatNumberRu(items.length) }}</dd>
      </div>
    </dl>

    <PartyRelationsGraph
      v-if="filtered.length"
      :company-name="companyName"
      :inn="props.report?.inn || ''"
      :items="filtered"
      title="Граф связей и аффилированных компаний"
    />

    <template v-if="items.length">
      <div v-if="kinds.length > 1" class="b4-filters">
        <label class="b4-filter">
          <span class="b4-filter__label">Основание связи</span>
          <select v-model="kind" class="b4-select">
            <option value="all">Все основания</option>
            <option v-for="k in kinds" :key="k" :value="k">{{ k }}</option>
          </select>
        </label>
      </div>

      <div v-if="paged.length" class="b4-table-wrap" tabindex="0">
        <table class="b4-table">
          <caption class="visually-hidden">Связанные лица и организации</caption>
          <thead>
            <tr>
              <th scope="col">Связанное лицо</th>
              <th scope="col">ИНН</th>
              <th scope="col">Основание</th>
              <th scope="col">Роль</th>
              <th scope="col">Доля</th>
              <th scope="col">Период</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(item, idx) in paged" :key="`${nameOf(item)}-${idx}`">
              <td>
                <a
                  v-if="item.url"
                  :href="item.url"
                  target="_blank"
                  rel="noopener noreferrer"
                >{{ nameOf(item) }}</a>
                <strong v-else>{{ nameOf(item) }}</strong>
              </td>
              <td>{{ item.inn || '—' }}</td>
              <td>{{ kindOf(item) }}</td>
              <td>{{ roleOf(item) }}</td>
              <td>
                <template v-if="item.share_percent !== undefined && item.share_percent !== null">{{ item.share_percent }}%</template>
                <template v-else>—</template>
              </td>
              <td>
                <template v-if="item.date_from || item.date_to">
                  {{ formatDateRu(item.date_from) }} — {{ item.date_to ? formatDateRu(item.date_to) : 'н.в.' }}
                </template>
                <template v-else>{{ formatDateRu(item.date) }}</template>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <PartyNoDataNote v-else text="Нет связей" reason="По выбранному основанию связи не найдены" />

      <PartyPager
        v-model:page="page"
        :page-size="PAGE_SIZE"
        :total="filtered.length"
        label="Пагинация связей"
      />
    </template>
    <PartyNoDataNote v-else text="Связей не найдено" reason="Данные о связанных лицах и организациях отсутствуют" />
  </div>
</template>

<style scoped>
.prl { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
</style>
