<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, useId, watch } from 'vue'
import { type PartyMaskedField, normalizeMaskedFields } from '~/utils/party-report'

const MISSING_HINT = 'У нас пока нет этого поля — появится после подключения источника'

const props = withDefaults(defineProps<{
  fields?: PartyMaskedField[] | null
  publicFields?: PartyMaskedField[] | null
  sectionTitle?: string
  preview?: string | null
  compact?: boolean
}>(), {
  publicFields: null,
  sectionTitle: '',
  preview: null,
  compact: false,
})

const { openPaywall, isOpen } = usePaywallModal()

const uid = useId()
const tooltipId = `paywall-tip-${uid}`

const normalized = computed(() => normalizeMaskedFields(props.fields))
const normalizedPublic = computed(() => normalizeMaskedFields(props.publicFields))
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
    preview: field.missing
      ? (field.hint || MISSING_HINT)
      : (field.hint || props.preview || undefined),
    missing: field.missing === true,
  })
}

function openNotice() {
  hideTooltip()
  openPaywall({
    title: 'Доступ к полной информации ограничен',
    context: props.sectionTitle || undefined,
    preview: props.preview || undefined,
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
        v-for="(field, idx) in normalizedPublic"
        :key="`public-${idx}-${field.key}`"
        class="pmf__row pmf__row--public"
        data-field-kind="public"
      >
        <dt class="pmf__label">{{ field.label }}</dt>
        <dd class="pmf__value-cell">
          <span class="pmf__public-value">{{ field.value }}</span>
        </dd>
      </div>

      <div
        v-for="(field, idx) in normalized"
        :key="`${idx}-${field.key}`"
        class="pmf__row pmf__row--masked"
        :class="{ 'pmf__row--missing': field.missing }"
        data-field-kind="masked"
        :data-missing="field.missing ? 'true' : undefined"
      >
        <dt class="pmf__label">
          <span>{{ field.label }}</span>
          <span
            v-if="field.missing"
            class="pmf__missing-badge"
            :title="MISSING_HINT"
          >нет в источнике</span>
        </dt>
        <dd class="pmf__value-cell">
          <button
            type="button"
            class="pmf__value"
            :aria-label="`${field.label}: ${field.value} — значение доступно в полной версии${field.missing ? '. У нас пока нет этого поля — появится после подключения источника' : ''}`"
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

    <div v-if="normalized.length || normalizedPublic.length" class="pmf__notice" role="note">
      <div class="pmf__notice-body">
        <p class="pmf__notice-title">Доступ к полной информации ограничен</p>
        <p class="pmf__notice-text">Для просмотра оформите профессиональный доступ</p>
      </div>
      <button type="button" class="pmf__notice-btn" @click="openNotice">
        Подключить доступ
      </button>
    </div>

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
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 6px;
  color: #5f6368;
  font-family: var(--font-sans);
  font-size: 12px;
  line-height: 16px;
}

.pmf__value-cell {
  margin: 3px 0 0;
}

.pmf__public-value {
  display: inline-block;
  max-width: 100%;
  color: #35383b;
  font-family: var(--font-sans);
  font-size: 14px;
  font-weight: 400;
  line-height: 19px;
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;
}

.pmf__value {
  display: inline-block;
  max-width: 100%;
  margin: -2px -4px;
  padding: 2px 4px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--brand, #0354d8);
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
  color: var(--brand, #0354d8);
}

.pmf__value:focus-visible {
  outline: 2px solid var(--brand, #0354d8);
  outline-offset: 2px;
  background: var(--brand-bg, #eaf1ff);
  color: var(--brand, #0354d8);
}

.pmf__missing-badge {
  display: inline-flex;
  align-items: center;
  padding: 0 5px;
  border: 1px solid #f0c36b;
  border-radius: 3px;
  background: #fff6e0;
  color: #8a5a00;
  font-family: var(--font-sans);
  font-size: 10.5px;
  font-weight: 500;
  line-height: 15px;
  white-space: nowrap;
  cursor: help;
}

.pmf__row--missing .pmf__label > span:first-child {
  color: #8a5a00;
}

.pmf__row--missing .pmf__value {
  text-decoration: underline dotted #d99a1c;
  text-underline-offset: 3px;
}

.pmf--compact .pmf__value {
  font-size: 16px;
  line-height: 22px;
}

.pmf__notice {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 16px;
  margin-top: 12px;
  padding: 12px 14px;
  border: 1px solid var(--brand-200, #b9d0ff);
  border-left: 3px solid var(--brand, #0354d8);
  border-radius: 4px;
  background: var(--brand-bg, #eef3ff);
}

.pmf__notice-body {
  min-width: 0;
  flex: 1 1 220px;
}

.pmf__notice-title {
  margin: 0;
  color: #0c0e31;
  font-family: var(--font-sans);
  font-size: 14px;
  font-weight: 600;
  line-height: 19px;
}

.pmf__notice-text {
  margin: 2px 0 0;
  color: #4b5563;
  font-family: var(--font-sans);
  font-size: 13px;
  line-height: 18px;
}

.pmf__notice-btn {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 38px;
  padding: 0 16px;
  border: 1px solid var(--brand, #0354d8);
  border-radius: 4px;
  background: var(--brand, #0354d8);
  color: #fff;
  font-family: var(--font-sans);
  font-size: 13px;
  font-weight: 500;
  line-height: 18px;
  cursor: pointer;
  transition: background var(--dur-fast) ease, border-color var(--dur-fast) ease;
}

.pmf__notice-btn:hover {
  background: var(--brand-hover, #0243b5);
  border-color: var(--brand-hover, #0243b5);
}

.pmf__notice-btn:focus-visible {
  outline: 2px solid var(--brand, #0354d8);
  outline-offset: 2px;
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

  .pmf__notice {
    padding: 11px 12px;
  }

  .pmf__notice-btn {
    width: 100%;
    min-height: 42px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .pmf__value,
  .pmf__notice-btn {
    transition: none;
  }
}
</style>
