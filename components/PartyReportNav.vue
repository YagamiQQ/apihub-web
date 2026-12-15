<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { ReportNavItem } from '~/utils/party-report'

const props = defineProps<{
  items: ReportNavItem[]
}>()

const NAV_ICONS: Record<string, string> = {
  summary: 'i-lucide-layout-dashboard',
  egrul: 'i-lucide-building-2',
  risks: 'i-lucide-shield-alert',
  finance: 'i-lucide-chart-column',
  taxes: 'i-lucide-receipt-text',
  courts: 'i-lucide-gavel',
  fssp: 'i-lucide-file-text',
  bankruptcy: 'i-lucide-scale',
  inspections: 'i-lucide-search-check',
  contracts: 'i-lucide-file-signature',
  rnp: 'i-lucide-ban',
  licenses: 'i-lucide-badge-check',
  rosstat: 'i-lucide-hash',
  registries: 'i-lucide-database',
  relations: 'i-lucide-network',
  events: 'i-lucide-history',
  sources: 'i-lucide-library',
}

function iconFor(id: string): string {
  return NAV_ICONS[id] || 'i-lucide-circle'
}

const activeId = ref(props.items[0]?.id || 'summary')
let observer: IntersectionObserver | null = null

function sectionElements(): HTMLElement[] {
  return props.items
    .map(item => document.getElementById(item.id))
    .filter((el): el is HTMLElement => !!el)
}

function setupObserver() {
  if (!import.meta.client) return
  observer?.disconnect()
  const elements = sectionElements()
  if (!elements.length || typeof IntersectionObserver === 'undefined') return
  observer = new IntersectionObserver((entries) => {
    const visible = entries
      .filter(entry => entry.isIntersecting)
      .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
    if (visible.length) {
      activeId.value = visible[0].target.id
    }
  }, {
    rootMargin: '-140px 0px -65% 0px',
    threshold: 0,
  })
  elements.forEach(el => observer?.observe(el))
}

function onHashChange() {
  const hash = decodeURIComponent(window.location.hash.replace(/^#/, ''))
  if (hash && props.items.some(item => item.id === hash)) {
    activeId.value = hash
  }
}

function onNavClick(event: MouseEvent, id: string) {
  if (!import.meta.client) return
  const el = document.getElementById(id)
  if (!el) return
  event.preventDefault()
  activeId.value = id
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  el.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' })
  if (window.history?.replaceState) {
    window.history.replaceState(null, '', `#${id}`)
  }
  if (el instanceof HTMLElement) {
    el.focus({ preventScroll: true })
  }
}

function scrollToInitialHash() {
  if (!import.meta.client) return
  const hash = decodeURIComponent(window.location.hash.replace(/^#/, ''))
  if (!hash || !props.items.some(item => item.id === hash)) return
  activeId.value = hash
  nextTick(() => {
    document.getElementById(hash)?.scrollIntoView({ block: 'start' })
  })
}

onMounted(() => {
  nextTick(() => {
    setupObserver()
    scrollToInitialHash()
  })
  window.addEventListener('hashchange', onHashChange)
})

watch(() => props.items.map(item => item.id).join('|'), () => {
  nextTick(setupObserver)
})

onBeforeUnmount(() => {
  observer?.disconnect()
  if (import.meta.client) window.removeEventListener('hashchange', onHashChange)
})
</script>

<template>
  <nav class="pr-nav" aria-label="Разделы отчёта">
    <p class="pr-nav__title">Разделы отчёта</p>
    <ul class="pr-nav__list">
      <li v-for="item in props.items" :key="item.id" class="pr-nav__item">
        <a
          :href="`#${item.id}`"
          class="pr-nav__link"
          :class="{ 'pr-nav__link--active': activeId === item.id }"
          :aria-current="activeId === item.id ? 'location' : undefined"
          :title="item.label"
          @click="onNavClick($event, item.id)"
        >
          <UIcon :name="iconFor(item.id)" class="pr-nav__icon" aria-hidden="true" />
          <span class="pr-nav__label">{{ item.label }}</span>
          <span class="pr-nav__count" :class="`pr-nav__count--${item.state}`">{{ item.countLabel }}</span>
        </a>
      </li>
    </ul>
  </nav>
</template>

<style scoped>
.pr-nav {
  position: sticky;
  top: var(--header-h);
  z-index: 40;
  display: flex;
  flex-direction: column;
  width: 100%;
  min-width: 0;
  max-height: calc(100vh - var(--header-h) - 16px);
  overflow: hidden;
  padding: 8px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-sm);
}
.pr-nav__title {
  margin: 0 0 6px;
  padding: 0 6px;
  color: var(--text-mute);
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 500;
  letter-spacing: 0.04em;
}
.pr-nav__list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1;
  min-height: 0;
  margin: 0;
  padding: 0 2px 0 0;
  list-style: none;
  overflow-y: auto;
  overflow-x: hidden;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: var(--line-strong) transparent;
}
.pr-nav__list::-webkit-scrollbar { width: 6px; }
.pr-nav__list::-webkit-scrollbar-thumb { background: var(--line-strong); border-radius: 3px; }
.pr-nav__item { min-width: 0; }
.pr-nav__link {
  display: flex;
  align-items: center;
  gap: 7px;
  min-height: 34px;
  padding: 6px 8px;
  border-radius: var(--radius-sm);
  color: var(--text-soft);
  font-size: 12.5px;
  font-weight: 500;
  line-height: 1.25;
  text-decoration: none;
  transition: background var(--dur-fast) ease, color var(--dur-fast) ease;
}
.pr-nav__link:hover { background: var(--bg-subtle); color: var(--brand); }
.pr-nav__link:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 2px; }
.pr-nav__link--active {
  background: var(--brand-bg);
  color: var(--brand);
  font-weight: 600;
  box-shadow: inset 2px 0 0 var(--brand);
}
.pr-nav__icon { width: 13px; height: 13px; flex: none; opacity: 0.85; }
.pr-nav__label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pr-nav__count {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 20px;
  min-height: 18px;
  margin-left: auto;
  padding: 0 5px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--bg-subtle);
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 9.5px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.pr-nav__count--has-data { border-color: var(--ok-border); background: var(--ok-bg); color: var(--ok); }
.pr-nav__count--unavailable { border-color: var(--bad-border); background: var(--bad-bg); color: var(--bad); }
.pr-nav__count--pro { border-color: var(--brand-200); background: var(--brand-bg); color: var(--brand); }
.pr-nav__count--no-data { border-color: var(--line); background: var(--bg-subtle); color: var(--text-soft); }

@media (max-width: 1023px) {
  .pr-nav {
    display: block;
    max-height: none;
    margin: 0;
    padding: 6px 8px;
    overflow: hidden;
    border-radius: var(--radius-md);
  }
  .pr-nav__title {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    border: 0;
  }
  .pr-nav__list {
    flex-direction: row;
    flex-wrap: nowrap;
    gap: 4px;
    overflow-x: auto;
    overflow-y: hidden;
    -webkit-overflow-scrolling: touch;
    padding-bottom: 2px;
    scrollbar-width: thin;
  }
  .pr-nav__item { flex: none; }
  .pr-nav__link {
    min-height: 44px;
    padding: 0 10px;
    white-space: nowrap;
  }
  .pr-nav__label { overflow: visible; text-overflow: clip; }
  .pr-nav::after {
    content: "";
    position: absolute;
    top: 0;
    right: 0;
    bottom: 0;
    width: 28px;
    pointer-events: none;
    background: linear-gradient(90deg, transparent, var(--surface));
    border-radius: 0 var(--radius-md) var(--radius-md) 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .pr-nav__link { transition: none; }
}
</style>
