# Design tokens — ApiHub web (redesign «реестровое досье»)

Дата обновления: 2026-12-15. Change:
`party-site-reorg-web-redesign` (база — принятые B1–B4 `8a18cc0`).
Источник истины: `assets/css/legacy.css` (`:root`) и `assets/css/main.css`
(`@font-face`, `@theme static`). Hex в `pages/`, `components/`, `layouts/`,
`utils/` запрещён (используются только CSS-переменные).

## Палитра (яркая, прохладная, без plum/синего SaaS)

| Токен | Значение | Назначение |
|---|---|---|
| `--bg` | `#F5F7F3` | фон страницы |
| `--bg-tint` | `#E9F4EC` | мятная полоса hero/графа |
| `--bg-warm` | `#FBF4E4` | тёплая полоса тарифов/корпоративного блока |
| `--surface` | `#FFFFFF` | поверхность досье/листа |
| `--bg-subtle` | `#EAF3ED` | вторичные полосы |
| `--bg-muted` | `#DCE8E1` | чипы, скелетоны |
| `--line` / `--line-strong` | `#C9DBD0` / `#637B6E` | правила / границы контролов |
| `--text` / `--text-soft` / `--text-mute` | `#12201B` / `#33433C` / `#55655D` | ink / body / мета (AA) |
| `--brand` / `--brand-hover` / `--brand-dark` | `#1B6B4F` / `#15543D` / `#0F3E2D` | лесной акцент |
| `--brand-soft` / `--brand-bg` | `#CBE5D6` / `#E4F3EA` | подложки акцента |
| `--brass` / `--brass-bright` | `#8F5508` / `#D99A2B` | латунный сигнал внимания |
| `--brass-bg` / `--brass-border` | `#FBF0D2` / `#E8C98B` | подложка среднего риска |
| `--coral` / `--coral-bg` / `--coral-border` | `#B23F22` / `#FBE3DB` / `#F0B9A7` | высокий риск, акценты |
| `--teal` / `--teal-bg` / `--teal-border` | `#1C6B76` / `#DFF1F3` / `#B3DDE2` | данные/второй график |
| `--sun` | `#F2C14E` | тёплый маркер |
| `--ok` / `--ok-bg` / `--ok-border` | `#18794E` / `#DDF4E8` / `#A8DDBF` | успех/низкий риск |
| `--warn` / `--warn-bg` / `--warn-border` | `#8A5300` / `#FBF0D2` / `#E8C98B` | предупреждение |
| `--bad` / `--bad-bg` / `--bad-border` | `#B3261E` / `#FCE5E1` / `#F0B9A7` | ошибка/высокий риск |
| `--code-bg` / `--code-surface` / `--code-border` | `#0E2A20` / `#143A2C` / `#2C5443` | тёмный футер/панели |
| `--code-text` / `--code-mute` / `--code-ok` | `#EAF5EE` / `#A9C7B7` / `#8CE3B6` | текст на тёмном |

Контраст текстовых пар проверен WCAG 2.2 AA (≥4.5:1); цвет не является
единственным носителем состояния. Градиенты/blob'ы не используются —
только плоские цветовые поля и цветные правила/акценты.

## Типографика, радиусы, движение

- Шрифты (локально, `public/fonts/*.woff2`, cyrillic+latin):
  - Display/заголовки: **Lora** 600/700.
  - Данные/интерфейс: **IBM Plex Sans** 400/500/600.
  - Коды/ИНН/даты/метки: **IBM Plex Mono** 400/500.
- `@nuxtjs/google-fonts` отключён; внешних запросов шрифтов в рантайме нет.
- Шкала: `--text-xs 12`, `sm 14`, `md 16`, `lg 18`, `xl 22`, `2xl 28`,
  `3xl 36`, `4xl 48`, `5xl 64`; `tabular-nums` для сумм/счётчиков.
- Радиусы: `2/3/4/5/6px` (`xs/sm/md/lg/xl`), `pill` только для точек.
- Движение: hero entrance, hover-подъём 1–2px, анимированный граф связей
  (`PartyRelationsGraph.vue`: рёбра/пульс узлов/орбиты); при
  `prefers-reduced-motion: reduce` анимации отключаются.

## Компоненты

`StatusBadge`, `RiskBadge`, `SourceBadge`, `DateValue`, `AmountValue`,
`EmptyState`, `ErrorState`, `LoadingSkeleton`, `Party*Section`,
`PartyRelationsGraph`, `PartyPaywallCard`, `PartyPager`,
`PartyReportHero`, `PartyReportNav`, `PartyReportSection`,
`PartyFinanceChart`.

Витрина — `/design-system` (noindex). Проверка редизайна —
`scripts/party-site-reorg-redesign-audit.mjs`.
