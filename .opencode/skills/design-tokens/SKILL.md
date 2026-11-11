---
name: Design Tokens
description: Inventory current CSS variables, fonts, colors, radii and spacing on live pages; produce a token map for a redesign.
---

## When to use

Use before changing styles: understand the existing visual system, then propose a
consistent token set for colors, typography, spacing, radii, shadows and breakpoints.

## Workflow

1. Extract tokens from live pages:

   ```bash
   node scripts/design/tokens.mjs http://localhost:3000/
   node scripts/design/tokens.mjs http://localhost:3000/products/suggestions
   ```

2. Compare with competitor tokens captured by `design-research`.
3. Build a proposed map:
   - semantic colors (background, surface, text, muted, border, primary, success, danger);
   - type scale (display, h1–h4, body, caption, mono);
   - spacing scale (4/8/12/16/24/32/48/64);
   - radii and shadows.
4. Check every proposed token against WCAG contrast (see `a11y-audit`).
5. Record the token map in the design change/explore artifacts; do not hand-edit
   production CSS during token research.

## Rules

- Prefer semantic names over raw hex names.
- Keep existing tokens where they already work; add aliases instead of duplicating.
- No one-off colors in new components — extend the token map.
