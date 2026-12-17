# Zolo Marketplace

Audit, architecture, design handoff, critique and asset record for `/marketplace`
and the pages around it. Replaces `docs/STARTUP-HAND.md`: "Startup Hand" was
renamed **Marketplace**, and "Eco Rewards" was renamed **Zolo Rewards**, in the
same change.

---

## 0. Audit

| Brief asks for | What exists | Decision |
|---|---|---|
| Visual reference | `/zolo-rewards` (was `/eco-rewards`), `src/pages/EcoRewards.tsx` | Marketplace reuses its grid, type scale, card shapes, five-step row, dark-green strip and closing band. No new tokens. |
| Branding / Promotion | AdSens by Zolo (`/adsens`): SEO, PPC, social, content, email, analytics, branding, web | Linked. Product photography is not an AdSens service, so it is marked "on request". |
| Packaging | Catalogue `/products`, quotes `/rfq` | Linked. |
| Export | Nothing operational | Card marked **Guidance only**; the CTA opens an application with `support=export`. No approval or buyers are promised. |
| Micro-business directory | `SupplierProfile` is the packaging-supplier entity (GST, PAN, machinery), not a micro-business | New consent-gated `MarketplaceBusiness` + `MarketplaceProduct`. |
| Live impact figures | Nothing | New `GET /marketplace/stats`, counted from real rows. Empty state when every count is zero. |
| Resources grid, admin-managed | CMS blocks (`CmsBlock`) and the existing CMS editor | Key convention (§6). No new admin screen. |
| Crowdfunding | Not implemented, and no legal/payment approval | Interest registration only (application with the funding support option) plus a visible "not live" notice. |
| Women Entrepreneur Program | Nothing | Self-declared `womenLed` flag on the application; `?women=1` pre-ticks it. No government affiliation, no promised money. |
| "Start Selling" | `/seller/login?tab=register` is the **packaging-supplier** portal | Not used for micro-businesses. "Start Selling" and "Join Marketplace" open the Marketplace application. |

**Found on the reference page (not changed — flagged):** `EcoRewards.tsx` hard-codes
impact figures (10K+ participants, 50K+ packs, 120T CO₂, 1M+ points and the
"1M+ Packs Recycled Together" card). They are not read from data. Under the
project's no-fabricated-data rule they should be removed or wired to real
counts. This change did not copy them onto the Marketplace page.

## 1. Naming

| Old | New | Where |
|---|---|---|
| Startup Hand / Z4 Startup Hand | Zolo Marketplace / Marketplace | Nav, footer, mobile menu, page titles, meta, breadcrumbs, apply page, notifications |
| Eco Rewards | Zolo Rewards | Nav, footer, footer CTA, home promo panel, page title/meta, admin settings tab and section, buyer wallet panel, server messages |
| Eco Rewards Membership | Zolo Rewards Membership | Reward page eyebrow |
| Your Eco Wallet | Your Zolo Wallet | Reward page wallet card |
| Explore Eco Rewards | Explore Zolo Rewards | Reward hero, home promo |
| `/startup-hand[/apply]` | `/marketplace[/apply]` | Redirects keep `?query` and `#hash` |
| `/helping-hand` | `/marketplace#helping-hand` | Redirect |
| `/helping-hand/apply` | `/marketplace/apply` (legacy journeys mapped) | Redirect |
| `/eco-rewards`, `/sustainability` | `/zolo-rewards` | Redirects keep query and hash |

**Kept on purpose (renaming would break contracts or history):**
- API paths `/api/v1/startup-hand/*`.
- Table, enum and service names (`EntrepreneurApplication`, `StartupHand*`, `startup-hand.mjs`, `eco-credits.mjs`).
- Audit event names and the `Z4-` / `Z4P-` reference numbers already issued.
- **Eco Credits** (the currency) and the tier names Eco Silver, Gold and Platinum. The brief renamed the *programme*, not its currency.
- Coupons already issued keep their snapshotted names ("Eco Reward — ₹…"). New ones are named "Zolo Rewards — ₹…".

## 2. Architecture

### Frontend
```
src/pages/Marketplace.tsx                 ten sections, title + meta
src/pages/MarketplaceApply.tsx            two-step application + tracking (renamed from StartupHandApply)
src/pages/MarketplaceBusiness.tsx         public storefront /marketplace/business/:slug
src/pages/MarketplacePartner.tsx          partner / sponsor enquiry /marketplace/partner
src/components/marketplace/
  content.ts        all copy, links and availability flags
  shared.tsx        BTN, Eyebrow, SectionHead, Cover, Picture, Availability, Reveal, priceFromMinor
  photos.ts         self-hosted photo registry
  Hero, ServiceCards, Solutions, ImpactBanner, HowItWorks, BusinessDiscovery,
  BusinessCard, WomenEntrepreneurs, HelpingHand, Resources, FinalCta, PartnerForm
src/admin/pages/MarketplaceListings.tsx   /admin/marketplace (sidebar: Marketplace)
src/lib/api/marketplace.ts                applicationsApi, directoryApi, adminListingsApi
```

### Backend
```
server/src/services/marketplace-listings.mjs   directory, stats, admin listing lifecycle
server/src/routes/marketplace-listings.mjs     public + admin routers
server/src/services/startup-hand.mjs           + womenLed, listingConsent, setListingConsent()
server/prisma/migrations/20261215100000_marketplace/   additive only (0 DROP)
server/test/marketplace-listings.test.mjs      5 tests
```

| Method | Path (`/api/v1`) | Auth | Purpose |
|---|---|---|---|
| GET | `/marketplace/businesses` | public | Published listings; `q`, `category`, `state`, `verified`, `womenLed`, `page` (12 per page); category/state facets |
| GET | `/marketplace/businesses/:slug` | public | One published listing + active products; anything else is 404 |
| GET | `/marketplace/stats` | public | Published businesses, women-led, active products, applications in support |
| POST | `/startup-hand/applications/:id/listing-consent` | buyer, owner only | Give/withdraw consent; withdrawing hides a published listing |
| GET/POST | `/admin/marketplace/businesses` | admin | List + eligible applications / create from an application |
| PATCH | `/admin/marketplace/businesses/:id` | admin | Edit public details |
| POST | `/admin/marketplace/businesses/:id/verify` · `/status` | admin | Verified badge · DRAFT / PUBLISHED / HIDDEN |
| POST | `/admin/marketplace/businesses/:id/products` | admin | Add product: JPEG/PNG/WebP, ≤10 MB, magic-byte check, ≤24 per business |
| PATCH/DELETE | `/admin/marketplace/products/:id` | admin | Edit, activate/deactivate, delete (removes the file) |

### Rules the server enforces
- A listing can only be created from an application whose owner gave listing consent and that is not rejected or withdrawn.
- Publishing needs consent still in place **and** at least one active product.
- The public shape has no owner name, phone, email, PIN code, application id or storage key (asserted by a test).
- Every admin action writes an audit event `marketplace.*`.

## 3. Handoff spec: Zolo Marketplace (`/marketplace`)

### Overview
Small businesses, home-based makers and women entrepreneurs land here to learn
what Zolo offers, join, or find a business to buy from. Primary action: **Join
Marketplace** (orange, the only orange fill per viewport). Secondary actions:
Explore Businesses and section CTAs.

### Layout
`.shell` (max 1320 px, `--shell-pad: clamp(1rem, 2.5vw, 2rem)`). Sections use
`py-9 lg:py-10`, the Rewards rhythm. Hero: `lg:grid-cols-[46%_54%]`, min-height
400/420, photo bleeds to the right edge.

### Design tokens used
| Token | Value | Usage |
|---|---|---|
| `green-500` | brand green | Eyebrows, hero line 2, icons |
| `green-700` / `green-800` | deep green | Hero overlay card / impact strip |
| `#0b3d24` | Rewards closing band | Final CTA |
| `primary-500` (orange) | conversion | `btn-primary` only |
| `primary-700` | dark orange | Orange outline text (contrast) |
| `#f7fbf8` (`MINT`) | Rewards hero tint | Hero, Helping Hand |
| `cream-50` | warm tint | Discover band |
| `rounded-[18px]` / `rounded-[14px]` | Rewards card radii | Large / small cards |
| `font-display` 40→54 px / 28→31 px | Rewards scale | H1 / section H2 |

### Components
| Component | Notes |
|---|---|
| `SectionHead` | Eyebrow + H2 + body; `align`, `tone="dark"` |
| `ServiceCards` | 3 cards, photo left 42% from `sm`, buttons pinned with `mt-auto` (equal heights) |
| `Solutions` | 4 cards with `Availability` (live / partial / planned) above the CTA |
| `ImpactBanner` | Live stats; skeleton, error, and an all-zero empty state |
| `HowItWorks` | 5 steps: vertical with connector < sm, 2 cols sm, 5 + chevrons lg |
| `BusinessDiscovery` | Debounced search (350 ms), category chips with counts, location select, verified/women-led checkboxes, `aria-live` count, load more |
| `BusinessCard` | Badges, View Store, Explore Products (`#products`) |
| `Resources` | CMS-driven, six defaults marked "Guide in preparation" |

### States and interactions
| Element | State | Behaviour |
|---|---|---|
| Discover | loading | Card skeletons |
| Discover | error | Message + Retry |
| Discover | empty directory | "No businesses are listed yet" + Join CTA |
| Discover | no match | "No businesses match" + Clear filters |
| Impact strip | all zero | "We are onboarding our first businesses" (no zeros shown as stats) |
| Storefront | unknown or unpublished slug | "This business is not listed." + Browse |
| Apply tracking | consent toggle | Allow listing / Stop listing; a published listing is hidden immediately on withdrawal |
| Admin Publish | no consent or no active product | Disabled with a reason in the title and inline notice |

### Responsive behaviour
| Width | Changes |
|---|---|
| ≥1280 | Full header nav (six links); hero two columns |
| 1024–1279 | Header links move into the drawer (existing behaviour); page grids unchanged |
| 768–1023 | Hero stacks; cards 2-up; How it works 2 columns |
| <768 | Single column; How it works vertical with a connector line; filters wrap |

### Edge cases
- Business with no cover image: green tint with a store icon.
- Price null: "Price on enquiry". Prices show paise exactly (₹349.50).
- Long names wrap (no truncation); descriptions are capped at 600 chars by the server.
- Resource CMS link accepted only as `/path` or `https://…`.

### Animation / motion
| Element | Trigger | Animation | Duration |
|---|---|---|---|
| Section heads and cards | Enter viewport once | Opacity + 10 px rise | 0.35 s, ease-out [0.16,1,0.3,1] |
| Hero overlay arrow | Hover | translate-x 2 px | 160 ms |

With reduced motion everything renders in its final state. Verified: 0 hidden text and 0 running animations.

### Accessibility notes
- One H1; H2 per section; H3 per card. No levels are skipped.
- Filter checkboxes are real `<input>`s with labels. Chips are buttons with `aria-pressed`. The result count is `aria-live`.
- Decorative icons have `aria-hidden`. Photos have descriptive alt text, and captions say they are licensed photos, not sellers.
- Touch targets ≥ 44 px on mobile.

## 4. Design critique (375 / 768 / 1024 / 1280 / 1440 + reduced motion)

### High Global — orange button text contrast 2.8:1
PROBLEM: White on `primary-500` (Join Marketplace, Start Selling, and Start Recycling on Rewards) is 2.8:1 at 15 px bold.
WHY IT MATTERS: It fails WCAG AA for normal text on the page's most important button.
FIX: Darken the `btn-primary` fill to `primary-600` (or larger text). This is a global design-system token, so the change must be made site-wide.
STATUS: deferred. It changes every page, and the brief says not to modify unrelated modules.

### High Solutions — internal codename in public copy
PROBLEM: The subtitle read "The Z4 business growth solutions."
WHY IT MATTERS: It is meaningless to visitors and leaks an internal name.
FIX: "Four ways Zolo helps a small business grow. Each card says honestly whether the service is available today."
STATUS: fixed.

### High Storefront — prices rounded to whole rupees
PROBLEM: ₹349.50 displayed as ₹350; the admin `inrMinor` helper rounds.
WHY IT MATTERS: It misstates a seller's price.
FIX: `priceFromMinor()` shows paise when they are non-zero.
STATUS: fixed, verified in the browser.

### High Service cards — false capability claim
PROBLEM: The "Access order management tools" bullet.
WHY IT MATTERS: There is no Marketplace ordering.
FIX: "Receive customer enquiries." How it works step 04 drops "or orders".
STATUS: fixed.

### Medium Impact strip — zeros dressed as achievements
PROBLEM: A new directory would show "0 businesses, 0 products".
WHY IT MATTERS: It reads as failure, and a padded figure would be fabrication.
FIX: An all-zero state shows an onboarding sentence + Join CTA; definitions are printed under the figures.
STATUS: fixed.

### Medium Hero / Women — stock people could read as sellers
PROBLEM: Pexels photos of real people next to "Discover businesses".
WHY IT MATTERS: It implies they are Marketplace members.
FIX: Visible captions say "Licensed photograph — not a Zolo Marketplace seller."
STATUS: fixed. Caption contrast was raised: black/65 plate, dark-600 text.

### Medium Low-contrast fine print
PROBLEM: Card notes ("Funding is never guaranteed…") were 4.38:1 in `dark-500` on tinted cards. Orange outline text was 3.56:1, and the orange eyebrow on dark green was 4.39:1.
WHY IT MATTERS: The disclaimers are the most important small text on the page.
FIX: `dark-600`, `primary-700`, `primary-400`.
STATUS: fixed.

### Medium Discover — one result sits alone in a wide grid
PROBLEM: With 1–2 businesses the 4-column grid leaves most of the band empty at 1440.
WHY IT MATTERS: The directory looks sparse.
FIX: Acceptable at launch. Revisit with a 3-column grid once there are 6+ listings.
STATUS: deferred (depends on real data).

### Medium Rewards page — hard-coded statistics
PROBLEM: 10K+ / 50K+ / 120T / 1M+ on `/zolo-rewards` are literals.
WHY IT MATTERS: These are fabricated figures on a public page.
FIX: Wire them to the recycling ledger or remove them.
STATUS: deferred. This is the reference page, outside this brief's scope, and is flagged to the owner.

### Low Page length (10 sections)
PROBLEM: About 6,500 px at 1440 and about 11,300 px at 375.
WHY IT MATTERS: The page is long to scroll on a phone.
FIX: Every section was required by the brief. Hero CTAs jump to `#discover` and `#helping-hand`, and section spacing is compact (`py-9`).
STATUS: accepted.

### Low Header — two renamed labels
PROBLEM: The new labels could overflow at 1280.
WHY IT MATTERS: The header layout could break on common laptop widths.
FIX: Measured at 1024–1536: 0 px overflow, all links 36 px tall, no wrapping.
STATUS: verified.

### Low Admin — no review UI for applications
PROBLEM: Admins can create listings, but moving an application through its statuses is API-only.
WHY IT MATTERS: Coordinators need a screen.
FIX: Phase-2 admin queue.
STATUS: deferred (pre-existing).

## 5. Asset licensing record

Self-hosted in `src/assets/marketplace/` (AVIF 720/1440 + JPEG 800), used
under the **Pexels License** (free commercial use, no attribution required, no
endorsement implied). No AI-generated people.

| Key | Source | Used in |
|---|---|---|
| hero-terracotta-seller | https://www.pexels.com/photo/18977427/ | Hero |
| craft-market-seller | https://www.pexels.com/photo/22820069/ | Service card: Sell on Zolo |
| candle-maker | https://www.pexels.com/photo/6755802/ | Service card: Grow your business |
| loom-artisan | https://www.pexels.com/photo/28382914/ | Service card: Helping Hand |
| home-tailor | https://www.pexels.com/photo/3869086/ | Women Entrepreneurs |
| workshop-group | https://www.pexels.com/photo/11666259/ | Women Entrepreneurs, final band (40% opacity) |

Five photos from the previous layout (grocer, block printer, product shoot,
cartons, Zolo kraft mailer) are no longer used and were removed from the bundle.

## 6. Business resources: CMS convention

Admin → CMS, one block per resource:

| Field | Meaning |
|---|---|
| key | `marketplace-resource-<topic>`. Built-in topics: `start`, `branding-packaging`, `digital-marketing`, `government-schemes`, `registration`, `export`. Any other topic adds a card. |
| title | Card title |
| body | Summary. A line `Link: /path` or `Link: https://…` makes the card a link. |
| active | Inactive blocks are not served |
| sortOrder | Order among custom topics |

A built-in topic with no block shows **"Guide in preparation"** and never links to a missing page.

## 7. Remaining backend dependencies and limitations

- **Production:** migrations `20261214120000_helping_hand`, `20261214180000_startup_hand` and `20261215100000_marketplace` have not been applied to production, and production deploys are frozen (see CLAUDE.md).
- **No Marketplace ordering or checkout:** storefronts take enquiries through `/contact`. The Contact page does not read a `?topic=` parameter, so the visitor is told to mention the business name.
- **Self-service storefronts:** owners cannot edit their own listing; staff do it in `/admin/marketplace`.
- **Admin application queue UI:** API and tests exist; no screen yet.
- **Crowdfunding / sponsor payments:** deliberately not implemented. Interest registration only.
- **Women Entrepreneur Program:** a self-declared flag; there is no separate programme workflow.
- **Product images** use the shared public storage. They survive deploys only once DigitalOcean Spaces is configured (see CLAUDE.md).
- **No lint config:** there is no ESLint configuration in the repo, so lint was not run.
