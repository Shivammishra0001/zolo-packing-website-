# Zolo Packing — Storefront Design System

Extracted from the Eco Rewards page (the visual reference) and applied to the
whole customer-facing site. Tokens live in `src/index.css` (`@theme` +
`@utility`); components that compose them live in `src/components/UI.tsx`.
The admin/buyer portals keep their denser ERP system (`erp-*`) but share the
same colours, typography and radii.

## Colour — use intentionally

| Token | Hex | Use |
|---|---|---|
| `green-500` (brand) | #15803d | brand, eco messaging, success, **selected state**, nav active, links |
| `green-600/700/800` | #166534 / #0b4a2b / #0d3f26 | hover, dark green bands |
| `green-50/100/200` | #f5faf6 / #eef8f1 / #d3efdb | mint section backgrounds, image stages, selected chips |
| `primary-500` (orange) | #f97316 | orange accents (admin, legacy pages). The `btn-primary` fill is `zolo-orange-dark`, below |
| `navy-900/950` | #0f172a / #020817 | footer, dark bands, summary panels |
| `cream-50/100` | #fcfaf2 / #fff8e8 | supporting section backgrounds |
| `dark-900` | #0f172a | primary text |
| `dark-500` | #64748b | secondary text |
| `dark-200` | #e2e8f0 | borders |
| white | | product cards, forms, main content |

Never: gradients on text (`grad-text`), cyan/`accent-*`, `emerald-*`/`ink-*`/`brand-*` aliases, orange as a background for anything that is not a CTA.

## Typography (Inter body, Plus Jakarta Sans display)

| Class | Desktop | Mobile | Weight |
|---|---|---|---|
| `h1` | 48px | 32px | 800 |
| `h2` | 36px | 26px | 700 |
| `h3` | 22px | 20px | 700 |
| `lead` | 17px | 15px | 400, dark-600 |
| body | 15–16px | 14–15px | 400 |
| small | 12–13px | | 500 |
| `eyebrow` | 12px uppercase, tracking .18em, green | | 700 |

Line-height ≤ 1.6. Weight 800 only on the H1 / hero.

## Spacing & container

* Scale: 4 / 8 / 12 / 16 / 20 / 24 / 32 / 40 / 48 / 64 / 80.
* `.shell` = the ONE container: max 1440px (`--shell-max`), gutter 16px → 32px. Header, hero,
  grids, PDP, cart, quote, footer all align on it.
* `.section` = 40px / 48px vertical padding. `.section-sm` = 32px / 40px. No `py-16`/`py-20`/`py-24`.
* Card padding 16–24px. Small gaps 8–12, normal 16–24, section gaps 40–64.
* Heading → content: 16–24px. Hero: 40–64px max.

## Surfaces

* `.card` — white, 1px `dark-200` border, 12px radius, `shadow-card`. `.card-hover` adds a 3px lift + `shadow-card-hover` (200ms).
* `.card-flat` — same without shadow (grids, list rows).
* Dark panels: `bg-navy-900` / `bg-green-800`, `rounded-[12px]`.
* No `rounded-3xl`, no heavy shadows, no `glass`.

## Buttons (`btn` + variant; 44px / 8px radius / 15px bold; `btn-sm` 38px, `btn-lg` 48px)

| Variant | Use |
|---|---|
| `btn-primary` (orange) | the ONE conversion action on a screen |
| `btn-secondary` (white, green border/text) | secondary action next to a primary |
| `btn-green` | eco / positive confirmations |
| `btn-navy` | dark panels, "Buy now" beside "Add to cart" |
| `btn-outline` (neutral) | tertiary |
| `btn-ghost` | inline / toolbar |

Use `<Button>` / `<ButtonLink>` / `buttonClass()` from `components/UI.tsx`.

## Forms

`<Field label … error>` + `<Input>` / `<Select>` / `<Textarea>` (44px, 10px radius, green focus ring, error text under the field). Labels always visible; placeholders never replace labels.

## Chips, badges, breadcrumbs, empty & error states

`chip` / `chip-active` (green), `<Badge tone>`, `<Breadcrumb items>`, `<EmptyState icon title message action>`, `<ErrorState onRetry>`, `<ProductCardSkeleton>` / `<SkeletonGrid>`.

## Product card (`components/NewProductCard.tsx`)

Fixed 4:3 image stage on **white** with a hairline bottom border (object-contain, never cropped) → spec tag + MOQ → 2-line name (reserved height) → sizes/colours lines (reserved height, only when present) → price row → CTA row pinned to the bottom. Grid: `.grid-cards` (2 → 4 columns).

**Image stages are white, not mint.** Much of the catalog photography is shot on an opaque white studio ground; on a tinted stage that ground reads as a grey rectangle floating behind the product, and cards disagree with each other depending on how each image happened to be shot. White + a hairline gives one image language across every grid. The same rule applies to category cards and the circular category nav.

## Storefront palette (`zolo-*` tokens in `src/index.css`)

Used by the storefront header, footer and homepage. Orange is an accent, not a fill for large areas.

| Token | Hex | Use |
|---|---|---|
| `zolo-orange` | #FF7900 | active-nav underline, icons and highlights on navy (6:1 on `zolo-navy`) |
| `zolo-orange-dark` | #C44F00 | `btn-primary` fill (white text 4.7:1), orange text/links on white |
| `zolo-orange-darker` | #A34200 | `btn-primary` hover |
| `zolo-soft` | #FFF3E8 | soft orange panels (hero slide 1, Marketplace band, icon tiles) |
| `zolo-navy` / `zolo-footer` | #18232D / #15222D | top bar, 3D band / footer |
| `zolo-bg` / `zolo-surface` | #FAFAFA / #F4F4F5 | page background / neutral panels |
| `zolo-ink` / `zolo-ink-2` / `zolo-muted` | #18181B / #52525B / #71717A | text, secondary text, muted text |
| `zolo-border` | #E4E4E7 | 1px borders |
| `zolo-green` | #3D7045 | sustainability ticks only |

Homepage shape: cards 8px radius (`rounded-lg`), buttons 6px (`rounded-md`), section headings 22–26px (`SectionHeader size="compact"`), sections 24–32px apart.

## Homepage (`pages/Home.tsx` + `components/home/*`)

Fixed sequence: Shop by Category → hero carousel → (admin campaign blocks, render nothing unless live) → Our Services → Trending Products → Shop Products 3×3 → Z4 Marketplace → Design Your Packaging in 3D. Header and footer live in `App.tsx`.

* `home-content.ts` — every label, link and image on the page. Images are AVIF + JPEG copies in `src/assets/home` (originals in `/images`).
* `home-selection.ts` (tested) — `pickTrending()` = admin Featured, then New Arrival picks, in admin order, capped at 15; `categoryLink()` resolves a tile to a live category with products, else a subcategory, else a search. Never a random or empty selection.
* `CategoryStrip` — 8 image + name tiles; one row from 1024px, horizontal scroller below.
* `HeroCarousel` — 3 slides in one grid cell (no layout shift), crossfade; stops on hover/focus/manual use/hidden tab, never runs under reduced motion; visible pause, prev/next and 3 indicators. The page H1 is visually hidden (slides use H2).
* `ServicesRow`, `ShopProductsGrid` — link to the page that delivers each item (`/adsens`, `/products`, `/rfq`, Marketplace apply form).
* `TrendingProducts` — reuses `ProductCard`; fixed card widths (200px phone / 264px) because ProductCard only fits Add + Buy Now from ~260px.
* `PromoBanners` — `MarketplaceBanner` (licensed photo, captioned as not a seller) and `DesignBanner`. **No 3D designer exists yet**: the band says "3D preview coming soon" and its CTA is the custom quote (`/rfq`).

### Data honesty rules (do not "fix" these by inventing data)

There is **no rating, review, sales-rank or compare-at price data** in the catalog (`lib/products.ts`). So the homepage has **no star ratings, no review counts, no "Bestseller" claims, no strike-through pricing, and no testimonials**, and the product rail is labelled "Featured", not "Best selling". There is **no newsletter endpoint or subscriber storage**, so there is no subscribe form — an input that silently discards an email is worse than none. Only link to routes that exist: `/about`, `/careers`, `/shipping`, `/returns`, `/custom-packaging`, `/services`, `/privacy` and `/terms` do **not** exist and there is no catch-all 404. There are no social profiles, so the footer links none.

## Motion

Framer Motion, fast and subtle: cards 200ms lift, buttons 150ms, dropdowns 150ms, modals 200–250ms, sections fade 10px/350ms. No bouncing, parallax or slow reveals.
