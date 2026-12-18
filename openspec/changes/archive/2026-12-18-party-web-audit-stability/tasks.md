# Tasks — party-web-audit-stability

- [x] [web] Починить падение `#relations`: активная вкладка «Связи» + skip,
  если вкладки/секции нет. → `scripts/party-site-reorg-redesign-audit.mjs`.
- [x] [web] Защитить опциональные проверки (sticky-nav, анимации графа,
  анимации лендинга, подсказки, dropdown) от null/timeout; писать `skipped`.
- [x] [web] Инициализировать `summary.checks` до try, добавить `AUDIT_SOFT=1`
  и `PARTY_AUDIT_CARD_ID`, добавить экран `/companies` в сбор.
- [x] [web] Прогнать аудит на live и собрать пакет текущего состояния для
  Astra: `design/current-state/INVENTORY.md`, `metrics.json`,
  `screenshots/*`, `axe-report-full-1440.json`.
- [x] [web] Зафиксировать evidence и `openspec validate
  party-web-audit-stability --strict`.

## Evidence

- `design/current-state/`
- `openspec/changes/party-web-audit-stability/evidence/report.md`
