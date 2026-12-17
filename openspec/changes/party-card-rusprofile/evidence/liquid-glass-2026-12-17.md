# Evidence: party-card-rusprofile — задача 3.4 (иконки под поиском + liquid glass)

Дата: 2026-12-17
Ветка: `party-card-rusprofile-home4`
Change: `openspec/changes/party-card-rusprofile`

## Что сделано

### 1. Ряд иконок с подписями под поиском (`pages/index.vue`)
- `.ls-features` преобразован из статичного списка в сетку из 6 ссылок
  `.ls-feature` (`FEATURES`): «Оценка рисков», «Реквизиты ЕГРЮЛ»,
  «Финансы и налоги», «Суды и ФССП», «Госзакупки и РНП», «Связи и граф».
- Каждая ссылка ведёт на соответствующий раздел примера отчёта
  `/party/7017097811?tab=…` (`reliability`, `requisites`, `finance`,
  `arbitration`, `procurement`, `relations`); иконки — lucide через `UIcon`.
- У каждого пункта свой акцентный цвет в рамках палитры (зелёный `#08793A`,
  синий `#245FD8`, латунный `#8A4B00`, красный `#C62F2F`, бирюзовый
  `#0B6770`, тёмно-синий `#143B8F`; violet не используется).
- Плавные переходы 280–300 ms: цвет текста/иконки, фон/граница плитки,
  подъём на 2px, лёгкое увеличение иконки (1.04) и мягкий specular-блик;
  `:focus-visible` — кольцо 2px в акцентном цвете пункта, `:active` —
  возврат подъёма. При `prefers-reduced-motion: reduce` переходы,
  анимации и transform отключены.
- Адаптив: 1440/1024 — 6 колонок, ≤960 — 3, ≤640/390 — 2 колонки; ссылки
  не выходят за экран (проверено `scrollWidth === innerWidth`), высота
  плиток ≥88px на мобильном.

### 2. Liquid glass
- Общий приём: полупрозрачный белый градиент + `backdrop-filter:
  blur(...) saturate(...)` (с `-webkit-` префиксом), тонкая specular-граница
  (`inset 0 1px 0 rgba(255,255,255,…)`), мягкая внешняя тень, радиальный
  блик-псевдоэлемент; под стеклом — очень мягкие радиальные пятна
  palette-цветов (синий/бирюзовый/латунный, без violet), дающие
  видимую рефракцию без перегрузки.
- Главная (`pages/index.vue`):
  - `.ls-row` (поисковая строка) — стекло `blur(20px) saturate(155%)`,
    specular-блик `::after` с медленным ambient-переливанием 14s
    (только при `no-preference`), усиление границы/тени на `:focus-within`;
  - `.ls-input` на ≤640 — самостоятельное стекло `blur(16px) saturate(145%)`
    с обычной рамкой, чтобы не терять поле при вертикальной раскладке;
  - `.ls-suggest` — почти непрозрачное стекло для читаемости подсказок;
  - `.ls-feature` — стеклянные плитки с hover-переливанием;
  - `.ls-idle__card` — стеклянные карточки «Что показывает проверка»
    (`blur(16px)`), hover-блик и подъём 2px;
  - `.ls-official__agency` — стеклянные плитки ведомств (`blur(12px)`),
    hover: брендовая подсветка, подъём 2px, масштаб иконки.
- Карточка компании:
  - `components/PartyReportHero.vue` — `.pr-hero` стекло `blur(18px)
    saturate(145%)`, specular-блик, полупрозрачные `.pr-hero__meta` и
    `.pr-verdict` для читаемости поверх стекла;
  - `components/PartyTabs.vue` — `.ptab` (sticky-вкладки) стекло
    `blur(16px) saturate(150%)`, всплывающий popover остаётся плотным;
  - `pages/party/[id].vue` — мягкий радиальный фон `.rp` под стеклом
    (синий/бирюзовый, низкая непрозрачность).
- Fallback: `@supports not (backdrop-filter: blur(1px))` возвращает
  плотные поверхности `var(--surface)` (и `var(--brand-bg)` на hover
  ведомств) для `.ls-row`, `.ls-input`, `.ls-suggest`, `.ls-feature`,
  `.ls-idle__card`, `.ls-official__agency`, `.pr-hero`, `.ptab`.
- `prefers-reduced-motion: reduce`: отключены ambient-анимация
  `.ls-row::after`, hover-transform/переходы новых элементов; статичный
  блик остаётся, контент читаем.
- JS/WebGL не добавлялись — только CSS/SVG-иконки.

## Проверки

- `npm run build` — успешно (`Build complete!`, `.output`).
- Локальный mock (`scripts/party-mock.mjs`, :4110) + `.output/server/index.mjs`
  (:3113, `NUXT_GATEWAY_BASE`/`NUXT_PUBLIC_API_BASE` на mock).
- Playwright (Chromium) + axe-core (WCAG 2.0/2.1/2.2 A+AA) на `/` и
  `/party/7017097811` при 1440, 1024, 390:
  - 0 нарушений axe, 0 ошибок консоли, `scrollWidth === innerWidth`
    на всех ширинах;
  - 6 ссылок `.ls-feature`, `href` ведут на нужные вкладки примера отчёта;
  - hover первого пункта: цвет текста/иконки `#3D4A5C` → `#08793A`,
    граница → `#A9E3C0`, `transform: translateY(-2px)`, `::before`
    opacity 0→1, transition duration 0.3s;
  - `backdrop-filter` фактически применён: `.ls-row` blur(20px)
    saturate(1.55), `.ls-feature` blur(14px), `.ls-idle__card` blur(16px),
    `.ls-official__agency` blur(12px), `.pr-hero` blur(18px),
    `.ptab` blur(16px);
  - `:focus-visible` ссылки: outline 2px `#08793A`, offset 2px;
  - reduced-motion: анимация `.ls-row::after` и hero-декора `none`,
    transition ~0, hover-transform `none`;
  - контраст акцентных цветов на tint-фонах: 4.78–8.79:1 (≥4.5:1),
    базовый текст/подписи — 5.34:1+.
- Скриншоты (полные страницы и hero/секции, hover, reduced-motion)
  сохранены в
  `/private/var/folders/ns/vcrk9vmj26vg2mdh93cjcj3r0000gn/T/opencode/shots-home4/`
  (`home-{1440,1024,390}-{full,hero}.png`, `home-1440-{search,features,
  feature-hover,idle,reduced}.png`, `card-{1440,1024,390}-{full,top}.png`,
  `card-1440-{hero,tabs}.png`); визуально проверено: сетка не сломана,
  hero-графика и подсказки на месте, перегруза/обрезаний/overflow нет.

## Риски

- `backdrop-filter` на нескольких поверхностях (6 плиток + 4 карточки +
  12 плиток ведомств) может быть заметен на слабых устройствах; blur
  умеренный (12–20px), fallback на плотный фон предусмотрен. При
  необходимости можно снизить blur у `.ls-official__agency` или
  отключить стекло для ведомств на мобильных.
- Ссылки `.ls-feature` ведут на пример отчёта с query `?tab=…`; если
  изменится ID демо-компании или список вкладок, нужно обновить
  `FEATURES` в `pages/index.vue`.
