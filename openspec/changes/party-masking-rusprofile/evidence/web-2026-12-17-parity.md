# Evidence: party-masking-rusprofile — web (2.2, field parity)

Дата: 2026-12-17 · ветка `party-masking-field-parity-web` · apihub-web.

## Что изменено

- `utils/party-report.ts`
  - `PartySection.public_fields?: PartyMaskedField[] | null`,
    `PartyMaskedField.missing?: boolean`.
  - `normalizeMaskedFields` пробрасывает `missing: true`;
    `getPublicFields(section)` читает `public_fields` / `publicFields`.
  - `normalizePartyReport` нормализует и `masked_fields`, и `public_fields`.
  - `pickMaskedFields` / `getMaskedFields` / `hasMaskedFields` совместимы.
- `components/PartyMaskedFields.vue`
  - Prop `publicFields`: открытые публичные строки (`label` + тёмное обычное
    значение, без кнопки/подсказки), затем маскированные строки-кнопки.
  - Маска `░` — синяя (`var(--brand, #0354d8)`), hover/focus — светло-синий фон;
    tooltip «Доступно в полной версии. **Нажмите**, чтобы подключить.»
    (hover/focus, Escape, aria-describedby).
  - `missing`: amber-бейдж «нет в источнике» рядом с подписью, amber-подсветка
    подписи, подсказка в модалке «У нас пока нет этого поля — появится после
    подключения источника»; значение по-прежнему `░`.
  - Prohibition-плашка под списком: «Доступ к полной информации ограничен /
    Для просмотра оформите профессиональный доступ / [Подключить доступ]»;
    кнопка открывает paywall modal.
- `components/PaywallModal.vue` + `composables/usePaywallModal.ts`
  - Заголовок «Для просмотра полной информации оформите профессиональный
    доступ», контекст поля/секции, 5 преимуществ (Долги, суды, банкротство;
    Финансы, закупки, проверки; Анализ надежности и рисков; Связи и
    аффилированные лица; Мониторинг изменений), CTA «Подключить» →
    `/pricing#pro`, «Позже»/крестик.
  - `openPaywall({title, context, preview, missing})` и `openPaywall()` без
    payload совместимы; Escape/клик вне/focus trap/возврат фокуса/блокировка
    скролла/bottom-sheet на мобильном/reduced-motion сохранены.
- `components/PartyStickyPaywall.vue` (новый)
  - Sticky-бар внизу страницы: «Часть данных на этой странице скрыта. Для
    просмотра полной информации оформите профессиональный доступ» + кнопка
    «Подключить» (открывает paywall modal) + крестик закрытия; показывается
    только при наличии locked-секций с `masked_fields`; reduced-motion,
    мобильный layout, резерв отступа снизу, чтобы не перекрывать контент.
- Интеграция: `:public-fields="getPublicFields(section)"` передаётся в
  `PartyReportSection.vue`, `PartySourceSection.vue`,
  `PartyFoundersSection.vue`, `PartyBranchesSection.vue`,
  `PartyActivitiesSection.vue`, `PartySummaryTiles.vue`,
  `pages/party/[id].vue` (арбитраж и суды общей юрисдикции).
  `PartyFoundersSection.vue` при наличии `sections.founders` рендерит
  `PartyMaskedFields` с `public_fields`, иначе прежний fallback по `egrul`.
  Fallback `PartyPaywallCard` при пустых `masked_fields` сохранён.
- Демо-фикстура `public/demo/party/7017097811.json`: `public_fields` у
  `egrul` (13 полей: Наименование, ОГРН, Дата регистрации, ИНН/КПП,
  Уставный капитал, Юридический адрес, Руководитель, Численность, Спецрежим,
  Реестр МСП, ОКВЭД, Налоговый орган, Коды статистики) и `taxes` (Спецрежим
  УСН (2025), Налоговая задолженность — сведения не найдены); расширенные
  `masked_fields` по `finance`, `courts`, `fssp`, `events`, `taxes`,
  `founders`, `pledges`, `facts`, `contracts`, `rnp`, `inspections`,
  `licenses`, `bankruptcy`, `trademarks`, `sanctions`, `rosstat`,
  `registries`, `relations`; новые locked-секции `founders`, `pledges`,
  `facts`; `missing: true` у полей, которых нет в источнике (коэффициенты
  финансов/чистые активы/дебиторка/кредиторка, исходы/категории арбитража и
  инстанции, часть ФССП, залоги/сущфакты, рентабельность/средняя зарплата,
  часть истории).

## Проверки

- `npm run build` — успешно (Nuxt/Nitro build complete).
- Preview `node .output/server/index.mjs` на `127.0.0.1:3456`, Playwright
  (chromium), `/party/7017097811?demo=1`, все 20 вкладок на 1440/1024/390:
  - вкладки: `summary`, `requisites`, `founders`, `arbitration`,
    `courts-general`, `finance`, `history`, `fssp`, `taxes`, `procurement`
    (включая `rnp`), `inspections`, `licenses`, `trademarks`, `sanctions`,
    `facts`, `pledges`, `relations`, `reliability`, `branches`, `activities`;
  - открытые `public_fields` на `summary` (13), `requisites` (13, плюс
    открытые `msp`), `founders` (3) и `taxes` (2) — тёмный обычный текст;
  - синие маски `░` (`rgb(44, 99, 230)` = `var(--brand)` страницы, не серые),
    hover/focus — светло-синий фон; tooltip содержит
    `<strong>Нажмите</strong>` и текст «Доступно в полной версии. Нажмите,
    чтобы подключить.»;
  - клик по маске открывает модалку: заголовок «Для просмотра полной
    информации оформите профессиональный доступ», 5 преимуществ, CTA
    «Подключить» → `/pricing#pro`, «Позже», крестик; body scroll lock; фокус
    в диалоге; Escape и клик вне закрывают; фокус возвращается на кнопку
    маски;
  - prohibition-плашка «Доступ к полной информации ограничен / Для просмотра
    оформите профессиональный доступ / Подключить доступ» есть в каждой
    locked-секции, кнопка открывает модалку;
  - sticky-бар «Часть данных на этой странице скрыта...» виден на всех
    вкладках с locked-секциями на 1440/1024/390; «Подключить» открывает
    модалку, крестик скрывает бар;
  - `missing`: amber-бейдж «нет в источнике» (`#fff6e0` / `#8a5a00`),
    значения остаются `░`, клик открывает модалку с подсказкой «У нас пока
    нет этого поля — появится после подключения источника»;
  - fallback `PartyPaywallCard` проверен через route-intercept (удаление
    `masked_fields` у `courts`): рендерится 1 карточка;
  - overflow: 1440/1024/390 на всех вкладках — 0;
  - axe-core (wcag2a/2aa, 21a/21aa, 22aa) на `summary`, `requisites`,
    `founders`, `finance`, `history` — 0 violations;
  - ошибок консоли/страницы — 0;
  - реальные платные значения в DOM (`185 000 000`, `162 000 000`,
    `35 000 000`, `9 307 220`, `92 000`, `701701234567` и др.) — не найдены.

## Скриншоты / артефакты

`openspec/changes/party-masking-rusprofile/evidence/screenshots/`:
`parity-<tab>-<1440|1024|390>.png` для всех 20 вкладок (60 шт.),
`parity-summary-<vp>.png`, `parity-tooltip-1440.png`,
`parity-focus-tooltip-1440.png`, `parity-modal-1440.png`,
`parity-modal-390.png`, `parity-missing-1440.png`,
`parity-sticky-390.png`.

Машинный отчёт проверки:
`openspec/changes/party-masking-rusprofile/evidence/web-2026-12-17-parity-audit.json`.
