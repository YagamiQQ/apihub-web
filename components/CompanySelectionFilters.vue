<script setup lang="ts">
import type { SelectionFilters, SelectionUnavailable } from '~/utils/selection'
import {
  CONTACT_OPTIONS,
  MSP_CATEGORY_OPTIONS,
  OKVED_MODE_OPTIONS,
  OPF_OPTIONS,
  REGION_OPTIONS,
  STATUS_OPTIONS,
  YEAR_OPTIONS,
} from '~/utils/selection'

const props = withDefaults(defineProps<{
  modelValue: SelectionFilters
  unavailable: SelectionUnavailable[]
  idPrefix?: string
  activeCount?: number
}>(), {
  idPrefix: 'csf',
  activeCount: 0,
})

const emit = defineEmits<{
  'update:modelValue': [value: SelectionFilters]
  apply: []
  reset: []
}>()

function set<K extends keyof SelectionFilters>(key: K, value: SelectionFilters[K]) {
  emit('update:modelValue', { ...props.modelValue, [key]: value })
}

function onInput(key: keyof SelectionFilters, event: Event) {
  const target = event.target as HTMLInputElement | HTMLSelectElement
  set(key as any, target.value as any)
}

function id(name: string): string {
  return `${props.idPrefix}-${name}`
}
</script>

<template>
  <form class="csf" novalidate @submit.prevent="emit('apply')">
    <div class="csf__head">
      <h2 class="csf__title">
        <UIcon name="i-lucide-sliders-horizontal" aria-hidden="true" />
        Фильтры
      </h2>
      <span v-if="activeCount > 0" class="csf__count" aria-label="Активных фильтров">{{ activeCount }}</span>
    </div>

    <fieldset class="csf__group">
      <legend class="csf__legend">Основное</legend>

      <div class="csf__field">
        <label :for="id('region')" class="csf__label">Регион</label>
        <select
          :id="id('region')"
          class="csf__select"
          :value="modelValue.region"
          @change="onInput('region', $event)"
        >
          <option v-for="opt in REGION_OPTIONS" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
        </select>
      </div>

      <div class="csf__field">
        <label :for="id('okved')" class="csf__label">ОКВЭД (код или часть кода)</label>
        <input
          :id="id('okved')"
          class="csf__input cs-input csf__input--mono"
          type="text"
          inputmode="decimal"
          autocomplete="off"
          placeholder="Например, 62 или 62.01"
          :value="modelValue.okved"
          @input="onInput('okved', $event)"
        >
      </div>

      <div class="csf__field">
        <label :for="id('okved_mode')" class="csf__label">Виды ОКВЭД</label>
        <select
          :id="id('okved_mode')"
          class="csf__select"
          :value="modelValue.okved_mode"
          @change="onInput('okved_mode', $event)"
        >
          <option v-for="opt in OKVED_MODE_OPTIONS" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
        </select>
      </div>

      <div class="csf__field">
        <label :for="id('status')" class="csf__label">Статус</label>
        <select
          :id="id('status')"
          class="csf__select"
          :value="modelValue.status"
          @change="onInput('status', $event)"
        >
          <option v-for="opt in STATUS_OPTIONS" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
        </select>
      </div>

      <div class="csf__field">
        <label :for="id('opf')" class="csf__label">Организационно-правовая форма</label>
        <select
          :id="id('opf')"
          class="csf__select"
          :value="modelValue.opf"
          @change="onInput('opf', $event)"
        >
          <option v-for="opt in OPF_OPTIONS" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
        </select>
      </div>
    </fieldset>

    <fieldset class="csf__group">
      <legend class="csf__legend">Дата регистрации</legend>
      <div class="csf__row">
        <div class="csf__field">
          <label :for="id('date_from')" class="csf__label">От</label>
          <input
            :id="id('date_from')"
            class="csf__input cs-input"
            type="date"
            :value="modelValue.date_from"
            @input="onInput('date_from', $event)"
          >
        </div>
        <div class="csf__field">
          <label :for="id('date_to')" class="csf__label">До</label>
          <input
            :id="id('date_to')"
            class="csf__input cs-input"
            type="date"
            :value="modelValue.date_to"
            @input="onInput('date_to', $event)"
          >
        </div>
      </div>
    </fieldset>

    <fieldset class="csf__group">
      <legend class="csf__legend">МСП и контакты</legend>
      <div class="csf__field">
        <label :for="id('msp')" class="csf__label">В реестре МСП</label>
        <select :id="id('msp')" class="csf__select" :value="modelValue.msp" @change="onInput('msp', $event)">
          <option value="">Не важно</option>
          <option value="yes">Да, в реестре МСП</option>
          <option value="no">Нет, не в реестре</option>
        </select>
      </div>
      <div class="csf__field">
        <label :for="id('msp_category')" class="csf__label">Категория МСП</label>
        <select
          :id="id('msp_category')"
          class="csf__select"
          :value="modelValue.msp_category"
          @change="onInput('msp_category', $event)"
        >
          <option v-for="opt in MSP_CATEGORY_OPTIONS" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
        </select>
      </div>
      <div class="csf__field">
        <label :for="id('contact')" class="csf__label">Контакты</label>
        <select
          :id="id('contact')"
          class="csf__select"
          :value="modelValue.contact"
          @change="onInput('contact', $event)"
        >
          <option v-for="opt in CONTACT_OPTIONS" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
        </select>
      </div>
    </fieldset>

    <fieldset class="csf__group">
      <legend class="csf__legend">Финансовые показатели</legend>

      <p class="csf__sub">Выручка, ₽</p>
      <div class="csf__row">
        <div class="csf__field">
          <label :for="id('revenue_from')" class="csf__label">От</label>
          <input
            :id="id('revenue_from')"
            class="csf__input cs-input"
            type="number"
            min="0"
            inputmode="numeric"
            placeholder="0"
            :value="modelValue.revenue_from"
            @input="onInput('revenue_from', $event)"
          >
        </div>
        <div class="csf__field">
          <label :for="id('revenue_to')" class="csf__label">До</label>
          <input
            :id="id('revenue_to')"
            class="csf__input cs-input"
            type="number"
            min="0"
            inputmode="numeric"
            placeholder="любая"
            :value="modelValue.revenue_to"
            @input="onInput('revenue_to', $event)"
          >
        </div>
      </div>
      <div class="csf__field">
        <label :for="id('revenue_year')" class="csf__label">Год выручки</label>
        <select :id="id('revenue_year')" class="csf__select" :value="modelValue.revenue_year" @change="onInput('revenue_year', $event)">
          <option value="">Любой год</option>
          <option v-for="year in YEAR_OPTIONS" :key="year" :value="year">{{ year }}</option>
        </select>
      </div>

      <p class="csf__sub">Прибыль, ₽</p>
      <div class="csf__row">
        <div class="csf__field">
          <label :for="id('profit_from')" class="csf__label">От</label>
          <input
            :id="id('profit_from')"
            class="csf__input cs-input"
            type="number"
            inputmode="numeric"
            placeholder="любая"
            :value="modelValue.profit_from"
            @input="onInput('profit_from', $event)"
          >
        </div>
        <div class="csf__field">
          <label :for="id('profit_to')" class="csf__label">До</label>
          <input
            :id="id('profit_to')"
            class="csf__input cs-input"
            type="number"
            inputmode="numeric"
            placeholder="любая"
            :value="modelValue.profit_to"
            @input="onInput('profit_to', $event)"
          >
        </div>
      </div>

      <p class="csf__sub">Налоги, ₽</p>
      <div class="csf__row">
        <div class="csf__field">
          <label :for="id('tax_from')" class="csf__label">От</label>
          <input
            :id="id('tax_from')"
            class="csf__input cs-input"
            type="number"
            min="0"
            inputmode="numeric"
            placeholder="0"
            :value="modelValue.tax_from"
            @input="onInput('tax_from', $event)"
          >
        </div>
        <div class="csf__field">
          <label :for="id('tax_to')" class="csf__label">До</label>
          <input
            :id="id('tax_to')"
            class="csf__input cs-input"
            type="number"
            min="0"
            inputmode="numeric"
            placeholder="любая"
            :value="modelValue.tax_to"
            @input="onInput('tax_to', $event)"
          >
        </div>
      </div>
      <div class="csf__field">
        <label :for="id('tax_year')" class="csf__label">Год налогов</label>
        <select :id="id('tax_year')" class="csf__select" :value="modelValue.tax_year" @change="onInput('tax_year', $event)">
          <option value="">Любой год</option>
          <option v-for="year in YEAR_OPTIONS" :key="year" :value="year">{{ year }}</option>
        </select>
      </div>

      <p class="csf__sub">Среднесписочная численность, чел.</p>
      <div class="csf__row">
        <div class="csf__field">
          <label :for="id('employees_from')" class="csf__label">От</label>
          <input
            :id="id('employees_from')"
            class="csf__input cs-input"
            type="number"
            min="0"
            inputmode="numeric"
            placeholder="0"
            :value="modelValue.employees_from"
            @input="onInput('employees_from', $event)"
          >
        </div>
        <div class="csf__field">
          <label :for="id('employees_to')" class="csf__label">До</label>
          <input
            :id="id('employees_to')"
            class="csf__input cs-input"
            type="number"
            min="0"
            inputmode="numeric"
            placeholder="любая"
            :value="modelValue.employees_to"
            @input="onInput('employees_to', $event)"
          >
        </div>
      </div>

      <p class="csf__sub">Недоимки по налогам, ₽</p>
      <div class="csf__row">
        <div class="csf__field">
          <label :for="id('debt_from')" class="csf__label">От</label>
          <input
            :id="id('debt_from')"
            class="csf__input cs-input"
            type="number"
            min="0"
            inputmode="numeric"
            placeholder="0"
            :value="modelValue.debt_from"
            @input="onInput('debt_from', $event)"
          >
        </div>
        <div class="csf__field">
          <label :for="id('debt_to')" class="csf__label">До</label>
          <input
            :id="id('debt_to')"
            class="csf__input cs-input"
            type="number"
            min="0"
            inputmode="numeric"
            placeholder="любая"
            :value="modelValue.debt_to"
            @input="onInput('debt_to', $event)"
          >
        </div>
      </div>
    </fieldset>

    <div class="csf__actions">
      <button type="submit" class="csf__btn csf__btn--primary">
        <UIcon name="i-lucide-check" aria-hidden="true" />
        Применить фильтры
      </button>
      <button type="button" class="csf__btn csf__btn--ghost" @click="emit('reset')">
        <UIcon name="i-lucide-rotate-ccw" aria-hidden="true" />
        Сбросить
      </button>
    </div>

    <div v-if="unavailable.length" class="csf__unavailable">
      <h3 class="csf__unavailable-title">
        <UIcon name="i-lucide-database-zap" aria-hidden="true" />
        Недоступные фильтры
      </h3>
      <p class="csf__unavailable-note">
        Источники ещё не загружены — эти параметры появятся позже.
      </p>
      <ul class="csf__unavailable-list">
        <li v-for="item in unavailable" :key="item.key" class="csf__unavailable-item">
          <button
            type="button"
            class="csf__unavailable-btn"
            disabled
            :title="`${item.label}: ${item.reason}`"
            :aria-describedby="`${id('unavail')}-${item.key}`"
          >
            <UIcon name="i-lucide-lock" aria-hidden="true" />
            <span>{{ item.label }}</span>
            <span :id="`${id('unavail')}-${item.key}`" class="csf__unavailable-tag">источник не загружен</span>
          </button>
        </li>
      </ul>
    </div>
  </form>
</template>

<style scoped>
.csf {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.csf__head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--line);
}

.csf__title {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  font-family: var(--font-sans);
  font-size: var(--text-lg);
  font-weight: 600;
  color: var(--text);
}

.csf__title .iconify,
.csf__title :deep(svg) {
  width: 18px;
  height: 18px;
  color: var(--brand);
}

.csf__count {
  display: inline-grid;
  place-items: center;
  min-width: 22px;
  height: 22px;
  padding: 0 6px;
  border-radius: var(--radius-pill);
  background: var(--brand);
  color: var(--on-brand);
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 500;
}

.csf__group {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 0;
  padding: 0;
  border: 0;
  min-width: 0;
}

.csf__legend {
  margin-bottom: 2px;
  padding: 0;
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--text-mute);
}

.csf__field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.csf__label {
  font-size: 12.5px;
  font-weight: 500;
  color: var(--text-soft);
}

.csf__row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.csf__input,
.csf__select {
  width: 100%;
  min-height: 44px;
  height: 44px;
  padding: 0 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius-sm);
  background-color: var(--surface);
  color: var(--text);
  font-family: var(--font-sans);
  font-size: 14px;
}

.csf__input--mono {
  font-family: var(--font-mono);
}

.csf__input[type='date'] {
  padding-right: 8px;
}

.csf__input:focus-visible,
.csf__select:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 1px;
}

.csf__sub {
  margin: 4px 0 0;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text);
}

.csf__actions {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 4px;
}

.csf__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-height: 44px;
  padding: 0 16px;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  font-family: var(--font-sans);
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  touch-action: manipulation;
  transition: background var(--dur-fast) ease, border-color var(--dur-fast) ease, color var(--dur-fast) ease;
}

.csf__btn .iconify,
.csf__btn :deep(svg) {
  width: 16px;
  height: 16px;
}

.csf__btn--primary {
  background: var(--brand);
  border-color: var(--brand-dark);
  color: var(--on-brand);
}

.csf__btn--primary:hover {
  background: var(--brand-hover);
}

.csf__btn--ghost {
  background: transparent;
  border-color: var(--line-strong);
  color: var(--text);
}

.csf__btn--ghost:hover {
  background: var(--bg-subtle);
  border-color: var(--text);
}

.csf__unavailable {
  padding-top: 14px;
  border-top: 1px solid var(--line);
}

.csf__unavailable-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  font-family: var(--font-sans);
  font-size: 13.5px;
  font-weight: 600;
  color: var(--text-soft);
}

.csf__unavailable-title .iconify,
.csf__unavailable-title :deep(svg) {
  width: 15px;
  height: 15px;
  color: var(--text-mute);
}

.csf__unavailable-note {
  margin: 4px 0 8px;
  font-size: 12px;
  line-height: 1.45;
  color: var(--text-mute);
}

.csf__unavailable-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.csf__unavailable-btn {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  width: 100%;
  min-height: 44px;
  padding: 6px 8px;
  border: 1px dashed var(--line);
  border-radius: var(--radius-xs);
  background: var(--bg-subtle);
  color: var(--text-mute);
  font-family: var(--font-sans);
  font-size: 12.5px;
  text-align: left;
  cursor: not-allowed;
}

.csf__unavailable-btn .iconify,
.csf__unavailable-btn :deep(svg) {
  width: 13px;
  height: 13px;
  flex: none;
}

.csf__unavailable-tag {
  margin-left: auto;
  padding: 1px 6px;
  border-radius: var(--radius-xs);
  background: var(--bg-muted);
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.01em;
}

@media (max-width: 420px) {
  .csf__row {
    grid-template-columns: 1fr;
  }
}

@media (prefers-reduced-motion: reduce) {
  .csf__btn {
    transition: none;
  }
}
</style>
