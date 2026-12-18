# Tasks

Change ссылается на платформенный `party-check`:
`../apihub-platform/openspec/changes/party-check/`.

## 1. Контракт и страница

- [x] 1.1 Сверить поля ответа с `contract/party-check.schema.json`: `identity`,
  `status`, `msp`, `finance`, `taxes`, `headcount`, `debt`, `risks[]`,
  `risk_level`, `sources[]`, `completeness`, `checked_at`, `rules_version`,
  `disclaimer`. Проверка: типы страницы повторяют схему, обязательные поля
  не теряются. **Агент:** web-partycheck-agent.
- [x] 1.2 Создать `/products/party-check`: поле ИНН/ОГРН, кнопка «Проверить»,
  состояния idle/loading/success/error, запрос `GET /api/v1/party/check`
  через Nuxt-прокси. Проверка: `?inn=7707083893` запускает запрос
  автоматически. **Агент:** web-partycheck-agent.
- [x] 1.3 Собрать карточку: секции `identity/status/msp/finance/taxes/
  headcount/debt`, бейдж `risk_level`, риски с `source` и `evidence`,
  `completeness`, `sources`, `checked_at`, `rules_version`, дисклеймер.
  Проверка: на экране видны все секции и список рисков. **Агент:**
  web-partycheck-agent.
- [x] 1.4 Пустые секции (`available=false`) показывать как «нет данных»,
  не как `0` и не как ошибку. Проверка: демо `high` показывает «нет данных»
  для финансов и численности. **Агент:** web-partycheck-agent.
- [x] 1.5 Ошибки 400/404/502/сеть — понятные сообщения с кнопкой «Повторить».
  Проверка: локальная валидация неверной длины, 404 «не найден», 502
  «сервис недоступен». **Агент:** web-partycheck-agent.

## 2. Ссылки и навигация

- [x] 2.1 Добавить ссылку «Проверить контрагента» в карточку
  `/products/find-party` с передачей ИНН и признака демо. Проверка: ссылка
  ведёт на `/products/party-check?inn=…`, текущий поиск не меняется.
  **Агент:** web-partycheck-agent.
- [x] 2.2 Добавить ссылку в карточку результата типа «Компании» на
  `/products/suggestions`. Проверка: ссылка появляется только при наличии
  ИНН, остальные типы подсказок не затронуты. **Агент:** web-partycheck-agent.
- [x] 2.3 Добавить пункт «Проверка контрагента» в меню «Продукты» и футер.
  Проверка: остальные пункты меню и футера не изменились. **Агент:**
  web-partycheck-agent.

## 3. Проверки

- [x] 3.1 `npm run build` проходит без ошибок; `nuxi typecheck` недоступен
  (в репозитории нет `tsconfig.json`/`vue-tsc`), поэтому типы проверены
  сборкой Nuxt. Проверка: exit code 0. **Агент:** web-partycheck-agent.
- [x] 3.2 Снять скриншоты трёх состояний (`clean`, `medium`, `high`) при
  1440 px через Playwright, сложить в `evidence/web/`. Проверка: три файла
  `party-check-{clean,medium,high}-1440.png`. **Агент:** web-partycheck-agent.
- [x] 3.3 axe-core на странице в трёх состояниях: 0 serious/critical.
  Проверка: JSON в `evidence/web/`. **Агент:** web-partycheck-agent.
- [x] 3.4 Не менять существующее поведение `/products/find-party` и
  `/products/suggestions`; проверка: страницы собираются, ссылки ведут на
  проверку. **Агент:** web-partycheck-agent.

## 4. Приёмка

- [ ] 4.1 Приёмщик платформенного change проверяет 3/3 состояния, пустые
  секции и ошибки; приёмка не входит в задачи web-агента.
