<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  type PartyCheck,
  type PartySection,
  formatDateRu,
  formatNumberRu,
  paginate,
} from '~/utils/party-report'

const props = defineProps<{ section: PartySection; report?: PartyCheck; compact?: boolean }>()

const router = useRouter()

const data = computed<Record<string, any>>(() => props.section.data || {})

function kindLabel(type: string): string {
  if (type.includes('FOUNDER')) return 'Учредитель'
  if (type.includes('MANAGER')) return 'Руководитель'
  if (type.includes('ADDRESS')) return 'Адрес'
  if (type.includes('PREDECESSOR')) return 'Правопредшественник'
  if (type.includes('SUCCESSOR')) return 'Правопреемник'
  if (type.includes('BRANCH')) return 'Филиал'
  return 'Связь'
}

function graphItemsFor(value: Record<string, any>): Array<Record<string, any>> {
  if (Array.isArray(value.items)) {
    return value.items.map((item: any) => ({
      ...item,
      entity_key: item.entity_key || item.entityKey || item.key || item.id || '',
      entity_type: item.entity_type || item.entityType || item.node_type || '',
      kind: item.kind || item.basis || item.relation_type || item.type || 'Связь',
    }))
  }
  const rawNodes = Array.isArray(value.nodes) ? value.nodes : []
  const rawEdges = Array.isArray(value.edges) ? value.edges : []
  if (!rawEdges.length) return []
  const byId = new Map<string, Record<string, any>>()
  for (const node of rawNodes) {
    if (!node || typeof node !== 'object') continue
    for (const id of [node.id, node.entityKey, node.entity_key]) if (id) byId.set(String(id), node)
  }
  const root = rawNodes.find(node => node && (
    (props.report?.inn && node.inn === props.report.inn) ||
    (props.report?.ogrn && node.ogrn === props.report.ogrn)))
  const result: Array<Record<string, any>> = []
  for (const edge of rawEdges) {
    if (!edge || typeof edge !== 'object') continue
    const fromId = String(edge.from ?? edge.fromKey ?? '')
    const toId = String(edge.to ?? edge.toKey ?? '')
    if (!fromId || !toId || fromId === toId) continue
    const from = byId.get(fromId)
    const to = byId.get(toId)
    const fromCompany = from?.type === 'company' || fromId.startsWith('company:')
    const toCompany = to?.type === 'company' || toId.startsWith('company:')
    if (from && from === to) continue
    if (root && from !== root && to !== root) continue
    const reverse = root ? to === root : !fromCompany && toCompany
    const related = reverse ? from : to
    const relatedId = reverse ? fromId : toId
    if (!related) continue
    const type = String(edge.edgeType || edge.type || edge.relation || '').toUpperCase()
    const evidence = (edge.evidence && typeof edge.evidence === 'object') ? edge.evidence : {}
    const kind = kindLabel(type)
    let role = ''
    if (type.includes('FOUNDER')) {
      role = String(evidence.role || '')
    } else if (type.includes('MANAGER')) {
      role = String(evidence.role || '')
    } else if (type.includes('ADDRESS')) {
      role = 'Юридический адрес'
    }
    const name = related.name || related.shortName || related.address || related.id || 'Нет данных'
    const inn = related.innfl || related.inn || ''
    const sharePercent = evidence.sharePercent ?? evidence.share_percent ?? evidence.share
    const dateFrom = edge.validFrom || edge.valid_from || evidence.date || ''
    result.push({
      name,
      inn,
      kind,
      role: role || String(evidence.roleType || ''),
      share_percent: sharePercent !== undefined && sharePercent !== null && String(sharePercent) !== '' && Number.isFinite(Number(sharePercent))
        ? Number(sharePercent)
        : null,
      date: dateFrom,
      date_from: dateFrom,
      date_to: edge.validTo || edge.valid_to || '',
      direction: reverse ? 'К компании' : 'От компании',
      ambiguous: Boolean(related.manualReview || related.manual_review || edge.manualReview || edge.manual_review),
      entity_key: related.entityKey || related.entity_key || related.id || relatedId || '',
      entity_type: related.type || related.entityType || (relatedId.startsWith('address:') ? 'address' : relatedId.startsWith('person:') ? 'person' : ''),
      address_normalized: evidence.normalized || '',
    })
  }
  return result
}

const items = computed<Array<Record<string, any>>>(() => graphItemsFor(data.value).map(item => ({
  ...item,
  clickable: isCompanyLink(item) || Boolean(entityKeyOf(item)) || /^https?:\/\//i.test(item.url || ''),
  url: /^https?:\/\//i.test(item.url || '') ? item.url : '',
})))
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
function entityKeyOf(item: Record<string, any>): string {
  return String(item.entity_key || item.entityKey || item.key || item.id || '')
}
function isCompanyItem(item: Record<string, any>): boolean {
  if (item.entity_type === 'company' || /^company:/i.test(entityKeyOf(item))) return true
  if (item.entity_type === 'person' || item.entity_type === 'address') return false
  const k = kindOf(item).toLowerCase()
  return k.includes('компан') || k.includes('дочер') || k.includes('правопреем') || k.includes('правопредшеств') || k.includes('филиал')
}
function isCompanyLink(item: Record<string, any>): boolean {
  return isCompanyItem(item) && /^\d{10}(?:\d{2})?$/.test(item.inn || '')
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

const selectedEntity = ref<{ key: string; name: string } | null>(null)

function openItem(item: Record<string, any>) {
  const entityKey = entityKeyOf(item)
  if (isCompanyLink(item)) {
    void router.push(`/party/${item.inn}`)
    return
  }
  if (entityKey) {
    selectedEntity.value = { key: entityKey, name: nameOf(item) }
    return
  }
  if (item.url) {
    window.open(String(item.url), '_blank', 'noopener,noreferrer')
  }
}

function closeDrawer() {
  selectedEntity.value = null
}
</script>

<template>
  <div class="prl" :class="{ 'prl--compact': props.compact }">
    <dl v-if="!props.compact" class="b4-summary-grid">
      <div class="b4-summary-card">
        <dt>Связей всего</dt>
        <dd>{{ formatNumberRu(total) }}</dd>
      </div>
      <div class="b4-summary-card">
        <dt>Показано записей</dt>
        <dd>{{ formatNumberRu(items.length) }}</dd>
      </div>
    </dl>

    <p v-if="data.truncated" role="status">Достигнут лимит источника. Показана часть связей.</p>
    <p v-if="data.depth">Глубина поиска: {{ data.depth }}. На схеме показаны прямые связи.</p>
    <p v-if="data.manual_review?.length || data.manualReview?.length || items.some(i => i.ambiguous || i.manual_review || i.manualReview)" role="status">
      Есть неоднозначные совпадения. Сверьте ИНН и другие реквизиты до принятия решения.
    </p>
    <LazyPartyRelationsGraph
      v-if="filtered.length"
      :company-name="companyName"
      :inn="props.report?.inn || ''"
      :items="filtered"
      title="Граф связей и аффилированных компаний"
      @select="openItem"
    />
    <p v-if="props.compact && filtered.length" class="prl__compact-note">
      Связей: {{ formatNumberRu(total) }}
    </p>

    <template v-if="items.length && !props.compact">
      <div v-if="kinds.length > 1" class="b4-filters">
        <label class="b4-filter">
          <span class="b4-filter__label">Основание связи</span>
          <select v-model="kind" class="b4-select" data-testid="relations-kind-filter">
            <option value="all">Все основания</option>
            <option v-for="k in kinds" :key="k" :value="k">{{ k }}</option>
          </select>
        </label>
      </div>

      <div v-if="paged.length" class="b4-table-wrap" tabindex="0">
        <table class="b4-table prl-table">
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
            <tr v-for="(item, idx) in paged" :key="`${entityKeyOf(item) || nameOf(item)}-${idx}`">
              <td>
                <NuxtLink
                  v-if="isCompanyLink(item)"
                  :to="`/party/${item.inn}`"
                  class="prl-link"
                  :data-entity-key="entityKeyOf(item) || undefined"
                >
                  {{ nameOf(item) }}
                </NuxtLink>
                <button
                  v-else-if="entityKeyOf(item)"
                  type="button"
                  class="prl-link prl-link--btn"
                  :data-entity-key="entityKeyOf(item)"
                  @click="openItem(item)"
                >
                  {{ nameOf(item) }}
                </button>
                <a
                  v-else-if="item.url"
                  :href="item.url"
                  target="_blank"
                  rel="noopener noreferrer"
                >{{ nameOf(item) }}</a>
                <strong v-else>{{ nameOf(item) }}</strong>
              </td>
              <td>{{ item.inn || '—' }}</td>
              <td>{{ kindOf(item) }}<small v-if="item.direction" class="block">{{ item.direction }}</small>
                <strong v-if="item.ambiguous || item.manual_review || item.manualReview" class="block">Требует сверки</strong>
              </td>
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
    <template v-else-if="!items.length">
      <p v-if="props.compact" class="prl__compact-note">Связей не найдено</p>
      <PartyNoDataNote v-else text="Связей не найдено" reason="Данные о связанных лицах и организациях отсутствуют" />
    </template>

    <PartyEntityDrawer
      :open="Boolean(selectedEntity)"
      :entity-key="selectedEntity?.key || ''"
      :entity-name="selectedEntity?.name || ''"
      @close="closeDrawer"
    />
  </div>
</template>

<style scoped>
.prl { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
.prl--compact { gap: 12px; }
.prl__compact-note { margin: 0; color: #35383b; font-size: 14px; line-height: 19px; font-weight: 300; }
.prl-link {
  display: inline-flex;
  align-items: center;
  min-height: 28px;
  padding: 0;
  border: 0;
  background: transparent;
  color: #2c63e6;
  font: inherit;
  font-weight: 500;
  text-align: left;
  text-decoration: none;
  cursor: pointer;
  overflow-wrap: anywhere;
}
.prl-link:hover { color: #2459d0; text-decoration: underline; text-underline-offset: 2px; }
.prl-link:focus-visible { outline: 2px solid var(--focus-ring, #346df1); outline-offset: 2px; border-radius: 2px; }
.prl-link--btn { font-weight: 500; }
@media (max-width: 640px) {
  .prl-table { min-width: 720px; }
}
@media (max-width: 640px) {
  .prl-link { min-height: 44px; }
}
</style>
