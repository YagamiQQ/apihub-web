# Tasks — party-card-loading-skeleton

- [x] 1.1 Не блокировать клиентскую навигацию на `/party/[id]`: `lazy: true` у
  `useAsyncData` с сохранением SSR-ожидания.
- [x] 1.2 Добавить `PartyCardSkeleton.vue` (hero, вкладки, плитки, секции,
  shimmer/pulse, aria, reduced-motion) и подключить в loading-состоянии.
- [x] 1.3 Сборка/деплой web, Playwright-проверка: клик по подсказке сразу
  открывает URL карточки и показывает skeleton, затем данные; `openspec validate`,
  evidence, коммит и архив.

## Evidence

- `pages/party/[id].vue`: `useAsyncData(..., { lazy: true })` — клиентская
  навигация не блокируется, SSR по-прежнему ждёт данные через `onServerPrefetch`.
- `components/PartyCardSkeleton.vue`: полноэкранный skeleton (hero/название/
  статус/мета, вкладки, плитки, две секции с графиком), shimmer-анимация,
  `role=status`/`aria-busy`, `prefers-reduced-motion: reduce` без анимации.
- Сборка `npm run build` — exit 0; `.output` задеплоен в контейнер `apihub-web`.
- Playwright (`http://localhost:3000/`, ввод «АСТАП» → клик по подсказке):
  URL сразу `/party/0408004361`; skeleton видим на 50–100 мс; карточка
  `ФИРМА "АСТАП"` отрисована через ~261 мс; JS-ошибок 0.
- SSR `GET /party/0408004361` — HTTP 200 (~0,18 с).
