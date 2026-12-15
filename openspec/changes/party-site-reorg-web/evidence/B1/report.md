# B1 — дизайн-система и shell (task-agent report)

Дата: 2026-12-15. Change: `party-site-reorg-web` (платформенный
`party-site-reorg`, часть B, этап B1). Ветка: `party-site-reorg-web-B1`.
Задачи: B1.1 (токены/компоненты) и B1.2 (shell). Приёмка B1-A — за
acceptance-agent.

## Что сделано

### B1.1 — токены и компоненты

- Новые токены в `assets/css/legacy.css` (`:root`) и `assets/css/main.css`
  (`@theme static`), документация — `design/TOKENS.md`:
  - нейтральная светлая тема: `--bg #FFFFFF`, `--bg-subtle #F6F6F4`,
    `--bg-muted #ECECE8`, `--line #DEDED8`, `--line-strong #6E7176`;
  - графитовый текст: `--text #1C1F24` (16.52:1 на белом),
    `--text-soft #3E434A` (9.97:1), `--text-mute #5D626B` (6.13:1 / 5.67:1
    на `--bg-subtle`);
  - единственный сдержанный акцент — глубокий сливовый `--brand #5B3E8C`
    (8.36:1 с белым), hover `#472F70` (11.00:1), `--brand-soft #E7DFF1`,
    `--brand-bg #F5F1FA`. Не используются бренд-цвета конкурентов
    (синие Rusprofile/Checko, голубой/зелёный DataNewton, красный DaData);
    старые `--accent-warm*` переведены в алиасы акцента;
  - семантические пары статусов/рисков: `--ok #146C43`/`--ok-bg #E9F5EE`
    (5.76:1), `--warn #8A5300`/`--warn-bg #FBF2E3` (5.70:1),
    `--bad #B42318`/`--bad-bg #FCEEEC` (5.82:1), `--risk-*`,
    `--source-*`, `--code-*`, `--overlay*`, `--focus-ring`;
  - шкалы типографики (`--text-xs…4xl`, `--leading-*`, `--weight-*`,
    `--tracking-tight`), отступов (`--space-1…16`), радиусов
    (`--radius-xs…pill`), нейтральных теней (`--shadow-xs…lg`) и движения
    (`--dur-fast/base/slow`, `--ease-out/in`);
  - глобальный `@media (prefers-reduced-motion: reduce)` отключает анимации и
    transition, `scroll-behavior: auto`; `font-variant-numeric: tabular-nums`
    у дат/сумм/счётчиков.
- Компоненты дизайн-системы (только токены, без hex):
  `StatusBadge.vue`, `RiskBadge.vue`, `SourceBadge.vue`, `DateValue.vue`,
  `AmountValue.vue`, `EmptyState.vue`, `ErrorState.vue`,
  `LoadingSkeleton.vue`. `SourceBadge` различает `available=false`
  («источник недоступен» + причина) и `stale` («устаревшие данные»);
  `AmountValue` показывает «Нет данных» для `null/undefined` (≠ 0);
  `DateValue` — `<time datetime>`/«—».
- Внутренняя витрина `/design-system` (`pages/design-system.vue`, `noindex`,
  не в публичной навигации) показывает все токены и состояния компонентов;
  использована для axe и скриншотов B1. `StatusBadge` также внедрён в
  карточку демо на главной.
- Убраны все hex-значения из `pages/`, `components/`, `layouts/` (было 73,
  стало 0; проверка в `commands.txt`); градиент в `pages/docs/[slug].vue`
  заменён на токен; тёмные панели кода переведены на `--code-*`; светлый
  футер — на `--bg-subtle`/`--text-*`; сброс пароля, статус, мониторинг,
  кабинет, подсказки — на семантические токены.
- `app.config.ts`: `primary: 'brand'`, `neutral: 'stone'`; `nuxt.config.ts`:
  title/description под проверку контрагентов.

### B1.2 — shell

- `components/AppHeader.vue` переписан:
  - desktop: логотип `ApiHub`, «Проверка контрагента» (`/products/party-check`),
    «Тарифы» (`/pricing`), «API/Документация» (`/docs/find-party`), «Войти»
    (гость) / «Кабинет» + «Выйти» (авторизованный), для админа — «Админ»;
  - мобильный drawer (`≤960px`): `role="dialog"`, `aria-modal`, focus-trap,
    Escape, возврат фокуса на бургер, `aria-expanded`/`aria-controls`,
    блокировка скролла body, тач-цели ≥44px; в drawer — те же пункты +
    «Войти»/«Получить ключ» (гость) или «Выйти» (авторизованный);
  - прежние dropdown «Каталог API» и «Продукты» с подсказками/адресами
    удалены; `aria-current="page"` для активных ссылок.
- `components/AppFooter.vue`: светлый футер с колонками «Сервис»,
  «Источники» (официальные ссылки: ЕГРЮЛ/ЕГРИП, ГИР БО, ЕИС, Федресурс,
  ФССП, ЕРП/ЕРКНМ), «Документы» (оферта, политика ПД 152-ФЗ, реквизиты,
  статус), контактами и дисклеймером «не является официальной выпиской»;
  ссылок на подсказки/адреса/email-продукты нет.
- `layouts/default.vue`: skip-link в токенах, `main#main`, landmarks
  header/nav/main/footer.
- `components/AppLogo.vue`: вордмарк `ApiHub`, знак на `--brand`.
- Скрытие продуктов подсказок/адресов из публичной навигации:
  - в шапке/футере/лендинге `/` больше нет карточек/ссылок «Подсказки»,
    адресов и «Компания по email»; лендинг показывает только «Проверку
    контрагентов»; на `/pricing` убраны ссылки/упоминания подсказок и
    геокодирования адресов; на `/products/find-party` убрана ссылка
    «Подсказки по компаниям»;
  - сами страницы и роуты `/products/suggestions`, `/products/email-company`,
    `/docs/suggest-*`, `/docs/geocode-address` не удалены и не сломаны
    (прямой ответ 200 проверен).

## Изменённые/добавленные файлы

- Токены/стили: `assets/css/legacy.css`, `assets/css/main.css`,
  `app.config.ts`, `design/TOKENS.md`.
- Компоненты: `components/AppHeader.vue`, `components/AppFooter.vue`,
  `components/AppLogo.vue`, `components/StatusBadge.vue`,
  `components/RiskBadge.vue`, `components/SourceBadge.vue`,
  `components/DateValue.vue`, `components/AmountValue.vue`,
  `components/EmptyState.vue`, `components/ErrorState.vue`,
  `components/LoadingSkeleton.vue`.
- Layout/конфиг: `layouts/default.vue`, `nuxt.config.ts`.
- Страницы (токены/скрытие продуктов/фикс axe): `pages/index.vue`,
  `pages/pricing.vue`, `pages/products/find-party.vue`,
  `pages/products/party-check.vue`, `pages/products/suggestions.vue`,
  `pages/products/email-company.vue`, `pages/docs/[slug].vue`,
  `pages/account.vue`, `pages/monitoring.vue`, `pages/reset-password.vue`,
  `pages/status.vue`, `components/AuthModal.vue`; новая витрина
  `pages/design-system.vue`.
- Скрипт audit: `scripts/party-reorg-b1-audit.mjs`.
- Tasks/evidence: `openspec/changes/party-site-reorg-web/tasks.md`,
  `openspec/changes/party-site-reorg-web/evidence/B1/*`.
- Не тронуты и остались в рабочем дереве несвязанные незакоммиченные
  артефакты B0/C0: `package.json` (скрипты мока), `fixtures/party-site-reorg/`,
  `scripts/party-mock.mjs`, `scripts/validate-party-fixtures.mjs`,
  `scripts/verify-party-web-mock.mjs`, остальные файлы
  `openspec/changes/party-site-reorg-web/` (кроме B1).

## Проверки

Полные команды/вывод — `evidence/B1/commands.txt`, метрики —
`evidence/B1/audit.json`, axe-отчёты — `evidence/B1/axe/*.json`.

- `npm run build` — `Build complete!`, exit 0.
- `scripts/party-reorg-b1-audit.mjs` (Playwright + axe-core, теги
  wcag2a/2aa/21a/21aa/22aa):
  - 24 проверки (8 страниц × 3 viewport: `/`, `/products/party-check`,
    `/products/find-party`, `/pricing`, `/design-system`,
    `/docs/find-party`, `/faq`, `/legal`; 1440/768/375) —
    **0 serious/critical нарушений** (всего 0 violations);
  - горизонтального overflow нет ни на одной странице/ширине;
  - `h1` = 1, landmarks header/nav/main/footer присутствуют на всех;
  - в nav/footer/заголовке 0 ссылок на подсказки/адреса
    (`/products/suggestions`, `/products/email-company`, `/docs/suggest*`);
  - desktop-меню: «Проверка контрагента», «Тарифы», «API/Документация»,
    кнопка «Войти»; бургер на desktop скрыт;
  - мобильный drawer (375): бургер видим, открывается, `role=dialog`,
    `aria-modal=true`, `aria-expanded=true`, фокус внутри, среди ссылок нет
    скрытых продуктов; Escape закрывает, `aria-expanded=false`, фокус
    возвращается на бургер;
  - keyboard-first: первый Tab — видимый skip-link «Перейти к содержимому»
    (outline 2px solid), второй — логотип ApiHub (focus ring есть).
- `grep -rnoE '#[0-9a-fA-F]{3,8}\b' pages components layouts | wc -l` → `0`.
- `npx --no-install openspec validate party-site-reorg-web --strict` →
  `Change 'party-site-reorg-web' is valid`.
- Исправлено по axe: `pricing` на 375 давал serious
  `scrollable-region-focusable` у таблицы сравнения — добавлены
  `tabindex="0"`, `role="region"`, `aria-label`.

## Скриншоты (`evidence/B1/screenshots/`)

- `home-{1440,768,375}.png` (fullPage)
- `pricing-{1440,768,375}.png` (fullPage)
- `design-system-{1440,768,375}.png` (fullPage)
- `party-check-{1440,768,375}.png` (viewport)
- `find-party-{1440,768,375}.png` (viewport)

## Риски / ограничения

- B2–B6 не входят в B1: новый поиск на главной, каркас/секции отчёта и
  интеграция с `/api/v1/party/**` будут делать следующие этапы; главная
  по-прежнему использует существующий демо-виджет.
- `openspec/specs/site-shell/spec.md` и `design-system/spec.md` в основном
  дереве всё ещё описывают старую синюю палитру и старое меню — их нужно
  синхронизировать delta-спеками/при архивации change, чтобы не было
  противоречия с решениями §3.4.
- `/pricing` сохраняет карточку pay-as-you-go «Компания по email» — это не
  продукт подсказок/адресов; если владелец захочет скрыть и его до v2,
  нужно решение на B5.
- Витрина `/design-system` — внутренний `noindex`-референс; при желании её
  можно убрать из production после приёмки B1.
- Шрифты Google Fonts в офлайн-аудите блокируются (fallback на системный
  шрифт); на целевом стенде с сетью используется Plus Jakarta Sans /
  JetBrains Mono.
- Скриншоты-эталоны визуальной регрессии — B6; в B1 только evidence.
