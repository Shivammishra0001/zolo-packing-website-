# Zolo Packing: gap analysis

Audit date: 8 Dec 2026. Each finding names the file or the check that proves it. "L" means the live site (`/src`,
`/server`) and "N" means the new app (`apps/*`).

Severity: **Critical** blocks launch or misleads customers · **High** breaks a PRD rule or a workflow ·
**Medium** is technical debt or degraded UX · **Low** is polish.

## 1. Functional audit

### 1.1 Authentication and authorisation

| Item | L | N | Evidence |
|---|---|---|---|
| Email and password sign-in | ✓ | ✓ | `server/src/routes/auth.mjs`; `apps/api/src/auth/auth.controller.ts` (register, login, refresh, logout, me) |
| OTP sign-in (C02) | ✗ | ✗ | N shows "OTP sign-in is coming soon." (`apps/storefront/src/pages/LoginPage.tsx:64`) |
| Password reset or forgot password | ✗ | ✗ | No route in either. L recovery is env-only (`ADMIN_PASSWORD_RESET=1`) |
| Roles enforced server-side | ✓ admin/seller/buyer/sales | ✓ customer + 4 staff roles | N `auth/permissions.ts` with `@RequirePermission`; e2e `roles-admin.e2e-spec.ts` |
| Rotating refresh tokens, family revocation | ✓ | ✓ | L `auth-chain.test.mjs`; N `RefreshToken`, `RevokedTokenFamily` models |
| Staff MFA (SAD §6) | ✗ | ✗ | |
| Android secure token storage (SAD §6) | n/a | ✗ | N keeps the refresh token in memory only. No Keystore-backed storage plugin |

### 1.2 Storefront, catalogue, search and filters

| Finding | Severity | Evidence |
|---|---|---|
| L shows a catalogue skeleton and "Loading…" forever when the products API fails, with no error and no retry | High | `src/admin/catalog-store.ts:68-78` (the error goes to console only, `hydrated` stays false). Screenshot `audit-screenshots/legacy-products-api-down-desktop.png` |
| L loads the entire catalogue into the browser and filters and sorts client-side | Medium | `src/pages/Listing.tsx:68` `useBuyerProducts()` + `useMemo` filtering. This will not scale past a few thousand SKUs |
| N shows a proper error state with "Try again" when the API is unreachable | ✓ | `audit-screenshots/new-shop-api-down-mobile.png` |
| N catalogue has SKU variants, dimensions, ply, GSM, MOQ, tier price and stock per warehouse | ✓ | `apps/api/prisma/schema.prisma` (`Sku`, `PriceTier`, `StockLevel`) |
| L product images 404 after every deploy | High | `CLAUDE.md`: uploads go to ephemeral container disk. The server log says "Uploads: local disk (EPHEMERAL)". Spaces adapter `server/src/lib/object-storage.mjs` exists but is not configured |
| N has no product image upload. Images are seed URLs | Medium | No upload endpoint in `apps/api/src` |

### 1.3 Cart, checkout, payments and orders

| Finding | Severity | Evidence |
|---|---|---|
| **No real payment gateway in either codebase** | Critical | L `services/payment-requests.mjs`: admin-issued link, customer uploads UPI or bank proof, admin verifies. COD is captured on delivery. N `PAYMENT_PROVIDER=sandbox` only. The simulate endpoint is refused in production (`payments.controller.ts:48`) |
| L banner claims "Secure payments: UPI, cards and net banking" | Critical | Visible on the homepage (`audit-screenshots/legacy-home-desktop.png`). There is no card or net-banking integration |
| N checkout: serviceable pincode, zone shipping, GST split and server-side total | ✓ | `apps/api/src/checkout/checkout.service.ts:30-45`; e2e `commerce.e2e-spec.ts` |
| N payment webhook: signature verification (raw body), idempotent order confirmation, no double stock decrement | ✓ (sandbox) | `payments.controller.ts:27-34`; e2e covers retry and duplicate events |
| N has no invoices, shipment tracking, returns or support tickets (C05) | High | No such modules in `apps/api/src`. L has `Invoice`, `Shipment`, `ReturnRequest` with 23 return routes |
| L has no support-ticket system | Medium | No `Ticket` model in either schema |

### 1.4 Admin dashboard

| Finding | Severity | Evidence |
|---|---|---|
| L Procurement page says "Procurement has no backend yet", but 7 backend routes exist and are unused | High | `src/admin/pages/Procurement.tsx:1-3` vs `server/src/routes/admin.mjs` (`/procurement/orders`, `/send`, `/cancel`, `/receipts`, `/payments`) |
| L Inventory page wraps real catalogue data in `useMockQuery` (an artificial 500 ms delay) | Low | `src/admin/pages/Inventory.tsx:181`, `src/admin/hooks.ts:22-26`. The data is real, but loading and error states are simulated |
| L Finance page: invented figures were removed earlier | ✓ | `src/admin/pages/Finance.tsx:14-18`: "What renders now is real or absent" |
| L seller dashboard has a "Coming soon" tile | Low | `src/seller/pages/SellerDashboard.tsx:100` |
| L buyer Reports is "not available yet" | Low | `src/buyer/pages/Reports.tsx:28` (labelled honestly) |
| N admin: dashboard, orders (staff transitions), catalogue/SKU/stock, customers, staff, audit, quote builder | ✓ | `apps/admin/src`; e2e `roles-admin.e2e-spec.ts` |
| N admin has no content/CMS, price-rule editor beyond tiers, or release publishing UI | Medium | `GET /releases/android` exists. No admin screen writes `AppRelease` |

### 1.5 B2B procurement

| Item | L | N |
|---|---|---|
| RFQ submit with specifications and quantity | ✓ (+ files, seller matching) | ✓ |
| Versioned quote with expiry | ✓ `QuoteVersion` | ✓ immutable `QuoteVersion`/`QuoteLine` |
| Accepted quote converts to an order | ✓ | ✓ idempotent (`quote-<versionId>` key) |
| Purchase orders, approval limits, multiple sites per organisation | ✗ (customer side) | ✗ |

### 1.6 Innovation modules (PRD §4)

| Module | Reality | Static / dummy content found |
|---|---|---|
| Startup Hub (I01) | Not started | The L homepage hero "One Stop for Startups" is a marketing image with no kits |
| Group Buy (I02) | Not started | No code matches in either codebase |
| Smart Pack (I03) | Not started | — |
| Subscriptions (I04) | Not started | — |
| Design Studio (I05) | Not started | `@react-three/fiber`, `@react-three/drei` and `three` are in root `package.json` but imported nowhere in `src` |
| Recycle and Earn (I06) | L: rules, requests, pickup, received, verify, approve/reject, evidence files | Missing transferred and processing-verified stages (PRD §6). Disputes are not modelled |
| Eco Rewards (I07) | L: ledger with RECYCLING_REWARD, REDEMPTION, MANUAL, **REVERSAL**, EXPIRATION | **Critical:** hard-coded "10K+ Participants, 50K+ Packs Recycled, 120T CO₂ Reduced, 1M+ Points Issued" (`src/pages/EcoRewards.tsx:97-102`). PRD §1 and §9 forbid this |
| Sustainability (I08) | Not started | `/sustainability` redirects to `/eco-rewards` (`src/App.tsx:642`) |
| Zolo Ads (I09) | Not started | L `/adsens` is a performance-marketing agency page. `src/components/adsens/content.ts` says "SAMPLE CONTENT. Every figure, client name, testimonial … is placeholder copy". It shows "250+ Clients Served, 98% Client Satisfaction" (**Critical**) |
| Digital marketing (I10) | Not started | Same static page. "Get Your Free Strategy Call" has no lead capture |
| Vendor/manufacturing (I11) | L: seller onboarding with 14 `Supplier*` models, KYC docs, bank accounts, change requests, payouts | No manufacturing jobs, BOM or quality checks |
| ReBox / rental (I12) | Not started | — |
| Green Passport (I13) | Not started | — |

### 1.7 Non-functional buttons and fake success

| Where | Problem | Severity |
|---|---|---|
| L `/contact` form | `submit()` shows "sent", waits 4 s and clears the form. **Nothing is sent or stored** (`src/pages/Contact.tsx:43-47`) | Critical |
| L `/adsens` "Get Your Free Strategy Call" / "View Our Work" | No backend. The work shown is sample content | High |
| L Eco Rewards program fetch | `.catch(() => {})` swallows errors silently (`src/pages/EcoRewards.tsx:134`) | Medium |
| L top bar "Free shipping on orders over ₹10000" | Hard-coded in `src/App.tsx:94`, not read from settings | Medium |

## 2. UI/UX audit

**The reference design image was not available.** `DESIGN_DOCUMENT.md` line 56 refers to `reference.webp`, but no such
file exists in the project files or the uploads folder. So I could not do a pixel comparison. The comparison below
is against the written spec in `DESIGN_DOCUMENT.md` (lime accent, light and dark, cards, floating bottom nav).

Screenshots were taken with Playwright and Chrome at 390 px (phone) and 1440 px (desktop). They are in
`docs/audit-screenshots/`, and the full set of 21 is in the project files under `audit/screenshots/`. L screenshots
use the local test database, so product names like "Test Box b2wbrrwn" are test fixtures, not production data.

| Area | L (live site) | N (new app) |
|---|---|---|
| Colours | Orange primary (`--color-primary-*` from `#fff7ed`, `src/index.css:10`) with green accents and a dark top bar. **Does not follow the lime design spec** | Lime `#7CED59` accent, near-black surfaces in dark mode, from `packages/design-tokens/tokens.css` ✓ |
| Typography | Display face for headings, Inter-like body. Several competing styles (handwritten hero art, agency page) | One sans scale through tokens ✓ |
| Cards | Rounded white cards with shadow, consistent across catalogue | Rounded, token-driven, consistent ✓ |
| Navigation | Desktop mega top nav. Mobile hamburger. Floating WhatsApp button overlaps content at 390 px (`legacy-products-mobile.png`) | Floating dark bottom nav on phone. The bottom nav overlaps the last row of quick-action labels on the home page at 390 px (`new-home-mobile-dark.png`) |
| Light and dark | Storefront rendered light only in this audit. There are 321 `dark:` classes, mostly in admin | Both themes, follows system with a manual override ✓ |
| Desktop and mobile | No horizontal overflow at 390 or 1440 on 6 pages ✓ | No horizontal overflow ✓ |
| Loading states | Skeleton grid ✓, but **never resolves on failure** | Skeletons ✓ |
| Error states | Missing on the catalogue (see 1.2) | ✓ "Try again" |
| Empty states | ✓ `EmptyState` component | ✓ Empty cart (`new-cart-empty-mobile.png`) |
| Web and Android consistency | No Android build | Same React build is wrapped by Capacitor, so the UI would be identical. **Unverified on a device** |
| Brand consistency between L and N | **Two different visual identities** (orange vs lime). If both stay live, customers see two brands | |

## 3. Technical architecture audit

### 3.1 Repository structure

| Finding | Severity |
|---|---|
| Two full applications in one repo, with overlapping domains (orders, RFQ, catalogue) and **no migration plan between their databases** (80 vs 27 models) | High |
| `server/src/` contains an unrelated hospital template: `App.tsx`, `components/patients`, `pharmacy`, `rehab`, `appointments`, `data/patients`, `patientService.ts`. It is dead code shipped in the server package | Medium |
| SAD §3 calls for `packages/contracts` and `packages/api-client`. They do not exist, so storefront and admin duplicate API types by hand | Medium |
| No `infra/` folder. Deployment config is spread across `.do/app.yaml`, `Procfile`, `Dockerfile.web`, `Dockerfile.spa-only`, `docker-compose.yml` | Low |

### 3.2 Frontend

- L build warns that `src/lib/api/client.ts`, `commerce.ts` and `catalog-api.ts` are imported both statically and
  dynamically, so code-splitting is defeated. Chunks are over 500 kB.
- N bundles: storefront 356.9 kB (117.3 kB gzip), admin 336.3 kB (107.6 kB gzip). Single chunk, no route splitting yet.
- Neither frontend has component or e2e tests in CI. L has 79 unit tests at the root. N has none.

### 3.3 Backend and API

- N follows SAD §5: `/api/v1`, Zod-validated DTOs, stable error codes, 401/403/409/422, idempotency keys, raw-body
  webhook signature. There is **no OpenAPI document** and **no correlation-ID middleware**.
- N has **no background worker, Redis or BullMQ, or transactional outbox** (SAD §1 and §3). Webhook handling is
  synchronous. Notifications (email, SMS) do not exist.
- L is a large Express monolith (`routes/admin.mjs` alone has 78 endpoints), with rate limiting
  (`middleware/rate-limit.mjs`) and careful payment locking (`SELECT … FOR UPDATE`, per `CLAUDE.md`).

### 3.4 Database

- N: integer paise, basis-point GST, UUIDs, immutable quote and order snapshots, unique stock per SKU and warehouse,
  `OrderStatusEvent` history. ✓ Matches SAD §4 for the modules built.
- L: 80 models, 35 migrations. The migrate-with-recovery script exists because a blocked (P3009) migration happened
  before.
- Missing domains in both: group buy, subscriptions, design revisions, manufacturing, ReBox, passport, ads
  allocation, tickets, outbox.

### 3.5 Security

| Finding | Severity |
|---|---|
| No staff MFA | High |
| Android refresh token not in secure storage (N) | High, before an APK ships |
| L uploads stored on local disk with no malware scanning. N has no uploads yet. SAD §6 asks for MIME and size checks plus scanning | Medium |
| N: global rate limiting (`ThrottlerGuard`, 300 requests per minute, `app.module.ts:24`) and env-restricted CORS (`bootstrap.ts:13`) | ✓ |
| N: no security-headers middleware (helmet, CSP, HSTS) | Medium |
| N admin uses a separate cookie (`zp_admin_rt`) and refuses customers (`STAFF_ONLY`) | ✓ |
| Secrets: `.env` files are gitignored, keystores are gitignored (`apps/storefront/android/.gitignore:105-106`) | ✓ |
| `npm audit` was not run in this audit (no network changes made). Recommended in P1 | — |

### 3.6 Integrations

| Integration | State |
|---|---|
| Payment gateway (Razorpay or another) | ✗ None |
| Courier / shipping rates and tracking | ✗ None. N uses a pincode table |
| Email / SMS / WhatsApp notifications | ✗ None in N. L has an in-app `Notification` model only. The WhatsApp button is a `wa.me` link |
| Object storage | ◐ L has a Spaces adapter but it is not configured. N has none |
| Search engine (Meilisearch, optional) | ✗ |
| GST invoice / e-invoicing | ◐ L generates invoices. No IRN or e-invoice |

### 3.7 Environment, deployment and operations

- **Production frozen since 27 Aug 2026.** The deploy webhook does not fire (`CLAUDE.md`). The latest `main` commit is
  11 Nov 2026, so production is at least 2.5 months behind `main`.
- `.do/app.yaml` builds only the L app. **Nothing deploys `apps/`**, and there is no staging environment.
- I could not reach the live site's health endpoints from this sandbox because outbound access is blocked. So the
  live production state is **unverified in this audit**.
- CI (`.github/workflows/ci.yml`) pins Node 20.x. The root test script needs `--experimental-strip-types` (Node 22+),
  so CI is red for every branch.
- No evidence of backups, restore drills, metrics or alerting.

### 3.8 Performance and scalability

- Not measured: no load test and no Lighthouse run. The PRD targets (p95 under 500 ms, LCP under 2.5 s) are
  unverified.
- L client-side catalogue filtering and over-500 kB chunks are the known risks.
- N runs one stateless API process and could scale horizontally, but there is no worker tier and no cache.

### 3.9 Code quality

- N: strict TypeScript, oxlint clean, Zod at every boundary, small modules.
- L: typecheck clean. Large files (`DashboardHome.tsx` 889 lines, `Catalog.tsx` 716, `Settings.tsx` 685). Leftover
  mock scaffolding (`useMockQuery`) and dead template code.
