# Tasks: party-site-reorg-web-redesign

Ссылка: `apihub-platform/openspec/changes/party-site-reorg` (часть B,
контракт не меняется). Evidence: `openspec/changes/party-site-reorg-web-redesign/evidence/`.

- [x] 1. Research скилами (`design-taste-frontend`, `frontend-design`,
  `ui-ux-pro-max --design-system` + domain/stack) и фиксация выводов/критики
  в `design.md`. Проверка: команды и вывод сохранены в `evidence/`.
- [x] 2. Новые токены, локальные шрифты (Lora / IBM Plex Sans / IBM Plex Mono),
  отключение `@nuxtjs/google-fonts`; `assets/css/main.css` и `legacy.css`.
  Проверка: нет plum-палитры, нет сетевых запросов к шрифтам, контраст AA.
- [x] 3. Новый shell: `AppLogo`, `AppHeader`, `AppFooter`, `layouts/default`.
  Проверка: пункты меню, drawer, focus-trap/Escape, 0 скрытых продуктов.
- [x] 4. Лендинг `/`: hero с app-frame реального отчёта, поиск и все
  состояния B2, секции состава/источников/тарифов/close. Проверка: B2 e2e
  11/11.
- [x] 5. Отчёт `/party/[id]` и компоненты отчёта: hero-досье, nav, секции,
  paywall, no-data/error/loading, статусы/риски/суммы/даты, графики,
  пагинация. Добавить `PartyRelationsGraph.vue`: цветной анимированный граф
  связей/аффилированных компаний с дублем-таблицей и reduced-motion,
  секцию графа на лендинге и яркие цветовые акценты секций.
  Проверка: B3/B4 e2e зелёные, состояния сохранены, граф проверен в
  браузере.
- [x] 6. `/pricing`: единая тарифная сетка и модалки. Проверка: нет
  перечёркнутых/слипшихся цен, нет email-company.
- [x] 7. Собственный аудит `scripts/party-site-reorg-redesign-audit.mjs`:
  скриншоты 1440/768/375, axe, console, overflow, метрики дизайна.
  Evidence в `evidence/{commands.txt,report.md,metrics.json,diff-stat.txt,
  screenshots/,axe/}`.
- [x] 8. Проверки: `npm run validate:party-fixtures`, `npm run build` (mock
  env), B2/B3/B4 аудиты, `verify:party-web-mock`, axe 0 critical/serious,
  `openspec validate party-site-reorg-web-redesign --strict`.
- [x] 9. Обновить `README.md`/`docs` при изменении устройства; коммиты с
  префиксом `[party-site-reorg-web][redesign]`.

## Очередь (запрошено владельцем)

- [x] 10. Убрать лишнее поле ввода: сейчас поиск компании есть и в пункте меню
  «Проверка контрагента» (`/products/party-check`), и на главной `/`.
  Оставить как у Rusprofile — **только на главной** `/`; пункт меню должен
  вести на главную с формой (или на якорь формы) без собственного поля ввода
  на странице-вкладке. Проверка: на `/` одно поле проверки; на странице
  пункта меню поискового поля нет, переход ведёт к форме на главной;
  e2e/скриншоты/axe не сломаны; `openspec validate` зелёный.
  Сделано: пункт меню/футер/CTA ведут на `/#ls-title`; старый
  `/products/party-check` отдаёт 302 на `/#ls-title` (а `?inn=`/`?ogrn=` —
  на канонический `/party/[id]`), дублирующий input удалён; в
  `party-site-reorg-redesign-audit.mjs` добавлена проверка `singleInputOk`
  (evidence: `evidence/single-input/metrics.json`, `commands.txt`, `report.md`).

- [x] 11. Поправить выпадающие подсказки поиска на главной: dropdown должен
  быть поверх контента (hero/соседних секций), с непрозрачным белым фоном,
  рамкой/тенью, корректным stacking context/z-index; проверить desktop (1440)
  и mobile (375), состояния loading/error/empty/results, не сломать
  клавиатуру/aria/axe. Сделано: `.ls-hero` больше не режет dropdown
  (`overflow: visible`, `z-index: 20`, `isolation: isolate`), `.ls-form`
  поднят (`z-index: 30`) над анимированными соседями, `.ls-suggest` получил
  `z-index: 40`, белый непрозрачный фон, рамку и тень; в
  `party-site-reorg-redesign-audit.mjs` добавлена проверка
  `suggestionDropdownOk` (1440/375 × no-preference/reduce, computed styles,
  elementFromPoint, скриншоты). Evidence:
  `evidence/suggestion-dropdown/{metrics.json,report.md,commands.txt,home-dropdown-1440.png,home-dropdown-375.png}`;
  B2 e2e 11/11, axe 0 serious/critical.

