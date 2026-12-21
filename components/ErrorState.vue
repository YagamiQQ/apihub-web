<script setup lang="ts">
const props = withDefaults(defineProps<{
  title?: string
  message?: string
  retryLabel?: string
  showRetry?: boolean
  hint?: string
}>(), {
  title: 'Не удалось получить данные',
  message: '',
  retryLabel: 'Повторить',
  showRetry: true,
  hint: '',
})

const emit = defineEmits<{ retry: [] }>()
</script>

<template>
  <div class="ds-error" role="alert">
    <span class="ds-error__icon" aria-hidden="true">
      <UIcon name="i-lucide-circle-alert" />
    </span>
    <div class="ds-error__body">
      <p class="ds-error__title">{{ props.title }}</p>
      <p v-if="props.message" class="ds-error__message">{{ props.message }}</p>
      <p v-if="props.hint" class="ds-error__hint">{{ props.hint }}</p>
      <div class="ds-error__actions">
        <button
          v-if="props.showRetry"
          type="button"
          class="ds-error__retry"
          @click="emit('retry')"
        >
          {{ props.retryLabel }}
        </button>
        <slot />
      </div>
    </div>
  </div>
</template>

<style scoped>
.ds-error {
  display: flex;
  align-items: flex-start;
  gap: 14px;
  padding: var(--space-4) var(--space-5);
  border: 1px solid var(--bad-border);
  border-left: 4px solid var(--bad);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--bad);
}
.ds-error__icon { flex: none; display: inline-grid; place-items: center; width: 24px; height: 24px; font-size: 20px; }
.ds-error__body { min-width: 0; flex: 1; }
.ds-error__title { margin: 0; color: var(--bad); font-family: var(--font-display); font-size: 19px; font-weight: 600; line-height: 1.3; }
.ds-error__message { margin: 6px 0 0; color: var(--text-soft); font-size: var(--text-sm); line-height: 1.55; overflow-wrap: anywhere; }
.ds-error__hint { margin: 5px 0 0; color: var(--text-mute); font-size: var(--text-xs); line-height: 1.55; }
.ds-error__actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 14px; }
.ds-error__retry {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: var(--control-min-height);
  padding: 0 var(--space-4);
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--text);
  font-family: var(--font-sans);
  font-size: var(--text-sm);
  font-weight: 600;
  cursor: pointer;
  transition: background var(--dur-fast) ease, border-color var(--dur-fast) ease, transform var(--dur-fast) var(--ease-out);
}
.ds-error__retry:hover { background: var(--bg-subtle); border-color: var(--text); }
.ds-error__retry:active { transform: translateY(1px); }
</style>
