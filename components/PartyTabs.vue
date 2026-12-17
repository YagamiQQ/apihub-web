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

const visibleCount = computed(() => {
  const widths = measuredWidths.value
  const total = props.items.length
  if (!widths.length || total === 0) return total
  if (!availableWidth.value) return total
  const gap = 2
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
      <div ref="visibleRef" class="ptab__visible" role="tablist" aria-label="Разделы карточки компании">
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
        aria-controls="ptab-more-menu"
        :aria-label="activeHiddenItem
          ? `Ещё: скрытые разделы (${hiddenItems.length}), выбран «${activeHiddenItem.label}»`
          : `Ещё: скрытые разделы (${hiddenItems.length})`"
        @click="toggleMenu"
        @keydown="onMoreKeydown"
      >
        <span class="ptab__label">Ещё</span>
        <span v-if="activeHiddenItem" class="ptab__more-current" aria-hidden="true">{{ activeHiddenItem.label }}</span>
        <span v-if="activeHiddenItem" class="ptab__more-dot" aria-hidden="true" />
        <span class="ptab__more-count" aria-hidden="true">{{ hiddenItems.length }}</span>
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
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 10px;
  box-shadow: var(--shadow-sm);
}
.ptab__bar {
  display: flex;
  align-items: center;
  gap: 2px;
  min-width: 0;
  padding: 2px 8px;
}
.ptab__visible {
  display: flex;
  flex: 1 1 auto;
  align-items: center;
  gap: 2px;
  min-width: 0;
  overflow: hidden;
  flex-wrap: nowrap;
}

.ptab__tab {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 6px;
  box-sizing: border-box;
  height: 44px;
  min-height: 44px;
  padding: 0 11px;
  border: 0;
  border-bottom: 3px solid transparent;
  border-radius: 6px 6px 0 0;
  background: transparent;
  color: var(--text-soft);
  font-family: var(--font-sans);
  font-size: 14.5px;
  font-weight: 500;
  line-height: 1.2;
  white-space: nowrap;
  cursor: pointer;
  transition: background var(--dur-fast) ease, color var(--dur-fast) ease, border-color var(--dur-fast) ease;
}
.ptab__tab:hover {
  background: var(--bg-subtle);
  color: var(--brand);
}
.ptab__tab:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: -3px;
}
.ptab__tab--active {
  border-bottom-color: var(--brand);
  background: var(--brand-bg);
  color: var(--brand);
  font-weight: 600;
}
.ptab__tab--measure {
  pointer-events: none;
}
.ptab__icon {
  width: 16px;
  height: 16px;
  flex: none;
  opacity: 0.85;
}
.ptab__tab--active .ptab__icon { opacity: 1; }
.ptab__label { white-space: nowrap; }

.ptab__count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 20px;
  min-height: 18px;
  padding: 0 5px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--bg-subtle);
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  line-height: 1;
}
.ptab__count--has-data { border-color: var(--ok-border); background: var(--ok-bg); color: var(--ok); }
.ptab__count--unavailable { border-color: var(--bad-border); background: var(--bad-bg); color: var(--bad); }
.ptab__count--pro { border-color: var(--brand-200); background: var(--brand-bg); color: var(--brand); }
.ptab__count--no-data { border-color: var(--line); background: var(--bg-subtle); color: var(--text-soft); }

.ptab__dot {
  width: 6px;
  height: 6px;
  flex: none;
  border-radius: 50%;
  background: var(--text-mute);
}
.ptab__dot--has-data { background: var(--ok); }
.ptab__dot--unavailable { background: var(--bad); }
.ptab__dot--pro { background: var(--brand); }

.ptab__more {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 5px;
  box-sizing: border-box;
  height: 44px;
  min-height: 44px;
  padding: 0 12px;
  border: 0;
  border-bottom: 3px solid transparent;
  border-radius: 6px 6px 0 0;
  background: transparent;
  color: var(--text-soft);
  font-family: var(--font-sans);
  font-size: 14.5px;
  font-weight: 600;
  line-height: 1.2;
  white-space: nowrap;
  cursor: pointer;
  transition: background var(--dur-fast) ease, color var(--dur-fast) ease;
}
.ptab__more:hover,
.ptab__more--open {
  background: var(--bg-subtle);
  color: var(--brand);
}
.ptab__more:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: -3px;
}
.ptab__more--active {
  border-bottom-color: var(--brand);
  background: var(--brand-bg);
  color: var(--brand);
}
.ptab__more-current {
  display: inline-block;
  max-width: 84px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  font-weight: 600;
  line-height: 1.2;
  color: inherit;
}
.ptab__more-dot {
  width: 7px;
  height: 7px;
  flex: none;
  border-radius: 50%;
  background: var(--brand);
}
.ptab__more-count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 20px;
  min-height: 18px;
  padding: 0 5px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--bg-subtle);
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  line-height: 1;
}
.ptab__chevron {
  width: 15px;
  height: 15px;
  flex: none;
  transition: transform var(--dur-fast) var(--ease-out);
}
.ptab__chevron--open { transform: rotate(180deg); }

.ptab__measure {
  position: absolute;
  left: -9999px;
  top: 0;
  display: flex;
  align-items: center;
  gap: 2px;
  height: 0;
  overflow: hidden;
  visibility: hidden;
  pointer-events: none;
  white-space: nowrap;
}
.ptab__measure .ptab__tab { height: 44px; }

.ptab__popover {
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  z-index: 60;
  width: max-content;
  min-width: 240px;
  max-width: min(340px, calc(100vw - 24px));
  max-height: min(64vh, 440px);
  overflow-y: auto;
  padding: 6px;
  border: 1px solid var(--line-strong);
  border-radius: 10px;
  background: var(--surface);
  box-shadow: 0 12px 32px rgba(16, 24, 40, 0.18);
  overscroll-behavior: contain;
}
.ptab__popover-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.ptab__menu-item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-height: 40px;
  padding: 0 10px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--text);
  font-family: var(--font-sans);
  font-size: 14px;
  font-weight: 500;
  line-height: 1.25;
  text-align: left;
  cursor: pointer;
  transition: background var(--dur-fast) ease, color var(--dur-fast) ease;
}
.ptab__menu-item:hover {
  background: var(--bg-subtle);
  color: var(--brand);
}
.ptab__menu-item:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: -2px;
}
.ptab__menu-item--active {
  background: var(--brand-bg);
  color: var(--brand);
  font-weight: 600;
}
.ptab__menu-item .ptab__count,
.ptab__menu-item .ptab__dot { margin-left: auto; }
.ptab__menu-item .ptab__label { flex: 1 1 auto; min-width: 0; white-space: normal; }
.ptab__check {
  width: 15px;
  height: 15px;
  flex: none;
  color: var(--brand);
}

@media (max-width: 1023px) {
  .ptab { border-radius: 8px; }
  .ptab__bar { padding: 2px 6px; }
  .ptab__tab,
  .ptab__more { font-size: 14px; padding: 0 9px; height: 44px; }
}
@media (prefers-reduced-motion: reduce) {
  .ptab__tab, .ptab__more, .ptab__menu-item, .ptab__chevron { transition: none; }
}
</style>
