# Dropdown подсказок поиска на главной (task 11)

## Причина

- `.ls-hero` имел `overflow: hidden`, поэтому выпадающий `.ls-suggest`
  обрезался по нижней границе hero и уходил под следующую секцию.
- Анимации входа (`ls-rise` с `animation-fill-mode: both`) оставляли
  `transform: translateY(0)` на `.ls-form`, `.ls-examples` и `.ls-features`,
  создавая отдельные stacking context. Поздние соседи (примеры/фичи) рисовались
  поверх формы, а `z-index: 20` у dropdown действовал только внутри контекста
  формы.
- У `.ls-suggest` не было явного непрозрачного фона/усиленной рамки и тени,
  а сама форма не поднималась над соседями по hero.

## Исправление

- `.ls-hero`: `overflow: visible`, `z-index: 20`, `isolation: isolate`
  (декор остаётся внутри, dropdown не обрезается и hero выше следующих секций;
  шапка с `z-index: 100` остаётся поверх).
- `.ls-form`: `z-index: 30` — форма с dropdown выше анимированных
  `.ls-examples`/`.ls-features`.
- `.ls-suggest`: `z-index: 40`, непрозрачный белый фон `var(--surface)`
  (`#FFFFFF`) с `background-image: none`, рамка `var(--line-strong)`, тень
  `0 12px 28px rgba(16, 24, 40, 0.16), 0 2px 6px rgba(16, 24, 40, 0.08)`,
  `color: var(--text)`.
- Прокручиваемый список не добавлялся: на 375px `.ls-suggest__list` с
  `overflow-y: auto` давал axe `scrollable-region-focusable` (serious) в B2,
  поэтому список остался без вложенного скролла.

## Проверка

- `npm run build` (mock env): Build complete.
- `party-site-reorg-redesign-audit.mjs`: 35 axe-проверок, 0 serious/critical;
  добавлена проверка `suggestionDropdownOk` для 1440/375 и motion
  `no-preference`/`reduce`: `backgroundColor: rgb(255, 255, 255)`,
  `position: absolute`, `z-index: 40`, `opacity: 1`, `border: 1px solid`,
  тень, `overflow: visible` у hero; `document.elementFromPoint` в 5 точках
  dropdown (5–92% высоты) попадает в `.ls-suggest`, а не в соседний контент.
- `party-reorg-b2-audit.mjs`: E2E 11/11, axe 27 проверок, 0 serious/critical.
- `validate:party-fixtures`: 43 checks.
- `openspec validate party-site-reorg-web-redesign --strict`: valid.
- Скриншоты: `home-dropdown-1440.png`, `home-dropdown-375.png`.

## Метрики (из metrics.json)

| Контекст | rect | bg | z-index | elementFromPoint |
|---|---|---|---|---|
| 1440 no-preference | 794×343, top 392 / bottom 735 (hero bottom 564) | rgb(255,255,255) | 40 | 5/5 points in `.ls-suggest` |
| 1440 reduce | 794×343 | rgb(255,255,255) | 40 | 5/5 points in `.ls-suggest` |
| 375 no-preference | 371×362 | rgb(255,255,255) | 40 | 5/5 points in `.ls-suggest` |
| 375 reduce | 371×362 | rgb(255,255,255) | 40 | 5/5 points in `.ls-suggest` |
