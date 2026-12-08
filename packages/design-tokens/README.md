# Design tokens

`tokens.css` holds the colour, type and radius tokens from `DESIGN_DOCUMENT.md` for light and dark themes,
mapped to Tailwind v4 classes (`bg-page`, `bg-surface`, `text-ink`, `text-muted`, `bg-accent`, `border-line`…).

Both `apps/storefront` and `apps/admin` import it right after Tailwind:

```css
@import "tailwindcss";
@import "../../../../packages/design-tokens/tokens.css";
```

Change a colour here and both apps follow. Switch themes with `data-theme="dark"` on `<html>`.
