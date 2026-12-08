# Zolo Packing: development status

Audit date: 8 Dec 2026. Audited branch: `feat/roles-admin-rfq` (PR #2), which contains `main` plus the new apps.
Reference documents: `PRD.md` (PRD-001 v1.0), `SOLUTION_ARCHITECTURE.md` (SAD-001), `DESIGN_DOCUMENT.md`, `CLAUDE.md`.

Companion reports: [GAP_ANALYSIS.md](GAP_ANALYSIS.md) · [TESTING_REPORT.md](TESTING_REPORT.md) ·
[REMAINING_TASKS.md](REMAINING_TASKS.md) · [APK_STATUS.md](APK_STATUS.md) · [DEVELOPMENT_PROGRESS.md](DEVELOPMENT_PROGRESS.md)

## 1. Verdict

**Zolo Packing is not ready to launch commercially.** The core shopping journey works end to end in the new app against a
sandbox payment provider, and it is covered by automated tests. What blocks a commercial launch is:

1. **No real payment gateway.** The live site takes only offline payments (UPI or bank transfer with proof, verified by
   an admin) and cash on delivery. The new app has a sandbox provider only.
2. **No Android APK.** The Capacitor project exists, but no APK has ever been built, signed or installed.
3. **The new app is not deployed anywhere.** Production (`zolopacking.com`) runs the old app. Per `CLAUDE.md` it has
   been frozen since 27 Aug 2026, because the deploy webhook is not firing.
4. **Fake metrics are on public pages.** Examples: "250+ Clients Served", "98% Client Satisfaction", "10K+
   Participants", "120T CO₂ Reduced". PRD §9 forbids these.
5. **9 of the 22 PRD modules are not started.** That is every P1 to P4 innovation feature except recycling and rewards.

## 2. There are two codebases

| | Live site (legacy) | New app (rebuild) |
|---|---|---|
| Paths | `/src` (React 19 + Vite 7), `/server` (Express 5 + Prisma 6) | `apps/api` (NestJS 12 + Prisma 7), `apps/storefront`, `apps/admin`, `packages/design-tokens` |
| Deployed | Yes: DigitalOcean App Platform, `main` branch (frozen) | No. It is on unmerged PRs #1 and #2 |
| Size | 80 Prisma models, 35 migrations, about 316 API endpoints, 42 test files | 27 models, 3 migrations, 58 endpoints, 6 test files |
| Matches SAD-001 | No: Express rather than NestJS, no `apps/` layout | Yes: NestJS, `apps/*` and `packages/*` layout, Capacitor |
| Strengths | Recycling, Eco Rewards, seller onboarding, CRM and sales portal, returns, campaigns, procurement backend | Clean domain model (SKU, PriceTier, StockLevel, immutable quotes), verified webhook path, role permissions, audit log, light and dark design system |

The two codebases cover **different parts** of the PRD. Neither one alone is a complete product. Choosing which one
launches, and what gets ported, is the first decision in [REMAINING_TASKS.md](REMAINING_TASKS.md).

## 3. How percentages are calculated

The unit of measurement is each acceptance clause in PRD §3 and §4. Each clause is scored like this:

| Evidence | Score |
|---|---|
| Implemented, and covered by an automated test or exercised in a browser during this audit | 1.0 |
| Implemented (code read), but not tested | 0.75 |
| Partly implemented: some of the clause works | 0.5 |
| UI only: a static page with no backend | 0.25 |
| Absent | 0 |

- **Module %** is the mean of that module's clause scores, taking the better of the two codebases.
- **Layer %** (frontend, backend, DB, tests) gives each of the 22 modules 1 for fully present, 0.5 for partial and
  0 for absent, then averages them.
- **Overall %** is the mean of the 22 module percentages.

These are measurements of PRD coverage. They are not a schedule estimate.

## 4. Module-wise status

Legend: ✓ present · ◐ partial · ✗ absent. "L" means the live site and "N" means the new app.

| # | Module (PRD ref) | Status | Frontend | Backend | DB | Tests | % | Main blocker or gap |
|---|---|---|---|---|---|---|---|---|
| 1 | Auth and authorisation (C02, SAD §6) | Partially Implemented | ✓ L+N | ◐ | ✓ | ✓ | 60 | No OTP, no password reset, no MFA for staff, refresh token not in OS secure storage on Android |
| 2 | Storefront (C01–C05) | In Progress | ◐ | ✓ | ✓ | ◐ | 75 | L: fake stats, fake contact form, catalogue stays on a skeleton forever when the API fails. N: no frontend tests |
| 3 | Catalogue (C01) | Completed | ✓ | ✓ | ✓ | ✓ | 90 | No media upload to object storage in N. L images 404 after deploys (ephemeral disk) |
| 4 | Search and filters (C01) | Completed | ✓ | ✓ | ✓ | ◐ | 90 | L filters the whole catalogue in the browser. Meilisearch (optional) not used |
| 5 | Cart and checkout (C02, C03) | Completed (sandbox) | ✓ | ✓ | ✓ | ✓ | 90 | Cart sync with the APK is unproven because there is no APK |
| 6 | Payments and orders (C04) | **Blocked** | ◐ | ◐ | ✓ | ✓ | 60 | No gateway credentials. L is offline-only. N is sandbox-only |
| 7 | Admin dashboard (C06) | In Progress | ◐ | ✓ | ✓ | ◐ | 85 | L: Procurement page not wired to its 7 backend routes. N: no content or CMS, basic reports only |
| 8 | B2B procurement (C07, I11) | Partially Implemented | ◐ | ◐ | ◐ | ✓ | 55 | RFQ to quote to order is done (N, L). Purchase orders, approval limits and multi-site are missing |
| 9 | Startup Hub / kits (I01) | Not Started | ✗ | ✗ | ✗ | ✗ | 0 | Homepage banner only |
| 10 | Group Buy (I02) | Not Started | ✗ | ✗ | ✗ | ✗ | 0 | No code in either codebase |
| 11 | Smart Packaging (I03) | Not Started | ✗ | ✗ | ✗ | ✗ | 0 | No code |
| 12 | Custom Packaging Studio (I05) | Not Started | ✗ | ✗ | ✗ | ✗ | 0 | `@react-three/*` is installed but unused. `PackagingMockup.tsx` is a product placeholder image |
| 13 | Recycling (I06) | Partially Implemented (L only) | ✓ | ◐ | ◐ | ✓ | 60 | Transfer and processing-evidence stages missing. Not in N |
| 14 | Eco Rewards (I07) | In Progress (L only) | ◐ | ✓ | ✓ | ✓ | 85 | The ledger with reversal is real. The page shows hard-coded impact stats |
| 15 | ReBox (I12) | Not Started | ✗ | ✗ | ✗ | ✗ | 0 | |
| 16 | Subscriptions and rental (I04, I12) | Not Started | ✗ | ✗ | ✗ | ✗ | 0 | |
| 17 | Sustainability dashboard (I08) | Not Started | ✗ | ✗ | ✗ | ✗ | 0 | `/sustainability` redirects to Eco Rewards. Its stats are hard-coded |
| 18 | Zolo Ads / sponsored packs (I09) | Not Started | ✗ | ✗ | ✗ | ✗ | 0 | "AdSens" is a static page. The code labels it "SAMPLE CONTENT" |
| 19 | Digital marketing services (I10) | Not Started (static page) | ✗ | ✗ | ✗ | ✗ | 5 | No enquiries, proposals or milestones. The contact form does not send |
| 20 | Vendor management (I11) | Partially Implemented (L only) | ✓ | ◐ | ✓ | ✓ | 70 | Onboarding, KYC and seller products are done. Manufacturing jobs are missing. Settlement is partial (Payout) |
| 21 | Inventory and logistics (C05, I11) | Partially Implemented | ◐ | ◐ | ✓ | ◐ | 55 | Stock and reservations are done. No courier integration. Shipment tracking is manual |
| 22 | Android APK (C08) | **Blocked** | ◐ | ◐ | ✓ | ✗ | 44 | No Android SDK or signing key. Never built. See [APK_STATUS.md](APK_STATUS.md) |

### Module counts

| Status | Count | Modules |
|---|---|---|
| Completed | 3 | Catalogue, search and filters, cart and checkout (sandbox) |
| In Progress | 3 | Storefront, admin dashboard, Eco Rewards |
| Partially Implemented | 5 | Auth, B2B procurement, recycling, vendor management, inventory and logistics |
| Blocked | 2 | Payments, Android APK |
| Not Started | 9 | Startup Hub, Group Buy, Smart Pack, Design Studio, ReBox, subscriptions and rental, sustainability dashboard, Zolo Ads, digital marketing |
| **Total** | **22** | |

## 5. Completion percentages

| Measure | Value | Basis |
|---|---|---|
| **Overall (all PRD modules, P0 to P4)** | **42%** | Mean of the 22 module scores |
| **P0 launch scope, new app (C01–C08)** | **74%** | C01 90, C02 79, C03 100, C04 80, C05 25, C06 70, C07 100, C08 44 |
| Frontend | 43% | 9.5 of 22 modules |
| Backend | 43% | 9.5 of 22 |
| Database schema | 55% | 12 of 22 |
| Automated test coverage of modules | 45% | 10 of 22 |
| Android | 44% | 4 of 9 C08 clauses (see APK_STATUS) |

The P0 score for C04 counts the sandbox. Each C04 clause is met and tested through the verified-webhook path. A real
provider is scored 0, which is why C04 is 80 and not 100. C05 is low because the new app has no shipment tracking,
invoices, returns or support tickets. The live site has most of those.

## 6. Production readiness

| Gate (PRD §7, §9, SAD §6–7) | State |
|---|---|
| Real payments: success, failure, retries, reconciliation | ✗ No provider integrated |
| Signed APK installed and upgraded on physical devices | ✗ Never built |
| Web and APK account and order sync tested | ✗ |
| New app deployed to staging and production | ✗ Not deployed. Nothing in `.do/app.yaml` builds `apps/` |
| Production deploy pipeline working | ✗ Frozen since 27 Aug 2026 (webhook) |
| Persistent object storage for uploads | ✗ L writes to local disk, which is lost on every deploy. Spaces code exists but env vars are unset |
| No mock data or fake metrics | ✗ Fake stats on AdSens and Eco Rewards. Contact form fakes success. "Secure payments: UPI, cards and net banking" is claimed but there is no card gateway |
| Backups and a restore drill | ✗ Not evidenced |
| Load target (p95 under 500 ms) and LCP | ✗ Not measured |
| WCAG 2.2 AA | ◐ Semantic markup and focus states in N. No audit run |
| Legal: tax and invoice rules, privacy notice, consumer policies | ✗ Not evidenced in either codebase |
| CI green | ✗ Root `npm test` fails on CI's Node 20 (passes on Node 22). See TESTING_REPORT |

**Readiness: not production-ready.** The fastest credible path to launch is in [REMAINING_TASKS.md](REMAINING_TASKS.md).
It is P0 only, and its critical path is the payment gateway, the APK signing owner and the deploy.
