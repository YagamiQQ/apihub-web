<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  type PartyCheck,
  type PartyDictionaries,
  type PartySection,
  formatDateRu,
  normalizeDisplayName,
} from '~/utils/party-report'
import {
  type EgrulCard,
  type EgrulHistoryItem,
  type EgrulOkvedItem,
  type EgrulRow,
  buildEgrulView,
} from '~/utils/egrul-view'
import { okvedTypeLabel } from '~/utils/okved'

const props = defineProps<{
  section: PartySection
  report: PartyCheck
  dictionaries?: PartyDictionaries
}>()

const data = computed<Record<string, any>>(() => props.section.data || {})
const isIndividual = computed(() => props.report.identity?.type === 'INDIVIDUAL')
const viewData = computed<Record<string, any>>(() => {
  const base = data.value
  if (!isIndividual.value) return base
  return {
    ...base,
    shortName: base.shortName || base.nameShort || base.name_short || props.report.identity?.name?.short_with_opf,
    fullName: base.fullName || base.nameFull || base.name_full || props.report.identity?.name?.full_with_opf,
    inn: base.inn || props.report.inn || props.report.identity?.inn,
    ogrn: base.ogrn || props.report.ogrn || props.report.identity?.ogrn,
  }
})
const view = computed(() => buildEgrulView(viewData.value, props.dictionaries, { individual: isIndividual.value }))

const managerText = computed(() => {
  if (isIndividual.value) return ''
  const manager = data.value.manager
  if (!manager?.name) return ''
  const parts = [manager.position || 'Руководитель', normalizeDisplayName(manager.name)]
  if (manager.since) parts.push(`с ${formatDateRu(manager.since)}`)
  return parts.join(' · ')
})

const currentNames = computed(() => new Set([
  normalizeDisplayName(props.report.identity?.name?.short_with_opf),
  normalizeDisplayName(props.report.identity?.name?.full_with_opf),
].filter(Boolean)))

const nameHistory = computed(() => {
  const list = Array.isArray(data.value.name_history) ? data.value.name_history : []
  return list
    .map((item: any) => ({
      date_from: item.date_from || item.date || '',
      name: normalizeDisplayName(item.name || item.name_full),
      name_full: normalizeDisplayName(item.name_full),
    }))
    .filter((item: any) => {
      if (!item.name && !item.name_full) return false
      if (list.length <= 1) return false
      return !currentNames.value.has(item.name) && !currentNames.value.has(item.name_full)
    })
})

const addressHistory = computed(() => {
  const list = Array.isArray(data.value.address_history) ? data.value.address_history : []
  return list
    .map((item: any) => ({
      date_from: item.date_from || item.date || '',
      address: item.address || item.value || '',
    }))
    .filter((item: any) => item.address && item.address !== data.value.address)
})

const managerHistory = computed(() => {
  if (isIndividual.value) return []
  const list = Array.isArray(data.value.manager_history) ? data.value.manager_history : []
  return list.map((item: any) => ({
    date_from: item.date_from || item.date || '',
    name: normalizeDisplayName(item.name),
    position: item.position || 'Руководитель',
  }))
})

const hasLegacyHistory = computed(() =>
  nameHistory.value.length > 0
  || addressHistory.value.length > 0
  || managerHistory.value.length > 0
  || !!managerText.value,
)

const conflicts = computed(() => {
  const identity = props.report.identity || {}
  const checks: Array<{ field: string; left: string; right: string }> = []
  const compare = (field: string, a: unknown, b: unknown) => {
    const left = a === null || a === undefined ? '' : normalizeDisplayName(String(a))
    const right = b === null || b === undefined ? '' : normalizeDisplayName(String(b))
    if (left && right && left.toLowerCase() !== right.toLowerCase()) {
      checks.push({ field, left, right })
    }
  }
  compare('Адрес', identity.address, data.value.address)
  if (!isIndividual.value) {
    compare('ОПФ', identity.opf, data.value.opf)
    compare('КПП', identity.kpp, data.value.kpp)
    compare('ОГРН', identity.ogrn || props.report.ogrn, data.value.ogrn)
  } else {
    compare('ОГРНИП', identity.ogrn || props.report.ogrn, data.value.ogrn)
  }
  compare('ОКВЭД', identity.okved, data.value.okved)
  return checks
})

const expanded = ref<Record<string, boolean>>({})
const copiedKey = ref('')
let copiedTimer: ReturnType<typeof setTimeout> | null = null
async function copyRow(key: string, value: string): Promise<void> {
  if (!value) return
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value)
      copiedKey.value = key
      if (copiedTimer) clearTimeout(copiedTimer)
      copiedTimer = setTimeout(() => { copiedKey.value = '' }, 1600)
    }
  } catch {
    // буфер обмена недоступен — значение остаётся видимым текстом
  }
}
function isExpanded(key: string): boolean {
  return !!expanded.value[key]
}
function toggle(key: string): void {
  expanded.value = { ...expanded.value, [key]: !expanded.value[key] }
}
function visibleList<T>(key: string, list: T[], limit: number): T[] {
  if (!limit || isExpanded(key)) return list
  return list.slice(0, limit)
}

function okvedMeta(item: EgrulOkvedItem): string {
  return [
    okvedTypeLabel(item.infoType),
    item.date ? `Дата: ${item.date}` : '',
    item.version ? `Версия: ${item.version}` : '',
    item.extra,
  ].filter(Boolean).join(' · ')
}

function contactsRowsWithLists(rows: EgrulRow[]): EgrulRow[] {
  const extra: EgrulRow[] = (view.value.contactsLists || []).map(list => ({
    label: list.label,
    list: list.items,
  }))
  return [...extra, ...rows]
}

type ViewSection =
  | { key: string; kind: 'kv'; title: string; icon: string; rows: EgrulRow[] }
  | {
      key: string
      kind: 'cards'
      title: string
      icon: string
      cards: EgrulCard[]
      limit: number
      emptyText?: string
      emptyReason?: string
    }
  | {
      key: string
      kind: 'okved'
      title: string
      icon: string
      main: EgrulOkvedItem | null
      additional: EgrulOkvedItem[]
    }
  | { key: string; kind: 'history'; title: string; icon: string; items: EgrulHistoryItem[] }

const sections = computed<ViewSection[]>(() => {
  const v = view.value
  const list: ViewSection[] = []

  const addKv = (key: string, title: string, icon: string, rows: EgrulRow[]) => {
    if (rows.length) list.push({ key, kind: 'kv', title, icon, rows })
  }
  const addCards = (
    key: string,
    title: string,
    icon: string,
    cards: EgrulCard[],
    opts: { limit?: number; emptyText?: string; emptyReason?: string; always?: boolean } = {},
  ) => {
    if (!cards.length && !opts.always) return
    list.push({
      key,
      kind: 'cards',
      title,
      icon,
      cards,
      limit: opts.limit ?? 0,
      emptyText: opts.emptyText,
      emptyReason: opts.emptyReason,
    })
  }

  addKv('basic', 'Статус и регистрация', 'i-lucide-building-2', v.basicRows)
  addKv('address', 'Адрес и местонахождение', 'i-lucide-map-pin', v.addressRows)

  if (v.okvedMain || v.additionalOkved.length) {
    list.push({
      key: 'okved',
      kind: 'okved',
      title: 'Виды деятельности (ОКВЭД)',
      icon: 'i-lucide-briefcase',
      main: v.okvedMain,
      additional: v.additionalOkved,
    })
  }

  if (!isIndividual.value) {
    addKv('corporate', 'Уставный капитал и корпоративные сведения', 'i-lucide-landmark', v.corporateRows)
  }
  addKv('stats', 'Коды статистики', 'i-lucide-hash', v.statRows)

  addCards(
    'authorities',
    'Налоговые органы',
    'i-lucide-landmark',
    v.authorities.map(a => ({ title: a.title, badges: [], rows: a.rows })),
  )
  addCards(
    'regfunds',
    'Регистрация в фондах',
    'i-lucide-id-card',
    v.regFunds.map(a => ({ title: a.title, badges: [], rows: a.rows })),
  )
  addCards('managers', 'Руководители', 'i-lucide-user-round', v.managers, { limit: 4 })
  if (!isIndividual.value) {
    addCards('founders', 'Учредители', 'i-lucide-users', v.founders, {
      limit: 4,
      always: true,
      emptyText: 'Сведения об учредителях не раскрыты',
      emptyReason: 'В выписке ЕГРЮЛ состав учредителей не указан',
    })
  }
  addCards('licenses', 'Лицензии', 'i-lucide-badge-check', v.licenses, { limit: 4 })
  addCards('branches', 'Филиалы и представительства', 'i-lucide-building', v.branches, {
    limit: 4,
    always: true,
    emptyText: 'Филиалов нет',
    emptyReason: 'Обособленные подразделения в выписке не указаны',
  })
  addCards('predecessors', 'Правопредшественники', 'i-lucide-git-branch', v.predecessors, { limit: 4 })
  addCards('successors', 'Правопреемники', 'i-lucide-git-branch', v.successors, { limit: 4 })

  addKv('contacts', 'Контакты', 'i-lucide-phone', contactsRowsWithLists(v.contactsRows))

  if (v.history.length || hasLegacyHistory.value) {
    list.push({
      key: 'history',
      kind: 'history',
      title: isIndividual.value ? 'История ЕГРИП' : 'История ЕГРЮЛ',
      icon: 'i-lucide-history',
      items: v.history,
    })
  }

  addKv('extra', 'Дополнительные сведения', 'i-lucide-list', v.extraRows)

  return list
})
</script>

<template>
  <div class="peg">
    <div v-if="conflicts.length" class="peg__conflict" role="note">
      <p class="peg__conflict-title">
        {{ isIndividual ? 'Расхождения между карточкой ИП и выпиской ЕГРИП' : 'Расхождения между карточкой компании и выпиской ЕГРЮЛ' }}
      </p>
      <ul class="peg__conflict-list">
        <li v-for="c in conflicts" :key="c.field">
          <strong>{{ c.field }}:</strong> карточка — {{ c.left }}; {{ isIndividual ? 'ЕГРИП' : 'ЕГРЮЛ' }} — {{ c.right }}.
        </li>
      </ul>
      <p class="peg__conflict-note">Приоритет у {{ isIndividual ? 'ЕГРИП' : 'ЕГРЮЛ' }}; показаны оба значения с источником.</p>
    </div>

    <PartyNoDataNote
      v-if="!view.hasAny"
      text="Нет данных"
      :reason="isIndividual ? 'Сведения ЕГРИП в выписке отсутствуют' : 'Сведения ЕГРЮЛ в выписке отсутствуют'"
    />

    <template v-else>
      <section
        v-for="s in sections"
        :key="s.key"
        class="peg__block"
        :data-egrul-section="s.key"
      >
        <h4 class="peg__subtitle">
          <UIcon :name="s.icon" class="peg__icon" aria-hidden="true" />
          <span>{{ s.title }}</span>
          <span v-if="s.kind === 'cards' && s.cards.length > 1" class="peg__count">{{ s.cards.length }}</span>
        </h4>

        <!-- KV-секция -->
        <template v-if="s.kind === 'kv'">
          <dl class="peg__kv">
            <div
              v-for="(row, rIdx) in s.rows"
              :key="`${s.key}-${rIdx}`"
              class="peg__row"
              :class="{ 'peg__row--wide': row.wide, 'peg__row--warn': row.warn }"
            >
              <dt>{{ row.label }}</dt>
              <dd :class="{ 'peg__mono': row.mono }">
                <ul v-if="row.list && row.list.length" class="peg__list">
                  <li v-for="(item, iIdx) in row.list" :key="`${s.key}-${rIdx}-${iIdx}`">{{ item }}</li>
                </ul>
                <AmountValue
                  v-else-if="row.amount !== undefined && row.amount !== null"
                  :value="row.amount"
                  currency="RUB"
                  empty-label="Нет данных"
                />
                <span v-else class="peg__value">
                  {{ row.text }}<span v-if="row.note" class="peg__note"> · {{ row.note }}</span>
                </span>
                <button
                  v-if="row.text && !row.list && !row.amount"
                  type="button"
                  class="peg__copy"
                  :aria-label="`Скопировать: ${row.label}`"
                  :title="copiedKey === `${s.key}-${rIdx}` ? 'Скопировано' : 'Скопировать значение'"
                  @click="copyRow(`${s.key}-${rIdx}`, String(row.text))"
                >{{ copiedKey === `${s.key}-${rIdx}` ? 'Скопировано' : 'Копировать' }}</button>
              </dd>
            </div>
          </dl>
        </template>

        <!-- Секция карточек -->
        <template v-else-if="s.kind === 'cards'">
          <div v-if="s.cards.length" class="peg__cards">
            <article
              v-for="(card, cIdx) in visibleList(s.key, s.cards, s.limit)"
              :key="`${s.key}-${cIdx}`"
              class="peg__card"
            >
              <header class="peg__card-head">
                <div class="peg__card-title-wrap">
                  <h5 class="peg__card-title">{{ card.title }}</h5>
                  <p v-if="card.subtitle" class="peg__card-sub">{{ card.subtitle }}</p>
                </div>
                <div v-if="card.badges.length" class="peg__badges">
                  <span
                    v-for="(badge, bIdx) in card.badges"
                    :key="`${s.key}-${cIdx}-b-${bIdx}`"
                    class="peg__badge"
                    :class="`peg__badge--${badge.tone}`"
                  >{{ badge.label }}</span>
                </div>
              </header>
              <dl v-if="card.rows.length" class="peg__card-rows">
                <div
                  v-for="(row, rIdx) in card.rows"
                  :key="`${s.key}-${cIdx}-r-${rIdx}`"
                  class="peg__card-row"
                  :class="{ 'peg__row--wide': row.wide, 'peg__row--warn': row.warn }"
                >
                  <dt>{{ row.label }}</dt>
                  <dd :class="{ 'peg__mono': row.mono }">
                    <ul v-if="row.list && row.list.length" class="peg__list">
                      <li v-for="(item, iIdx) in row.list" :key="`${s.key}-${cIdx}-${rIdx}-${iIdx}`">{{ item }}</li>
                    </ul>
                    <AmountValue
                      v-else-if="row.amount !== undefined && row.amount !== null"
                      :value="row.amount"
                      currency="RUB"
                      empty-label="Нет данных"
                    />
                    <span v-else class="peg__value">
                      {{ row.text }}<span v-if="row.note" class="peg__note"> · {{ row.note }}</span>
                    </span>
                  </dd>
                </div>
              </dl>
            </article>
          </div>
          <PartyNoDataNote
            v-else-if="s.emptyText"
            :text="s.emptyText"
            :reason="s.emptyReason"
          />
          <button
            v-if="s.limit > 0 && s.cards.length > s.limit"
            type="button"
            class="peg__more"
            :aria-expanded="isExpanded(s.key)"
            @click="toggle(s.key)"
          >
            {{ isExpanded(s.key) ? 'Свернуть' : `Показать все (${s.cards.length})` }}
          </button>
        </template>

        <!-- ОКВЭД -->
        <template v-else-if="s.kind === 'okved'">
          <div v-if="s.main" class="peg__okved-main" data-okved-main>
            <span class="peg__tag">Основной</span>
            <span class="peg__code">{{ s.main.code || '—' }}</span>
            <span class="peg__okved-name">{{ s.main.name || 'Наименование не указано' }}</span>
            <span v-if="okvedTypeLabel(s.main.infoType)" class="peg__okved-type" :data-okved-type="s.main.infoType">{{ okvedTypeLabel(s.main.infoType) }}</span>
            <span v-if="okvedMeta(s.main)" class="peg__meta">{{ okvedMeta(s.main) }}</span>
          </div>
          <template v-if="s.additional.length">
            <p class="peg__okved-caption">Дополнительные виды деятельности — {{ s.additional.length }}</p>
            <ul class="peg__okved-list" data-okved-additional>
              <li
                v-for="(item, idx) in visibleList('okved', s.additional, 10)"
                :key="`okved-${idx}-${item.code}-${item.infoType || ''}`"
                class="peg__okved-item"
              >
                <span class="peg__code peg__code--sm">{{ item.code || '—' }}</span>
                <span v-if="okvedTypeLabel(item.infoType)" class="peg__okved-type" :data-okved-type="item.infoType">{{ okvedTypeLabel(item.infoType) }}</span>
                <span class="peg__okved-name">{{ item.name || 'Наименование не указано' }}</span>
                <span v-if="okvedMeta(item)" class="peg__meta">{{ okvedMeta(item) }}</span>
              </li>
            </ul>
            <button
              v-if="s.additional.length > 10"
              type="button"
              class="peg__more"
              :aria-expanded="isExpanded('okved')"
              @click="toggle('okved')"
            >
              {{ isExpanded('okved') ? 'Свернуть' : `Показать все (${s.additional.length})` }}
            </button>
          </template>
          <p v-else-if="s.main" class="peg__inline-note">Дополнительные виды деятельности не указаны.</p>
        </template>

        <!-- История -->
        <template v-else-if="s.kind === 'history'">
          <template v-if="s.items.length">
            <ol class="peg__timeline">
              <li
                v-for="(item, idx) in visibleList('history', s.items, 12)"
                :key="`hist-${idx}`"
                class="peg__hist"
              >
                <div class="peg__hist-head">
                  <span v-if="item.date" class="peg__date">{{ item.date }}</span>
                  <span v-if="item.type" class="peg__pill">{{ item.type }}</span>
                </div>
                <p v-if="item.description" class="peg__hist-desc">{{ item.description }}</p>
                <dl v-if="item.rows.length" class="peg__hist-rows">
                  <div v-for="(row, rIdx) in item.rows" :key="`hist-${idx}-${rIdx}`" class="peg__hist-row">
                    <dt>{{ row.label }}</dt>
                    <dd>
                      <template v-if="row.amount !== undefined && row.amount !== null">
                        <AmountValue :value="row.amount" currency="RUB" empty-label="Нет данных" />
                      </template>
                      <template v-else>{{ row.text }}</template>
                    </dd>
                  </div>
                </dl>
              </li>
            </ol>
            <button
              v-if="s.items.length > 12"
              type="button"
              class="peg__more"
              :aria-expanded="isExpanded('history')"
              @click="toggle('history')"
            >
              {{ isExpanded('history') ? 'Свернуть' : `Показать все (${s.items.length})` }}
            </button>
          </template>

          <template v-else>
            <dl class="peg__history">
              <div class="peg__history-item">
                <dt>Наименования</dt>
                <dd>
                  <template v-if="nameHistory.length">
                    <ul class="peg__history-list">
                      <li v-for="(item, idx) in nameHistory" :key="`n-${idx}`">
                        <span class="peg__date">{{ formatDateRu(item.date_from) }}</span> — {{ item.name_full || item.name }}
                      </li>
                    </ul>
                  </template>
                  <template v-else>Изменений наименования не зафиксировано.</template>
                </dd>
              </div>
              <div class="peg__history-item">
                <dt>Адреса</dt>
                <dd>
                  <template v-if="addressHistory.length">
                    <ul class="peg__history-list">
                      <li v-for="(item, idx) in addressHistory" :key="`a-${idx}`">
                        <span class="peg__date">{{ formatDateRu(item.date_from) }}</span> — {{ item.address }}
                      </li>
                    </ul>
                  </template>
                  <template v-else>Изменений адреса не зафиксировано.</template>
                </dd>
              </div>
              <div v-if="!isIndividual" class="peg__history-item">
                <dt>Руководители</dt>
                <dd>
                  <template v-if="managerHistory.length">
                    <ul class="peg__history-list">
                      <li v-for="(item, idx) in managerHistory" :key="`m-${idx}`">
                        <span class="peg__date">{{ formatDateRu(item.date_from) }}</span> — {{ item.position }}: {{ item.name }}
                      </li>
                    </ul>
                  </template>
                  <template v-else-if="managerText">
                    {{ managerText }}.
                  </template>
                  <template v-else>Сведений о руководителе нет.</template>
                </dd>
              </div>
            </dl>
          </template>
        </template>
      </section>
    </template>
  </div>
</template>

<style scoped>
.peg { display: flex; flex-direction: column; gap: 14px; min-width: 0; }

.peg__conflict {
  padding: 12px 14px;
  border: 1px solid var(--brass-border);
  border-left: 3px solid var(--brass);
  border-radius: var(--radius-xs);
  background: var(--brass-bg);
  color: var(--text);
  font-size: var(--text-sm);
  line-height: 1.5;
}
.peg__conflict-title { margin: 0 0 4px; color: var(--brass); font-weight: 600; }
.peg__conflict-list { margin: 0; padding-left: 18px; }
.peg__conflict-note { margin: 5px 0 0; color: var(--text-soft); font-size: var(--text-xs); }

.peg__block {
  min-width: 0;
  padding: 14px 16px 16px;
  border: 1px solid #ececec;
  border-radius: var(--radius-xs);
  background: #fff;
}
.peg__subtitle {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin: 0 0 12px;
  color: #0c0e31;
  font-family: var(--font-sans);
  font-size: 16px;
  font-weight: 500;
  line-height: 22px;
}
.peg__icon { width: 17px; height: 17px; flex: none; color: #346df1; stroke-width: 1.7; }
.peg__count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 20px;
  height: 20px;
  padding: 0 6px;
  border-radius: 10px;
  background: #eef3ff;
  color: #346df1;
  font-family: var(--font-sans);
  font-size: 11.5px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.peg__kv {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  column-gap: 18px;
  margin: 0;
  border-top: 1px solid #ececec;
}
.peg__mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
.peg__copy {
  margin-left: 8px;
  padding: 2px 7px;
  border: 1px solid #dce4f7;
  border-radius: 4px;
  background: #fff;
  color: #346df1;
  font: inherit;
  font-size: 11.5px;
  line-height: 18px;
  cursor: pointer;
}
.peg__copy:hover { background: #f3f6ff; }
.peg__copy:focus-visible { outline: 2px solid #346df1; outline-offset: 2px; }

.peg__row {
  min-width: 0;
  padding: 9px 0;
  border-bottom: 1px solid #ececec;
}
.peg__row--wide { grid-column: 1 / -1; }
.peg__row dt, .peg__card-row dt {
  color: #66656a;
  font-family: var(--font-sans);
  font-size: 12px;
  font-weight: 400;
  letter-spacing: 0;
  line-height: 16px;
}
.peg__row dd, .peg__card-row dd {
  margin: 2px 0 0;
  color: #35383b;
  font-family: var(--font-sans);
  font-size: 14px;
  font-weight: 400;
  line-height: 19px;
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;
}
.peg__row--warn dt { color: #9a6a10; }
.peg__row--warn dd { color: #7a5200; }
.peg__value { overflow-wrap: anywhere; }
.peg__note { color: #66656a; font-size: 12px; }
.peg__mono { font-family: var(--font-mono); font-size: 12.5px; font-variant-numeric: tabular-nums; }
.peg__meta {
  flex-basis: 100%;
  color: #66656a;
  font-family: var(--font-sans);
  font-size: 12px;
  line-height: 16px;
}
.peg__list { display: flex; flex-direction: column; gap: 2px; margin: 0; padding: 0; list-style: none; }
.peg__list li { overflow-wrap: anywhere; }
.peg__inline-note { margin: 10px 0 0; color: #66656a; font-size: 13px; line-height: 1.45; }

.peg__cards {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
.peg__card {
  min-width: 0;
  padding: 12px 14px;
  border: 1px solid #ececec;
  border-left: 3px solid #346df1;
  border-radius: var(--radius-xs);
  background: #fafbfc;
}
.peg__card-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 6px 10px;
  margin-bottom: 8px;
  padding-bottom: 8px;
  border-bottom: 1px solid #ececec;
}
.peg__card-title-wrap { min-width: 0; flex: 1 1 160px; }
.peg__card-title {
  margin: 0;
  color: #0c0e31;
  font-family: var(--font-sans);
  font-size: 14px;
  font-weight: 600;
  line-height: 19px;
  overflow-wrap: anywhere;
}
.peg__card-sub { margin: 2px 0 0; color: #66656a; font-size: 12.5px; line-height: 17px; overflow-wrap: anywhere; }
.peg__badges { display: flex; flex-wrap: wrap; gap: 4px; }
.peg__badge {
  display: inline-flex;
  align-items: center;
  padding: 1px 6px;
  border: 1px solid transparent;
  border-radius: 3px;
  font-family: var(--font-sans);
  font-size: 10.5px;
  font-weight: 500;
  line-height: 16px;
  white-space: nowrap;
}
.peg__badge--warn { border-color: #f0d08a; background: #fff6e0; color: #7a5200; }
.peg__badge--info { border-color: #c9dbff; background: #eef3ff; color: #2452b8; }
.peg__badge--muted { border-color: #dfe3e8; background: #f4f5f7; color: #4b5563; }
.peg__badge--ok { border-color: #bfe3c9; background: #eefaf1; color: #1f6b35; }

.peg__card-rows {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  column-gap: 14px;
  margin: 0;
}
.peg__card-row { min-width: 0; padding: 7px 0; border-bottom: 1px solid #ececec; }
.peg__card-row:last-child, .peg__row:last-child { border-bottom: 0; }
.peg__card-row--wide { grid-column: 1 / -1; }
.peg__card-row.peg__row--wide { grid-column: 1 / -1; }

.peg__okved-main {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  padding: 12px 14px;
  border: 1px solid #ececec;
  border-left: 3px solid #346df1;
  border-radius: var(--radius-xs);
  background: #fafbfc;
}
.peg__tag {
  padding: 2px 7px;
  border-radius: 2px;
  background: #346df1;
  color: #fff;
  font-family: var(--font-sans);
  font-size: 10.5px;
  font-weight: 600;
  line-height: 16px;
}
.peg__code {
  color: #0c0e31;
  font-family: var(--font-mono);
  font-size: 13.5px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.peg__code--sm { flex: none; color: #346df1; font-size: 12px; }
.peg__okved-type {
  display: inline-flex;
  align-items: center;
  padding: 1px 6px;
  border: 1px solid #c9dbff;
  border-radius: 3px;
  background: #eef3ff;
  color: #2452b8;
  font-family: var(--font-sans);
  font-size: 11px;
  font-weight: 500;
  line-height: 16px;
  white-space: nowrap;
}
.peg__okved-name { flex: 1 1 240px; min-width: 0; color: #35383b; font-size: 14px; line-height: 19px; overflow-wrap: anywhere; }
.peg__okved-caption { margin: 14px 0 6px; color: #66656a; font-size: 12px; line-height: 16px; }
.peg__okved-list { margin: 0; padding: 0; list-style: none; border-top: 1px solid #ececec; }
.peg__okved-item {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 12px;
  padding: 9px 0;
  border-bottom: 1px solid #ececec;
}
.peg__okved-item:last-child { border-bottom: 0; }
.peg__okved-item .peg__okved-name { font-size: 13.5px; }

.peg__inline-note, .peg__meta { overflow-wrap: anywhere; }

.peg__more {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  margin-top: 12px;
  padding: 7px 14px;
  border: 1px solid #c9dbff;
  border-radius: var(--radius-xs);
  background: #fff;
  color: #2452b8;
  font-family: var(--font-sans);
  font-size: 13px;
  font-weight: 500;
  line-height: 18px;
  cursor: pointer;
}
.peg__more:hover { background: #eef3ff; }
.peg__more:focus-visible { outline: 2px solid var(--focus-ring, #346df1); outline-offset: 2px; }

.peg__timeline {
  display: flex;
  flex-direction: column;
  gap: 0;
  margin: 0;
  padding: 0;
  list-style: none;
  border-top: 1px solid #ececec;
}
.peg__hist {
  min-width: 0;
  padding: 11px 0;
  border-bottom: 1px solid #ececec;
}
.peg__hist:last-child { border-bottom: 0; }
.peg__hist-head { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; }
.peg__date { color: #66656a; font-family: var(--font-mono); font-size: 11px; font-variant-numeric: tabular-nums; }
.peg__pill {
  display: inline-flex;
  align-items: center;
  padding: 1px 6px;
  border: 1px solid #c9dbff;
  border-radius: 3px;
  background: #eef3ff;
  color: #2452b8;
  font-family: var(--font-sans);
  font-size: 11.5px;
  font-weight: 500;
  line-height: 16px;
  overflow-wrap: anywhere;
}
.peg__hist-desc { margin: 4px 0 0; color: #35383b; font-size: 13.5px; line-height: 1.5; overflow-wrap: anywhere; }
.peg__hist-rows { display: flex; flex-wrap: wrap; gap: 3px 16px; margin: 5px 0 0; }
.peg__hist-row { display: flex; flex-wrap: wrap; gap: 0 5px; min-width: 0; }
.peg__hist-row dt { color: #66656a; font-size: 12px; line-height: 17px; }
.peg__hist-row dd { margin: 0; color: #35383b; font-size: 12.5px; line-height: 17px; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }

.peg__history {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin: 0;
  padding: 4px 0 0 16px;
  border-left: 2px solid #ececec;
}
.peg__history-item { min-width: 0; }
.peg__history-item dt {
  color: #66656a;
  font-family: var(--font-sans);
  font-size: 12px;
  font-weight: 500;
}
.peg__history-item dd { margin: 3px 0 0; color: #35383b; font-size: 13.5px; line-height: 1.55; overflow-wrap: anywhere; }
.peg__history-list { display: flex; flex-direction: column; gap: 3px; margin: 0; padding: 0; list-style: none; }

@media (max-width: 1023px) {
  .peg__cards { grid-template-columns: minmax(0, 1fr); }
}

@media (max-width: 640px) {
  .peg__block { padding: 12px; }
  .peg__kv { grid-template-columns: minmax(0, 1fr); }
  .peg__row, .peg__row--wide { grid-column: auto; padding: 9px 0; }
  .peg__cards { gap: 10px; }
  .peg__more { width: 100%; min-height: 40px; }
}

@media (prefers-reduced-motion: reduce) {
  .peg__more { transition: none; }
}
</style>
