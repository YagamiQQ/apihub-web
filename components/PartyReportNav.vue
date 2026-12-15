<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { ReportNavItem } from '~/utils/party-report'

const props = defineProps<{
  items: ReportNavItem[]
}>()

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
          @click="onNavClick($event, item.id)"
        >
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
  top: 84px;
  min-width: 0;
}

.pr-nav__title {
  margin: 0 0 8px;
  color: var(--text-mute);
  font-size: var(--text-xs);
  font-weight: var(--weight-heavy);
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.pr-nav__list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.pr-nav__item {
  min-width: 0;
}

.pr-nav__link {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 36px;
  padding: 6px 8px;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  color: var(--text-soft);
  font-size: var(--text-sm);
  line-height: 1.35;
  transition: background var(--dur-fast) ease, color var(--dur-fast) ease, border-color var(--dur-fast) ease;
}

.pr-nav__link:hover {
  background: var(--bg-subtle);
  color: var(--text);
}

.pr-nav__link--active {
  border-color: var(--brand-soft);
  background: var(--brand-bg);
  color: var(--brand-dark);
  font-weight: var(--weight-bold);
}

.pr-nav__label {
  min-width: 0;
  overflow-wrap: anywhere;
}

.pr-nav__count {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 22px;
  min-height: 20px;
  padding: 1px 6px;
  border: 1px solid var(--line);
  border-radius: var(--radius-pill);
  background: var(--bg-muted);
  color: var(--text-soft);
  font-size: 11px;
  font-weight: var(--weight-bold);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.pr-nav__count--has-data {
  border-color: var(--ok-border);
  background: var(--ok-bg);
  color: var(--ok);
}

.pr-nav__count--unavailable {
  border-color: var(--bad-border);
  background: var(--bad-bg);
  color: var(--bad);
}

.pr-nav__count--pro {
  border-color: var(--brand-soft);
  background: var(--brand-bg);
  color: var(--brand);
}

.pr-nav__count--no-data {
  border-color: var(--line);
  background: var(--bg-muted);
  color: var(--text-mute);
}

@media (max-width: 960px) {
  .pr-nav {
    top: 64px;
    z-index: 40;
    margin: 0 -12px;
    padding: 8px 12px;
    border-bottom: 1px solid var(--line);
    background: var(--bg);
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
    gap: 4px;
    overflow-x: auto;
    overscroll-behavior-x: contain;
    -webkit-overflow-scrolling: touch;
    scrollbar-width: thin;
    padding-bottom: 2px;
  }

  .pr-nav__item {
    flex: none;
  }

  .pr-nav__link {
    flex-direction: column;
    align-items: flex-start;
    justify-content: center;
    gap: 2px;
    min-height: 44px;
    padding: 5px 9px;
    border-color: var(--line);
    background: var(--surface);
    white-space: nowrap;
  }

  .pr-nav__label {
    font-size: var(--text-xs);
    overflow-wrap: normal;
  }

  .pr-nav__count {
    min-height: 18px;
    font-size: 10.5px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .pr-nav__link {
    transition: none;
  }
}
</style>
