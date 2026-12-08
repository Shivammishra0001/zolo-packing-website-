# Zolo Packing: remaining tasks and prioritised roadmap

Audit date: 8 Dec 2026. Based on [DEVELOPMENT_STATUS.md](DEVELOPMENT_STATUS.md) and [GAP_ANALYSIS.md](GAP_ANALYSIS.md).

Effort is in developer-days for one developer who knows the codebase. **These are estimates, not commitments**, and
they exclude waiting on third parties (gateway KYC, courier contracts, legal review).

Priority meanings:
- **P0** blocks a commercial launch.
- **P1** is needed in the first weeks after launch, or is a serious risk.
- **P2** is the PRD P2 features and quality.
- **P3** is the PRD P3 features.
- **P4** is the PRD P4 features and polish.

## Decision needed first

**D1. Which codebase launches?** Everything below depends on this.

| Option | Upside | Cost |
|---|---|---|
| **A. Launch the new app (recommended)** | Matches SAD-001. Cleaner money, stock and quote model. Verified webhook path. 74% of P0 done. Light and dark design | Port returns, invoices and shipments (C05) from L. Recycling, Eco Rewards and seller onboarding follow in P2 and P3. Needs a data migration of customers, products and orders |
| B. Keep improving the live site | Already deployed. Has recycling, rewards, sellers and CRM | Diverges from the agreed architecture. No Android shell. Orange brand vs the lime spec. Production deploys are broken |

The P0 list below assumes **option A**. Under option B, P0-1, P0-2, P0-5 and P0-6 still apply to `/src` and `/server`.

## P0: launch blockers

| ID | Task | Depends on | Effort | Acceptance criteria |
|---|---|---|---|---|
| P0-1 | **Integrate a real payment gateway** (e.g. Razorpay) behind the existing `PaymentProvider` interface: hosted checkout, raw-body signature webhook, refunds, daily reconciliation report | Gateway account and KYC (Shivam) | 6–8 | Test-mode success, failure and duplicate webhook each create exactly one order and one stock decrement. A refund updates the order. A reconciliation report matches the gateway settlement file. No card data touches Zolo servers |
| P0-2 | **Remove fake metrics and fake success** from L, or don't ship those pages: AdSens stats and testimonials, Eco Rewards impact stats, contact form, "cards and net banking" claim | — | 1 | No hard-coded impact or client numbers on any public page. Contact submissions are stored and an admin can see them, or the form is removed. Payment claims match the integrated methods |
| P0-3 | **Deploy the new app**: DO App Platform (or Docker) spec for `apps/api`, storefront and admin. Managed Postgres. Staging plus production. **Fix the frozen deploy webhook** | D1 | 3–4 | A push to `main` deploys to staging automatically. Production is promoted manually. `/health/ready` is 200 on both. Rollback is documented and tried once |
| P0-4 | **Aftersales in N (C05)**: GST invoice PDF, shipment record with tracking number and status, customer cancellation before dispatch, return/refund request with policy check | P0-1 for refunds | 8–10 | A customer can download an invoice for a paid order. Admin can add tracking, and the customer sees it on the timeline. Cancel and return follow policy and are recorded separately from shipment status. E2E tests cover each |
| P0-5 | **Persistent object storage** (DO Spaces) for product images and uploads in N (and set the env vars for L) | Spaces bucket and keys | 2 | Images survive a redeploy. Uploads have MIME and size checks |
| P0-6 | **Signed Android APK**: see [APK_STATUS.md](APK_STATUS.md) steps 1–9. Includes secure token storage, Capacitor CLI 9 alignment, an admin "App releases" screen, and a version check | P0-3 (public API URL), signing owner (Shivam) | 5–6 | A signed release APK installs on 2 physical devices, signs in, and syncs its cart and orders with the web. An upgrade over the previous build keeps the session. `/download-app` shows version, size and SHA-256 |
| P0-7 | **Data migration** from the L database to N: customers, addresses, products/SKUs, open orders | D1, P0-3 | 4–5 | A dry run on a production snapshot reconciles counts and money totals exactly. Rerunning it is safe (idempotent). The L database is backed up first |
| P0-8 | **CI green and covering `apps/*`** | — | 1 | Node 22 in CI. API unit and e2e (Postgres service), storefront and admin build and lint all run on every PR. The 2 seed-dependent L tests fixed |
| P0-9 | **Legal and policy pages**: privacy notice, terms, refund/return and shipping policies, GST details on invoices | Adviser review (Shivam) | 1 (dev) | Pages are linked from the footer and checkout, and the content is approved by Shivam |
| P0-10 | **Backups and restore drill** | P0-3 | 1 | Daily managed backups. One restore into staging is done and timed (RTO under 4 h) |

**P0 total: about 32–39 developer-days**, plus external lead time for the gateway, Spaces, signing and legal review.

## P1: security, operations, PRD P1 features

| ID | Task | Depends on | Effort | Acceptance criteria |
|---|---|---|---|---|
| P1-1 | OTP sign-in (SMS or email) and password reset | SMS provider | 3 | A user can sign in with an OTP and reset a password. Rate limited. E2E tested |
| P1-2 | Staff MFA (TOTP) | — | 2 | Admin roles must enrol. Login requires a TOTP |
| P1-3 | Security headers (helmet, CSP, HSTS), `npm audit` clean of high and critical, upload malware scan | — | 2 | Header scan passes. No high or critical advisories |
| P1-4 | Notifications: order confirmation, shipping and quote-ready emails through a worker (BullMQ + Redis, transactional outbox) | Email provider | 4 | Emails are sent once per event even if retried. A failed send is retried with backoff |
| P1-5 | Startup kits (I01) | — | 4 | Admin defines bundles by industry and budget from real SKUs. A kit adds available SKUs to the cart |
| P1-6 | Group Buy (I02) | P0-1 | 8 | Campaign states follow PRD §6. A failed campaign auto-refunds or releases. Specifications lock at open |
| P1-7 | Smart Pack recommender (I03) | — | 4 | Given dimensions, weight and fragility, it returns in-stock SKUs with a stated uncertainty |
| P1-8 | Subscriptions (I04) | P0-1 (mandates) | 6 | Cadence, next order preview, pause, resume and cancel, with payment consent recorded |
| P1-9 | Basic Design Studio (I05): logo and text on a template, saved revisions, quote and approval | P0-5 | 8 | An approved revision is immutable and links to the quote. Remove the unused `@react-three/*` until 3D is in scope |
| P1-10 | Shared `packages/contracts` (Zod schemas) and `packages/api-client` | — | 3 | Storefront and admin import types from one package. No hand-copied API types |
| P1-11 | OpenAPI document and correlation IDs | P1-10 | 1 | `/api/v1/docs` lists every route. Each log line carries a request ID |

## P2: circular economy, reporting, quality

| ID | Task | Depends on | Effort | Acceptance criteria |
|---|---|---|---|---|
| P2-1 | Port Recycling (I06) to N and add the missing stages (transferred, processing verified, dispute) | D1 | 8 | Full PRD §6 recycling state machine with evidence at each step. Collection is never reported as recycling |
| P2-2 | Port the Eco Rewards ledger (I07), reusing L's REVERSAL and EXPIRATION design | P2-1 | 5 | Only verified events earn. Every redemption can be reversed with a link. Liability report |
| P2-3 | Sustainability dashboard (I08) from real ledger data, with export | P2-1, P2-2 | 4 | Separate collected, transferred, processed and reused totals. CSV/PDF export links to evidence |
| P2-4 | Frontend tests: Playwright journeys (browse, cart, checkout, quote, admin order) in CI | P0-8 | 3 | Run on every PR at 390 px and 1440 px |
| P2-5 | Accessibility pass (axe + manual) to WCAG 2.2 AA | — | 3 | No axe violations on core journeys. Keyboard-only checkout works |
| P2-6 | Performance: route code-splitting, Lighthouse LCP under 2.5 s, load test with p95 under 500 ms | P0-3 | 3 | Measured and recorded in TESTING_REPORT |

## P3: enterprise, vendors, ads, services

| ID | Task | Depends on | Effort | Acceptance criteria |
|---|---|---|---|---|
| P3-1 | Enterprise procurement: organisations with sites, purchase orders, approval limits | — | 8 | An order over the limit waits for an approver. POs reference quotes |
| P3-2 | Vendor management in N: port L seller onboarding and KYC, add manufacturing jobs, BOM, QC and settlements | D1 | 12 | A vendor is onboarded, approved, receives a job, records QC, and is settled with an audit trail |
| P3-3 | Wire L's procurement UI to its existing 7 backend routes (if L lives on) | D1 = B | 2 | PO create, send, receive and pay work from the admin |
| P3-4 | Zolo Ads, sponsored packs (I09) | P3-2 | 10 | PRD §6 sponsorship lifecycle. QR scans are measured separately from impressions |
| P3-5 | Digital marketing services (I10): packages, enquiries, proposals, milestones, invoices. Replace the sample AdSens page | — | 6 | An enquiry becomes a proposal, then milestones, then an invoice. No sample figures |
| P3-6 | Courier integration: rates and tracking webhooks | Courier contract | 5 | Live rates at checkout, automatic tracking updates |

## P4: reuse and advanced

| ID | Task | Effort | Acceptance criteria |
|---|---|---|---|
| P4-1 | ReBox: graded reusable listings, inspection, QR asset tracking | 8 | Each asset has a QR history from intake to resale |
| P4-2 | Rental with deposit and return | 6 | Deposit is held and released on an inspected return |
| P4-3 | Green Passport (I13) QR pages | 4 | The QR page shows batch, material, verified recycled content and disposal guidance |
| P4-4 | 3D Design Studio and print validation | 10 | 3D preview matches the dieline. Print-file checks pass |
| P4-5 | Clean-up: remove the hospital template from `server/src`, split L files over 600 lines, retire L after migration | 2 | No dead code. L is decommissioned or archived |

## Critical path to launch

```
D1 decision ─┬─ P0-3 deploy + webhook fix ─┬─ P0-7 data migration ─┐
             │                             └─ P0-6 APK (+ signing owner) ─┤
Gateway KYC ─┴─ P0-1 payments ── P0-4 aftersales ───────────────────────┼─ launch
P0-2 fake content · P0-5 storage · P0-8 CI · P0-9 legal · P0-10 backups ┘
```

The external items to start now, because each has lead time: gateway account and KYC, DO Spaces keys, naming the
Android signing owner, and legal review of the policies.
