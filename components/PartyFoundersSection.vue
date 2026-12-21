<script setup lang="ts">
import { computed } from 'vue'
import {
  type PartyCheck,
  type PartySection,
  formatDateRu,
  getPublicFields,
  getMaskedFields,
  getSection,
  pickMaskedFields,
  normalizeDisplayName,
  sectionState,
  stateBadgeLabel,
  stateTone,
} from '~/utils/party-report'

const props = defineProps<{
  report: PartyCheck
}>()

const section = computed<PartySection | null>(() => getSection(props.report, 'egrul'))
const foundersSection = computed<PartySection | null>(() => getSection(props.report, 'founders'))
const lockedFoundersSection = computed<PartySection | null>(() =>
  foundersSection.value?.locked ? foundersSection.value : null,
)
const state = computed(() => sectionState('egrul', section.value))
const foundersState = computed(() => sectionState('founders', lockedFoundersSection.value))
const displayState = computed(() => (lockedFoundersSection.value ? foundersState.value : state.value))
const maskedFields = computed(() =>
  lockedFoundersSection.value
    ? getMaskedFields(lockedFoundersSection.value)
    : pickMaskedFields(section.value, ['founders', 'founder', 'manager', 'manager_position', 'manager_history', 'owners']),
)
const publicFields = computed(() => {
  const all = lockedFoundersSection.value
    ? getPublicFields(lockedFoundersSection.value)
    : getPublicFields(section.value)
  // На вкладке «Учредители» из публичных полей ЕГРЮЛ показываем только профильные.
  const hasOpenPeople = linkPeople.value.managers.length > 0 || linkPeople.value.founders.length > 0
  const relevant = all.filter(field => {
    const hay = `${field.key} ${field.label}`
    if (!/manager|founder|director|participant|owner|share|учред|руковод|капитал/i.test(hay)) return false
    if (hasOpenPeople && /manager|руковод/i.test(hay)) return false
    return true
  })
  return relevant.length ? relevant : all
})
const activeLockedSection = computed(() => lockedFoundersSection.value || section.value)
const egrul = computed<Record<string, any>>(() => section.value?.data || {})
const relations = computed<Record<string, any>>(() => getSection(props.report, 'relations')?.data || {})

/** Открытый граф `links` (free, ЕГРЮЛ): руководитель/учредители доступны без PRO. */
const linksData = computed<Record<string, any>>(() => getSection(props.report, 'links')?.data || getSection(props.report, 'graph')?.data || {})

const linkPeople = computed(() => {
  const nodes = Array.isArray(linksData.value.nodes) ? linksData.value.nodes : []
  const edges = Array.isArray(linksData.value.edges) ? linksData.value.edges : []
  const byId = new Map<string, Record<string, any>>()
  for (const node of nodes) {
    if (node && node.id) byId.set(String(node.id), node)
  }
  const founders: Array<{ name: string; inn: string; share: string; amount: string }> = []
  const managers: Array<{ name: string; inn: string; position: string; since: string }> = []
  for (const edge of edges) {
    const type = String(edge.type || edge.edgeType || '').toUpperCase()
    if (!type.includes('FOUNDER') && !type.includes('MANAGER')) continue
    const evidence = (edge.evidence && typeof edge.evidence === 'object') ? edge.evidence : {}
    const companyInn = String(evidence.companyInn || '')
    if (companyInn && companyInn !== String(props.report.inn || '')) continue
    const fromId = String(edge.from ?? edge.fromKey ?? '')
    const toId = String(edge.to ?? edge.toKey ?? '')
    const person = byId.get(fromId) || byId.get(toId) || {}
    const name = normalizeDisplayName(String(person.name || person.shortName || evidence.name || ''))
    if (!name) continue
    const inn = String(person.innfl || person.inn || evidence.innfl || '—')
    if (type.includes('FOUNDER')) {
      const shareRaw = evidence.share ?? evidence.sharePercent ?? evidence.share_percent
      const amountRaw = evidence.shareAmount ?? evidence.share_amount
      const share = shareRaw !== undefined && shareRaw !== null && String(shareRaw) !== ''
        ? `${String(shareRaw).replace('.', ',')}%`
        : '—'
      const amount = amountRaw !== undefined && amountRaw !== null && String(amountRaw) !== '' && Number.isFinite(Number(amountRaw))
        ? `${new Intl.NumberFormat('ru-RU').format(Number(amountRaw))} ₽`
        : '—'
      if (!founders.some(f => f.name === name)) founders.push({ name, inn, share, amount })
    } else {
      if (!managers.some(m => m.name === name)) {
        managers.push({
          name,
          inn,
          position: String(evidence.role || evidence.roleType || 'Руководитель'),
          since: String(edge.validFrom || evidence.date || ''),
        })
      }
    }
  }
  return { founders, managers }
})

const manager = computed<Record<string, any> | null>(() => {
  const m = egrul.value.managers?.[0] || egrul.value.manager
  if (m && typeof m === 'object' && (m.name || m.fio)) return m
  const fromLink = linkPeople.value.managers[0]
  if (fromLink) return { name: fromLink.name, inn: fromLink.inn, position: fromLink.position, since: fromLink.since }
  return null
})

const founders = computed<Array<{ name: string; inn: string; share: string; amount: string }>>(() => {
  const raw = Array.isArray(egrul.value.founders) ? egrul.value.founders : []
  const fromEgrul = raw.map((f: any) => ({
    name: normalizeDisplayName(f.name || f.fio || f.short_name || 'Учредитель'),
    inn: String(f.inn || f.innfl || '—'),
    share: f.share_percent !== undefined && f.share_percent !== null
      ? `${f.share_percent}%`
      : (f.share !== undefined && f.share !== null ? `${f.share}%` : '—'),
    amount: f.share_amount !== undefined && f.share_amount !== null
      ? `${new Intl.NumberFormat('ru-RU').format(Number(f.share_amount))} ₽`
      : (f.shareAmount !== undefined && f.shareAmount !== null
        ? `${new Intl.NumberFormat('ru-RU').format(Number(f.shareAmount))} ₽`
        : '—'),
  }))
  if (fromEgrul.length) return fromEgrul
  if (linkPeople.value.founders.length) return linkPeople.value.founders

  const relItems = Array.isArray(relations.value.items) ? relations.value.items : []
  return relItems
    .filter((item: any) => /учред|founder|owner|participant/i.test(`${item.kind || ''} ${item.role || ''} ${item.basis || ''} ${item.relation_type || ''}`))
    .map((item: any) => ({
      name: normalizeDisplayName(item.name || item.person || item.company || 'Учредитель'),
      inn: String(item.inn || item.innfl || '—'),
      share: item.share_percent !== undefined && item.share_percent !== null ? `${item.share_percent}%` : '—',
      amount: '—',
    }))
})

const otherManagers = computed(() => Array.isArray(egrul.value.managers)
  ? egrul.value.managers.slice(1) : linkPeople.value.managers.filter(m => !egrul.value.manager && m.name !== manager.value?.name))
const managersCount = computed(() => {
  if (Array.isArray(egrul.value.managers) && egrul.value.managers.length) {
    return egrul.value.managers.filter(Boolean).length
  }
  return manager.value ? 1 : 0
})
const foundersCount = computed(() => founders.value.length)
const managerHistory = computed<Array<Record<string, any>>>(() => {
  const list = Array.isArray(egrul.value.manager_history) ? egrul.value.manager_history : []
  return list.map((item: any) => ({
    date: formatDateRu(item.date_from || item.date),
    name: normalizeDisplayName(item.name),
    position: item.position || 'Руководитель',
  }))
})
</script>

<template>
  <section id="founders-section" class="pfo" tabindex="-1" aria-labelledby="pfo-title">
    <header class="pfo__head">
      <h2 id="pfo-title" class="pfo__title">
        <UIcon name="i-lucide-users" class="pfo__icon" aria-hidden="true" />
        Учредители и руководители
      </h2>
      <StatusBadge :label="stateBadgeLabel(displayState)" :tone="stateTone(displayState)" />
    </header>

    <div v-if="displayState !== 'pro'" class="pfo__counts" data-testid="founders-counts">
      <span data-people="founders" :data-founders-count="foundersCount">
        Учредители: {{ foundersCount ? foundersCount : 'не раскрыты' }}
      </span>
      <span data-people="managers" :data-managers-count="managersCount">
        Руководители: {{ managersCount }}
      </span>
    </div>

    <ul v-if="otherManagers.length" class="space-y-2">
      <li v-for="(person,i) in otherManagers" :key="i">{{ person.position || 'Руководитель' }}: {{ normalizeDisplayName(person.name || person.fio) }} <span v-if="person.inn">· ИНН {{ person.inn }}</span></li>
    </ul>
    <template v-if="displayState === 'pro'">
      <div v-if="manager || founders.length" class="pfo__block pfo__block--open">
        <h3 class="pfo__subtitle">Открытые данные ЕГРЮЛ</h3>
        <dl v-if="manager" class="pfo__kv">
          <div class="pfo__kv-row">
            <dt>Руководитель</dt>
            <dd>
              {{ manager.position || manager.role || 'Руководитель' }}:
              {{ normalizeDisplayName(manager.name || manager.fio) }}
              <template v-if="manager.inn || manager.innfl"> · ИНН {{ manager.inn || manager.innfl }}</template>
              <template v-if="manager.since || manager.date"> · с {{ formatDateRu(manager.since || manager.date) }}</template>
            </dd>
          </div>
        </dl>
        <div v-if="founders.length" class="b4-table-wrap" tabindex="0">
          <table class="b4-table">
            <caption class="visually-hidden">Учредители компании с долями (открытые данные)</caption>
            <thead>
              <tr>
                <th scope="col">Учредитель</th>
                <th scope="col">ИНН</th>
                <th scope="col">Доля, %</th>
                <th scope="col">Доля в капитале</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(f, idx) in founders" :key="`${f.name}-${idx}`">
                <td><strong>{{ f.name }}</strong></td>
                <td class="pfo__mono">{{ f.inn }}</td>
                <td class="pfo__mono">{{ f.share }}</td>
                <td class="pfo__mono">{{ f.amount }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
      <PartyMaskedFields
        v-if="maskedFields.length || publicFields.length"
        :fields="maskedFields"
        :public-fields="publicFields"
        section-title="Учредители и руководитель"
        :preview="activeLockedSection?.preview"
      />
      <PartyPaywallCard
        v-else
        title="Учредители и руководитель"
        :preview="activeLockedSection?.preview || 'Раздел доступен в тарифе PRO.'"
        upgrade-url="/pricing"
        variant="table"
        compact
      />
    </template>

    <template v-else-if="displayState === 'unavailable'">
      <PartyNoDataNote text="Источник недоступен" :reason="activeLockedSection?.error || section?.error || 'повторите проверку позже'" />
    </template>

    <template v-else>
      <div class="pfo__block">
        <h3 class="pfo__subtitle">Руководитель<span v-if="managersCount"> · {{ managersCount }}</span></h3>
        <dl v-if="manager" class="pfo__kv">
          <div class="pfo__kv-row">
            <dt>ФИО</dt>
            <dd>{{ normalizeDisplayName(manager.name || manager.fio) }}</dd>
          </div>
          <div class="pfo__kv-row">
            <dt>Должность</dt>
            <dd>{{ manager.position || manager.role || 'Руководитель' }}</dd>
          </div>
          <div v-if="manager.inn || manager.innfl" class="pfo__kv-row">
            <dt>ИНН</dt>
            <dd>{{ manager.inn || manager.innfl }}</dd>
          </div>
          <div v-if="manager.since || manager.date" class="pfo__kv-row">
            <dt>С даты</dt>
            <dd>{{ formatDateRu(manager.since || manager.date) }}</dd>
          </div>
        </dl>
        <PartyNoDataNote
          v-else
          text="Нет данных о руководителе"
          :reason="state === 'no-data' ? 'Источник ЕГРЮЛ не содержит сведений' : 'Руководитель в выписке не указан'"
        />
      </div>

      <div class="pfo__block">
        <h3 class="pfo__subtitle">Учредители<span v-if="foundersCount"> · {{ foundersCount }}</span></h3>
        <p v-if="!foundersCount" class="pfo__note" data-founders-empty>
          Сведения об учредителях в выписке не раскрыты. Отсутствие записи в ЕГРЮЛ не означает отсутствие акционеров или бенефициаров.
        </p>
        <div v-if="founders.length" class="b4-table-wrap" tabindex="0">
          <table class="b4-table">
            <caption class="visually-hidden">Учредители компании с долями</caption>
            <thead>
              <tr>
                <th scope="col">Учредитель</th>
                <th scope="col">ИНН</th>
                <th scope="col">Доля, %</th>
                <th scope="col">Доля в капитале</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(f, idx) in founders" :key="`${f.name}-${idx}`">
                <td><strong>{{ f.name }}</strong></td>
                <td class="pfo__mono">{{ f.inn }}</td>
                <td class="pfo__mono">{{ f.share }}</td>
                <td class="pfo__mono">{{ f.amount }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <PartyNoDataNote
          v-else
          text="Сведения об учредителях не раскрыты"
          :reason="state === 'no-data' ? 'Источник ЕГРЮЛ не содержит сведений' : 'В выписке ЕГРЮЛ состав учредителей не указан'"
        />
      </div>

      <div v-if="managerHistory.length" class="pfo__block">
        <h3 class="pfo__subtitle">История руководителей</h3>
        <ul class="pfo__history">
          <li v-for="(item, idx) in managerHistory" :key="idx">
            <span class="pfo__date">{{ item.date }}</span> — {{ item.position }}: {{ item.name }}
          </li>
        </ul>
      </div>
    </template>
  </section>
</template>

<style scoped>
.pfo {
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
.pfo:focus { outline: none; }
.pfo:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 2px; }
.pfo__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 10px;
  padding-bottom: 10px;
  border-bottom: 1px solid #ececec;
}
.pfo__title {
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
.pfo__icon { width: 18px; height: 18px; flex: none; color: #346df1; }
.pfo__block { min-width: 0; }
.pfo__counts {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 16px;
  color: #35383b;
  font-size: 13px;
  line-height: 18px;
}
.pfo__note { margin: 0 0 10px; color: var(--text-soft); font-size: 13px; line-height: 1.5; }
.pfo__block--open { display: flex; flex-direction: column; gap: 10px; }
.pfo__subtitle {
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
.pfo__subtitle::before { content: ""; width: 3px; height: 14px; border-radius: 0; background: #346df1; }
.pfo__kv {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 0 24px;
  margin: 0;
  border-top: 1px solid #ececec;
}
.pfo__kv-row { min-width: 0; padding: 9px 0; border-bottom: 1px solid #ececec; }
.pfo__kv-row dt { color: #77767a; font-family: var(--font-sans); font-size: 12px; line-height: 16px; }
.pfo__kv-row dd { margin: 2px 0 0; color: #35383b; font-size: 14px; font-weight: 400; line-height: 19px; overflow-wrap: anywhere; }
.pfo__mono { font-family: var(--font-mono); font-size: 12px; font-variant-numeric: tabular-nums; }
.pfo__history { display: flex; flex-direction: column; gap: 4px; margin: 0; padding: 0; list-style: none; color: var(--text-soft); font-size: 13px; line-height: 1.5; }
.pfo__date { color: var(--text-mute); font-family: var(--font-mono); font-size: 11px; }
@media (max-width: 640px) {
  .pfo { padding: 12px; gap: 14px; }
  .pfo__title { font-size: 18px; line-height: 24px; }
}
</style>
