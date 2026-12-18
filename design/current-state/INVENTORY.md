# Пакет текущего состояния сайта для дизайн-аудита Astra

Дата сбора: 2026-12-18. Собрано DeepSeek по задаче change
`party-web-audit-stability` (`apihub-web`). Это факты и скриншоты «как есть»;
дизайн-решения и макеты — зона Astra.

## 1. Скриншоты (live, 2026-12-18)

Каталог: `design/current-state/screenshots/`. Собрано аудитом
`scripts/party-site-reorg-redesign-audit.mjs` против `http://localhost:3000`
(карточка-пример: ИНН `0101000078` из загруженной демо-выборки 100 компаний).

| Файл | Экран |
|---|---|
| `home-1440.png`, `home-768.png`, `home-375.png` | Главная (полная страница) |
| `home-hero-1440.png`, `home-dropdown-1440.png` | Первый экран и подсказки |
| `pricing-1440.png`, `pricing-375.png` | Тарифы |
| `selection-1440.png`, `selection-375.png` | Подбор компаний `/companies` |
| `report-full-1440.png`, `report-full-375.png` | Карточка компании |
| `report-free-1440.png`, `report-relations-1440.png` | Карточка (free-режим/вкладка связей) |

Сырые метрики: `design/current-state/metrics.json`; axe по карточке:
`design/current-state/axe-report-full-1440.json`.

## 2. Маршруты (Nuxt pages)

| Маршрут | Файл | Назначение |
|---|---|---|
| `/` | `pages/index.vue` | главная: поиск, пример отчёта, блоки доверия |
| `/party/[id]` | `pages/party/[id].vue` | карточка компании/ИП (SSR) |
| `/companies` | `pages/companies.vue` | подбор компаний по фильтрам |
| `/pricing` | `pages/pricing.vue` | тарифы |
| `/products/party-check` | `pages/products/party-check.vue` | редирект на `/#ls-title` |
| `/products/find-party`, `/products/suggestions`, `/products/email-company`, `/products/auto`, `/products/clean` | `pages/products/*.vue` | продуктовые страницы/подсказки |
| `/monitoring` | `pages/monitoring.vue` | мониторинг организаций |
| `/account`, `/login`, `/signup`, `/reset-password` | `pages/*.vue` | кабинет/авторизация |
| `/docs/[slug]`, `/faq`, `/legal`, `/status` | `pages/*.vue` | документация/FAQ/юр./статус |
| `/design-system` | `pages/design-system.vue` | витрина компонентов (noindex) |
| `/admin/catalog` | `pages/admin/catalog.vue` | админка каталога |

BFF/серверные маршруты (`server/routes`):
- `api/[...path].ts` — прокси `/api/**` в gateway;
- `api/party-card.get.ts` — SSR/BFF карточки: ходит в gateway
  `/api/v1/party/check`, упаковывает DTO в opaque-конверт;
- `api/demo-party/[id].get.ts` — демо-фикстура карточки;
- `api/_ping.ts`, `content/**` — каталог/документация.

## 3. Компоненты (51 в `components/`)

- Каркас: `AppHeader`, `AppFooter`, `AppLogo`, `AuthModal`, `PaywallModal`.
- Карточка/отчёт: `PartyReportHero`, `PartyTabs`, `PartyReportNav`,
  `PartyReportSection`, `PartySummaryTiles`, `PartySourceSection`,
  `PartyCardSkeleton`, `PartyStickyPaywall`, `PartyPaywallCard`,
  `PartyMaskedFields`, `PartyNoDataNote`, `PartyPager`.
- Секции: `PartyEgrulSection`, `PartyFinanceSection`, `PartyFinanceChart`,
  `PartyFoundersSection`, `PartyRelationsSection`, `PartyRelationsGraph`,
  `PartyEntityDrawer`, `PartyActivitiesSection`, `PartyBranchesSection`,
  `PartyTaxesSection`, `PartyRisksSection`, `PartyInspectionsSection`,
  `PartyCourtsSection`, `PartyFsspSection`, `PartyCbrLicensesSection`,
  `PartyContractsSection`,
  `PartyRnpSection`, `PartyBankruptcySection`, `PartyEventsSection`,
  `PartyRegistriesSection`, `PartyRosstatSection`.
- Подбор: `CompanySelectionFilters`, `CompanySelectionCard`, `SelectionTree`.
- Примитивы: `StatusBadge`, `RiskBadge`, `SourceBadge`, `AmountValue`,
  `DateValue`, `EmptyState`, `ErrorState`, `LoadingSkeleton`.
- Composables: `useApi`, `useAuth`, `useAuthModal`, `useCatalog`,
  `useDictionaries`, `usePaywallModal`.

## 4. Стили и токены

- `assets/css/main.css` (480 строк): Tailwind v4 + `@nuxt/ui`, локальные
  `@font-face` (Rubik, IBM Plex Sans, IBM Plex Mono, Lora), `@theme` с
  палитрой `--color-brand-*` (`#EAF1FF…#0A1B45`, primary `#346DF1`,
  `--color-brand-600 #245FD8`) и `--color-accent-warm-*`.
- `assets/css/legacy.css` (1660 строк): `:root` — фактическая палитра
  «реестровое досье»: `--bg #EDF1F5`, `--bg-page #F9F9F9`, `--surface #FFFFFF`,
  `--text #1F2937`, `--text-soft #3D4A5C`, `--text-mute #5F6C7E`,
  `--brand #245FD8`, `--brand-hover #1C4FBF`, `--ok #08793A`,
  `--warn #8A4B00`, `--bad #C62F2F`, `--violet #6D4FD8`, `--teal #0E7C86`;
  радиусы/тени/типографика; стили всех `.rp-*`, `.pr-*`, `.ls-*`, `.tier`.
- Документ токенов: `design/TOKENS.md`.
- Шрифты лежат в `public/fonts` (внешних запросов нет — подтверждено аудитом:
  `externalFontRequests=0`).

## 5. Фактические контракты API

Контракт платформы: `apihub-party/contract/party-report.openapi.yaml`
(копия платформенного):
- `GET /api/v1/party/check?inn=...|ogrn=...` — отчёт; заголовки
  `X-Plan`/`X-Entitlements`/`X-Gateway-Auth` добавляет gateway; ответ
  `ApiResponse<PartyCheckRs>` с `sections.{available,locked,source,updated_at,data,preview}`;
- `GET /api/v1/party/search?q=...&limit=...&type=...` — поиск;
- `GET /api/v1/party/selection?...` — подбор компаний (фильтры/сортировка/
  пагинация, `limit≤100`, `offset≤10000`);
- `GET /api/v1/party/{id}/export?format=json|csv|xlsx|pdf`;
- `GET/DELETE /api/v1/party/monitoring...` — подписки/события;
- `GET /api/v1/dictionaries/{name}` — справочники;
- `GET /api/v1/suggest/**` — подсказки форм (suggestions).

Фактические вызовы web:
- SSR карточки: `GET {gatewayBase}/api/v1/party/check?inn|ogrn`;
- браузер: `GET /api/party-card?...` (BFF, opaque-конверт) и
  `/api/v1/party/search`, `/api/v1/party/selection`, `/api/v1/dictionaries/*`,
  `/api/v1/party/monitoring*`, `/api/v1/suggest/*` через `[...path].ts`.

## 6. Факты текущего аудита (live-прогон, `AUDIT_SOFT=1`)

- `axeChecks=40`, нарушений serious/critical: **26** (`aria-hidden-focus` 25,
  `color-contrast` 25, `scrollable-region-focusable` 1; на карточке —
  `design/current-state/axe-report-full-1440.json`).
- `consoleErrors=35`: 404 (75 ресурсов), hydration mismatch (15), 401 (5).
- Горизонтального overflow нет (`overflowStates=[]`), внешних шрифтов нет.
- Токены фона/текста совпадают (`tokensOk=true`); `pricingOk=true` (4 тарифа,
  без скидок/email-company), `drawerOk=true`, `singleInputOk=true`,
  `appFrameOk=true`, `exportControls=0`.
- `freeOk=false` (в live-прогоне plan=free не подменился на SSR: 0 PRO-статусов/
  preview/skeleton); `reportOk=false`/`navLayoutOk=false` — селектор `.pr-nav`
  на live-карточке не найден; `graphOk=null` (нет `.prg__node` без demo
  relations), `motionOk=false`; `suggestionDropdownOk=false` (suggestions-api
  контейнер остановлен).
- `skipped`: sticky-report (5 вьюпортов, `.pr-nav` не найден),
  graph-animation (2 режима, нет `.prg__node`). Сбор метрик/скриншотов при
  этом не падает — скрипт завершается с `AUDIT_SOFT=1` и кодом 0.

## 7. Ссылки на эталон/конкурентов

- `design/out/party-reorg/screenshots/` — скриншоты Rusprofile/Checko.
- `design/out/README.md`, `design/out/RESEARCH.md` — предыдущие исследования.
- `../apihub-platform/docs/audit/party-rusprofile-free-block-comparison.md` —
  сравнение free-блоков.
- `../apihub-platform/docs/architecture/rusprofile-card-gap-analysis.md` —
  разрывы карточки.

## 8. Воспроизведение

```bash
cd apihub-web
WEB_BASE=http://localhost:3000 PARTY_AUDIT_CARD_ID=0101000078 \
  OUT_DIR=/tmp/audit-redesign AUDIT_SOFT=1 \
  node scripts/party-site-reorg-redesign-audit.mjs
```
