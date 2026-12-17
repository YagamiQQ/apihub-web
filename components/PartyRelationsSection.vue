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

function graphItemsFor(value: Record<string, any>): Array<Record<string, any>> {
  if (Array.isArray(value.items)) return value.items
  const rawNodes = Array.isArray(value.nodes) ? value.nodes : []
  const rawEdges = Array.isArray(value.edges) ? value.edges : []
  if (!rawEdges.length) return []
  const byId = new Map<string, Record<string, any>>()
  for (const node of rawNodes) {
    if (node && typeof node === 'object' && node.id) byId.set(String(node.id), node)
  }
  const result: Array<Record<string, any>> = []
  for (const edge of rawEdges) {
    if (!edge || typeof edge !== 'object') continue
    const from = byId.get(String(edge.from || ''))
    const to = byId.get(String(edge.to || ''))
    const fromCompany = from?.type === 'company' || String(edge.from || '').startsWith('company:')
    const toCompany = to?.type === 'company' || String(edge.to || '').startsWith('company:')
    const related = fromCompany ? to : (toCompany ? from : (to || from))
    if (!related) continue
    if (related.type === 'company' && String(edge.type || '').toUpperCase() !== 'SAME_ADDRESS') continue
    const type = String(edge.type || '').toUpperCase()
    const evidence = (edge.evidence && typeof edge.evidence === 'object') ? edge.evidence : {}
    let kind = 'Связь'
    let role = ''
    if (type.includes('FOUNDER')) {
      kind = 'Учредитель'
      const pct = evidence.sharePercent ?? evidence.share_percent ?? evidence.share
      const amount = evidence.shareAmount ?? evidence.share_amount
      role = pct !== undefined && pct !== null && String(pct) !== '' ? `Доля ${pct}%` : (amount ? `Вклад ${amount}` : '')
    } else if (type.includes('MANAGER')) {
      kind = 'Руководитель'
      role = String(evidence.role || '')
    } else if (type.includes('ADDRESS')) {
      kind = 'Адрес'
      role = 'Юридический адрес'
    } else if (type.includes('PREDECESSOR')) {
      kind = 'Правопредшественник'
    } else if (type.includes('SUCCESSOR')) {
      kind = 'Правопреемник'
    } else if (type.includes('BRANCH')) {
      kind = 'Филиал'
    }
    const name = related.name || related.shortName || related.address || related.id || 'Нет данных'
    const inn = related.innfl || related.inn || ''
    const sharePercent = evidence.sharePercent ?? evidence.share_percent
    result.push({
      name,
      inn,
      kind,
      role: role || String(evidence.roleType || ''),
      share_percent: sharePercent !== undefined && sharePercent !== null && String(sharePercent) !== '' ? Number(sharePercent) : null,
      date: edge.validFrom || evidence.date || '',
      date_from: edge.validFrom || evidence.date || '',
    })
  }
  return result
}

const items = computed<Array<Record<string, any>>>(() => graphItemsFor(data.value))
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
