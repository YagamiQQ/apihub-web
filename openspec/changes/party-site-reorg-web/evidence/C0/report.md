# C0.1 — отчёт task-agent (фикстуры и мок party-report)

Дата: 2026-12-15. Change: `party-site-reorg-web` (часть B0.2/C0.1,
платформенный `party-site-reorg` часть C0).

> **Ревизия после RETURNED (acceptance-B0-C0.md):** evidence C0 переснято
> дословным выводом команд (полные curl-ответы или jq-фильтр в самой
> команде; export — реальные заголовки/байты через `-D`/`-o`/`wc`/`xxd`);
> добавлены `diff-stat.txt` (B0 и C0) и скрипт сквозной проверки web через
> мок `scripts/verify-party-web-mock.mjs` (25 сценарных проверок, 2915
> утверждений, строгая проверка полей по OpenAPI). Из фикстур удалено
> не-контрактное поле `meta`, исправлена нормализация `full_with_opf`.

## Артефакты

- `fixtures/party-site-reorg/manifest.json` — 10 ИНН golden-выборки:
  - 200 PRO-отчёты (8): `7017097811` (clean), `7017098759` (REVENUE_DROP),
    `7017098484` (LOSS), `7017099270` (LOSS+TAX_DEBT+NO_HEADCOUNT),
    `7017097836` (недоступный источник BFO), `7721581040` (полный отчёт
    с судами/ФССП/ЕИС/лицензиями), `7017099865` (не в МСП + TAX_DEBT),
    `7017100260` (нет БФО, `years=[]`);
  - 404: `7017102194`; 400 (невалидный ИНН): `5001007327`.
- `fixtures/party-site-reorg/check/*.json` — 8 фикстур `PartyCheck` по
  `party-report.openapi.yaml` (обязательные поля, `sources[]` с
  `available/updated_at/as_of`, секции с `available/locked/source/data`,
  `risks[]` с `source/evidence`). Полей вне OpenAPI нет (`meta` удалено);
  `full_with_opf` без двойных кавычек.
- `fixtures/party-site-reorg/errors/{400,402,404,503}.json`.
- `fixtures/party-site-reorg/dictionaries/*.json` — 8 справочников
  `okved2, okopf, okfs, okpd2, bfo_lines, status_codes, gar, bik`.
- `scripts/party-mock.mjs` — мок на встроенном `node:http`:
  - `GET /api/v1/party/check?inn=|ogrn=` — валидация ИНН/ОГРН (длина +
    контрольная сумма), free/PRO/limit/503, 400/404, недоступный источник;
  - `GET /api/v1/party/search?q=...` — поиск по ИНН/ОГРН/названию, фильтры
    `is_msp/status/region/type`, `limit`, `degraded=true`;
  - `GET /api/v1/party/{id}/export?format=json|csv|xlsx|pdf` — имитация
    экспорта с провенансом (в v1 UI не используется, остаётся в контракте);
    free/limit → 402; unknown → 404; PDF — минимальный валидный `%PDF-1.4`;
  - `GET /api/v1/dictionaries/{name}` — версионированные справочники, 404
    для неизвестного;
  - CORS, OPTIONS, `/health`.
- `scripts/validate-party-fixtures.mjs` — zod-валидатор контракта (без новых
  зависимостей; zod уже в проекте) + проверка живого мока на эфемерном порту.
- `scripts/verify-party-web-mock.mjs` — сквозная проверка web через Nuxt
  прокси `/api/**` на мок: 10 golden-кейсов (8×200 + 404 + 400),
  free/PRO/limit(402)/503/degraded, search, dictionaries, export-контракт;
  строгая проверка ключей ответов на отсутствие полей вне OpenAPI.
- `package.json`: скрипты `mock:party`, `validate:party-fixtures`,
  `verify:party-web-mock`.

## Сценарии мока

| Сценарий | Как задать | Ответ |
|---|---|---|
| PRO (по умолчанию) | без заголовков / `X-Plan: pro` | 200, все секции доступны |
| free | `X-Plan: free` или `?plan=free` | 200, PRO-секции `locked=true`, `data=null`, `preview` задан |
| лимит | `X-Plan: limit`, `?scenario=limit`, `X-Limit-Exceeded: true` | 402 `LIMIT_EXCEEDED` |
| источники недоступны | `?scenario=sources-unavailable`, `X-Mock-Scenario: sources-unavailable` | 503 `SOURCES_UNAVAILABLE` |
| недоступный источник в отчёте | ИНН `7017097836` | 200, `finance.available=false`, `sources[bfo].available=false` |
| поиск деградирован | `?scenario=search-degraded` | 200, `degraded=true`, `items=[]` |
| экспорт free | `X-Plan: free` | 402 `EXPORT_REQUIRES_PRO` |

## Подключение web и фактический прогон

`nuxt.config.ts` уже читает `GATEWAY_BASE` и `API_BASE`
(`runtimeConfig.gatewayBase` / `public.apiBase`), Nitro
`server/routes/api/[...path].ts` проксирует `/api/**` на `gatewayBase`.
Код приложения не менялся; добавлен только тестовый скрипт
`scripts/verify-party-web-mock.mjs` и npm-скрипт `verify:party-web-mock`.

Воспроизводимо (полный вывод — `evidence/C0/commands.txt`):

```bash
GATEWAY_BASE=http://127.0.0.1:4010 API_BASE=http://127.0.0.1:4010 npm run build
PORT=4010 node scripts/party-mock.mjs &
PORT=3001 GATEWAY_BASE=http://127.0.0.1:4010 API_BASE=http://127.0.0.1:4010 \
  node .output/server/index.mjs &
WEB_BASE=http://127.0.0.1:3001 npm run verify:party-web-mock
```

Результат прогона: `OK: 25 scenario checks passed via web proxy
http://127.0.0.1:3001 → mock (contract fields strictly validated, 2915
assertions)`. Покрыты 8 успешных check-кейсов + 404 + 400, free/PRO/limit,
503, search/фильтр is_msp/degraded/400, dictionaries/404, export-контракт
(включая 402 для free). Проверено, что web-прокси возвращает только поля
`party-report.openapi.yaml` (включая вложенные `identity`, `status`,
`sources`, `sections`, `risks`, `scoring`, `error`).

## Проверки

- `npm run validate:party-fixtures` — `OK: 43 checks passed`.
- `npm run build` — `Build complete!`, exit 0 (полный лог —
  `evidence/B0/commands.txt`; сборка с env на мок — `evidence/C0/commands.txt`).
- `openspec validate party-site-reorg-web --strict` —
  `Change 'party-site-reorg-web' is valid`.
- `evidence/C0/commands.txt` — дословный вывод build/mock/curl/web-verify;
  `diff-stat.txt` — git status/diff-stat + untracked файлы.

## Риски / что осталось

- Полный UI-редизайн и подключение компонентов к новым эндпоинтам — этапы
  B1–B5/C2 (в этой задаче не делались); текущая проверка web — на уровне
  Nuxt-прокси и строгой валидации контрактных ответов.
- XLSX в моке — текстовая заглушка с корректными заголовками; настоящий
  xlsx/PDF — будущий этап (в v1 экспорт/печать не входят).
- В моке B0.2/C0.1 воспроизводятся `free` (locked), `PRO` и `limit` (402);
  отдельные состояния `anonymous`/`registered` требуют расширения сценариев
  на C1/B5 (контракт `locked/preview` это поддерживает; в брифе зафиксировано).
- При уточнении контракта (например, перечень бесплатных секций) обновить
  `FREE_SECTIONS` в `scripts/party-mock.mjs` и фикстуры.
- `/api/v1/catalog` в мок не входит: SSR лендинга при прогоне пишет в лог
  404 по каталогу, но страница `/` отвечает 200; это не party-контракт.
