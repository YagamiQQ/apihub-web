<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch, type ComponentPublicInstance } from 'vue'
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

const listRef = ref<HTMLElement | null>(null)
const tabsRef = ref<HTMLButtonElement[]>([])

function setRef(el: Element | ComponentPublicInstance | null, index: number) {
  if (el instanceof HTMLButtonElement) tabsRef.value[index] = el
}

function focusTab(index: number) {
  const total = props.items.length
  if (!total) return
  const next = ((index % total) + total) % total
  const item = props.items[next]
  if (!item) return
  emit('update:modelValue', item.id)
  nextTick(() => {
    const el = tabsRef.value[next]
    el?.focus()
    el?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
  })
}

function prefersReducedMotion(): boolean {
  if (!import.meta.client) return true
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
}

function activeIndex(): number {
  return Math.max(0, props.items.findIndex(item => item.id === props.modelValue))
}

function onKeydown(event: KeyboardEvent, index: number) {
  switch (event.key) {
    case 'ArrowRight':
    case 'ArrowDown':
      event.preventDefault()
      focusTab(index + 1)
      break
    case 'ArrowLeft':
    case 'ArrowUp':
      event.preventDefault()
      focusTab(index - 1)
      break
    case 'Home':
      event.preventDefault()
      focusTab(0)
      break
    case 'End':
      event.preventDefault()
      focusTab(props.items.length - 1)
      break
  }
}

function scrollActiveIntoView() {
  if (!import.meta.client) return
  nextTick(() => {
    const el = tabsRef.value[activeIndex()]
    if (!el) return
    const list = listRef.value
    if (!list) return
    const left = el.offsetLeft
    const right = left + el.offsetWidth
    const viewLeft = list.scrollLeft
    const viewRight = viewLeft + list.clientWidth
    if (left < viewLeft || right > viewRight) {
      list.scrollTo({ left: Math.max(0, left - 24), behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
    }
  })
}

watch(() => props.modelValue, scrollActiveIntoView)
onMounted(scrollActiveIntoView)
onBeforeUnmount(() => {
  tabsRef.value = []
})

defineExpose({ focusTab })
</script>

<template>
  <div class="ptab" role="tablist" aria-label="Разделы карточки компании">
    <div ref="listRef" class="ptab__scroller">
      <button
        v-for="(item, index) in props.items"
        :key="item.id"
        :ref="el => setRef(el, index)"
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
        :aria-controls="`panel-${item.id}`"
        :tabindex="item.id === props.modelValue ? 0 : -1"
        @click="emit('update:modelValue', item.id)"
        @keydown="onKeydown($event, index)"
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
  </div>
</template>

<style scoped>
.ptab {
  position: sticky;
  top: var(--header-h);
  z-index: 45;
  min-width: 0;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-sm);
  overflow: hidden;
}
.ptab__scroller {
  position: relative;
  display: flex;
  align-items: stretch;
  gap: 2px;
  min-width: 0;
  overflow-x: auto;
  overflow-y: hidden;
  overscroll-behavior-x: contain;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: thin;
  scrollbar-color: var(--line-strong) transparent;
  padding: 5px 8px;
}
.ptab__scroller::-webkit-scrollbar { height: 6px; }
.ptab__scroller::-webkit-scrollbar-thumb { background: var(--line-strong); border-radius: 3px; }

.ptab__tab {
  position: relative;
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 6px;
  min-height: 42px;
  padding: 0 11px;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-soft);
  font-family: var(--font-sans);
  font-size: 13px;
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
  outline-offset: -2px;
}
.ptab__tab--active {
  background: var(--brand-bg);
  border-color: var(--brand-200);
  color: var(--brand);
  font-weight: 600;
  box-shadow: inset 0 -2px 0 var(--brand);
}
.ptab__icon {
  width: 15px;
  height: 15px;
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
  font-size: 9.5px;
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

@media (max-width: 1023px) {
  .ptab {
    border-radius: var(--radius-md);
  }
  .ptab__tab {
    min-height: 44px;
    padding: 0 10px;
    font-size: 12.5px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .ptab__tab { transition: none; }
}
</style>
