<script setup lang="ts">
type Tone = 'ok' | 'warn' | 'bad' | 'neutral' | 'brand'

const props = withDefaults(defineProps<{
  label: string
  tone?: Tone
  dot?: boolean
}>(), {
  tone: 'neutral',
  dot: true,
})
</script>

<template>
  <span class="ds-status" :class="`ds-status--${props.tone}`">
    <span v-if="props.dot" class="ds-status__dot" aria-hidden="true" />
    <span class="ds-status__text">{{ props.label }}</span>
  </span>
</template>

<style scoped>
.ds-status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 100%;
  padding: 2px 9px;
  border: 1px solid var(--line);
  border-radius: var(--radius-pill);
  background: var(--bg-muted);
  color: var(--text-soft);
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
  line-height: 1.5;
  white-space: nowrap;
}

.ds-status__dot {
  width: 6px;
  height: 6px;
  flex: none;
  border-radius: 50%;
  background: currentColor;
}

.ds-status--ok {
  background: var(--ok-bg);
  border-color: var(--ok-border);
  color: var(--ok);
}

.ds-status--warn {
  background: var(--warn-bg);
  border-color: var(--warn-border);
  color: var(--warn);
}

.ds-status--bad {
  background: var(--bad-bg);
  border-color: var(--bad-border);
  color: var(--bad);
}

.ds-status--brand {
  background: var(--brand-bg);
  border-color: var(--brand-soft);
  color: var(--brand);
}

.ds-status--neutral {
  background: var(--bg-muted);
  border-color: var(--line);
  color: var(--text-soft);
}
</style>
