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
  gap: 14px 18px;
  padding: 16px 18px;
  background: var(--brand-bg);
  border: 1px solid var(--brand-200);
  border-left: 4px solid var(--brand);
  border-radius: var(--radius-md);
  color: var(--text);
  transition: box-shadow var(--dur-base) ease, transform var(--dur-base) var(--ease-out);
}
.pc-paywall:hover { box-shadow: 0 8px 22px rgba(36, 95, 216, 0.12); transform: translateY(-2px); }
.pc-paywall--compact { padding: 13px 16px; }
.pc-paywall__icon {
  display: inline-grid;
  flex: none;
  place-items: center;
  width: 36px;
  height: 36px;
  color: var(--brand);
  background: var(--surface);
  border: 1px solid var(--brand-200);
  border-radius: var(--radius-md);
}
.pc-paywall__body { flex: 1 1 240px; min-width: 0; }
.pc-paywall__title { font-family: var(--font-sans); font-size: 15px; font-weight: 600; line-height: 1.35; color: var(--text); }
.pc-paywall__preview { margin-top: 3px; font-size: 13px; line-height: 1.5; color: var(--text-soft); }
.pc-paywall__cta {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 44px;
  padding: 0 15px;
  font-size: 13px;
  font-weight: 600;
  color: var(--on-brand);
  text-decoration: none;
  background: var(--brand);
  border: 1px solid var(--brand);
  border-radius: var(--radius-md);
  transition: background var(--dur-fast) ease, transform var(--dur-fast) var(--ease-out), box-shadow var(--dur-fast) ease;
}
.pc-paywall__cta:hover { background: var(--brand-hover); transform: translateY(-1px); box-shadow: 0 4px 12px var(--brand-glow); }
.pc-paywall__cta:active { transform: translateY(1px); }
.pc-paywall__cta:focus-visible { outline: 2px solid var(--brand); outline-offset: 2px; }
@media (prefers-reduced-motion: reduce) {
  .pc-paywall, .pc-paywall__cta { transition: none; }
  .pc-paywall:hover, .pc-paywall__cta:hover, .pc-paywall__cta:active { transform: none; }
}
</style>
