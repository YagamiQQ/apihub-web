# Tasks — party-web-ssr

- [x] 1.1 [web] Перевести загрузку `/party/[id]` на `useAsyncData` с
  SSR-поддержкой: проксирование `Authorization` из cookie, сохранение
  loading/error/timeout/abort/demo-режима, graceful fallback при ошибке SSR.
  — сделано: `pages/party/[id].vue` (реактивный ключ `id|demo|rules|auth`,
  SSR → `gatewayBase` напрямую, клиент → Nitro `/api`), `ssrFailure` →
  авто-повтор на клиенте, сохранены все состояния и `?demo=1`; demo-фикстура
  отдаётся через `server/routes/api/demo-party/[id].get.ts`.
- [x] 1.2 [web] SSR-рендер публичной карточки (free-состав, locked-секции);
  проверить, что в начальном HTML есть `title`, имя/ИНН/статус/финансы и
  контент вкладок без клиентских запросов.
  — сделано: `useAsyncData` awaited в setup, словари SSR-safe и сериализуются
  через `useState('party:dictionaries')`; начальная вкладка берётся из
  `?tab=` и рендерится на сервере; Playwright — 0 запросов после гидрации.
- [x] 1.3 [web] SEO-метаданные карточки (`useHead`: title, description,
  og:*, canonical), корректный код/страница для невалидного ID.
  — сделано: `useHead` с уникальными title/description/og:* и canonical;
  невалидный ID и 404 бэкенда → HTTP 404 + понятная страница ошибки.
- [x] 1.4 [web] Кэш ответа карточки (серверный/клиентский, ключ включает
  идентификатор и entitlements; PRO не попадает в публичный кэш) и
  повторный заход без полного `/party/check`.
  — сделано: `utils/party-cache.ts` (TTL 60–300с, env `PARTY_CACHE_TTL`,
  ключ с `auth`-отпечатком токена/`anon`, лимит записей), обход по
  `?refresh=1` и retry; проверено повторным заходом при остановленном mock.
- [x] 1.5 [web] Тесты/сборка (`npm run build`), проверка SSR HTML
  (`curl`/Playwright), evidence в `openspec/changes/party-web-ssr/evidence/`.
  — `npm run build` exit 0; SSR HTML/curl, Playwright и auth-проверка
  зафиксированы в `evidence/ssr-check.md` и
  `/private/var/folders/ns/vcrk9vmj26vg2mdh93cjcj3r0000gn/T/opencode/evidence-party-web-ssr.md`.
- [x] 1.6 [web] `openspec validate party-web-ssr`.
  — `Change 'party-web-ssr' is valid`.
