<template>
  <div class="rp-skeleton" role="status" aria-live="polite" aria-busy="true">
    <span class="visually-hidden">Загружаем данные компании…</span>

    <div class="rp-skeleton__hero" aria-hidden="true">
      <div class="rp-sk-line rp-sk-line--eyebrow"></div>
      <div class="rp-sk-line rp-sk-line--title"></div>
      <div class="rp-sk-line rp-sk-line--subtitle"></div>
      <div class="rp-sk-chips">
        <span class="rp-sk-chip"></span>
        <span class="rp-sk-chip"></span>
        <span class="rp-sk-chip rp-sk-chip--short"></span>
      </div>
      <div class="rp-sk-meta">
        <div v-for="n in 6" :key="`hero-meta-${n}`" class="rp-sk-meta__item">
          <span class="rp-sk-line rp-sk-line--label"></span>
          <span class="rp-sk-line rp-sk-line--value"></span>
        </div>
      </div>
    </div>

    <div class="rp-skeleton__tabs" aria-hidden="true">
      <span v-for="n in 8" :key="`tab-${n}`" class="rp-sk-tab"></span>
    </div>

    <div class="rp-skeleton__body" aria-hidden="true">
      <aside class="rp-skeleton__aside">
        <div v-for="n in 6" :key="`tile-${n}`" class="rp-sk-card rp-sk-card--tile">
          <span class="rp-sk-line rp-sk-line--label"></span>
          <span class="rp-sk-block rp-sk-block--value"></span>
          <span class="rp-sk-line rp-sk-line--hint"></span>
        </div>
      </aside>

      <div class="rp-skeleton__main">
        <section class="rp-sk-card rp-sk-card--section">
          <span class="rp-sk-line rp-sk-line--section-title"></span>
          <div class="rp-sk-rows">
            <div v-for="n in 4" :key="`row-${n}`" class="rp-sk-row">
              <span class="rp-sk-line rp-sk-line--row-label"></span>
              <span class="rp-sk-line rp-sk-line--row-value"></span>
            </div>
          </div>
        </section>

        <section class="rp-sk-card rp-sk-card--section">
          <span class="rp-sk-line rp-sk-line--section-title"></span>
          <div class="rp-sk-chart">
            <span v-for="n in 7" :key="`bar-${n}`" class="rp-sk-chart__bar" :style="{ height: `${34 + (n % 4) * 14}%` }"></span>
          </div>
        </section>
      </div>
    </div>
  </div>
</template>

<style scoped>
.rp-skeleton {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 18px 0 36px;
}

.rp-skeleton__hero,
.rp-skeleton__tabs,
.rp-sk-card {
  border: 1px solid var(--line);
  border-radius: var(--radius-sm, 4px);
  background: var(--surface, #fff);
}

.rp-skeleton__hero {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 20px;
}

.rp-sk-line,
.rp-sk-block,
.rp-sk-chip,
.rp-sk-tab,
.rp-sk-chart__bar {
  display: block;
  border-radius: 3px;
  background: linear-gradient(90deg, var(--bg-muted, #eef1f5) 25%, #f8f9fb 37%, var(--bg-muted, #eef1f5) 63%);
  background-size: 400% 100%;
  animation: rp-sk-shimmer 1.5s ease-in-out infinite;
}

.rp-sk-line { height: 12px; }
.rp-sk-line--eyebrow { width: 120px; height: 10px; }
.rp-sk-line--title { width: min(620px, 82%); height: 30px; }
.rp-sk-line--subtitle { width: min(420px, 58%); height: 14px; }
.rp-sk-line--label { width: 42%; height: 10px; }
.rp-sk-line--value { width: 68%; height: 14px; }
.rp-sk-line--hint { width: 55%; height: 10px; }
.rp-sk-line--section-title { width: 220px; max-width: 55%; height: 18px; margin-bottom: 16px; }
.rp-sk-line--row-label { width: 32%; height: 12px; }
.rp-sk-line--row-value { width: 48%; height: 12px; }

.rp-sk-chips { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 4px; }
.rp-sk-chip { width: 110px; height: 26px; border-radius: 13px; }
.rp-sk-chip--short { width: 76px; }

.rp-sk-meta {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px 24px;
  margin-top: 10px;
  padding-top: 16px;
  border-top: 1px solid var(--line);
}
.rp-sk-meta__item { display: flex; flex-direction: column; gap: 7px; }

.rp-skeleton__tabs {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  overflow: hidden;
}
.rp-sk-tab { flex: 0 0 auto; width: 78px; height: 28px; border-radius: 4px; }
.rp-sk-tab:nth-child(3n) { width: 104px; }
.rp-sk-tab:nth-child(4n) { width: 64px; }
.rp-sk-tab:nth-child(5n) { width: 92px; }

.rp-skeleton__body {
  display: grid;
  grid-template-columns: 340px minmax(0, 1fr);
  gap: 14px;
  align-items: start;
}

.rp-skeleton__aside {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.rp-skeleton__main { display: flex; flex-direction: column; gap: 14px; min-width: 0; }

.rp-sk-card { padding: 14px; }
.rp-sk-card--tile { display: flex; flex-direction: column; gap: 8px; min-height: 96px; }
.rp-sk-card--section { padding: 18px 20px; }

.rp-sk-block--value { width: 72%; height: 24px; }

.rp-sk-rows { display: flex; flex-direction: column; gap: 0; }
.rp-sk-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 12px 0;
  border-bottom: 1px solid var(--line);
}
.rp-sk-row:first-child { padding-top: 0; }
.rp-sk-row:last-child { border-bottom: 0; padding-bottom: 0; }

.rp-sk-chart {
  display: flex;
  align-items: flex-end;
  gap: 12px;
  height: 110px;
  padding-top: 8px;
}
.rp-sk-chart__bar { flex: 1 1 0; min-width: 8px; border-radius: 2px 2px 0 0; }

@keyframes rp-sk-shimmer {
  0% { background-position: 100% 0; }
  100% { background-position: 0 0; }
}

@media (max-width: 1023px) {
  .rp-skeleton__body { grid-template-columns: minmax(0, 1fr); }
  .rp-skeleton__aside { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}

@media (max-width: 640px) {
  .rp-skeleton { padding-top: 10px; }
  .rp-skeleton__hero { padding: 14px; }
  .rp-sk-meta { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px 16px; }
  .rp-skeleton__aside { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .rp-sk-card--section { padding: 14px; }
}

@media (prefers-reduced-motion: reduce) {
  .rp-sk-line,
  .rp-sk-block,
  .rp-sk-chip,
  .rp-sk-tab,
  .rp-sk-chart__bar {
    animation: none;
    background: var(--bg-muted, #eef1f5);
  }
}
</style>
