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
  top: var(--header-h);
  min-width: 0;
}
.pr-nav__title {
  margin: 0 0 10px;
  color: var(--text-mute);
  font-family: var(--font-mono);
  font-size: 10.5px;
  font-weight: 500;
  letter-spacing: 0.08em;

}
.pr-nav__list {
  display: flex;
  flex-direction: column;
  gap: 0;
  margin: 0;
  padding: 0;
  list-style: none;
  border-top: 1px solid var(--line);
  counter-reset: navitem;
}
.pr-nav__item { min-width: 0; counter-increment: navitem; }
.pr-nav__link {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 34px;
  padding: 6px 8px 6px 28px;
  border: 0;
  border-bottom: 1px solid var(--line);
  border-radius: 0;
  color: var(--text-soft);
  font-size: 13px;
  line-height: 1.35;
  transition: background var(--dur-fast) ease, color var(--dur-fast) ease;
}
.pr-nav__link::before {
  content: counter(navitem, decimal-leading-zero);
  position: absolute;
  left: 2px;
  top: 9px;
  color: var(--text-mute);
  font-family: var(--font-mono);
  font-size: 9.5px;
  letter-spacing: 0.02em;
}
.pr-nav__link { transition: background var(--dur-fast) ease, color var(--dur-fast) ease, transform var(--dur-fast) var(--ease-out); }
.pr-nav__link:hover { background: var(--brand-bg); color: var(--brand); transform: translateX(2px); }
.pr-nav__link--active {
  background: var(--brand-bg);
  color: var(--brand-dark);
  font-weight: 600;
  box-shadow: inset 3px 0 0 var(--brand);
}
.pr-nav__link--active::before { color: var(--brand); }
.pr-nav__label { min-width: 0; overflow-wrap: anywhere; }
.pr-nav__count {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 22px;
  min-height: 19px;
  padding: 1px 5px;
  border: 1px solid var(--line);
  border-radius: var(--radius-xs);
  background: var(--surface);
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.pr-nav__count--has-data { border-color: var(--ok-border); background: var(--ok-bg); color: var(--ok); }
.pr-nav__count--unavailable { border-color: var(--bad-border); background: var(--bad-bg); color: var(--bad); }
.pr-nav__count--pro { border-color: var(--brass-border); background: var(--brass-bg); color: var(--brass); }
.pr-nav__count--no-data { border-color: var(--line); background: var(--bg-subtle); color: var(--text-soft); }

@media (max-width: 960px) {
  .pr-nav {
    top: var(--header-h);
    z-index: 40;
    margin: 0 -12px;
    padding: 8px 12px;
    border-top: 1px solid var(--line);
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
    border-top: 0;
    counter-reset: none;
  }
  .pr-nav__item { flex: none; border: 1px solid var(--line); background: var(--surface); }
  .pr-nav__link {
    flex-direction: column;
    align-items: flex-start;
    justify-content: center;
    gap: 2px;
    min-height: 44px;
    padding: 5px 10px;
    border: 0;
    white-space: nowrap;
    box-shadow: none;
  }
  .pr-nav__link::before { display: none; }
  .pr-nav__link--active { box-shadow: inset 0 -2px 0 var(--brand); background: var(--brand-bg); }
  .pr-nav__label { font-size: var(--text-xs); overflow-wrap: normal; }
  .pr-nav__count { min-height: 18px; font-size: 10px; }
}
@media (prefers-reduced-motion: reduce) {
  .pr-nav__link { transition: none; }
  .pr-nav__link:hover { transform: none; }
}
</style>
