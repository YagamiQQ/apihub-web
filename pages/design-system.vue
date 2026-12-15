<script setup lang="ts">
useHead({
  title: 'Дизайн-система — ApiHub',
  meta: [{ name: 'robots', content: 'noindex, nofollow' }],
})

const retries = ref(0)

const colorTokens = [
  { name: '--bg', role: 'Фон страницы' },
  { name: '--bg-subtle', role: 'Вторичные поверхности' },
  { name: '--bg-muted', role: 'Плашки и чипы' },
  { name: '--line', role: 'Разделители' },
  { name: '--line-strong', role: 'Границы контролов' },
  { name: '--text', role: 'Основной графитовый текст' },
  { name: '--text-soft', role: 'Описания' },
  { name: '--text-mute', role: 'Подписи и метаданные' },
  { name: '--brand', role: 'Единственный акцент' },
  { name: '--brand-hover', role: 'Hover акцента' },
  { name: '--brand-soft', role: 'Мягкий фон акцента' },
  { name: '--brand-bg', role: 'Подложка акцента' },
  { name: '--ok', role: 'Успех / низкий риск' },
  { name: '--warn', role: 'Предупреждение / средний риск' },
  { name: '--bad', role: 'Ошибка / высокий риск' },
]

const statuses = [
  { label: 'Действующая', tone: 'ok' as const },
  { label: 'Ликвидирована', tone: 'bad' as const },
  { label: 'Требует проверки', tone: 'warn' as const },
  { label: 'Демо-пример', tone: 'neutral' as const },
  { label: 'Ответ API', tone: 'brand' as const },
]

const risks = [
  { level: 'low' as const, score: 12 },
  { level: 'medium' as const, score: 45 },
  { level: 'high' as const, score: 78 },
  { level: 'critical' as const, score: 95 },
  { level: 'unknown' as const, score: null },
]

const sizes = [
  { name: 'H1', cls: 'ds-h1', sample: 'Проверка контрагента по ИНН' },
  { name: 'H2', cls: 'ds-h2', sample: 'Риски и надёжность' },
  { name: 'Body', cls: 'ds-body', sample: 'Данные из официальных реестров с источником и датой.' },
  { name: 'Caption', cls: 'ds-caption', sample: 'Обновлено 15.12.2026 · источник: ЕГРЮЛ' },
]
</script>

<template>
  <section class="ds-page">
    <div class="container">
      <header class="ds-head">
        <p class="ds-eyebrow">Внутренний референс B1</p>
        <h1 class="ds-title">Дизайн-система ApiHub</h1>
        <p class="ds-lead">
          Нейтральная светлая тема, графитовый текст и один сдержанный акцент.
          Все компоненты используют только CSS-переменные из <code>legacy.css</code>.
        </p>
      </header>

      <section class="ds-section" aria-labelledby="ds-colors">
        <h2 id="ds-colors" class="ds-section__title">Цветовые токены</h2>
        <ul class="ds-swatches">
          <li v-for="token in colorTokens" :key="token.name" class="ds-swatch">
            <span class="ds-swatch__chip" :style="{ background: `var(${token.name})` }" aria-hidden="true" />
            <span class="ds-swatch__body">
              <code class="ds-swatch__name">{{ token.name }}</code>
              <span class="ds-swatch__role">{{ token.role }}</span>
            </span>
          </li>
        </ul>
      </section>

      <section class="ds-section" aria-labelledby="ds-typography">
        <h2 id="ds-typography" class="ds-section__title">Типографика и табличные цифры</h2>
        <div class="ds-type-grid">
          <div v-for="item in sizes" :key="item.name" class="ds-type-row">
            <span class="ds-type-label">{{ item.name }}</span>
            <span :class="item.cls">{{ item.sample }}</span>
          </div>
          <div class="ds-type-row">
            <span class="ds-type-label">Tabular</span>
            <span class="ds-nums">1 234 567,89 ₽ · 15.12.2026 · 99,8%</span>
          </div>
        </div>
      </section>

      <section class="ds-section" aria-labelledby="ds-statuses">
        <h2 id="ds-statuses" class="ds-section__title">Статусы и риски</h2>
        <div class="ds-row">
          <StatusBadge v-for="s in statuses" :key="s.label" :label="s.label" :tone="s.tone" />
        </div>
        <div class="ds-row">
          <RiskBadge v-for="r in risks" :key="r.level" :level="r.level" :score="r.score" />
        </div>
      </section>

      <section class="ds-section" aria-labelledby="ds-provenance">
        <h2 id="ds-provenance" class="ds-section__title">Источники, даты и суммы</h2>
        <div class="ds-row">
          <SourceBadge source="ЕГРЮЛ" updated-at="2026-12-15T09:30:00Z" />
          <SourceBadge source="ГИР БО" as-of="2025-12-31" />
          <SourceBadge source="БФО" :available="false" reason="источник не отвечает" />
          <SourceBadge source="ГИР БО" stale as-of="2022-12-31" />
        </div>
        <div class="ds-row">
          <DateValue :value="'2026-12-15'" />
          <DateValue :value="'2026-12-15T09:30:00Z'" mode="datetime" />
          <DateValue :value="null" empty-label="Нет данных" />
        </div>
        <div class="ds-row">
          <AmountValue :value="1250000" />
          <AmountValue :value="0" />
          <AmountValue :value="null" />
          <AmountValue :value="15" unit="/ проверка" />
        </div>
      </section>

      <section class="ds-section" aria-labelledby="ds-states">
        <h2 id="ds-states" class="ds-section__title">Empty / error / skeleton</h2>
        <div class="ds-states-grid">
          <EmptyState
            title="Нет отчётности за доступные годы"
            description="Источник доступен, но данные отсутствуют — это не ноль."
          />
          <ErrorState
            title="Источник недоступен"
            message="Не удалось получить ответ от сервиса. Повторите запрос позже."
            :hint="retries ? `Попыток повтора: ${retries}` : 'Данные других секций сохранены.'"
            @retry="retries++"
          />
          <LoadingSkeleton :rows="4" label="Загрузка карточки компании" />
          <LoadingSkeleton variant="card" :rows="3" label="Загрузка панели" />
        </div>
      </section>
    </div>
  </section>
</template>

<style scoped>
.ds-page {
  padding: 40px 0 72px;
  background: var(--bg);
}

.ds-head {
  max-width: 720px;
  margin-bottom: 36px;
}

.ds-eyebrow {
  margin: 0 0 8px;
  color: var(--brand);
  font-size: var(--text-xs);
  font-weight: var(--weight-bold);
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.ds-title {
  margin: 0 0 12px;
  color: var(--text);
  font-size: clamp(2rem, 4vw, 3rem);
  font-weight: var(--weight-heavy);
  line-height: var(--leading-tight);
  letter-spacing: var(--tracking-tight);
}

.ds-lead {
  margin: 0;
  color: var(--text-soft);
  font-size: var(--text-md);
  line-height: var(--leading-base);
}

.ds-lead code {
  font-size: var(--text-sm);
  color: var(--text);
}

.ds-section {
  padding: 28px 0;
  border-top: 1px solid var(--line);
}

.ds-section__title {
  margin: 0 0 16px;
  color: var(--text);
  font-size: var(--text-xl);
  font-weight: var(--weight-bold);
  line-height: var(--leading-snug);
}

.ds-swatches {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 10px;
  list-style: none;
}

.ds-swatch {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px;
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  background: var(--bg);
}

.ds-swatch__chip {
  width: 36px;
  height: 36px;
  flex: none;
  border: 1px solid var(--line);
  border-radius: var(--radius-sm);
}

.ds-swatch__body {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.ds-swatch__name {
  color: var(--text);
  font-family: var(--font-mono);
  font-size: var(--text-xs);
}

.ds-swatch__role {
  color: var(--text-mute);
  font-size: var(--text-xs);
}

.ds-type-grid {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.ds-type-row {
  display: grid;
  grid-template-columns: 88px minmax(0, 1fr);
  gap: 12px;
  align-items: baseline;
}

.ds-type-label {
  color: var(--text-mute);
  font-size: var(--text-xs);
  font-weight: var(--weight-bold);
  text-transform: uppercase;
  letter-spacing: 0.06em;
}

.ds-h1 {
  color: var(--text);
  font-size: clamp(2rem, 4vw, 3rem);
  font-weight: var(--weight-heavy);
  line-height: var(--leading-tight);
  letter-spacing: var(--tracking-tight);
}
.ds-h2 {
  color: var(--text);
  font-size: var(--text-2xl);
  font-weight: var(--weight-bold);
  line-height: var(--leading-snug);
}
.ds-body {
  color: var(--text-soft);
  font-size: var(--text-md);
  line-height: var(--leading-base);
}
.ds-caption {
  color: var(--text-mute);
  font-size: var(--text-xs);
  line-height: 1.5;
}
.ds-nums {
  color: var(--text);
  font-size: var(--text-sm);
  font-variant-numeric: tabular-nums;
}

.ds-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin-bottom: 12px;
}

.ds-states-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 14px;
}

@media (max-width: 600px) {
  .ds-type-row {
    grid-template-columns: 1fr;
    gap: 4px;
  }
}
</style>
