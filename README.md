# apihub-web

Web/UI Apihub на Nuxt 3. Работает через gateway, не ходит напрямую
в сервисы-воркеры.

Правила работы — в [`AGENTS.md`](AGENTS.md).

## Дизайн-система

Визуальный язык — «реестровое досье» в стиле Rusprofile: светлый серый
фон, белые карточки/шапка, синие ссылки/кнопки/акценты, графитовый ink,
цветные статусные акценты (зелёный/янтарный/красный/бирюзовый/фиолетовый),
редакционная антиква Lora для заголовков, IBM Plex Sans для данных и
IBM Plex Mono для кодов/ИНН/дат. Шрифты лежат локально в `public/fonts`
(`@font-face` в `assets/css/main.css`), внешние сети в рантайме не нужны.
Токены и правила — в [`design/TOKENS.md`](design/TOKENS.md). Анимации
(hero entrance, плавающий app-frame, рост столбцов, hover-эффекты, граф
связей) отключаются при `prefers-reduced-motion: reduce`.

## Проверки party-отчёта

```bash
npm run validate:party-fixtures
npm run mock:party                      # порт 4010
GATEWAY_BASE=http://127.0.0.1:4010 API_BASE=http://127.0.0.1:4010 npm run build
PORT=3001 HOST=127.0.0.1 GATEWAY_BASE=http://127.0.0.1:4010 API_BASE=http://127.0.0.1:4010 node .output/server/index.mjs
WEB_BASE=http://127.0.0.1:3001 npm run verify:party-web-mock
WEB_BASE=http://127.0.0.1:3001 OUT_DIR=/tmp/redesign node scripts/party-site-reorg-redesign-audit.mjs
```

B2/B3/B4 аудиты и evidence — в `openspec/changes/party-site-reorg-web*`.
