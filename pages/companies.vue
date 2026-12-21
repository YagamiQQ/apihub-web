<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { SelectionFilters, SelectionItem, SelectionResponse, SelectionTab, SelectionUnavailable } from '~/utils/selection'
import {
  DEFAULT_FILTERS,
  SORT_OPTIONS,
  TAB_OPTIONS as subjectTypes,
  activeFilterCount,
  buildChips,
  cloneFilters,
  filtersFromUrlQuery,
  filtersToParams,
  filtersToUrlQuery,
  filtersWithoutChip,
  formatNumberRu,
  normalizeSelectionResponse,
  normalizeUnavailable,
} from '~/utils/selection'

useHead({
  title: 'Подбор компаний по фильтрам — ApiHub',
  meta: [
    {
      name: 'description',
      content:
        'Подбор российских юридических лиц по названию, ИНН, ОГРН, региону, ОКВЭД и статусу.',
    },
  ],
})

const route = useRoute()
const { accessToken } = useAuth()
const sessionVersion = ref(0)
watch(accessToken, () => { sessionVersion.value++ })
const router = useRouter()

const PAGE_LIMIT = 20
const TAB_OPTIONS = subjectTypes.filter(item => item.key === 'legal')
const appliedSort = ref('')

function pageFromQuery(query: Record<string, any>): number {
  const raw = Array.isArray(query.page) ? query.page[0] : query.page
  const parsed = Number.parseInt(String(raw ?? ''), 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1
}

const initialFilters = filtersFromUrlQuery(route.query as Record<string, any>)
initialFilters.type = 'legal'

const filters = ref<SelectionFilters>(initialFilters)
const draft = ref<SelectionFilters>(cloneFilters(initialFilters))
const searchInput = ref(initialFilters.q)
const sortValue = ref(`${initialFilters.sort}:${initialFilters.order}`)
const compact = ref(true)
const page = ref(pageFromQuery(route.query as Record<string, any>))

const response = ref<SelectionResponse | null>(null)
const items = ref<SelectionItem[]>([])
const picked = ref<string[]>([])
const returnPoint = useState<{ path: string; top: number; ids: string[]; compact: boolean; compare: boolean } | null>('selection:return', () => null)
onBeforeRouteLeave((to, from) => {
  returnPoint.value = (to.path.startsWith('/party/') || to.path === '/login') ? {
    path: from.fullPath, top: window.scrollY, ids: [...picked.value], compact: compact.value, compare: comparing.value,
  } : null
})
const comparing = ref(false)
const itemId = (row: SelectionItem) => String(row.ogrn || row.inn || '')
const chosen = computed(() => items.value.filter(row => picked.value.includes(itemId(row))))
const selectionNotice = ref('')
const snapshotFilters = computed(() => {
  const { limit, offset, ...params } = filtersToParams(filters.value, PAGE_LIMIT, 0)
  return params
})
const selecting = ref(false)
watch(snapshotFilters, (next,prev) => {
  if (picked.value.length && JSON.stringify(next) !== JSON.stringify(prev)) {
    clearPicked()
    selectionNotice.value = 'Условия изменились. Выбор компаний сброшен.'
  }
})
async function selectFiltered() {
  const seq = requestSeq
  const ids = new Set<string>()
  selecting.value = true
  try {
    for (let offset = 0; ; offset += 100) {
      const result = await $fetch<any>('/api/v1/party/selection', { query: filtersToParams(filters.value,100,offset), signal: controller?.signal, retry: 0 })
      if (seq !== requestSeq) return
      const batch = normalizeSelectionResponse(result)
      if (!batch.available || batch.counts_capped || batch.counts_mode === 'at_least' || batch.total !== total.value || !batch.items.length) throw new Error()
      for (const row of batch.items) ids.add(itemId(row))
      if (ids.has('') || ids.size !== offset + batch.items.length || ids.size > 500) throw new Error()
      if (ids.size === total.value) break
      if (batch.items.length < 100 || ids.size > total.value) throw new Error()
    }
    if (items.value.some(row => !ids.has(itemId(row)))) throw new Error()
    picked.value = [...ids]
    comparing.value = false
    selectionNotice.value = `Выбраны все компании: ${ids.size}. Снимите отметки у исключений.`
  } catch {
    if (seq === requestSeq) selectionNotice.value = 'Не удалось подтвердить полный состав. Выбор сохранён. Уточните фильтры.'
  } finally { selecting.value = false }
}
const compareHint = computed(() => {
  const n = picked.value.length
  if (n > 10) return `Выбрано: ${n}. Для расширенного сравнения оставьте до 10 компаний.`
  if (n === 0) return 'Отметьте «В сравнение» у двух или более компаний — покажем их показатели рядом.'
  if (n === 1) return 'Выбрано: 1. Отметьте ещё хотя бы одну компанию, чтобы сравнить.'
  if (comparing.value) return `Выбрано: ${n}. Сравнение открыто ниже.`
  return `Выбрано: ${n}. Нажмите «Сравнить», чтобы увидеть показатели рядом.`
})
function togglePick(id: string) {
  selectionNotice.value = ''
  picked.value = picked.value.includes(id) ? picked.value.filter(value => value !== id) : [...picked.value, id]
  comparing.value = comparing.value && picked.value.length >= 2
}
function toggleAll() {
  selectionNotice.value = ''
  const ids = items.value.map(itemId)
  picked.value = chosen.value.length === items.value.length ? picked.value.filter(id => !ids.includes(id)) : [...new Set([...picked.value, ...ids])]
  comparing.value = false
}
function clearPicked() {
  picked.value = []
  comparing.value = false
  selectionNotice.value = ''
}
const loading = ref(true)
const error = ref('')
const unavailable = ref<SelectionUnavailable[]>(normalizeUnavailable(null))
const drawerOpen = ref(false)
const filterButtonRef = ref<HTMLButtonElement | null>(null)
const drawerRef = ref<HTMLElement | null>(null)
const sidebar = ref<HTMLElement | null>(null)
function fitSidebar() {
  const panel = sidebar.value
  if (!panel?.offsetWidth) return
  const top = `${Math.ceil(panel.getBoundingClientRect().top)}px`
  if (panel.style.getPropertyValue('--panel-top') !== top) panel.style.setProperty('--panel-top', top)
}

const activeCount = computed(() => activeFilterCount(filters.value))
const chips = computed(() => buildChips(filters.value))
const total = computed(() => response.value?.total ?? items.value.length)
const totalAll = computed(() => response.value?.total_all ?? total.value)
const counts = computed(() => response.value?.counts ?? { all: 0, legal: 0, individual: 0, ip: 0 })
const countsEstimated = computed(() => response.value?.counts_mode === 'estimated')
const isInitialLoading = computed(() => loading.value && items.value.length === 0)
const totalPages = computed(() => {
  if (response.value?.total_pages && response.value.total_pages > 0) return response.value.total_pages
  const t = total.value
  return t > 0 ? Math.ceil(t / PAGE_LIMIT) : 0
})
const shownFrom = computed(() => (total.value > 0 && items.value.length ? (page.value - 1) * PAGE_LIMIT + 1 : 0))
const shownTo = computed(() => Math.min(total.value, (page.value - 1) * PAGE_LIMIT + items.value.length))

function formatCount(value: number): string {
  if (response.value?.counts_capped || response.value?.counts_mode === 'at_least') return `не менее ${formatNumberRu(value)}`
  return `${countsEstimated.value ? '≈ ' : ''}${formatNumberRu(value)}`
}

type PageToken = number | 'start-ellipsis' | 'end-ellipsis'
const pageTokens = computed<PageToken[]>(() => {
  const last = totalPages.value
  const current = page.value
  if (last <= 1) return []
  const wanted = new Set<number>([1, current - 1, current, current + 1])
  if (current <= 3) for (let i = 2; i <= Math.min(5, last); i++) wanted.add(i)
  if (current >= last - 2) for (let i = Math.max(1, last - 4); i < last; i++) wanted.add(i)
  const pages = Array.from(wanted).filter(n => n >= 1 && n <= last).sort((a, b) => a - b)
  const tokens: PageToken[] = []
  let prev = 0
  for (const n of pages) {
    if (prev && n - prev > 1) tokens.push(prev === 1 ? 'start-ellipsis' : 'end-ellipsis')
    tokens.push(n)
    prev = n
  }
  if (pages.length) {
    const lastPage = pages[pages.length - 1]
    if (last - lastPage > 1) tokens.push('end-ellipsis')
  } else {
    tokens.push(1, 'end-ellipsis', last)
  }
  return tokens
})

const sortOptions = computed(() => {
  const list = [...SORT_OPTIONS]
  if (!list.some(o => `${o.key}:${o.order}` === sortValue.value)) {
    list.unshift({ key: filters.value.sort, order: filters.value.order, label: 'По умолчанию' })
  }
  return list
})

const resultSummary = computed(() => {
  if (loading.value && !response.value) return 'Ищем подходящие компании…'
  if (filters.value.type !== 'all' && totalAll.value > total.value) {
    return `Найдено: ${formatCount(total.value)} из ${formatCount(totalAll.value)}`
  }
  return `Найдено: ${formatCount(total.value)}`
})

const hasAnyCriteria = computed(() => Boolean(filters.value.q.trim() || activeCount.value > 0))

function tabCount(tab: SelectionTab): number {
  if (tab === 'all') return counts.value.all
  if (tab === 'legal') return counts.value.legal
  if (tab === 'individual') return counts.value.individual
  return counts.value.ip
}

let requestSeq = 0
let controller: AbortController | null = null

async function fetchResults() {
  const seq = ++requestSeq
  loading.value = true
  response.value = null
  appliedSort.value = ''
  error.value = ''
  items.value = []
  controller?.abort()
  const activeController = new AbortController()
  controller = activeController
  const safePage = Math.max(1, page.value)
  const offset = (safePage - 1) * PAGE_LIMIT
  const params = filtersToParams(filters.value, PAGE_LIMIT, offset)
  const query = new URLSearchParams(params).toString()

  const timeout = window.setTimeout(() => activeController.abort(), 20000)
  try {
    const res = await fetch(`/api/v1/party/selection?${query}`, {
      headers: { Accept: 'application/json' },
      signal: activeController.signal,
    })
    if (seq !== requestSeq) return
    if (!res.ok) {
      const reasons: Record<number, string> = {
        400: 'Проверьте значения фильтров или сбросьте их.',
        401: 'Сеанс завершён. Войдите в аккаунт и повторите подбор.',
        402: 'Лимит подбора исчерпан. Проверьте условия тарифа.',
        403: 'У этого аккаунта нет доступа к подбору.',
        404: 'Сервис подбора не найден. Обратитесь в поддержку.',
        429: 'Слишком много запросов. Повторите подбор позже.',
        503: 'Источник временно недоступен. Повторите подбор позже.',
      }
      error.value = reasons[res.status] || 'Не удалось получить список компаний. Попробуйте ещё раз через минуту.'
      return
    }
    const json = await res.json()
    if (seq !== requestSeq) return
    const normalized = normalizeSelectionResponse(json)
    if (!normalized.available || !Array.isArray((json.data ?? json)?.items)) {
      error.value = 'Источник подбора недоступен. Повторите попытку позже.'
      return
    }
    const meta = json.data ?? json
    const actual = SORT_OPTIONS.find(option => option.key === meta.sort_applied && (meta.sort_degraded || option.order === filters.value.order))
    if (meta.sort_degraded || (meta.sort_applied && meta.sort_applied !== filters.value.sort)) {
      const fallback: Record<string, string> = {
        okved: 'по основному ОКВЭД (по возрастанию)',
        region: 'по коду региона (по возрастанию)',
        subject_key: 'по идентификатору организации (по возрастанию)',
      }
      const label = actual?.label || fallback[meta.sort_applied]
      appliedSort.value = label ? `Фактическая сортировка: ${label}` : 'Выбранная сортировка недоступна.'
    }
    if (Array.isArray(meta.unavailable_filters) && normalized.unavailable_filters.some(item =>
      Object.keys(params).some(key => key === item.key || key.startsWith(`${item.key}_`)))) {
      error.value = 'Одно из условий недоступно. Уберите его и повторите подбор.'
      return
    }
    response.value = normalized
    unavailable.value = normalized.unavailable_filters
    items.value = normalized.items
  } catch (err: any) {
    if (seq !== requestSeq) return
    if (err?.name === 'AbortError') {
      error.value = 'Запрос выполнялся слишком долго. Проверьте подключение и повторите попытку.'
    } else {
      error.value = 'Не удалось получить список компаний. Попробуйте ещё раз через минуту.'
    }
  } finally {
    window.clearTimeout(timeout)
    if (seq === requestSeq) {
      loading.value = false
    }
  }
}

function syncUrl() {
  const nextQuery: Record<string, string> = { ...filtersToUrlQuery(filters.value) }
  if (page.value > 1) nextQuery.page = String(page.value)
  const currentQuery = filtersToUrlQuery(filtersFromUrlQuery(route.query as Record<string, any>))
  const currentPagesQuery: Record<string, string> = { ...currentQuery }
  const currentPage = pageFromQuery(route.query as Record<string, any>)
  if (currentPage > 1) currentPagesQuery.page = String(currentPage)
  if (JSON.stringify(nextQuery) === JSON.stringify(currentPagesQuery)) return
  router.push({ path: '/companies', query: nextQuery }).catch(() => {})
}

function scrollToResults() {
  if (!import.meta.client) return
  nextTick(() => {
    const el = document.querySelector<HTMLElement>('.cs-results')
    if (!el) return
    const top = el.getBoundingClientRect().top + window.scrollY - 12
    window.scrollTo({ top: Math.max(0, top), behavior: 'auto' })
  })
}

function applyDraft() {
  selectionNotice.value = ''
  filters.value = cloneFilters(draft.value)
  sortValue.value = `${filters.value.sort}:${filters.value.order}`
  page.value = 1
  syncUrl()
  void fetchResults()
  if (drawerOpen.value) closeDrawer()
}

function resetFilters() {
  selectionNotice.value = 'Фильтры сброшены. Поисковый запрос и сортировка сохранены.'
  const next: SelectionFilters = {
    ...cloneFilters(DEFAULT_FILTERS),
    q: filters.value.q,
    type: filters.value.type,
    sort: filters.value.sort,
    order: filters.value.order,
  }
  filters.value = next
  draft.value = cloneFilters(next)
  page.value = 1
  syncUrl()
  void fetchResults()
}

function resetAll() {
  selectionNotice.value = 'Поиск и фильтры сброшены.'
  const next: SelectionFilters = cloneFilters(DEFAULT_FILTERS)
  next.type = 'legal'
  filters.value = next
  draft.value = cloneFilters(next)
  searchInput.value = ''
  sortValue.value = `${next.sort}:${next.order}`
  page.value = 1
  syncUrl()
  void fetchResults()
}

function removeChip(key: string) {
  const next = filtersWithoutChip(filters.value, key)
  filters.value = next
  draft.value = cloneFilters(next)
  page.value = 1
  syncUrl()
  void fetchResults()
}

function selectTab(tab: SelectionTab) {
  if (filters.value.type === tab) return
  filters.value = { ...filters.value, type: tab }
  draft.value = { ...draft.value, type: tab }
  page.value = 1
  syncUrl()
  void fetchResults()
}

function onTabsKeydown(event: KeyboardEvent, index: number) {
  if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return
  event.preventDefault()
  let nextIndex = index
  if (event.key === 'ArrowRight') nextIndex = (index + 1) % TAB_OPTIONS.length
  else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + TAB_OPTIONS.length) % TAB_OPTIONS.length
  else if (event.key === 'Home') nextIndex = 0
  else if (event.key === 'End') nextIndex = TAB_OPTIONS.length - 1
  const nextTab = TAB_OPTIONS[nextIndex]
  selectTab(nextTab.key)
  nextTick(() => {
    const el = document.getElementById(`cs-tab-${nextTab.key}`)
    el?.focus()
  })
}

function onSortChange(event: Event) {
  const value = (event.target as HTMLSelectElement).value
  sortValue.value = value
  const [sort, order] = value.split(':')
  filters.value = { ...filters.value, sort: sort || 'name', order: order === 'asc' ? 'asc' : 'desc' }
  draft.value = { ...draft.value, sort: filters.value.sort, order: filters.value.order }
  page.value = 1
  syncUrl()
  void fetchResults()
}

function submitSearch() {
  const q = searchInput.value.trim()
  if (filters.value.q === q) return
  filters.value = { ...filters.value, q }
  draft.value = { ...draft.value, q }
  page.value = 1
  syncUrl()
  void fetchResults()
}

function clearSearch() {
  searchInput.value = ''
  if (!filters.value.q) return
  filters.value = { ...filters.value, q: '' }
  draft.value = { ...draft.value, q: '' }
  page.value = 1
  syncUrl()
  void fetchResults()
}

function goToPage(target: number) {
  if (loading.value) return
  const last = Math.max(1, totalPages.value)
  const next = Math.min(Math.max(1, Math.floor(target)), last)
  if (next === page.value) return
  page.value = next
  syncUrl()
  scrollToResults()
  void fetchResults()
}

function openDrawer() {
  draft.value = cloneFilters(filters.value)
  drawerOpen.value = true
  nextTick(() => {
    const first = drawerRef.value?.querySelector<HTMLElement>('select, input, button:not([disabled])')
    first?.focus()
  })
}

function closeDrawer(restoreFocus = true) {
  if (JSON.stringify(filters.value) !== JSON.stringify(draft.value)) selectionNotice.value = 'Изменения фильтров отменены.'
  draft.value = cloneFilters(filters.value)
  drawerOpen.value = false
  if (restoreFocus) nextTick(() => filterButtonRef.value?.focus())
}

function onDrawerKeydown(event: KeyboardEvent) {
  if ((event.target as HTMLElement).closest('dialog')) return
  if (event.key === 'Escape') {
    event.preventDefault()
    closeDrawer()
    return
  }
  if (event.key !== 'Tab' || !drawerRef.value) return
  const nodes = Array.from(
    drawerRef.value.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled])'),
  ).filter(el => el.offsetParent !== null)
  if (!nodes.length) return
  const first = nodes[0]
  const last = nodes[nodes.length - 1]
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first.focus()
  }
}

watch(drawerOpen, (open) => {
  if (import.meta.client) document.body.style.overflow = open ? 'hidden' : ''
})

watch(() => route.query, (query) => {
  const next = filtersFromUrlQuery(query as Record<string, any>)
  next.type = 'legal'
  const nextPage = pageFromQuery(query as Record<string, any>)
  if (JSON.stringify(filtersToUrlQuery(next)) === JSON.stringify(filtersToUrlQuery(filters.value))
    && nextPage === page.value) return
  filters.value = next
  draft.value = cloneFilters(next)
  searchInput.value = next.q
  sortValue.value = `${next.sort}:${next.order}`
  page.value = nextPage
  void fetchResults()
}, { deep: true })

onMounted(() => {
  fitSidebar()
  window.addEventListener('resize', fitSidebar)
  window.addEventListener('scroll', fitSidebar, { passive: true })
  const saved = returnPoint.value
  returnPoint.value = null
  if (saved?.path !== route.fullPath) {
    void fetchResults()
    return
  }
  picked.value = saved.ids
  compact.value = saved.compact
  comparing.value = saved.compare
  const pending = fetchResults()
  const seq = requestSeq
  void pending.then(async () => {
    await nextTick()
    requestAnimationFrame(() => {
      if (requestSeq === seq && !error.value) window.scrollTo({ top: saved.top, behavior: 'instant' })
    })
  })
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', fitSidebar)
  window.removeEventListener('scroll', fitSidebar)
  controller?.abort()
  requestSeq++
  if (import.meta.client) document.body.style.overflow = ''
})
</script>

<template>
  <div class="cs-page">
    <div class="container">
      <header class="cs-hero">
        <h1 class="cs-hero__title">Подбор компаний</h1>
        <p class="cs-hero__lead">
          Выберите регион, вид деятельности и финансовые показатели.
        </p>

        <form class="cs-search" role="search" @submit.prevent="submitSearch">
          <label for="cs-search-input" class="visually-hidden">Поиск компаний по названию, ИНН, ОГРН или адресу</label>
          <span class="cs-search__icon" aria-hidden="true">
            <UIcon name="i-lucide-search" />
          </span>
          <input
            id="cs-search-input"
            v-model="searchInput"
            class="cs-search__input cs-input"
            type="search"
            name="q"
            autocomplete="off"
            placeholder="Название, ИНН, ОГРН или адрес"
          >
          <button
            v-if="searchInput"
            type="button"
            class="cs-search__clear"
            aria-label="Очистить поисковую строку"
            @click="clearSearch"
          >
            <UIcon name="i-lucide-x" aria-hidden="true" />
          </button>
          <button type="submit" class="cs-search__submit">
            <UIcon name="i-lucide-search" aria-hidden="true" />
            <span>Найти</span>
          </button>
        </form>
      </header>

      <div class="cs-layout">
        <aside class="cs-sidebar" aria-label="Фильтры подбора">
          <div ref="sidebar" class="cs-sidebar__sticky">
            <CompanySelectionFilters
              v-model="draft"
              id-prefix="cs-desktop"
              :active-count="activeCount"
              @apply="applyDraft"
              @reset="resetFilters"
            />
          </div>
        </aside>

        <section class="cs-results" aria-labelledby="cs-results-title">
          <h2 id="cs-results-title" class="visually-hidden">Результаты подбора</h2>

          <div v-if="TAB_OPTIONS.length > 1" class="cs-tabs" role="tablist" aria-label="Тип организации">
            <button
              v-for="(tab, index) in TAB_OPTIONS"
              :id="`cs-tab-${tab.key}`"
              :key="tab.key"
              type="button"
              role="tab"
              class="cs-tab"
              :class="{ 'cs-tab--active': filters.type === tab.key }"
              :aria-selected="filters.type === tab.key"
              :tabindex="filters.type === tab.key ? 0 : -1"
              :aria-controls="`cs-tabpanel-${tab.key}`"
              @click="selectTab(tab.key)"
              @keydown="onTabsKeydown($event, index)"
            >
              <span class="cs-tab__label">{{ tab.label }}</span>
              <span class="cs-tab__count" aria-hidden="true">{{ formatCount(tabCount(tab.key)) }}</span>
              <span class="visually-hidden">, найдено {{ formatCount(tabCount(tab.key)) }}</span>
            </button>
          </div>

          <div class="cs-toolbar">
            <p class="cs-toolbar__summary" aria-live="polite">{{ error ? 'Результаты недоступны' : resultSummary }}</p>

            <div class="cs-toolbar__controls">
              <div class="view-mode" role="group" aria-label="Вид результатов">
                <button type="button" aria-label="Список" title="Список" :aria-pressed="compact" @click="compact=true"><UIcon name="i-lucide-list" /></button>
                <button type="button" aria-label="Карточки" title="Карточки" :aria-pressed="!compact" @click="compact=false"><UIcon name="i-lucide-panels-top-left" /></button>
              </div>
              <div class="cs-sort">
                <label for="cs-sort-select" class="cs-sort__label">Сортировка</label>
                <select
                  id="cs-sort-select"
                  class="cs-sort__select"
                  aria-label="Сортировка"
                  :value="sortValue"
                  @change="onSortChange"
                >
                  <option v-for="opt in sortOptions" :key="`${opt.key}:${opt.order}`" :value="`${opt.key}:${opt.order}`">
                    {{ opt.label }}
                  </option>
                </select>
              </div>

              <button
                ref="filterButtonRef"
                type="button"
                class="cs-filters-btn"
                :class="{ 'cs-filters-btn--open': drawerOpen }"
                aria-controls="cs-mobile-filters"
                :aria-expanded="drawerOpen"
                @click="openDrawer"
              >
                <UIcon name="i-lucide-sliders-horizontal" aria-hidden="true" />
                <span>Фильтры</span>
                <span v-if="activeCount > 0" class="cs-filters-btn__badge" aria-label="Активных фильтров">
                  {{ activeCount }}
                </span>
              </button>
            </div>
          </div>

          <p v-if="appliedSort" role="status">{{ appliedSort }}</p>
          <p v-if="selectionNotice" role="status">{{ selectionNotice }}</p>
          <div v-if="chips.length" class="cs-chips" aria-label="Активные фильтры">
            <button
              v-for="chip in chips"
              :key="chip.key"
              type="button"
              class="cs-chip"
              :aria-label="`Убрать фильтр: ${chip.label} — ${chip.value}`"
              @click="removeChip(chip.key)"
            >
              <span class="cs-chip__label">{{ chip.label }}:</span>
              <span class="cs-chip__value">{{ chip.value }}</span>
              <UIcon name="i-lucide-x" class="cs-chip__x" aria-hidden="true" />
            </button>
            <button type="button" class="cs-chips__reset" @click="resetAll">
              Сбросить всё
            </button>
          </div>

          <div
            :id="`cs-tabpanel-${filters.type}`"
            class="cs-panel"
            :role="TAB_OPTIONS.length > 1 ? 'tabpanel' : undefined"
            :aria-labelledby="TAB_OPTIONS.length > 1 ? `cs-tab-${filters.type}` : undefined"
            :aria-busy="loading"
          >
            <div v-if="isInitialLoading" class="cs-skeleton" role="status" aria-live="polite">
              <span class="visually-hidden">Загрузка результатов подбора…</span>
              <LoadingSkeleton
                v-for="n in 4"
                :key="n"
                variant="card"
                :rows="4"
                label="Загрузка карточки компании"
              />
            </div>

            <ErrorState
              v-else-if="error"
              title="Не удалось загрузить подбор компаний"
              :message="error"
              @retry="fetchResults()"
            />

            <EmptyState
              v-else-if="!loading && !items.length"
              title="Ничего не найдено"
              :description="hasAnyCriteria
                ? 'Попробуйте изменить запрос или снять часть фильтров — по выбранным условиям компаний нет.'
                : 'В реестре пока нет записей для отображения.'"
              icon="i-lucide-search-x"
            >
              <button v-if="hasAnyCriteria" type="button" class="cs-empty-btn" @click="resetAll">
                <UIcon name="i-lucide-rotate-ccw" aria-hidden="true" />
                Сбросить фильтры и поиск
              </button>
            </EmptyState>

            <template v-else>
              <div v-if="items.length" class="cs-select" role="group" aria-label="Выбор компаний для сравнения">
                <div class="cs-select__info">
                  <label class="cs-select__all">
                    <input
                      type="checkbox"
                      :checked="chosen.length === items.length && items.length > 0"
                      :indeterminate="chosen.length > 0 && chosen.length < items.length"
                      :disabled="selecting"
                      @change="toggleAll"
                    >
                    <span>Выбрать все на странице</span>
                  </label>
                  <p class="cs-select__hint" aria-live="polite">{{ compareHint }}</p>
                  <button v-if="total <= 500 && !response?.counts_capped && response?.counts_mode !== 'at_least'" class="cs-select__btn cs-select__btn--ghost" :disabled="selecting" @click="selectFiltered">{{ selecting ? 'Проверяем состав…' : 'Выбрать все по фильтрам' }}</button>
                  <p v-else class="cs-select__hint">Для выбора всех уточните условия до 500 компаний.</p>
                </div>
                <div class="cs-select__actions">
                  <button
                    type="button"
                    class="cs-select__btn cs-select__btn--primary"
                    :disabled="selecting || picked.length < 2 || (picked.length > 10 && chosen.length < 2)"
                    :aria-expanded="comparing && picked.length >= 2"
                    aria-controls="cs-comparison"
                    @click="comparing = !comparing"
                  >
                    <UIcon name="i-lucide-columns-3" aria-hidden="true" />
                    <span>{{ comparing && picked.length >= 2 ? 'Скрыть сравнение' : 'Сравнить' }}</span>
                  </button>
                  <button
                    v-if="picked.length"
                    :disabled="selecting"
                    type="button"
                    class="cs-select__btn cs-select__btn--ghost"
                    @click="clearPicked"
                  >
                    Снять выбор
                  </button>
                </div>
              </div>
              <LazyWorkspaceActions v-if="picked.length" :key="`${sessionVersion}:${picked.join(',')}`" :ids="picked" :filters="snapshotFilters" />
              <section
                v-if="comparing && picked.length >= 2"
                id="cs-comparison"
                class="cs-compare"
                aria-labelledby="cs-compare-title"
              >
                <header class="cs-compare__head">
                  <div>
                    <h3 id="cs-compare-title" class="cs-compare__title">Сравнение компаний</h3>
                    <p class="cs-compare__lead">Показатели выбранных компаний рядом. Прокрутите таблицу по горизонтали, если колонок много.</p>
                  </div>
                  <button type="button" class="cs-compare__close" @click="comparing = false">
                    <UIcon name="i-lucide-x" aria-hidden="true" />
                    <span>Скрыть</span>
                  </button>
                </header>
                <template v-if="chosen.length >= 2">
                  <h4 class="font-semibold px-4">По данным текущей страницы · {{ chosen.length }} из {{ picked.length }}</h4>
                  <div class="cs-compare__scroll" tabindex="0" role="region" aria-label="Сравнение на странице">
                    <table class="cs-compare__table">
                      <thead><tr><th scope="col">Показатель</th><th v-for="row in chosen" :key="itemId(row)" scope="col">{{ row.name || itemId(row) }}</th></tr></thead>
                      <tbody>
                        <tr v-for="(label,key) in { inn:'ИНН',ogrn:'ОГРН',region_name:'Регион',okved:'ОКВЭД',revenue_year:'Год отчётности',revenue:'Выручка, ₽',profit:'Прибыль, ₽',employees:'Сотрудники' }" :key="key">
                          <th scope="row">{{ label }}</th>
                          <td v-for="row in chosen" :key="itemId(row)">{{ row[key] == null || row[key] === '' ? 'Нет данных' : row[key].toLocaleString('ru-RU') }}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </template>
                <div v-if="picked.length <= 10" class="mt-4">
                  <h4 class="font-semibold px-4">Расширенное сравнение · все выбранные компании</h4>
                  <LazyWorkspaceCompare :key="`${sessionVersion}:${picked.join(',')}`" :ids="picked" />
                </div>
              </section>
              <ul class="cs-list">
                <li
                  v-for="item in items"
                  :key="`${item.inn}-${item.ogrn}`"
                  class="cs-list__item"
                  :class="{ 'cs-list__item--picked': picked.includes(itemId(item)) }"
                >
                  <label class="cs-pick">
                    <input
                      type="checkbox"
                      :checked="picked.includes(itemId(item))"
                      :disabled="selecting"
                      :aria-label="`В сравнение: ${item.name || item.inn || item.ogrn}`"
                      @change="togglePick(itemId(item))"
                    >
                    <span class="cs-pick__label">В сравнение</span>
                  </label>
                  <CompanySelectionCard :item="item" :compact="compact" />
                </li>
              </ul>

              <nav v-if="total > 0" class="cs-pagination" aria-label="Пагинация результатов">
                <p class="cs-pagination__count">
                  Показано {{ formatNumberRu(shownFrom) }}–{{ formatNumberRu(shownTo) }} из {{ formatCount(total) }}
                </p>
                <div v-if="totalPages > 1" class="cs-pagination__controls">
                  <button
                    type="button"
                    class="cs-pagination__btn cs-pagination__btn--icon"
                    :disabled="loading || page <= 1"
                    aria-label="В начало"
                    title="В начало"
                    @click="goToPage(1)"
                  >
                    <UIcon name="i-lucide-chevrons-left" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    class="cs-pagination__btn cs-pagination__btn--nav"
                    aria-label="Назад, предыдущая страница"
                    :disabled="loading || page <= 1"
                    @click="goToPage(page - 1)"
                  >
                    <UIcon name="i-lucide-chevron-left" aria-hidden="true" />
                    <span>Назад</span>
                  </button>
                  <template v-for="(token, index) in pageTokens" :key="`${token}-${index}`">
                    <span v-if="typeof token === 'string'" class="cs-pagination__dots" aria-hidden="true">…</span>
                    <button
                      v-else
                      type="button"
                      class="cs-pagination__btn cs-pagination__btn--num"
                      :class="{ 'cs-pagination__btn--active': token === page }"
                      :aria-current="token === page ? 'page' : undefined"
                      :aria-label="`Страница ${token}`"
                      :disabled="loading && token !== page"
                      @click="goToPage(token)"
                    >
                      {{ formatNumberRu(token) }}
                    </button>
                  </template>
                  <button
                    type="button"
                    class="cs-pagination__btn cs-pagination__btn--nav"
                    aria-label="Вперёд, следующая страница"
                    :disabled="loading || page >= totalPages"
                    @click="goToPage(page + 1)"
                  >
                    <span>Вперёд</span>
                    <UIcon name="i-lucide-chevron-right" aria-hidden="true" />
                  </button>
                </div>
                <p v-if="totalPages > 1" class="cs-pagination__status">
                  Страница {{ formatNumberRu(page) }} из {{ formatNumberRu(totalPages) }}
                </p>
              </nav>
            </template>
          </div>

          <p class="cs-disclaimer">
            Не является официальной выпиской из ЕГРЮЛ/ЕГРИП. Сведения предоставляются
            «как есть» с указанием источника и даты; проверяйте актуальность в первоисточниках.
          </p>
        </section>
      </div>
    </div>

    <Teleport to="body">
      <Transition name="cs-drawer">
        <div v-if="drawerOpen" class="cs-drawer">
          <div class="cs-drawer__backdrop" @click="closeDrawer()" />
          <div
            id="cs-mobile-filters"
            ref="drawerRef"
            class="cs-drawer__panel"
            role="dialog"
            aria-modal="true"
            aria-label="Фильтры подбора компаний"
            @keydown="onDrawerKeydown"
          >
            <div class="cs-drawer__head">
              <h2 class="cs-drawer__title">Фильтры</h2>
              <button
                type="button"
                class="cs-drawer__close"
                aria-label="Закрыть фильтры"
                @click="closeDrawer()"
              >
                <UIcon name="i-lucide-x" aria-hidden="true" />
              </button>
            </div>
            <div class="cs-drawer__body">
              <CompanySelectionFilters
                v-model="draft"
                id-prefix="cs-mobile"
                :active-count="activeCount"
                @apply="applyDraft"
                @reset="resetFilters"
              />
            </div>
          </div>
        </div>
      </Transition>
    </Teleport>
  </div>
</template>

<style scoped>
.cs-page {
  padding: 24px 0 56px;
  background: var(--bg);
}

.cs-hero {
  margin-bottom: 20px;
  padding: 24px 26px;
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  background: var(--surface);
  box-shadow: var(--shadow-xs);
}

.cs-hero__eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin: 0 0 6px;
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 500;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--brand);
}

.cs-hero__eyebrow .iconify,
.cs-hero__eyebrow :deep(svg) {
  width: 14px;
  height: 14px;
}

.cs-hero__title {
  margin: 0;
  font-family: var(--font-sans);
  font-size: clamp(26px, 3vw, 34px);
  font-weight: 700;
  line-height: 1.15;
  letter-spacing: -0.02em;
  color: var(--text);
}

.cs-hero__lead {
  max-width: 72ch;
  margin: 8px 0 16px;
  font-size: 14.5px;
  line-height: 1.55;
  color: var(--text-soft);
}

.cs-search {
  display: flex;
  align-items: center;
  gap: 8px;
  position: relative;
  max-width: 820px;
}

.cs-search__icon {
  position: absolute;
  left: 13px;
  top: 50%;
  transform: translateY(-50%);
  display: inline-flex;
  color: var(--text-mute);
  pointer-events: none;
}

.cs-search__icon .iconify,
.cs-search__icon :deep(svg) {
  width: 18px;
  height: 18px;
}

.cs-search__input {
  flex: 1;
  min-width: 0;
  min-height: 48px;
  height: 48px;
  padding: 0 44px 0 40px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-md);
  background: var(--surface);
  color: var(--text);
  font-family: var(--font-sans);
  font-size: 15px;
}

.cs-search__input::placeholder {
  color: var(--text-mute);
}

.cs-search__input:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 1px;
  border-color: var(--brand);
}

.cs-search__input::-webkit-search-cancel-button {
  display: none;
}

.cs-search__clear {
  position: absolute;
  right: 104px;
  top: 50%;
  transform: translateY(-50%);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-mute);
  cursor: pointer;
}

.cs-search__clear:hover {
  background: var(--bg-subtle);
  color: var(--text);
}

.cs-search__clear .iconify,
.cs-search__clear :deep(svg) {
  width: 17px;
  height: 17px;
}

.cs-search__submit {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-height: 48px;
  padding: 0 20px;
  border: 1px solid var(--brand-dark);
  border-radius: var(--radius-md);
  background: var(--brand);
  color: var(--on-brand);
  font-family: var(--font-sans);
  font-size: 14.5px;
  font-weight: 600;
  cursor: pointer;
  touch-action: manipulation;
  transition: background var(--dur-fast) ease;
}

.cs-search__submit:hover {
  background: var(--brand-hover);
}

.cs-search__submit .iconify,
.cs-search__submit :deep(svg) {
  width: 17px;
  height: 17px;
}

.cs-layout {
  display: grid;
  grid-template-columns: 292px minmax(0, 1fr);
  gap: 20px;
  align-items: start;
}

.cs-sidebar {
  min-width: 0;
  align-self: stretch;
}

.cs-sidebar__sticky {
  position: sticky;
  top: calc(var(--header-h) + 14px);
  max-height: max(240px, calc(100dvh - max(var(--panel-top, 230px), var(--header-h) + 14px) - 14px));
  scroll-padding-bottom: 80px;
  overflow-y: auto;
  padding: 16px;
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  background: var(--surface);
  box-shadow: var(--shadow-xs);
  scrollbar-width: thin;
}

.cs-select {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 16px;
  margin-bottom: 12px;
  padding: 12px 16px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--surface);
}
.cs-select__info {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.cs-select__all {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  cursor: pointer;
  font-size: 14px;
  font-weight: 600;
  color: var(--text);
}
.cs-select__all input,
.cs-pick input {
  flex: none;
  width: 20px;
  height: 20px;
  margin: 0;
  accent-color: var(--brand);
  cursor: pointer;
}
.cs-select__hint {
  margin: 0;
  font-size: 13px;
  line-height: 1.4;
  color: var(--text-soft);
}
.cs-select__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.cs-select__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 44px;
  padding: 0 14px;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  font-family: var(--font-sans);
  font-size: 13.5px;
  font-weight: 600;
  cursor: pointer;
  touch-action: manipulation;
}
.cs-select__btn--primary {
  border-color: var(--brand-dark);
  background: var(--brand);
  color: var(--on-brand);
}
.cs-select__btn--primary:hover:not(:disabled) {
  background: var(--brand-hover);
}
.cs-select__btn--primary:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.cs-select__btn--ghost {
  border-color: var(--line-strong);
  background: transparent;
  color: var(--text);
}
.cs-select__btn--ghost:hover {
  border-color: var(--brand);
  color: var(--brand);
}
.cs-select__btn:focus-visible,
.cs-compare__close:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}
.cs-select__btn .iconify,
.cs-select__btn :deep(svg) {
  width: 16px;
  height: 16px;
}
.cs-compare {
  margin-bottom: 16px;
  padding: 0;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--surface);
  overflow: hidden;
}
.cs-compare__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
  padding: 14px 16px;
  border-bottom: 1px solid var(--line);
}
.cs-compare__title {
  margin: 0;
  font: 600 18px/1.3 var(--font-display);
  color: var(--desk-ink);
}
.cs-compare__lead {
  margin: 4px 0 0;
  font-size: 12.5px;
  color: var(--text-mute);
}
.cs-compare__close {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 44px;
  padding: 0 12px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text);
  font-family: var(--font-sans);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}
.cs-compare__close:hover {
  border-color: var(--brand);
  color: var(--brand);
}
.cs-compare__close .iconify,
.cs-compare__close :deep(svg) {
  width: 16px;
  height: 16px;
}
.cs-compare__scroll {
  overflow-x: auto;
  max-width: 100%;
}
.cs-compare__table {
  width: 100%;
  border-collapse: collapse;
  font-size: 14px;
}
.cs-compare__table th,
.cs-compare__table td {
  min-width: 150px;
  padding: 10px 14px;
  text-align: left;
  vertical-align: top;
  border-bottom: 1px solid var(--line);
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;
}
.cs-compare__table thead th {
  background: var(--bg-subtle);
  font-size: 13px;
  font-weight: 600;
  color: var(--desk-ink);
}
.cs-compare__table tbody th {
  position: sticky;
  left: 0;
  z-index: 1;
  min-width: 130px;
  background: var(--surface);
  font-size: 12px;
  font-weight: 600;
  color: var(--text-mute);
}
.cs-compare__table tbody tr:last-child th,
.cs-compare__table tbody tr:last-child td {
  border-bottom: 0;
}
.cs-list__item {
  display: grid;
  grid-template-columns: 148px minmax(0, 1fr);
  align-items: start;
  background: var(--surface);
}
.cs-pick {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  padding: 14px 10px 14px 16px;
  cursor: pointer;
  font-size: 13px;
  line-height: 1.25;
  color: var(--text-soft);
  user-select: none;
}
.cs-pick:hover .cs-pick__label,
.cs-pick:has(input:checked) .cs-pick__label {
  color: var(--brand);
  font-weight: 600;
}
.cs-list__item--picked :deep(.csc) {
  border-left-color: var(--brand);
  background: #f7f9ff;
}
@media (max-width: 640px) {
  .cs-select {
    padding: 10px 12px;
  }
  .cs-select__actions {
    width: 100%;
  }
  .cs-select__btn {
    flex: 1;
  }
  .cs-list__item {
    grid-template-columns: minmax(0, 1fr);
  }
  .cs-pick {
    padding: 4px 14px;
    border-bottom: 1px solid var(--line);
    background: var(--surface);
  }
}
.cs-results {
  min-width: 0;
  padding: 0;
}

.cs-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  padding: 4px;
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  background: var(--surface);
  box-shadow: var(--shadow-xs);
}

.cs-tab {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 44px;
  padding: 0 16px;
  border: 1px solid transparent;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--text-soft);
  font-family: var(--font-sans);
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  touch-action: manipulation;
  transition: background var(--dur-fast) ease, color var(--dur-fast) ease, border-color var(--dur-fast) ease;
}

.cs-tab:hover {
  background: var(--bg-subtle);
  color: var(--text);
}

.cs-tab--active {
  background: var(--brand-bg);
  border-color: var(--brand-200);
  color: var(--brand);
  font-weight: 600;
}

.cs-tab__count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 24px;
  height: 22px;
  padding: 0 7px;
  border-radius: var(--radius-pill);
  background: var(--bg-muted);
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}

.cs-tab--active .cs-tab__count {
  background: var(--brand);
  color: var(--on-brand);
}

.cs-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 16px;
  margin-top: 14px;
}

.cs-toolbar__summary {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--text);
  font-variant-numeric: tabular-nums;
}

.cs-toolbar__controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.cs-sort {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.cs-sort__label {
  font-size: 12.5px;
  color: var(--text-mute);
  white-space: nowrap;
}

.cs-sort__select {
  width: auto;
  max-width: 260px;
  min-height: 44px;
  height: 44px;
  padding: 0 34px 0 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius-sm);
  background-color: var(--surface);
  color: var(--text);
  font-family: var(--font-sans);
  font-size: 13.5px;
}

.cs-filters-btn {
  display: none;
  align-items: center;
  gap: 7px;
  min-height: 44px;
  padding: 0 14px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--text);
  font-family: var(--font-sans);
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  touch-action: manipulation;
}

.cs-filters-btn:hover {
  border-color: var(--brand);
  color: var(--brand);
}

.cs-filters-btn .iconify,
.cs-filters-btn :deep(svg) {
  width: 16px;
  height: 16px;
}

.cs-filters-btn__badge {
  display: inline-grid;
  place-items: center;
  min-width: 22px;
  height: 22px;
  padding: 0 5px;
  border-radius: var(--radius-pill);
  background: var(--brand);
  color: var(--on-brand);
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 500;
}

.cs-chips {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-top: 12px;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  background: var(--surface);
}

.cs-chip {
  max-width:100%;
  overflow-wrap:anywhere;
  text-align:left;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 44px;
  padding: 6px 10px 6px 12px;
  border: 1px solid var(--brand-200);
  border-radius: var(--radius-pill);
  background: var(--brand-bg);
  color: var(--text);
  font-family: var(--font-sans);
  font-size: 12.5px;
  cursor: pointer;
  touch-action: manipulation;
  transition: border-color var(--dur-fast) ease, background var(--dur-fast) ease;
}

.cs-chip:hover {
  border-color: var(--brand);
  background: var(--brand-soft);
}

.cs-chip__label {
  color: var(--text-mute);
}

.cs-chip__value {
  font-weight: 600;
  color: var(--text);
}

.cs-chip__x {
  flex:none;
  width: 14px;
  height: 14px;
  color: var(--brand);
}

.cs-chips__reset {
  min-height: 44px;
  padding: 0 10px;
  border: 0;
  background: transparent;
  color: var(--brand);
  font-family: var(--font-sans);
  font-size: 13px;
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 2px;
  cursor: pointer;
}

.cs-chips__reset:hover {
  color: var(--brand-dark);
}

.cs-panel {
  margin-top: 12px;
}

.cs-skeleton {
  min-height: 100svh;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.cs-skeleton :deep(.ds-skeleton--card) {
  border-radius: var(--radius-lg);
  padding: 20px;
}

.cs-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.cs-pagination {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  margin-top: 20px;
}

.cs-pagination__count {
  margin: 0;
  font-size: 12.5px;
  color: var(--text-mute);
  font-variant-numeric: tabular-nums;
}

.cs-pagination__controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 6px;
}

.cs-pagination__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-height: 44px;
  min-width: 44px;
  padding: 0 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--text);
  font-family: var(--font-sans);
  font-size: 13.5px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
  touch-action: manipulation;
  transition: border-color var(--dur-fast) ease, color var(--dur-fast) ease, background var(--dur-fast) ease;
}

.cs-pagination__btn--num {
  padding: 0 8px;
}

.cs-pagination__btn:hover:not(:disabled):not(.cs-pagination__btn--active) {
  border-color: var(--brand);
  color: var(--brand);
  background: var(--brand-bg);
}

.cs-pagination__btn--active {
  border-color: var(--brand);
  background: var(--brand);
  color: #fff;
  cursor: default;
}

.cs-pagination__btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.cs-pagination__btn:focus-visible {
  outline: 2px solid var(--brand);
  outline-offset: 2px;
}

.cs-pagination__btn .iconify,
.cs-pagination__btn :deep(svg) {
  width: 16px;
  height: 16px;
}

.cs-pagination__dots {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 24px;
  min-height: 44px;
  color: var(--text-mute);
  font-size: 15px;
  user-select: none;
}

.cs-pagination__status {
  margin: 0;
  font-size: 12.5px;
  color: var(--text-mute);
  font-variant-numeric: tabular-nums;
}

.cs-disclaimer {
  margin: 18px 0 0;
  font-size: 11.5px;
  line-height: 1.55;
  color: var(--text-mute);
}

/* Desktop sidebar > 1024; on <=1024 drawer + button */
@media (max-width: 1024px) {
  .cs-layout {
    grid-template-columns: 1fr;
  }
  .cs-sidebar {
    display: none;
  }
  .cs-filters-btn {
    display: inline-flex;
  }
}

@media (max-width: 640px) {
  .cs-page {
    padding: 14px 0 40px;
  }
  .cs-hero {
    padding: 16px;
  }
  .cs-search {
    flex-wrap: wrap;
  }
  .cs-search__icon, .cs-search__clear { top: 24px; }
  .cs-search__input {
    flex: 1 1 100%;
  }
  .cs-search__clear {
    right: 8px;
  }
  .cs-search__submit {
    width: 100%;
  }
  .cs-tabs {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .cs-tab {
    padding: 0 8px;
    font-size: 13px;
  }
  .cs-toolbar {
    align-items: stretch;
    flex-direction: column;
  }
  .cs-toolbar__controls {
    justify-content: space-between;
  }
  .cs-sort {
    flex: 1;
    min-width: 0;
  }
  .cs-sort__label {
    display: none;
  }
  .cs-sort__select {
    width: 100%;
    max-width: none;
  }
  .cs-chips {
    padding: 8px;
  }
}

@media (max-width: 640px) {
  .cs-pagination__controls {
    gap: 4px;
  }
  .cs-pagination__btn {
    padding: 0 8px;
  }
  .cs-pagination__btn--nav span {
    display: none;
  }
}

/* Drawer / bottom sheet */
.cs-drawer {
  position: fixed;
  inset: 0;
  z-index: 300;
}

.cs-drawer__backdrop {
  position: absolute;
  inset: 0;
  background: var(--overlay);
}

.cs-drawer__panel {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  width: min(420px, 92vw);
  display: flex;
  flex-direction: column;
  background: var(--surface);
  border-left: 1px solid var(--line);
  box-shadow: var(--shadow-lg);
}

.cs-drawer__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 12px;
  border-bottom: 1px solid var(--line);
}

.cs-drawer__title {
  font-size: 16px;
  font-weight: 600;
  color: var(--text);
}

.cs-drawer__close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--text-soft);
  cursor: pointer;
}

.cs-drawer__close .iconify,
.cs-drawer__close :deep(svg) {
  width: 18px;
  height: 18px;
}

.cs-drawer__body {
  flex: 1;
  scroll-padding-bottom: 84px;
  overflow-y: auto;
  padding: 16px;
  overscroll-behavior: contain;
}

.cs-drawer-enter-active .cs-drawer__panel,
.cs-drawer-leave-active .cs-drawer__panel {
  transition: transform var(--dur-slow) var(--ease-out);
}
.cs-drawer-enter-from .cs-drawer__panel,
.cs-drawer-leave-to .cs-drawer__panel {
  transform: translateX(100%);
}
.cs-drawer-enter-active .cs-drawer__backdrop,
.cs-drawer-leave-active .cs-drawer__backdrop {
  transition: opacity var(--dur-slow) ease;
}
.cs-drawer-enter-from .cs-drawer__backdrop,
.cs-drawer-leave-to .cs-drawer__backdrop {
  opacity: 0;
}

@media (max-width: 640px) {
  .cs-drawer__panel {
    top: auto;
    left: 0;
    right: 0;
    width: auto;
    height: 94dvh;
    border-left: 0;
    border-top: 1px solid var(--line);
    border-radius: var(--radius-xl) var(--radius-xl) 0 0;
  }
  .cs-drawer-enter-active .cs-drawer__panel,
  .cs-drawer-leave-active .cs-drawer__panel {
    transition: transform var(--dur-slow) var(--ease-out);
  }
  .cs-drawer-enter-from .cs-drawer__panel,
  .cs-drawer-leave-to .cs-drawer__panel {
    transform: translateY(100%);
  }
  .cs-drawer__body {
    padding-bottom: max(20px, env(safe-area-inset-bottom));
  }
}

@media (prefers-reduced-motion: reduce) {
  .cs-search__submit,
  .cs-tab,
  .cs-chip,
  .cs-pagination__btn,
  .cs-filters-btn,
  .cs-drawer-enter-active .cs-drawer__panel,
  .cs-drawer-leave-active .cs-drawer__panel,
  .cs-drawer-enter-active .cs-drawer__backdrop,
  .cs-drawer-leave-active .cs-drawer__backdrop {
    transition: none;
  }
}
.cs-page { background: var(--desk-surface); }
.cs-page .cs-hero { padding: 18px 0 10px; background: none; border: 0; box-shadow: none; }
.cs-hero .cs-hero__title { font: 600 var(--desk-heading)/1.1 var(--font-sans); letter-spacing: -.035em; color: var(--desk-ink); }
.cs-hero .cs-hero__lead { font-size: 16px; }
.cs-search .cs-search__input { background: var(--surface); border: 1px solid var(--desk-field); min-height: 48px; }
.cs-search .cs-search__submit { min-height: 48px; }
.cs-layout .cs-tabs, .cs-layout .cs-sidebar__sticky { box-shadow: none; border-color: var(--desk-line); border-radius: var(--desk-radius); }
.cs-results .cs-tab { min-height: 44px; }
.cs-results .cs-tab--active { background: var(--desk-ink); color: white; }
.cs-tab--active .cs-tab__count { color: var(--desk-ink); background: white; }
@media (min-width: 1024px) {
  .cs-hero { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); align-items: center; gap: 0 32px; }
  .cs-hero .cs-search { grid-column: 2; grid-row: 1/4; }
  .cs-hero .cs-hero__lead { margin-bottom: 0; }
}
@media (prefers-reduced-motion: no-preference) {
  .cs-results .cs-list { animation: selection-in .22s ease-out; }
  @keyframes selection-in { from { opacity: .6; transform: translateY(6px); } }
}
.cs-hero .cs-hero__title { font-family: var(--font-display); }
.cs-page .cs-hero { padding-bottom: 24px; border-bottom: 1px solid var(--desk-field); border-radius: 0; }
.cs-hero .cs-search__submit { background: var(--desk-ink); color: white; }
.cs-layout .cs-sidebar__sticky { padding: 18px; border: 0; border-radius: 0; border-top: 3px solid var(--desk-ink); }
.cs-layout .cs-tabs { background: transparent; border: 0; padding: 0; gap: 0; border-radius: 0; border-bottom: 1px solid var(--desk-line); }
.cs-tabs .cs-tab { border-radius: 0; background: white; color: var(--desk-ink); flex-grow: 1; }
.cs-tabs .cs-tab--active { background: var(--desk-ink); color: var(--signal); }
.cs-tabs .cs-tab--active .cs-tab__count { background: var(--signal); color: var(--desk-ink); }
.cs-panel .cs-list { gap: 1px; background: var(--desk-line); }
.cs-toolbar .cs-toolbar__summary { font: 600 18px/1.35 var(--font-display); }
.view-mode { display:flex; background:white; border-radius:12px; padding:3px }
.view-mode button { display:grid; place-items:center; width:44px; height:44px; cursor:pointer; font-size:19px; border-radius:10px; color:var(--text-soft) }
.view-mode button[aria-pressed=true] { background:var(--brand); color:white }
.cs-panel .cs-list,.cs-layout .cs-sidebar__sticky,.cs-layout .cs-tabs { border:0; border-radius:16px; overflow:clip }
.cs-layout .cs-sidebar__sticky { overflow: auto; padding: 0 18px; border: 1px solid var(--line); border-radius:12px }
.cs-drawer .cs-drawer__body { padding-block: 0 }
.cs-toolbar:first-of-type { margin-top: 0 }
.cs-tabs .cs-tab--active { background:var(--brand); color:white }
.cs-toolbar .cs-toolbar__controls { flex-wrap:wrap }
@media(max-width:640px) {
  .cs-toolbar .cs-sort { order:3; flex:1 0 100% }
  .cs-toolbar .cs-filters-btn { flex: 1 }
}
</style>
