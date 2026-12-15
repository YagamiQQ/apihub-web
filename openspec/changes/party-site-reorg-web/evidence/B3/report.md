# B3 — первый экран отчёта и sticky-навигация (evidence)

Дата: 2026-12-15. Ветка `party-site-reorg-web-B3` (база `party-site-reorg-web-B2`,
коммит `48348dc`). Change: `party-site-reorg-web` (ссылка на
`apihub-platform/openspec/changes/party-site-reorg`, часть B3).

## Что сделано

### B3.1 Первый экран (`components/PartyReportHero.vue`)
- Название (краткое/полное), ИНН/ОГРН/КПП, тип, ОПФ, регион, статус с
  провенансом (`status.source` + `status.updated_at`).
- Единый вердикт риска: `risk_level`, балл `scoring.score`, оценка, список
  факторов из `risks[]` (severity/message/source/evidence), без AI-текста;
  пустой список — явно «Рисков не выявлено».
- Ключевые факты строго из секций API: выручка (последний год `finance`),
  суды (`courts.summary`), ФССП (`fssp`), банкротство (`bankruptcy`), МСП
  (`identity` + секция `msp`). У каждого — источник и дата (`SourceBadge`).
- Состояния фактов: «Есть данные» / «Нет данных» / «Источник недоступен» /
  `PRO` (locked+preview, без платных значений; «нет данных» ≠ 0).
- Дата актуальности (`checked_at`), число источников (`sources.length`, в т.ч.
  недоступные), версия правил.
- Действия по состоянию доступа: «Отслеживать» (аноним → открытие входа;
  авторизованный → переключение с `aria-pressed` и сохранением в localStorage);
  при наличии locked-секций — primary CTA «Открыть PRO» → `/pricing`.
- **Экспорт/печать:** по решению владельца §3.4 п.5 и спеке
  `party-report-ui` («Экспорт и печать вне v1») кнопки/ссылки экспорта и
  печати не добавлялись; `scripts/party-reorg-b3-audit.mjs` проверяет 0
  контролов и 0 запросов `/export`.

### B3.2 Sticky-навигация и каркас секций
- `components/PartyReportNav.vue`: sticky-меню разделов в терминологии
  Rusprofile («Сводка», «Реквизиты», «Риски и надёжность», «Финансы»,
  «Налоги», «Суды», «Исполнительные производства», «Банкротство», «Проверки»,
  «Госзакупки», «РНП», «Лицензии», «Коды статистики», «Прочие реестры»,
  «Связи», «История», «Источники и методология») с якорями и счётчиками.
  Desktop — sticky-колонка (top 84px), mobile/tablet (≤960px) — sticky
  горизонтальный скролл-список (top 64px под шапкой, touch-target ≥44px).
  `aria-current="location"`, активный раздел по IntersectionObserver, клик/Enter
  переносит фокус на секцию (`tabindex="-1"`), hash обновляется,
  `prefers-reduced-motion` уважается (мгновенный переход).
- `components/PartyReportSection.vue`: каркас секций с явными состояниями
  («Есть данные / Нет данных / Источник недоступен / PRO»), провенансом
  (`SourceBadge`) у каждого блока, preview+CTA для locked (`PartyPaywallCard`),
  «Нет данных» с причиной (`PartyNoDataNote`), краткими сводками из данных
  секций (B4 заменит на детальные секции).
- `utils/party-report.ts`: типы контракта и чистые помощники состояний,
  счётчиков, сводок; без побочных эффектов.
- `pages/party/[id].vue`: переведена на новые компоненты, сохранены
  загрузка/ошибки/404/402/503 B2; добавлена резервная высота loading-состояния
  (CLS = 0); блок «Источники и методология» с провенансом и дисклеймером.
- `openspec/changes/party-site-reorg-web/specs/party-report-ui/spec.md`:
  добавлены требования и сценарии B3 (первый экран, состояния фактов/секций,
  sticky-навигация); `tasks.md`: отмечены B3.1/B3.2 (B3-A не отмечался).

## Проверки

- `GATEWAY_BASE=http://127.0.0.1:4010 API_BASE=http://127.0.0.1:4010 npm run build`
  — `Build complete!`, exit 0.
- `npm run validate:party-fixtures` — `OK: 43 checks passed`.
- `openspec validate party-site-reorg-web --strict` — valid.
- `scripts/party-reorg-b3-audit.mjs` (прод-сборка + мок):
  - **E2E: 9/9 passed**: первый экран PRO (все 5 фактов с провенансом,
    выручка 273 627 000 ₽); sticky-навигация (17 ссылок, счётчики, якоря,
    `aria-current`, фокус, клавиатура, sticky top=84 после прокрутки); free
    (locked+preview, 0 платных значений в DOM, CTA PRO); источник недоступен
    (причина, не 0); нет данных БФО (не 0); HIGH-риск (3 фактора);
    «Отслеживать» (аноним → вход, авторизованный → localStorage);
    mobile 375 (sticky top=64, touch-target 48px, overflow нет);
    prefers-reduced-motion (`scroll-behavior: auto`, transition 0.01ms).
  - **Axe: 15 проверок (5 состояний × 1440/768/375), 0 violations,
    0 serious/critical** — `axe/*.json`.
  - horizontal overflow — нет; export-контролов 0, запросов `/export` 0;
  - **max CLS = 0** (PerformanceObserver layout-shift, все 15 прогонов).
- Быстрый регресс B2 (в `/tmp`, evidence B2 не тронут):
  **Axe 27/27 без serious/critical, overflow нет, E2E 11/11 passed**.
- Hex в `pages/components/layouts/utils` — 0 совпадений (B1 правило токенов).

## Артефакты

- `audit.json`, `metrics.json`, `axe/*.json` (15 файлов),
  `screenshots/*.png` (5 состояний × 3 viewport), `commands.txt`,
  `diff-stat.txt`.
