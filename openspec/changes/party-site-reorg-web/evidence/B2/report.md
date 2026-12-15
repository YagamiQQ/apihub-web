# B2 — поиск и лендинг (evidence)

Дата: 2026-12-15. Ветка `party-site-reorg-web-B2` (от B1 `d8301b4`).

## Что сделано

- Новая стартовая страница `/` (только компании ЮЛ):
  - поиск по ИНН (10 цифр), ОГРН (13 цифр) и названию с подсказками
    `/api/v1/party/search` (debounce, клавиатура ArrowDown/Escape/Enter,
    `aria-activedescendant`/`aria-expanded`, `aria-invalid`);
  - валидация контрольной суммы ИНН/ОГРН inline (400 без перехода);
  - новая история проверок в `localStorage` (последние, переход, очистка);
  - примеры запросов; ссылки на источники и методологию; удалён старый
    текст «Подсказки сейчас недоступны…» и старый демо-виджет;
  - состояния: `idle`, `loading` (в т.ч. slow hint), `results` (карточки),
    `empty` («Ничего не найдено»), `not-found` («Компания не найдена»),
    `error`/`degraded` с retry, 400/404/503/402/сеть/таймаут; ошибки доступны
    с клавиатуры и озвучиваются.
- Маршрут отчёта `/party/[id]`: переход по ИНН/ОГРН/названию после поиска,
  загрузка `GET /api/v1/party/check` (free/PRO через `Authorization`),
  состояния loading/ошибка/404/400/402/503/сеть/таймаут, отображение
  идентификации, статуса, риска, скоринга, рисков, источников, секций и
  дисклеймера; без экспорта/печати (решение §3.4 п.5).
- Интеграция через `server/routes/api/[...path].ts` → `GATEWAY_BASE`;
  для мока сервер собирался с `GATEWAY_BASE/API_BASE=http://127.0.0.1:4010`.
- Новый скрипт аудита `scripts/party-reorg-b2-audit.mjs`.

## Проверки

- `npm run validate:party-fixtures` — `OK: 43 checks passed`.
- `npm run build` — `Build complete!`, exit 0.
- `scripts/party-reorg-b2-audit.mjs` против прод-сборки на моке:
  - **E2E: 11/11 passed** (`initial`, переход по ИНН, по названию, подсказки
    клавиатурой → отчёт, переход по ОГРН, невалидный ИНН, not-found, пустая
    выдача, медленный ответ loading→results, 503→retry→results, недавние);
  - **Axe: 27 проверок, 0 violations, 0 serious/critical** (9 состояний ×
    1440/768/375);
  - horizontal overflow — нет; h1=1; landmarks header/nav/main/footer;
    скрытых ссылок на подсказки/продукты нет.
- `openspec validate party-site-reorg-web --strict` — valid.

## Артефакты

- `audit.json`, `metrics.json`, `axe/*.json`, `screenshots/*.png`.
