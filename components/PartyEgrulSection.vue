<script setup lang="ts">
import { computed } from 'vue'
import {
  type PartyCheck,
  type PartyDictionaries,
  type PartySection,
  codeWithLabel,
  formatDateRu,
  normalizeDisplayName,
} from '~/utils/party-report'

const props = defineProps<{
  section: PartySection
  report: PartyCheck
  dictionaries?: PartyDictionaries
}>()

const data = computed<Record<string, any>>(() => props.section.data || {})

const opfText = computed(() =>
  codeWithLabel(props.dictionaries, 'okopf', data.value.opf_code, data.value.opf),
)

const okvedText = computed(() =>
  data.value.okved
    ? `${data.value.okved_name || 'Наименование ОКВЭД не указано'} (код ${data.value.okved})`
    : 'Нет данных',
)

const managerText = computed(() => {
  const manager = data.value.manager
  if (!manager?.name) return ''
  const parts = [manager.position || 'Руководитель', normalizeDisplayName(manager.name)]
  if (manager.since) parts.push(`с ${formatDateRu(manager.since)}`)
  return parts.join(' · ')
})

const founders = computed<Array<Record<string, any>>>(() =>
  Array.isArray(data.value.founders)
    ? data.value.founders.map((f: any) => ({ ...f, name: normalizeDisplayName(f.name) }))
    : [],
)

const branches = computed<Array<Record<string, any>>>(() =>
  Array.isArray(data.value.branches) ? data.value.branches : [],
)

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
  const list = Array.isArray(data.value.manager_history) ? data.value.manager_history : []
  return list.map((item: any) => ({
    date_from: item.date_from || item.date || '',
    name: normalizeDisplayName(item.name),
    position: item.position || 'Руководитель',
  }))
})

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
  compare('ОПФ', identity.opf, data.value.opf)
  compare('ОКВЭД', identity.okved, data.value.okved)
  compare('КПП', identity.kpp, data.value.kpp)
  compare('ОГРН', identity.ogrn || props.report.ogrn, data.value.ogrn)
  return checks
})
</script>

<template>
  <div class="peg">
    <div v-if="conflicts.length" class="peg__conflict" role="note">
      <p class="peg__conflict-title">Расхождения между карточкой компании и выпиской ЕГРЮЛ</p>
      <ul class="peg__conflict-list">
        <li v-for="c in conflicts" :key="c.field">
          <strong>{{ c.field }}:</strong> карточка — {{ c.left }}; ЕГРЮЛ — {{ c.right }}.
        </li>
      </ul>
      <p class="peg__conflict-note">Приоритет у ЕГРЮЛ; показаны оба значения с источником.</p>
    </div>

    <dl class="peg__kv">
      <div v-if="data.inn" class="peg__row">
        <dt>ИНН</dt><dd>{{ data.inn }}</dd>
      </div>
      <div v-if="data.ogrn" class="peg__row">
        <dt>ОГРН</dt><dd>{{ data.ogrn }}</dd>
      </div>
      <div v-if="data.kpp" class="peg__row">
        <dt>КПП</dt><dd>{{ data.kpp }}</dd>
      </div>
      <div class="peg__row">
        <dt>ОПФ</dt><dd>{{ opfText }}</dd>
      </div>
      <div class="peg__row peg__row--wide">
        <dt>Основной ОКВЭД</dt><dd>{{ okvedText }}</dd>
      </div>
      <div class="peg__row peg__row--wide">
        <dt>Адрес</dt><dd>{{ data.address || 'Нет данных' }}</dd>
      </div>
      <div v-if="data.region" class="peg__row">
        <dt>Регион</dt><dd>{{ data.region }}</dd>
      </div>
      <div v-if="data.registration_date" class="peg__row">
        <dt>Дата регистрации</dt><dd>{{ formatDateRu(data.registration_date) }}</dd>
      </div>
      <div v-if="data.capital !== undefined && data.capital !== null" class="peg__row">
        <dt>Уставный капитал</dt>
        <dd><AmountValue :value="data.capital" currency="RUB" empty-label="Нет данных" /></dd>
      </div>
      <div v-if="managerText" class="peg__row peg__row--wide">
        <dt>Руководитель</dt>
        <dd>
          {{ managerText }}
          <span v-if="data.manager?.inn" class="peg__inn">· ИНН {{ data.manager.inn }}</span>
        </dd>
      </div>
    </dl>

    <div class="peg__block">
      <h4 class="peg__subtitle">Учредители</h4>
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
              <td>{{ f.name || 'Нет данных' }}</td>
              <td class="peg__num">{{ f.inn || '—' }}</td>
              <td class="peg__num">{{ f.share_percent !== undefined && f.share_percent !== null ? `${f.share_percent}%` : '—' }}</td>
              <td class="peg__num">
                <AmountValue
                  v-if="f.share_amount !== undefined && f.share_amount !== null"
                  :value="f.share_amount"
                  currency="RUB"
                  empty-label="Нет данных"
                />
                <template v-else>Нет данных</template>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <PartyNoDataNote v-else text="Нет данных" reason="Учредители в выписке не указаны" />
    </div>

    <div class="peg__block">
      <h4 class="peg__subtitle">Филиалы и обособленные подразделения</h4>
      <div v-if="branches.length" class="b4-table-wrap" tabindex="0">
        <table class="b4-table">
          <caption class="visually-hidden">Филиалы компании</caption>
          <thead>
            <tr>
              <th scope="col">Наименование</th>
              <th scope="col">Адрес</th>
              <th scope="col">КПП</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(b, idx) in branches" :key="`${b.name || b.address || idx}`">
              <td>{{ b.name || 'Филиал' }}</td>
              <td>{{ b.address || '—' }}</td>
              <td class="peg__num">{{ b.kpp || '—' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <PartyNoDataNote v-else text="Филиалов нет" reason="Обособленные подразделения в выписке не указаны" />
    </div>

    <div class="peg__block">
      <h4 class="peg__subtitle">История</h4>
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
        <div class="peg__history-item">
          <dt>Руководители</dt>
          <dd>
            <template v-if="managerHistory.length">
              <ul class="peg__history-list">
                <li v-for="(item, idx) in managerHistory" :key="`m-${idx}`">
                  <span class="peg__date">{{ formatDateRu(item.date_from) }}</span> — {{ item.position }}: {{ item.name }}
                </li>
              </ul>
            </template>
            <template v-else-if="data.manager?.name">
              {{ managerText }}.
            </template>
            <template v-else>Сведений о руководителе нет.</template>
          </dd>
        </div>
      </dl>
    </div>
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

.peg__kv {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0;
  margin: 0;
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  overflow: hidden;
}
.peg__row { min-width: 0; padding: 9px 12px 9px 0; border-bottom: 1px solid var(--line); }
.peg__row:nth-child(even) { padding-left: 14px; border-left: 1px solid var(--line); }
.peg__row--wide { grid-column: 1 / -1; padding-left: 0; border-left: 0; }
.peg__row:last-child { border-bottom: 0; }
.peg__row dt {
  color: var(--text-mute);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.03em;

  line-height: 1.4;
}
.peg__row dd {
  margin: 3px 0 0;
  color: var(--text);
  font-size: var(--text-sm);
  font-weight: 500;
  line-height: 1.45;
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;
}
.peg__inn { color: var(--text-mute); font-weight: 400; font-family: var(--font-mono); font-size: 10.5px; }
.peg__block { min-width: 0; padding-top: 12px; border-top: 1px solid var(--line); }
.peg__subtitle {
  display: flex;
  align-items: center;
  gap: 7px;
  margin: 0 0 9px;
  color: var(--text);
  font-family: var(--font-sans);
  font-size: 14.5px;
  font-weight: 600;
  line-height: 1.3;
}
.peg__subtitle::before { content: ""; width: 3px; height: 14px; border-radius: 2px; background: var(--brand); }
.peg__num { font-variant-numeric: tabular-nums; white-space: nowrap; font-family: var(--font-mono); font-size: 12px; }

.peg__history {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 0;
  padding: 10px 0 0 14px;
  border-left: 2px solid var(--line-strong);
}
.peg__history-item { min-width: 0; }
.peg__history-item dt {
  color: var(--text-mute);
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 500;
  letter-spacing: 0.03em;

}
.peg__history-item dd { margin: 3px 0 0; color: var(--text-soft); font-size: var(--text-sm); line-height: 1.5; overflow-wrap: anywhere; }
.peg__history-list { display: flex; flex-direction: column; gap: 3px; margin: 0; padding: 0; list-style: none; }
.peg__date { color: var(--text-mute); font-family: var(--font-mono); font-size: 11px; font-variant-numeric: tabular-nums; }

@media (max-width: 640px) {
  .peg__kv { grid-template-columns: minmax(0, 1fr); }
  .peg__row, .peg__row:nth-child(even) { padding: 9px 0; border-left: 0; }
}
</style>
