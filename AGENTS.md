# AGENTS.md — apihub-web

Web/UI Apihub на Nuxt 3: лендинг, каталог API, документация, кабинет,
подписки и интеграция с gateway.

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
