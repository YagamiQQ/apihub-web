# Design: party-masking-rusprofile

## Контракт

`SectionAccessRs` дополняется:
```json
"masked_fields": [
  { "key": "address", "label": "Юридический адрес", "value": "░░░░░░░░░░░░░░░" }
]
```
- заполняется только для `locked=true`; `data` при этом остаётся `null`;
- значения — только символы `░` (формат для контактов сохраняется:
  `+7 (░░░) ░░░-░░-░░`, `░░░░@░░░░.ru`), реальные данные не сериализуются;
- `preview` и `locked/available` сохраняются для обратной совместимости;
- подписи полей — человеко-понятные (Реквизиты/Юридический адрес/Руководитель/
  Учредители/Контакты/Телефон/Email/Суды/ФССП/Банкротство/Проверки/Закупки/
  Лицензии/Сотрудники/Налоги/Товарные знаки/Залоги/Сущфакты и т.п.).

## Веб

- Новый `composables/usePaywallModal.ts` + `components/PaywallModal.vue`
  (заголовок, текст «Доступно в полной версии. Нажмите, чтобы подключить.»,
  CTA «Подключить PRO» → `/pricing#pro`, «Позже», Escape/клик вне, focus trap).
- `components/PartyMaskedField.vue` или разметка в секциях: строка
  `label: ░░░` (кнопка/фокусируемый элемент), при hover/focus — tooltip
  «Доступно в полной версии. Нажмите, чтобы подключить.» (как `.quetip`),
  клик/Enter/Space открывает модалку.
- `PartyReportSection`/`PartySourceSection`/`PartyFoundersSection`/
  `PartyBranchesSection`/`PartyActivitiesSection`/`pages/party/[id].vue`:
  если `locked` и есть `masked_fields` — рисовать таблицу/строки с масками
  вместо `PartyPaywallCard`; иначе fallback на `PartyPaywallCard`.
- Стиль как у Rusprofile: обычные строки карточки, маска `░` цветом
  `--text-mute`, подсказка — белый popover с тенью, текст с жирным
  «Нажмите»; доступность: `aria-describedby`, role=tooltip, keyboard,
  touch; `prefers-reduced-motion` отключает анимации.
