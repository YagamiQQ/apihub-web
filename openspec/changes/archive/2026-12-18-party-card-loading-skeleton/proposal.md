# party-card-loading-skeleton — мгновенный переход и Skeleton Screen карточки

## Why

При выборе компании в автоподсказке на главной URL меняется, но страница
карточки `/party/[id]` не рендерится до завершения `await useAsyncData`:
пользователь продолжает видеть главную без индикации загрузки и думает, что
клик не сработал. Вместо текстовой заглушки нужен полноэкранный Skeleton Screen
структуры карточки (шапка, вкладки, плитки, секции), который показывается сразу
после перехода и заменяется данными по мере загрузки.

## What Changes

- `pages/party/[id].vue`: не блокировать клиентскую навигацию ожиданием
  `useAsyncData` (`lazy: true`), при этом SSR по-прежнему ждёт данные для SEO.
- Новый компонент `PartyCardSkeleton.vue`: анимированный skeleton-screen
  карточки (hero/название/статус/мета, вкладки, плитки, секции) с доступным
  `role=status`/`aria-busy` и `prefers-reduced-motion`.
- Заменить текущую loading-заглушку на Skeleton Screen; подсказка о медленном
  запросе остаётся.

## Capabilities

### Modified Capabilities
- `party-card`: переход к карточке из подсказок/поиска показывает Skeleton
  Screen сразу, без «зависания» предыдущей страницы.

## Impact

- `apihub-web`: `pages/party/[id].vue`, новый `components/PartyCardSkeleton.vue`.
