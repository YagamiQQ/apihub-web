<script setup lang="ts">
withDefaults(defineProps<{
  title: string
  preview?: string
  upgradeUrl: string
  compact?: boolean
  variant?: 'rows' | 'table' | 'chart'
}>(), {
  variant: 'rows',
})
</script>

<template>
  <div
    class="pc-paywall"
    :class="[{ 'pc-paywall--compact': compact }, `pc-paywall--${variant}`]"
  >
    <!-- Только нейтральные декоративные плейсхолдеры: реальных платных значений в DOM нет -->
    <div class="pc-paywall__skeleton" aria-hidden="true">
      <template v-if="variant === 'chart'">
        <div class="pc-paywall__sk-chart">
          <span class="pc-paywall__sk-ring" />
          <div class="pc-paywall__sk-legend">
            <span class="pc-paywall__sk-bar pc-paywall__sk-bar--lg" />
            <span class="pc-paywall__sk-bar pc-paywall__sk-bar--md" />
            <span class="pc-paywall__sk-bar pc-paywall__sk-bar--sm" />
          </div>
        </div>
      </template>

      <template v-else-if="variant === 'table'">
        <div class="pc-paywall__sk-row pc-paywall__sk-row--head">
          <span v-for="c in 4" :key="`h-${c}`" class="pc-paywall__sk-cell" />
        </div>
        <div v-for="r in 3" :key="`r-${r}`" class="pc-paywall__sk-row">
          <span v-for="c in 4" :key="`c-${r}-${c}`" class="pc-paywall__sk-cell" />
        </div>
      </template>

      <template v-else>
        <div v-for="r in 4" :key="`row-${r}`" class="pc-paywall__sk-row pc-paywall__sk-row--line">
          <span class="pc-paywall__sk-label" />
          <span class="pc-paywall__sk-value" />
        </div>
      </template>
    </div>

    <div class="pc-paywall__content">
      <span class="pc-paywall__icon" aria-hidden="true">
        <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <rect x="4" y="9" width="12" height="8" rx="2" />
          <path d="M7 9V6.5a3 3 0 0 1 6 0V9" />
          <circle cx="10" cy="13" r="1" fill="currentColor" stroke="none" />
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
  </div>
</template>

<style scoped>
.pc-paywall {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 172px;
  padding: 0;
  overflow: hidden;
  background: var(--surface);
  border: 1px solid var(--brand-200);
  border-left: 4px solid var(--brand);
  border-radius: var(--radius-lg);
  color: var(--text);
  transition: box-shadow var(--dur-base) ease, transform var(--dur-base) var(--ease-out);
}
.pc-paywall:hover { box-shadow: 0 8px 22px rgba(36, 95, 216, 0.12); transform: translateY(-2px); }
.pc-paywall--compact { min-height: 156px; }

.pc-paywall__skeleton {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 16px 18px;
  filter: blur(2.6px);
  opacity: 0.9;
  pointer-events: none;
  user-select: none;
}
.pc-paywall__sk-row {
  display: flex;
  gap: 10px;
  min-height: 20px;
}
.pc-paywall__sk-row--head .pc-paywall__sk-cell {
  height: 12px;
  background: var(--brand-200);
  border-color: transparent;
}
.pc-paywall__sk-cell {
  flex: 1;
  height: 20px;
  border-radius: 4px;
  background: var(--bg-subtle);
  border: 1px solid var(--line);
}
.pc-paywall__sk-cell:nth-child(1) { flex: 1.4; }
.pc-paywall__sk-cell:nth-child(2) { flex: 1.1; }
.pc-paywall__sk-cell:nth-child(3) { flex: 0.9; }
.pc-paywall__sk-cell:nth-child(4) { flex: 0.8; }
.pc-paywall__sk-row--line { align-items: center; justify-content: space-between; }
.pc-paywall__sk-label,
.pc-paywall__sk-value {
  display: block;
  height: 10px;
  border-radius: 5px;
  background: var(--bg-muted);
}
.pc-paywall__sk-label { width: 34%; background: var(--line); }
.pc-paywall__sk-value { width: 18%; background: var(--brand-200); }
.pc-paywall__sk-row--line:nth-child(2) .pc-paywall__sk-label { width: 42%; }
.pc-paywall__sk-row--line:nth-child(3) .pc-paywall__sk-label { width: 29%; }
.pc-paywall__sk-row--line:nth-child(4) .pc-paywall__sk-label { width: 38%; }

.pc-paywall__sk-chart {
  display: flex;
  align-items: center;
  gap: 16px;
  height: 100%;
  padding: 2px 6px;
}
.pc-paywall__sk-ring {
  width: 64px;
  height: 64px;
  flex: none;
  border-radius: 50%;
  border: 11px solid var(--bg-muted);
  border-top-color: var(--brand-300);
  border-right-color: var(--brand-200);
}
.pc-paywall__sk-legend { flex: 1; display: flex; flex-direction: column; gap: 8px; }
.pc-paywall__sk-bar { display: block; height: 9px; border-radius: 5px; background: var(--bg-muted); }
.pc-paywall__sk-bar--lg { width: 56%; background: var(--brand-200); }
.pc-paywall__sk-bar--md { width: 40%; }
.pc-paywall__sk-bar--sm { width: 28%; }

.pc-paywall__content {
  position: relative;
  z-index: 1;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 14px;
  width: calc(100% - 24px);
  max-width: 560px;
  margin: 12px;
  padding: 11px 13px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-sm);
}
.pc-paywall__icon {
  display: inline-grid;
  flex: none;
  place-items: center;
  width: 36px;
  height: 36px;
  color: var(--brand);
  background: var(--brand-bg);
  border: 1px solid var(--brand-200);
  border-radius: var(--radius-md);
}
.pc-paywall__body { flex: 1 1 200px; min-width: 0; }
.pc-paywall__title { font-family: var(--font-sans); font-size: 14px; font-weight: 600; line-height: 1.35; color: var(--text); }
.pc-paywall__preview { margin-top: 2px; font-size: 12.5px; line-height: 1.45; color: var(--text-soft); }
.pc-paywall__cta {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 40px;
  padding: 0 14px;
  font-size: 13px;
  font-weight: 600;
  color: var(--on-brand);
  text-decoration: none;
  background: var(--brand);
  border: 1px solid var(--brand);
  border-radius: var(--radius-sm);
  transition: background var(--dur-fast) ease, transform var(--dur-fast) var(--ease-out), box-shadow var(--dur-fast) ease;
}
.pc-paywall__cta:hover { background: var(--brand-hover); transform: translateY(-1px); box-shadow: 0 4px 12px var(--brand-glow); }
.pc-paywall__cta:active { transform: translateY(1px); }
.pc-paywall__cta:focus-visible { outline: 2px solid var(--brand); outline-offset: 2px; }

@media (max-width: 560px) {
  .pc-paywall { min-height: 190px; }
  .pc-paywall__content { flex-wrap: wrap; padding: 10px 11px; }
  .pc-paywall__cta { width: 100%; justify-content: center; min-height: 44px; }
}
@media (prefers-reduced-motion: reduce) {
  .pc-paywall, .pc-paywall__cta { transition: none; }
  .pc-paywall:hover, .pc-paywall__cta:hover, .pc-paywall__cta:active { transform: none; box-shadow: none; }
}
</style>
