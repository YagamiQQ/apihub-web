# Tasks — party-user-flow-integration

- [x] 1.1 Добавить Playwright-скрипт `scripts/verify-party-user-flow.mjs` и
  npm-команду `verify:party-user-flow`: все 100 компаний через gateway + 8
  браузерных сценариев (клик по подсказке, skeleton с задержкой, карточка,
  keyboard ArrowDown+Enter), замеры p50/p95/max, порог на регрессию.
- [x] 1.2 Прогнать сценарий на живом стеке после устранения причины 3–5 с
  (устаревшая статистика `source_data`: `ANALYZE`), зафиксировать результаты,
  `openspec validate`, коммит и архив.

## Evidence

- Причина 3–5 с: устаревшая статистика `partycheck.source_data` после очистки/
  сжатия — планировщик выбирал `idx_source_data_domain_dataset` и сканировал
  ~1,4 млн строк `msp` на первый запрос нового ИНН. После
  `ANALYZE partycheck.source_data` план стал bitmap index scan (`~1 мс`).
- `npm run verify:party-user-flow` на живом стеке (web → gateway → party):
  - все **100** компаний из `/api/v1/party/selection?limit=100` через gateway
    `/api/v1/party/check`: HTTP 200, p50 **35,7 мс**, p95 **65,9 мс**, max
    **115,5 мс** (порог 1500 мс);
  - 8 браузерных сценариев «главная → ввод запроса → клик по подсказке →
    карточка»: p50 **158,3 мс**, p95/max **207,3 мс**, JS-ошибок 0;
  - Skeleton Screen с искусственной задержкой ответа 400 мс: видим сразу после
    клика, общее время ~0,94 с;
  - keyboard-выбор (ArrowDown + Enter): 107,3 мс;
  - итог: `actions=640`, `failures=0`, `OK`.
- В сценарий входят и компании без ИНН (только ОГРН); фронтенд принимает их
  ответ, ссылка подбора строится по `inn || ogrn`.
