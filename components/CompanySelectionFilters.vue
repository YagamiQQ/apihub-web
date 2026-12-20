<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import type { SelectionFilters, SelectionTreeNode } from '~/utils/selection'
import {
  BFO_YEAR,
  CONTACT_OPTIONS,
  MSP_CATEGORY_OPTIONS,
  OKOPF_TREE,
  OKVED_TREE,
  REGION_TREE,
  STATUS_OPTIONS,
  filterTreeNodes,
  isoToDisplayDate,
  maskDateInput,
  normalizeDateInput,
  okopfLabel,
  okvedLabel,
  regionTokenLabel,
} from '~/utils/selection'

const props = withDefaults(defineProps<{
  modelValue: SelectionFilters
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

const onlySelected = ref(false)
const regionSearch = ref('')
const okopfQuick = ref<'' | 'legal' | 'ip' | 'ooo' | 'state' | 'nko'>('')

const openSections = reactive<Record<string, boolean>>({
  status: true,
  okved: false,
  date: false,
  region: false,
  capital: false,
  employees: false,
  msp: false,
  okopf: false,
  contacts: false,
  bfo: false,
  revenue: false,
  profit: false,
  value: false,
  procurement_count: false,
  procurement_sum: false,
  claims: false,
  defendant: false,
})

const activeSections = computed<Record<string, boolean>>(() => ({
  status: props.modelValue.statuses.length > 0,
  okved: Boolean(props.modelValue.okved.length || props.modelValue.okved_q.trim()),
  date: Boolean(props.modelValue.date_from || props.modelValue.date_to),
  region: props.modelValue.regions.length > 0,
  capital: false,
  employees: Boolean(props.modelValue.employees_from || props.modelValue.employees_to),
  msp: props.modelValue.msp_categories.length > 0,
  okopf: props.modelValue.okopf.length > 0,
  contacts: props.modelValue.contacts.length > 0,
  bfo: props.modelValue.has_bfo,
  revenue: Boolean(props.modelValue.revenue_from || props.modelValue.revenue_to),
  profit: Boolean(props.modelValue.profit_from || props.modelValue.profit_to),
  value: false,
  procurement_count: false,
  procurement_sum: false,
  claims: false,
  defendant: false,
}))

function visible(section: string): boolean {
  return !onlySelected.value || Boolean(activeSections.value[section])
}

function isOpen(section: string): boolean {
  return Boolean(openSections[section])
}

let beforePicker: SelectionFilters
function toggleOpen(section: string) {
  if (['region', 'okved', 'okopf'].includes(section)) beforePicker = props.modelValue
  openSections[section] = !openSections[section]
}

function closePicker(section: string, cancel = false) {
  if (cancel) emit('update:modelValue', beforePicker)
  regionSearch.value = ''
  okopfSearch.value = ''
  okopfQuick.value = ''
  openSections[section] = false
}

function set<K extends keyof SelectionFilters>(key: K, value: SelectionFilters[K]) {
  emit('update:modelValue', { ...props.modelValue, [key]: value })
}

function toggleInArray(key: 'statuses' | 'msp_categories' | 'contacts' | 'okopf' | 'okved' | 'regions', value: string) {
  const current = props.modelValue[key]
  const next = current.includes(value) ? current.filter(v => v !== value) : [...current, value]
  set(key as any, next as any)
}

function removeFromArray(key: 'okopf' | 'okved' | 'regions', value: string) {
  set(key as any, props.modelValue[key].filter(v => v !== value) as any)
}

function clearArray(key: 'okopf' | 'okved' | 'regions') {
  if (key === 'okved') {
    emit('update:modelValue', { ...props.modelValue, okved: [], okved_q: '' })
    return
  }
  set(key as any, [] as any)
}

function onText(key: keyof SelectionFilters, event: Event) {
  const target = event.target as HTMLInputElement
  set(key as any, target.value as any)
}

function onNumber(key: keyof SelectionFilters, event: Event) {
  const target = event.target as HTMLInputElement
  const digits = target.value.replace(/[^\d]/g, '')
  target.value = digits
  set(key as any, digits as any)
}

function onDateInput(key: 'date_from' | 'date_to', event: Event) {
  const target = event.target as HTMLInputElement
  const masked = maskDateInput(target.value)
  target.value = masked
  set(key, normalizeDateInput(masked))
}

function setOkvedScope(checked: boolean) {
  set('okved_scope', checked ? 'main' : 'any')
}

function onOkvedScopeChange(event: Event) {
  setOkvedScope((event.target as HTMLInputElement).checked)
}

function onBfoChange(event: Event) {
  set('has_bfo', (event.target as HTMLInputElement).checked)
}

function onCheckboxChange(key: 'okopf' | 'okved' | 'regions', value: string) {
  toggleInArray(key, value)
}

function id(name: string): string {
  return `${props.idPrefix}-${name}`
}

const filteredOkved = computed<SelectionTreeNode[]>(() => filterTreeNodes(OKVED_TREE, props.modelValue.okved_q))
const okvedForceExpand = computed(() => Boolean(props.modelValue.okved_q.trim()))

const filteredRegion = computed<SelectionTreeNode[]>(() => filterTreeNodes(REGION_TREE, regionSearch.value))
const regionForceExpand = computed(() => Boolean(regionSearch.value.trim()))

const okopfSearch = ref('')

const okopfTreeView = computed<SelectionTreeNode[]>(() => {
  if (okopfSearch.value.trim()) return filterTreeNodes(OKOPF_TREE, okopfSearch.value)
  if (okopfQuick.value === 'ip') return OKOPF_TREE.filter(n => n.value === '50000')
  if (okopfQuick.value === 'legal') return OKOPF_TREE.filter(n => n.value !== '50000')
  if (okopfQuick.value === 'ooo') return filterTreeNodes(OKOPF_TREE, 'ООО')
  if (okopfQuick.value === 'state') return filterTreeNodes(OKOPF_TREE, 'унитарн')
  if (okopfQuick.value === 'nko') return OKOPF_TREE.filter(n => n.value === '20000' || n.value === '70000')
  return OKOPF_TREE
})

const okopfForceExpand = computed(() => Boolean(okopfSearch.value.trim()))

function toggleOkopfQuick(value: 'legal' | 'ip' | 'ooo' | 'state' | 'nko') {
  okopfQuick.value = okopfQuick.value === value ? '' : value
}
</script>

<template>
  <form class="csf" novalidate @submit.prevent="emit('apply')">
    <div class="csf__head">
      <h2 v-if="idPrefix !== 'cs-mobile'" class="csf__title">Фильтры</h2>
      <label class="csf__switch">
        <span class="csf__switch-title">Только выбранные</span>
        <input
          v-model="onlySelected"
          class="csf__switch-input"
          type="checkbox"
          role="switch"
        >
        <span class="csf__switch-track" aria-hidden="true">
          <span class="csf__switch-thumb" />
        </span>
      </label>
    </div>

    <p v-if="onlySelected && !Object.values(activeSections).some(Boolean)" role="status" class="csf__empty">
      Фильтры не выбраны.
      <button type="button" @click="onlySelected = false">Показать все фильтры</button>
    </p>

    <!-- Статус -->
    <section v-if="visible('status')" class="csf__group">
      <h3 class="csf__heading">
        <button
          :id="id('legend-status')"
          type="button"
          class="csf__group-head"
          :aria-expanded="isOpen('status')"
          :aria-controls="id('body-status')"
          @click="toggleOpen('status')"
        >
          <UIcon name="i-lucide-chevron-down" class="csf__chevron" :class="{ 'csf__chevron--open': isOpen('status') }" aria-hidden="true" />
          <span>Статус</span>
        </button>
      </h3>
      <div
        v-show="isOpen('status')"
        :id="id('body-status')"
        class="csf__body"
        role="group"
        :aria-labelledby="id('legend-status')"
      >
        <label v-for="opt in STATUS_OPTIONS" :key="opt.value" class="csf__check">
          <input
            :id="id(`status-${opt.value}`)"
            type="checkbox"
            class="csf__checkbox"
            :checked="modelValue.statuses.includes(opt.value)"
            @change="toggleInArray('statuses', opt.value)"
          >
          <span class="csf__check-label">{{ opt.label }}</span>
        </label>
      </div>
    </section>

    <!-- Вид деятельности (ОКВЭД) -->
    <section v-if="visible('okved')" class="csf__group">
      <h3 class="csf__heading">
        <button
          :id="id('legend-okved')"
          type="button"
          class="csf__group-head"
          :aria-expanded="isOpen('okved')"
          aria-haspopup="dialog"
          :class="{ 'is-filtered': activeSections.okved }"
          @click="toggleOpen('okved')"
        >
          <UIcon name="i-lucide-chevron-down" class="csf__chevron" :class="{ 'csf__chevron--open': isOpen('okved') }" aria-hidden="true" />
          <span>Вид деятельности</span>
        </button>
      </h3>
      <SelectionDialog
        v-if="isOpen('okved')"
        :id="id('body-okved')"
        title="Виды деятельности по ОКВЭД"
        @cancel="closePicker('okved', true)"
      >
        <input
          :id="id('okved-q')"
          class="csf__input"
          type="text"
          autocomplete="off"
          placeholder="Название или код"
          aria-label="Виды деятельности по ОКВЭД: название или код"
          :value="modelValue.okved_q"
          @input="onText('okved_q', $event)"
        >
        <ul v-if="modelValue.okved.length" class="csf__selected" aria-label="Выбранные виды деятельности">
          <li v-for="code in modelValue.okved" :key="code" class="csf__selected-item">
            <span class="csf__selected-text">{{ okvedLabel(code).replace(/^\S+\s/, '') }}</span>
            <button
              type="button"
              class="csf__selected-remove"
              :aria-label="`Убрать вид деятельности ${code}`"
              @click="removeFromArray('okved', code)"
            >
              <UIcon name="i-lucide-x" aria-hidden="true" />
            </button>
          </li>
        </ul>
        <div class="csf__tree-scroll">
          <SelectionTree
            :nodes="filteredOkved"
            :model-value="modelValue.okved"
            :id-prefix="id('okved')"
            :force-expand="okvedForceExpand"
            aria-label="Разделы ОКВЭД"
            @update:model-value="set('okved', $event)"
          />
          <p v-if="!filteredOkved.length" class="csf__empty-tree">Ничего не найдено</p>
        </div>
        <div class="csf__tree-foot">
          <div class="csf__tree-selected">
            <button
              type="button"
              class="csf__link-btn"
              :disabled="!modelValue.okved.length && !modelValue.okved_q"
              @click="clearArray('okved')"
            >
              Сбросить
            </button>
          </div>
          <label class="csf__check csf__check--strict">
            <input
              :id="id('okved-scope')"
              type="checkbox"
              class="csf__checkbox"
              :checked="modelValue.okved_scope === 'main'"
              @change="onOkvedScopeChange"
            >
            <span class="csf__check-label">Искать только в основных видах деятельности</span>
          </label>
          <button type="button" class="csf__tree-done" @click="closePicker('okved')">Готово</button>
        </div>
      </SelectionDialog>
    </section>

    <!-- Дата регистрации -->
    <section v-if="visible('date')" class="csf__group">
      <h3 class="csf__heading">
        <button
          :id="id('legend-date')"
          type="button"
          class="csf__group-head"
          :aria-expanded="isOpen('date')"
          :aria-controls="id('body-date')"
          @click="toggleOpen('date')"
        >
          <UIcon name="i-lucide-chevron-down" class="csf__chevron" :class="{ 'csf__chevron--open': isOpen('date') }" aria-hidden="true" />
          <span>Дата регистрации</span>
        </button>
      </h3>
      <div
        v-show="isOpen('date')"
        :id="id('body-date')"
        class="csf__body"
        role="group"
        :aria-labelledby="id('legend-date')"
      >
        <div class="csf__merged">
          <input
            :id="id('date_from')"
            class="csf__input"
            type="text"
            inputmode="numeric"
            autocomplete="off"
            placeholder="с"
            aria-label="Дата регистрации с"
            :value="isoToDisplayDate(modelValue.date_from)"
            @input="onDateInput('date_from', $event)"
          >
          <input
            :id="id('date_to')"
            class="csf__input"
            type="text"
            inputmode="numeric"
            autocomplete="off"
            placeholder="по"
            aria-label="Дата регистрации по"
            :value="isoToDisplayDate(modelValue.date_to)"
            @input="onDateInput('date_to', $event)"
          >
        </div>
      </div>
    </section>

    <!-- Регион -->
    <section v-if="visible('region')" class="csf__group">
      <h3 class="csf__heading">
        <button
          :id="id('legend-region')"
          type="button"
          class="csf__group-head"
          :aria-expanded="isOpen('region')"
          aria-haspopup="dialog"
          :class="{ 'is-filtered': activeSections.region }"
          @click="toggleOpen('region')"
        >
          <UIcon name="i-lucide-chevron-down" class="csf__chevron" :class="{ 'csf__chevron--open': isOpen('region') }" aria-hidden="true" />
          <span>Регион</span>
        </button>
      </h3>
      <SelectionDialog
        v-if="isOpen('region')"
        :id="id('body-region')"
        title="Округа и регионы"
        @cancel="closePicker('region', true)"
      >
        <input
          :id="id('region-q')"
          v-model="regionSearch"
          class="csf__input"
          type="text"
          autocomplete="off"
          placeholder="Округ или регион"
          aria-label="Регион: округ или регион"
        >
        <ul v-if="modelValue.regions.length" class="csf__selected" aria-label="Выбранные регионы">
          <li v-for="token in modelValue.regions" :key="token" class="csf__selected-item">
            <span class="csf__selected-text">{{ regionTokenLabel(token) }}</span>
            <button
              type="button"
              class="csf__selected-remove"
              :aria-label="`Убрать регион ${token}`"
              @click="removeFromArray('regions', token)"
            >
              <UIcon name="i-lucide-x" aria-hidden="true" />
            </button>
          </li>
        </ul>
        <div class="csf__tree-scroll">
          <SelectionTree
            :nodes="filteredRegion"
            :model-value="modelValue.regions"
            :id-prefix="id('region')"
            :force-expand="regionForceExpand"
            aria-label="Федеральные округа и регионы"
            @update:model-value="set('regions', $event)"
          />
          <p v-if="!filteredRegion.length" class="csf__empty-tree">Ничего не найдено</p>
        </div>
        <div class="csf__tree-foot">
          <div class="csf__tree-selected">
            <button
              type="button"
              class="csf__link-btn"
              :disabled="!modelValue.regions.length"
              @click="clearArray('regions')"
            >
              Сбросить
            </button>
          </div>
          <button type="button" class="csf__tree-done" @click="closePicker('region')">Готово</button>
        </div>
      </SelectionDialog>
    </section>

    <!-- Количество сотрудников -->
    <section v-if="visible('employees')" class="csf__group">
      <h3 class="csf__heading">
        <button
          :id="id('legend-employees')"
          type="button"
          class="csf__group-head"
          :aria-expanded="isOpen('employees')"
          :aria-controls="id('body-employees')"
          @click="toggleOpen('employees')"
        >
          <UIcon name="i-lucide-chevron-down" class="csf__chevron" :class="{ 'csf__chevron--open': isOpen('employees') }" aria-hidden="true" />
          <span>Количество сотрудников</span>
        </button>
      </h3>
      <div
        v-show="isOpen('employees')"
        :id="id('body-employees')"
        class="csf__body"
        role="group"
        :aria-labelledby="id('legend-employees')"
      >
        <div class="csf__merged">
          <input
            :id="id('employees_from')"
            class="csf__input"
            type="text"
            inputmode="numeric"
            autocomplete="off"
            placeholder="от"
            aria-label="Количество сотрудников от"
            :value="modelValue.employees_from"
            @input="onNumber('employees_from', $event)"
          >
          <input
            :id="id('employees_to')"
            class="csf__input"
            type="text"
            inputmode="numeric"
            autocomplete="off"
            placeholder="до"
            aria-label="Количество сотрудников до"
            :value="modelValue.employees_to"
            @input="onNumber('employees_to', $event)"
          >
        </div>
      </div>
    </section>

    <!-- Реестр МСП -->
    <section v-if="visible('msp')" class="csf__group">
      <h3 class="csf__heading">
        <button
          :id="id('legend-msp')"
          type="button"
          class="csf__group-head"
          :aria-expanded="isOpen('msp')"
          :aria-controls="id('body-msp')"
          @click="toggleOpen('msp')"
        >
          <UIcon name="i-lucide-chevron-down" class="csf__chevron" :class="{ 'csf__chevron--open': isOpen('msp') }" aria-hidden="true" />
          <span>Реестр МСП</span>
        </button>
      </h3>
      <div
        v-show="isOpen('msp')"
        :id="id('body-msp')"
        class="csf__body"
        role="group"
        :aria-labelledby="id('legend-msp')"
      >
        <label v-for="opt in MSP_CATEGORY_OPTIONS" :key="opt.value" class="csf__check">
          <input
            :id="id(`msp-${opt.value}`)"
            type="checkbox"
            class="csf__checkbox"
            :checked="modelValue.msp_categories.includes(opt.value)"
            @change="toggleInArray('msp_categories', opt.value)"
          >
          <span class="csf__check-label">{{ opt.label }}</span>
        </label>
      </div>
    </section>

    <!-- Правовая форма -->
    <section v-if="visible('okopf')" class="csf__group">
      <h3 class="csf__heading">
        <button
          :id="id('legend-okopf')"
          type="button"
          class="csf__group-head"
          :aria-expanded="isOpen('okopf')"
          aria-haspopup="dialog"
          :class="{ 'is-filtered': activeSections.okopf }"
          @click="toggleOpen('okopf')"
        >
          <UIcon name="i-lucide-chevron-down" class="csf__chevron" :class="{ 'csf__chevron--open': isOpen('okopf') }" aria-hidden="true" />
          <span>Правовая форма</span>
        </button>
      </h3>
      <SelectionDialog
        v-if="isOpen('okopf')"
        :id="id('body-okopf')"
        title="Правовая форма по ОКОПФ"
        @cancel="closePicker('okopf', true)"
      >
        <input
          :id="id('okopf-q')"
          v-model="okopfSearch"
          class="csf__input"
          type="text"
          autocomplete="off"
          placeholder="Наименование или код"
          aria-label="Правовая форма по ОКОПФ: наименование или код"
        >
        <div class="csf__quick" role="group" aria-label="Быстрый выбор правовой формы">
          <button type="button" class="csf__quick-btn" :class="{ 'csf__quick-btn--active': okopfQuick === 'legal' }" @click="toggleOkopfQuick('legal')">Юридические лица</button>
          <button type="button" class="csf__quick-btn" :class="{ 'csf__quick-btn--active': okopfQuick === 'ip' }" @click="toggleOkopfQuick('ip')">ИП и КФХ</button>
          <button type="button" class="csf__quick-btn" :class="{ 'csf__quick-btn--active': okopfQuick === 'ooo' }" @click="toggleOkopfQuick('ooo')">ООО</button>
          <button type="button" class="csf__quick-btn" :class="{ 'csf__quick-btn--active': okopfQuick === 'state' }" @click="toggleOkopfQuick('state')">Гос. предприятия</button>
          <button type="button" class="csf__quick-btn" :class="{ 'csf__quick-btn--active': okopfQuick === 'nko' }" @click="toggleOkopfQuick('nko')">Некоммерческие организации</button>
        </div>
        <ul v-if="modelValue.okopf.length" class="csf__selected" aria-label="Выбранные правовые формы">
          <li v-for="value in modelValue.okopf" :key="value" class="csf__selected-item">
            <span class="csf__selected-text">{{ okopfLabel(value).replace(/^\d+\.\s/, '') }}</span>
            <button
              type="button"
              class="csf__selected-remove"
              :aria-label="`Убрать правовую форму ${value}`"
              @click="removeFromArray('okopf', value)"
            >
              <UIcon name="i-lucide-x" aria-hidden="true" />
            </button>
          </li>
        </ul>
        <div class="csf__tree-scroll">
          <SelectionTree
            :nodes="okopfTreeView"
            :model-value="modelValue.okopf"
            :id-prefix="id('okopf')"
            :force-expand="okopfForceExpand"
            aria-label="Правовые формы по ОКОПФ"
            @update:model-value="set('okopf', $event)"
          />
          <p v-if="!okopfTreeView.length" class="csf__empty-tree">Ничего не найдено</p>
        </div>
        <div class="csf__tree-foot">
          <div class="csf__tree-selected">
            <button
              type="button"
              class="csf__link-btn"
              :disabled="!modelValue.okopf.length"
              @click="clearArray('okopf')"
            >
              Сбросить
            </button>
          </div>
          <button type="button" class="csf__tree-done" @click="closePicker('okopf')">Готово</button>
        </div>
      </SelectionDialog>
    </section>

    <!-- Контакты -->
    <section v-if="visible('contacts')" class="csf__group">
      <h3 class="csf__heading">
        <button
          :id="id('legend-contacts')"
          type="button"
          class="csf__group-head"
          :aria-expanded="isOpen('contacts')"
          :aria-controls="id('body-contacts')"
          @click="toggleOpen('contacts')"
        >
          <UIcon name="i-lucide-chevron-down" class="csf__chevron" :class="{ 'csf__chevron--open': isOpen('contacts') }" aria-hidden="true" />
          <span>Контакты</span>
        </button>
      </h3>
      <div
        v-show="isOpen('contacts')"
        :id="id('body-contacts')"
        class="csf__body"
        role="group"
        :aria-labelledby="id('legend-contacts')"
      >
        <label v-for="opt in CONTACT_OPTIONS" :key="opt.value" class="csf__check">
          <input
            :id="id(`contact-${opt.value}`)"
            type="checkbox"
            class="csf__checkbox"
            :checked="modelValue.contacts.includes(opt.value)"
            @change="toggleInArray('contacts', opt.value)"
          >
          <span class="csf__check-label">{{ opt.label }}</span>
        </label>
      </div>
    </section>

    <!-- Финансы -->
    <div v-if="visible('bfo') || visible('revenue') || visible('profit')" class="csf__block-title">Финансы</div>

    <!-- Бухотчётность -->
    <section v-if="visible('bfo')" class="csf__group">
      <h3 class="csf__heading">
        <button
          :id="id('legend-bfo')"
          type="button"
          class="csf__group-head"
          :aria-expanded="isOpen('bfo')"
          :aria-controls="id('body-bfo')"
          @click="toggleOpen('bfo')"
        >
          <UIcon name="i-lucide-chevron-down" class="csf__chevron" :class="{ 'csf__chevron--open': isOpen('bfo') }" aria-hidden="true" />
          <span>Бухотчётность</span>
        </button>
      </h3>
      <div
        v-show="isOpen('bfo')"
        :id="id('body-bfo')"
        class="csf__body"
        role="group"
        :aria-labelledby="id('legend-bfo')"
      >
        <label class="csf__check">
          <input
            :id="id('has-bfo')"
            type="checkbox"
            class="csf__checkbox"
            :checked="modelValue.has_bfo"
            @change="onBfoChange"
          >
          <span class="csf__check-label">
            Есть за {{ modelValue.revenue_year || BFO_YEAR }} год
            <span class="csf__tip" title="Год бухгалтерской отчётности">
              <UIcon name="i-lucide-info" aria-hidden="true" />
            </span>
          </span>
        </label>
        <select v-if="modelValue.has_bfo" aria-label="Год бухгалтерской отчётности" class="csf__input"
          :value="modelValue.revenue_year || BFO_YEAR" @change="set('revenue_year', ($event.target as HTMLSelectElement).value)">
          <option v-for="year in Number(BFO_YEAR) - 1999" :key="year" :value="String(Number(BFO_YEAR) + 1 - year)">{{ Number(BFO_YEAR) + 1 - year }}</option>
        </select>
      </div>
    </section>

    <!-- Выручка -->
    <section v-if="visible('revenue')" class="csf__group">
      <h3 class="csf__heading">
        <button
          :id="id('legend-revenue')"
          type="button"
          class="csf__group-head"
          :aria-expanded="isOpen('revenue')"
          :aria-controls="id('body-revenue')"
          @click="toggleOpen('revenue')"
        >
          <UIcon name="i-lucide-chevron-down" class="csf__chevron" :class="{ 'csf__chevron--open': isOpen('revenue') }" aria-hidden="true" />
          <span>Выручка</span>
        </button>
      </h3>
      <div
        v-show="isOpen('revenue')"
        :id="id('body-revenue')"
        class="csf__body"
        role="group"
        :aria-labelledby="id('legend-revenue')"
      >
        <div class="csf__merged">
          <input
            :id="id('revenue_from')"
            class="csf__input"
            type="text"
            inputmode="numeric"
            autocomplete="off"
            placeholder="от"
            aria-label="Выручка от"
            :value="modelValue.revenue_from"
            @input="onNumber('revenue_from', $event)"
          >
          <input
            :id="id('revenue_to')"
            class="csf__input"
            type="text"
            inputmode="numeric"
            autocomplete="off"
            placeholder="до, руб."
            aria-label="Выручка до, руб."
            :value="modelValue.revenue_to"
            @input="onNumber('revenue_to', $event)"
          >
        </div>
      </div>
    </section>

    <!-- Прибыль -->
    <section v-if="visible('profit')" class="csf__group">
      <h3 class="csf__heading">
        <button
          :id="id('legend-profit')"
          type="button"
          class="csf__group-head"
          :aria-expanded="isOpen('profit')"
          :aria-controls="id('body-profit')"
          @click="toggleOpen('profit')"
        >
          <UIcon name="i-lucide-chevron-down" class="csf__chevron" :class="{ 'csf__chevron--open': isOpen('profit') }" aria-hidden="true" />
          <span>Прибыль</span>
        </button>
      </h3>
      <div
        v-show="isOpen('profit')"
        :id="id('body-profit')"
        class="csf__body"
        role="group"
        :aria-labelledby="id('legend-profit')"
      >
        <div class="csf__merged">
          <input
            :id="id('profit_from')"
            class="csf__input"
            type="text"
            inputmode="numeric"
            autocomplete="off"
            placeholder="от"
            aria-label="Прибыль от"
            :value="modelValue.profit_from"
            @input="onNumber('profit_from', $event)"
          >
          <input
            :id="id('profit_to')"
            class="csf__input"
            type="text"
            inputmode="numeric"
            autocomplete="off"
            placeholder="до, руб."
            aria-label="Прибыль до, руб."
            :value="modelValue.profit_to"
            @input="onNumber('profit_to', $event)"
          >
        </div>
      </div>
    </section>

    <div class="csf__actions">
      <button type="button" class="csf__btn csf__btn--ghost" @click="onlySelected = false; regionSearch = ''; okopfSearch = ''; okopfQuick = ''; emit('reset')">
        Сбросить
      </button>
      <button type="submit" class="csf__btn csf__btn--primary">
        Показать
      </button>
    </div>
  </form>
</template>

<style scoped>
.csf {
  display: flex;
  flex-direction: column;
  gap: 2px;
  position: relative;
}

.csf__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-block: 10px;
  border-bottom: 1px solid var(--line);
}

.csf__title {
  margin: 0;
  font-family: var(--font-sans);
  font-size: 18px;
  font-weight: 700;
  line-height: 1.2;
  color: var(--text);
}

.csf__switch {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  cursor: pointer;
  position: relative;
}

.csf__switch-title {
  font-size: 12px;
  line-height: 1.2;
  color: var(--text-soft);
  text-align: right;
  max-width: none;
}

.csf__switch-input {
  position: absolute;
  opacity: 0;
  width: 44px;
  height: 44px;
  right: 0;
  margin: 0;
  cursor: pointer;
}

.csf__switch-track {
  position: relative;
  width: 36px;
  height: 20px;
  flex: none;
  border-radius: 999px;
  background: var(--line-strong);
  transition: background var(--dur-fast) ease;
  pointer-events: none;
}

.csf__switch-input:checked + .csf__switch-track {
  background: var(--brand);
}

.csf__switch-input:focus-visible + .csf__switch-track {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}

.csf__switch-thumb {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: #fff;
  box-shadow: var(--shadow-xs);
  transition: transform var(--dur-fast) ease;
}

.csf__switch-input:checked + .csf__switch-track .csf__switch-thumb {
  transform: translateX(16px);
}

.csf__group {
  padding: 0;
}

.csf__heading {
  margin: 0;
  font: inherit;
}

.csf__group-head {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  min-height: 44px;
  padding: 8px 0;
  border: 0;
  background: transparent;
  color: var(--text);
  font-family: var(--font-sans);
  font-size: 14px;
  font-weight: 600;
  text-align: left;
  line-height: 1.25;
  cursor: pointer;
  touch-action: manipulation;
}

.csf__group-head:hover {
  color: var(--brand);
}

.csf__group-head:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
  border-radius: var(--radius-xs);
}

.csf__group-head .csf__chevron {
  width: 16px;
  height: 16px;
  flex: none;
  color: var(--text-mute);
  transform: rotate(0deg);
  transition: transform var(--dur-fast) ease;
}

.csf__group-head .csf__chevron--open {
  transform: rotate(180deg);
}

.csf__body {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 0 0 12px;
}

.csf__check {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  padding: 6px 0;
  cursor: pointer;
  font-size: 13.5px;
  line-height: 1.35;
  color: var(--text);
}

.csf__checkbox {
  flex: none;
  width: 18px;
  height: 18px;
  margin: 0;
  accent-color: var(--brand);
  cursor: pointer;
}

.csf__checkbox:disabled {
  cursor: not-allowed;
}

.csf__check-label {
  min-width: 0;
  overflow-wrap: anywhere;
}

.csf__check:has(.csf__checkbox:disabled) {
  color: var(--text-mute);
  cursor: not-allowed;
}

.csf__check--strict {
  padding: 4px 0;
  font-size: 12.5px;
}

.csf__input {
  width: 100%;
  min-width: 0;
  min-height: 44px;
  height: 44px;
  padding: 0 11px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--text);
  font-family: var(--font-sans);
  font-size: 14px;
  min-width: 0;
}

.csf__input::placeholder {
  color: var(--text-mute);
}

.csf__input:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 1px;
  border-color: var(--brand);
}

.csf__input:disabled {
  background: var(--bg-subtle);
  color: var(--text-mute);
  cursor: not-allowed;
  opacity: 0.75;
}

.csf__merged {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 6px;
}

.csf__note {
  display: flex;
  align-items: center;
  gap: 5px;
  margin: 2px 0 0;
  font-size: 11.5px;
  line-height: 1.35;
  color: var(--text-mute);
}

.csf__note .iconify,
.csf__note :deep(svg) {
  width: 13px;
  height: 13px;
  flex: none;
}

.csf__block-title {
  margin: 12px 0 2px;
  padding-top: 12px;
  border-top: 1px solid var(--line);
  font-family: var(--font-sans);
  font-size: 16px;
  font-weight: 700;
  color: var(--text);
}

.csf__group + .csf__block-title {
  margin-top: 10px;
}

.csf__tree-body {
  gap: 8px;
}

.csf__tree-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.csf__tree-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-soft);
}

.csf__tree-scroll {
  flex: 1 1 auto;
  min-height: 140px;
  overflow-y: auto;
  padding: 4px 2px 4px 0;
  background: var(--surface);
  scrollbar-width: thin;
  overscroll-behavior: contain;
}

.csf__empty-tree {
  margin: 10px;
  font-size: 12.5px;
  color: var(--text-mute);
}

.csf__selected {
  flex: none;
  max-height: 12dvh;
  overflow: auto;
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.csf__selected-item {
  border-radius: 8px;
  max-width: 100%;
  overflow-wrap:anywhere;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 0 2px 0 8px;
  min-height: 32px;
  border: 1px solid var(--line);
  background: var(--brand-bg);
  font-size: 13px;
  color: var(--text);
}

.csf__selected-remove {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--text-mute);
  cursor: pointer;
}

.csf__selected-remove:hover {
  color: var(--brand);
  background: var(--brand-soft);
}

.csf__selected-remove .iconify,
.csf__selected-remove :deep(svg) {
  width: 14px;
  height: 14px;
}

.csf__tree-foot {
  display: flex;
  flex-wrap:wrap;
  align-items:center;
  justify-content:space-between;
  gap: 8px;
  border-top: 1px solid var(--line);
  padding-top: 10px;
}
@media(max-width:640px) {
  .csf__tree-foot .csf__check { order:-1; width:100% }
  .csf__input { font-size:16px }
}

.csf__tree-selected {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
  color: var(--text-soft);
}

.csf__link-btn {
  min-height: 32px;
  padding: 0 6px;
  border: 0;
  background: transparent;
  color: var(--brand);
  font-family: var(--font-sans);
  font-size: 12px;
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 2px;
  cursor: pointer;
}

.csf__link-btn:disabled {
  color: var(--text-mute);
  cursor: default;
  text-decoration: none;
}

.csf__tree-done {
  min-height: 44px;
  padding: 0 16px;
  border: 1px solid var(--brand-dark);
  border-radius: var(--radius-sm);
  background: var(--brand);
  color: var(--on-brand);
  font-family: var(--font-sans);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}

.csf__tree-done:hover {
  background: var(--brand-hover);
}

.csf__quick {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.csf__quick-btn {
  min-height: 32px;
  padding: 0 8px;
  border: 1px solid var(--line);
  border-radius: var(--radius-pill);
  background: var(--surface);
  color: var(--text-soft);
  font-family: var(--font-sans);
  font-size: 11.5px;
  cursor: pointer;
}

.csf__quick-btn:hover,
.csf__quick-btn--active {
  border-color: var(--brand);
  background: var(--brand-bg);
  color: var(--brand);
}

.csf__tip {
  display: inline-flex;
  align-items: center;
  vertical-align: middle;
  margin-left: 4px;
  color: var(--brand);
  cursor: help;
}

.csf__tip .iconify,
.csf__tip :deep(svg) {
  width: 14px;
  height: 14px;
}

.csf__actions {
  position: sticky;
  bottom: 0;
  z-index: 2;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin-top: 10px;
  padding: 12px 0 max(12px, env(safe-area-inset-bottom));
  border-top: 1px solid var(--line);
  background: var(--surface);
}

.csf__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 44px;
  padding: 0 10px;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  font-family: var(--font-sans);
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  touch-action: manipulation;
  transition: background var(--dur-fast) ease, border-color var(--dur-fast) ease, color var(--dur-fast) ease;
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
  color: var(--brand);
}

.csf__btn--ghost:hover {
  background: var(--brand-bg);
  border-color: var(--brand);
}

.csf__btn:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}

@media (max-width: 420px) {
  .csf__merged {
    grid-template-columns: 1fr;
  }
}

@media (prefers-reduced-motion: reduce) {
  .csf__chevron,
  .csf__switch-track,
  .csf__switch-thumb,
  .csf__btn {
    transition: none;
  }
}
.csf .csf__title { font: 600 20px/1.3 var(--font-display); }
.csf .csf__group-head { min-height: 44px; font-size: 14px; gap:10px }
.csf .csf__check { min-height: 36px; font-size: 14px; gap: 10px }
.csf__check:has(:checked), .csf__group:has(.csf__checkbox:checked) .csf__group-head,
.csf__group-head.is-filtered, .csf__group-head[aria-expanded=true] { color: var(--brand) }
.csf__group-head.is-filtered::after { content:''; margin-left:auto; background:currentColor; width:7px; height:7px; border-radius:50% }
.csf__empty { padding: 16px 0; color: var(--text-soft); font-size: 14px }
.csf__empty button { display:block; min-height:44px; color:var(--brand); cursor:pointer }
@media (max-width:1024px), (pointer:coarse) {
  .csf .csf__check { min-height:44px }
  .csf__switch { width:100%; justify-content:space-between }
  .csf__switch-title { font-size:14px }
}
</style>
