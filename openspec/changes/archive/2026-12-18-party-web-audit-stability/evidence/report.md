# Evidence — party-web-audit-stability (2026-12-18)

## Команда

```bash
cd apihub-web
WEB_BASE=http://localhost:3000 PARTY_AUDIT_CARD_ID=0101000078 \
  OUT_DIR=/tmp/audit-redesign2 AUDIT_SOFT=1 \
  node scripts/party-site-reorg-redesign-audit.mjs
```

## Результат

```text
Axe checks: 40, serious/critical: 26
Overflow: none
Console errors: 35, external font requests: 0
Tokens: true, fonts: false, font families: false, app-frame: true
Free: false, pricing: true, drawer: true, report nav: false, nav layout: false,
graph: null, motion: false, export controls: 0
Single input: true
Suggestion dropdown: false
REDESIGN_AUDIT_SOFT_FAILURES (collection complete)
exit=0
```

Собрано 40 состояний (8 экранов × 5 вьюпортов), 53 скриншота; skipped:
sticky-report (5 вьюпортов, `.pr-nav` не найден), graph-animation (2 режима,
`.prg__node` отсутствует без данных связей). Ошибок/исключений скрипта нет,
`summary.error = null`.

## Пакет для Astra

- `design/current-state/INVENTORY.md`
- `design/current-state/metrics.json`
- `design/current-state/screenshots/` (13 ключевых скриншотов)
- `design/current-state/axe-report-full-1440.json`
