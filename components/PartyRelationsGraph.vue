<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

const stage = ref<HTMLElement>()
const narrow = ref(false)
let observer: ResizeObserver | undefined
onMounted(() => {
  const el = stage.value
  if (!el) return
  const resize = () => {
    narrow.value = el.clientWidth < 540
    el.scrollLeft = Math.max(0, (el.scrollWidth - el.clientWidth) / 2)
  }
  resize()
  observer = new ResizeObserver(resize)
  observer.observe(el)
})
onBeforeUnmount(() => observer?.disconnect())

const props = withDefaults(defineProps<{
  companyName?: string
  inn?: string
  items?: Array<Record<string, any>>
  title?: string
  compact?: boolean
}>(), {
  companyName: 'Компания',
  inn: '',
  items: () => [],
  title: 'Граф связей',
  compact: false,
})

const emit = defineEmits<{
  (e: 'select', item: Record<string, any>): void
}>()

const WIDTH = 820
const HEIGHT = 440
const CX = WIDTH / 2
const CY = HEIGHT / 2 - 4
const COLORS = ['var(--brand)', 'var(--brand-dark)', 'var(--brass)', 'var(--coral)', 'var(--text-mute)']

function colorForKind(kind: string, index: number): string {
  const k = kind.toLowerCase()
  if (k.includes('учред') || k.includes('совлад') || k.includes('акцион')) return COLORS[0]
  if (k.includes('руковод') || k.includes('директор') || k.includes('орган')) return COLORS[1]
  if (k.includes('дочер') || k.includes('зависим')) return COLORS[2]
  if (k.includes('адрес')) return COLORS[3]
  if (k.includes('связ') || k.includes('аффил')) return COLORS[3]
  return COLORS[index % COLORS.length]
}

const MAX_NODES = 8

function kindOf(item: Record<string, any>): string {
  return String(item.kind || item.basis || item.relation_type || item.type || 'Связь')
}
function nameOf(item: Record<string, any>): string {
  return String(item.name || item.person || item.company || item.organization || 'Нет данных')
}
function roleOf(item: Record<string, any>): string {
  return String(item.role || item.position || '')
}
function keyOf(item: Record<string, any>): string {
  return String(item.entity_key || item.entityKey || item.key || item.id || '')
}

function truncate(value: string, max: number): string {
  const clean = value.replace(/\s+/g, ' ').trim()
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean
}

/**
 * Узлы графа: одна персона/адрес/компания = один узел, роли объединяются.
 * (Журавлёв одновременно руководитель и учредитель — один узел, две роли.)
 */
const uniqueItems = computed(() => {
  const merged = new Map<string, Record<string, any>>()
  for (const item of props.items) {
    // Совпадение имени не подтверждает, что это одно лицо.
    const key = keyOf(item) ? `key:${keyOf(item)}` : item.inn ? `inn:${item.inn}` : `row:${merged.size}`
    if (!merged.has(key)) {
      merged.set(key, { ...item, __kinds: [kindOf(item)], __roles: [roleOf(item)].filter(Boolean), __count: 1 })
      continue
    }
    const entry = merged.get(key)!
    const kind = kindOf(item)
    const role = roleOf(item)
    if (!entry.__kinds.includes(kind)) entry.__kinds.push(kind)
    if (role && !entry.__roles.includes(role)) entry.__roles.push(role)
    entry.__count += 1
  }
  return Array.from(merged.values())
})

const visibleItems = computed(() => uniqueItems.value.slice(0, MAX_NODES))
const hiddenCount = computed(() => Math.max(0, uniqueItems.value.length - MAX_NODES))
const portrait = computed(() => narrow.value && visibleItems.value.length <= 3)

function layoutFor(count: number): Array<{ x: number; y: number; angle: number }> {
  if (count <= 0) return []
  if (portrait.value) {
    const top = { x: CX, y: CY - 154, angle: -Math.PI / 2 }
    if (count === 1) return [top]
    return [top, ...Array.from({ length: count - 1 }, (_, i) => ({
      x: CX + (count === 2 ? 0 : i ? 82 : -82), y: CY + 120, angle: Math.PI / 2,
    }))]
  }
  if (count === 1) {
    return [{ x: CX + 230, y: CY, angle: 0 }]
  }
  if (count === 2) {
    return [
      { x: CX - 225, y: CY, angle: Math.PI },
      { x: CX + 225, y: CY, angle: 0 },
    ]
  }
  const rx = 268
  const ry = 148
  return Array.from({ length: count }, (_, index) => {
    const angle = -Math.PI / 2 + (2 * Math.PI * index) / count
    return {
      x: CX + Math.cos(angle) * rx,
      y: CY + Math.sin(angle) * ry,
      angle,
    }
  })
}

const nodes = computed(() => {
  const list = visibleItems.value
  const positions = layoutFor(list.length)
  return list.map((item, index) => {
    const pos = positions[index] || { x: CX + 230, y: CY, angle: 0 }
    const { x, y } = pos
    const dx = x - CX
    const dy = y - CY
    const dist = Math.hypot(dx, dy) || 1
    const ux = dx / dist
    const uy = dy / dist
    const startX = CX + ux * 64
    const startY = CY + uy * 64
    const endX = x - ux * 40
    const endY = y - uy * 40
    const bend = list.length > 2 ? (index % 2 === 0 ? 1 : -1) * 18 : 0
    const midX = (startX + endX) / 2 + -uy * bend
    const midY = (startY + endY) / 2 + ux * bend
    const kinds: string[] = item.__kinds || [kindOf(item)]
    const roles: string[] = (item.__roles || [roleOf(item)].filter(Boolean)).slice()
    if (!roles.length && item.share_percent !== null && item.share_percent !== undefined) {
      roles.push(`Доля ${item.share_percent}%`)
    }
    const kindText = kinds.join(' / ')
    const roleText = truncate([kindText, ...roles].filter(Boolean).join(' · '), portrait.value ? 20 : 34)
    const name = nameOf(item)
    const entityKey = keyOf(item)
    const type = String(item.entity_type || item.entityType || item.node_type || '').toLowerCase()
    const isAddress = type === 'address' || /^address:/i.test(entityKey) || kindText.toLowerCase().includes('адрес')
    const initial = isAddress ? 'А' : (name.trim().charAt(0).toUpperCase() || '•')
    const shortName = truncate(name, portrait.value ? 15 : list.length <= 2 ? 26 : 20)
    return {
      x, y,
      path: `M ${startX.toFixed(1)} ${startY.toFixed(1)} Q ${midX.toFixed(1)} ${midY.toFixed(1)} ${endX.toFixed(1)} ${endY.toFixed(1)}`,
      color: colorForKind(kinds[0] || kindOf(item), index),
      name,
      shortName,
      kind: kindText,
      role: roles.join(', '),
      roleText,
      initial,
      delay: index * 0.25,
      entityKey,
      item,
      clickable: item.clickable ?? Boolean(entityKey || item.inn || item.url),
      ariaLabel: [
        `${initial}${shortName}${roleText}.`,
        name,
        item.inn ? 'Открыть карточку компании' : 'Показать другие связи',
      ].join(' '),
    }
  })
})

const legend = computed(() => {
  const seen = new Map<string, { label: string; color: string }>()
  visibleItems.value.forEach((item, index) => {
    const kinds: string[] = item.__kinds || [kindOf(item)]
    const color = colorForKind(kinds[0], index)
    const kind = kinds.join(' / ')
    if (!seen.has(color)) seen.set(color, { label: kind, color })
    else {
      const entry = seen.get(color)!
      if (!entry.label.split(' / ').includes(kinds[0])) entry.label += ` / ${kind}`
    }
  })
  return Array.from(seen.values())
})

const centerLines = computed(() => {
  const clean = props.companyName.replace(/\s+/g, ' ').trim()
  if (clean.length <= 12) return [clean]
  const words = clean.split(' ')
  const line1: string[] = []
  const line2: string[] = []
  let acc = ''
  for (const word of words) {
    if ((acc + ' ' + word).trim().length <= 12 && line2.length === 0) {
      line1.push(word)
      acc = line1.join(' ')
    } else {
      line2.push(word)
    }
  }
  if (!line2.length) return [truncate(clean, 14)]
  return [truncate(line1.join(' '), 13), truncate(line2.join(' '), 14)]
})

const summary = computed(() => {
  const company = props.companyName
  if (!visibleItems.value.length) return `Граф связей компании ${company}: связи не найдены`
  const parts = nodes.value.map((node) => `${node.name} — ${node.kind}${node.role ? `, ${node.role}` : ''}`)
  return `Граф связей компании ${company}: ${props.items.length} связей. ${parts.join('; ')}`
})

function onSelect(node: { clickable: boolean; item: Record<string, any> }, event?: Event) {
  if (!node.clickable) return
  const target = event?.currentTarget as Element | null
  if (target && typeof (target as HTMLElement).focus === 'function') {
    try { (target as HTMLElement).focus({ preventScroll: true }) } catch { /* SVG focus может быть недоступен */ }
  }
  emit('select', node.item)
}

function onKeydown(event: KeyboardEvent, node: { clickable: boolean; item: Record<string, any> }) {
  if (event.key === 'Enter' || event.key === ' ' || event.key === 'Spacebar') {
    event.preventDefault()
    onSelect(node, event)
  }
}
</script>

<template>
  <figure class="prg" :class="{ 'prg--compact': compact }">
    <figcaption class="prg__head">
      <span class="prg__title">
        <span class="prg__spark" aria-hidden="true" />
        {{ title }}
      </span>
      <span class="prg__count">Связей: {{ items.length }}</span>
    </figcaption>

    <div ref="stage" class="prg__stage" tabindex="0" role="region" aria-label="Схема связей компании">
      <svg
        class="prg__svg"
        :class="{ 'prg__svg--portrait': portrait }"
        :viewBox="portrait ? `${CX - 165} ${CY - 201} 330 402` : `0 0 ${WIDTH} ${HEIGHT}`"
        role="group"
        :aria-label="summary"
      >
        <title>{{ title }}</title>
        <desc>{{ summary }}</desc>

        <!-- декоративная сетка графа -->
        <defs>
          <pattern id="prg-grid" width="26" height="26" patternUnits="userSpaceOnUse">
            <circle cx="1" cy="1" r="1" fill="var(--line)" />
          </pattern>
        </defs>
        <rect x="0" y="0" :width="WIDTH" :height="HEIGHT" fill="url(#prg-grid)" opacity="0.55" aria-hidden="true" />

        <g v-if="nodes.length" class="prg__edges" aria-hidden="true">
          <path
            v-for="(node, index) in nodes"
            :key="`edge-${index}`"
            class="prg__edge"
            :d="node.path"
            :stroke="node.color"
            :style="{ animationDelay: `${node.delay}s` }"
          />
        </g>

        <!-- центральный узел компании -->
        <g class="prg__center">
          <circle class="prg__center-halo" :cx="CX" :cy="CY" r="66" />
          <circle class="prg__center-dot" :cx="CX" :cy="CY" r="52" fill="var(--brand-dark)" />
          <text
            v-for="(line, idx) in centerLines"
            :key="`center-${idx}`"
            class="prg__center-text"
            :x="CX"
            :y="CY + (centerLines.length === 1 ? 4 : (idx === 0 ? -4 : 13))"
            text-anchor="middle"
          >{{ line }}</text>
          <text v-if="inn" class="prg__center-inn" :x="CX" :y="CY + 28" text-anchor="middle">ИНН {{ inn }}</text>
        </g>

        <!-- узлы связей: кликабельны и доступны с клавиатуры -->
        <g
          v-for="(node, index) in nodes"
          :key="`node-${index}`"
          class="prg__node"
          :class="{ 'prg__node--clickable': node.clickable }"
          :style="{ '--node-color': node.color, animationDelay: `${node.delay}s` }"
          :role="node.clickable ? 'button' : undefined"
          :tabindex="node.clickable ? 0 : undefined"
          :aria-label="node.clickable ? node.ariaLabel : undefined"
          :data-entity-key="node.entityKey || undefined"
          @click="onSelect(node, $event)"
          @keydown="onKeydown($event, node)"
        >
          <circle class="prg__node-pulse" :cx="node.x" :cy="node.y" r="34" :stroke="node.color" />
          <circle class="prg__node-ring" :cx="node.x" :cy="node.y" r="37" />
          <circle class="prg__node-dot" :cx="node.x" :cy="node.y" r="28" :fill="node.color" />
          <text class="prg__node-initial" :x="node.x" :y="node.y + 5" text-anchor="middle" aria-hidden="true">{{ node.initial }}</text>
          <text class="prg__node-name" :x="node.x" :y="node.y + 49" text-anchor="middle" aria-hidden="true">{{ node.shortName }}</text>
          <text class="prg__node-role" :x="node.x" :y="node.y + 64" text-anchor="middle" aria-hidden="true">{{ node.roleText }}</text>
        </g>
      </svg>

      <p v-if="items.length && !portrait" class="prg__scroll-hint">Граф можно прокручивать по горизонтали</p>
      <p v-if="!items.length" class="prg__empty">
        Связи появятся, когда источник ЕГРЮЛ передаст учредителей, руководителей и связанные компании.
      </p>
      <p v-else-if="hiddenCount > 0" class="prg__more">
        На графе — первые {{ MAX_NODES }} из {{ uniqueItems.length }} узлов. Все связи перечислены в таблице ниже.
      </p>
    </div>

    <ul v-if="legend.length" class="prg__legend" aria-label="Типы связей на графе">
      <li v-for="item in legend" :key="item.label">
        <span class="prg__legend-dot" :style="{ background: item.color }" aria-hidden="true" />
        {{ item.label }}
      </li>
    </ul>
  </figure>
</template>

<style scoped>
.prg {
  margin: 0;
  min-width: 0;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--surface);
  box-shadow: none;
  overflow: hidden;
}

.prg__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 16px;
  background: #f6f8fb;
  border-bottom: 1px solid var(--line);
}

.prg__title {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--text);
  font-family: var(--font-sans);
  font-size: 15px;
  font-weight: 600;
}

.prg__spark {
  width: 8px;
  height: 8px;
  background: var(--brass-bright);
  transform: rotate(45deg);
}

.prg__count {
  color: var(--text-mute);
  font-family: var(--font-sans);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.prg__stage {
  position: relative;
  padding: 4px 8px 2px;
  background: var(--bg-subtle);
}

.prg__svg {
  display: block;
  width: 100%;
  height: auto;
  max-height: 420px;
}

.prg__edge {
  fill: none;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-dasharray: 7 8;
  opacity: 0.8;
}

.prg__center-halo {
  fill: var(--brand-bg);
  stroke: var(--brand-200);
  stroke-width: 1.5;
  stroke-dasharray: 4 5;
}

.prg__center-dot { stroke: var(--surface); stroke-width: 3; }

.prg__center-text {
  fill: var(--on-brand);
  font-family: var(--font-sans);
  font-size: 13px;
  font-weight: 600;
}

.prg__center-inn {
  fill: var(--code-mute);
  font-family: var(--font-sans);
  font-size: 11px;
}

.prg__node { cursor: default; outline: none; }

.prg__node--clickable { cursor: pointer; }

.prg__node-pulse {
  fill: none;
  stroke-width: 2;
  opacity: 0.45;
  transform-box: fill-box;
  transform-origin: center;
  pointer-events: none;
}

.prg__node-ring {
  fill: none;
  stroke: var(--focus-ring, #346df1);
  stroke-width: 2.5;
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.15s ease;
}

.prg__node-dot {
  stroke: var(--surface);
  stroke-width: 3;
  transform-box: fill-box;
  transform-origin: center;
  transition: transform var(--dur-base) var(--ease-out);
}

.prg__node--clickable:hover .prg__node-dot,
.prg__node--clickable:focus-visible .prg__node-dot { transform: scale(1.1); }

.prg__node--clickable:hover .prg__node-ring,
.prg__node--clickable:focus-visible .prg__node-ring { opacity: 1; }

.prg__node--clickable:focus-visible .prg__node-name { fill: var(--brand, #2c63e6); }

.prg__node-initial {
  fill: var(--on-brand);
  font-family: var(--font-sans);
  font-size: 20px;
  font-weight: 600;
  pointer-events: none;
  user-select: none;
}

.prg__node-name {
  fill: var(--text);
  stroke: var(--surface);
  stroke-width: 3px;
  paint-order: stroke;
  font-family: var(--font-sans);
  font-size: 12px;
  font-weight: 600;
  pointer-events: none;
  user-select: none;
}

.prg__node-role {
  fill: var(--text-mute);
  stroke: var(--surface);
  stroke-width: 3px;
  paint-order: stroke;
  font-family: var(--font-sans);
  font-size: 11px;
  pointer-events: none;
  user-select: none;
}

.prg__node--clickable .prg__node-name { text-decoration: underline; text-decoration-color: transparent; }

.prg__empty,
.prg__more {
  margin: 0;
  padding: 2px 8px 4px;
  color: var(--text-mute);
  font-size: 12px;
  line-height: 1.5;
  text-align: center;
}

.prg__legend {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 16px;
  margin: 0;
  padding: 7px 12px;
  list-style: none;
  border-top: 1px solid var(--line);
  background: var(--surface);
}

.prg__legend li {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--text-soft);
  font-family: var(--font-sans);
  font-size: 12px;
}

.prg__legend-dot { width: 8px; height: 8px; border-radius: 50%; }

@media (prefers-reduced-motion: no-preference) {
  .prg__edge { animation: prg-edge-in 0.55s var(--ease-out) both; }
  .prg__node { animation: prg-node-in 0.45s var(--ease-out) both; }
  .prg__node-pulse { animation: prg-pulse 0.7s 0.3s var(--ease-out) both; }
}

@keyframes prg-edge-in {
  from { opacity: 0; stroke-dashoffset: 30; }
  to { opacity: 0.8; stroke-dashoffset: 0; }
}
@keyframes prg-node-in {
  from { opacity: 0; transform: translateY(4px); }
  to { opacity: 1; transform: translateY(0); }
}
@keyframes prg-pulse {
  from { transform: scale(0.92); opacity: 0.5; }
  to { transform: scale(1.12); opacity: 0.25; }
}

.prg__scroll-hint { display: none; }

@media (max-width: 640px) {
  .prg__head { padding: 9px 12px; }
  .prg__stage { overflow-x: auto; -webkit-overflow-scrolling: touch; padding-bottom: 6px; }
  .prg__svg { min-width: 720px; max-height: none; min-height: 0; }
  .prg__legend { padding: 8px 12px; }
  .prg__scroll-hint {
    display: block;
    margin: 0;
    padding: 2px 8px 4px;
    color: var(--text-mute);
    font-size: 11.5px;
    line-height: 1.4;
    text-align: center;
  }
}
@media (prefers-reduced-motion: reduce) {
  .prg__edge, .prg__node-pulse, .prg__center-halo, .prg__node {
    animation: none;
  }
  .prg__node-dot, .prg__node-ring { transition: none; }
}
.prg__stage .prg__svg--portrait { min-width: 0; max-height: none; }
.prg__stage .prg__center-inn { fill: white; }
.prg__stage:focus-visible { outline: 2px solid var(--brand); outline-offset: -2px; }
.prg__stage { background-color: var(--desk-surface); border: 1px solid var(--desk-line); border-radius: var(--desk-radius); }
.prg__node:is(:hover, :focus-visible) .prg__node-ring { stroke: var(--brand); stroke-width: 3; }
@media (prefers-reduced-motion: no-preference) {
  .prg__node-ring { transition: stroke-width .18s ease, stroke .18s ease; }
  .prg__node:nth-child(odd) { animation-delay: .14s; }
}
</style>
