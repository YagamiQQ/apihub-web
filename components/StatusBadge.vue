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
  padding: 2px var(--space-2);
  border: 1px solid var(--line);
  border-radius: 4px;
  background: var(--bg-muted);
  color: var(--text-soft);
  font-family: var(--font-sans);
  font-size: 12px;
  font-weight: 500;
  line-height: 1.45;
  letter-spacing: 0;
  white-space: normal;
  overflow-wrap: anywhere;
  min-width: 0;
}
.ds-status__dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  flex: none;
  background: currentColor;
}
.ds-status--ok {
  background: var(--ok-bg);
  border-color: var(--ok-border);
  color: var(--ok);
}
.ds-status--warn {
  background: var(--brass-bg);
  border-color: var(--brass-border);
  color: var(--warn);
}
.ds-status--bad {
  background: var(--bad-bg);
  border-color: var(--bad-border);
  color: var(--bad);
}
.ds-status--brand {
  background: var(--brand-bg);
  border-color: var(--brand-200);
  color: var(--brand);
}
.ds-status--neutral {
  background: var(--bg-muted);
  border-color: var(--line);
  color: var(--text-soft);
}
</style>
