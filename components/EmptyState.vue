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
  gap: 14px;
  padding: 20px;
  border: 1px solid var(--line);
  border-left: 3px solid var(--line-strong);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--text-soft);
}
.ds-empty__icon {
  display: inline-grid;
  place-items: center;
  flex: none;
  width: 34px;
  height: 34px;
  border: 1px solid var(--line);
  border-radius: var(--radius-xs);
  background: var(--bg);
  color: var(--text-mute);
  font-size: 17px;
}
.ds-empty__body { min-width: 0; }
.ds-empty__title { margin: 0; font-family: var(--font-display); color: var(--text); font-size: 18px; font-weight: 600; line-height: 1.3; }
.ds-empty__desc { margin: 5px 0 0; font-size: var(--text-sm); line-height: 1.55; color: var(--text-soft); max-width: 62ch; }
.ds-empty__actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 14px; }
</style>
