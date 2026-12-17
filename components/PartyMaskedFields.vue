<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, useId, watch } from 'vue'
import { type PartyMaskedField, normalizeMaskedFields } from '~/utils/party-report'

const props = withDefaults(defineProps<{
  fields?: PartyMaskedField[] | null
  sectionTitle?: string
  preview?: string | null
  compact?: boolean
}>(), {
  sectionTitle: '',
  preview: null,
  compact: false,
})

const { openPaywall, isOpen } = usePaywallModal()

const uid = useId()
const tooltipId = `paywall-tip-${uid}`

const normalized = computed(() => normalizeMaskedFields(props.fields))
const activeId = ref<string | null>(null)
const tooltipRef = ref<HTMLElement | null>(null)
const coords = reactive({ top: 0, left: 0, placement: 'top' as 'top' | 'bottom' })

function itemId(index: number, field: PartyMaskedField): string {
  return `${index}:${field.key}`
}

function hideTooltip() {
  activeId.value = null
}

function positionTooltip(trigger: HTMLElement) {
  const tip = tooltipRef.value
  if (!tip || !import.meta.client) return
  const rect = trigger.getBoundingClientRect()
  const tipRect = tip.getBoundingClientRect()
  const gap = 8
  const margin = 8
  const vw = window.innerWidth
  const vh = window.innerHeight
  let placement: 'top' | 'bottom' = 'top'
  let top = rect.top - tipRect.height - gap
  if (top < margin) {
    placement = 'bottom'
    top = rect.bottom + gap
  }
  if (top + tipRect.height > vh - margin) {
    top = Math.max(margin, vh - margin - tipRect.height)
  }
  let left = rect.left + rect.width / 2 - tipRect.width / 2
  left = Math.max(margin, Math.min(left, vw - tipRect.width - margin))
  coords.top = Math.round(top)
  coords.left = Math.round(left)
  coords.placement = placement
}

async function showTooltip(id: string, trigger: HTMLElement | null) {
  if (!trigger || !import.meta.client) return
  activeId.value = id
  await nextTick()
  positionTooltip(trigger)
}

function onShow(id: string, e: MouseEvent | FocusEvent) {
  void showTooltip(id, e.currentTarget as HTMLElement | null)
}

function onHide(id: string) {
  if (activeId.value === id) hideTooltip()
}

function onEscape(e: KeyboardEvent) {
  if (activeId.value !== null) {
    e.stopPropagation()
    hideTooltip()
  }
}

function openField(field: PartyMaskedField) {
  hideTooltip()
  openPaywall({
    title: field.label,
    context: props.sectionTitle || undefined,
    preview: field.hint || props.preview || undefined,
  })
}

function onViewportChange() {
  if (activeId.value !== null) hideTooltip()
}

watch(isOpen, (open) => {
  if (open) hideTooltip()
})

onMounted(() => {
  window.addEventListener('scroll', onViewportChange, true)
  window.addEventListener('resize', onViewportChange)
})

onBeforeUnmount(() => {
  window.removeEventListener('scroll', onViewportChange, true)
  window.removeEventListener('resize', onViewportChange)
})
</script>

<template>
  <div class="pmf" :class="{ 'pmf--compact': props.compact }">
    <dl class="pmf__list">
      <div
        v-for="(field, idx) in normalized"
        :key="`${idx}-${field.key}`"
        class="pmf__row"
      >
        <dt class="pmf__label">{{ field.label }}</dt>
        <dd class="pmf__value-cell">
          <button
            type="button"
            class="pmf__value"
            :aria-label="`${field.label} — значение доступно в полной версии`"
            :aria-describedby="activeId === itemId(idx, field) ? tooltipId : undefined"
            @mouseenter="onShow(itemId(idx, field), $event)"
            @mouseleave="onHide(itemId(idx, field))"
            @focus="onShow(itemId(idx, field), $event)"
            @blur="onHide(itemId(idx, field))"
            @click="openField(field)"
            @keydown.escape="onEscape"
          >{{ field.value }}</button>
        </dd>
      </div>
    </dl>

    <Teleport to="body">
      <div
        v-show="activeId !== null"
        :id="tooltipId"
        ref="tooltipRef"
        class="pmf-tooltip"
        :class="`pmf-tooltip--${coords.placement}`"
        role="tooltip"
        :style="{ top: `${coords.top}px`, left: `${coords.left}px` }"
      >
        Доступно в полной версии. <strong>Нажмите</strong>, чтобы подключить.
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.pmf {
  min-width: 0;
}

.pmf__list {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0;
  margin: 0;
  border-top: 1px solid #ececec;
}

.pmf__row {
  min-width: 0;
  padding: 9px 16px 9px 0;
  border-bottom: 1px solid #ececec;
}

.pmf__row:nth-child(even) {
  padding-left: 16px;
  padding-right: 0;
  border-left: 1px solid #ececec;
}

.pmf__label {
  color: #77767a;
  font-family: var(--font-sans);
  font-size: 12px;
  line-height: 16px;
}

.pmf__value-cell {
  margin: 3px 0 0;
}

.pmf__value {
  display: inline-block;
  max-width: 100%;
  margin: -2px -4px;
  padding: 2px 4px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--text-mute, #5f6c7e);
  font-family: var(--font-sans);
  font-size: 18px;
  font-weight: 500;
  line-height: 25px;
  letter-spacing: 0.02em;
  text-align: left;
  overflow-wrap: anywhere;
  cursor: pointer;
  transition: color var(--dur-fast) ease, background var(--dur-fast) ease;
}

.pmf__value:hover {
  background: var(--brand-bg, #eaf1ff);
  color: var(--brand, #245fd8);
}

.pmf__value:focus-visible {
  outline: 2px solid var(--brand, #245fd8);
  outline-offset: 2px;
  color: var(--brand, #245fd8);
}

.pmf--compact .pmf__value {
  font-size: 16px;
  line-height: 22px;
}

.pmf-tooltip {
  position: fixed;
  z-index: 1150;
  width: max-content;
  max-width: min(290px, calc(100vw - 16px));
  padding: 10px 12px;
  border: 1px solid var(--line, #d5dde8);
  border-radius: 8px;
  background: var(--surface, #fff);
  box-shadow: 0 10px 28px rgba(15, 23, 42, 0.18);
  color: var(--text, #1f2937);
  font-family: var(--font-sans);
  font-size: 13px;
  line-height: 1.4;
  text-align: left;
  pointer-events: none;
}

.pmf-tooltip strong {
  font-weight: 700;
}

@media (max-width: 640px) {
  .pmf__list {
    grid-template-columns: minmax(0, 1fr);
  }

  .pmf__row,
  .pmf__row:nth-child(even) {
    padding: 9px 0;
    border-left: 0;
  }

  .pmf__value {
    font-size: 17px;
    line-height: 24px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .pmf__value {
    transition: none;
  }
}
</style>
