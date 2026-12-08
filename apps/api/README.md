# Zolo Packing API

NestJS 12 modular monolith over PostgreSQL (Prisma 7). It serves the storefront web app and the Android
app with one versioned REST API at `/api/v1`.

This is the new API described in `SOLUTION_ARCHITECTURE.md`. The live site's Express API in `/server` is
separate and untouched.

## Run it

```bash
cp .env.example .env          # set DATABASE_URL, JWT_SECRET (32+ bytes), PAYMENT_WEBHOOK_SECRET
npm install                   # also generates the Prisma client
npm run db:migrate:dev        # create/upgrade the local database
npm run db:seed               # sample catalogue for development (refuses NODE_ENV=production)
ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='12+ characters' npm run admin:create   # first admin account
npm run start:dev             # http://localhost:3000/api/v1
```

| Command | What it does |
|---|---|
| `npm test` | Unit tests (pricing, GST, webhook signatures) |
| `npm run test:e2e` | End-to-end tests on a real PostgreSQL test database (`TEST_DATABASE_URL`, name must contain "test") |
| `npm run lint` / `npm run typecheck` | oxlint (type-aware) and TypeScript |
| `npm run build` / `npm run start:prod` | Compile to `dist/` and run it |
| `npm run admin:create` | Create the first admin (never overwrites an existing password unless `ADMIN_PASSWORD_RESET=1`) |
| `npm run db:migrate` | Apply migrations in staging/production (`prisma migrate deploy`) |

## Layout

```
src/
├── main.ts, bootstrap.ts   app start-up; bootstrap is shared with the e2e tests
├── config.ts               environment, validated at start-up
├── common/                 errors, pagination, pricing/GST rules, middleware
├── prisma/                 the one PrismaService (one connection pool)
├── auth/                   register (personal or business), login, rotating refresh tokens, /auth/me,
│                           roles and permissions (permissions.ts)
├── audit/                  append-only log of staff changes
├── catalogue/              products, SKUs, tiers, categories, search/filter/sort with cursors
├── cart/                   server-side cart; MOQ, pack size and stock checked on every change
├── wishlist/  addresses/   per-user lists; Indian states, PIN codes and mobile numbers
├── checkout/               authoritative quote: tier prices, GST split, shipping by PIN code
├── orders/                 idempotent order placement, stock reservation, expiry sweep, cancel
├── rfqs/                   B2B quote requests, versioned quotes, accept → order
├── admin/                  staff routes: dashboard, orders, catalogue and stock, customers, staff, quotes, audit
├── payments/               signed webhooks, replay protection, sandbox payment adapter
├── releases/               published Android build metadata for /download-app
└── health/                 liveness and database readiness
prisma/                     schema, migrations, development seed
test/                       end-to-end tests
```

## Roles and sign-in

| Role | Signs in to | Can |
|---|---|---|
| `CUSTOMER` (personal or business) | Shop and Android app | Shop, request bulk quotes. Business accounts belong to an organisation with an optional, checked GSTIN |
| `ADMIN` | Admin portal | Everything, including staff accounts and the audit log |
| `CATALOG_MANAGER` | Admin portal | Products, sizes, prices, stock |
| `ORDER_MANAGER` | Admin portal | Orders and fulfilment, customers, quotes |
| `SUPPORT` | Admin portal | Read-only orders, customers, quotes |

- The table lives in `src/auth/permissions.ts`. Every admin route declares `@RequirePermission(...)`; a route
  without one is refused, never allowed.
- The role is read from the database on every request, so a role change or "turn off access" applies at once.
- The admin portal sends `X-Client: admin`: it gets its own refresh cookie (`zp_admin_rt`), and the API refuses
  customer sign-in there (`STAFF_ONLY`). Staff can't self-register; admins create them.
- Nobody can change their own role or access, and the last active admin can't be removed.

## Rules the code relies on

- **Money is integer paise** (`*Minor`); tax rates are basis points (`1800` = 18%).
- **The client never sets a price.** Cart, quote and order totals are recomputed from the database.
- **Orders need an `Idempotency-Key` header.** Retrying with the same key returns the same order.
- **Stock is reserved with one conditional `UPDATE`** per line, so two buyers can't take the last units.
  Unpaid orders release stock after `RESERVATION_MINUTES`.
- **Only a verified webhook confirms an order.** Each provider event id is processed once; a payment
  moves out of `CREATED` once. A failed payment keeps the cart.
- **Someone else's record is a 404**, never a 403. (A staff route the role can't use is a 403.)
- **Staff changes are audited** in the same transaction as the change.
- **Quote versions are immutable.** Only the latest unexpired version can be accepted; its id is the order's
  idempotency key, so a retried accept returns the same order.
- **Errors** are `{ "error": { "code", "message", "details?", "requestId" } }`. Clients branch on `code`.

## Payments

`PAYMENT_PROVIDER=sandbox` is the only provider so far: no money moves. `POST /payments/sandbox/:ref/simulate`
sends a signed event through the real webhook path and is disabled in production. A real provider
(for example Razorpay) needs its credentials and an adapter that maps its webhooks to `PaymentWebhookEvent`.
