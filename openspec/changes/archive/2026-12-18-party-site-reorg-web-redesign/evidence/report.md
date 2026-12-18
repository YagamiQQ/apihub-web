# Redesign evidence — досье в стиле Rusprofile (синяя тема + анимации + граф)

Дата: 2026-12-15. Change: `party-site-reorg-web-redesign` (ссылка:
`apihub-platform/openspec/changes/party-site-reorg`). База: `8a18cc0`.
Итерации: (1) «реестровое досье»; (2) ярче + граф связей; (3) финальная
палитра в стиле Rusprofile по ревью «не нравится зелёная тема».

## Финальный визуальный язык (референс Rusprofile)

- **Палитра:** светлый серый фон `--bg #EDF1F5`, белые поверхности/шапка/
  футер, графитовый текст `#1F2937`, синие ссылки/кнопки/акценты
  `#245FD8` / `#1C4FBF` (близко к Rusprofile `#346DF1` / `#0354D8`),
  синие подложки `#E6EEFF` / `#EAF1FF`, цветные статусные акценты:
  зелёный `#08793A`, янтарный `#8A4B00/#F59E0B`, красный `#C62F2F`,
  бирюзовый `#0E7C86`, фиолетовый `#6D4FD8`. Малые радиусы 4–6 px.
- **Блоки:** голубая полоса hero/графа, белые карточки и секции, белая
  шапка с синим активным подчёркиванием, светлый футер, тёмно-синий
  app-frame bar, белые тарифные колонки на тёплой полосе, синий close,
  белые карточки отчёта с цветными верхними правилами и вердиктом по
  уровню риска, светлый paywall с синим CTA.
- **Типографика:** локальные woff2 (Lora / IBM Plex Sans / IBM Plex Mono,
  cyrillic+latin), `@nuxtjs/google-fonts` отключён, внешних запросов нет.
- **Сохранено:** контракт API, фикстуры/мок, состояния free/PRO/402/404/
  400/503/locked/no-data/unavailable, отсутствие экспорта/печати в UI и
  AI-нарратива.

## Граф связей и аффилированных компаний

`PartyRelationsGraph.vue`: радиальный SVG-граф с центральным узлом
компании, цветными узлами по типу связи (учредитель/руководитель/дочерняя/
связь/иное), подписями ролей и долей, легендой, анимированными пунктирными
рёбрами (`prg-flow`), пульсом (`prg-pulse`) и покачиванием узлов
(`prg-bob`), вращающимися орбитами в пустом состоянии. Фильтр обновляет
граф и таблицу; пустые связи не рисуют выдуманных узлов; при
`prefers-reduced-motion: reduce` все анимации отключаются. В аудите граф
проверен на инъекции 5 связей в ответ (фикстуры не менялись):
live — `nodes=5, edges=5, edgeAnimation=prg-flow, pulseAnimation=prg-pulse,
nodeAnimation=prg-bob`; reduce — все `none`.

## Анимации подвижных элементов

- Hero landing: вход eyebrow/title/lead/form/examples/facts (`ls-rise`),
  вход и плавное покачивание app-frame (`ls-frame-in` + `ls-float`),
  рост столбцов графика (`ls-bar-grow` с задержками).
- Hover: подъём/сдвиг кнопок, карточек результатов, строк индекса, тарифных
  колонок, ключевых фактов, пунктов навигации отчёта; рисование
  подчёркивания в шапке; сдвиг стрелок-иконок; подъём paywall-CTA.
- Отчёт: вход обложки (`pr-hero-in`), hover фактов/навигации, граф.
- Аудит live/reduce: `ls-rise`, `ls-frame-in, ls-float`, `ls-bar-grow`
  активны в live и `none` в reduce; graph live/reduce — как выше.

## Результаты проверок (финальная сборка)

| Проверка | Результат |
|---|---|
| `npm run validate:party-fixtures` | OK: 43 checks |
| `npm run build` (mock env) | Build complete, exit 0 |
| `verify:party-web-mock` | 25/25 сценариев, 2915 assertions |
| Redesign audit (21 прогон) | axe serious/critical: 0; overflow: none; console errors: 0; external font requests: 0; tokens/fonts/families/app-frame/free/pricing/drawer/report-nav/graph/motion: true; export controls: 0 |
| B1 регресс | exit 0; axe serious/critical: 0; overflow none; hidden product links 0; drawer/keyboard ok |
| B2 регресс | axe 27, serious/critical 0; overflow none; E2E 11/11 |
| B3 регресс | axe 15, serious/critical 0; overflow none; export 0; max CLS 0.00025; E2E 9/9 |
| B4 регресс | E2E 8/8; axe 18, serious/critical 0; overflow none; export 0; max CLS 0.00025; AUDIT_OK |
| `openspec validate ... --strict` | valid |
| hex в pages/components/layouts/utils | 0 совпадений |

## Артефакты

- `metrics.json` — 21 прогон + проверки токенов/шрифтов/графа/анимаций/free/
  pricing/drawer/sticky-nav.
- `axe/` — 21 JSON axe-core (WCAG 2.0/2.1/2.2 A+AA).
- `screenshots/` — 28 PNG (1440/768/375: home, pricing, report-full/free/
  no-data/unavailable/relations, hero-кадры, секция графа).
- `regression-B1..B4/` — сводные audit/metrics регресса.
- `diff-stat.txt` — статистика изменений.

## Финальная итерация: сетка и размеры как у Rusprofile

- Радиусы смягчены: 4/6/8/10/12px, карточки 10–12px, кнопки/инпуты 6px,
  лёгкие тени; убраны тяжёлые верхние полосы и «топорные» прямые углы.
- Отчёт: карточка компании сверху (компактный H1 sans 22–30px, вердикт в
  правой колонке карточки, 5 ключевых фактов компактной строкой),
  горизонтальная sticky-навигация разделов (табы с синим подчёркиванием),
  ниже сетка `main 1fr + sidebar 290px`: секции-карточки слева (padding
  14–18px, sans H2 17px, цветная полоска 4px, таблицы 12.5–13px), справа —
  «Источники и методология». Графики — 2 колонки, SVG до 185px.
- Лендинг: серый фон, белые карточки-блоки с радиусом 10–12px, компактные
  секции; тарифы — отдельные белые карточки с gap 16px; заголовок тарифов
  упрощён до «Тарифы», лишние формулировки убраны.
- `/pricing`: белые карточки тарифов с gap 16px, радиус 10px, без тяжёлых
  верхних полос; recommended выделен синей рамкой/подложкой.
- Проверки после итерации: redesign audit — axe 21/0, overflow none,
  console 0, tokens/fonts/families/app-frame/free/pricing/drawer/nav/graph/
  motion true; B1 exit 0; B2 11/11 axe 27/0; B3 9/9 axe 15/0; B4 8/8 axe
  18/0, CLS 0.00023; `verify:party-web-mock` 25/25; fixtures 43; openspec
  strict valid.

## Исправления отчёта после ревью

- **Текст больше не разрывается в ключевых фактах:** короткие подписи
  источников в hero-фактах (ГИР БО/КАД/ФССП/Федресурс/МСП), компактный
  SourceBadge (9px), значение МСП разделено на «В реестре МСП» + категория.
- **Таблицы и суммы:** `white-space: nowrap` для сумм и источника в таблице
  финансов, таблица финансов `min-width: 680px`, источник в таблице —
  «ГИР БО · на дату …» (полное название остаётся в провенансе секции).
- **Навигация разделов:** на desktop табы переносятся на 2 строки и не
  обрезаются; на mobile — горизонтальный скролл (требование B3).
- **Граф связей теперь виден всегда:** в секции «Связи» при пустом
  `relations.items=[]` рендерится граф в пустом состоянии (центр — компания,
  орбиты, подпись) + «Связей не найдено»; при наличии связей — узлы/рёбра.
  Ранее при `no-data` секция показывала только заглушку.
- **Проверки:** redesign audit 21/0 axe, graph/motion true; B1/B2/B3/B4
  зелёные (B2 11/11, B3 9/9, B4 8/8, CLS 0.00023); verify 25/25; fixtures
  43/43; openspec strict valid.

## Главная и шапка по живому Rusprofile

Снята живая главная rusprofile.ru через Playwright (скриншот и DOM/токены —
`evidence/reference/`). Перенесено максимально близко:
- шапка 56px белая: логотип слева, меню с иконками, «Проверить» и «Войти»
  с иконкой пользователя справа; drawer с иконками;
- главная: светлый фон, локальные деловые изображения рабочего стола
  (`public/img/rusprofile-like/hero-left.png`, `hero-right.png`), H1 sans,
  два вводных абзаца, большая форма проверки с синей кнопкой «Проверить»,
  примеры-пилюли, 6 синих line-иконок, ниже — результаты/пример отчёта,
  разделы с иконками, граф, методология, тарифы, close;
- иконки Lucide в шапке, hero, списках, навигации/секциях отчёта, футере;
- анимации: вход hero, дрейф деловых изображений, app-frame, рост столбцов,
  hover-иконки/карточки/кнопки, подчёркивание меню; reduced-motion отключает.
- Проверки после итерации: redesign audit 21/0 axe, overflow none, console 0,
  fonts/tokens/families/app-frame/free/pricing/drawer/nav/graph/motion true;
  B1 axe 0, drawer/card ok; B2 11/11 axe 27/0; B3 9/9 axe 15/0 CLS 0.00018;
  B4 8/8 axe 18/0 CLS 0.00018; verify 25/25; fixtures 43/43; openspec strict valid.
- Риск: деловые изображения hero взяты с публичного rusprofile.ru по прямому
  указанию пользователя; перед production желательно заменить на собственные
  лицензированные ассеты (пути `/img/rusprofile-like/*`).

## Locked-секции с blur-превью и адаптивная навигация отчёта

- **Locked/PRO:** `PartyPaywallCard` показывает нейтральные размытые
  плейсхолдеры (`rows/table/chart`, `aria-hidden="true"`) — только серые
  полосы/ячейки/кольцо, без реальных платных значений; поверх — карточка с
  замком, preview из API и CTA «Открыть в PRO» → `/pricing`. Исправлено:
  locked-источник больше не помечается как «недоступен».
- **Навигация (по ui-ux-pro-max: active state, sticky не перекрывает
  контент, smooth scroll, focus ≥2px):**
  - ≥1280px — липкий левый сайдбар 210px (190px на 1280–1399) с иконками,
    названиями, счётчиками, активной синей подсветкой/`aria-current`,
    собственным скроллом `max-height: calc(100vh - header)`, тонким
    скроллбаром и обрезкой длинных названий с `title`; сетка
    `left + main + right` (контейнер отчёта 1408/1360px, main ~828px на 1440);
  - 1024–1279px — сайдбар 190px слева, правая колонка уходит вниз;
  - <1024px — компактная липкая строка чипов с overflow-x auto, fade-
    подсказкой и тач-целями ≥44px; offset якорей учитывает шапку.
- **Аудит обновлён:** 5 viewport (1440/1280/1024/768/375), 35 проверок axe,
  проверка `.pc-paywall__skeleton[aria-hidden]`, nav layout (сайдбар 210px
  и overflow-y auto на 1440, overflow-x auto на 768), free без платных
  данных и с 18 skeleton-превью.
- **Результаты:** redesign audit — 35 axe, serious/critical `0`, overflow
  `none`, console `0`, external fonts `0`, tokens/fonts/families/app-frame/
  free/pricing/drawer/report nav/nav layout/graph/motion true, export `0`;
  B1 exit 0; B2 11/11 axe 27/0; B3 9/9 axe 15/0 CLS 0.00018; B4 8/8 axe 18/0
  CLS 0.00018; verify 25/25; fixtures 43/43; openspec strict valid.

## Риски / что осталось

- В фикстурах `relations.items=[]` у всех 10 ИНН; граф проверен инъекцией
  связей в аудите (контракт/фикстуры не менялись).
- Схема графа на лендинге — поясняющая (роли/типы связей), не выдаёт себя
  за факты конкретной компании; в отчёте узлы строятся только из API.
- Остальные публичные страницы получили новую палитру/типографику/шелл
  через токены; их собственная вёрстка отдельно не переписывалась.

## Одно поле проверки только на главной (очередь, task 10)

- **Единая форма:** поле ввода ИНН/ОГРН/названия осталось только в hero
  главной `/` (`#ls-query`). Пункт меню «Проверка контрагента» (desktop,
  drawer, футер, quick-link «Проверить», CTA на главной/тарифах/мониторинге)
  ведёт на `/#ls-title`; дублирующий пункт «Проверить компанию» из
  мобильного drawer убран.
- **Старый URL:** `/products/party-check` заменён на SSR-редирект 302:
  без параметров → `/#ls-title`; `?inn=`/`?ogrn=` → канонический
  `/party/[id]` (прямые ссылки из мониторинга/find-party/suggestions тоже
  обновлены на `/party/[id]`). Собственного input на старом URL нет.
- **Проверка:** в `scripts/party-site-reorg-redesign-audit.mjs` добавлен
  `singleInputOk`: на `/` ровно один `input` и одна `form[role=search]`,
  `navHref/quickHref === '/#ls-title'`, старый URL после редиректа даёт
  `/#ls-title` с одним полем и без `#pc-query`, `?inn=` уходит на
  `/party/7017097811` без input.
- **Результаты:** `npm run build` — Build complete; fixtures 43/43;
  `verify:party-web-mock` 25/25 (2915 assertions); redesign audit — 35 axe
  (0 serious/critical), overflow none, console 0, `singleInputOk: true`;
  B2 — 11/11, axe 27/0, overflow none; `openspec validate --strict` — valid.
