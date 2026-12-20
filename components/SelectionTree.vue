<script setup lang="ts">
import { reactive, watch } from 'vue'
import type { SelectionTreeNode } from '~/utils/selection'

const props = withDefaults(defineProps<{
  nodes: SelectionTreeNode[]
  modelValue: string[]
  idPrefix: string
  withCode?: boolean
  forceExpand?: boolean
  ariaLabel?: string
}>(), {
  withCode: false,
  forceExpand: false,
  ariaLabel: '',
})

const emit = defineEmits<{
  'update:modelValue': [value: string[]]
}>()

const expanded = reactive<Record<string, boolean>>({})

function safeId(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]+/g, '-')
}

function nodeId(node: SelectionTreeNode): string {
  return `${props.idPrefix}-${safeId(node.value || node.code || node.name)}`
}

function isExpanded(node: SelectionTreeNode): boolean {
  return expanded[node.value] ?? props.forceExpand
}

function toggleExpand(node: SelectionTreeNode) {
  expanded[node.value] = !isExpanded(node)
}

function isChecked(node: SelectionTreeNode): boolean {
  return props.modelValue.includes(node.value)
}

function toggleCheck(node: SelectionTreeNode) {
  const next = isChecked(node)
    ? props.modelValue.filter(v => v !== node.value)
    : [...props.modelValue, node.value]
  emit('update:modelValue', next)
}

watch(() => props.forceExpand, () => {
  for (const key of Object.keys(expanded)) delete expanded[key]
})
</script>

<template>
  <ul class="stree" :aria-label="ariaLabel || undefined">
    <li v-for="node in nodes" :key="node.value || node.name" class="stree__item">
      <div class="stree__row" :class="{ 'stree__row--parent': node.children?.length }">
        <button
          v-if="node.children?.length"
          type="button"
          class="stree__toggle"
          :aria-label="`${isExpanded(node) ? 'Свернуть' : 'Развернуть'}: ${node.name}`"
          :aria-expanded="isExpanded(node)"
          @click="toggleExpand(node)"
        >
          <UIcon
            name="i-lucide-chevron-right"
            class="stree__chevron"
            :class="{ 'stree__chevron--open': isExpanded(node) }"
            aria-hidden="true"
          />
        </button>
        <span v-else class="stree__spacer" aria-hidden="true" />
        <label :for="nodeId(node)" class="stree__label">
          <input
            :id="nodeId(node)"
            type="checkbox"
            class="stree__checkbox"
            :checked="isChecked(node)"
            @change="toggleCheck(node)"
          >
          <span class="stree__text">
            <span v-if="withCode && node.code" class="stree__code">{{ node.code }}.</span>
            <span class="stree__name">{{ node.name }}</span>
          </span>
        </label>
      </div>
      <SelectionTree
        v-if="node.children?.length && isExpanded(node)"
        :nodes="node.children"
        :model-value="modelValue"
        :id-prefix="`${idPrefix}-${safeId(node.value)}`"
        :with-code="withCode"
        :force-expand="forceExpand"
        @update:model-value="emit('update:modelValue', $event)"
      />
    </li>
  </ul>
</template>

<style scoped>
.stree {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.stree .stree {
  margin-left: 14px;
  padding-left: 4px;
  border-left: 1px solid var(--line);
}

.stree__row {
  display: flex;
  align-items: flex-start;
  gap: 0;
  min-height: 44px;
}

.stree__toggle {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  min-height: 44px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--text-mute);
  cursor: pointer;
  touch-action: manipulation;
  border-radius: var(--radius-xs);
}

.stree__toggle:hover {
  color: var(--brand);
  background: var(--bg-subtle);
}

.stree__toggle:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: -2px;
}

.stree__spacer {
  flex: none;
  width: 12px;
}

.stree__chevron {
  width: 16px;
  height: 16px;
  transition: transform var(--dur-fast) ease;
}

.stree__chevron--open {
  transform: rotate(90deg);
}

.stree__label {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: flex-start;
  gap: 8px;
  min-height: 44px;
  padding: 9px 6px 9px 2px;
  cursor: pointer;
  font-size: 13px;
  line-height: 1.35;
  color: var(--text);
  border-radius: var(--radius-xs);
}

.stree__label:hover {
  background: var(--bg-subtle);
}

.stree__checkbox {
  flex: none;
  width: 17px;
  height: 17px;
  margin: 0;
  accent-color: var(--brand);
  cursor: pointer;
}

.stree__text {
  min-width: 0;
  font-size: 14px;
}
.stree__row:hover { background:var(--bg); border-radius:6px }
.stree__row:has(> label input:checked) { background:var(--brand-bg) }
.stree__toggle[aria-expanded="true"] { color:var(--brand) }
@media (pointer:fine) {
  .stree__row, .stree__toggle, .stree__label { min-height:34px }
  .stree__label { padding-block:7px }
}

.stree__code {
  font-family: var(--font-mono);
  font-size: 12px;
  font-weight: 600;
  color: var(--text-soft);
  margin-right: 4px;
}

.stree__name {
  overflow-wrap: anywhere;
}

@media (prefers-reduced-motion: reduce) {
  .stree__chevron {
    transition: none;
  }
}
</style>
