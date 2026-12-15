# B0 — отчёт task-agent (B0.1 / B0.2)

Дата: 2026-12-15. Агент: design-research / design-contract (task-agent).
Change: `party-site-reorg-web` (ссылка на `party-site-reorg`).

> **Ревизия 2 (15.12.2026):** `design-brief.md` обновлён под решения
> владельца из платформенного `design.md` §3.4 и свежие референсы
> `design/out/party-reorg/{screenshots,tokens}/`. Наблюдения отделены от
> решений; экспорт/печать вынесены из v1; добавлены shell/меню, состояния
> anonymous/registered/PRO/402, визуализация финансов, терминология
> Rusprofile, архитектура `apihub-party` и карта референсов. См. § «Ревизия 2»
> ниже; предыдущие пункты про экспорт в v1 считаются заменёнными.

## Что сделано

1. **B0.1 `design-brief.md`** — аудит Rusprofile и бриф:
   - таблица «проблема → факт → улучшение → метрика» (10 пунктов);
   - факты подтверждены URL `/id/1282692`, `/subscribe`, платформенным
     `design.md` §3.1 (`/id/1100460`, PDF); выдержки —
     `evidence/B0/rusprofile-excerpts.md`;
   - структура отчёта v1 (17 разделов, только компании/ЮЛ; ИП как ЕГРИП);
   - дизайн-принципы (только факты из API, провенанс, «нет данных» ≠ 0,
     WCAG 2.2 AA, бюджеты LCP/CLS/INP, прозрачный free/PRO);
   - out-of-scope v1 явно перечислен (физлица, адресные подсказки, подбор/
     выгрузки, тендерная аналитика, ИИ, мобильное приложение, неофициальные
     источники);
   - UI-кейсы для 10 ИНН golden-выборки.

2. **B0.2 (общая часть с C0.1)** — фикстуры и мок:
   - `fixtures/party-site-reorg/manifest.json` — 10 ИНН:
     8 успешных отчётов + 404 + 400; сценарии free/PRO/limit/503/
     search-degraded;
   - `fixtures/party-site-reorg/check/*.json` — 8 ответов `PartyCheck` по
     контракту `party-report.openapi.yaml` (source/updated_at/as_of,
     `risks[]`, `sections{available,locked,source,data,preview,error}`,
     недоступный источник BFO, пустой БФО, МСП true/false, суды/ФССП/ЕИС);
   - `fixtures/party-site-reorg/errors/{400,402,404,503}.json`;
   - `fixtures/party-site-reorg/dictionaries/*.json` — 8 справочников из
     OpenAPI (`okved2, okopf, okfs, okpd2, bfo_lines, status_codes, gar, bik`);
   - `scripts/validate-party-fixtures.mjs` — zod-валидация фикстур и живого
     мока против контракта (43 проверки, зелёный).

3. **Подключение web к моку**: изменений кода не потребовалось —
   `nuxt.config.ts` уже поддерживает `GATEWAY_BASE` и `API_BASE`.
   Команда: `GATEWAY_BASE=http://localhost:4010 API_BASE=http://localhost:4010 npm run dev`
   (мок: `npm run mock:party`). Существующий функционал не менялся.

4. **Задачи**: в `openspec/changes/party-site-reorg-web/tasks.md` отмечены
   B0.1 и B0.2. Приёмка B0-A — за отдельным acceptance-agent.

## Проверки

- `npm run validate:party-fixtures` → `OK: 43 checks passed` (включая живые
  ответы мока: check PRO/free/402/404/400/503, недоступный источник,
  search + фильтр is_msp + degraded, export JSON/PDF/402/404, dictionaries
  + 404).
- `npm run build` → `Build complete!`, exit code 0.
- Мок запущен (`PORT=4010`), curl проверены `/health`,
  `/api/v1/party/check`, `/api/v1/party/search`,
  `/api/v1/party/{id}/export`, `/api/v1/dictionaries/okved2`
  (см. `evidence/C0/commands.txt`).

## Ревизия 2 — решения владельца §3.4 (15.12.2026)

Что обновлено в `design-brief.md`:

1. **Бренд/визуал:** `ApiHub` — тестовое название; полностью новый строгий
   визуал: нейтральная светлая тема, графитовый текст, один сдержанный
   акцент; запрет копировать бренд-цвета конкурентов, декоративные
   иллюстрации/градиенты/ИИ-нарратив. Конкретные токены — B1.
2. **Shell/меню:** шапка «Проверка контрагента», «Тарифы»,
   «API/Документация», «Войти», мобильный drawer; продукты подсказок и
   адресов скрыты с сайта до v2.
3. **Доступ:** `anonymous` (база бесплатно, МСП/краткая карточка) →
   `registered` (часть полей после бесплатной регистрации) → `PRO` →
   `402`; платные данные не попадают в DOM/API не-entitled состояний.
4. **Экспорт/PDF/печать:** исключены из v1; кнопок/ссылок/вызовов `/export`
   в UI v1 нет, контракт `/export` и мок сохраняются на будущее.
5. **Финансы:** плавные графики динамики + обязательная доступная
   таблица-альтернатива, клавиатура/скринридер, `prefers-reduced-motion`.
6. **Ориентиры:** Rusprofile (монетизация/глубина), Checko (простой вход),
   DataNewton (широта/API), Synapsenet (тендерный контекст); без копирования
   1:1.
7. **Mobile-first / WCAG 2.2 AA / терминология Rusprofile** («Сводка»,
   «Риски и надёжность», «Финансы», «Суды», «Исполнительные производства»,
   «Банкротство», «Проверки», «Госзакупки», «РНП», «Лицензии», «Связи»,
   «История»).
8. **Архитектура:** `party-check` → отдельное Java-приложение `apihub-party`
   с ES-индексами `party-*`; `suggestions` — только подсказки форм
   (`api/suggest/**`), web ходит через gateway; на фронте v1 продукты
   подсказок скрыты.

Наблюдения по референсам (отделены от решений в брифе §2):
- `design/out/party-reorg/tokens/www.rusprofile.ru_id_1100460.json` —
  Rubik, body 14px `rgb(53,56,59)`, синие акценты `rgb(52,109,241)` /
  кнопка `rgb(3,84,216)`, радиус 4px; mobile-снимок 390×13009.
- `checko.ru_integration_api.json` — системный шрифт, body 16px,
  h1 44px/900; синие/зелёные акценты, паттерновые SVG-фоны `--dlbg-*`;
  файл `-390.png` имеет фактическую ширину 577×12468 (PNG IHDR; требует
  проверки, не вывод).
- `datanewton.ru_.json` — PT Root UI + JetBrains Mono, бренд-синий
  `#0057ff`, градиенты/доп. цвета; mobile 390×6622.
- `synapsenet.ru_services_proverka-kontragentov.json` — Arial, body 14px,
  h1 60px/700, бирюзовый `rgb(0,130,111)`; файл `-390.png` шириной 980 px
  (требует проверки, не вывод).
- `www.rusprofile.ru_subscribe-{1440,390}.png` — 1440×3502 / 390×5048.
- Цена Rusprofile перепроверена по `/subscribe` (15.12.2026): Базовый «от
  940 ₽/мес» (первый месяц 470 ₽, −50%, со второго — 940 ₽), Эксперт «от
  1 990 ₽/мес» (первый месяц 995 ₽, −50%, со второго — 1 990 ₽), Команда
  «от 2 492 ₽/мес» при оплате за год; доп. пользователь от 470 / 995 / 563
  ₽/мес соответственно. Склейка в тексте — артефакт соседних DOM-элементов,
  а не цена.

## Ревизия после RETURNED (acceptance-B0-C0.md)

- Фактическая ширина `design/out/party-reorg/screenshots/checko.ru_integration_api-390.png`
  — **577×12468** (PNG IHDR); исправлено в `design-brief.md` и этом отчёте.
- Цена Rusprofile перепроверена по `/subscribe` (15.12.2026); фактические
  значения и фрагмент страницы — `evidence/B0/subscribe-price-check.txt`:
  Базовый «от 940 ₽/мес» (первый месяц 470 ₽ −50%, со второго 940 ₽),
  Эксперт «от 1 990 ₽/мес» (первый месяц 995 ₽ −50%, со второго 1 990 ₽),
  Команда «от 2 492 ₽/мес» при оплате за год; доп. пользователь от
  470/995/563 ₽/мес. Склейка в тексте — артефакт соседних DOM-элементов.
- Сервисные артефакты `design.md`, `proposal.md`, `tasks.md` (B3.1, B5,
  C2.1) и `specs/party-report-ui/spec.md` синхронизированы с решением §3.4
  п.5: экспорт/печать исключены из v1, `/export` остаётся только в
  контракте/моке.
- Добавлены `evidence/B0/diff-stat.txt` и `evidence/C0/diff-stat.txt`
  (git status/diff-stat + untracked).
- `evidence/B0/commands.txt` переснят реальными командами:
  `node` (PNG IHDR), `npm run validate:party-fixtures` (43 checks),
  `npm run build` (Build complete!), `openspec validate party-site-reorg-web
  --strict` (`Change 'party-site-reorg-web' is valid`).
- Сквозной прогон web через мок выполнен: см. `evidence/C0/commands.txt`,
  `scripts/verify-party-web-mock.mjs` — 25 сценарных проверок, 2915
  утверждений, поля ответов строго соответствуют OpenAPI.

## Риски / ограничения

- Скриншоты/токены `design/out/party-reorg/` использованы в B0;
  DOM-метрики и мобильные скриншоты поиска Rusprofile по-прежнему не
  снимались сверх имеющихся референсов.
- Факты PDF через печать и `/id/1100460` опираются на платформенный
  `design.md` §3.1 (URL сохранён), повторная выгрузка не выполнялась.
- Мок — имитация: xlsx/stub и упрощённый PDF, реальные бинарные форматы —
  будущий этап (в v1 экспорт не входит).
- В `sections` мока 19 ключей (`sources_methodology` отсутствует;
  перечислены egrul, msp, risks, finance, taxes, headcount, debt, courts,
  fssp, bankruptcy, inspections, contracts, rnp, cbr, licenses, rosstat,
  registries, relations, events) — при развитии контракта в B3/B4
  синхронизировать ключи с backend-частью A/`apihub-party`.
- В моке B0.2/C0.1 сейчас воспроизводятся `free` (locked), `PRO` и `limit`
  (402); состояния `anonymous`/`registered` требуют расширения сценариев
  на C1/B5 (контракт `locked/preview` это поддерживает).
- `free`-трансформация оставляет доступными `egrul`, `msp`, `risks`;
  финальный перечень полей для anonymous/registered/PRO согласовать на
  B3/B5/C1.
- В `design-brief.md` §11 `/export` остаётся в моке для будущего, но UI v1
  не должен его вызывать — проверить на B5/B6/C0.
