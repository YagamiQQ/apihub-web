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
  background: var(--code-bg);
  border: 1px solid var(--code-border);
  border-left: 4px solid var(--brass);
  border-radius: var(--radius-sm);
  color: var(--code-text);
}
.pc-paywall--compact { padding: 13px 16px; }
.pc-paywall__icon {
  display: inline-grid;
  flex: none;
  place-items: center;
  width: 36px;
  height: 36px;
  color: var(--brass-border);
  background: rgba(255,255,255,0.04);
  border: 1px solid var(--code-border);
  border-radius: var(--radius-xs);
}
.pc-paywall__body { flex: 1 1 240px; min-width: 0; }
.pc-paywall__title { font-family: var(--font-display); font-size: 16px; font-weight: 600; line-height: 1.35; color: var(--code-text); }
.pc-paywall__preview { margin-top: 3px; font-size: 13px; line-height: 1.5; color: var(--code-mute); }
.pc-paywall__cta {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 44px;
  padding: 0 15px;
  font-size: 13px;
  font-weight: 600;
  color: var(--code-bg);
  text-decoration: none;
  background: var(--brass-border);
  border: 1px solid var(--brass-border);
  border-radius: var(--radius-xs);
  transition: background var(--dur-fast) ease, transform var(--dur-fast) var(--ease-out);
}
.pc-paywall__cta:hover { background: var(--brass-bg); }
.pc-paywall__cta:active { transform: translateY(1px); }
.pc-paywall__cta:focus-visible { outline: 2px solid var(--brass-border); outline-offset: 2px; }
</style>
