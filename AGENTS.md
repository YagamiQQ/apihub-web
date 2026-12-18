# AGENTS.md — apihub-web

Web/UI Apihub на Nuxt 3: лендинг, каталог API, документация, кабинет,
подписки и интеграция с gateway.

## Железное правило: изменение кода = OpenSpec change

Любое изменение кода в этом репозитории начинается с change в
`openspec/changes/<change-id>/` (`proposal.md` + `tasks.md` + дельта спеки, если
меняется поведение). Коммит/PR ссылается на `<change-id>`, пункты `tasks.md`
отмечаются по ходу, перед завершением — `openspec validate --specs` и
`openspec archive <change-id>`. Исключения: чистая документация без правок кода
и аварийный hotfix (change задним числом в тот же день). Полное правило —
[`../apihub-platform/AGENTS.md`](../apihub-platform/AGENTS.md).

## Карта истины

| Что | Где |
|---|---|
| Поведение web/UI | `openspec/specs/` |
| Межсервисные контракты | `../apihub-platform/openspec/specs/platform/` |
| Устройство as-is | `docs/` (если появится) |
| Реализация | `app.vue`, `pages/`, `components/`, `server/` |

Правила:
- контракт с gateway/suggestions фиксируется в `apihub-platform`;
- не дублировать платформенные спеки;
- UI не должен обходить gateway и ходить напрямую в suggestions;
- изменения API-контрактов сначала согласуются через platform change.

## Маршрутизация моделей и экономия токенов

Правило — [`../apihub-platform/docs/process/agent-routing.md`](../apihub-platform/docs/process/agent-routing.md):
Astra 6.3 — архитектура/ADR, постановка задач, дизайн-решения и приёмка;
DeepSeek (GO, effort low) — бэкенд, тесты и вёрстка строго по дизайн-брифу.
WIP: не более 2–3 активных change'ов одновременно.

## Стек

Nuxt 3, Vue 3, @nuxt/ui, TypeScript, Nitro server routes, Docker.

## Команды

```bash
npm run dev
npm run build
```

Полные e2e/визуальные проверки — только по явному запросу.

## Кросс-сервисные задачи

Если задача затрагивает gateway/suggestions:
- id change берётся из `../apihub-platform`;
- в PR указывать этот id;
- не менять контракт в одностороннем порядке.

## Git

`main` — основная ветка. Для задач — отдельная ветка и PR.
