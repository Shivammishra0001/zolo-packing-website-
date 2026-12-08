# Zolo Packing: testing report

Run date: 8 Dec 2026, in the Claude Code cloud sandbox. Node 22.23.5, PostgreSQL 16 (local, port 5433), Java present,
no Android SDK. Every result below comes from a command actually run in this audit. Raw logs were kept in the sandbox
under `/tmp/audit/`.

**Local environment note.** I created a local `server/.env` (gitignored, never committed) to run the live site's
API and tests. It points at a local database and uses a throwaway admin account. Production credentials were not used.

## 1. Summary

| Check | Live site (L) | New app (N) |
|---|---|---|
| Frontend build | ✅ pass, 11.7 s, with warnings | ✅ storefront and admin both pass |
| Backend build | n/a (plain ESM, no build step) | ✅ `nest build` exit 0 |
| Type checking | ✅ root `tsc` clean | ✅ API, storefront and admin clean |
| Linting | ⚠️ no lint script exists | ✅ oxlint clean (API type-aware, storefront, admin) |
| Unit tests | ✅ 79/79 (root, Node 22) | ✅ 17/17 (3 files) |
| Integration / API tests | ⚠️ **365/367 pass, 2 fail** | ✅ 34/34 e2e (3 files, real PostgreSQL) |
| Frontend e2e / browser tests | ✗ none exist | ✗ none in the repo. Manual Playwright walkthroughs only |
| DB connectivity | ✅ `/ready` reports `db: up`. `prisma migrate status`: up to date (35 migrations) | ✅ `/health/ready` 200. `prisma migrate status`: up to date (3 migrations) |
| API health | ✅ `/api/v1/public/health` 200, `/ready` 200 (local) | ✅ `/api/v1/health` 200, `/api/v1/health/ready` 200 (local) |
| Production health | ❓ **not verified**: `zolopacking.com` is unreachable from this sandbox (outbound blocked) | not deployed |
| Android build | n/a | ❌ `./gradlew assembleDebug` fails. See §6 |
| CI (GitHub Actions) | ❌ red: CI uses Node 20, and the root tests need Node 22+ | ❌ same workflow |

## 2. New app (`apps/*`)

| Command | Result |
|---|---|
| `npm --prefix apps/api run build` | exit 0 |
| `npm --prefix apps/api run typecheck` | exit 0 |
| `npm --prefix apps/api run lint` (`oxlint --type-aware src/ test/`) | 0 problems |
| `npm --prefix apps/api test` (unit) | 3 files, 17 tests, all pass: `india.spec.ts` (GSTIN checksum, pincode), `pricing.spec.ts` (tiers, GST in bps), `payment-provider.spec.ts` (signature) |
| `npm --prefix apps/api run test:e2e` | 3 files, 34 tests, all pass: `auth.e2e-spec.ts`, `commerce.e2e-spec.ts`, `roles-admin.e2e-spec.ts`. Emits 2 `pg` DeprecationWarnings ("client.query() when already executing"). Harmless today, but they will become errors in pg 9 |
| E2E coverage | statements 76.3%, branches 63.8%, functions 73.6%, lines 79.6% |
| Unit-only coverage | statements 4.6%. Almost all assurance comes from the e2e suite |
| Storefront typecheck, lint, build | pass. JS 356.90 kB (117.30 kB gzip) |
| Admin typecheck, lint, build | pass. JS 336.34 kB (107.61 kB gzip) |
| Frontend unit or component tests | **none exist** |

What the e2e suite proves (against real PostgreSQL):
- Register, login, refresh rotation, reuse detection, logout.
- Catalogue listing, filters and search.
- Cart MOQ and stock checks.
- Checkout with serviceable pincode, GST and shipping.
- Sandbox payment webhook with signature, idempotent confirmation, and no double decrement on retry.
- Staff roles and permission refusals (403), `STAFF_ONLY` for customers on the admin client.
- RFQ to versioned quote to idempotent accept-to-order.
- Conditional stock edits, and the audit log.

## 3. Live site (`/src`, `/server`)

| Command | Result |
|---|---|
| `npx tsc --noEmit` (root) | exit 0 |
| `npm run build` (root) | ✓ built in 11.74 s. Warnings: `src/lib/api/client.ts`, `commerce.ts` and `catalog-api.ts` are both dynamically and statically imported. Some chunks are over 500 kB |
| `npm test` (root, Node 22) | 79 tests, 79 pass |
| `npm --prefix server test` (serial) | **367 tests: 365 pass, 2 fail**, 104 s |

### The 2 server failures

| Test | Failure | Likely cause |
|---|---|---|
| `catalog-import-history.test.mjs:17`, "a successful import is recorded and readable via admin history" | expected 2 imported rows, got 0. The log shows `Category "Boxes" does not exist` | The test assumes a seeded "Boxes" category that a fresh test DB does not have. **A test fixture issue, not proven to be a product bug** |
| `crm.test.mjs:171`, "an account manager can be assigned, cleared, and cannot be a non-rep" | assertion "a salesperson exists to assign" was undefined | Same pattern: it relies on a seeded salesperson |

Both tests depend on seed data instead of creating their own fixtures, so they fail on a clean database. `CLAUDE.md`
records 343 tests. The suite now has 367.

The first run of the server suite failed 232 tests with "ADMIN_PASSWORD must be set in server/.env". That was my
missing local env, not the code. After I added throwaway values, the run above is the real result.

## 4. Health and database checks

| Check | Command | Result |
|---|---|---|
| PostgreSQL up | `pg_isready -h localhost -p 5433` | accepting connections |
| N schema | `npx prisma migrate status` (apps/api) | 3 migrations, up to date |
| N liveness and readiness | `GET :3000/api/v1/health`, `/health/ready` | `{"status":"ok"}` 200 / 200 |
| L schema | `prisma migrate status` against the test DB | up to date |
| L liveness and readiness | `GET :5001/api/v1/public/health`, `/public/ready` | 200 `{"ok":true}` / 200 `{"db":"up"}` |
| L startup log | — | "Uploads: local disk (EPHEMERAL — files are lost on redeploy)" |
| Production | `GET https://zolopacking.com/api/v1/public/health` | no response: outbound access is blocked by the sandbox network policy. **Unverified** |

## 5. Browser checks (Playwright + Chrome)

21 screenshots of 9 routes at 390 px and 1440 px, including forced-failure runs where requests to `/api/v1/*` were
aborted. A curated set is in `docs/audit-screenshots/`.

| Result | Detail |
|---|---|
| No horizontal overflow | All 19 page and width combinations |
| No uncaught JS exceptions | All pages. Console 401s on L are the expected anonymous session probe |
| L AdSens page | 13 console errors: external images blocked by the sandbox network (`ERR_TUNNEL_CONNECTION_FAILED`). This is environmental |
| L catalogue with the API down | **Stays on a skeleton and "Loading…" indefinitely.** No error is shown |
| N shop with the API down | Shows "You're offline or the server can't be reached" with "Try again" ✓ |

## 6. Android build check

| Check | Result |
|---|---|
| `java -version` | present (`/usr/bin/java`) |
| `gradle` | present (`/opt/gradle/bin/gradle`) |
| `ANDROID_HOME` / Android SDK | **not set, no SDK installed** |
| `apps/storefront/android/gradlew` | present. It downloaded Gradle 8.14.3 successfully |
| `./gradlew assembleDebug` | **BUILD FAILED.** `Could not resolve com.android.tools.build:gradle:8.13.0`. `dl.google.com` returned 403 from the sandbox proxy, and Maven Central returned 429. Even with network access, the build would next stop on the missing SDK |
| APK files on disk | none (`find / -name '*.apk'` found nothing) |

See [APK_STATUS.md](APK_STATUS.md).

## 7. Not tested, and why

| Area | Why not |
|---|---|
| Real payments | No gateway is integrated |
| Physical-device and emulator APK install or upgrade | No APK, no SDK |
| Load / p95 latency, Lighthouse LCP | Not run in this audit. No load-test harness exists in the repo |
| Accessibility (axe / WCAG 2.2 AA) | Not run. Recommended in REMAINING_TASKS P2 |
| Backup and restore drill | No backup tooling in the repo |
| `npm audit` / dependency CVEs | Not run, to avoid changing lockfiles. Recommended in P1 |
| Production smoke test | Production is unreachable from this sandbox |

## 8. Fixes needed for a green CI (not applied, audit only)

1. Set `node-version: 22.x` in `.github/workflows/ci.yml`, or drop `--experimental-strip-types` from the root test
   script.
2. Make `catalog-import-history` and `crm` tests create their own category and salesperson.
3. Add `apps/*` jobs (build, typecheck, lint, unit, e2e with a Postgres service) to CI.
