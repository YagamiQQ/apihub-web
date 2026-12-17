# Tasks — party-web-ssr

- [ ] 1.1 [web] Перевести загрузку `/party/[id]` на `useAsyncData` с
  SSR-поддержкой: проксирование `Authorization` из cookie, сохранение
  loading/error/timeout/abort/demo-режима, graceful fallback при ошибке SSR.
- [ ] 1.2 [web] SSR-рендер публичной карточки (free-состав, locked-секции);
  проверить, что в начальном HTML есть `title`, имя/ИНН/статус/финансы и
  контент вкладок без клиентских запросов.
- [ ] 1.3 [web] SEO-метаданные карточки (`useHead`: title, description,
  og:*, canonical), корректный код/страница для невалидного ID.
- [ ] 1.4 [web] Кэш ответа карточки (серверный/клиентский, ключ включает
  идентификатор и entitlements; PRO не попадает в публичный кэш) и
  повторный заход без полного `/party/check`.
- [ ] 1.5 [web] Тесты/сборка (`npm run build`), проверка SSR HTML
  (`curl`/Playwright), evidence в `openspec/changes/party-web-ssr/evidence/`.
- [ ] 1.6 [web] `openspec validate party-web-ssr`.
