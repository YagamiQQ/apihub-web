<script setup lang="ts">
import type { SelectionItem } from '~/utils/selection'
import {
  formatDateRu,
  formatMoney,
  formatNumberRu,
  mspCategoryLabel,
  statusMeta,
  typeLabel,
} from '~/utils/selection'

const props = defineProps<{ item: SelectionItem }>()

const status = computed(() => statusMeta(props.item.status))
const profileUrl = computed(() => `/party/${encodeURIComponent(props.item.inn || props.item.ogrn || '')}`)
const kind = computed(() => typeLabel(props.item.type, props.item.inn))
const hasFinance = computed(() => props.item.revenue !== null || props.item.profit !== null)
const regionText = computed(() => props.item.region_name || props.item.region)

function deltaText(delta: number | null): string {
  if (delta === null || delta === undefined) return ''
  const sign = delta > 0 ? '+' : delta < 0 ? '−' : ''
  return `${sign}${Math.abs(delta).toLocaleString('ru-RU', { maximumFractionDigits: 1 })}%`
}
</script>

<template>
  <NuxtLink :to="profileUrl" class="csc">
    <div class="csc__head">
      <div class="csc__title-wrap">
        <h2 class="csc__title">{{ item.name || 'Без названия' }}</h2>
        <p class="csc__meta">
          <span class="csc__kind">{{ kind }}</span>
          <span v-if="regionText" class="csc__sep" aria-hidden="true">·</span>
          <span v-if="regionText">{{ regionText }}</span>
        </p>
      </div>
      <div class="csc__badges">
        <StatusBadge :label="status.label" :tone="status.tone" />
        <StatusBadge
          v-if="item.is_msp === true"
          :label="item.category ? `МСП · ${mspCategoryLabel(item.category)}` : 'МСП'"
          tone="brand"
          :dot="false"
        />
        <StatusBadge v-else-if="item.is_msp === false" label="Не в реестре МСП" tone="neutral" :dot="false" />
      </div>
    </div>

    <dl class="csc__ids">
      <div class="csc__id">
        <dt>ИНН</dt>
        <dd class="mono">{{ item.inn || '—' }}</dd>
      </div>
      <div class="csc__id">
        <dt>ОГРН</dt>
        <dd class="mono">{{ item.ogrn || '—' }}</dd>
      </div>
      <div class="csc__id">
        <dt>Регистрация</dt>
        <dd class="mono">{{ formatDateRu(item.registration_date) }}</dd>
      </div>
    </dl>

    <div class="csc__body">
      <div v-if="hasFinance" class="csc__finance">
        <div class="csc__metric">
          <span class="csc__metric-label">Выручка</span>
          <span class="csc__metric-value" :class="{ 'csc__metric-value--negative': (item.revenue ?? 0) < 0 }">
            {{ formatMoney(item.revenue) }}
          </span>
          <span class="csc__metric-meta">
            <template v-if="item.revenue_year">{{ item.revenue_year }}</template>
            <template v-if="item.revenue_delta !== null">
              <span
                class="csc__delta"
                :class="(item.revenue_delta ?? 0) >= 0 ? 'csc__delta--up' : 'csc__delta--down'"
              >
                <span aria-hidden="true">{{ (item.revenue_delta ?? 0) >= 0 ? '▲' : '▼' }}</span>
                {{ deltaText(item.revenue_delta) }}
              </span>
            </template>
          </span>
        </div>
        <div class="csc__metric">
          <span class="csc__metric-label">Прибыль</span>
          <span class="csc__metric-value" :class="{ 'csc__metric-value--negative': (item.profit ?? 0) < 0 }">
            {{ formatMoney(item.profit) }}
          </span>
          <span class="csc__metric-meta">
            <template v-if="item.revenue_year">{{ item.revenue_year }}</template>
            <template v-if="item.profit_delta !== null">
              <span
                class="csc__delta"
                :class="(item.profit_delta ?? 0) >= 0 ? 'csc__delta--up' : 'csc__delta--down'"
              >
                <span aria-hidden="true">{{ (item.profit_delta ?? 0) >= 0 ? '▲' : '▼' }}</span>
                {{ deltaText(item.profit_delta) }}
              </span>
            </template>
          </span>
        </div>
        <div v-if="item.tax !== null" class="csc__metric">
          <span class="csc__metric-label">Налоги</span>
          <span class="csc__metric-value">{{ formatMoney(item.tax) }}</span>
          <span v-if="item.tax_year" class="csc__metric-meta">{{ item.tax_year }}</span>
        </div>
        <div v-if="item.employees !== null" class="csc__metric">
          <span class="csc__metric-label">Численность</span>
          <span class="csc__metric-value">{{ formatNumberRu(item.employees) }}</span>
          <span class="csc__metric-meta">чел.</span>
        </div>
      </div>

      <div class="csc__details">
        <p v-if="item.okved" class="csc__line">
          <span class="csc__line-label">ОКВЭД</span>
          <span class="csc__line-value">
            <span class="mono">{{ item.okved }}</span>
            <template v-if="item.okved_name"> — {{ item.okved_name }}</template>
          </span>
        </p>
        <p v-if="item.address" class="csc__line">
          <span class="csc__line-label">Адрес</span>
          <span class="csc__line-value">{{ item.address }}</span>
        </p>
        <p v-if="item.manager" class="csc__line">
          <span class="csc__line-label">Руководитель</span>
          <span class="csc__line-value">{{ item.manager }}</span>
        </p>
        <p v-if="!hasFinance" class="csc__line csc__line--muted">
          <span class="csc__line-label">Финансы</span>
          <span class="csc__line-value">Нет данных о выручке и прибыли</span>
        </p>
      </div>
    </div>

    <div class="csc__foot">
      <span v-if="item.source" class="csc__source">
        <UIcon name="i-lucide-database" aria-hidden="true" />
        Источник: {{ item.source }}
      </span>
      <span v-if="item.found_in && item.found_in.length" class="csc__found">
        Найдено в: {{ item.found_in.join(', ') }}
      </span>
      <span class="csc__open">
        Открыть карточку
        <UIcon name="i-lucide-arrow-right" aria-hidden="true" />
      </span>
    </div>
  </NuxtLink>
</template>

<style scoped>
.csc {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 18px 20px;
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  background: var(--surface);
  color: var(--text);
  text-decoration: none;
  box-shadow: var(--shadow-xs);
  transition: border-color var(--dur-fast) ease, box-shadow var(--dur-base) ease, transform var(--dur-fast) var(--ease-out);
}

.csc:hover {
  border-color: var(--brand-300);
  box-shadow: var(--shadow-sm);
  transform: translateY(-1px);
}

.csc:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}

.csc__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.csc__title-wrap {
  min-width: 0;
}

.csc__title {
  margin: 0;
  font-family: var(--font-sans);
  font-size: 17px;
  font-weight: 600;
  line-height: 1.3;
  letter-spacing: -0.01em;
  color: var(--brand);
  overflow-wrap: anywhere;
}

.csc:hover .csc__title {
  text-decoration: underline;
  text-underline-offset: 2px;
}

.csc__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
  margin: 4px 0 0;
  font-size: 12.5px;
  color: var(--text-mute);
}

.csc__sep {
  color: var(--line-strong);
}

.csc__badges {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 6px;
  flex: none;
  max-width: 55%;
}

.csc__ids {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 20px;
  margin: 0;
  padding: 8px 0;
  border-top: 1px solid var(--line);
  border-bottom: 1px solid var(--line);
}

.csc__id {
  display: flex;
  align-items: baseline;
  gap: 6px;
}

.csc__id dt {
  font-family: var(--font-mono);
  font-size: 10.5px;
  letter-spacing: 0.04em;
  color: var(--text-mute);
  text-transform: uppercase;
}

.csc__id dd {
  margin: 0;
  font-size: 12.5px;
  color: var(--text);
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}

.csc__body {
  display: grid;
  grid-template-columns: minmax(0, 0.95fr) minmax(0, 1.25fr);
  gap: 16px;
}

.csc__finance {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  align-content: start;
}

.csc__metric {
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding: 8px 10px;
  border-radius: var(--radius-sm);
  background: var(--bg-subtle);
  border: 1px solid var(--line);
  min-width: 0;
}

.csc__metric-label {
  font-size: 11px;
  color: var(--text-mute);
  font-family: var(--font-mono);
  letter-spacing: 0.02em;
}

.csc__metric-value {
  font-size: 14px;
  font-weight: 600;
  color: var(--text);
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}

.csc__metric-value--negative {
  color: var(--bad);
}

.csc__metric-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  color: var(--text-mute);
}

.csc__delta {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  font-family: var(--font-mono);
  font-size: 10.5px;
  font-weight: 500;
}

.csc__delta--up {
  color: var(--ok);
}

.csc__delta--down {
  color: var(--bad);
}

.csc__details {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.csc__line {
  display: grid;
  grid-template-columns: 96px minmax(0, 1fr);
  gap: 8px;
  margin: 0;
  font-size: 13px;
  line-height: 1.45;
}

.csc__line-label {
  color: var(--text-mute);
  font-family: var(--font-mono);
  font-size: 10.5px;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  padding-top: 2px;
}

.csc__line-value {
  color: var(--text-soft);
  overflow-wrap: anywhere;
}

.csc__line--muted .csc__line-value {
  color: var(--text-mute);
  font-style: italic;
}

.csc__foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 14px;
  padding-top: 10px;
  border-top: 1px solid var(--line);
  font-size: 11.5px;
  color: var(--text-mute);
}

.csc__source,
.csc__found {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.csc__source .iconify,
.csc__source :deep(svg) {
  width: 13px;
  height: 13px;
}

.csc__open {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-left: auto;
  color: var(--brand);
  font-weight: 600;
  white-space: nowrap;
}

.csc__open .iconify,
.csc__open :deep(svg) {
  width: 14px;
  height: 14px;
  transition: transform var(--dur-fast) var(--ease-out);
}

.csc:hover .csc__open .iconify,
.csc:hover .csc__open :deep(svg) {
  transform: translateX(2px);
}

@media (max-width: 1024px) {
  .csc__body {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 640px) {
  .csc {
    padding: 14px;
    gap: 10px;
  }
  .csc__head {
    flex-direction: column;
    gap: 8px;
  }
  .csc__badges {
    justify-content: flex-start;
    max-width: 100%;
  }
  .csc__body {
    gap: 12px;
  }
  .csc__line {
    grid-template-columns: 1fr;
    gap: 1px;
  }
  .csc__line-label {
    padding-top: 0;
  }
  .csc__open {
    margin-left: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .csc,
  .csc__open .iconify,
  .csc__open :deep(svg) {
    transition: none;
  }
  .csc:hover {
    transform: none;
  }
}
</style>
