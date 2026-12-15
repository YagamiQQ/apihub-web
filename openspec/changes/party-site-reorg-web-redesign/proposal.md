## Why

Принятая в B1–B4 тема (plum-акцент, Plus Jakarta Sans, набор карточек)
решала задачу «строгий нейтральный отчёт», но оставалась близкой к
типовому SaaS-шаблону и не давала сайту собственного узнаваемого языка.
Владелец поставил задачу: забыть применённые стили и переработать дизайн
сайта с нуля, опираясь на скилы дизайна и аудит конкурентов
(Rusprofile/Checko/DataNewton/Synapsenet), сохранив функциональность,
контракт API, доступность и состояния free/PRO/402/404/503/locked/no-data/
unavailable.

## What Changes

- Новая дизайн-система «реестровое досье»: прохладный светлый фон, глубокий
  лесной/графитовый ink, яркие лесной/латунный/коралловый/бирюзовый акценты
  и цветовые полосы секций;
  редакционная антиква для заголовков + технический sans для данных +
  mono для кодов/ИНН/дат; острые/малые радиусы, структурные правила,
  табличные цифры.
- Переписаны токены и базовые стили (`assets/css/main.css`, `legacy.css`),
  шрифты переведены на локальные woff2 (без сетевых запросов в рантайме и
  без внешней загрузки на этапе сборки).
- Новый shell: `AppHeader`, `AppLogo`, `AppFooter`, `layouts/default`.
- Новый лендинг `/` с живым app-frame отчёта, поиском ИНН/ОГРН/названия,
  секциями «Состав отчёта», «Источники и методология», «Тарифы» и close;
  вся логика поиска и состояния сохранены.
- Цветной анимированный граф связей и аффилированных компаний
  (`PartyRelationsGraph.vue`) с дублирующей таблицей, reduced-motion и
  отдельной секцией на лендинге.
- Новая страница отчёта `/party/[id]` и все компоненты отчёта (hero, nav,
  sections, paywall, no-data, error/loading, статусы, риски, суммы, даты,
  графики, пагинация, таблицы) в визуальном языке досье; селекторы и
  контрактные поля, на которые опираются B2–B4 аудиты, сохранены.
- Новая страница `/pricing`: единая тарифная сетка (Бесплатно / PRO Start /
  PRO Business / Разовая проверка) без склеенных «скидочных» цен и без
  скрытого продукта email-company.
- Новый собственный аудит `scripts/party-site-reorg-redesign-audit.mjs` и
  evidence в `openspec/changes/party-site-reorg-web-redesign/evidence/`.
- Вне scope: экспорт/печать в UI v1, изменение контракта/фикстур/моков,
  продукты подсказок и физлица, AI-нарратив, неофициальные источники.

## Capabilities

### New Capabilities

- `web-redesign`: визуальный язык «реестровое досье», новый shell, лендинг,
  отчёт и тарифная страница при сохранении контракта и состояний v1.

## Impact

- `apihub-web`: `assets/css/*`, `nuxt.config.ts`, `components/App*`,
  `layouts/default.vue`, `pages/index.vue`, `pages/party/[id].vue`,
  `pages/pricing.vue`, компоненты `Party*`, `RiskBadge`, `SourceBadge`,
  `StatusBadge`, `AmountValue`, `DateValue`, `EmptyState`, `ErrorState`,
  `LoadingSkeleton`, `public/fonts/*`, `scripts/party-site-reorg-redesign-audit.mjs`,
  `docs/`/`README` при необходимости.
- Ссылка на платформенный change: `apihub-platform/openspec/changes/party-site-reorg`
  (часть B; контракт не дублируется и не меняется).
- Фикстуры, контракт, мок и evidence B2/B3/B4 не изменяются; новые evidence
  пишутся только в `openspec/changes/party-site-reorg-web-redesign/evidence/`.
