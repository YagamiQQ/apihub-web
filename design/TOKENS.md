# Design tokens — ApiHub web (тема в стиле Rusprofile)

Дата обновления: 2026-12-15. Change: `party-site-reorg-web-redesign`.
Источник истины: `assets/css/legacy.css` (`:root`) и `assets/css/main.css`
(`@font-face`, `@theme static`). Hex в `pages/`, `components/`, `layouts/`,
`utils/` запрещён.

## Палитра (светлый серый + белые карточки + синий акцент, референс Rusprofile)

| Токен | Значение | Назначение |
|---|---|---|
| `--bg` | `#EDF1F5` | светлый серый фон страниц отчёта |
| `--bg-page` | `#F9F9F9` | светлый фон главной (как у Rusprofile) |
| `--bg-tint` | `#E6EEFF` | голубая полоса hero/графа |
| `--bg-warm` | `#FFF6E5` | тёплая полоса тарифов |
| `--surface` | `#FFFFFF` | белые карточки/шапка |
| `--bg-subtle` | `#F5F8FB` | полосы/светлый футер |
| `--bg-muted` | `#DEE5EE` | чипы, скелетоны |
| `--line` / `--line-strong` | `#D5DDE8` / `#7B8A9E` | правила / границы контролов |
| `--text` / `--text-soft` / `--text-mute` | `#1F2937` / `#3D4A5C` / `#5F6C7E` | ink / body / мета (AA) |
| `--brand` / `--brand-hover` / `--brand-dark` | `#245FD8` / `#1C4FBF` / `#143B8F` | синий акцент |
| `--brand-soft` / `--brand-bg` | `#D7E4FF` / `#EAF1FF` | подложки акцента |
| `--brass` / `--brass-bright` | `#8A4B00` / `#F59E0B` | янтарный сигнал |
| `--brass-bg` / `--brass-border` | `#FFF3D9` / `#F0D08A` | средний риск |
| `--coral` / `--coral-bg` / `--coral-border` | `#C62F2F` / `#FDECEC` / `#F2B8B8` | высокий риск, акценты |
| `--teal` / `--teal-bg` / `--teal-border` | `#0E7C86` / `#E1F4F6` / `#A9DCE2` | данные/второй график |
| `--violet` / `--violet-bg` / `--violet-border` | `#6D4FD8` / `#EFEAFF` / `#D3C7FF` | пятый акцент |
| `--ok` / `--ok-bg` / `--ok-border` | `#08793A` / `#E3F7EA` / `#A9E3C0` | успех/низкий риск |
| `--warn` / `--warn-bg` / `--warn-border` | `#8A4B00` / `#FFF3D9` / `#F0D08A` | предупреждение |
| `--bad` / `--bad-bg` / `--bad-border` | `#C62F2F` / `#FDECEC` / `#F2B8B8` | ошибка/высокий риск |
| `--code-bg` / `--code-surface` / `--code-border` | `#101B33` / `#172649` / `#293C66` | code/тёмные панели |
| `--code-text` / `--code-mute` / `--code-ok` | `#EAF0FF` / `#A9B7D4` / `#7BE3A3` | текст на тёмном |

Контраст текстовых пар проверен WCAG 2.2 AA (≥4.5:1); цвет не является
единственным носителем состояния. Градиенты/blob'ы не используются.

## Типографика, радиусы, движение

- Шрифты (локально, `public/fonts/*.woff2`, cyrillic+latin):
  - Display/заголовки: **Lora** 600/700.
  - Данные/интерфейс: **IBM Plex Sans** 400/500/600.
  - Коды/ИНН/даты/метки: **IBM Plex Mono** 400/500.
- `@nuxtjs/google-fonts` отключён; внешних запросов шрифтов в рантайме нет.
- Шкала: `--text-xs 12`, `sm 14`, `md 16`, `lg 18`, `xl 22`, `2xl 28`,
  `3xl 36`, `4xl 48`, `5xl 64`; `tabular-nums` для сумм/счётчиков.
- Радиусы (как у Rusprofile, мягче): `4/6/8/10/12px` (`xs/sm/md/lg/xl`); карточки 10–12px, кнопки/инпуты 6px, теги-пилюли 999px; тени лёгкие `0 1px 3px rgba(16,24,40,.08)`.
- Движение: hero entrance, плавающий app-frame, рост столбцов графика,
  hover-подъём/сдвиг карточек, строк, кнопок и ссылок, подчёркивание меню,
  анимированный граф (`PartyRelationsGraph.vue`: поток рёбер, пульс и
  покачивание узлов, орбиты); при `prefers-reduced-motion: reduce`
  анимации отключаются.

## Сетка и отчёт (референс Rusprofile)

- Шапка 56px (`--header-h: 56px`), белая, логотип слева, меню/CTA с иконками справа.
- Главная: hero как у Rusprofile (деловые локальные изображения в
  `public/img/rusprofile-like/`, форма проверки, 6 line-иконок).
- Контейнер `1280px`, отчёт `1200px`: сверху карточка компании, ниже —
  горизонтальная sticky-навигация разделов (табы с подчёркиванием), затем
  сетка `main 1fr + sidebar 290px` (слева секции-карточки, справа «Источники
  и методология»).
- Карточки компактные: padding 14–18px, заголовки секций 17px sans,
  заголовок компании 22–30px sans, таблицы 12.5–13px, summary-строки
  компактные. Графики — 2 колонки, высота SVG до 185px.
- Лендинг: блоки-карточки на сером фоне (`#EDF1F5`), радиус 10–12px,
  секции компактнее; тарифы — отдельные белые карточки с gap 16px.

## Компоненты

`StatusBadge`, `RiskBadge`, `SourceBadge`, `DateValue`, `AmountValue`,
`EmptyState`, `ErrorState`, `LoadingSkeleton`, `Party*Section`,
`PartyRelationsGraph`, `PartyPaywallCard`, `PartyPager`,
`PartyReportHero`, `PartyReportNav`, `PartyReportSection`,
`PartyFinanceChart`.

Витрина — `/design-system` (noindex). Проверка редизайна —
`scripts/party-site-reorg-redesign-audit.mjs`.
