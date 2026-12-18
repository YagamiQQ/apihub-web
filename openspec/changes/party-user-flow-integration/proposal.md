# party-user-flow-integration — интеграционная проверка пользовательского сценария карточки

## Why

Юнит-тестов и разовых curl-замеров недостаточно: деградации возникают на стыке
web → gateway → party → PostgreSQL/ES (например, устаревшая статистика
`source_data` давала 3–5 с на первый запрос нового ИНН при всего 100 компаниях).
Нужен повторяемый интеграционный прогон, имитирующий действия пользователя:
поиск на главной, выбор подсказки, мгновенный переход, Skeleton Screen, загрузка
карточки и проверка всех 100 компаний через gateway.

## What Changes

- Новый скрипт `scripts/verify-party-user-flow.mjs` (npm script
  `verify:party-user-flow`): Playwright-сценарий на живом стеке
  (`http://localhost:3000` + gateway `http://localhost:8080`):
  - получает все компании через `/api/v1/party/selection?limit=100`;
  - проверяет карточку каждой компании через gateway (`/api/v1/party/check`),
    фиксирует HTTP 200/identity и тайминги (p50/p95/max);
  - в браузере вводит название/ИНН-префикс в поиске главной, дожидается
    подсказки, кликает по нужной компании, проверяет мгновенную смену URL,
    появление Skeleton Screen (с искусственной задержкой ответа) и замену на
    карточку, отсутствие JS-ошибок;
  - проверяет выбор подсказки с клавиатуры (ArrowDown + Enter);
  - проверяет порог времени загрузки карточки и падает при регрессии.
- Команда в `package.json`: `verify:party-user-flow`.
- Для записей ЕГРЮЛ без ИНН (`inn=null`, только ОГРН): карточка принимает
  ответ с `ogrn` (`pages/party/[id].vue`), а ссылка в подборе использует
  `inn || ogrn` (`components/CompanySelectionCard.vue`).

## Capabilities

### Modified Capabilities
- `party-card`: пользовательский сценарий поиска и открытия карточки покрыт
  повторяемой интеграционной проверкой на живом стеке.

## Impact

- `apihub-web`: `scripts/verify-party-user-flow.mjs`, `package.json`, OpenSpec.
