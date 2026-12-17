# Evidence — party-web-ssr

Краткая сводка проверок (полный отчёт:
`/private/var/folders/ns/vcrk9vmj26vg2mdh93cjcj3r0000gn/T/opencode/evidence-party-web-ssr.md`).

- `npm run build` — exit 0.
- `openspec validate party-web-ssr` — valid.
- SSR `curl /party/7721581040` (mock на 4010): HTTP 200, в HTML до JS есть
  title, наименование, ИНН `7721581040`, ОГРН `5077746329876`, статус
  «Действующая организация», секции «Выручка/Сводка/Реквизиты»,
  description, og:*, canonical.
- `?demo=1` (`/party/7017097811?demo=1`) — SSR из demo-фикстуры.
- Невалидный ID `/party/12345` и бэкенд 404 `/party/0000000000` — HTTP 404.
- Кэш: повторный запрос той же карточки после остановки mock в пределах TTL —
  успешный ответ из кэша; другая карточка при недоступном gateway — штатное
  состояние ошибки «Нет связи с сервисом», SSR не падает.
- Авторизация: SSR шлёт `Authorization: Bearer` из cookie; ответ с токеном
  `Cache-Control: private, no-store`; анонимный — `public, max-age=60`.
  PRO-ответ не смешивается с публичным (ключ кэша включает отпечаток токена).
- Playwright: 0 JS-ошибок, 0 console errors, 0 запросов `/party/check` и
  `/dictionaries` после гидрации (данные и словари пришли из SSR payload).
