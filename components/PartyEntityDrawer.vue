<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'

const props = defineProps<{
  open: boolean
  entityKey: string
  entityName?: string
}>()

const emit = defineEmits<{ (e: 'close'): void }>()

type LoadState = 'idle' | 'loading' | 'success' | 'error'

const state = ref<LoadState>('idle')
const errorText = ref('')
const payload = ref<Record<string, any> | null>(null)
const panelRef = ref<HTMLElement | null>(null)
const closeRef = ref<HTMLButtonElement | null>(null)
let triggerEl: HTMLElement | null = null
let controller: AbortController | null = null
let seq = 0

function isAddressKey(key: string, type?: string): boolean {
  return type === 'address' || /^address:/i.test(key)
}
function isPersonKey(key: string, type?: string): boolean {
  return type === 'person' || /^person:/i.test(key)
}

const key = computed(() => String(payload.value?.key || payload.value?.entity?.key || props.entityKey || ''))

const entity = computed<Record<string, any>>(() => {
  const raw = payload.value?.entity
  return raw && typeof raw === 'object' ? raw as Record<string, any> : {}
})

const entityType = computed(() => String(entity.value.type || entity.value.entityType || '').toLowerCase())
const isAddress = computed(() => isAddressKey(key.value, entityType.value))
const isPerson = computed(() => isPersonKey(key.value, entityType.value))

const entityTitle = computed(() => {
  const name = String(
    entity.value.name
    || entity.value.shortName
    || entity.value.fullName
    || entity.value.fio
    || entity.value.address
    || props.entityName
    || '',
  ).trim()
  return name || (isAddress.value ? 'Адрес' : isPerson.value ? 'Персона' : 'Организация')
})

const dialogTitle = computed(() => {
  if (isAddress.value) return 'Компании по адресу'
  if (isPerson.value) return `Где ещё участвует: ${entityTitle.value}`
  if (entityType.value === 'company') return `Связи: ${entityTitle.value}`
  return entityTitle.value
})

function edgeTypeOf(edge: Record<string, any>): string {
  return String(edge.edgeType || edge.type || edge.relation || '').toUpperCase()
}
function edgeFrom(edge: Record<string, any>): string {
  return String(edge.fromKey ?? edge.from ?? edge.sourceKey ?? edge.source ?? '')
}
function edgeTo(edge: Record<string, any>): string {
  return String(edge.toKey ?? edge.to ?? edge.targetKey ?? edge.target ?? '')
}

const nodes = computed<Array<Record<string, any>>>(() => {
  const raw = payload.value?.nodes
  return Array.isArray(raw) ? raw.filter((n: any) => n && typeof n === 'object') : []
})

const edges = computed<Array<Record<string, any>>>(() => {
  const raw = payload.value?.edges
  return Array.isArray(raw) ? raw.filter((e: any) => e && typeof e === 'object') : []
})

function nodeKey(node: Record<string, any>): string {
  return String(node.entityKey || node.entity_key || node.id || node.key || node.nodeKey || '')
}
function nodeInn(node: Record<string, any>): string {
  return String(node.inn || node.innul || node.companyInn || node.ogrn && '' || '')
}

function roleLabel(type: string): string {
  if (type.includes('FOUNDER')) return 'Учредитель'
  if (type.includes('MANAGER')) return 'Руководитель'
  if (type.includes('SAME_ADDRESS') || type.includes('ADDRESS')) return 'Адрес'
  if (type.includes('PREDECESSOR')) return 'Правопредшественник'
  if (type.includes('SUCCESSOR')) return 'Правопреемник'
  if (type.includes('BRANCH')) return 'Филиал'
  if (type.includes('HEAD')) return 'Головная организация'
  return 'Связь'
}

function detailFor(edge: Record<string, any>): string {
  const ev = (edge.evidence && typeof edge.evidence === 'object') ? edge.evidence as Record<string, any> : {}
  const parts: string[] = []
  const role = ev.role || ev.roleType || ev.position
  if (role && !/^руководитель юридического лица$/i.test(String(role))) parts.push(String(role))
  const share = ev.sharePercent ?? ev.share_percent ?? ev.share
  if (share !== undefined && share !== null && String(share) !== '') parts.push(`Доля ${share}%`)
  const amount = ev.shareAmount ?? ev.share_amount
  if (amount !== undefined && amount !== null && String(amount) !== '' && Number.isFinite(Number(amount))) {
    parts.push(`${new Intl.NumberFormat('ru-RU').format(Number(amount))} ₽`)
  }
  const from = edge.validFrom || edge.valid_from || ev.date
  if (from) parts.push(`с ${formatDate(from)}`)
  return parts.join(' · ')
}

function formatDate(value: unknown): string {
  if (!value) return ''
  const text = String(value)
  if (!/^\d{4}-\d{2}-\d{2}/.test(text)) return text
  const date = new Date(text)
  if (Number.isNaN(date.getTime())) return text
  return new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(date)
}

interface CompanyItem {
  key: string
  inn: string
  ogrn: string
  name: string
  address: string
  roles: Array<{ label: string; detail: string }>
}

const companies = computed<CompanyItem[]>(() => {
  const self = String(payload.value?.canonical_key || payload.value?.canonicalKey || key.value)
  const byId = new Map<string, Record<string, any>>()
  for (const node of nodes.value) {
    const id = nodeKey(node)
    if (id) byId.set(id, node)
    if (node.id) byId.set(String(node.id), node)
  }
  const isSelf = (id: string) => id === self || id === key.value || nodeKey(byId.get(id) || {}) === self
  const list: CompanyItem[] = []
  const seen = new Set<string>()
  for (const node of nodes.value) {
    const id = nodeKey(node)
    const type = String(node.type || node.entityType || '').toLowerCase()
    const isCompany = type === 'company' || id.startsWith('company:')
    if (!isCompany || isSelf(id)) continue
    const dedupeKey = id || nodeInn(node) || String(node.name || '')
    if (seen.has(dedupeKey)) continue
    seen.add(dedupeKey)
    const isTarget = (value: string) => value === id || byId.get(value) === node
    const roles: Array<{ label: string; detail: string }> = []
    for (const edge of edges.value) {
      const from = edgeFrom(edge)
      const to = edgeTo(edge)
      if (!(isSelf(from) && isTarget(to)) && !(isSelf(to) && isTarget(from))) continue
      const type = edgeTypeOf(edge)
      const label = roleLabel(type)
      const detail = detailFor(edge)
      if (!roles.some(r => r.label === label && r.detail === detail)) roles.push({ label, detail })
    }
    if (edges.value.length && !roles.length) continue
    list.push({
      key: id,
      inn: nodeInn(node),
      ogrn: String(node.ogrn || ''),
      name: String(node.shortName || node.name || node.fullName || nodeInn(node) || 'Компания'),
      address: String(node.address || ''),
      roles,
    })
  }
  // Компании, которые есть только в рёбрах (без узла в nodes), тоже показываем.
  if (edges.value.length) {
    for (const edge of edges.value) {
      const from = edgeFrom(edge)
      const to = edgeTo(edge)
      const other = isSelf(from) ? to : (isSelf(to) ? from : '')
      if (!other.startsWith('company:') || isSelf(other) || byId.has(other)) continue
      if (seen.has(other)) continue
      const node = byId.get(other) || {}
      const innMatch = other.match(/:(\d{10}|\d{12})$/)
      const inn = nodeInn(node) || (innMatch ? innMatch[1] : '')
      seen.add(other)
      list.push({
        key: other,
        inn,
        ogrn: String(node.ogrn || other.match(/:(\d{13}|\d{15})$/)?.[1] || ''),
        name: String(node.shortName || node.name || `Компания ${inn}`),
        address: String(node.address || ''),
        roles: [{ label: roleLabel(edgeTypeOf(edge)), detail: detailFor(edge) }],
      })
    }
  }
  return list
})

function reset() {
  controller?.abort()
  controller = null
  payload.value = null
  state.value = 'idle'
  errorText.value = ''
}

async function load() {
  const target = props.entityKey
  if (!target) return
  const local = new AbortController()
  controller = local
  const currentSeq = ++seq
  state.value = 'loading'
  errorText.value = ''
  payload.value = null
  try {
    const url = `/api/v1/party/graph/entity?key=${encodeURIComponent(target)}`
    const res = await fetch(url, { headers: { Accept: 'application/json' }, signal: local.signal })
    let json: any = null
    try {
      json = await res.json()
    } catch {
      json = null
    }
    if (currentSeq !== seq) return
    if (!res.ok || !json || json.success === false) throw new Error()
    const data = json?.data && typeof json.data === 'object' ? json.data : json
    if (data.available !== false && !Array.isArray(data.nodes) && !Array.isArray(data.edges)) throw new Error()
    payload.value = data
    state.value = 'success'
  } catch (error: any) {
    if (local.signal.aborted || currentSeq !== seq) return
    errorText.value = 'Не удалось получить ответ источника. Повторите попытку.'
    state.value = 'error'
  }
}

function close() {
  emit('close')
}

function onOverlayClick(event: MouseEvent) {
  if (event.target === event.currentTarget) close()
}

function onDocumentKeydown(event: KeyboardEvent) {
  if (!props.open) return
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    close()
    return
  }
  if (event.key !== 'Tab') return
  const panel = panelRef.value
  if (!panel) return
  const focusables = Array.from(panel.querySelectorAll<HTMLElement>(
    'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
  )).filter(el => el.offsetParent !== null || el === document.activeElement)
  if (!focusables.length) {
    event.preventDefault()
    panel.focus()
    return
  }
  const first = focusables[0]
  const last = focusables[focusables.length - 1]
  const active = document.activeElement as HTMLElement | null
  if (event.shiftKey) {
    if (active === first || active === panel || !panel.contains(active)) {
      event.preventDefault()
      last.focus()
    }
  } else if (active === last) {
    event.preventDefault()
    first.focus()
  }
}

function onOpenChange(open: boolean) {
  if (!import.meta.client) return
  if (open) {
    const active = document.activeElement
    triggerEl = active instanceof HTMLElement || active instanceof SVGElement
      ? active
      : (props.entityKey ? document.querySelector<HTMLElement>(`[data-entity-key="${CSS.escape(props.entityKey)}"]`) : null)
    void load()
    nextTick(() => {
      closeRef.value?.focus()
    })
  } else {
    seq += 1
    controller?.abort()
    controller = null
    reset()
    const target = triggerEl
    triggerEl = null
    nextTick(() => {
      if (target && document.contains(target)) target.focus({ preventScroll: true })
    })
  }
}

watch([() => props.open, () => props.entityKey], ([open, next], [wasOpen, prev]) => {
  if (open !== wasOpen) onOpenChange(open)
  else if (open && next && next !== prev) void load()
})

if (import.meta.client) {
  document.addEventListener('keydown', onDocumentKeydown, true)
}
onBeforeUnmount(() => {
  if (import.meta.client) document.removeEventListener('keydown', onDocumentKeydown, true)
  controller?.abort()
})
</script>

<template>
  <Teleport to="body">
    <Transition name="ped">
      <div
        v-if="open"
        class="ped-overlay"
        data-testid="entity-drawer-overlay"
        @click="onOverlayClick"
      >
        <aside
          ref="panelRef"
          class="ped-panel"
          role="dialog"
          aria-modal="true"
          :aria-label="dialogTitle"
          tabindex="-1"
          data-testid="entity-drawer"
        >
          <header class="ped-panel__head">
            <div class="ped-panel__heading">
              <p class="ped-panel__eyebrow">
                <UIcon :name="isAddress ? 'i-lucide-map-pin' : isPerson ? 'i-lucide-user-round' : 'i-lucide-network'" aria-hidden="true" />
                {{ isAddress ? 'Адрес' : isPerson ? 'Физическое лицо' : 'Связи' }}
              </p>
              <h2 class="ped-panel__title">{{ dialogTitle }}</h2>
              <p v-if="isAddress && entityTitle" class="ped-panel__subtitle">{{ entityTitle }}</p>
              <p v-else-if="entity.inn || entity.innfl || entity.ogrn" class="ped-panel__subtitle">
                <template v-if="entity.inn || entity.innfl">ИНН {{ entity.inn || entity.innfl }}</template>
                <template v-if="entity.ogrn"> · ОГРН {{ entity.ogrn }}</template>
              </p>
            </div>
            <button
              ref="closeRef"
              type="button"
              class="ped-panel__close"
              aria-label="Закрыть панель"
              data-testid="entity-drawer-close"
              @click="close"
            >
              <UIcon name="i-lucide-x" aria-hidden="true" />
            </button>
          </header>

          <div class="ped-panel__body">
            <p v-if="payload?.truncated" role="status">Достигнут лимит источника. Показана часть связей.</p>
            <p v-if="entity.manualReview || entity.manual_review || payload?.manualReview?.length || payload?.manual_review?.length" role="status">
              Совпадение требует проверки. Сверьте идентификаторы лица.
            </p>
            <div v-if="state === 'loading'" class="ped-state" role="status" aria-live="polite">
              <span class="ped-spinner" aria-hidden="true" />
              <p class="ped-state__text">Загружаем связанные компании…</p>
            </div>

            <div v-else-if="state === 'error'" class="ped-state ped-state--error" role="alert">
              <UIcon name="i-lucide-triangle-alert" class="ped-state__icon" aria-hidden="true" />
              <p class="ped-state__title">Не удалось загрузить связи</p>
              <p class="ped-state__text">{{ errorText }}</p>
              <button type="button" class="ped-retry" @click="load">Повторить</button>
            </div>

            <div v-else-if="state === 'success' && payload && payload.available === false" class="ped-state">
              <UIcon name="i-lucide-lock" class="ped-state__icon" aria-hidden="true" />
              <p class="ped-state__title">Связи недоступны</p>
              <p class="ped-state__text">{{ payload.reason || payload.message || 'Источник не вернул данные по этому ключу.' }}</p>
            </div>

            <div v-else-if="state === 'success' && !companies.length" class="ped-state">
              <UIcon name="i-lucide-inbox" class="ped-state__icon" aria-hidden="true" />
              <p class="ped-state__title">{{ isAddress ? 'Компаний по адресу не найдено' : 'Других связей не найдено' }}</p>
              <p class="ped-state__text">
                {{ isAddress
                  ? 'В графе ЕГРЮЛ нет других организаций с этим юридическим адресом.'
                  : 'В графе ЕГРЮЛ не найдено других организаций, где участвует это лицо.' }}
              </p>
            </div>

            <template v-else-if="state === 'success'">
              <p class="ped-summary" role="status">
                {{ isAddress ? 'Найдено компаний по адресу' : 'Найдено компаний' }}: <strong>{{ companies.length }}</strong>
              </p>
              <ul class="ped-list">
                <li v-for="company in companies" :key="company.key" class="ped-item">
                  <component
                    :is="company.inn || company.ogrn ? 'a' : 'div'"
                    :href="company.inn || company.ogrn ? `/party/${encodeURIComponent(company.inn || company.ogrn)}` : undefined"
                    class="ped-item__main"
                    :class="{ 'ped-item__main--link': company.inn || company.ogrn }"
                    :data-entity-company="company.inn || company.key"
                  >
                    <span class="ped-item__name">{{ company.name }}</span>
                    <span v-if="company.inn || company.ogrn" class="ped-item__meta">
                      <template v-if="company.inn">ИНН {{ company.inn }}</template><template v-if="company.ogrn">{{ company.inn ? ' · ' : '' }}ОГРН {{ company.ogrn }}</template>
                    </span>
                    <span v-if="company.address" class="ped-item__address">{{ company.address }}</span>
                    <span v-if="company.roles.length" class="ped-item__roles">
                      <span v-for="(role, idx) in company.roles" :key="`${role.label}-${idx}`" class="ped-role">
                        <span class="ped-role__label">{{ role.label }}</span>
                        <span v-if="role.detail" class="ped-role__detail">{{ role.detail }}</span>
                      </span>
                    </span>
                    <span v-if="company.inn" class="ped-item__arrow" aria-hidden="true">
                      <UIcon name="i-lucide-arrow-up-right" />
                    </span>
                  </component>
                </li>
              </ul>
            </template>
          </div>
        </aside>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.ped-overlay {
  position: fixed;
  inset: 0;
  z-index: 1300;
  display: flex;
  justify-content: flex-end;
  background: rgba(12, 14, 49, 0.38);
}

.ped-panel {
  display: flex;
  flex-direction: column;
  width: min(480px, 100vw);
  height: 100%;
  max-height: 100%;
  background: #fff;
  color: #35383b;
  font-family: var(--font-sans, 'Rubik', system-ui, sans-serif);
  font-size: 14px;
  line-height: 19px;
  box-shadow: -12px 0 32px rgba(12, 14, 49, 0.16);
  outline: none;
}

.ped-panel__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 18px 18px 14px;
  border-bottom: 1px solid #ececec;
}

.ped-panel__heading { min-width: 0; }

.ped-panel__eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  margin: 0 0 4px;
  color: #666;
  font-size: 11.5px;
  line-height: 16px;
  text-transform: uppercase;
  letter-spacing: 0.03em;
}
.ped-panel__eyebrow :deep(svg) { width: 13px; height: 13px; color: #346df1; }

.ped-panel__title {
  margin: 0;
  color: #0c0e31;
  font-size: 20px;
  font-weight: 500;
  line-height: 26px;
  overflow-wrap: anywhere;
}

.ped-panel__subtitle {
  margin: 4px 0 0;
  color: #666;
  font-size: 12.5px;
  line-height: 17px;
  overflow-wrap: anywhere;
}

.ped-panel__close {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  margin: -8px -8px 0 0;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: #555;
  cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease;
}
.ped-panel__close:hover { background: #f1f1f1; color: #0c0e31; }
.ped-panel__close:focus-visible { outline: 2px solid #346df1; outline-offset: 2px; }
.ped-panel__close :deep(svg) { width: 20px; height: 20px; }

.ped-panel__body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 14px 18px 24px;
}

.ped-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 36px 12px;
  text-align: center;
  color: #555;
}
.ped-state__icon { width: 28px; height: 28px; color: #8a8f98; margin-bottom: 4px; }
.ped-state--error .ped-state__icon { color: #c0392b; }
.ped-state__title { margin: 0; color: #0c0e31; font-size: 15px; font-weight: 500; line-height: 21px; }
.ped-state__text { margin: 0; color: #666; font-size: 13px; line-height: 18px; }

.ped-spinner {
  width: 24px;
  height: 24px;
  border: 2px solid #dfe6f5;
  border-top-color: #346df1;
  border-radius: 50%;
  animation: ped-spin 0.8s linear infinite;
}
@keyframes ped-spin { to { transform: rotate(360deg); } }

.ped-retry {
  min-height: 44px;
  margin-top: 8px;
  padding: 0 18px;
  border: 1px solid #346df1;
  border-radius: 6px;
  background: #346df1;
  color: #fff;
  font-family: inherit;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
}
.ped-retry:hover { background: #2459d0; }
.ped-retry:focus-visible { outline: 2px solid #346df1; outline-offset: 2px; }

.ped-summary { margin: 0 0 10px; color: #555; font-size: 13px; line-height: 18px; }

.ped-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.ped-item { min-width: 0; }

.ped-item__main {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-height: 44px;
  padding: 11px 34px 11px 12px;
  border: 1px solid #e6e8ee;
  border-radius: 8px;
  background: #fafbfd;
  color: inherit;
  text-decoration: none;
}

.ped-item__main--link {
  cursor: pointer;
  transition: border-color 0.15s ease, background 0.15s ease, box-shadow 0.15s ease;
}
.ped-item__main--link:hover {
  border-color: #b9d0ff;
  background: #f4f8ff;
  box-shadow: 0 2px 8px rgba(52, 109, 241, 0.08);
}
.ped-item__main--link:focus-visible { outline: 2px solid #346df1; outline-offset: 2px; }

.ped-item__name { color: #0c0e31; font-size: 14.5px; font-weight: 500; line-height: 20px; overflow-wrap: anywhere; }
.ped-item__meta { color: #555; font-size: 12.5px; line-height: 17px; font-variant-numeric: tabular-nums; }
.ped-item__address { color: #666; font-size: 12px; line-height: 16px; overflow-wrap: anywhere; }

.ped-item__roles { display: flex; flex-wrap: wrap; gap: 4px 6px; margin-top: 4px; }

.ped-role {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 3px 5px;
  padding: 2px 7px;
  border: 1px solid #dbe6ff;
  border-radius: 4px;
  background: #eef3ff;
  color: #0c0e31;
  font-size: 11.5px;
  line-height: 16px;
}
.ped-role__label { color: #2c63e6; font-weight: 500; }
.ped-role__detail { color: #555; }

.ped-item__arrow {
  position: absolute;
  top: 12px;
  right: 10px;
  display: inline-flex;
  color: #8a8f98;
}
.ped-item__arrow :deep(svg) { width: 16px; height: 16px; }
.ped-item__main--link:hover .ped-item__arrow { color: #346df1; }

.ped-enter-active,
.ped-leave-active { transition: opacity 0.2s ease; }
.ped-enter-active .ped-panel,
.ped-leave-active .ped-panel { transition: transform 0.22s cubic-bezier(0.22, 1, 0.36, 1); }
.ped-enter-from,
.ped-leave-to { opacity: 0; }
.ped-enter-from .ped-panel,
.ped-leave-to .ped-panel { transform: translateX(24px); }

@media (max-width: 640px) {
  .ped-overlay { align-items: flex-end; justify-content: stretch; }
  .ped-panel {
    width: 100vw;
    height: auto;
    max-height: min(86vh, 720px);
    border-radius: 14px 14px 0 0;
    box-shadow: 0 -8px 28px rgba(12, 14, 49, 0.2);
  }
  .ped-panel__head { padding: 14px 14px 12px; }
  .ped-panel__body { padding: 12px 14px 20px; }
  .ped-enter-from .ped-panel,
  .ped-leave-to .ped-panel { transform: translateY(28px); }
}

@media (prefers-reduced-motion: reduce) {
  .ped-enter-active,
  .ped-leave-active,
  .ped-enter-active .ped-panel,
  .ped-leave-active .ped-panel,
  .ped-item__main--link,
  .ped-panel__close { transition: none; }
  .ped-spinner { animation: none; }
}
</style>
