# Evidence: party-company-selection [web]

Дата: 2026-12-17. Ветка: `party-company-selection-web` (apihub-web от main).

## Что сделано

- Новая страница `/companies` «Подбор компаний» в дизайне Apihub (Rubik/токены темы, белые плитки, синий акцент, наш header/footer):
  поиск (q), вкладки Все / Юрлица / Физлица / ИП со счётчиками, сортировка
  (выручка ↑↓, прибыль, налоги, численность, дата регистрации ↑↓, название А–Я/Я–А),
  кнопка «Фильтры» с бейджем активных, sidebar на десктопе (>1024) и правый drawer /
  bottom-sheet на мобильном и планшете (≤1024), активные чипы со снятием, «Сбросить всё»,
  «Показать ещё», URL query sync (push/replace, back/forward, прямые ссылки),
  skeleton / пустое состояние / ошибка с retry, клавиатура и aria (tablist, dialog,
  focus trap, Escape, возврат фокуса), 44px тач-таргеты, reduced-motion.
- Карточка результата: короткое название, статус, МСП/категория, ИНН/ОГРН/дата регистрации,
  выручка/прибыль/налоги/численность (с годом и дельтами при наличии), ОКВЭД, адрес,
  руководитель, источник и `found_in`; переход на `/party/{inn}`.
- Фильтры: регион (русские названия, 85 субъектов), ОКВЭД + основной/любой, статус,
  ОПФ, дата регистрации от/до, МСП да/нет + категория, контакты, выручка от/до + год,
  прибыль от/до, налоги от/до + год, численность от/до, недоимки от/до.
  Недоступные фильтры (госзакупки, РНП, санкции, проверки, товарные знаки, залоги,
  лизинг, сущфакты, суды, ФССП, экспорт CRM/Excel) — disabled-кнопки с пометкой
  «источник не загружен» и tooltip; список берётся из `unavailable_filters` API,
  при отсутствии — fallback.
- Навигация: ссылка «Подбор компаний» в `AppHeader` (desktop + мобильный drawer)
  и в `AppFooter`.

## Контракт API

`GET /api/v1/party/selection` (Nitro проксирует `/api/**` на gateway → backend `/api/party/selection`).

Query-параметры (пустые не отправляются):
`q`, `type=all|legal|individual|ip`, `sort=revenue|profit|tax|employees|registration_date|name`,
`order=asc|desc`, `limit`, `offset`, `region`, `okved`, `okved_mode=main|any`, `status=active|inactive|liquidating`,
`opf` (ООО/АО/ПАО/ЗАО/ОАО/ИП/ГУП/МУП/КФХ/НКО/ТСЖ), `date_from`, `date_to` (YYYY-MM-DD),
`msp=yes|no`, `msp_category=micro|small|medium`, `contact=phone|email|site|any`,
`revenue_from`, `revenue_to`, `revenue_year`, `profit_from`, `profit_to`,
`tax_from`, `tax_to`, `tax_year`, `employees_from`, `employees_to`, `debt_from`, `debt_to`.

Ожидаемый ответ (поддерживается также обёртка `{success,data}` и snake/camel-алиасы):
```json
{
  "available": true,
  "total": 27,
  "total_all": 27,
  "counts": { "all": 27, "legal": 21, "individual": 6, "ip": 6 },
  "limit": 20,
  "offset": 0,
  "items": [{
    "name": "ООО «Северный Ветер»", "inn": "7017097811", "ogrn": "1157017000123",
    "type": "legal", "status": "active", "region": "70", "region_name": "Томская область",
    "address": "...", "okved": "62.01", "okved_name": "...", "registration_date": "2015-03-12",
    "is_msp": true, "category": "small", "source": "ЕГРЮЛ", "found_in": ["ЕГРЮЛ", "ГИР БО"],
    "revenue": 184500000, "profit": 21300000, "revenue_year": "2025",
    "tax": 12600000, "tax_year": "2025", "employees": 86, "debt": 0,
    "manager": "Соколов Илья Андреевич", "revenue_delta": 18.4, "profit_delta": 6.2
  }],
  "unavailable_filters": ["procurement", "rnp", "sanctions", "..."]
}
```
Алиасы полей: `short_name/display_name` → `name`; `region_code` → `region`; `region_title` → `region_name`;
`okved_code` → `okved`; `reg_date/registered_at` → `registration_date`; `isMsp/msp` → `is_msp`;
`msp_category` → `category`; `taxes/tax_value` → `tax`; `arrears/tax_debt` → `debt`;
`revenueDelta/revenue_change` → `revenue_delta`; `profitDelta/profit_change` → `profit_delta`.
`counts.ip` опционален: при отсутствии берётся `counts.individual` (Физлица включают ИП).
`unavailable_filters` принимает массив строк или объектов `{key,label,reason}`.

## Локальный мок

- `fixtures/party-selection.json` — 27 записей (юрлица/ИП, регионы, ОКВЭД, статусы, МСП, финансы, контакты).
- `scripts/selection-mock.mjs` (`npm run mock:selection`, порт 4011) — фильтрация, сортировки,
  счётчики, limit/offset, `scenario=error`, `scenario=empty`.

```bash
npm run build
node scripts/selection-mock.mjs &
PORT=3010 NUXT_GATEWAY_BASE=http://127.0.0.1:4011 node .output/server/index.mjs &
WEB_BASE=http://127.0.0.1:3010 OUT_DIR=openspec/changes/party-company-selection/evidence \
  node scripts/party-selection-audit.mjs
```

## Результаты проверки

Скрипт: `scripts/party-selection-audit.mjs`, сырые данные — `evidence/audit.json`.

- `npm run build` — успешно.
- Скриншоты: `screenshots/companies-1440.png`, `companies-1024.png`, `companies-390.png`,
  `companies-filters-applied-1440.png`, `companies-filters-drawer-390.png`,
  `companies-mobile-applied-390.png`, `companies-empty-1440.png`, `companies-error-1440.png`.
- Консоль: 0 ошибок (1 ожидаемый 503 при проверке error-состояния через route mock), pageerror 0.
- Overflow: 0 на 1440/1024/390.
- axe-core (WCAG 2.0/2.1/2.2 A+AA): serious/critical 0 на default 1440/1024/390,
  empty, error, mobile drawer.
- Тач-таргеты страницы < 44px: 0 на 1440/1024/390.
- Функционал: вкладки и счётчики (27/21/6/6), type=legal → «Найдено: 21 из 27»,
  сортировка name:asc, фильтры регион 70 + ОКВЭД 62 + статус active → 2 компании, чипы,
  снятие чипа, сброс, «Показать ещё» 20 → 27, поиск «Сбербанк» → 1, пустое состояние,
  back/forward URL sync, error + retry, прямой URL с фильтрами, мобильный drawer
  (открытие, применение, Escape + возврат фокуса), переход из шапки/футера.
