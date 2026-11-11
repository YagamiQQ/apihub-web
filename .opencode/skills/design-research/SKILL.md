---
name: Design Research
description: Research competitor and own-site design with Playwright — screenshots, DOM, computed styles, typography, spacing and color tokens.
---

## When to use

Use when comparing this site with DaData, Data Newton or another reference before a
redesign, or when auditing the current visual language.

## Workflow

1. Confirm the page list and viewports with the user.
2. Capture reference screenshots:

   ```bash
   node scripts/design/screenshots.mjs https://dadata.ru/suggestions/ https://datanewton.ru
   BROWSER=chrome WIDTHS=1440,1024,390 node scripts/design/screenshots.mjs <url>
   ```

3. Extract design tokens:

   ```bash
   node scripts/design/tokens.mjs https://dadata.ru/suggestions/
   ```

4. Inspect DOM structure and computed styles for key blocks:
   header, hero, input/form, result card, pricing, docs, CTA, footer.
5. Produce a comparison table: layout, typography, colors, density, CTA placement,
   mobile behavior, trust signals.
6. Save findings under `design/out/` and summarize decisions in OpenSpec explore,
   not in production code.

## Rules

- Do not copy competitor branding, copy, illustrations or code.
- Separate observed facts from design proposals.
- No site changes during research.
- Respect robots/ToS; use a normal browser session, no scraping at scale.
