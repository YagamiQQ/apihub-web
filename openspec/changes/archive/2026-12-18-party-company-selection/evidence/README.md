# Evidence: party-company-selection [web] — exact Rusprofile filters panel

Дата: 2026-12-17. Ветка: `party-selection-filters-exact-web` (apihub-web от main).
Задача: `party-company-selection` п. 2.2 — панель фильтров `/companies` как на Rusprofile
(`https://www.rusprofile.ru/search-advanced`), reference only.

## Что изменено

- `CompanySelectionFilters.vue` переписана под точный состав/порядок/подписи/контролы Rusprofile:
  1. Заголовок «Фильтры» + переключатель «Только выбранные» (скрывает невыбранные секции, оставляет выбранные — как на эталоне).
  2. **Статус** — чекбоксы: Действующая (по умолчанию отмечена), В процессе реорганизации,
     В процессе ликвидации, В процессе банкротства, Ликвидированная.
  3. **Вид деятельности (ОКВЭД)** — поле «Название или код», дерево разделов A–U с точными
     названиями (21 раздел, 638 узлов с подразделами A–U/классы/подклассы, данные сняты с живого DOM
     Rusprofile в `data/okved-tree.json`), чекбокс «Искать только в основных видах деятельности»
     (по умолчанию отмечен → `okved_scope=main`; снят → `any`), «Выбрано: N», «Сбросить», «Готово».
     Разделы/подразделы раскрываются; в API уходят `okved_sections`, `okved` (коды), `okved_q`,
     `okved_scope`/`okved_strict`.
  4. **Дата регистрации** — «с» / «по» (текстовая маска ДД.ММ.ГГГГ → ISO в API/URL).
  5. **Регион** — поле «Округ или регион», дерево 8 федеральных округов (Дальневосточный,
     Приволжский, Северо-Западный, Северо-Кавказский, Сибирский, Уральский, Центральный, Южный)
     + «Субъекты, не входящие в ФО» + 85 субъектов РФ; поиск фильтрует дерево.
  6. **Уставный капитал** — от / до, руб.; disabled с пометкой «Нет данных в источнике».
  7. **Количество сотрудников** — от / до.
  8. **Реестр МСП** — чекбоксы Микро / Малое / Среднее / Не входит.
  9. **Правовая форма** — поле «Наименование или код», дерево ОКОПФ
     (10000 Коммерческие корпоративные организации, 20000 Некоммерческие корпоративные организации,
     60000 Коммерческие унитарные организации, 70000 Некоммерческие унитарные организации,
     50000 Деятельность граждан (ИП и КФХ), 36 узлов с подформами ООО/АО/ПАО/НАО/ПК/КФХ/ИП/ГУП/МУП/…),
     быстрые фильтры «Юридические лица», «ИП и КФХ», «ООО», «Гос. предприятия», «Некоммерческие организации».
  10. **Контакты** — чекбоксы Телефон / Электронная почта / Сайт.
  11. **Финансы** — Бухотчётность («Есть за 2025 год», tooltip), Выручка от/до, руб.,
      Прибыль от/до, руб., Стоимость от/до (disabled, «Нет данных в источнике»).
  12. **Госзакупки** — Госзакупок выиграно от/до, Сумма контрактов от/до (disabled, «Источник не загружен»).
  13. **Арбитражные процессы** — Сумма исковых требований к организации от/до, «Не был ответчиком»
      чекбокс «1 год» (disabled, «Источник не загружен»).
  14. Внизу «Сбросить» и «Показать»; «Показать» применяет draft, обновляет выдачу и закрывает
      мобильный drawer; «Сбросить» очищает фильтры (статус возвращается к «Действующая»), сохраняя q/type/sort/order.

- Убраны самодельные поля: селект статуса, селект «Основной/любой ОКВЭД», селекты МСП/категории/контактов,
  отдельные налоги/недоимки/годы, общий блок «Недоступные фильтры». Вместо них — точные секции Rusprofile,
  недоступные у нас поля disabled с пометками в своих секциях.
- `SelectionTree.vue` — переиспользуемое доступное дерево (checkbox + раскрытие, 44px строки, клавиатура/focus).
- Дизайн/токены/шапка/поиск/вкладки/сортировка/пагинация/чипы/URL sync/дровер оставлены нашими;
  активные чипы и URL работают с новыми массивами (статусы, ОКВЭД, регионы/округа, МСП, ОКОПФ, контакты, финансы).
- `utils/selection.ts` — новая модель фильтров, справочники (из `data/okved-tree.json`, `data/okopf-tree.json`),
  федеральные округа, маппинг в API/URL, парсинг URL (совместимость со старыми `region=70`, `status=active`),
  чипы/счётчик активных фильтров.
- `scripts/selection-mock.mjs` — мок поддерживает новые параметры (multi-статусы, okved_sections/okved/okved_q/scope,
  region списком/округа, categories/is_msp, okopf/opf по иерархии, has_phone/email/website, has_bfo/revenue_year,
  date/employees/revenue/profit диапазоны).
- `scripts/party-selection-audit.mjs` — Playwright-проверка переписана под новую панель.
- Evidence reference: `evidence/reference/rusprofile-*.png` (сняты с живого Rusprofile для сверки; reference only).

## Контракт параметров, которые отправляет web

`GET /api/v1/party/selection` (пустые не отправляются):

| Параметр | Значение |
|---|---|
| `q` | строка поиска |
| `type` | `ALL` / `LEGAL` / `INDIVIDUAL` / `IP` |
| `sort` | `name` / `revenue` / `profit` / `tax` / `employees` / `date_desc` / `date_asc` |
| `status` | multi через запятую: `ACTIVE`, `REORGANIZING`, `LIQUIDATING`, `BANKRUPTCY`, `LIQUIDATED` (по умолчанию `ACTIVE`) |
| `okved_sections` | разделы A–U через запятую (выводятся из выбранных кодов) |
| `okved` | выбранные коды/разделы через запятую (например `A` или `J,62.01`) |
| `okved_q` | текст поля «Название или код» |
| `okved_scope` | `main` / `any` (дубль для совместимости: `okved_strict=true/false`) |
| `date_from`, `date_to` | ISO `YYYY-MM-DD` |
| `region` | двухзначные коды субъектов через запятую; выбранный ФО раскрывается во все его регионы |
| `region_districts` | ключи округов через запятую: `far_east`, `volga`, `northwest`, `north_caucasus`, `siberian`, `ural`, `central`, `south` |
| `employees_from`, `employees_to` | целые |
| `categories` | multi: `MICRO`, `SMALL`, `MEDIUM`, `NONE` («Не входит»); при одной позитивной также `category=MICRO|SMALL|MEDIUM`; `is_msp=true/false` когда выбор только позитивный/только `NONE` |
| `okopf` | коды/группы ОКОПФ через запятую (например `12165,12300` или `10000`) |
| `opf` | короткие формы через запятую (ООО, АО, ПАО, НАО, ПК, КФХ, ИП, ГУП, МУП, ФГУП, …) |
| `has_phone`, `has_email`, `has_website` | `true` при отмеченном чекбоксе |
| `has_bfo`, `revenue_year` | `has_bfo=true` + `revenue_year=2025` при «Есть за 2025 год» |
| `revenue_from`, `revenue_to`, `profit_from`, `profit_to` | числа |
| `limit`, `offset` | пагинация |

Ответ API и нормализация snake/camel не менялись (`utils/selection.ts`).

## Локальный запуск / проверка

```bash
npm run build
PORT=4011 node scripts/selection-mock.mjs &
PORT=3010 HOST=127.0.0.1 NUXT_GATEWAY_BASE=http://127.0.0.1:4011 \
  NUXT_PUBLIC_API_BASE=http://127.0.0.1:4011 node .output/server/index.mjs &
WEB_BASE=http://127.0.0.1:3010 OUT_DIR=openspec/changes/party-company-selection/evidence \
  node scripts/party-selection-audit.mjs
```

Важно: для локального мока используется `NUXT_GATEWAY_BASE` (runtime override), иначе Nuxt возьмёт
зашитый на build `http://localhost:8080`.

## Результаты проверки (2026-12-17)

- `npm run build` — успешно.
- Скриншоты (наши): `screenshots/companies-1440.png`, `companies-1024.png`, `companies-390.png`,
  `companies-panel-okved-1440.png`, `companies-filters-okved-1440.png`,
  `companies-filters-applied-1440.png`, `companies-filters-disabled-1440.png`,
  `companies-filters-drawer-1024.png`, `companies-filters-drawer-390.png`,
  `companies-mobile-applied-390.png`.
- Reference Rusprofile: `reference/rusprofile-1440.png`, `reference/rusprofile-1024.png`,
  `reference/rusprofile-390.png`, `reference/rusprofile-panel-1440.png`,
  `reference/rusprofile-okved-open-1440.png`, `reference/rusprofile-okved-modal-expanded.png`.
- Консоль: 0 ошибок, pageerror 0; overflow 0 на 1440/1024/390; тач-таргеты < 44px: 0
  (кликабельная область чекбоксов — label/строка ≥44px).
- axe-core (WCAG 2.0/2.1/2.2 A+AA): serious/critical 0 на default 1440/1024/390,
  открытых disabled-секциях, drawer 1024/390.
- Функционал (`evidence/audit.json`):
  - дерево ОКВЭД: 21 раздел A–U с точными названиями, A раскрывается в 3 подраздела, strict отмечен по умолчанию;
  - выбор раздела J → запрос `status=ACTIVE&okved=J&okved_sections=J&okved_scope=main&okved_strict=true`, 6 результатов,
    чип и URL `?okved=J`; снятие strict → `okved_scope=any&okved_strict=false`;
  - поиск «62» → `okved_q=62`, 3 результата;
  - регион: Центральный ФО → `region=31,32,...,77&region_districts=central`, 7 результатов, чип и URL;
    поиск «Моск» в дереве → Центральный ФО, Москва, Московская область;
  - статусы: Действующая + Ликвидированная → `status=ACTIVE,LIQUIDATED`; только Ликвидированная → `status=LIQUIDATED`, 2 результата;
  - МСП: Микро → `categories=MICRO&category=MICRO&is_msp=true`, 9 результатов; Не входит → `categories=NONE&is_msp=false`, 5;
  - ОКОПФ: ООО → `okopf=12165,12300&opf=ООО`, 17 результатов, все ООО;
  - контакты: Телефон → `has_phone=true`, 4 результата;
  - финансы/численность: Бухотчётность + Выручка от 100 млн + Прибыль от 1 млн + Сотрудников от 20 → все параметры в запросе, 13 результатов;
  - дата: ввод `01012015` → маска `01.01.2015`, запрос `date_from=2015-01-01`;
  - disabled: 10 inputs + 1 checkbox (Уставный капитал 2, Стоимость 2, Госзакупки 4, Арбитраж 2+1),
    пометки «Нет данных в источнике» ×2 и «Источник не загружен» ×4;
  - «Только выбранные»: 17 секций → 1 (Статус); «Сбросить» → `status=ACTIVE` без остальных фильтров;
  - прямой URL со всеми фильтрами восстанавливает чекбоксы/чипы/scope;
  - вкладки/сортировка/пагинация/поиск/шапка/мобильный drawer (Показать закрывает, Escape возвращает фокус) работают.

## Риски / что нужно от backend

- Backend-ветка `party-selection-filters-exact` (задача 1.2) должна принять новые multi/составные параметры:
  `status` через запятую, `okved_sections`, `okved`/`okved_q`, `okved_strict`/`okved_scope`, `region` списком + `region_districts`,
  `categories` (включая `NONE`) + `is_msp`, `okopf`/`opf`, `has_phone/email/website`, `has_bfo`/`revenue_year`.
  Текущий backend на main валидирует `status`, `region`, `okved`, `opf` как одиночные значения и вернёт 400 на
  multi/буквенные разделы ОКВЭД/группы ОКОПФ — до мержа 1.2 интеграция на живом API будет падать на этих фильтрах.
- ОКВЭД-справочник (638 узлов) и ОКОПФ (36 узлов) сняты с Rusprofile 2026-12-17; при обновлении классификаторов
  нужно перегенерировать `data/okved-tree.json` / `data/okopf-tree.json`.
- «Уставный капитал», «Стоимость», «Госзакупки», «Арбитражные процессы» отключены, т.к. источников нет;
  после загрузки источников нужно включить поля и маппинг в API.
