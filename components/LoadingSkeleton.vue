<script setup lang="ts">
const props = withDefaults(defineProps<{
  label?: string
  rows?: number
  variant?: 'text' | 'card' | 'table'
}>(), {
  label: 'Загрузка данных…',
  rows: 3,
  variant: 'text',
})
</script>

<template>
  <div
    class="ds-skeleton"
    :class="`ds-skeleton--${props.variant}`"
    role="status"
    aria-live="polite"
    aria-busy="true"
  >
    <span class="visually-hidden">{{ props.label }}</span>
    <div class="ds-skeleton__bars" aria-hidden="true">
      <span
        v-for="n in Math.max(1, props.rows)"
        :key="n"
        class="ds-skeleton__bar"
        :class="{ 'ds-skeleton__bar--short': n === props.rows && props.rows > 1 }"
      />
    </div>
  </div>
</template>

<style scoped>
.ds-skeleton {
  width: 100%;
}

.ds-skeleton--card {
  padding: 16px;
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  background: var(--bg);
}

.ds-skeleton__bars {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.ds-skeleton--table .ds-skeleton__bars {
  gap: 1px;
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  overflow: hidden;
  background: var(--line);
}

.ds-skeleton__bar {
  display: block;
  height: 14px;
  border-radius: var(--radius-sm);
  background: var(--bg-muted);
  animation: ds-skeleton-pulse 1.4s ease-in-out infinite;
}

.ds-skeleton--table .ds-skeleton__bar {
  height: 38px;
  border-radius: 0;
  background: var(--bg);
}

.ds-skeleton--card .ds-skeleton__bar {
  height: 16px;
}

.ds-skeleton__bar--short {
  width: 62%;
}

@keyframes ds-skeleton-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.55; }
}

@media (prefers-reduced-motion: reduce) {
  .ds-skeleton__bar {
    animation: none;
  }
}
</style>
