<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { SectionState } from '~/utils/party-report'

export interface PartyTabItem {
  id: string
  label: string
  icon: string
  state?: SectionState
  countLabel?: string
}

const props = defineProps<{
  items: PartyTabItem[]
  modelValue: string
}>()

const emit = defineEmits<{
  (e: 'update:modelValue', id: string): void
}>()

const rootRef = ref<HTMLElement | null>(null)
const barRef = ref<HTMLElement | null>(null)
const visibleRef = ref<HTMLElement | null>(null)
const measureRef = ref<HTMLElement | null>(null)
const menuListRef = ref<HTMLElement | null>(null)
const moreBtnRef = ref<HTMLButtonElement | null>(null)

const availableWidth = ref(0)
const measuredWidths = ref<number[]>([])
const measuredMoreWidth = ref(96)
const open = ref(false)
const menuIndex = ref(0)

let resizeObserver: ResizeObserver | null = null
let measureObserver: ResizeObserver | null = null

function prefersReducedMotion(): boolean {
  if (!import.meta.client) return true
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
}

const vertical = ref(false)
const icons: Record<string,string> = {
  summary:'i-lucide-layout-dashboard', finance:'i-lucide-chart-no-axes-combined', relations:'i-lucide-network',
  arbitration:'i-lucide-gavel', 'courts-general':'i-lucide-scale', trademarks:'i-lucide-copyright',
  leasing:'i-lucide-car', facts:'i-lucide-newspaper', founders:'i-lucide-users', reliability:'i-lucide-shield-check',
  sanctions:'i-lucide-ban', taxes:'i-lucide-receipt', fssp:'i-lucide-landmark', history:'i-lucide-history',
  requisites:'i-lucide-contact', activities:'i-lucide-briefcase-business', procurement:'i-lucide-shopping-bag', inspections:'i-lucide-clipboard-check', licenses:'i-lucide-badge-check', branches:'i-lucide-git-branch', pledges:'i-lucide-layers', bankruptcy:'i-lucide-scale', documents:'i-lucide-file-down', egrul:'i-lucide-file-text', changes:'i-lucide-bell',
}
const visibleCount = computed(() => {
  if (vertical.value) return props.items.length
  const widths = measuredWidths.value
  const total = props.items.length
  if (!widths.length || total === 0) return total
  if (!availableWidth.value) return total
  const gap = 0
  const limit = Math.max(0, availableWidth.value - 1)
  const sum = widths.reduce((acc, w) => acc + w, 0) + gap * (widths.length - 1)
  if (sum <= limit) return total
  const moreWidth = measuredMoreWidth.value || 96
  let used = 0
  let count = 0
  for (let i = 0; i < widths.length; i += 1) {
    const next = used + (count > 0 ? gap : 0) + widths[i]
    if (next + gap + moreWidth <= limit) {
      used = next
      count += 1
    } else {
      break
    }
  }
  return Math.max(1, count)
})

const visibleItems = computed(() => props.items.slice(0, visibleCount.value))
const hiddenItems = computed(() => props.items.slice(visibleCount.value))
const activeHiddenIndex = computed(() => hiddenItems.value.findIndex(item => item.id === props.modelValue))
const activeHiddenItem = computed(() => activeHiddenIndex.value >= 0 ? hiddenItems.value[activeHiddenIndex.value] : null)

function measure() {
  if (!import.meta.client) return
  vertical.value = window.matchMedia('(min-width: 1150px)').matches
  const bar = barRef.value
  if (bar) {
    const style = getComputedStyle(bar)
    const padding = parseFloat(style.paddingLeft || '0') + parseFloat(style.paddingRight || '0')
    availableWidth.value = Math.max(0, bar.clientWidth - padding)
  }
  const row = measureRef.value
  if (row) {
    const tabs = Array.from(row.querySelectorAll<HTMLElement>('[data-measure-tab]'))
    measuredWidths.value = tabs.map(el => el.getBoundingClientRect().width)
    const more = row.querySelector<HTMLElement>('[data-measure-more]')
    if (more) measuredMoreWidth.value = more.getBoundingClientRect().width
  }
}

function scheduleMeasure() {
  nextTick(() => {
    measure()
    window.requestAnimationFrame(() => measure())
  })
}

/* ===== Навигация по видимым вкладкам ===== */

function visibleTabElements(): HTMLElement[] {
  if (!visibleRef.value) return []
  return Array.from(visibleRef.value.querySelectorAll<HTMLElement>('[role="tab"]'))
}

function hiddenTabElements(): HTMLElement[] {
  if (!menuListRef.value) return []
  return Array.from(menuListRef.value.querySelectorAll<HTMLElement>('[role="tab"]'))
}

function selectTab(id: string) {
  emit('update:modelValue', id)
}

function focusVisibleAt(index: number) {
  const els = visibleTabElements()
  if (!els.length) return
  const next = ((index % els.length) + els.length) % els.length
  const el = els[next]
  if (!el) return
  el.focus()
  el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
}

function activeVisibleIndex(): number {
  const els = visibleTabElements()
  const idx = els.findIndex(el => el.id === `tab-${props.modelValue}`)
  return idx >= 0 ? idx : 0
}

function onVisibleKeydown(event: KeyboardEvent, index: number) {
  const els = visibleTabElements()
  const last = els.length - 1
  switch (event.key) {
    case 'ArrowRight':
    case 'ArrowDown': {
      event.preventDefault()
      if (hiddenItems.value.length && index === last) {
        openMenu(true)
        return
      }
      const next = (index + 1) % els.length
      const nextId = els[next]?.id.replace(/^tab-/, '')
      if (nextId) selectTab(nextId)
      nextTick(() => focusVisibleAt(next))
      break
    }
    case 'ArrowLeft':
    case 'ArrowUp': {
      event.preventDefault()
      const prev = (index - 1 + els.length) % els.length
      const prevId = els[prev]?.id.replace(/^tab-/, '')
      if (prevId) selectTab(prevId)
      nextTick(() => focusVisibleAt(prev))
      break
    }
    case 'Home': {
      event.preventDefault()
      const firstId = els[0]?.id.replace(/^tab-/, '')
      if (firstId) selectTab(firstId)
      nextTick(() => focusVisibleAt(0))
      break
    }
    case 'End': {
      event.preventDefault()
      if (hiddenItems.value.length) {
        openMenu(false)
        return
      }
      const endId = els[last]?.id.replace(/^tab-/, '')
      if (endId) selectTab(endId)
      nextTick(() => focusVisibleAt(last))
      break
    }
  }
}

/* ===== Popover «Ещё» ===== */

function openMenu(focusFirst = false) {
  if (!hiddenItems.value.length) return
  open.value = true
  menuIndex.value = Math.max(0, activeHiddenIndex.value)
  nextTick(() => {
    if (focusFirst) focusHiddenAt(activeHiddenIndex.value >= 0 ? activeHiddenIndex.value : 0)
  })
}

function closeMenu(restoreFocus = false) {
  if (!open.value) return
  open.value = false
  if (restoreFocus) nextTick(() => moreBtnRef.value?.focus())
}

function toggleMenu() {
  if (open.value) closeMenu()
  else openMenu(false)
}

function focusHiddenAt(index: number) {
  const els = hiddenTabElements()
  if (!els.length) return
  const next = ((index % els.length) + els.length) % els.length
  menuIndex.value = next
  els[next]?.focus()
}

function onMoreKeydown(event: KeyboardEvent) {
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    openMenu(true)
  } else if (event.key === 'Escape') {
    event.preventDefault()
    closeMenu()
  }
}

function onHiddenKeydown(event: KeyboardEvent, index: number) {
  const els = hiddenTabElements()
  const last = els.length - 1
  switch (event.key) {
    case 'ArrowDown':
    case 'ArrowRight':
      event.preventDefault()
      focusHiddenAt(index + 1)
      break
    case 'ArrowUp':
    case 'ArrowLeft':
      event.preventDefault()
      focusHiddenAt(index - 1)
      break
    case 'Home':
      event.preventDefault()
      focusHiddenAt(0)
      break
    case 'End':
      event.preventDefault()
      focusHiddenAt(last)
      break
    case 'Escape':
      event.preventDefault()
      closeMenu(true)
      break
    case 'Tab':
      closeMenu(false)
      break
  }
}

function selectHiddenTab(id: string) {
  selectTab(id)
  closeMenu(false)
  nextTick(() => {
    const nowVisible = visibleItems.value.some(item => item.id === id)
    if (nowVisible) {
      const el = visibleRef.value?.querySelector<HTMLElement>(`#tab-${id}`)
      el?.focus()
    } else {
      moreBtnRef.value?.focus()
    }
  })
}

function onDocumentPointerDown(event: PointerEvent) {
  if (!open.value) return
  const root = rootRef.value
  if (root && event.target instanceof Node && !root.contains(event.target)) {
    closeMenu(false)
  }
}

function onDocumentKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && open.value) {
    event.preventDefault()
    closeMenu(true)
  }
}

watch(() => props.items.map(item => `${item.id}:${item.label}:${item.countLabel || ''}:${item.state || ''}`).join('|'), scheduleMeasure)
watch(visibleCount, () => {
  if (!hiddenItems.value.length && open.value) closeMenu(false)
})
watch(() => props.modelValue, () => scheduleMeasure())

onMounted(() => {
  scheduleMeasure()
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => measure())
    if (rootRef.value) resizeObserver.observe(rootRef.value)
    measureObserver = new ResizeObserver(() => measure())
    if (measureRef.value) measureObserver.observe(measureRef.value)
  }
  window.addEventListener('resize', measure)
  document.addEventListener('pointerdown', onDocumentPointerDown, true)
  document.addEventListener('keydown', onDocumentKeydown)
  document.fonts?.ready.then(() => measure()).catch(() => {})
})

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  measureObserver?.disconnect()
  window.removeEventListener('resize', measure)
  document.removeEventListener('pointerdown', onDocumentPointerDown, true)
  document.removeEventListener('keydown', onDocumentKeydown)
})

defineExpose({ focusTab: focusVisibleAt })
</script>

<template>
  <div ref="rootRef" class="ptab" :class="{ 'ptab--open': open }">
    <div ref="barRef" class="ptab__bar">
      <div ref="visibleRef" class="ptab__visible" role="tablist" :aria-orientation="vertical ? 'vertical' : 'horizontal'" aria-label="Разделы карточки компании">
        <button
          v-for="(item, index) in visibleItems"
          :key="item.id"
          type="button"
          role="tab"
          class="ptab__tab"
          :class="[
            { 'ptab__tab--active': item.id === props.modelValue },
            item.state ? `ptab__tab--${item.state}` : '',
          ]"
          :id="`tab-${item.id}`"
          :data-tab="item.id"
          :data-state="item.state || undefined"
          :aria-selected="item.id === props.modelValue ? 'true' : 'false'"
          :aria-controls="item.id === props.modelValue ? `panel-${item.id}` : undefined"
          :tabindex="item.id === props.modelValue || (activeVisibleIndex() === index && !visibleItems.some(v => v.id === props.modelValue)) ? 0 : -1"
          @click="selectTab(item.id)"
          @keydown="onVisibleKeydown($event, index)"
        >
          <UIcon :name="icons[item.id] || item.icon || 'i-lucide-files'" class="ptab__icon" aria-hidden="true" />
          <span class="ptab__label">{{ item.label }}</span>
          <span
            v-if="item.countLabel"
            class="ptab__count"
            :class="item.state ? `ptab__count--${item.state}` : ''"
          >{{ item.countLabel }}</span>
          <span
            v-else-if="item.state"
            class="ptab__dot"
            :class="`ptab__dot--${item.state}`"
            aria-hidden="true"
          />
          <span v-if="item.state" class="visually-hidden">
            — {{ item.state === 'has-data' ? 'есть данные' : item.state === 'no-data' ? 'нет данных' : item.state === 'unavailable' ? 'источник недоступен' : 'доступно в PRO' }}
          </span>
        </button>
      </div>

      <button
        v-if="hiddenItems.length"
        ref="moreBtnRef"
        type="button"
        class="ptab__more"
        :class="{ 'ptab__more--active': !!activeHiddenItem, 'ptab__more--open': open }"
        aria-haspopup="true"
        :aria-expanded="open ? 'true' : 'false'"
        :aria-controls="open ? 'ptab-more-menu' : undefined"
        @click="toggleMenu"
        @keydown="onMoreKeydown"
      >
        <span class="ptab__label">Ещё</span>
        <span v-if="activeHiddenItem" class="ptab__more-current" aria-hidden="true">{{ activeHiddenItem.label }}</span>
        <span v-if="activeHiddenItem" class="ptab__more-dot" aria-hidden="true" />
        <span class="ptab__more-count" aria-hidden="true">{{ hiddenItems.length }}</span>
        <span class="visually-hidden">— скрытых разделов: {{ hiddenItems.length }}</span>
        <UIcon
          name="i-lucide-chevron-down"
          class="ptab__chevron"
          :class="{ 'ptab__chevron--open': open }"
          aria-hidden="true"
        />
      </button>
      <span
        v-if="activeHiddenItem && !open"
        :id="`tab-${activeHiddenItem.id}`"
        class="visually-hidden"
      >{{ activeHiddenItem.label }}</span>
    </div>

    <!-- Скрытый ряд для измерения естественной ширины пунктов -->
    <div ref="measureRef" class="ptab__measure" aria-hidden="true">
      <span
        v-for="item in props.items"
        :key="`measure-${item.id}`"
        class="ptab__tab ptab__tab--measure"
        data-measure-tab
      >
        <UIcon :name="item.icon" class="ptab__icon" />
        <span class="ptab__label">{{ item.label }}</span>
        <span
          v-if="item.countLabel"
          class="ptab__count"
          :class="item.state ? `ptab__count--${item.state}` : ''"
        >{{ item.countLabel }}</span>
        <span v-else-if="item.state" class="ptab__dot" />
      </span>
      <span class="ptab__more ptab__more--measure" data-measure-more>
        <span class="ptab__label">Ещё</span>
        <span v-if="activeHiddenItem" class="ptab__more-current">{{ activeHiddenItem.label }}</span>
        <span v-if="activeHiddenItem" class="ptab__more-dot" />
        <span class="ptab__more-count">99</span>
        <UIcon name="i-lucide-chevron-down" class="ptab__chevron" />
      </span>
    </div>

    <div
      v-if="open && hiddenItems.length"
      id="ptab-more-menu"
      class="ptab__popover"
      role="presentation"
    >
      <div class="ptab__popover-header">Ещё</div>
      <div ref="menuListRef" class="ptab__popover-list" role="tablist" aria-label="Скрытые разделы карточки">
        <button
          v-for="(item, index) in hiddenItems"
          :key="`more-${item.id}`"
          type="button"
          role="tab"
          class="ptab__menu-item"
          :class="{ 'ptab__menu-item--active': item.id === props.modelValue }"
          :id="item.id === props.modelValue ? `tab-${item.id}` : undefined"
          :data-tab="item.id"
          :data-state="item.state || undefined"
          :aria-selected="item.id === props.modelValue ? 'true' : 'false'"
          :aria-controls="item.id === props.modelValue ? `panel-${item.id}` : undefined"
          tabindex="-1"
          @click="selectHiddenTab(item.id)"
          @keydown="onHiddenKeydown($event, index)"
          @mouseenter="menuIndex = index"
        >
          <UIcon :name="item.icon" class="ptab__icon" aria-hidden="true" />
          <span class="ptab__label">{{ item.label }}</span>
          <span
            v-if="item.countLabel"
            class="ptab__count"
            :class="item.state ? `ptab__count--${item.state}` : ''"
          >{{ item.countLabel }}</span>
          <span
            v-else-if="item.state"
            class="ptab__dot"
            :class="`ptab__dot--${item.state}`"
            aria-hidden="true"
          />
          <UIcon
            v-if="item.id === props.modelValue"
            name="i-lucide-check"
            class="ptab__check"
            aria-hidden="true"
          />
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.ptab {
  position: sticky;
  top: var(--header-h);
  z-index: 45;
  min-width: 0;
  width: 100%;
  background: #f1f1f1;
  border-bottom: 1px solid #ccc;
  border-radius: 0;
  box-shadow: none;
}
.ptab__bar {
  display: flex;
  align-items: stretch;
  gap: 0;
  min-width: 0;
  padding: 0;
}
.ptab__visible {
  display: flex;
  flex: 1 1 auto;
  align-items: stretch;
  gap: 0;
  min-width: 0;
  overflow: hidden;
  flex-wrap: nowrap;
}

.ptab__tab {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 5px;
  box-sizing: border-box;
  height: 44px;
  min-height: 44px;
  padding: 12px 16px 10px;
  margin-bottom: -1px;
  border: 0;
  border-bottom: 2px solid transparent;
  border-radius: 0;
  background: transparent;
  color: #666;
  font-family: var(--font-sans);
  font-size: 16px;
  font-weight: 500;
  line-height: 20px;
  white-space: nowrap;
  cursor: pointer;
  transition: color 0.15s ease, border-color 0.15s ease;
}
.ptab__tab:hover {
  background: transparent;
  color: #2c63e6;
}
.ptab__tab:focus-visible {
  outline: 2px solid #346df1;
  outline-offset: -3px;
}
.ptab__tab--active {
  border-bottom-color: #346df1;
  background: transparent;
  color: #2c63e6;
  font-weight: 500;
}
.ptab__tab--active:hover { background: transparent; color: #2c63e6; }
.ptab__tab--measure { pointer-events: none; }
.ptab__icon { display: inline-block; width: 16px; height: 16px; flex: none; opacity: 0.7; }
.ptab__tab--active .ptab__icon, .ptab__tab:hover .ptab__icon { opacity: 1; }
.ptab__label { white-space: nowrap; }

.ptab__count {
  display: inline-block;
  margin-left: 1px;
  padding: 0;
  border: 0;
  background: transparent;
  color: #666;
  font-family: var(--font-sans);
  font-size: 12px;
  font-weight: 400;
  font-variant-numeric: tabular-nums;
  line-height: 16px;
}
.ptab__count--has-data { color: #666; }
.ptab__count--unavailable { color: #c62f2f; }
.ptab__count--pro { color: #2c63e6; }
.ptab__count--no-data { color: #666; }

.ptab__dot {
  width: 6px;
  height: 6px;
  flex: none;
  border-radius: 50%;
  background: #666;
}
.ptab__dot--has-data { background: #61a517; }
.ptab__dot--unavailable { background: #c62f2f; }
.ptab__dot--pro { background: #346df1; }

.ptab__more {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 5px;
  box-sizing: border-box;
  height: 44px;
  min-height: 44px;
  margin: 0 0 -1px;
  padding: 12px 12px 10px;
  border: 0;
  border-bottom: 2px solid transparent;
  border-radius: 0;
  background: transparent;
  color: #666;
  font-family: var(--font-sans);
  font-size: 16px;
  font-weight: 500;
  line-height: 20px;
  white-space: nowrap;
  cursor: pointer;
  transition: color 0.15s ease, border-color 0.15s ease;
}
.ptab__more:hover,
.ptab__more--open {
  background: transparent;
  color: #2c63e6;
}
.ptab__more:focus-visible {
  outline: 2px solid #346df1;
  outline-offset: -3px;
}
.ptab__more--active {
  border-bottom-color: #346df1;
  color: #2c63e6;
}
.ptab__more-current { display: none; }
.ptab__more-dot {
  width: 6px;
  height: 6px;
  flex: none;
  border-radius: 50%;
  background: #2c63e6;
}
.ptab__more-count {
  display: inline-block;
  padding: 0;
  border: 0;
  background: transparent;
  color: #666;
  font-family: var(--font-sans);
  font-size: 12px;
  font-weight: 400;
  font-variant-numeric: tabular-nums;
  line-height: 16px;
}
.ptab__chevron {
  width: 18px;
  height: 18px;
  flex: none;
  transition: transform 0.15s ease;
}
.ptab__chevron--open { transform: rotate(180deg); }

.ptab__measure {
  position: absolute;
  left: -9999px;
  top: 0;
  display: flex;
  align-items: center;
  gap: 0;
  height: 0;
  overflow: hidden;
  visibility: hidden;
  pointer-events: none;
  white-space: nowrap;
}
.ptab__measure .ptab__tab { height: 44px; }
.ptab__more--measure { border-bottom: 2px solid transparent; }

.ptab__popover {
  position: absolute;
  top: calc(100% + 4px);
  right: 0;
  z-index: 60;
  width: max-content;
  min-width: 240px;
  max-width: min(360px, calc(100vw - 16px));
  max-height: min(64vh, 440px);
  overflow-y: auto;
  padding: 4px 0;
  border: 1px solid #ddd;
  border-radius: 2px;
  background: #fff;
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.16);
  overscroll-behavior: contain;
}
.ptab__popover-list {
  display: flex;
  flex-direction: column;
  gap: 0;
}
.ptab__menu-item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-height: 36px;
  padding: 8px 14px;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: #35383b;
  font-family: var(--font-sans);
  font-size: 14px;
  font-weight: 400;
  line-height: 20px;
  text-align: left;
  cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease;
}
.ptab__menu-item:hover {
  background: #f5f5f5;
  color: #2c63e6;
}
.ptab__menu-item:focus-visible {
  outline: 2px solid #346df1;
  outline-offset: -2px;
}
.ptab__menu-item--active {
  background: transparent;
  color: #346df1;
  font-weight: 500;
}
.ptab__menu-item .ptab__count,
.ptab__menu-item .ptab__dot { margin-left: auto; }
.ptab__menu-item .ptab__label { flex: 1 1 auto; min-width: 0; white-space: normal; }
.ptab__check {
  width: 15px;
  height: 15px;
  flex: none;
  color: #2c63e6;
}

@media (max-width: 767px) {
  .ptab__tab {
    font-size: 14px;
    line-height: 16px;
    height: 36px;
    min-height: 36px;
    padding: 10px 14px 8px;
  }
  .ptab__more {
    font-size: 14px;
    line-height: 16px;
    height: 36px;
    min-height: 36px;
    padding: 10px 12px 8px;
  }
  .ptab__measure .ptab__tab { height: 36px; }
  .ptab__icon { width: 15px; height: 15px; }
}
@media (prefers-reduced-motion: reduce) {
  .ptab__tab, .ptab__more, .ptab__menu-item, .ptab__chevron { transition: none; }
}

/* Rusprofile-exact card menu */
.ptab {
  background: #fff;
  border-bottom: 1px solid #ccc;
}
.ptab__bar {
  height: 45px;
  min-height: 45px;
  align-items: center;
}
.ptab__visible { align-items: center; }
.ptab__tab,
.ptab__more {
  display: inline-flex;
  align-items: center;
  height: 36px;
  min-height: 36px;
  padding: 8px 12px;
  margin: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: #666;
  font-family: Rubik, var(--font-sans, sans-serif);
  font-size: 16px;
  font-weight: 500;
  line-height: 20px;
  white-space: nowrap;
  gap: 0;
}
.ptab__tab:hover,
.ptab__more:hover,
.ptab__more--open,
.ptab__tab--active,
.ptab__more--active,
.ptab__tab--active:hover {
  background: transparent;
  color: #346df1;
  border-bottom: 0;
  font-weight: 500;
}
.ptab__tab:focus-visible,
.ptab__more:focus-visible {
  outline: 2px solid #346df1;
  outline-offset: -2px;
}
.ptab__icon { display:none }
.ptab__count,
.ptab__dot,
.ptab__more-count,
.ptab__more-current,
.ptab__more-dot,
.ptab__chevron,
.ptab__check,
.ptab__menu-item .ptab__icon {
  display: none !important;
}
.ptab__measure .ptab__tab,
.ptab__more--measure { height: 36px; min-height: 36px; }
.ptab__popover {
  top: 100%;
  right: 0;
  min-width: 250px;
  max-width: min(360px, calc(100vw - 16px));
  padding: 0;
  border: 1px solid #ccc;
  border-radius: 0;
  background: #fff;
  box-shadow: 0 8px 24px rgba(0,0,0,.16);
}
.ptab__popover-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 36px;
  padding: 8px 14px;
  border-bottom: 1px solid #ddd;
  color: #666;
  font-family: Rubik, var(--font-sans, sans-serif);
  font-size: 16px;
  font-weight: 500;
  line-height: 20px;
}
.ptab__menu-item {
  align-items: center;
  gap: 0;
  min-height: 36px;
  padding: 8px 14px;
  color: #35383b;
  font-family: Rubik, var(--font-sans, sans-serif);
  font-size: 14px;
  font-weight: 400;
  line-height: 20px;
}
.ptab__menu-item:hover { background: #f5f5f5; color: #346df1; }
.ptab__menu-item--active { color: #346df1; font-weight: 500; background: transparent; }
@media (max-width: 767px) {
  .ptab__tab,
  .ptab__more {
    font-size: 16px;
    line-height: 20px;
    height: 36px;
    min-height: 36px;
    padding: 8px 12px;
  }
}
.ptab { border-color: var(--desk-line); border-radius: 10px 10px 0 0; }
.ptab .ptab__tab, .ptab .ptab__more { font: 500 15px/20px var(--font-sans); color: var(--text-soft); height: 44px; transition: background .16s, color .16s; }
.ptab .ptab__tab:hover, .ptab .ptab__more:hover { background: var(--desk-surface); color: var(--brand); }
.ptab .ptab__tab--active, .ptab .ptab__more--active { color: var(--brand); box-shadow: inset 0 -3px var(--brand); }
@media (prefers-reduced-motion: reduce) { .ptab .ptab__tab, .ptab .ptab__more { transition: none; } }
.ptab { border-radius: 0; background: var(--desk-ink); border: none; }
.ptab .ptab__tab, .ptab .ptab__more { color: white; }
.ptab .ptab__tab:is(:hover,:focus-visible,.ptab__tab--active), .ptab .ptab__more:is(:hover,:focus-visible,.ptab__more--active) {
  background: var(--signal); color: var(--desk-ink); box-shadow: none;
}
.ptab .ptab__menu-item { min-height: 44px; font: 500 15px/1.4 var(--font-sans); color: var(--desk-ink); }
.ptab .ptab__menu-item:is(:focus-visible,:hover,.ptab__menu-item--active) { background: var(--brand-bg); color: var(--brand); }
@media(min-width:1150px) {
  .ptab { grid-row:1/3; grid-column:1; align-self:start; background:white; border-radius:20px; padding:10px; max-height:calc(100dvh - var(--header-h) - 12px); overflow:auto; scrollbar-width:thin }
  .ptab .ptab__bar,.ptab .ptab__visible { display:flex; flex-direction:column; width:100%; align-items:stretch; height:auto; overflow:visible; gap:3px }
  .ptab .ptab__visible .ptab__tab { color:var(--text-soft); justify-content:flex-start; border:0; border-radius:12px; font-size:14px; padding:10px 12px; gap:10px; white-space:normal; text-align:left; height:auto; min-height:44px }
  .ptab .ptab__visible .ptab__tab:is(:hover,:focus-visible) { color:var(--brand); background:var(--brand-bg) }
  .ptab .ptab__visible .ptab__tab.ptab__tab--active { color:white; background:var(--brand) }
  .ptab__visible .ptab__tab .ptab__icon { display:inline-block; width:19px; height:19px; flex:none; color:inherit }
  .ptab__visible .ptab__tab .ptab__label { white-space:normal; overflow-wrap:anywhere; min-width:0 }
}
</style>
