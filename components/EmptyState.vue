<script setup lang="ts">
const props = withDefaults(defineProps<{
  title: string
  description?: string
  icon?: string
}>(), {
  description: '',
  icon: 'i-lucide-inbox',
})
</script>

<template>
  <div class="ds-empty" role="status">
    <span class="ds-empty__icon" aria-hidden="true">
      <UIcon :name="props.icon" />
    </span>
    <div class="ds-empty__body">
      <p class="ds-empty__title">{{ props.title }}</p>
      <p v-if="props.description" class="ds-empty__desc">{{ props.description }}</p>
      <div v-if="$slots.default" class="ds-empty__actions">
        <slot />
      </div>
    </div>
  </div>
</template>

<style scoped>
.ds-empty {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 16px;
  border: 1px dashed var(--line-strong);
  border-radius: var(--radius-lg);
  background: var(--bg-subtle);
  color: var(--text-soft);
}

.ds-empty__icon {
  display: inline-grid;
  place-items: center;
  flex: none;
  width: 32px;
  height: 32px;
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  background: var(--bg);
  color: var(--text-mute);
  font-size: 16px;
}

.ds-empty__body {
  min-width: 0;
}

.ds-empty__title {
  margin: 0;
  color: var(--text);
  font-size: var(--text-sm);
  font-weight: var(--weight-bold);
  line-height: var(--leading-snug);
}

.ds-empty__desc {
  margin: 4px 0 0;
  font-size: var(--text-sm);
  line-height: 1.5;
  color: var(--text-soft);
}

.ds-empty__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 10px;
}
</style>
