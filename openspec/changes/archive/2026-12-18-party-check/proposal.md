# Proposal

## Why

Платформенный change `party-check` (`../apihub-platform/openspec/changes/party-check/`)
вводит единый контракт проверки контрагента `GET /api/v1/party/check` →
`GET /api/party/check` в suggestions. Web уже умеет искать компанию по ИНН и
показывать реквизиты, но не показывает риск-профиль: статус, МСП, финансы,
налоги, численность, налоговый долг, список рисков с источником и итоговый
`risk_level`. Без этой страницы новый контракт недоступен пользователю.

## What Changes

- Новая страница `/products/party-check`: ввод ИНН или ОГРН, запрос
  `GET /api/v1/party/check` через серверный прокси Nuxt, карточка проверки.
- Карточка показывает секции `identity`, `status`, `msp`, `finance`, `taxes`,
  `headcount`, `debt`, бейдж `risk_level`, список рисков с `source` и
  `evidence`, `completeness`, `sources`, `checked_at` и дисклеймер.
- Пустая секция (`available=false`) отображается как «нет данных», а не как
  `0` или ошибка.
- Ошибки 400/404/502 и сетевой сбой показываются понятными сообщениями с
  возможностью повторить запрос.
- Ссылка «Проверить контрагента» появляется на существующей карточке
  компании `/products/find-party` и на карточке результата типа «Компании»
  в `/products/suggestions`; страница принимает `?inn=` из ссылки.
- Для демонстрации и e2e без gateway страница поддерживает `?demo=clean`,
  `?demo=medium`, `?demo=high` — курируемые примеры с бейджем «демо-пример»;
  реальный запрос по ИНН/ОГРН эти примеры не подменяют.
- Продукт «Проверка контрагента» добавляется в меню «Продукты» и футер.

Вне объёма: новые источники (ЕГРЮЛ, суды, ФССП, банкротство), история
проверок, изменение контракта gateway/suggestions.

## Capabilities

### New Capabilities

- `party-check-page`: страница проверки контрагента — ввод ИНН/ОГРН, секции
  ответа, риск-профиль, провенанс, состояния «нет данных», ошибки и ссылки
  с существующих карточек компаний.

### Modified Capabilities

- Нет. Существующие `product-page` и `site-shell` не меняют требований;
  добавленные ссылки не меняют поведение поиска и карточек.

## Impact

- Новые файлы: `pages/products/party-check.vue`,
  `openspec/changes/party-check/`, `openspec/specs/party-check-page/`.
- Правки: `pages/products/find-party.vue` (ссылка в карточке),
  `pages/products/suggestions.vue` (ссылка в карточке «Компании»),
  `components/AppHeader.vue` и `components/AppFooter.vue` (пункт продукта).
- Сеть: только `GET /api/v1/party/check` через существующий
  `server/routes/api/[...path].ts`; прямых запросов в suggestions нет.
- Контракт: источник истины — `../apihub-platform/openspec/changes/party-check/`
  (`contract/party-check.schema.json`, `design.md`); здесь он не дублируется.
- Риски: ложноположительные/ложноотрицательные выводы риск-правил. UI не
  выдумывает данные, помечает пустые секции и показывает дисклеймер
  «не является юридическим заключением».
