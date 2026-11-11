---
name: A11y Audit
description: Run axe-core WCAG checks against pages and report serious/critical accessibility violations before and after a redesign.
---

## When to use

Use on every redesigned page, especially forms, navigation, pricing tables and
interactive demo widgets.

## Workflow

1. Run the audit:

   ```bash
   node scripts/design/a11y.mjs http://localhost:3000/
   BROWSER=chrome node scripts/design/a11y.mjs http://localhost:3000/products/suggestions
   ```

2. Open `design/out/a11y/*.json`, review `violations`, `incomplete` and `nodes`.
3. For each serious/critical item, record: page, selector, impact, fix.
4. Re-run after fixes; target zero serious/critical on changed pages.
5. Check keyboard flow manually: tab order, focus visible, escape/enter on dialogs.

## Rules

- No color-only meaning; contrast is part of design tokens, not a post-fix.
- Touch targets should be at least 44x44 CSS px where practical.
- Do not hide labels/alt text for visual cleanliness.
