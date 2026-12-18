# party-web-audit-stability — стабильный сбор скриншотов/метрик и пакет текущего состояния

## Why

Для дизайн-аудита и новой концепции сайта (Astra) нужен воспроизводимый
пакет фактов: скриншоты всех ключевых экранов, axe-метрики, инвентаризация
маршрутов/компонентов/токенов/API. Существующий
`scripts/party-site-reorg-redesign-audit.mjs` падал на скриншоте `#relations`
(вкладка не активна / нет данных relations), а при ошибке терял summary
(`undefined` в логах).

## What Changes

- `scripts/party-site-reorg-redesign-audit.mjs`:
  - скриншот `#relations` — после перехода на вкладку «Связи», с пропуском без
    падения, если вкладки/секции нет;
  - опциональные проверки (sticky-nav, анимации графа/лендинга, подсказки,
    dropdown) обёрнуты в защиту от null/timeout и пишут `skipped`;
  - параметризация карточки `PARTY_AUDIT_CARD_ID`, добавлен экран `/companies`;
  - `AUDIT_SOFT=1` — собирает метрики/скриншоты и завершается 0 даже при
    провале дизайн-ассертов (для сбора текущего состояния);
  - `checks` всегда инициализированы (без `undefined`).
- Пакет текущего состояния для Astra: `design/current-state/INVENTORY.md`,
  `design/current-state/metrics.json`, `design/current-state/screenshots/*`,
  `design/current-state/axe-report-full-1440.json`.

## Capabilities

- `web-audit` — воспроизводимый и устойчивый сбор метрик/скриншотов
  текущего состояния сайта для дизайн-аудита.

## Impact

- `apihub-web`: audit-скрипт, `design/current-state/`, тестовый прогон.
- Product-код/UI не меняется; дизайн-решения — вне scope (Astra).
