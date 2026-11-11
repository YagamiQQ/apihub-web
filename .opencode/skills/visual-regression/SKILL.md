---
name: Visual Regression
description: Capture before/after screenshots of pages and compare them pixel-by-pixel with Playwright and pixelmatch before shipping a redesign.
---

## When to use

Use before and after UI changes, during redesign, or when checking responsive
breakpoints and accidental layout shifts.

## Workflow

1. Capture the baseline:

   ```bash
   OUT=design/out/before WIDTHS=1440,1024,390 node scripts/design/screenshots.mjs http://localhost:3000/
   ```

2. Make the UI change.
3. Capture the candidate:

   ```bash
   OUT=design/out/after WIDTHS=1440,1024,390 node scripts/design/screenshots.mjs http://localhost:3000/
   ```

4. Compare each pair:

   ```bash
   THRESHOLD=0.02 node scripts/design/compare.mjs design/out/before/page-1440.png design/out/after/page-1440.png
   ```

5. Inspect the diff image and classify: intentional / layout bug / font shift / spacing.
6. Report the changed ratio and affected pages.

## Rules

- Use the same browser, viewport, DPR and data for both runs.
- Ignore known dynamic regions only by masking them in the script, not by raising the
  threshold silently.
- A redesign may change everything; compare page-by-page instead of one giant diff.
