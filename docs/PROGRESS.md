# Rebuild progress log

The new Zolo Packing app lives in `apps/` on the `feat/clean-web-app` branch. The live site (`/src`,
`/server`) is untouched and still serves production.

## Decisions

| Date | Decision | By |
|---|---|---|
| 2026-12 | Build a clean new app beside the old code instead of editing it | Shivam (decision card) |
| 2026-12 | Rebuild the backend in NestJS with a fresh database model (`apps/api`) | Shivam (decision card) |
| 2026-12 | Prisma 7 + PostgreSQL, integer paise, GST in basis points, UUID ids | Claude, per SOLUTION_ARCHITECTURE |
| 2026-12 | Payments go through a sandbox adapter until real gateway keys exist; no fake success path in production | Claude, per PRD rules |
| 2026-12 | Android via Capacitor wrapping the same storefront build | Claude, per PRD |

## Done (P0)

**API (`apps/api`)**
- Auth: register and sign in by email or mobile, rotating refresh tokens stored in PostgreSQL with reuse
  detection, HttpOnly cookie on web, `/auth/me`, rate limits on auth routes.
- Catalogue: products, SKUs, bulk price tiers, categories; search, filters, sort, cursor pagination.
- Cart (server-side), wishlist, addresses with Indian states and PIN code validation.
- Checkout quote: tier prices, CGST/SGST vs IGST split by state, shipping by serviceable PIN code.
- Orders: idempotent placement, atomic stock reservation, expiry sweep for unpaid orders, cancel.
- Payments: signed webhooks with replay window, each event processed once, sandbox simulate endpoint.
- Releases endpoint for the download page; health and readiness checks.

**Storefront (`apps/storefront`)**
- Light and dark design tokens (lime `#7CED59`), floating dark bottom tabs on phone and tablet, full nav
  on desktop, 2-column product grid on phones up to 5 on desktop.
- Screens: Home, Shop (filters, load more), Product (options, tier table, add to cart, buy now), Cart,
  Checkout (address, live quote, place order, sandbox payment), Orders, Order detail with timeline,
  Wishlist, Profile (theme switch), Addresses, Sign in, Register, Get the app, 404.
- Every screen shows real loading, error-with-retry and empty states. No mock data.

**Android**
- Capacitor project in `apps/storefront/android` (app id `com.zolopacking.app`). Keystores are git-ignored.

## Checks run

| Check | Result |
|---|---|
| API unit + e2e tests (real PostgreSQL test database) | Pass |
| API lint, typecheck, build | Pass |
| Storefront typecheck, lint (oxlint), build | Pass, no warnings |
| Screenshots, light and dark at 360 / 390 / 768 / 1440 px, against the running API | No console errors, no horizontal overflow |
| Signed-in flow: register → product → add to cart → cart → checkout | Works |

## Blockers and not done yet

- **No APK yet.** The build container has no Android SDK, so no APK was built or signed. The download page
  says "Not available yet" until a real release is published. Needs: Android Studio or CI with the SDK,
  and a keystore kept outside the repo.
- **OTP sign-in** is not built (needs an SMS provider account). Email/mobile + password works.
- **Real payment gateway** not connected; only the sandbox adapter exists. Needs gateway keys.
- **Admin portal** (`apps/admin`) not started.
- **Android secure storage** for the refresh token not added yet; the app asks to sign in after a restart.
- Invoices (PDF), shipment tracking and notifications are later phases.
- The existing CI workflow fails on Node 20 for reasons that predate this branch.

## Next

1. Admin portal: products, stock, orders, releases.
2. OTP sign-in and Android secure storage.
3. Real payment gateway behind the existing adapter interface.
4. Build and sign the first APK in CI, publish it through the releases endpoint.
