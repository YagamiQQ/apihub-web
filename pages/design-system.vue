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
  { label: 'Ответ сервиса', tone: 'brand' as const },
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
          <SourceBadge source="Пример источника" as-of="2025-12-31" />
          <SourceBadge source="БФО" :available="false" reason="источник не отвечает" />
          <SourceBadge source="Пример источника" stale as-of="2022-12-31" />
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

      <section class="ds-section" aria-labelledby="ds-components">
        <h2 id="ds-components" class="ds-section__title">Компоненты и состояния</h2>
        <p class="ds-lead" style="margin-bottom: 16px">
          Единые состояния кнопок, полей, таблиц, вкладок, алертов, тегов и диалогов.
          Состояния hover/focus/active/loading/disabled/error показаны явными классами
          для стенда и совпадают с интерактивными псевдосостояниями.
        </p>

        <h3 class="ds-subtitle">Кнопки</h3>
        <div class="ds-row" role="group" aria-label="Состояния кнопок">
          <button type="button" class="ds-btn">Обычная</button>
          <button type="button" class="ds-btn ds-btn--hover">Hover</button>
          <button type="button" class="ds-btn ds-btn--focus">Focus</button>
          <button type="button" class="ds-btn ds-btn--active">Active</button>
          <button type="button" class="ds-btn ds-btn--disabled" disabled>Disabled</button>
          <button type="button" class="ds-btn ds-btn--loading" aria-busy="true">
            <span class="ds-spinner" aria-hidden="true" />Загрузка
          </button>
          <button type="button" class="ds-btn ds-btn--error">Ошибка</button>
        </div>
        <div class="ds-row" role="group" aria-label="Варианты кнопок">
          <button type="button" class="ds-btn">Обычная</button>
          <button type="button" class="ds-btn ds-btn--primary">Основная</button>
          <button type="button" class="ds-btn ds-btn--ghost">Вторичная</button>
          <button type="button" class="ds-btn ds-btn--danger">Опасная</button>
        </div>

        <h3 class="ds-subtitle">Поля</h3>
        <div class="ds-fields">
          <label class="ds-field">
            <span>Обычное поле</span>
            <input type="text" placeholder="Введите значение" value="1643003031">
          </label>
          <label class="ds-field ds-field--focus">
            <span>Фокус</span>
            <input type="text" value="Фокус на поле">
          </label>
          <label class="ds-field ds-field--error">
            <span>Ошибка</span>
            <input type="text" value="abc" aria-invalid="true" aria-describedby="ds-error-text">
            <small id="ds-error-text" role="alert">Проверьте ИНН: 10 или 12 цифр</small>
          </label>
          <label class="ds-field ds-field--disabled">
            <span>Недоступно</span>
            <input type="text" value="Недоступно" disabled>
          </label>
        </div>

        <h3 class="ds-subtitle">Теги и алерты</h3>
        <div class="ds-row">
          <StatusBadge label="Действующая" tone="ok" />
          <StatusBadge label="Требует проверки" tone="warn" />
          <StatusBadge label="Ликвидирована" tone="bad" />
          <StatusBadge label="Нет данных" tone="neutral" />
          <StatusBadge label="PRO" tone="brand" />
        </div>
        <div class="ds-alerts">
          <p class="ds-alert ds-alert--ok" role="status">Успех: реквизиты сохранены.</p>
          <p class="ds-alert ds-alert--warn" role="note">Предупреждение: источник устарел.</p>
          <p class="ds-alert ds-alert--error" role="alert">Ошибка: не удалось загрузить данные.</p>
          <p class="ds-alert ds-alert--info" role="note">Информация: отчёт не является выпиской ФНС.</p>
        </div>

        <h3 class="ds-subtitle">Вкладки</h3>
        <div class="ds-tabs" role="tablist" aria-label="Пример вкладок">
          <button type="button" role="tab" aria-selected="true" class="ds-tab">Сводка</button>
          <button type="button" role="tab" aria-selected="false" class="ds-tab">Финансы</button>
          <button type="button" role="tab" aria-selected="false" class="ds-tab" disabled>Недоступно</button>
        </div>

        <h3 class="ds-subtitle">Таблица</h3>
        <div class="b4-table-wrap" tabindex="0">
          <table class="b4-table ds-table">
            <caption>Пример таблицы с точными значениями и единицами</caption>
            <thead>
              <tr><th scope="col">Год</th><th scope="col">Выручка</th><th scope="col">Прибыль</th><th scope="col">Источник</th></tr>
            </thead>
            <tbody>
              <tr><th scope="row">2025</th><td>651 529 000 ₽</td><td>109 795 000 ₽</td><td>revexp</td></tr>
              <tr><th scope="row">2024</th><td>625 146 000 ₽</td><td>—</td><td>revexp</td></tr>
            </tbody>
          </table>
        </div>

        <h3 class="ds-subtitle">Диалог</h3>
        <div class="ds-dialog" role="dialog" aria-modal="false" aria-labelledby="ds-dialog-title" aria-describedby="ds-dialog-desc">
          <div class="ds-dialog__head">
            <h4 id="ds-dialog-title">Подтверждение заказа</h4>
            <button type="button" class="ds-dialog__close" aria-label="Закрыть диалог">×</button>
          </div>
          <p id="ds-dialog-desc" class="ds-dialog__text">
            В диалоге фокус остаётся внутри, Esc и крестик закрывают его, а фокус возвращается
            на кнопку-инициатор. Данные формы сохраняются до подтверждения или отмены.
          </p>
          <div class="ds-dialog__actions">
            <button type="button" class="ds-btn ds-btn--primary">Подтвердить</button>
            <button type="button" class="ds-btn ds-btn--ghost">Отмена</button>
          </div>
        </div>

        <h3 class="ds-subtitle">Локальные отклонения</h3>
        <ul class="ds-deviations">
          <li>Мятная основная кнопка на тёмном фоне главной/шапки — требование контраста тёмной темы (signal на desk-ink).</li>
          <li>Кнопки внутри карточки отчёта компактнее (44 px) из-за плотности таблиц; фокус и радиус общие.</li>
          <li>Статусные цвета рисков используют токены ok/warn/bad; оттенки не задаются локально.</li>
        </ul>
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

.ds-subtitle {
  margin: 22px 0 10px;
  color: var(--text);
  font-size: var(--text-md);
  font-weight: var(--weight-bold);
}

.ds-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 44px;
  padding: 0 16px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--text);
  font: 600 14px/1.2 var(--font-sans);
  cursor: pointer;
  transition: background var(--dur-fast) ease, border-color var(--dur-fast) ease, transform var(--dur-fast) ease;
}
.ds-btn:hover, .ds-btn--hover { border-color: var(--brand); background: var(--brand-bg); color: var(--brand); }
.ds-btn:focus-visible, .ds-btn--focus { outline: 2px solid var(--focus-ring); outline-offset: 2px; }
.ds-btn:active, .ds-btn--active { transform: translateY(1px); background: var(--brand-soft); }
.ds-btn:disabled, .ds-btn--disabled, .ds-btn[aria-busy="true"] { opacity: .65; cursor: not-allowed; }
.ds-btn--primary { border-color: var(--brand); background: var(--brand); color: var(--on-brand); }
.ds-btn--ghost { border-color: var(--line); background: transparent; color: var(--text-soft); }
.ds-btn--danger { border-color: var(--bad); background: var(--bad-bg); color: var(--bad); }
.ds-btn--error { border-color: var(--bad); color: var(--bad); background: var(--surface); }
.ds-btn--loading { pointer-events: none; }
.ds-spinner { width: 14px; height: 14px; border: 2px solid var(--line); border-top-color: var(--brand); border-radius: 50%; animation: ds-spin .8s linear infinite; }
@keyframes ds-spin { to { transform: rotate(360deg); } }

.ds-fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px 16px; }
.ds-field { display: flex; flex-direction: column; gap: 5px; min-width: 0; color: var(--text-soft); font-size: 13px; font-weight: 600; }
.ds-field input { min-height: 44px; padding: 0 12px; border: 1px solid var(--line-strong); border-radius: var(--radius-sm); background: var(--surface); color: var(--text); font: 400 15px/1.3 var(--font-sans); }
.ds-field--focus input { border-color: var(--brand); box-shadow: 0 0 0 3px var(--brand-glow); }
.ds-field--error input { border-color: var(--bad); }
.ds-field--error small { color: var(--bad); font-size: 12px; font-weight: 500; }
.ds-field--disabled input { background: var(--bg-subtle); color: var(--text-mute); }

.ds-alerts { display: grid; gap: 8px; margin-top: 8px; }
.ds-alert { margin: 0; padding: 10px 12px; border: 1px solid var(--line); border-radius: var(--radius-sm); font-size: 13px; line-height: 1.45; }
.ds-alert--ok { border-color: var(--ok-border); background: var(--ok-bg); color: var(--ok); }
.ds-alert--warn { border-color: var(--warn-border); background: var(--warn-bg); color: var(--warn); }
.ds-alert--error { border-color: var(--bad-border); background: var(--bad-bg); color: var(--bad); }
.ds-alert--info { border-color: var(--line-strong); background: var(--bg-subtle); color: var(--text-soft); }

.ds-tabs { display: flex; flex-wrap: wrap; gap: 4px; padding: 4px; border: 1px solid var(--line); border-radius: var(--radius-md); background: var(--bg-subtle); width: fit-content; max-width: 100%; }
.ds-tab { min-height: 44px; padding: 0 16px; border: 0; border-radius: var(--radius-sm); background: transparent; color: var(--text-soft); font: 600 14px/1.2 var(--font-sans); cursor: pointer; }
.ds-tab[aria-selected="true"] { background: var(--brand); color: var(--on-brand); }
.ds-tab:disabled { opacity: .55; cursor: not-allowed; }
.ds-tab:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 2px; }

.ds-table { min-width: 0; }
.ds-table caption { padding: 10px 12px; text-align: left; color: var(--text-mute); font-size: 12px; }
.ds-table td:not(:first-child), .ds-table th:not(:first-child) { text-align: right; font-variant-numeric: tabular-nums; }

.ds-dialog { max-width: 520px; padding: 20px; border: 1px solid var(--line); border-radius: var(--radius-xl); background: var(--surface); box-shadow: var(--shadow-lg); }
.ds-dialog__head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.ds-dialog__head h4 { margin: 0; color: var(--text); font-size: 18px; font-weight: 600; }
.ds-dialog__close { width: 36px; height: 36px; border: 1px solid var(--line); border-radius: var(--radius-sm); background: transparent; color: var(--text-soft); font-size: 18px; cursor: pointer; }
.ds-dialog__text { margin: 12px 0 16px; color: var(--text-soft); font-size: 14px; line-height: 1.5; }
.ds-dialog__actions { display: flex; flex-wrap: wrap; gap: 8px; }
.ds-deviations { margin: 0; padding-left: 20px; color: var(--text-soft); font-size: 13.5px; line-height: 1.6; }
@media (prefers-reduced-motion: reduce) { .ds-spinner { animation: none; } .ds-btn { transition: none; } }

@media (max-width: 600px) {
  .ds-type-row {
    grid-template-columns: 1fr;
    gap: 4px;
  }
}
</style>
