# Design tokens — ApiHub web

Дата обновления: 2026-12-15 (B1, change `party-site-reorg-web`).
Источник: `assets/css/legacy.css` (`:root`) и `assets/css/main.css` (`@theme static`).
Публичные страницы, компоненты и layout используют только переменные — собственных
hex-значений в `pages/`, `components/` и `layouts/` нет.

> Предыдущая синяя палитра (`--brand #1D4ED8`) и янтарный CTA заменены по
> решению владельца (`party-site-reorg` design.md §3.4 п.1): нейтральная
> светлая тема, графитовый текст, один сдержанный акцент — глубокий сливовый
> `#5B3E8C` (не совпадает с бренд-цветами Rusprofile/Checko — синие,
> DataNewton — голубой/зелёный, DaData — красный). Янтарные токены
> `--accent-warm*` оставлены как алиасы единственного акцента.

## Палитра и контраст

| Токен | Значение | Фон | Контраст | Где применяется |
|---|---|---|---|---|
| `--bg` | `#FFFFFF` | — | — | фон страницы |
| `--bg-subtle` | `#F6F6F4` | — | — | вторичные секции, футер, панели |
| `--bg-muted` | `#ECECE8` | — | — | чипы, скелетоны, второстепенные плашки |
| `--line` | `#DEDED8` | — | декор | разделители, границы карточек |
| `--line-strong` | `#6E7176` | `#FFFFFF` | 4.90:1 | границы инпутов и контролов, фокус-контуры |
| `--text` | `#1C1F24` | `#FFFFFF` | 16.52:1 | заголовки, основной графитовый текст |
| `--text-soft` | `#3E434A` | `#FFFFFF` | 9.97:1 | body, описания |
| `--text-mute` | `#5D626B` | `#FFFFFF` / `#F6F6F4` | 6.13:1 / 5.67:1 | подписи, метаданные, даты |
| `--brand` | `#5B3E8C` | `#FFFFFF` | 8.36:1 | primary-кнопки, ссылки, фокус |
| `--brand-hover` | `#472F70` | `#FFFFFF` | 11.00:1 | hover/active акцента |
| `--brand-dark` | `#352355` | `#FFFFFF` | ≥10:1 | текст на светлом brand-фоне |
| `--on-brand` | `#FFFFFF` | `#5B3E8C` | 8.36:1 | текст на акценте |
| `--brand-soft` / `--brand-bg` | `#E7DFF1` / `#F5F1FA` | — | — | чипы, активные пункты, подложки |
| `--ok` / `--ok-bg` | `#146C43` / `#E9F5EE` | пара | 5.76:1 | успех, статус «действующая», низкий риск |
| `--warn` / `--warn-bg` | `#8A5300` / `#FBF2E3` | пара | 5.70:1 | предупреждения, средний риск, устаревшие данные |
| `--bad` / `--bad-bg` | `#B42318` / `#FCEEEC` | пара | 5.82:1 | ошибки, высокий риск, «источник недоступен» |
| `--risk-critical-fg` | `#7A1A12` | `#FCEEEC` | 9.36:1 | критический риск |

Тёмные панели кода/терминала (без градиентов):

| Токен | Значение | Контраст на `--code-bg` |
|---|---|---|
| `--code-bg` | `#15171C` | — |
| `--code-surface` | `#1E2128` | — |
| `--code-border` | `#2E323B` | — |
| `--code-text` | `#E6E7EA` | 14.50:1 |
| `--code-mute` | `#A7ACB5` | 7.86:1 |
| `--code-ok` | `#7AD9A9` | 10.52:1 |

Алиасы совместимости: `--text-2`, `--accent`, `--border`, `--surface-soft`,
`--surface-solid`, `--accent-warm*`, `--on-accent-warm` указывают на новую
палитру.

## Семантические токены

- Поверхности: `--surface`, `--surface-muted`, `--surface-raised`, `--overlay`,
  `--overlay-soft`.
- Статусы: `--ok*`, `--warn*`, `--bad*` (fg/bg/border).
- Риски: `--risk-{low,medium,high,critical,unknown}-{fg,bg}`.
- Провенанс: `--source-{fg,bg,border}`, `--source-stale-{fg,bg}`.
- Код: `--code-{bg,surface,border,text,mute,ok}`.
- Фокус: `--focus-ring`, `--focus-offset`.

## Типографика, отступы, радиусы, движение

- Шрифты: Plus Jakarta Sans (400/500/600/700/800), JetBrains Mono (400/500).
- Шкала: `--text-xs` 12px, `--text-sm` 14px, `--text-md` 16px, `--text-lg` 18px,
  `--text-xl` 22px, `--text-2xl` 28px, `--text-3xl` 36px, `--text-4xl` 48px;
  `--leading-tight/snug/base` 1.1/1.3/1.6; `--weight-regular…heavy`
  400/500/600/700/800; `--tracking-tight` −0.02em.
- Отступы: `--space-1…16` = 4, 8, 12, 16, 20, 24, 32, 40, 48, 64 px.
- Радиусы: `--radius-xs/sm/md/lg/xl/pill` = 4/6/8/12/16/999 px.
- Тени: `--shadow-xs…lg` — нейтральные, без цветного свечения.
- Движение: `--dur-fast` 120ms, `--dur-base` 180ms, `--dur-slow` 260ms,
  `--ease-out`, `--ease-in`. Глобальный `@media (prefers-reduced-motion: reduce)`
  отключает анимации и transition, `scroll-behavior` становится `auto`.

## Компоненты дизайн-системы

| Компонент | Назначение |
|---|---|
| `StatusBadge.vue` | статус/тон `ok / warn / bad / neutral / brand`, текст + точка |
| `RiskBadge.vue` | уровень риска `low / medium / high / critical / unknown` + балл |
| `SourceBadge.vue` | источник + дата/на дату, `available=false` → «источник недоступен» + причина, `stale` → «устаревшие данные» |
| `DateValue.vue` | дата/дата-время/год `ru-RU`, `<time datetime>`, пустое значение «—» |
| `AmountValue.vue` | суммы `ru-RU` с валютой/единицей, табличные цифры; `null` ≠ 0 |
| `EmptyState.vue` | пустое состояние с заголовком, описанием и действием |
| `ErrorState.vue` | ошибка с `role="alert"`, сообщением, подсказкой и «Повторить» |
| `LoadingSkeleton.vue` | скелетон `text / card / table`, `role="status"`, `aria-busy` |

Внутренняя витрина компонентов и токенов: `/design-system` (`noindex`, не в
публичной навигации).

## Правила

1. Обычный текст — только `--text`, `--text-soft`, `--text-mute`; контраст
   к фону ≥ 4.5:1.
2. Белый текст допустим только на `--brand`, `--brand-hover` и `--bad`.
3. Цвет не единственный носитель состояния: статусы, риски, ошибки и бейджи
   дублируются текстом/иконкой.
4. «Нет данных» ≠ 0: `AmountValue` с `null/undefined` показывает «Нет данных»,
   `DateValue` — «—»; `SourceBadge` различает `available=false` и `stale`.
5. Градиенты, декоративные иллюстрации и бренд-цвета конкурентов не
   используются.
6. Значения меняются только в `legacy.css` / `main.css`; hex в `pages/`,
   `components/`, `layouts/` запрещён (проверяется grep в B1 evidence).
