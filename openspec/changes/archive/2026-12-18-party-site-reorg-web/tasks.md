# Tasks: party-site-reorg-web

Ссылка: `apihub-platform/openspec/changes/party-site-reorg` (часть B/C).
Приёмка — acceptance-agent по `apihub-platform/docs/process/agent-delivery.md`.

## B0 — аудит и бриф

- [x] B0.1 Аудит Rusprofile (URL/скриншоты/DOM): слабые стороны → улучшения →
  метрики; структура отчёта v1 только компании. Проверка: `design-brief.md`,
  факты подтверждены ссылками/скриншотами. **Агент:** design-research-agent.
  (Ревизия 2 от 15.12.2026: учтены решения владельца §3.4 и референсы
  `design/out/party-reorg/{screenshots,tokens}/`; см. `evidence/B0/`.)
- [x] B0.2 Согласовать контракт с частью C; фикстуры 10 ИНН (free/PRO/лимит/
  ошибка/пусто). Проверка: моки проходят схему. **Агент:**
  design-contract-agent. (Evidence: `evidence/B0/`, `evidence/C0/`.)
- [x] B0-A Приёмка B0. **Агент:** acceptance-agent. **Критерии:** каждый
  пункт брифа подтверждён; нет противоречий design.md/спеке; out-of-scope
  перечислен.

## B1 — дизайн-система и shell

- [x] B1.1 Токены/компоненты (типографика, табличные цифры, статусы, риски,
  источники, даты, суммы, empty/error/skeleton); axe 0 critical/serious.
  **Агент:** design-system-agent. (Evidence: `evidence/B1/`; токены —
  `design/TOKENS.md`; компоненты — `StatusBadge`, `RiskBadge`,
  `SourceBadge`, `DateValue`, `AmountValue`, `EmptyState`, `ErrorState`,
  `LoadingSkeleton`; витрина `/design-system`; 0 hex в pages/components/layouts.)
- [x] B1.2 Shell: шапка с поиском, навигация, футер с источниками/
  дисклеймером; адаптив 375/768/1440, клавиатура/фокус. **Агент:**
  shell-agent. (Evidence: `evidence/B1/`; `AppHeader` — «Проверка
  контрагента», «Тарифы», «API/Документация», «Войти» + drawer; футер —
  источники/дисклеймер/152-ФЗ; подсказки и адреса скрыты из навигации и
  лендинга; роуты сохранены.)
- [x] B1-A Приёмка B1. **Агент:** acceptance-agent. **Критерии:** axe 0
  critical/serious; сборка зелёная; скриншоты 3 viewport.

## B2 — поиск и лендинг

- [x] B2.1 Стартовая страница (компании): поиск ИНН/ОГРН/название с
  подсказками, валидация, недавние, примеры, ошибки 400/404, ссылки на
  источники. **Агент:** search-page-agent.
- [x] B2.2 Интеграция с `/api/v1/party/search`, переход на отчёт, обработка
  медленного/пустого/ошибочного ответа. **Агент:** search-integration-agent.
- [x] B2-A Приёмка B2. **Агент:** acceptance-agent. **Критерии:** 8 e2e;
  axe 0 critical/serious; LCP ≤2,5 с; состояния корректны.

## B3 — обзор и каркас отчёта

- [x] B3.1 Первый экран: статус, вердикт риска, ключевые факты, дата
  актуальности, источники; действия по состоянию доступа (без экспорта и
  печати в v1). **Агент:** report-header-agent. (Evidence: `evidence/B3/`;
  `PartyReportHero.vue`, `utils/party-report.ts`; факты/состояния/провенанс из
  API, free locked+preview без платных данных, «Отслеживать»/CTA PRO.)
- [x] B3.2 Sticky-навигация секций, состояния `есть данные/нет данных/
  недоступно/PRO`, провенанс у каждого блока, «нет данных» ≠ 0. **Агент:**
  report-nav-agent. (Evidence: `evidence/B3/`; `PartyReportNav.vue`,
  `PartyReportSection.vue`, `pages/party/[id].vue`; якоря/счётчики/
  `aria-current`/фокус, 375/768/1440, prefers-reduced-motion, axe 0 critical/
  serious, CLS 0.)
- [x] B3-A Приёмка B3. **Агент:** acceptance-agent. **Критерии:** вердикт/
  факты/дата/источники на первом экране; все состояния; axe 0 critical/
  serious; CLS ≤0,1. **Статус:** ACCEPTED — см.
  `apihub-platform/openspec/changes/party-site-reorg/acceptance-B3.md`.

## B4 — секции отчёта

- [x] B4.1 Реквизиты/ЕГРЮЛ, учредители, филиалы, история; без дублей/склеек,
  коды декодированы. **Агент:** section-egrul-agent. (Evidence: `evidence/B4/`;
  `PartyEgrulSection.vue`, проверка конфликтов/источников, история без дублей,
  ОПФ/ОКВЭД декодированы, ссылка на официальный источник.)
- [x] B4.2 Финансы/БФО все годы с явными годами/источниками и предупреждением
  об устаревании; «нет отчётности» ≠ 0. **Агент:** section-finance-agent.
  (Evidence: `evidence/B4/`; `PartyFinanceSection.vue`,
  `PartyFinanceChart.vue`: графики выручки/прибыли/долгов с клавиатурой,
  aria/title/desc, обязательная таблица-альтернатива, reduced-motion, плашка
  актуальности.)
- [x] B4.3 Риски/надёжность: severity/evidence/источник/дата; без AI-текста.
  **Агент:** section-risk-agent. (Evidence: `evidence/B4/`;
  `PartyRisksSection.vue`: сводка по уровням, evidence, источник/дата, явное
  «Рисков не выявлено».)
- [x] B4.4 Суды, ФССП, банкротство, проверки: компактные сводки, фильтры/
  пагинация, без дублей таблиц по ролям. **Агент:** section-courts-agent.
  (Evidence: `evidence/B4/`; `PartyCourtsSection.vue`, `PartyFsspSection.vue`,
  `PartyBankruptcySection.vue`, `PartyInspectionsSection.vue`: одна таблица,
  фильтры, пагинация, ссылки на дела/источники, пустые/недоступные состояния.)
- [x] B4.5 ЕИС, РНП, ЦБ/лицензии, Росстат, реестры, связи, история.
  **Агент:** section-registries-agent. (Evidence: `evidence/B4/`;
  `PartyContractsSection.vue`, `PartyRnpSection.vue`,
  `PartyCbrLicensesSection.vue`, `PartyRosstatSection.vue`,
  `PartyRegistriesSection.vue`, `PartyRelationsSection.vue`,
  `PartyEventsSection.vue`, `PartyTaxesSection.vue`: фильтры/пагинация,
  провенанс, декодирование кодов, пустые состояния.)
- [ ] B4-A Приёмка B4. **Агент:** acceptance-agent. **Критерии:** все секции
  v1 из контракта; нет дублей/сырых кодов/AI-текста; состояния корректны;
  axe 0 critical/serious; мобильная вёрстка.

## B5 — free/registered/PRO/402 (экспорт и печать вне v1)

- [ ] B5.1 Доступ anonymous/registered/PRO/402: locked+preview, CTA,
  отсутствие платных данных в DOM/ответах для не-entitled; тарифная сетка.
  **Агент:** web-gating-agent.
- [ ] B5.2 Экспорт/печать в v1 не делаем (решение владельца §3.4 п.5):
  проверить отсутствие кнопок/ссылок экспорта и печати и отсутствие вызовов
  `/api/v1/party/{id}/export` из web v1; контракт `/export` и мок-заглушки
  сохранить для будущего без ломки API. **Агент:** web-gating-agent.
- [ ] B5-A Приёмка B5. **Агент:** acceptance-agent. **Критерии:** у
  anonymous/registered 0 платных данных в DOM/ответах; PRO/402 корректны;
  0 кнопок/ссылок экспорта и печати и 0 вызовов `/export` в UI v1;
  axe 0 critical/serious.

## B6 — доступность, производительность, регрессия

- [ ] B6.1 Аудит axe/WCAG 2.2 AA, keyboard-only, контраст, 375/768/1440,
  LCP/CLS/INP; исправления. **Агент:** a11y-perf-agent.
- [ ] B6.2 Playwright/визуальная регрессия по 10 сценариям; эталоны только
  после приёмки. **Агент:** visual-regression-agent.
- [ ] B6-A Приёмка B6. **Агент:** acceptance-agent. **Критерии:** axe 0
  critical/serious; метрики в бюджете; 10 сценариев стабильны; регрессия
  подсказок 0.

## C2–C3 — интеграция с бэкендом (часть C)

- [ ] C2.1 Сквозной поток «поиск → отчёт → секции» на staging;
  10 e2e сценариев golden corpus (экспорт/печать вне v1). **Агент:**
  integration-e2e-agent.
- [ ] C2.2 Деградация источников/таймаут/429/503: отчёт не ломается, UI
  показывает «источник недоступен», кэш/повтор не списывает PRO дважды.
  **Агент:** integration-degradation-agent.
- [ ] C2-A Приёмка C2. **Агент:** acceptance-agent. **Критерии:** 10 e2e;
  free=0 платных; PRO по entitlement; деградация; p95 кэш ≤300 мс / без кэша
  ≤2 с.
- [ ] C3.1 Регресс web-сборки/Playwright/axe и существующих страниц подсказок.
  **Агент:** regression-agent.
- [ ] C3-A Приёмка C3. **Агент:** acceptance-agent. **Критерии:** регрессия 0;
  docs/скриншоты актуальны.
