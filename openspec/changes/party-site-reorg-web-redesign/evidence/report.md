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

## Риски / что осталось

- В фикстурах `relations.items=[]` у всех 10 ИНН; граф проверен инъекцией
  связей в аудите (контракт/фикстуры не менялись).
- Схема графа на лендинге — поясняющая (роли/типы связей), не выдаёт себя
  за факты конкретной компании; в отчёте узлы строятся только из API.
- Остальные публичные страницы получили новую палитру/типографику/шелл
  через токены; их собственная вёрстка отдельно не переписывалась.
