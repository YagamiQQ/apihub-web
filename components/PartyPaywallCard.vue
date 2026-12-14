<script setup lang="ts">
defineProps<{
  title: string
  preview?: string
  upgradeUrl: string
  compact?: boolean
}>()
</script>

<template>
  <div class="pc-paywall" :class="{ 'pc-paywall--compact': compact }">
    <span class="pc-paywall__icon" aria-hidden="true">
      <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
        <rect x="4" y="9" width="12" height="8" rx="2" />
        <path d="M7 9V6.5a3 3 0 0 1 6 0V9" />
      </svg>
    </span>
    <div class="pc-paywall__body">
      <p class="pc-paywall__title">{{ title }} — доступно в PRO</p>
      <p v-if="preview" class="pc-paywall__preview">{{ preview }}</p>
    </div>
    <NuxtLink :to="upgradeUrl" class="pc-paywall__cta">
      Открыть в PRO
      <span class="visually-hidden"> — {{ title }}</span>
      <span aria-hidden="true">→</span>
    </NuxtLink>
  </div>
</template>

<style scoped>
.pc-paywall {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px 16px;
  padding: 14px 16px;
  background: var(--bg-subtle);
  border: 1px dashed var(--line-strong);
  border-radius: 12px;
}

.pc-paywall--compact {
  padding: 10px 12px;
}

.pc-paywall__icon {
  display: inline-grid;
  flex: none;
  place-items: center;
  width: 34px;
  height: 34px;
  color: var(--text-mute);
  background: var(--bg-muted);
  border: 1px solid var(--line);
  border-radius: 9px;
}

.pc-paywall__body {
  flex: 1 1 220px;
  min-width: 0;
}

.pc-paywall__title {
  font-size: 13.5px;
  font-weight: 800;
  line-height: 1.35;
  color: var(--text);
}

.pc-paywall__preview {
  margin-top: 2px;
  font-size: 12.5px;
  line-height: 1.45;
  color: var(--text-soft);
}

.pc-paywall__cta {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 36px;
  padding: 0 12px;
  font-size: 13px;
  font-weight: 700;
  color: var(--brand);
  text-decoration: none;
  background: var(--brand-bg);
  border: 1px solid var(--brand-soft);
  border-radius: 9px;
  transition: background var(--dur-fast) ease, border-color var(--dur-fast) ease;
}

.pc-paywall__cta:hover {
  color: var(--brand-hover);
  background: var(--brand-soft);
  border-color: var(--brand);
}

.pc-paywall__cta:focus-visible {
  outline: 2px solid var(--brand);
  outline-offset: 2px;
}
</style>
