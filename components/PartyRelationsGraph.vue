<script setup lang="ts">
import { computed } from 'vue'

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

const WIDTH = 780
const HEIGHT = 410
const CX = WIDTH / 2
const CY = HEIGHT / 2 - 4
const COLORS = ['var(--brand)', 'var(--brand-dark)', 'var(--brass)', 'var(--coral)', 'var(--text-mute)']

function colorForKind(kind: string, index: number): string {
  const k = kind.toLowerCase()
  if (k.includes('учред') || k.includes('совлад') || k.includes('акцион')) return COLORS[0]
  if (k.includes('руковод') || k.includes('директор') || k.includes('орган')) return COLORS[1]
  if (k.includes('дочер') || k.includes('зависим')) return COLORS[2]
  if (k.includes('связ') || k.includes('аффил')) return COLORS[3]
  return COLORS[index % COLORS.length]
}

const MAX_NODES = 6

function kindOf(item: Record<string, any>): string {
  return String(item.kind || item.basis || item.relation_type || item.type || 'Связь')
}
function nameOf(item: Record<string, any>): string {
  return String(item.name || item.person || item.company || item.organization || 'Нет данных')
}
function roleOf(item: Record<string, any>): string {
  return String(item.role || item.position || '')
}

function truncate(value: string, max: number): string {
  const clean = value.replace(/\s+/g, ' ').trim()
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean
}

const visibleItems = computed(() => props.items.slice(0, MAX_NODES))
const hiddenCount = computed(() => Math.max(0, props.items.length - MAX_NODES))

const nodes = computed(() => {
  const list = visibleItems.value
  const n = list.length
  return list.map((item, index) => {
    const angle = n === 1
      ? 0
      : -Math.PI / 2 + (2 * Math.PI * index) / n
    const rx = n <= 2 ? 250 : 268
    const ry = n <= 2 ? 0 : 132
    const x = CX + Math.cos(angle) * rx
    const y = CY + Math.sin(angle) * ry
    const dx = x - CX
    const dy = y - CY
    const dist = Math.hypot(dx, dy) || 1
    const ux = dx / dist
    const uy = dy / dist
    const startX = CX + ux * 62
    const startY = CY + uy * 62
    const endX = x - ux * 38
    const endY = y - uy * 38
    const bend = (index % 2 === 0 ? 1 : -1) * 24
    const midX = (startX + endX) / 2 + -uy * bend
    const midY = (startY + endY) / 2 + ux * bend
    return {
      x, y,
      path: `M ${startX.toFixed(1)} ${startY.toFixed(1)} Q ${midX.toFixed(1)} ${midY.toFixed(1)} ${endX.toFixed(1)} ${endY.toFixed(1)}`,
      color: colorForKind(kindOf(item), index),
      name: nameOf(item),
      shortName: truncate(nameOf(item), 22),
      kind: kindOf(item),
      role: roleOf(item),
      roleText: truncate([kindOf(item), roleOf(item)].filter(Boolean).join(' · '), 28),
      initial: nameOf(item).trim().charAt(0).toUpperCase() || '•',
      delay: index * 0.35,
    }
  })
})

const legend = computed(() => {
  const seen = new Map<string, { label: string; color: string }>()
  visibleItems.value.forEach((item, index) => {
    const kind = kindOf(item)
    const color = colorForKind(kind, index)
    if (!seen.has(color)) seen.set(color, { label: kind, color })
    else {
      const entry = seen.get(color)!
      if (!entry.label.split(' / ').includes(kind)) entry.label += ` / ${kind}`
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
  const parts = visibleItems.value.map((item) => `${nameOf(item)} — ${kindOf(item)}${roleOf(item) ? `, ${roleOf(item)}` : ''}`)
  return `Граф связей компании ${company}: ${props.items.length} связей. ${parts.join('; ')}`
})
</script>

<template>
  <figure class="prg" :class="{ 'prg--compact': compact }">
    <figcaption class="prg__head">
      <span class="prg__title">
        <span class="prg__spark" aria-hidden="true" />
        {{ title }}
      </span>
      <span class="prg__count">{{ items.length ? `${items.length} связей` : 'нет связей' }}</span>
    </figcaption>

    <div class="prg__stage">
      <svg
        class="prg__svg"
        :viewBox="`0 0 ${WIDTH} ${HEIGHT}`"
        role="img"
        :aria-label="summary"
        tabindex="0"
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

        <!-- узлы связей -->
        <g
          v-for="(node, index) in nodes"
          :key="`node-${index}`"
          class="prg__node"
          :style="{ '--node-color': node.color, animationDelay: `${node.delay}s` }"
        >
          <circle class="prg__node-pulse" :cx="node.x" :cy="node.y" r="34" :stroke="node.color" />
          <circle class="prg__node-dot" :cx="node.x" :cy="node.y" r="28" :fill="node.color" />
          <text class="prg__node-initial" :x="node.x" :y="node.y + 5" text-anchor="middle">{{ node.initial }}</text>
          <text class="prg__node-name" :x="node.x" :y="node.y + 48" text-anchor="middle">{{ node.shortName }}</text>
          <text class="prg__node-role" :x="node.x" :y="node.y + 63" text-anchor="middle">{{ node.roleText }}</text>
        </g>
      </svg>

      <p v-if="!items.length" class="prg__empty">
        Связи появятся, когда источник ЕГРЮЛ передаст учредителей, руководителей и связанные компании.
      </p>
      <p v-else-if="hiddenCount > 0" class="prg__more">
        На графе — первые {{ MAX_NODES }} из {{ items.length }} связей; полный список — в таблице ниже.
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
  max-height: 360px;
}

.prg__svg:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: -2px;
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

.prg__node { cursor: default; }

.prg__node-pulse {
  fill: none;
  stroke-width: 2;
  opacity: 0.45;
  transform-box: fill-box;
  transform-origin: center;
}

.prg__node-dot {
  stroke: var(--surface);
  stroke-width: 3;
  transform-box: fill-box;
  transform-origin: center;
  transition: transform var(--dur-base) var(--ease-out);
}

.prg__node:hover .prg__node-dot { transform: scale(1.1); }

.prg__node-initial {
  fill: var(--on-brand);
  font-family: var(--font-sans);
  font-size: 20px;
  font-weight: 600;
}

.prg__node-name {
  fill: var(--text);
  stroke: var(--surface);
  stroke-width: 3px;
  paint-order: stroke;
  font-family: var(--font-sans);
  font-size: 12px;
  font-weight: 600;
}

.prg__node-role {
  fill: var(--text-mute);
  stroke: var(--surface);
  stroke-width: 3px;
  paint-order: stroke;
  font-family: var(--font-sans);
  font-size: 11px;
}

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

@media (max-width: 640px) {
  .prg__head { padding: 9px 12px; }
  .prg__svg { min-height: 280px; }
  .prg__legend { padding: 8px 12px; }
}
@media (prefers-reduced-motion: reduce) {
  .prg__edge, .prg__node-pulse, .prg__center-halo, .prg__node {
    animation: none;
  }
  .prg__node-dot { transition: none; }
}
</style>
