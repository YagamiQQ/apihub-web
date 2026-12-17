# party-web-ssr — SSR и серверный кэш карточки контрагента

## Why

Аудит `party-storage-audit` (`evidence/frontend-audit.md`, §2.4) подтвердил:
карточка `/party/[id]` — полностью клиентская (`onMounted` + `fetch`), HTML
при SSR пустой. Это проигрывает rusprofile по SEO (карточки не индексируются)
и создаёт лишние полные запросы `/party/check` при каждом заходе. Кнопки и
данные уже готовы (`useAuth` хранит `accessToken` в cookie, Nitro проксирует
`/api/**` на gateway), но страница не использует `useAsyncData`/`useFetch`.
Отдельно нет кэша ответа карточки на сервере/клиенте: повторный просмотр
той же компании снова тянет весь `/party/check`.

## What Changes

- `pages/party/[id].vue`: загрузка отчёта через `useAsyncData` (SSR + payload
  hydration) с передачей `Authorization` из cookie на сервере и клиенте;
  сохранить текущие состояния loading/error/timeout/abort и demo-режим.
- SSR рендерит карточку для публичного/анонимного запроса (free-состав и
  locked-секции); авторизованный PRO-запрос выполняется на сервере с
  пробросом cookie. Ошибки SSR не должны ломать страницу — graceful
  fallback на клиентскую загрузку.
- SEO: динамические `title`/`description`/`og:*`/canonical для карточки из
  `identity`/`status` (через `useHead`), корректные 404 для невалидного ID.
- Кэш: серверный/клиентский кэш ответа `/party/check` по ключу
  `inn|ogrn|правила|entitlements` (короткий TTL, инвалидация по обновлению
  данных), повторный заход не делает полный запрос; словари грузятся один
  раз (совместимо с `party-web-ux-fixes`).
- Тесты/сборка/проверка SSR HTML (наличие контента карточки в исходном HTML),
  `openspec validate party-web-ssr`.

## Capabilities

### New Capabilities
- `party-card-ssr`: серверный рендер и кэширование карточки контрагента.

## Impact

- Сервис: apihub-web (`pages/party/[id].vue`, `composables/useAuth.ts`
  при необходимости, `server/api` при необходимости).
- Backend-контракт не меняется; используется существующий
  `GET /api/v1/party/check` через Nitro-прокси.
- Риски: SSR-запросы к gateway при недоступности — fallback на клиент;
  PRO-ответы не должны попадать в общий публичный кэш (ключ включает
  entitlements/токен, либо PRO-кэш только приватный).
